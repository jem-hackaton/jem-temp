"""공부 루틴: 전체 공부법과 날짜별 할 일 (ADR 0029).

날짜 수와 시간, 완료 여부는 코드가 정한다. 학습 사이트는 확인한 목록(fixtures/study_sites.json)에서만 고른다.
"""

import json
import math
import re
from functools import lru_cache
from typing import Literal

from pydantic import BaseModel

from app.config import FIXTURES_DIR
from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.sources import now, today
from app.llm.client import generate_structured
from app.schemas import Card, CardKind, Plan, Site, Spec, Study, StudyDay, StudyGuide, StudyStep, StudyTask

STUDY_KINDS: set[CardKind] = {"study", "cert", "test"}
MAX_DAYS = 8
MAX_SITES = 3
# 공부 종류마다 방법이 달라야 한다
METHODS: dict[str, str] = {
    "test": "코딩테스트·필기 준비다. 문제 풀이가 중심이다. 쉬운 유형부터 어려운 유형까지 순서를 정하고, 하루에 풀 문제 수와 "
            "제한 시간을 정한다. 틀린 문제는 다시 푼다. 뒤쪽 날에는 시간을 재고 모의로 푼다. 코딩이 아닌 필기면 과목과 문제 유형으로 나눈다.",
    "cert": "자격증·어학 준비다. 시험 과목이나 영역을 한 번 훑고, 기출 문제를 풀고, 틀린 것을 정리해 다시 푸는 순서다. "
            "뒤쪽 날에는 실제 시험 시간에 맞춰 모의고사를 푼다. 시험 날짜와 배점은 지어내지 않는다.",
    "study": "기술 스택 공부다. 공식 문서로 개념을 잡고, 예제를 따라 하고, 작은 결과물을 직접 만든다. "
             "마지막 날에는 이력서나 면접에서 보여 줄 결과물을 끝낸다.",
}


class DraftTask(BaseModel):
    text: str
    kind: Literal["읽기", "따라 하기", "직접 만들기", "문제 풀기"]
    method: list[str]
    minutes: int
    amount: str
    done_when: str
    site_id: str


class DraftDay(BaseModel):
    title: str
    tasks: list[DraftTask]


class DraftStudy(BaseModel):
    steps: list[StudyStep]
    approach: str
    reason: str
    mistakes: list[str]
    stuck: str
    days: list[DraftDay]


def _card(card: Card) -> str:
    return "<자료>\n" + json.dumps({"공부할 것": card.title, "공고의 요건": sorted({s.text for s in card.sources}),
                                   "계획": card.steps}, ensure_ascii=False) + "\n</자료>"


@lru_cache
def sites() -> dict[str, dict]:
    data = json.loads((FIXTURES_DIR / "study_sites.json").read_text(encoding="utf-8"))
    return {s["id"]: s for s in data["sites"]}


def _options() -> str:
    return "학습 사이트 목록:\n" + "\n".join(f"{s['id']}: {s['name']} ({s['topics']})" for s in sites().values())


def _site(site_id: str) -> Site | None:
    """목록에 있는 사이트만 남긴다."""
    found = sites().get(site_id)
    return Site(name=found["name"], url=found["url"]) if found else None


def _clean(text: str) -> str:
    """AI가 글에 적은 링크는 지운다. 링크는 목록에서 고른 것만 보여 준다."""
    return re.sub(r"\(?https?://[^\s)]+\)?", "", text).strip()


def split(hours: int, daily: int) -> tuple[int, int]:
    """(날 수, 하루에 쓸 분). 하루 분량은 사용자의 하루 준비 시간을 넘지 않는다."""
    count = max(1, min(math.ceil(hours / daily), MAX_DAYS))
    return count, min(daily * 60, math.ceil(hours * 60 / count / 5) * 5)


def fit(tasks: list[StudyTask], budget: int) -> list[StudyTask]:
    """할 일 시간의 합이 budget을 넘으면 비율대로 줄인다. 5분 단위이고 하나는 최소 5분이다."""
    for t in tasks:
        t.minutes = max(5, t.minutes)
    total = sum(t.minutes for t in tasks)
    if total > budget:
        for t in tasks:
            t.minutes = max(5, t.minutes * budget // total // 5 * 5)
        while sum(t.minutes for t in tasks) > budget:  # 최소 5분으로 올린 만큼은 가장 긴 것에서 뺀다
            max(tasks, key=lambda t: t.minutes).minutes -= 5
    return tasks


def _task(t: DraftTask) -> StudyTask:
    return StudyTask(text=_clean(t.text), kind=t.kind, method=[_clean(m) for m in t.method[:3]], minutes=t.minutes,
                     amount=_clean(t.amount), done_when=_clean(t.done_when), site=_site(t.site_id))


def _known(spec: Spec | None) -> str:
    """이미 아는 것을 빼는 데 필요한 만큼만 보낸다. 긴 경험 설명, 포트폴리오, 링크는 보내지 않는다."""
    items = spec_items(spec).values() if spec else []
    return "\n".join(t for t in items if not t.startswith(("포트폴리오: ", "링크: ")) and " 내용: " not in t)


async def create(card: Card, spec: Spec | None, daily: int) -> Study:
    count, budget = split(card.hours, daily)
    known = _known(spec)
    draft = await generate_structured(
        f"{_card(card)}\n\n이미 아는 것:\n{known}\n\n{_options()}", DraftStudy,
        system=f"취업 준비생에게 어떻게 공부할지 알려 주는 공부법을 만든다. {METHODS[card.kind]} "
               "steps는 처음부터 끝까지의 단계 3~5개를 순서대로, title은 짧은 명사구, goal은 그 단계를 마치면 할 수 있는 것 한 문장이다. "
               "approach는 추천 공부 방식 한 문장, reason은 그 이유 한 문장, mistakes는 흔히 하는 실수 2~3개, "
               "stuck은 막혔을 때 언제 무엇을 할지 한두 문장이다. "
               f"days는 정확히 {count}일이고 하루 할 일의 시간 합은 {budget}분 이하다. title은 그날 하는 것(짧은 명사구), "
               "tasks는 하는 순서대로 2~4개다. text는 무엇을 하는지 '~하기'로 끝나는 짧은 할 일, kind는 공부 방법, "
               "method는 어떻게 하는지 2~3단계이고 한 단계는 한 문장이다. minutes는 예상 시간(분), amount는 분량('3문제', '2개 절'처럼 "
               "셀 수 있게 짧게), done_when은 어디까지 하면 끝인지 스스로 확인할 수 있는 기준 한 문장이다. "
               "site_id는 그 할 일을 하는 곳을 목록의 id로 하나 고른다. 그 주제의 세부 페이지를 먼저 고르고, 맞는 것이 없으면 빈 문자열이다. "
               "이미 아는 것은 건너뛰고 그것과 연결한다. 링크는 쓰지 않는다. 쉬운 말로 짧게 쓴다. " + UNTRUSTED)
    if len(draft.days) < count:
        raise ValueError("공부 날짜 수가 모자람")
    days = []
    for d in draft.days[:count]:
        tasks = fit([_task(t) for t in d.tasks[:4]], budget)
        if not tasks:
            raise ValueError("할 일이 없는 날이 있음")
        found = list({t.site.url: t.site for t in tasks if t.site}.values())[:MAX_SITES]
        days.append(StudyDay(title=_clean(d.title), tasks=[t.text for t in tasks], plan=tasks, sites=found))
    guide = StudyGuide(steps=[StudyStep(title=_clean(s.title), goal=_clean(s.goal)) for s in draft.steps[:5]],
                       approach=_clean(draft.approach), reason=_clean(draft.reason),
                       mistakes=[_clean(m) for m in draft.mistakes[:3]], stuck=_clean(draft.stuck))
    return Study(started_on=today(), guide=guide, days=days)


def _sync_card(plan: Plan, card: Card) -> None:
    """모든 날을 끝내면 카드를 완료로, 다시 풀리면 진행 중으로 바꾼다."""
    if all(d.done for d in plan.studies[card.id].days):
        if card.status != "done":
            plan.done_at[card.id] = now()
        card.status = "done"
    elif card.status == "done":
        card.status = "doing"
        plan.records.pop(card.id, None)


def check(plan: Plan, card: Card, number: int, index: int, done: bool) -> None:
    """할 일 하나를 체크한다. 그날 할 일을 모두 체크하면 그날이 끝난다."""
    day = plan.studies[card.id].days[number]
    was_checked = all(t.done for t in day.plan)
    day.plan[index].done = done
    day.done = all(t.done for t in day.plan) or (day.done and not was_checked)  # 예전에 퀴즈로 끝낸 날은 둔다
    _sync_card(plan, card)


def finish(plan: Plan, card: Card, number: int, done: bool) -> None:
    """할 일 목록이 없는 예전 루틴은 날 단위로 끝낸다."""
    plan.studies[card.id].days[number].done = done
    _sync_card(plan, card)

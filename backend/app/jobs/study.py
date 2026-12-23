"""공부 루틴: 날짜별 할 일, 그날의 요약과 문제, 퀴즈.

날짜 수와 채점, 완료 여부는 코드가 정한다. 학습 사이트는 확인한 목록(fixtures/study_sites.json)에서만 고른다.
"""

import json
import math
from functools import lru_cache

from pydantic import BaseModel

from app.config import FIXTURES_DIR
from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.plan import HOURS_PER_DAY
from app.jobs.sources import today
from app.llm.client import generate_structured
from app.schemas import Card, CardKind, Lesson, Plan, Problem, Quiz, Site, Spec, Study, StudyDay

STUDY_KINDS: set[CardKind] = {"study", "cert", "test"}
MAX_DAYS = 8
PASS_RATE = 2 / 3
MAX_SITES = 3


class DraftDay(BaseModel):
    title: str
    tasks: list[str]
    site_ids: list[str]


class DraftStudy(BaseModel):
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


def _pick(ids: list[str]) -> list[Site]:
    """목록에 있는 사이트만 남긴다."""
    return [Site(name=sites()[i]["name"], url=sites()[i]["url"]) for i in dict.fromkeys(ids) if i in sites()][:MAX_SITES]


async def create(card: Card, spec: Spec | None) -> Study:
    count = min(math.ceil(card.hours / HOURS_PER_DAY), MAX_DAYS)
    known = "\n".join(spec_items(spec).values()) if spec else ""
    draft = await generate_structured(
        f"{_card(card)}\n\n이미 아는 것:\n{known}\n\n{_options()}", DraftStudy,
        system=f"취업 준비생의 공부를 {count}일로 나눈다. 정확히 {count}일이고 하루는 {HOURS_PER_DAY}시간 안에 끝낼 분량이다. "
               "첫날은 핵심 개념과 간단한 실습으로 시작하고, 마지막 날은 이력서나 면접에서 보여 줄 수 있는 결과물이나 총정리로 끝낸다. "
               "이미 아는 것은 건너뛰고 그것과 연결한다. 자격증과 시험은 과목이나 유형별로 나눈다. "
               "title은 그날 배우는 것(짧은 명사구), tasks는 '~하기'로 끝나는 구체적인 할 일 3개다. 링크와 소요 시간은 쓰지 않는다. "
               "site_ids는 그날 내용을 직접 다루는 사이트를 목록의 id로 최대 3개 고른다. 전체 입문보다 그 주제의 세부 페이지를 먼저 고르고, "
               "맞는 것이 없으면 비운다. " + UNTRUSTED)
    if len(draft.days) < count:
        raise ValueError("공부 날짜 수가 모자람")
    return Study(started_on=today(), days=[StudyDay(title=d.title, tasks=d.tasks[:4], sites=_pick(d.site_ids)) for d in draft.days[:count]])


class DraftLesson(BaseModel):
    summary: list[str]
    problems: list[Problem]
    quiz: list[Quiz]
    site_ids: list[str]


async def write_lesson(card: Card, study: Study, number: int) -> Lesson:
    day = study.days[number]
    draft = await generate_structured(
        f"{_card(card)}\n\n전체 일정: {' / '.join(d.title for d in study.days)}\n오늘({number + 1}일차): {day.title}\n"
        f"오늘 할 일: {', '.join(day.tasks)}\n\n{_options()}", DraftLesson,
        system="오늘 배울 내용의 학습지를 만든다. summary는 처음 배우는 대학생이 읽고 이해할 핵심 5~7개이고, 하나에 한두 문장으로 "
               "용어의 뜻과 왜 쓰는지, 짧은 예나 명령을 함께 적는다. problems는 직접 해 보거나 면접에서 답해 볼 문제 3개와 모범 답이다. "
               "quiz는 summary만 읽으면 풀 수 있는 4지선다 3개다. answer는 정답의 번호(0~3)이고, 정답은 하나뿐이어야 하며, "
               "정답 위치를 섞고, explanation에 왜 맞는지 한 문장으로 쓴다. 보기 앞에 번호를 붙이지 않는다. "
               "확실하지 않은 버전, 시험 날짜, 배점은 적지 않는다. site_ids는 오늘 내용과 직접 관련된 사이트만 목록의 id로 최대 3개 고르고, "
               "맞는 것이 없으면 비운다. 본문에 링크를 쓰지 않는다. 해요체로 쓴다. " + UNTRUSTED)
    quiz = [q for q in draft.quiz if len(q.choices) == 4 and 0 <= q.answer < 4][:3]
    if not draft.summary or not quiz:
        raise ValueError("학습지가 비어 있음")
    return Lesson(summary=draft.summary, problems=draft.problems[:3], quiz=quiz,
                  sites=_pick(draft.site_ids))


def grade(plan: Plan, card: Card, number: int, answers: list[int]) -> None:
    """퀴즈를 채점한다. 3분의 2 이상 맞히면 그날을, 모든 날을 끝내면 카드를 완료로 바꾼다."""
    study = plan.studies[card.id]
    day = study.days[number]
    correct = sum(a == q.answer for a, q in zip(answers, day.lesson.quiz))
    day.answers = answers
    day.done = day.done or correct / len(day.lesson.quiz) >= PASS_RATE
    if all(d.done for d in study.days):
        card.status = "done"

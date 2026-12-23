"""모의 채용위원회: 가상 지원자 30명과 함께 심사받고, 조건을 하나씩 바꿔 다시 심사받는다.

지원서 작성, 점수, 토론은 LLM이 하고 순위와 순위 변화는 코드가 계산한다. 실제 합격률이 아니라 가상 순위다.
서버에 저장하지 않는다. 화면이 앞 단계의 결과를 들고 있다가 다음 단계에 보낸다.
"""

import asyncio
import json
import random
import re
from statistics import mean, median
from typing import Literal

from pydantic import BaseModel, Field

from app.jobs.analysis import UNTRUSTED, records
from app.jobs.portfolio import chunks
from app.llm.client import generate_structured
from app.schemas import CardView, Documents, SavedPosting, Spec

LEVELS = {"요건을 대부분 갖추고 관련 경험이 뚜렷한": 8, "요건을 절반쯤 갖춘": 14, "이제 막 준비를 시작해 요건을 조금만 갖춘": 8}
POOL = sum(LEVELS.values())
RUNS = 3  # 같은 조건을 반복해 심사하는 횟수. LLM 점수는 매번 조금씩 다르다
ANCHORS = 10  # 재심사에서 잣대로 보여 줄 지원자 수
CONTESTED = 3  # 내 지원서와 함께 토론할, 의견이 가장 갈린 지원자 수
MAX_SCENARIOS = 6
SCENARIO_KINDS = {"study", "cert", "work", "essay"}

JudgeId = Literal["lead", "hr", "skeptic"]
JUDGES: dict[JudgeId, str] = {
    "lead": "너는 채용하는 팀의 실무 팀장이다. 입사하면 바로 맡길 수 있는 일이 있는지, 직접 만들고 해결한 근거가 있는지를 가장 중요하게 본다.",
    "hr": "너는 인사 담당자다. 공고의 자격 요건을 갖췄는지, 협업과 성장 가능성, 자기소개서의 구체성을 가장 중요하게 본다.",
    "skeptic": "너는 반대 의견을 내는 심사위원이다. 근거 없이 적은 기술, 부풀린 표현, 빠진 필수 요건을 찾아 엄격하게 본다. 근거가 분명하면 인정한다.",
}


class Application(BaseModel):
    """이름, 학교, 링크를 가린 지원서. LLM 출력에도 쓰므로 기본값을 두지 않는다."""
    background: str
    skills: list[str]
    projects: list[str]
    experiences: list[str]
    certificates: list[str]
    essay: str


class Ranked(BaseModel):
    number: int  # 심사위원에게 보인 번호
    me: bool
    application: Application
    scores: dict[JudgeId, int]
    reasons: dict[JudgeId, str]
    average: float
    rank: int


class Turn(BaseModel):
    judge: JudgeId
    number: int
    text: str
    before: int
    after: int


class Verdict(BaseModel):
    ranking: list[Ranked]
    debate: list[Turn]


class Scenario(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    hours: int = Field(ge=1, le=500)
    kind: Literal["study", "cert", "work", "essay", "custom"] = "custom"


class Effect(Scenario):
    rank_before: int
    rank: int  # RUNS번 심사한 순위의 중앙값
    best: int
    worst: int
    score_change: float
    reason: str


class JudgeRequest(BaseModel):
    applicants: list[Application] = Field(min_length=POOL, max_length=POOL)


class WhatIfRequest(BaseModel):
    ranking: list[Ranked] = Field(min_length=POOL + 1, max_length=POOL + 1)
    custom: Scenario | None = None  # 없으면 내 일정에 남은 준비를 모두 시험한다


class DraftPool(BaseModel):
    applicants: list[Application]


class DraftScore(BaseModel):
    number: int
    score: int
    reason: str


class DraftScores(BaseModel):
    scores: list[DraftScore]


class DraftTurn(BaseModel):
    number: int
    text: str
    score: int


class DraftDebate(BaseModel):
    turns: list[DraftTurn]


def _posting(saved: SavedPosting) -> str:
    p = saved.posting
    data = {"회사": p.org, "공고": p.title, "유형": p.type, "키워드": p.tags,
            "요건": [{"내용": r.text, "구분": r.kind} for r in saved.analysis.requirements]}
    return "공고: " + json.dumps(data, ensure_ascii=False)


def _dump(items: list[dict]) -> str:
    return json.dumps(items, ensure_ascii=False)


# ---------- 1. 가상 지원자 ----------

async def make_pool(saved: SavedPosting) -> list[Application]:
    async def group(level: str, count: int) -> list[Application]:
        made: list[Application] = []
        for attempt in range(3):  # 부탁한 수보다 적게 만들 때가 있다
            need = count - len(made)
            draft = await generate_structured(
                f"<자료>\n{_posting(saved)}\n</자료>\n\n{level} 지원자 {need}명을 만든다." + (f" ({attempt + 1}번째 요청)" if attempt else ""),
                DraftPool,
                system="이 공고에 지원할 법한 가상의 대학생·신입 지원자를 만든다. 전공, 기술, 프로젝트, 활동이 서로 뚜렷하게 다르게 한다. "
                       "이름, 학교 이름, 성별, 나이, 출신 지역은 적지 않는다. background는 '컴퓨터공학 4학년, 학점 3.6/4.5' 형식이다. "
                       "projects는 역할, 쓴 기술, 성과를 담은 한 문장씩 0~3개, experiences와 certificates는 0~3개다. "
                       "실제 지원자처럼 강점과 빈틈이 섞이게 하고 과장하지 않는다. essay는 자기소개서의 핵심을 지원자 말투로 2문장 이내로 쓴다. "
                       "수준을 설명하는 말은 지원서에 적지 않는다. " + UNTRUSTED)
            made += draft.applicants[:need]
            if len(made) == count:
                return made
        raise RuntimeError("가상 지원자를 모두 만들지 못했다")

    groups = await asyncio.gather(*(group(level, n) for level, n in LEVELS.items()))
    pool = [a for g in groups for a in g]
    random.Random(7).shuffle(pool)  # 수준 순서가 드러나지 않게. 녹화본을 재생할 수 있게 순서는 고정한다
    return pool


def my_application(spec: Spec, docs: Documents) -> Application:
    names = [spec.name, *(s.name for s in [*spec.high_schools, *spec.universities])]

    def hide(text: str) -> str:
        text = re.sub(r"(?:https?://|www\.)\S+", "(링크)", text)
        for name in filter(None, names):
            text = text.replace(name, "○○")
        return text

    background = [", ".join(filter(None, [u.major, u.status, u.gpa and f"학점 {'/'.join(filter(None, [u.gpa, u.gpa_max]))}"]))
                  for u in spec.universities]
    return Application(
        background="; ".join(filter(None, background)) or "적지 않음",
        skills=spec.skills,
        projects=[hide(c) for c in chunks(spec.portfolio.text)] if spec.portfolio else [],
        experiences=[hide(". ".join([r.head, *r.details])) for r in records(spec)],
        certificates=[*(c.name for c in spec.certificates if c.name),
                      *(" ".join(filter(None, [x.test, x.score])) for x in spec.languages)],
        essay=hide("\n".join(w.text for w in docs.essays.values() if w.text.strip())[:2000]) or "아직 쓰지 않음")


# ---------- 2. 심사와 토론 ----------

SCALE = ("점수는 0~100의 정수다. 필수 요건을 모두 근거와 함께 갖추면 80점 이상, 절반쯤이면 50점 안팎, 거의 없으면 30점 아래다. "
         "같은 점수를 몰아 주지 말고 1점 단위로 구분한다. ")


async def _score(judge: JudgeId, saved: SavedPosting, applications: list[tuple[int, Application]]) -> dict[int, DraftScore]:
    want = {n for n, _ in applications}
    data = _dump([{"번호": n, **a.model_dump()} for n, a in applications])
    for attempt in range(2):  # 빠뜨린 지원자가 있으면 한 번 더 심사한다
        draft = await generate_structured(
            f"<자료>\n{_posting(saved)}\n지원서: {data}\n</자료>" + ("\n빠뜨린 지원자 없이 모두 심사한다." if attempt else ""), DraftScores,
            system=JUDGES[judge] + f" 이름을 가린 지원서 {len(want)}개를 하나도 빠짐없이 심사한다. " + SCALE
            + "reason은 점수를 준 까닭을 25자 안팎으로 쓴다. " + UNTRUSTED)
        got = {s.number: s for s in draft.scores if s.number in want}
        if len(got) == len(want):
            return got
    raise RuntimeError("심사하지 않은 지원자가 있다")


def _clamp(score: float) -> float:
    return min(max(score, 0), 100)


def rank_of(score: float, others: list[float]) -> int:
    return 1 + sum(o > score for o in others)


async def judge(saved: SavedPosting, mine: Application, pool: list[Application]) -> Verdict:
    order = [*((False, a) for a in pool), (True, mine)]
    random.Random(11).shuffle(order)  # 심사위원은 어느 것이 내 지원서인지 모른다
    numbered = {n: item for n, item in enumerate(order, 1)}
    results = await asyncio.gather(*(_score(j, saved, [(n, a) for n, (_, a) in numbered.items()]) for j in JUDGES))
    first = dict(zip(JUDGES, results))
    scores = {n: {j: int(_clamp(first[j][n].score)) for j in JUDGES} for n in numbered}

    me = next(n for n, (is_me, _) in numbered.items() if is_me)
    split = sorted((n for n in numbered if n != me), key=lambda n: min(scores[n].values()) - max(scores[n].values()))
    topics = sorted([me, *split[:CONTESTED]])
    debate: list[Turn] = []
    # 반대 위원이 먼저 문제를 제기하고, 두 위원이 답한 뒤, 반대 위원이 다시 판단한다
    for j in ("skeptic", "lead", "hr", "skeptic"):
        data = _dump([{"번호": n, "지원서": numbered[n][1].model_dump(), "지금 점수": {JUDGE_NAMES[k]: v for k, v in scores[n].items()},
                       "첫 심사 이유": {JUDGE_NAMES[k]: first[k][n].reason for k in JUDGES}} for n in topics])
        said = _dump([{"위원": JUDGE_NAMES[t.judge], "번호": t.number, "발언": t.text} for t in debate])
        draft = await generate_structured(
            f"<자료>\n{_posting(saved)}\n토론할 지원자: {data}\n지금까지 나온 말: {said}\n</자료>", DraftDebate,
            system=JUDGES[j] + f" 채용위원회 토론에서 너({JUDGE_NAMES[j]})의 차례다. 지원자마다 한 번씩 말한다. 다른 위원의 말이 있으면 "
                   "그 말에 직접 답하고, 지원서에 적힌 사실을 근거로 동의하거나 반박한다. text는 해요체 1~2문장이고, 지원자는 '이 지원자'라고 부른다. "
                   "score는 토론을 듣고 정한 네 점수다. 설득됐을 때만 바꾸고 아니면 그대로 둔다. " + SCALE + UNTRUSTED)
        for t in {t.number: t for t in draft.turns if t.number in topics}.values():
            after = int(_clamp(t.score))
            debate.append(Turn(judge=j, number=t.number, text=t.text, before=scores[t.number][j], after=after))
            scores[t.number][j] = after

    average = {n: round(mean(s.values()), 1) for n, s in scores.items()}
    ranking = [Ranked(number=n, me=is_me, application=a, scores=scores[n], reasons={j: first[j][n].reason for j in JUDGES},
                      average=average[n], rank=rank_of(average[n], [v for k, v in average.items() if k != n]))
               for n, (is_me, a) in numbered.items()]
    return Verdict(ranking=sorted(ranking, key=lambda r: (r.rank, r.number)), debate=debate)


JUDGE_NAMES: dict[JudgeId, str] = {"lead": "실무 팀장", "hr": "인사 담당자", "skeptic": "반대 위원"}


# ---------- 3. 조건을 바꿔 재심사 ----------

def scenarios_of(cards: list[CardView], posting_id: str) -> list[Scenario]:
    """내 일정에서 이 공고에 남은 준비. 마감 전에 딸 수 없는 자격증은 뺀다."""
    left = [c for c in cards if posting_id in c.posting_ids and c.status != "done" and c.kind in SCENARIO_KINDS
            and not (c.exam and c.exam.in_time is False)]
    left.sort(key=lambda c: (c.kind == "essay", c.title))  # 공부와 자격증을 먼저 시험한다
    return [Scenario(title=c.title[:200], hours=max(c.hours, 1), kind=c.kind) for c in left[:MAX_SCENARIOS]]


def _variant(mine: Application, s: Scenario) -> dict:
    """바꾼 조건 하나만 다른 지원서."""
    data = mine.model_dump()
    if s.kind == "essay":
        data["essay"] += f" (자기소개서 보완: '{s.title}'을 마쳐, 위 경험을 공고 요건에 맞춰 구체적으로 썼다. 새로운 경험은 없다.)"
    elif s.kind == "cert":
        data["certificates"] = [*data["certificates"], f"{s.title} (취득 완료)"]
    else:
        data["experiences"] = [*data["experiences"], f"'{s.title}' 완료 ({s.hours}시간 준비, 실무 경험은 아님)"]
    return data


async def what_if(saved: SavedPosting, ranking: list[Ranked], scenarios: list[Scenario]) -> list[Effect]:
    """원래 지원서도 매번 함께 심사해 그 차이만 내 점수에 더한다. LLM 점수의 흔들림이 순위 변화로 보이지 않게 한다."""
    mine = next(r for r in ranking if r.me)
    others = sorted((r for r in ranking if not r.me), key=lambda r: (r.rank, r.number))
    anchors = [others[round(i * (len(others) - 1) / (ANCHORS - 1))] for i in range(ANCHORS)]
    variants = [mine.application.model_dump(), *(_variant(mine.application, s) for s in scenarios)]

    async def review(j: JudgeId, run: int) -> dict[int, DraftScore]:
        order = list(range(len(variants)))
        random.Random(run).shuffle(order)  # 순서와 번호로 원래 지원서를 알아채지 못하게 한다
        seen = _dump([{"점수": r.scores[j], **r.application.model_dump()} for r in anchors])
        data = _dump([{"번호": n, **variants[v]} for n, v in enumerate(order, 1)])
        draft = await generate_structured(
            f"{run + 1}회차 심사\n<자료>\n{_posting(saved)}\n이미 심사한 지원자: {seen}\n심사할 지원서: {data}\n</자료>", DraftScores,
            system=JUDGES[j] + " 이미 심사한 지원자들의 점수와 같은 잣대로, 심사할 지원서를 하나도 빠짐없이 심사한다. 지원서들은 거의 같고 일부만 다르다. "
                   "다른 부분이 이 공고의 요건을 실제로 채우는 만큼만 점수를 다르게 주고, 도움이 되지 않으면 같은 점수를 준다. " + SCALE
                   + "reason은 다른 부분이 점수에 준 영향을 40자 안팎의 해요체로 쓰고, 번호나 다른 지원서는 언급하지 않는다. " + UNTRUSTED)
        got = {order[s.number - 1]: s for s in draft.scores if 1 <= s.number <= len(order)}
        if len(got) < len(order):
            raise RuntimeError("심사하지 않은 지원서가 있다")
        return got

    jobs = [(j, run) for run in range(RUNS) for j in JUDGES]
    reviews = dict(zip(jobs, await asyncio.gather(*(review(j, run) for j, run in jobs))))
    averages = [r.average for r in others]
    effects = []
    for v, s in enumerate(scenarios, 1):
        changes = [mean(_clamp(reviews[j, run][v].score) - _clamp(reviews[j, run][0].score) for j in JUDGES) for run in range(RUNS)]
        ranks = [rank_of(round(_clamp(mine.average + c), 1), averages) for c in changes]
        effects.append(Effect(**s.model_dump(), rank_before=mine.rank, rank=int(median(ranks)), best=min(ranks), worst=max(ranks),
                              score_change=round(median(changes), 1), reason=reviews["lead", 0][v].reason))
    return sorted(effects, key=lambda e: (-(e.rank_before - e.rank) / e.hours, -e.score_change / e.hours))

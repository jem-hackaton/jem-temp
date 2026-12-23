"""모의 채용위원회: 가상 지원자 30명과 서류 심사를 받고, 원하면 AI 면접 점수를 더해 최종 순위를 매긴다. 조건을 하나씩 바꿔 다시 심사받는다.

지원서 작성, 점수, 토론은 LLM이 하고 순위와 순위 변화는 코드가 계산한다. 가상 지원자의 면접 점수는 코드가 서류 점수 근처에서 뽑는다. 실제 합격률이 아니라 가상 순위다.
서버에 저장하지 않는다. 화면이 앞 단계의 결과를 들고 있다가 다음 단계에 보낸다.
"""

import asyncio
import json
import random
import re
from itertools import combinations
from statistics import mean, median
from typing import Literal

from pydantic import BaseModel, Field

from app.jobs.analysis import UNTRUSTED, records
from app.jobs.portfolio import chunks
from app.jobs.writing import questions_of
from app.llm.client import generate_structured
from app.schemas import CardView, Documents, SavedPosting, Spec, Trial

LEVELS = {"상": "요건을 대부분 갖추고 관련 경험이 뚜렷하다", "중": "요건을 절반쯤 갖췄다", "하": "이제 막 준비를 시작해 요건을 조금만 갖췄다"}
POOL = 30
# 공고 유형별 (상, 중, 하) 인원. 실제 통계가 아닌 가정이다
LEVEL_COUNTS: dict[str, tuple[int, int, int]] = {
    "job": (12, 13, 5), "intern_conversion": (10, 14, 6), "intern": (8, 14, 8), "intern_experience": (6, 14, 10),
    "contest": (8, 14, 8), "bootcamp": (4, 12, 14), "club": (4, 12, 14),
}
TRAITS = [
    "관련 분야에서 인턴을 해 본 사람", "부트캠프나 직무 교육을 마친 사람", "다른 전공에서 이 직무로 바꾸려는 사람",
    "공모전이나 대회에서 상을 받은 사람", "학점과 이론은 강하지만 실전 경험이 적은 사람", "혼자 만든 개인 프로젝트가 많은 사람",
    "동아리나 팀 활동을 이끈 사람", "계약직이나 아르바이트로 짧게 일해 본 사람",
    "경험에 비해 자기소개서가 추상적인 사람", "경험은 적지만 자기소개서가 구체적이고 솔직한 사람",
]
ALIASES = [
    "강하람", "고은결", "권나루", "김새벽", "남이든", "노아름", "류다온", "문가온", "박한결", "배도담",
    "백시우", "서라온", "손지안", "송해담", "신로운", "안유하", "양서우", "오늘찬", "유하율", "윤슬아",
    "이도윤", "임채운", "장이음", "전누리", "정다솔", "조은새", "차보람", "최마루", "한별하", "홍단우",
]
BATCH = 5  # 한 번에 부탁하는 지원자 수. 많으면 내용이 짧아지고 서로 비슷해진다
PAPER_WEIGHT, INTERVIEW_WEIGHT = 0.4, 0.6
INTERVIEW_SPREAD = 10  # 가상 지원자의 면접 점수는 서류 점수에서 이만큼까지 벗어난다
INTERVIEW_MIN, INTERVIEW_MAX = 30, 95
RUNS = 3  # 같은 조건을 반복해 심사하는 횟수. LLM 점수는 매번 조금씩 다르다
ANCHORS = 10  # 재심사에서 잣대로 보여 줄 지원자 수
CONTESTED = 3  # 내 지원서와 함께 토론할, 의견이 가장 갈린 지원자 수
MAX_SCENARIOS = 6
MAX_COMBOS = 5  # 한 번에 시험할, 준비 2개 이상의 조합 수
PLACEBOS = ("캘리그라피 배우기", "분재 가꾸기")  # 직무와 무관한 가짜 준비. 디자인 공고에는 뒤의 것을 쓴다
SCENARIO_KINDS = {"study", "cert", "work"}  # 자소서는 모두 써야 심사를 시작하므로 시험하지 않는다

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
    essays: list[str]  # 문항 순서대로 쓴 답


class Applicant(Application):
    """화면에만 보여 줄 가명과 소개를 붙인 가상 지원자. 둘 다 심사위원에게는 보내지 않는다."""
    alias: str
    tagline: str


class Ranked(BaseModel):
    number: int  # 심사위원에게 보인 번호
    me: bool
    alias: str | None  # 나는 None
    tagline: str | None
    application: Application
    scores: dict[JudgeId, int]
    reasons: dict[JudgeId, str]
    average: float  # 서류 점수
    rank: int  # 서류 순위
    interview: int | None = None  # 아래는 면접까지 봤을 때만 있다
    total: float | None = None
    final_rank: int | None = None


class Turn(BaseModel):
    judge: JudgeId
    number: int
    text: str
    before: int
    after: int


class Verdict(BaseModel):
    questions: list[str]  # 자기소개서 문항
    ranking: list[Ranked]
    debate: list[Turn]


class Scenario(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    hours: int = Field(ge=1, le=500)
    kind: Literal["study", "cert", "work", "custom"] = "custom"
    card_id: str | None = None  # 일정의 준비 카드. 직접 적은 조건은 null


class Check(BaseModel):
    """같은 심사에 몰래 섞은 대조군. 숫자는 회차마다 원래 지원서와 벌어진 점수다."""
    twin: list[float]  # 원래 지원서와 똑같은 지원서
    placebo: list[float]  # 직무와 무관한 준비를 넣은 지원서
    placebo_title: str
    noise: float  # 대조군이 가장 크게 벌어진 점수. 이보다 큰 변화만 효과로 본다


class Measured(BaseModel):
    rank_before: int
    rank: int  # RUNS번 심사한 서류 순위의 중앙값
    best: int
    worst: int
    score_change: float
    changes: list[float]  # 회차마다 바뀐 점수
    check: Check
    grade: Literal["clear", "unsure", "none"]
    final_before: int | None = None  # 면접까지 봤을 때, 면접 점수는 그대로 두고 서류 점수만 바꾼 최종 순위
    final_rank: int | None = None


class Effect(Scenario, Measured):
    reason: str


class JudgeRequest(BaseModel):
    applicants: list[Applicant] = Field(min_length=POOL, max_length=POOL)


class RankingRequest(BaseModel):
    ranking: list[Ranked] = Field(min_length=POOL + 1, max_length=POOL + 1)


class FinalRequest(RankingRequest):
    interview_id: str  # 가져온 AI 면접 기록
    effects: list[Effect] = Field(default=[], max_length=100)  # 이미 시험한 준비. 최종 순위를 붙여 돌려준다


class Final(BaseModel):
    ranking: list[Ranked]
    effects: list[Effect]


class WhatIfRequest(RankingRequest):
    custom: Scenario | None = None  # 없으면 내 일정에 남은 준비를 모두 시험한다


class ComboRequest(RankingRequest):
    effects: list[Effect] = Field(max_length=100)  # 하나씩 시험한 결과


class DraftApplicant(BaseModel):
    number: int
    background: str
    skills: list[str]
    projects: list[str]
    experiences: list[str]
    certificates: list[str]
    essays: list[str]
    tagline: str


class DraftPool(BaseModel):
    applicants: list[DraftApplicant]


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

def profiles(saved: SavedPosting) -> list[dict]:
    """만들 지원자 30명의 설계. 유형, 수준, 잘하는 요건과 부족한 요건을 코드가 나눠 서로 비슷해지지 않게 한다."""
    levels = [level for level, n in zip(LEVELS, LEVEL_COUNTS[saved.posting.type]) for _ in range(n)]
    random.Random(7).shuffle(levels)  # 수준 순서가 드러나지 않게. 녹화본을 재생할 수 있게 순서는 고정한다
    needs = [r.text for r in saved.analysis.requirements]
    out = []
    for i, level in enumerate(levels):
        profile = {"번호": i + 1, "수준": LEVELS[level], "유형": TRAITS[i % len(TRAITS)]}
        if len(needs) > 1:
            strong = (i + i // len(TRAITS)) % len(needs)  # 같은 유형끼리는 강점이 다르게
            weak = (strong + 1 + i % (len(needs) - 1)) % len(needs)
            profile |= {"가장 자신 있는 요건": needs[strong], "가장 부족한 요건": needs[weak]}
        out.append(profile)
    return out


async def make_pool(saved: SavedPosting, questions: list[str]) -> list[Applicant]:
    # 오늘 날짜를 쓰면 다음 날 녹화본을 재생할 수 없어서 공고 마감일을 기준으로 한다
    until = saved.posting.deadline or saved.saved_at[:10]
    async def group(batch: list[dict]) -> dict[int, DraftApplicant]:
        made: dict[int, DraftApplicant] = {}
        for attempt in range(3):  # 부탁한 지원자나 문항을 빠뜨릴 때가 있다
            left = [p for p in batch if p["번호"] not in made]
            draft = await generate_structured(
                f"<자료>\n{_posting(saved)}\n자기소개서 문항: {json.dumps(questions, ensure_ascii=False)}\n</자료>\n\n만들 지원자: {_dump(left)}"
                + (f"\n({attempt + 1}번째 요청)" if attempt else ""),
                DraftPool,
                system="이 공고에 지원할 법한 가상의 대학생·신입 지원자를 '만들 지원자'의 설계대로 한 명씩 만든다. number는 설계의 번호다. "
                       "설계에 맞게 전공, 기술, 프로젝트 주제, 활동을 서로 뚜렷하게 다르게 한다. 이름, 학교 이름, 성별, 나이, 출신 지역은 적지 않는다. "
                       "background는 '컴퓨터공학 4학년, 학점 3.6/4.5' 형식이고 전공과 학점은 설계에 맞게 정한다. "
                       "projects는 0~3개이고, 하나마다 '이름 (기간, 역할)'로 시작해 쓴 기술, 겪은 문제와 해결 방법, 성과를 2~3문장으로 쓴다. "
                       "experiences는 0~3개이고, 인턴·근무·교육·활동마다 기간, 맡은 일, 결과를 1~2문장으로 쓴다. certificates는 0~3개다. "
                       f"기간은 모두 {until} 이전 2년 안의 'YYYY.MM~YYYY.MM'으로 쓴다. "
                       "수준이 낮으면 개수를 줄이고, 기간이 짧거나 성과 수치가 없는 것도 섞는다. 실제 지원자처럼 강점과 빈틈이 섞이게 하고 과장하지 않는다. "
                       f"essays는 자기소개서 문항 순서대로 답을 정확히 {len(questions)}개 쓴다. 답은 지원자 말투로 200자 안팎이고, "
                       "위에 만든 경험과 어긋나지 않게 쓴다. tagline은 이 지원자를 소개하는 20자 안팎의 명사구다. "
                       "수준, 유형처럼 설계를 설명하는 말은 지원서에 그대로 적지 않는다. " + UNTRUSTED)
            wanted = {p["번호"] for p in left}
            made |= {a.number: a for a in draft.applicants if a.number in wanted and len(a.essays) == len(questions)}
            if len(made) == len(batch):
                return made
        raise RuntimeError("가상 지원자를 모두 만들지 못했다")

    plan = profiles(saved)
    groups = await asyncio.gather(*(group(plan[i:i + BATCH]) for i in range(0, POOL, BATCH)))
    made = {n: a for g in groups for n, a in g.items()}
    return [Applicant(alias=alias, **made[n].model_dump(exclude={"number"})) for n, alias in enumerate(ALIASES, 1)]


def missing_essays(docs: Documents) -> list[str]:
    """아직 답을 쓰지 않은 문항."""
    return [q.text for q in questions_of(docs) if not (q.text in docs.essays and docs.essays[q.text].text.strip())]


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
        essays=[hide(docs.essays[q.text].text[:2000]) for q in questions_of(docs)])


# ---------- 2. 심사와 토론 ----------

SCALE = ("점수는 0~100의 정수다. 필수 요건을 모두 근거와 함께 갖추면 80점 이상, 절반쯤이면 50점 안팎, 거의 없으면 30점 아래다. "
         "같은 점수를 몰아 주지 말고 1점 단위로 구분한다. 글의 길이는 점수에 넣지 않고 담긴 사실만 본다. ")


def _asked(questions: list[str]) -> str:
    return "자기소개서 문항(essays는 이 순서대로 쓴 답): " + json.dumps(questions, ensure_ascii=False)


async def _score(judge: JudgeId, saved: SavedPosting, questions: list[str], applications: list[tuple[int, Application]]) -> dict[int, DraftScore]:
    want = {n for n, _ in applications}
    data = _dump([{"번호": n, **a.model_dump()} for n, a in applications])
    for attempt in range(2):  # 빠뜨린 지원자가 있으면 한 번 더 심사한다
        draft = await generate_structured(
            f"<자료>\n{_posting(saved)}\n{_asked(questions)}\n지원서: {data}\n</자료>" + ("\n빠뜨린 지원자 없이 모두 심사한다." if attempt else ""), DraftScores,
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


async def judge(saved: SavedPosting, questions: list[str], mine: Application, pool: list[Applicant]) -> Verdict:
    order: list[tuple[Applicant | None, Application]] = [
        *((a, Application(**a.model_dump(include=set(Application.model_fields)))) for a in pool), (None, mine)]
    random.Random(11).shuffle(order)  # 심사위원은 어느 것이 내 지원서인지 모른다
    numbered = {n: item for n, item in enumerate(order, 1)}
    results = await asyncio.gather(*(_score(j, saved, questions, [(n, a) for n, (_, a) in numbered.items()]) for j in JUDGES))
    first = dict(zip(JUDGES, results))
    scores = {n: {j: int(_clamp(first[j][n].score)) for j in JUDGES} for n in numbered}

    me = next(n for n, (made, _) in numbered.items() if made is None)
    split = sorted((n for n in numbered if n != me), key=lambda n: min(scores[n].values()) - max(scores[n].values()))
    topics = sorted([me, *split[:CONTESTED]])
    debate: list[Turn] = []
    # 반대 위원이 먼저 문제를 제기하고, 두 위원이 답한 뒤, 반대 위원이 다시 판단한다
    for j in ("skeptic", "lead", "hr", "skeptic"):
        data = _dump([{"번호": n, "지원서": numbered[n][1].model_dump(), "지금 점수": {JUDGE_NAMES[k]: v for k, v in scores[n].items()},
                       "첫 심사 이유": {JUDGE_NAMES[k]: first[k][n].reason for k in JUDGES}} for n in topics])
        said = _dump([{"위원": JUDGE_NAMES[t.judge], "번호": t.number, "발언": t.text} for t in debate])
        draft = await generate_structured(
            f"<자료>\n{_posting(saved)}\n{_asked(questions)}\n토론할 지원자: {data}\n지금까지 나온 말: {said}\n</자료>", DraftDebate,
            system=JUDGES[j] + f" 채용위원회 토론에서 너({JUDGE_NAMES[j]})의 차례다. 지원자마다 한 번씩 말한다. 다른 위원의 말이 있으면 "
                   "그 말에 직접 답하고, 지원서에 적힌 사실을 근거로 동의하거나 반박한다. text는 해요체 1~2문장이고, 지원자는 '이 지원자'라고 부른다. "
                   "score는 토론을 듣고 정한 네 점수다. 설득됐을 때만 바꾸고 아니면 그대로 둔다. " + SCALE + UNTRUSTED)
        for t in {t.number: t for t in draft.turns if t.number in topics}.values():
            after = int(_clamp(t.score))
            debate.append(Turn(judge=j, number=t.number, text=t.text, before=scores[t.number][j], after=after))
            scores[t.number][j] = after

    average = {n: round(mean(s.values()), 1) for n, s in scores.items()}
    ranking = [Ranked(number=n, me=made is None, alias=made and made.alias, tagline=made and made.tagline, application=a,
                      scores=scores[n], reasons={j: first[j][n].reason for j in JUDGES},
                      average=average[n], rank=rank_of(average[n], [v for k, v in average.items() if k != n]))
               for n, (made, a) in numbered.items()]
    return Verdict(questions=questions, ranking=sorted(ranking, key=lambda r: (r.rank, r.number)), debate=debate)


JUDGE_NAMES: dict[JudgeId, str] = {"lead": "실무 팀장", "hr": "인사 담당자", "skeptic": "반대 위원"}


# ---------- 3. 면접 점수와 최종 순위 ----------

def _total(paper: float, interview: int) -> float:
    return round(PAPER_WEIGHT * paper + INTERVIEW_WEIGHT * interview, 1)


def _draw_interview(paper: float) -> int:
    """가상 지원자의 면접 점수. 서류를 잘 쓴 사람이 대체로 면접도 잘 보지만 뒤집힐 수도 있게 한다."""
    low, high = (round(min(max(paper + d, INTERVIEW_MIN), INTERVIEW_MAX)) for d in (-INTERVIEW_SPREAD, INTERVIEW_SPREAD))
    return random.randint(low, high)


def with_final[M: Measured](effect: M, ranking: list[Ranked]) -> M:
    """면접까지 봤으면 이 준비로 바뀌는 최종 순위를 붙인다."""
    mine = next(r for r in ranking if r.me)
    if mine.interview is None:
        return effect
    total = _total(round(_clamp(mine.average + effect.score_change), 1), mine.interview)
    return effect.model_copy(update={"final_before": mine.final_rank,
                                     "final_rank": rank_of(total, [r.total for r in ranking if not r.me])})


def finalize(ranking: list[Ranked], my_interview: int) -> list[Ranked]:
    """면접을 다시 봤으면 가상 지원자의 점수는 그대로 두고 내 점수만 바꾼다."""
    scored = []
    for r in ranking:
        interview = my_interview if r.me else r.interview if r.interview is not None else _draw_interview(r.average)
        scored.append(r.model_copy(update={"interview": interview, "total": _total(r.average, interview)}))
    totals = [r.total for r in scored]
    done = [r.model_copy(update={"final_rank": rank_of(r.total, totals)}) for r in scored]
    return sorted(done, key=lambda r: (r.final_rank, r.rank, r.number))


# ---------- 4. 조건을 바꿔 재심사 ----------

def scenarios_of(cards: list[CardView], posting_id: str) -> list[Scenario]:
    """내 일정에서 이 공고에 남은 준비. 마감 전에 딸 수 없는 자격증은 뺀다."""
    left = [c for c in cards if posting_id in c.posting_ids and c.status != "done" and c.kind in SCENARIO_KINDS
            and not (c.exam and c.exam.in_time is False)]
    left.sort(key=lambda c: c.title)
    return [Scenario(title=c.title[:200], hours=max(c.hours, 1), kind=c.kind, card_id=c.id) for c in left[:MAX_SCENARIOS]]


def _variant(mine: Application, parts: list[Scenario]) -> dict:
    """parts를 끝낸 것만 다른 지원서."""
    data = mine.model_dump()
    for s in parts:
        if s.kind == "cert":
            data["certificates"].append(f"{s.title} (취득 완료)")
        elif s.kind == "custom":  # "Docker를 배웠다면?"은 "Docker를 배웠다"로 적는다
            data["experiences"].append(f"{re.sub(r'다면[ ?]*$', '다', s.title)} ({s.hours}시간 준비, 실무 경험은 아님)")
        else:
            data["experiences"].append(f"'{s.title}' 완료 ({s.hours}시간 준비, 실무 경험은 아님)")
    return data


def grade_of(changes: list[float], noise: float, ranks: list[int], before: int) -> Literal["clear", "unsure", "none"]:
    if median(changes) <= noise or median(ranks) >= before:
        return "none"
    return "clear" if min(changes) > noise and max(ranks) < before else "unsure"


async def _experiment(saved: SavedPosting, questions: list[str], ranking: list[Ranked], tries: list[list[Scenario]]) -> list[tuple[Measured, str]]:
    """조건을 바꾼 지원서들을 원래 지원서, 쌍둥이, 가짜 준비와 섞어 RUNS번 심사한다. 원래 지원서와의 차이만 내 점수에 더한다.

    지원서들이 거의 같다고 심사위원에게 알려 주지 않는다. 알려 주면 쌍둥이에 늘 같은 점수를 줘서 우연의 크기를 잴 수 없다 (ADR 0041).
    함께 심사하는 지원서가 달라지면 잣대도 달라진다. 서로 견줄 조건은 반드시 한 번에 넘긴다.
    """
    mine = next(r for r in ranking if r.me)
    others = sorted((r for r in ranking if not r.me), key=lambda r: (r.rank, r.number))
    anchors = [others[round(i * (len(others) - 1) / (ANCHORS - 1))] for i in range(ANCHORS)]
    placebo = Scenario(title=PLACEBOS["디자인" in _posting(saved)], hours=8, kind="study")
    variants = [_variant(mine.application, parts) for parts in ([], [], [placebo], *tries)]

    async def review(j: JudgeId, run: int) -> dict[int, DraftScore]:
        order = list(range(len(variants)))
        random.Random(run).shuffle(order)  # 순서와 번호로 원래 지원서를 알아채지 못하게 한다
        seen = _dump([{"점수": r.scores[j], **r.application.model_dump()} for r in anchors])
        data = _dump([{"번호": n, **variants[v]} for n, v in enumerate(order, 1)])
        for _ in range(2):  # 빠뜨린 지원서가 있으면 한 번 더 심사한다
            draft = await generate_structured(
                f"{run + 1}회차 심사\n<자료>\n{_posting(saved)}\n{_asked(questions)}\n이미 심사한 지원자: {seen}\n심사할 지원서: {data}\n</자료>", DraftScores,
                system=JUDGES[j] + " 이미 심사한 지원자들의 점수와 같은 잣대로, 심사할 지원서를 하나도 빠짐없이 심사한다. " + SCALE
                       + "reason은 활동과 자격증 가운데 점수에 가장 영향을 준 것과 그 까닭을 40자 안팎의 해요체로 쓰고, 번호나 다른 지원서는 언급하지 않는다. " + UNTRUSTED)
            got = {order[s.number - 1]: s for s in draft.scores if 1 <= s.number <= len(order)}
            if len(got) == len(order):
                return got
        raise RuntimeError("심사하지 않은 지원서가 있다")

    jobs = [(j, run) for run in range(RUNS) for j in JUDGES]
    reviews = dict(zip(jobs, await asyncio.gather(*(review(j, run) for j, run in jobs))))
    points = [[mean(_clamp(reviews[j, run][v].score) for j in JUDGES) for run in range(RUNS)] for v in range(len(variants))]
    original, twin = points[0], points[1]
    # 똑같은 두 지원서의 평균과 견줘 기준 점수의 흔들림을 줄인다
    changes = [[round(p - (a + b) / 2, 1) for p, a, b in zip(ps, original, twin)] for ps in points[2:]]
    twins = [round(b - a, 1) for a, b in zip(original, twin)]
    check = Check(twin=twins, placebo=changes[0], placebo_title=placebo.title, noise=max(map(abs, twins + changes[0])))
    averages = [r.average for r in others]
    out = []
    for v, change in enumerate(changes[1:], 3):
        ranks = [rank_of(round(_clamp(mine.average + c), 1), averages) for c in change]
        measured = Measured(rank_before=mine.rank, rank=int(median(ranks)), best=min(ranks), worst=max(ranks), score_change=median(change),
                            changes=change, check=check, grade=grade_of(change, check.noise, ranks, mine.rank))
        out.append((with_final(measured, ranking), reviews["lead", 0][v].reason))
    return out


async def what_if(saved: SavedPosting, questions: list[str], ranking: list[Ranked], scenarios: list[Scenario],
                  beside: list[Scenario] | None = None) -> list[Effect]:
    """준비를 하나씩 끝냈다고 보고 다시 심사한다. beside는 같은 잣대로 재려고 함께 심사만 하고 돌려주지 않는다."""
    found = await _experiment(saved, questions, ranking, [[s] for s in [*scenarios, *(beside or [])]])
    return _by_value([_effect(s, *f) for s, f in zip(scenarios, found)])


def _effect(s: Scenario, m: Measured, reason: str) -> Effect:
    return Effect(**{k: getattr(s, k) for k in Scenario.model_fields}, **m.model_dump(), reason=reason)


def _by_value(effects: list[Effect]) -> list[Effect]:
    return sorted(effects, key=lambda e: (-(e.rank_before - e.rank) / e.hours, -e.score_change / e.hours))


# ---------- 5. 시간 안에서 가장 좋은 조합 ----------

def usable(effects: list[Effect], hours: int) -> list[Effect]:
    """조합에 넣어 볼 준비. 직접 적은 조건은 일정의 준비와 겹칠 수 있어서 뺀다."""
    return [e for e in effects if e.card_id and e.score_change > 0 and e.hours <= hours][:MAX_SCENARIOS]


def combos_to_test(effects: list[Effect], hours: int) -> list[list[Effect]]:
    """시간 안에 드는 2개 이상의 조합 가운데 시험할 것. 개수마다 점수가 가장 오를 만한 하나씩, 남는 자리는 시간 대비 효과가 큰 순서다."""
    left = usable(effects, hours)
    fits = [list(c) for n in range(2, len(left) + 1) for c in combinations(left, n) if sum(e.hours for e in c) <= hours]

    def gain(c: list[Effect]) -> float:
        return sum(e.score_change for e in c)

    picked = [max((c for c in fits if len(c) == n), key=lambda c: (gain(c), -sum(e.hours for e in c)))
              for n in sorted({len(c) for c in fits})]
    rest = sorted((c for c in fits if c not in picked), key=lambda c: -gain(c) / sum(e.hours for e in c))
    return (picked + rest)[:MAX_COMBOS]


async def find_combo(saved: SavedPosting, questions: list[str], ranking: list[Ranked], effects: list[Effect], hours: int) -> tuple[list[Effect], list[Trial]]:
    """준비 하나씩과 조합을 한자리에서 다시 심사한다. 준비별 효과와, 효과가 뚜렷한 조합(준비 하나짜리도)을 돌려준다."""
    def scenarios(c: list[Effect]) -> list[Scenario]:
        return [Scenario(**{k: getattr(e, k) for k in Scenario.model_fields}) for e in c]
    singles = scenarios([e for e in effects if e.card_id][:MAX_SCENARIOS])
    tries = [[s] for s in singles] + [scenarios(c) for c in combos_to_test(effects, hours)]
    found = await _experiment(saved, questions, ranking, tries)
    trials = [Trial(card_ids=[s.card_id for s in parts], **m.model_dump(include={"rank_before", "rank", "worst", "score_change"}))
              for parts, (m, _) in zip(tries, found) if m.grade == "clear"]
    return _by_value([_effect(s, *f) for s, f in zip(singles, found)]), trials

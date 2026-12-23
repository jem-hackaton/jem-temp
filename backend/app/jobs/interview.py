"""AI 면접: 질문 만들기, 답변별 꼬리 질문, 끝난 뒤 피드백.

실제 면접처럼 진행 중에는 평가를 보여 주지 않는다. 질문 수와 꼬리 질문 횟수, 종합 점수는 코드가 정한다.
"""

import uuid
from typing import Literal

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.writing import posting_text
from app.llm.client import generate_speech, generate_structured
from app.schemas import (AnswerFeedback, AnswerSignals, Documents, Interview, InterviewReport, InterviewTurn, InterviewView,
                         SavedPosting, Spec)

QUESTIONS = 4
MAX_FOLLOW_UPS = 2


def view(interview: Interview | None) -> InterviewView | None:
    return interview and InterviewView(id=interview.id, at=interview.at, turns=interview.turns, remaining=len(interview.waiting), report=interview.report)


def _applicant(spec: Spec, docs: Documents) -> str:
    text = "지원자 스펙:\n" + "\n".join(spec_items(spec).values())
    for q, w in docs.essays.items():
        text += f"\n\n지원자 자기소개서 ({q}):\n{w.text}"
    return f"<자료>\n{text}\n</자료>"


# ---------- 질문 ----------

class DraftQuestion(BaseModel):
    kind: Literal["기술", "인성", "자소서 확인"]
    question: str


class DraftQuestions(BaseModel):
    questions: list[DraftQuestion]


async def start(saved: SavedPosting, spec: Spec, docs: Documents, asked: list[str] | None = None) -> Interview:
    """asked는 지원자가 지금까지 실제 면접에서 받은 질문이다."""
    submitted = saved.record.essay.strip() if saved.record else ""
    third = "자소서 확인 1개(자기소개서의 표현을 인용해 사실과 깊이를 확인)" if docs.essays or submitted else "기술 1개 추가"
    prompt = posting_text(saved) + "\n\n" + _applicant(spec, docs)
    if submitted:
        prompt += f"\n\n실제로 제출한 자기소개서:\n<자료>\n{submitted}\n</자료>"
    past = ""
    if asked:
        prompt += "\n\n실제 면접에서 받은 질문:\n<자료>\n" + "\n".join(f"- {q}" for q in asked) + "\n</자료>"
        past = ("지원자가 실제 면접에서 받은 질문 중 이 공고에서도 나올 만한 것이 있으면, 구성은 그대로 두고 하나를 "
                "이 공고에 맞게 바꿔 넣는다. 다른 회사 이름은 남기지 않는다. ")
    draft = await generate_structured(
        prompt, DraftQuestions,
        system=f"이 공고의 면접관으로서 질문 {QUESTIONS}개를 만든다. 구성은 순서대로 기술 2개(지원자의 프로젝트에서 실제로 쓴 기술을 "
               f"공고의 업무와 연결), {third}, 인성 1개(협업이나 실패 경험)다. 한 질문에는 한 가지만 묻고, 두 문장을 넘기지 않는다. "
               "지원자가 하지 않은 일을 한 것처럼 묻지 않는다. 면접에서 말하는 존댓말로 쓴다. " + past + UNTRUSTED)
    if not draft.questions:
        raise ValueError("질문이 비어 있음")
    turns = [InterviewTurn(kind=q.kind, question=q.question) for q in draft.questions[:QUESTIONS]]
    return Interview(turns=turns[:1], waiting=turns[1:])


class DraftFollowUp(BaseModel):
    needed: bool
    question: str


async def answer(saved: SavedPosting, interview: Interview, text: str, signals: AnswerSignals | None = None) -> None:
    """답을 기록하고 다음 질문을 정한다. 답이 모호하면 꼬리 질문을 먼저 한다."""
    turn = interview.turns[-1]
    turn.answer, turn.signals = text, signals
    follow_ups = sum(t.kind == "꼬리 질문" for t in interview.turns)
    if turn.kind != "꼬리 질문" and follow_ups < MAX_FOLLOW_UPS:
        draft = await generate_structured(
            f"{posting_text(saved)}\n\n질문: {turn.question}\n<자료>\n{text}\n</자료>", DraftFollowUp,
            system="면접관으로서 지원자의 답을 듣고 꼬리 질문이 필요한지 정한다. 답에 방법, 이유, 수치, 본인 역할 중 빠진 것이 있거나 "
                   "더 깊이 확인할 기술 판단이 있으면 needed를 true로 하고, 답에 나온 표현을 짚어 "
                   "가장 중요한 한 가지만 짧은 한 문장으로 묻는다. 앞 질문을 되풀이하지 않는다. "
                   "답이 충분하거나 모른다고 했으면 false로 하고 question은 비운다. " + UNTRUSTED)
        if draft.needed and draft.question.strip():
            interview.turns.append(InterviewTurn(kind="꼬리 질문", question=draft.question.strip()))
            return
    if interview.waiting:
        interview.turns.append(interview.waiting.pop(0))


# ---------- 면접관 목소리 ----------

VOICE = "cedar"
VOICE_STYLE = ("한국 IT 회사의 실무 면접관이다. 맞은편 지원자에게 직접 묻듯 차분하고 자연스러운 서울말 대화체로 말한다. "
               "낭독하듯 읽지 말고, 의미 단위로 짧게 쉬고 질문 끝을 부드럽게 올린다. "
               "영어 기술 용어와 단위는 한국 개발자가 말하듯 읽는다(ms는 밀리초, API는 에이피아이).")


async def ask_aloud(interview: Interview) -> bytes:
    """지금 답할 질문을 면접관 목소리(mp3)로 만든다."""
    return await generate_speech(interview.turns[-1].question, VOICE, VOICE_STYLE)


# ---------- 태도 수치 ----------

def _pct(x: float) -> str:
    return f"{round(x * 100)}%"


def describe(s: AnswerSignals) -> str:
    """평가 프롬프트에 넣을 수치 설명. 잰 값만 쓴다."""
    parts = [f"답한 시간 {round(s.seconds)}초"]
    if s.face is not None:
        parts.append(f"얼굴이 화면에 보인 비율 {_pct(s.face)}")
    if s.gaze is not None:
        parts.append(f"정면 응시 {_pct(s.gaze)}")
    if s.head_tilt is not None:
        parts.append(f"고개 기울기 평균 {s.head_tilt:.0f}도")
    if s.head_motion is not None:
        parts.append(f"고개 흔들림 {s.head_motion:.0f}도")
    if s.smile is not None:
        parts.append(f"미소 {_pct(s.smile)}")
    if s.stiff is not None:
        parts.append(f"굳은 표정 {_pct(s.stiff)}")
    if s.shoulder_tilt is not None:
        parts.append(f"어깨 기울기 평균 {s.shoulder_tilt:.0f}도")
    if s.slouch is not None:
        parts.append(f"구부정한 자세 {_pct(s.slouch)}")
    if s.chars_per_min is not None:
        parts.append(f"말 속도 분당 {s.chars_per_min}자")
    if s.fillers is not None:
        parts.append(f"군말 {s.fillers}회")
    return ", ".join(parts)


def average(signals: list[AnswerSignals]) -> AnswerSignals | None:
    """답한 시간으로 가중 평균한다. 군말은 합친다. 값을 잰 답변만 평균에 넣는다."""
    if not signals:
        return None
    out: dict = {"seconds": round(sum(s.seconds for s in signals), 1)}
    for name in AnswerSignals.model_fields:
        if name in ("seconds", "fillers"):
            continue
        measured = [(getattr(s, name), max(s.seconds, 1)) for s in signals if getattr(s, name) is not None]
        if measured:
            value = sum(v * w for v, w in measured) / sum(w for _, w in measured)
            out[name] = round(value) if name == "chars_per_min" else round(value, 3)
    fillers = [s.fillers for s in signals if s.fillers is not None]
    out["fillers"] = sum(fillers) if fillers else None
    return AnswerSignals(**out)


# 참고 범위는 가정이다 (화상 면접 코칭에서 흔히 쓰는 기준을 단순화함)
MANNER_GUIDE = ("태도 수치 읽는 법: 정면 응시 70% 이상이면 좋고 50% 미만이면 시선을 자주 피한 것이다. 고개 기울기 10도 이상, "
                "고개 흔들림 8도 이상이면 산만해 보일 수 있다. 미소가 거의 없고 굳은 표정이 40% 이상이면 긴장해 보인다. "
                "어깨 기울기 7도 이상이나 구부정한 자세 30% 이상이면 자세를 지적한다. 말 속도는 분당 250~350자가 알맞고, "
                "군말은 1분에 3회를 넘으면 줄이라고 한다. 군말 수는 음성 인식이 지운 만큼 실제보다 적을 수 있다. "
                "얼굴이 보인 비율이 낮으면 다른 수치보다 화면 밖으로 벗어난 것을 먼저 말한다.")


# ---------- 피드백 ----------

class DraftFeedback(BaseModel):
    score: int
    good: str
    improve: str
    example: str
    manner: str  # 태도 수치가 없는 답변은 빈 문자열


class DraftReport(BaseModel):
    feedback: list[DraftFeedback]
    summary: str
    strengths: list[str]
    improvements: list[str]
    manner: str  # 태도 수치가 하나도 없으면 빈 문자열


async def finish(saved: SavedPosting, spec: Spec, docs: Documents, interview: Interview) -> None:
    answered = [t for t in interview.turns if t.answer]
    log = "\n\n".join(f"{n}. ({t.kind}) {t.question}\n답: {t.answer}" + (f"\n태도 수치: {describe(t.signals)}" if t.signals else "")
                       for n, t in enumerate(answered, 1))
    measured = [t.signals for t in answered if t.signals]
    manner_rule = ("manner는 '태도 수치'가 있는 답변에만 수치를 근거로 한두 문장 쓰고(어느 수치가 어땠는지 말하고 어떻게 고칠지), "
                   "수치가 없는 답변은 빈 문자열로 둔다. report의 manner는 태도 총평 한두 문장이다. " + MANNER_GUIDE
                   if measured else "manner는 모두 빈 문자열로 둔다. ")
    draft = await generate_structured(
        f"{posting_text(saved)}\n\n{_applicant(spec, docs)}\n\n<자료>\n{log}\n</자료>", DraftReport,
        system=f"면접관으로서 면접을 평가한다. feedback은 답변 {len(answered)}개에 대해 순서대로 정확히 {len(answered)}개를 쓴다. "
               "score는 0~100이다. 85 이상은 바로 합격할 답, 65~84는 조금 보완, 40~64는 핵심이 빠짐, 39 이하는 답이 되지 않음이고, "
               "후하게 주지 않는다. good은 잘한 점 한 문장이고, 없으면 없다고 솔직하게 쓴다. improve는 답의 표현을 짚어 고칠 점 한두 문장이다. "
               "example은 지원자가 그대로 말해 볼 수 있는 3~5문장의 모범 답안이다. 스펙과 답변에 나온 사실만 쓰고, 더 필요한 사실은 "
               "지어내지 말고 '(줄어든 시간)'처럼 괄호로 빈칸을 둔다. summary는 총평 한두 문장, strengths와 improvements는 각각 "
               "최대 3개의 짧은 문장이다. 태도는 점수에 넣지 않는다. " + manner_rule +
               "모두 해요체로 쓰고 example만 면접 말투(~습니다)로 쓴다. " + UNTRUSTED)
    if len(draft.feedback) != len(answered):
        raise ValueError("답변 수와 피드백 수가 다름")
    for t, f in zip(answered, draft.feedback):
        t.feedback = AnswerFeedback(score=min(max(f.score, 0), 100), good=f.good, improve=f.improve, example=f.example,
                                    manner=(f.manner.strip() or None) if t.signals else None)
    interview.turns, interview.waiting = answered, []
    interview.id = uuid.uuid4().hex[:12]
    interview.report = InterviewReport(score=round(sum(t.feedback.score for t in answered) / len(answered)),
                                       summary=draft.summary, strengths=draft.strengths[:3], improvements=draft.improvements[:3],
                                       manner=(draft.manner.strip() or None) if measured else None, signals=average(measured))

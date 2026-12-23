"""AI 면접: 질문 만들기, 답변별 꼬리 질문, 끝난 뒤 피드백.

실제 면접처럼 진행 중에는 평가를 보여 주지 않는다. 질문 수와 꼬리 질문 횟수, 종합 점수는 코드가 정한다.
"""

from typing import Literal

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.writing import posting_text
from app.llm.client import generate_structured
from app.schemas import AnswerFeedback, Documents, Interview, InterviewReport, InterviewTurn, InterviewView, SavedPosting, Spec

QUESTIONS = 4
MAX_FOLLOW_UPS = 2


def view(interview: Interview | None) -> InterviewView | None:
    return interview and InterviewView(turns=interview.turns, remaining=len(interview.waiting), report=interview.report)


def _applicant(spec: Spec, docs: Documents) -> str:
    text = "지원자 스펙:\n" + "\n".join(spec_items(spec).values())
    if docs.resume:
        text += f"\n\n지원자 이력서:\n{docs.resume.text}"
    for q, w in docs.essays.items():
        text += f"\n\n지원자 자기소개서 ({q}):\n{w.text}"
    return f"<자료>\n{text}\n</자료>"


# ---------- 질문 ----------

class DraftQuestion(BaseModel):
    kind: Literal["기술", "인성", "자소서 확인"]
    question: str


class DraftQuestions(BaseModel):
    questions: list[DraftQuestion]


async def start(saved: SavedPosting, spec: Spec, docs: Documents) -> Interview:
    third = "자소서 확인 1개(자기소개서나 이력서의 표현을 인용해 사실과 깊이를 확인)" if docs.essays or docs.resume else "기술 1개 추가"
    draft = await generate_structured(
        posting_text(saved) + "\n\n" + _applicant(spec, docs), DraftQuestions,
        system=f"이 공고의 면접관으로서 질문 {QUESTIONS}개를 만든다. 구성은 순서대로 기술 2개(지원자의 프로젝트에서 실제로 쓴 기술을 "
               f"공고의 업무와 연결), {third}, 인성 1개(협업이나 실패 경험)다. 한 질문에는 한 가지만 묻고, 두 문장을 넘기지 않는다. "
               "지원자가 하지 않은 일을 한 것처럼 묻지 않는다. 면접에서 말하는 존댓말로 쓴다. " + UNTRUSTED)
    if not draft.questions:
        raise ValueError("질문이 비어 있음")
    turns = [InterviewTurn(kind=q.kind, question=q.question) for q in draft.questions[:QUESTIONS]]
    return Interview(turns=turns[:1], waiting=turns[1:])


class DraftFollowUp(BaseModel):
    needed: bool
    question: str


async def answer(saved: SavedPosting, interview: Interview, text: str) -> None:
    """답을 기록하고 다음 질문을 정한다. 답이 모호하면 꼬리 질문을 먼저 한다."""
    turn = interview.turns[-1]
    turn.answer = text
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


# ---------- 피드백 ----------

class DraftReport(BaseModel):
    feedback: list[AnswerFeedback]
    summary: str
    strengths: list[str]
    improvements: list[str]


async def finish(saved: SavedPosting, spec: Spec, docs: Documents, interview: Interview) -> None:
    answered = [t for t in interview.turns if t.answer]
    log = "\n\n".join(f"{n}. ({t.kind}) {t.question}\n답: {t.answer}" for n, t in enumerate(answered, 1))
    draft = await generate_structured(
        f"{posting_text(saved)}\n\n{_applicant(spec, docs)}\n\n<자료>\n{log}\n</자료>", DraftReport,
        system=f"면접관으로서 면접을 평가한다. feedback은 답변 {len(answered)}개에 대해 순서대로 정확히 {len(answered)}개를 쓴다. "
               "score는 0~100이다. 85 이상은 바로 합격할 답, 65~84는 조금 보완, 40~64는 핵심이 빠짐, 39 이하는 답이 되지 않음이고, "
               "후하게 주지 않는다. good은 잘한 점 한 문장이고, 없으면 없다고 솔직하게 쓴다. improve는 답의 표현을 짚어 고칠 점 한두 문장이다. "
               "example은 지원자가 그대로 말해 볼 수 있는 3~5문장의 모범 답안이다. 스펙과 답변에 나온 사실만 쓰고, 더 필요한 사실은 "
               "지어내지 말고 '(줄어든 시간)'처럼 괄호로 빈칸을 둔다. summary는 총평 한두 문장, strengths와 improvements는 각각 "
               "최대 3개의 짧은 문장이다. 모두 해요체로 쓰고 example만 면접 말투(~습니다)로 쓴다. " + UNTRUSTED)
    if len(draft.feedback) != len(answered):
        raise ValueError("답변 수와 피드백 수가 다름")
    for t, f in zip(answered, draft.feedback):
        t.feedback = f.model_copy(update={"score": min(max(f.score, 0), 100)})
    interview.turns, interview.waiting = answered, []
    interview.report = InterviewReport(score=round(sum(t.feedback.score for t in answered) / len(answered)),
                                       summary=draft.summary, strengths=draft.strengths[:3], improvements=draft.improvements[:3])

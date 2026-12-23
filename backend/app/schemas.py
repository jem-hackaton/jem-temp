"""프론트와 공유하는 API 계약. 바꾸면 frontend/src/lib/types.ts도 같이 바꿀 것."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field


class AgentRunRequest(BaseModel):
    message: str = Field(min_length=1)
    session_id: str | None = None  # 이전 응답의 session 이벤트 값. 있으면 같은 대화를 이어간다


class ResetRequest(BaseModel):
    session_id: str | None = None  # 이 세션만 지운다 (다른 사용자 세션은 건드리지 않음)


class ApprovalDecision(BaseModel):
    session_id: str
    approved: bool
    feedback: str | None = None  # 거절/수정 사유를 에이전트에게 전달


# ---- SSE 이벤트 (type 필드로 구분) ----

class SessionEvent(BaseModel):
    type: Literal["session"] = "session"
    session_id: str


class StepEvent(BaseModel):
    type: Literal["step"] = "step"
    step_id: str
    label: str  # 타임라인에 보일 문구 ("자료 검색 중")
    status: Literal["running", "done", "error"]
    detail: str | None = None


class TextEvent(BaseModel):
    type: Literal["text"] = "text"
    delta: str


class TextResetEvent(BaseModel):
    """직전에 보낸 텍스트 중 마지막 chars 글자(UTF-16 길이)를 지우라는 신호. 같은 턴을 재시도할 때 보낸다."""
    type: Literal["text_reset"] = "text_reset"
    chars: int


class NoticeEvent(BaseModel):
    """에러는 아니지만 사용자에게 알릴 것 (예: 이전 대화가 만료돼 새로 시작함)."""
    type: Literal["notice"] = "notice"
    message: str


class ApprovalRequestEvent(BaseModel):
    type: Literal["approval_request"] = "approval_request"
    session_id: str
    tool: str
    title: str
    payload: dict[str, Any]


class DoneEvent(BaseModel):
    type: Literal["done"] = "done"


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    message: str


AgentEvent = Annotated[
    SessionEvent | StepEvent | TextEvent | TextResetEvent | NoticeEvent
    | ApprovalRequestEvent | DoneEvent | ErrorEvent,
    Field(discriminator="type"),
]


# ---- 개취뽀: 스펙, 공고, 분석 ----
# LLM 구조화 출력(strict)에도 쓰는 모델은 기본값을 두지 않는다.

PostingType = Literal["club", "bootcamp", "intern_experience", "intern_conversion", "intern", "contest", "job"]


class Project(BaseModel):
    name: str
    role: str | None
    stack: list[str]
    outcomes: list[str]


class Spec(BaseModel):
    name: str | None
    school: str | None
    major: str | None
    grade: str | None  # "3학년", "졸업예정" 등
    gpa: str | None  # "3.62/4.5"
    desired_roles: list[str]
    skills: list[str]
    projects: list[Project]
    experiences: list[str]
    certificates: list[str]
    awards: list[str]
    languages: list[str]  # "TOEIC 850"
    links: list[str]


class Posting(BaseModel):
    id: str
    type: PostingType
    org: str | None
    title: str
    deadline: str | None  # YYYY-MM-DD, 없으면 상시/채용 시 마감
    tags: list[str]
    url: str | None
    apply_url: str | None
    source: str
    details: dict[str, str]  # 화면에 그대로 보여 줄 항목 ("지원 자격": "...")
    custom: bool = False  # 사용자가 직접 등록한 공고


class PostingSource(BaseModel):
    name: str
    count: int
    live: bool  # False면 저장해 둔 목록(실시간 아님)


class PostingList(BaseModel):
    postings: list[Posting]
    sources: list[PostingSource]


class Requirement(BaseModel):
    text: str
    kind: Literal["required", "preferred", "certificate"]
    status: Literal["met", "gap", "check"]  # check: 스펙으로 알 수 없어 본인이 확인할 조건 (점수에서 제외)
    evidence: list[str]  # 충족 근거가 된 내 스펙 항목


class Analysis(BaseModel):
    summary: str
    basis: Literal["original", "estimated"]  # estimated: 원문 요건이 없어 직무 일반 요건으로 추정
    score: int | None
    requirements: list[Requirement]
    essay_questions: list[str]
    schedule: list[str]
    stale: bool = False  # 분석 뒤에 스펙이 바뀜


class SavedPosting(BaseModel):
    posting: Posting
    saved_at: str
    source_text: str | None = None  # 사용자가 붙여 넣은 공고 원문
    analysis: Analysis | None = None
    rejected: bool = False  # 불합격. 일정에서는 빠지고 끝낸 준비만 남는다
    passed: bool = False  # 합격. 표시만 하고 일정은 그대로 둔다. 불합격과 함께 참일 수 없다


class Me(BaseModel):
    spec: Spec | None
    saved: list[SavedPosting]
    storage: Literal["supabase", "memory"]


class SpecParseRequest(BaseModel):
    text: str = Field(min_length=10, max_length=20000)


class SaveRequest(BaseModel):
    posting_id: str


class PostingTextRequest(BaseModel):
    text: str = Field(min_length=30, max_length=20000)


class ImportRequest(PostingTextRequest):
    url: str | None = Field(default=None, max_length=2000, pattern=r"^https?://")


class AnalyzeRequest(BaseModel):
    text: str | None = Field(default=None, min_length=30, max_length=20000)


# ---- 개취뽀: 준비 일정 (칸반) ----

CardKind = Literal["study", "cert", "essay", "resume", "work", "test", "interview", "submit"]
CardStatus = Literal["todo", "doing", "done"]
ExamId = Literal["ntq-engineer", "sqld", "adsp", "toeic"]  # fixtures/exam_schedules.json 의 id


class CardSource(BaseModel):
    """이 카드가 해결하는 공고의 요건 또는 자소서 문항."""
    posting_id: str
    text: str


class Reuse(BaseModel):
    """이미 완료한 카드로 해결된다는 제안. 적용하기 전에는 카드의 내용과 시간이 바뀌지 않는다."""
    card_id: str  # 완료한 카드
    match: Literal["same", "partial"]
    reason: str
    title: str  # partial: 적용하면 남는 보완 카드. same: 완료한 카드 이름
    hours: int
    steps: list[str]
    applied: bool = False  # True면 이 카드는 보완 카드다


class Card(BaseModel):
    id: str
    kind: CardKind
    title: str
    hours: int
    steps: list[str]
    status: CardStatus = "todo"
    sources: list[CardSource] = []
    exam_id: ExamId | None = None
    reuse: Reuse | None = None
    common_for: list[str] = []  # 회사와 상관없이 한 번만 하는 준비면, 이 준비를 쓰는 공고 id 전부


class Problem(BaseModel):
    question: str
    answer: str


class Quiz(BaseModel):
    question: str
    choices: list[str]
    answer: int  # 정답 번호 (0부터)
    explanation: str


class Site(BaseModel):
    name: str
    url: str


class Lesson(BaseModel):
    summary: list[str]
    problems: list[Problem]
    quiz: list[Quiz]
    sites: list[Site]  # fixtures/study_sites.json 에서만 고른다


class StudyDay(BaseModel):
    title: str
    tasks: list[str]
    lesson: Lesson | None = None  # 그날 공부를 열 때 만든다
    answers: list[int] | None = None  # 마지막으로 낸 퀴즈 답
    done: bool = False


class Study(BaseModel):
    started_on: str  # 1일차 날짜
    days: list[StudyDay]


class Plan(BaseModel):
    """저장하는 것. 날짜와 우선순위는 볼 때마다 계산한다."""
    cards: list[Card] = []
    studies: dict[str, Study] = {}  # 카드 id -> 공부 루틴
    transfers: dict[str, str] = {}  # 불합격한 공고 id -> 환승한 공고 id


class ExamInfo(BaseModel):
    name: str
    round: str
    apply: list[str] | None  # [시작, 끝]
    exam_date: str
    result_date: str | None
    in_time: bool | None  # 지원 마감 전에 결과가 나오는지. 알 수 없으면 null
    verified: bool
    url: str


class CardView(Card):
    posting_ids: list[str]
    start: str | None  # 이날에는 시작해야 함
    due: str | None  # 마감일이 없는 공고면 null
    saved_hours: int  # 공고마다 따로 준비할 때보다 아낀 시간
    exam: ExamInfo | None
    transferred: bool = False  # 불합격한 공고에서 환승해 온 공고의 남은 준비


class Focus(BaseModel):
    card_id: str
    reason: str


class Station(BaseModel):
    card_id: str
    title: str
    done: bool


class TransferOption(BaseModel):
    posting_id: str
    remaining: int  # 환승하면 남는 카드 수
    reused: list[str]  # 이미 끝내서 다시 쓰는 준비


class Line(BaseModel):
    """노선도에서 공고 하나. 여러 노선에 같은 card_id가 있으면 환승역이다."""
    posting_id: str
    rejected: bool
    stations: list[Station]
    remaining: int
    transfers: list[TransferOption]  # 불합격했을 때 갈아탈 수 있는 공고
    transferred_to: str | None


class PlanView(BaseModel):
    cards: list[CardView]
    focus: list[Focus]  # 먼저 할 일 (최대 3개)
    warnings: list[str]
    saved_hours: int
    needs_sync: bool  # 아직 카드로 만들지 않은 요건이 있음
    lines: list[Line]


class CardUpdate(BaseModel):
    status: CardStatus


class ReuseDecision(BaseModel):
    apply: bool  # False면 제안을 지우고 새로 준비한다


class TransferRequest(BaseModel):
    from_id: str
    to_id: str


class StudyView(BaseModel):
    card: CardView
    study: Study | None


class QuizRequest(BaseModel):
    answers: list[int]


# ---- 개취뽀: 불합격한 준비 되살리기 ----

class SavedUpdate(BaseModel):
    rejected: bool
    passed: bool = False


class KeptWork(BaseModel):
    title: str
    hours: int  # 쓴 시간
    kept: int  # 그중 다음 지원에 다시 쓸 수 있는 시간


class NextTask(BaseModel):
    title: str
    hours: int


class NextPosting(BaseModel):
    posting: Posting
    saved: bool  # 이미 담은 공고면 내 일정으로 계산하고, 아니면 추정한다
    extra_hours: int
    reused: list[str]  # 다시 쓰는 준비
    todo: list[NextTask]


class Recycle(BaseModel):
    spent_hours: int
    kept_hours: int
    works: list[KeptWork]


# ---- 개취뽀: 이력서·자소서 도우미 ----

class Criterion(BaseModel):
    name: str
    score: int  # 0~25
    reason: str
    suggestion: str


class Evaluation(BaseModel):
    score: int  # 0~100, 항목 점수의 합
    criteria: list[Criterion]
    questions: list[str]  # 답을 메모에 적으면 글이 좋아지는 질문


class Evidence(BaseModel):
    sentence: str
    sources: list[str]  # 근거가 된 내 스펙 항목. 비어 있으면 본인이 확인해야 하는 문장


class Version(BaseModel):
    text: str
    evidence: list[Evidence] = []
    evaluation: Evaluation | None = None


class Writing(Version):
    note: str = ""  # 이 글에 쓰라고 사용자가 적은 경험
    adapted_from: str | None = None  # 비슷한 문항의 답을 바꿔 썼으면 그 공고 이름
    previous: Version | None = None  # 개선을 반영하기 전 글


class EssayQuestion(BaseModel):
    text: str
    limit: int | None  # 글자 수 제한


class AnswerFeedback(BaseModel):
    score: int  # 0~100
    good: str
    improve: str
    example: str  # 내 사실로 쓴 모범 답안


class InterviewTurn(BaseModel):
    kind: Literal["기술", "인성", "자소서 확인", "꼬리 질문"]
    question: str
    answer: str | None = None
    feedback: AnswerFeedback | None = None


class InterviewReport(BaseModel):
    score: int  # 답변 점수의 평균
    summary: str
    strengths: list[str]
    improvements: list[str]


class Interview(BaseModel):
    turns: list[InterviewTurn]  # 물어본 질문. 마지막 하나만 답이 없을 수 있다
    waiting: list[InterviewTurn] = []  # 아직 묻지 않은 질문
    report: InterviewReport | None = None


class InterviewView(BaseModel):
    turns: list[InterviewTurn]
    remaining: int  # 지금 질문 뒤에 남은 질문 수 (꼬리 질문 제외)
    report: InterviewReport | None


class InterviewRequest(BaseModel):
    action: Literal["start", "answer", "finish"]
    answer: str = Field(default="", max_length=3000)


class Documents(BaseModel):
    """공고 하나에 저장하는 글."""
    resume: Writing | None = None
    essays: dict[str, Writing] = {}  # 문항 -> 답
    interview: Interview | None = None


class DocumentsView(BaseModel):
    resume: Writing | None
    essays: dict[str, Writing]
    interview: InterviewView | None
    questions: list[EssayQuestion]
    questions_basis: Literal["original", "common"]  # common: 공고에 문항이 없어 흔한 문항을 씀


class WritingRequest(BaseModel):
    question: str | None = None  # None이면 이력서
    action: Literal["draft", "evaluate", "improve", "restore"]
    text: str = Field(default="", max_length=10000)
    note: str = Field(default="", max_length=3000)

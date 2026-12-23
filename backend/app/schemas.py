"""프론트와 공유하는 API 계약. 바꾸면 frontend/src/lib/types.ts도 같이 바꿀 것."""

import re
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator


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


# 스펙의 모든 칸은 비워 둘 수 있다. 달은 YYYY-MM, 날짜는 YYYY-MM-DD다

class Military(BaseModel):
    status: Literal["군필", "복무 중", "미필", "면제", "해당 없음"] | None
    start: str | None
    end: str | None


class HighSchool(BaseModel):
    name: str | None
    start: str | None
    end: str | None


class University(BaseModel):
    name: str | None
    major: str | None
    start: str | None
    end: str | None  # 졸업(예정)년월
    status: Literal["재학", "휴학", "졸업예정", "졸업", "수료", "중퇴"] | None
    gpa: str | None
    gpa_max: str | None


class Career(BaseModel):
    employment: Literal["정규직", "계약직", "인턴", "아르바이트", "프리랜서", "기타"] | None
    company: str | None
    department: str | None
    start: str | None
    end: str | None  # 재직 중이면 null
    position: str | None
    duties: str | None


class Activity(BaseModel):
    kind: Literal["동아리", "학생회", "봉사", "서포터즈", "교육", "기타"] | None
    name: str | None
    start: str | None
    end: str | None
    description: str | None


class GlobalExperience(BaseModel):
    kind: Literal["교환학생", "어학연수", "유학", "해외 인턴", "봉사", "워킹홀리데이", "거주", "기타"] | None
    country: str | None
    start: str | None
    end: str | None
    language: str | None
    note: str | None


class Certificate(BaseModel):
    name: str | None
    issuer: str | None
    acquired: str | None


class LanguageScore(BaseModel):
    test: str | None
    score: str | None
    acquired: str | None


class Award(BaseModel):
    name: str | None
    organizer: str | None
    date: str | None
    description: str | None


class Portfolio(BaseModel):
    """올린 PDF. 파일은 저장소에 있고 여기에는 PDF에서 뽑은 글자만 둔다. 읽지 못한 PDF는 text가 비어 있다."""
    filename: str
    size: int
    uploaded_at: str
    text: str


def _from_old_spec(old: dict) -> dict:
    """학교 하나와 한 줄짜리 목록으로 저장하던 예전 스펙을 옮긴다. 프로젝트는 옮기지 않는다 (ADR 0022)."""
    grade = old.get("grade") or ""
    gpa, _, gpa_max = (old.get("gpa") or "").partition("/")
    school = {"name": old.get("school"), "major": old.get("major"), "start": None, "end": None,
              "status": next((s for s in ("졸업예정", "휴학", "재학", "졸업") if s in grade.replace(" ", "")), None),
              "gpa": gpa.strip() or None, "gpa_max": gpa_max.strip() or None}

    def score(text: str) -> dict:
        found = re.fullmatch(r"(.+?)\s+([A-Z]{1,3}\d?|\d\S*)", text.strip())
        return {"test": found[1] if found else text, "score": found[2] if found else None, "acquired": None}
    return {**{k: old.get(k) for k in ("name", "desired_roles", "skills", "links")},
            "universities": [school] if any(school.values()) else [],
            "activities": [{"kind": "기타", "name": x, "start": None, "end": None, "description": None}
                           for x in old.get("experiences") or []],
            "certificates": [{"name": x, "issuer": None, "acquired": None} for x in old.get("certificates") or []],
            "awards": [{"name": x, "organizer": None, "date": None, "description": None} for x in old.get("awards") or []],
            "languages": [score(x) for x in old.get("languages") or []]}


class Spec(BaseModel):
    # 이름부터 장애 여부까지는 저장만 하고 LLM에 보내지 않는다 (analysis.spec_items)
    name: str | None
    birth_date: str | None
    gender: Literal["남", "여"] | None
    email: str | None
    phone: str | None
    military: Military | None
    nationality: str | None
    veteran: Literal["대상", "비대상"] | None
    disability: Literal["대상", "비대상"] | None
    desired_roles: list[str]
    high_schools: list[HighSchool]
    universities: list[University]
    careers: list[Career]
    activities: list[Activity]
    global_experiences: list[GlobalExperience]
    certificates: list[Certificate]
    languages: list[LanguageScore]
    awards: list[Award]
    skills: list[str]
    links: list[str]
    portfolio: Portfolio | None  # PUT /api/spec/portfolio 로만 바꾼다

    @model_validator(mode="before")
    @classmethod
    def _fill(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        if "school" in data:
            data = _from_old_spec(data)
        lists = ("desired_roles", "high_schools", "universities", "careers", "activities", "global_experiences",
                 "certificates", "languages", "awards", "skills", "links")
        return {**{k: [] if k in lists else None for k in cls.model_fields}, **data}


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
    closed: bool = False  # 지원 페이지가 없어져 마감된 것으로 보임 (수집할 때 확인, ADR 0029)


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


class Stage(BaseModel):
    """전형 한 단계. 앞 단계에 합격해야 다음 단계의 결과를 적을 수 있다."""
    name: str = Field(min_length=1, max_length=20)
    result: Literal["passed", "rejected"] | None = None


ApplyStage = Literal["document", "test", "interview", "final"]


class ApplyRecord(BaseModel):
    """실제 지원 기록. 다음 준비를 추천하고 AI 면접 질문을 만들 때 쓴다."""
    result: Literal["passed", "failed"] | None = None
    stage: ApplyStage | None = None  # 결과가 나온 전형
    interview_questions: list[Annotated[str, Field(max_length=500)]] = Field(default=[], max_length=30)  # 실제로 받은 질문
    essay: str = Field(default="", max_length=20000)  # 다른 곳에서 써서 제출한 자기소개서


STAGE_WORDS: dict[ApplyStage, str] = {"document": "서류", "test": r"코딩|코테|필기|과제|테스트|인적성", "interview": "면접", "final": "최종"}


def _apply_stage(name: str) -> ApplyStage | None:
    """사용자가 적은 단계 이름이 지원 기록의 어느 전형인지."""
    return next((k for k, words in STAGE_WORDS.items() if re.search(words, name)), None)


class SavedPosting(BaseModel):
    posting: Posting
    saved_at: str
    source_text: str | None = None  # 사용자가 붙여 넣은 공고 원문
    analysis: Analysis | None = None
    stages: list[Stage] = []  # 1차, 2차, n차 전형. 비어 있으면 유형에 맞는 기본 단계로 채운다
    rejected: bool = False  # 한 단계라도 불합격. 일정에서는 빠지고 끝낸 준비만 남는다
    passed: bool = False  # 모든 단계 합격. 표시만 하고 일정은 그대로 둔다
    record: ApplyRecord | None = None

    @model_validator(mode="after")
    def _fill_stages(self) -> "SavedPosting":
        if not self.stages:  # 단계를 나누기 전에 저장한 공고도 결과를 잃지 않는다
            self.stages = [Stage(name=n) for n in (["심사"] if self.posting.type == "contest" else ["서류", "면접"])]
            if self.rejected:
                self.stages[0].result = "rejected"
            elif self.passed:
                for s in self.stages:
                    s.result = "passed"
        return self

    def set_stages(self, stages: list[Stage]) -> None:
        """합격하지 않은 단계 뒤의 결과는 지우고, 전체 합격과 불합격을 다시 정한다."""
        open_ = True
        self.stages = []
        for s in stages:
            self.stages.append(Stage(name=s.name, result=s.result if open_ else None))
            open_ = open_ and s.result == "passed"
        self.rejected = any(s.result == "rejected" for s in self.stages)
        self.passed = open_

    def set_rejected(self, rejected: bool) -> None:
        """단계를 고르지 않고 불합격을 표시하거나 취소한다."""
        if rejected and not self.rejected:
            now = next((s for s in self.stages if s.result is None), self.stages[-1])
            self.set_stages([s.model_copy(update={"result": "rejected"}) if s is now else s for s in self.stages])
        elif not rejected:
            self.set_stages([s.model_copy(update={"result": None}) if s.result == "rejected" else s for s in self.stages])

    def sync_record(self) -> None:
        """단계에서 바꾼 결과를 지원 기록에도 맞춘다."""
        if self.record and (self.record.result == "failed") != self.rejected:
            self.record.result = "failed" if self.rejected else None
            lost = next((s for s in self.stages if s.result == "rejected"), None)
            if lost:
                self.record.stage = _apply_stage(lost.name)

    def set_record(self, record: ApplyRecord) -> None:
        """지원 기록에서 고른 결과와 전형을 단계에도 맞춘다."""
        self.record = record
        self.set_rejected(record.result == "failed")
        if record.result is None or record.stage is None:
            return
        want = "rejected" if record.result == "failed" else "passed"
        same = [n for n, s in enumerate(self.stages) if _apply_stage(s.name) == record.stage]
        if record.stage == "final":
            same = same or [len(self.stages) - 1]
        if not same or any(self.stages[n].result == want for n in same):
            return
        self.set_stages([s.model_copy(update={"result": "passed" if n < same[0] else want if n == same[0] else None})
                         for n, s in enumerate(self.stages)])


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

CardKind = Literal["study", "cert", "essay", "work", "test", "interview", "submit"]
CardStatus = Literal["todo", "doing", "done"]
ExamId = Literal["ntq-engineer", "sqld", "adsp", "toeic", "security-engineer", "bigdata-engineer", "linux-master-2", "network-2",
                 "istqb-ctfl", "aws-ccp", "aws-saa", "aws-dva", "aws-aif", "azure-900", "gcp-ace", "cka", "ckad",
                 "terraform"]  # fixtures/exam_schedules.json 의 id


class CardSource(BaseModel):
    """이 카드가 해결하는 공고의 요건 또는 자소서 문항."""
    posting_id: str
    text: str
    linked: bool = False  # 불합격한 뒤에 이은 요건. 비교에만 쓰고 준비 시간으로 세지 않는다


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
    recommended: bool = False  # 공고의 요건이 아니라 추천을 보고 직접 넣은 자격증


class Problem(BaseModel):
    question: str
    answer: str


class Site(BaseModel):
    name: str
    url: str


class StudyTask(BaseModel):
    text: str
    kind: str = ""  # 읽기, 따라 하기, 직접 만들기, 문제 풀기
    method: list[str] = []  # 어떻게 하는지 2~3단계
    minutes: int
    done_when: str = ""  # 끝났다고 볼 수 있는 기준
    amount: str = ""  # 분량 (예: 3문제)
    site: Site | None = None  # 이 할 일을 하는 곳. fixtures/study_sites.json 에서만 고른다
    done: bool = False


class StudyDay(BaseModel):
    title: str
    tasks: list[str]
    plan: list[StudyTask] = []  # 할 일별 방법과 시간. 예전에 만든 루틴에는 없다
    sites: list[Site] = []  # 학습지를 열기 전에도 보여 줄 곳
    lesson: dict | None = None  # 예전 학습지와 퀴즈 답. 새로 만들지 않고, 저장돼 있던 것은 지우지 않는다
    answers: list[int] | None = None
    done: bool = False


class StudyStep(BaseModel):
    title: str
    goal: str


class StudyGuide(BaseModel):
    """처음부터 끝까지의 공부법 (ADR 0029)."""
    steps: list[StudyStep]
    approach: str  # 추천 공부 방식
    reason: str
    mistakes: list[str]  # 흔히 하는 실수
    stuck: str  # 막혔을 때 할 일


class Study(BaseModel):
    started_on: str  # 1일차 날짜
    guide: StudyGuide | None = None  # 예전에 만든 루틴에는 없다
    days: list[StudyDay]


class TimeRecord(BaseModel):
    """끝낸 카드에 실제로 걸린 시간. 카드가 사라져도 보정에 쓰도록 따로 둔다."""
    kind: CardKind
    estimate: int  # 처음 잡은 예상 시간
    actual: int


class Calibration(BaseModel):
    """카드 종류별 보정 (ADR 0027)."""
    kind: CardKind
    count: int  # 기록 수
    ratio: float  # 실제/예상의 평균
    factor: float  # 남은 카드에 곱하는 값 (1.0 쪽으로 당긴 값)


class Trial(BaseModel):
    """취업 시뮬레이션에서 순위를 우연보다 뚜렷하게 올린 준비 조합 (ADR 0041)."""
    card_ids: list[str]
    rank_before: int
    rank: int  # 3번 심사한 서류 순위의 중앙값
    worst: int
    score_change: float


class KeywordQuestion(BaseModel):
    question: str
    answer: str  # 답변 요점


class KeywordDetail(BaseModel):
    """키워드를 처음 누를 때 만든다."""
    summary: str
    questions: list[KeywordQuestion]
    mine: str | None  # 내 경험과 연결한 말. 관련 경험이 없으면 None
    site: Site | None


class Keyword(BaseModel):
    id: str
    title: str
    reason: str
    posting_ids: list[str]  # 도움이 되는 공고
    detail: KeywordDetail | None = None


class CodingProblem(BaseModel):
    title: str
    url: str
    level: int  # 프로그래머스 난이도


class CodingTopic(BaseModel):
    title: str
    about: str
    reason: str
    problems: list[CodingProblem]


class KeywordAdvice(BaseModel):
    """면접과 코딩테스트에서 공부할 키워드 추천 (ADR 0039)."""
    developer: bool  # 개발 공고가 없으면 직무 면접 개념을 추천하고 코딩테스트는 비운다
    interview: list[Keyword]
    coding: list[CodingTopic]


class Plan(BaseModel):
    """저장하는 것. 날짜와 우선순위는 볼 때마다 계산한다."""
    cards: list[Card] = []
    studies: dict[str, Study] = {}  # 카드 id -> 공부 루틴
    transfers: dict[str, str] = {}  # 불합격한 공고 id -> 환승한 공고 id
    daily_hours: int = 4  # 하루에 준비할 수 있는 시간
    overrides: dict[str, int] = {}  # 카드 id -> 사용자가 고친 예상 시간
    records: dict[str, TimeRecord] = {}  # 카드 id -> 실제 걸린 시간
    done_at: dict[str, str] = {}  # 카드 id -> 끝낸 시각. 크루 소식의 순서에 쓴다
    trials: dict[str, list[Trial]] = {}  # 공고 id -> 시뮬레이션에서 효과를 본 조합. 먼저 할 일을 고를 때 쓴다
    keywords: KeywordAdvice | None = None  # 마지막으로 추천받은 키워드

    @field_validator("cards", mode="before")
    @classmethod
    def _drop_resume_cards(cls, cards):
        """이력서 카드를 없애기 전에 저장한 일정도 읽는다 (ADR 0016)."""
        return [c for c in cards if not (isinstance(c, dict) and c.get("kind") == "resume")]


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
    base_hours: int = 0  # 처음 잡은 예상 시간. hours는 지금 계산에 쓰는 값
    low: int = 0
    high: int = 0
    edited: bool = False  # 사용자가 직접 고침
    calibrated: bool = False  # 내 기록으로 보정함
    actual_hours: int | None = None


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


class PriceItem(BaseModel):
    card_id: str
    title: str
    hours: int
    done: bool
    reduced: bool  # 이미 한 준비 덕분에 시간이 줄어든 보완 카드


class Price(BaseModel):
    """공고 하나에 지원하는 데 드는 예상 시간. 면접은 합격한 뒤의 일이라 따로 적는다."""
    posting_id: str
    full: int  # 정가: 끝낸 준비까지 더한 시간
    discount: int  # 끝낸 준비의 시간
    current: int  # 앞으로 드는 시간
    discounted: list[str]  # 할인된 준비 이름
    items: list[PriceItem]
    interview_hours: int  # 합격하면 더 드는 면접 준비 시간


class Budget(BaseModel):
    """내 시간 잔액. 마감일이 있는 공고가 없으면 until, available, balance가 null이다."""
    daily_hours: int
    until: str | None  # 가장 늦은 마감
    available: int | None  # 그날까지 쓸 수 있는 시간
    needed: int  # 공고마다 남은 준비. 함께 쓰는 준비는 한 번만 센다
    balance: int | None  # 음수면 부족한 시간


class StudyToday(BaseModel):
    """시작한 공부 루틴에서 오늘 할 분량."""
    card_id: str
    card_title: str
    number: int  # 며칠째 분량인지 (1부터)
    total: int
    title: str
    tasks: list[str]
    late: int  # 밀린 날 수
    task: str = ""  # 아직 체크하지 않은 첫 할 일
    minutes: int = 0  # 그 할 일의 예상 시간
    left: int = 0  # 그날 남은 할 일의 시간 합


class Choice(BaseModel):
    """준비할 공고를 고른 한 가지 방법."""
    posting_ids: list[str]  # 마감이 빠른 순서
    card_ids: list[str]  # 끝내야 하는 카드. 함께 쓰는 카드는 한 번만
    hours: int


class Optimization(BaseModel):
    """남은 시간 안에 몇 곳에 지원할 수 있는지 코드로 계산한 결과 (ADR 0023)."""
    daily_hours: int
    candidates: int  # 따져 본 공고 수
    by_deadline: Choice  # 마감 급한 순
    best: Choice  # 골라서
    exact: bool  # False면 탐색 한도에 닿아, 찾은 것 중 가장 좋은 결과


class OptimizationExample(BaseModel):
    """시연용 예시 데이터로 계산한 결과."""
    names: dict[str, str]  # 공고 id -> 이름
    cards: dict[str, str]  # 카드 id -> 이름과 시간
    deadlines: dict[str, int]  # 공고 id -> 마감까지 남은 날
    result: Optimization


class PlanView(BaseModel):
    cards: list[CardView]
    focus: list[Focus]  # 먼저 할 일 (최대 3개)
    today: list[StudyToday] = []
    warnings: list[str]
    saved_hours: int
    needs_sync: bool  # 아직 카드로 만들지 않은 요건이 있음
    lines: list[Line]
    prices: list[Price]  # 불합격했거나 마감이 지난 공고는 빠진다
    budget: Budget
    optimization: Optimization | None = None
    calibrations: list[Calibration] = []  # 남은 카드에 적용한 보정


class PlanUpdate(BaseModel):
    daily_hours: int = Field(ge=1, le=8)


class CardUpdate(BaseModel):
    status: CardStatus | None = None
    hours: int | None = Field(None, ge=1, le=100)  # 직접 고친 예상 시간. null을 보내면 처음 값으로
    actual_hours: int | None = Field(None, ge=1, le=200)  # 끝낸 카드에 실제로 걸린 시간


class ReuseDecision(BaseModel):
    apply: bool  # False면 제안을 지우고 새로 준비한다


class TransferRequest(BaseModel):
    from_id: str
    to_id: str


# ---- 개취뽀: 기록을 이어서 찾은 것 ----

class Gain(BaseModel):
    posting: str
    before: int | None  # 적합도 점수. 판정한 요건이 적으면 null
    after: int | None


class Lever(BaseModel):
    """하나만 준비해도 여러 공고의 부족한 요건을 채우는 카드."""
    card_id: str
    title: str
    hours: int
    gains: list[Gain]


class ExperienceFit(BaseModel):
    posting_id: str
    posting: str
    requirement: str


class ExperienceUse(BaseModel):
    name: str
    used_in: list[str]  # 이 경험을 자소서에 쓴 공고
    fits: list[ExperienceFit]  # 이 경험이 요건의 근거인데 아직 자소서에 쓰지 않은 공고


class FailurePattern(BaseModel):
    title: str
    done: bool  # 그 뒤에 이미 준비를 끝냈는지
    failed: list[str]  # 이 준비가 부족했던 불합격 공고
    active: list[str]  # 이 준비가 필요한 지금 담은 공고


class StageCount(BaseModel):
    stage: ApplyStage | None
    count: int


class Insights(BaseModel):
    levers: list[Lever]
    experiences: list[ExperienceUse]
    failures: list[StageCount]
    patterns: list[FailurePattern]


CertFit = Literal["named", "high", "some"]  # 공고에 적힘 > 핵심 업무와 맞음 > 일부 도움


class CertSuggestion(BaseModel):
    exam_id: ExamId
    name: str
    fit: CertFit
    reason: str
    note: str | None  # 응시 자격처럼 미리 확인할 것
    hours: int
    posting_ids: list[str]  # 도움이 되는 공고
    exam: ExamInfo | None


class CertRequest(BaseModel):
    posting_ids: list[str]


class StudyView(BaseModel):
    card: CardView
    study: Study | None


class TaskCheck(BaseModel):
    done: bool


# ---- 개취뽀: 불합격한 준비 되살리기 ----

class SavedUpdate(BaseModel):
    """rejected는 지금 단계를 불합격으로 하거나 불합격을 취소한다. stages는 단계와 결과를 통째로 바꾼다."""
    rejected: bool | None = None
    stages: list[Stage] | None = Field(default=None, min_length=1, max_length=8)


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


# ---- 개취뽀: 자소서 도우미 ----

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


class EssayQuestionInput(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    limit: int | None = Field(default=None, ge=1, le=10000)  # 최대 글자 수 (공백 포함)


class EssayQuestion(EssayQuestionInput):
    id: str


class AnswerFeedback(BaseModel):
    score: int  # 0~100
    good: str
    improve: str
    example: str  # 내 사실로 쓴 모범 답안
    manner: str | None = None  # 태도 조언. 답할 때 잰 수치가 없으면 None


class AnswerSignals(BaseModel):
    """답하는 동안 브라우저가 웹캠과 음성 인식으로 잰 수치. 영상과 소리는 서버로 오지 않는다.

    웹캠을 끄면 얼굴·자세 값이, 글로 답하면 말 값이 None이다.
    """
    seconds: float = Field(ge=0, le=3600)  # 답한 시간
    face: float | None = Field(default=None, ge=0, le=1)  # 얼굴이 화면에 보인 비율
    gaze: float | None = Field(default=None, ge=0, le=1)  # 얼굴이 보일 때 정면(카메라·화면)을 본 비율
    head_tilt: float | None = Field(default=None, ge=0, le=90)  # 고개 좌우 기울기 평균(도)
    head_motion: float | None = Field(default=None, ge=0, le=90)  # 고개 방향이 흔들린 정도(도, 표준편차)
    smile: float | None = Field(default=None, ge=0, le=1)  # 미소 비율
    stiff: float | None = Field(default=None, ge=0, le=1)  # 굳은 표정(미간 찌푸림, 입술 누름) 비율
    shoulder_tilt: float | None = Field(default=None, ge=0, le=90)  # 어깨 기울기 평균(도)
    slouch: float | None = Field(default=None, ge=0, le=1)  # 처음 자세보다 구부정한 비율
    chars_per_min: int | None = Field(default=None, ge=0, le=2000)  # 말한 글자 수(공백 제외) / 분
    fillers: int | None = Field(default=None, ge=0, le=1000)  # '음', '어' 같은 군말 횟수


class InterviewTurn(BaseModel):
    kind: Literal["기술", "인성", "자소서 확인", "꼬리 질문"]
    question: str
    answer: str | None = None
    feedback: AnswerFeedback | None = None
    signals: AnswerSignals | None = None


class InterviewReport(BaseModel):
    score: int  # 답변 점수의 평균. 태도는 점수에 넣지 않는다
    summary: str
    strengths: list[str]
    improvements: list[str]
    manner: str | None = None  # 태도 총평. 잰 수치가 없으면 None
    signals: AnswerSignals | None = None  # 답한 시간으로 가중 평균한 수치 (군말은 합계)


class Interview(BaseModel):
    id: str | None = None  # 끝난 면접에만 있다
    at: str | None = None  # 끝난 시각. 기록을 쌓기 전에 본 면접은 끝나도 None이다
    turns: list[InterviewTurn]  # 물어본 질문. 마지막 하나만 답이 없을 수 있다
    waiting: list[InterviewTurn] = []  # 아직 묻지 않은 질문
    report: InterviewReport | None = None


class InterviewView(BaseModel):
    id: str | None
    at: str | None
    turns: list[InterviewTurn]
    remaining: int  # 지금 질문 뒤에 남은 질문 수 (꼬리 질문 제외)
    report: InterviewReport | None


class InterviewRequest(BaseModel):
    action: Literal["start", "answer", "finish"]
    answer: str = Field(default="", max_length=3000)
    signals: AnswerSignals | None = None  # answer일 때만


class Documents(BaseModel):
    """공고 하나에 저장하는 글."""
    questions: list[EssayQuestion] = []  # 사용자가 직접 추가한 문항
    essays: dict[str, Writing] = {}  # 문항 -> 답
    interview: Interview | None = None  # 진행 중인 면접
    interviews: list[Interview] = []  # 끝난 면접. 오래된 것부터

    @model_validator(mode="after")
    def _keep_finished(self):
        """끝난 면접을 하나만 저장하던 때의 데이터를 기록으로 옮긴다."""
        if self.interview and self.interview.report:
            self.interviews.append(self.interview.model_copy(update={"id": self.interview.id or "first"}))
            self.interview = None
        return self


class DocumentsView(BaseModel):
    essays: dict[str, Writing]
    interview: InterviewView | None  # 진행 중인 면접
    interviews: list[InterviewView]  # 끝난 면접 기록. 최근 것부터
    questions: list[EssayQuestion]


class WritingRequest(BaseModel):
    question: str
    action: Literal["draft", "evaluate", "improve", "restore"]
    text: str = Field(default="", max_length=10000)
    note: str = Field(default="", max_length=3000)


# ---- 개취뽀: 크루 (ADR 0036) ----

CrewName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
MemberName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10)]


class CrewShare(BaseModel):
    """크루원에게 보여 줄 것. 처음에는 진행률만 보인다."""
    progress: bool = True  # 끄면 내 시간은 열차에도 더하지 않는다
    postings: bool = False  # 지원 중인 공고와 끝낸 준비의 이름
    spec: bool = False
    essays: list[str] = []  # 자소서를 보여 줄 공고 id


class Crew(BaseModel):
    """저장하는 것."""
    id: str
    code: str  # 초대 링크에 넣는 값
    name: str


class Membership(BaseModel):
    """저장하는 것. 한 사람은 크루 하나에만 속한다."""
    user_id: str  # 화면에 보내지 않는다
    crew_id: str
    id: str  # 크루원끼리 서로를 가리키는 값
    name: str
    joined_at: str
    share: CrewShare = CrewShare()
    essays_at: dict[str, str] = {}  # 자소서를 공개한 공고 id -> 그때의 saved_at. 뺐다가 다시 담은 공고는 비공개로 돌아간다
    cheers: list[str] = []  # 내가 응원한 소식


class CrewCreate(BaseModel):
    name: CrewName
    member_name: MemberName


class CrewJoin(BaseModel):
    code: str = Field(max_length=40)
    member_name: MemberName


class CrewInvite(BaseModel):
    name: str
    members: list[str]
    full: bool


class CheerRequest(BaseModel):
    news_id: str = Field(max_length=40)
    on: bool


class CrewProgress(BaseModel):
    done: int
    total: int
    hours: int  # 끝낸 준비의 예상 시간


class CrewMember(BaseModel):
    id: str
    name: str
    me: bool
    progress: CrewProgress | None  # 비공개면 null


class CrewNews(BaseModel):
    """크루원이 끝낸 준비."""
    id: str
    name: str
    me: bool
    kind: CardKind
    title: str | None  # 공고와 준비 이름을 공개하지 않았으면 null
    hours: int
    cheers: list[str]  # 응원한 사람 이름
    cheered: bool


class CrewView(BaseModel):
    name: str
    code: str
    hours: int  # 열차가 온 거리
    station_hours: int
    members: list[CrewMember]
    news: list[CrewNews]
    share: CrewShare  # 내 공개 설정


class CrewPosting(BaseModel):
    title: str
    org: str | None
    deadline: str | None


class CrewAnswer(BaseModel):
    question: str
    text: str


class CrewEssay(BaseModel):
    posting: str
    answers: list[CrewAnswer]


class CrewMemberDetail(BaseModel):
    """공개한 것만 담는다. 비공개면 null."""
    postings: list[CrewPosting] | None
    spec: list[str] | None
    essays: list[CrewEssay]

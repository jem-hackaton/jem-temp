// backend/app/schemas.py 와 1:1로 맞출 것

export type StepStatus = "running" | "done" | "error";

export type AgentEvent =
  | { type: "session"; session_id: string }
  | { type: "step"; step_id: string; label: string; status: StepStatus; detail: string | null }
  | { type: "text"; delta: string }
  | { type: "text_reset"; chars: number } // 마지막 chars 글자를 지움 (서버가 같은 턴을 재시도할 때)
  | { type: "notice"; message: string }
  | {
      type: "approval_request";
      session_id: string;
      tool: string;
      title: string;
      payload: Record<string, unknown>;
    }
  | { type: "done" }
  | { type: "error"; message: string };

export type Step = Extract<AgentEvent, { type: "step" }>;
export type ApprovalRequest = Extract<AgentEvent, { type: "approval_request" }>;

// ---- 개취뽀: 스펙, 공고, 분석 ----

export type PostingType =
  | "club"
  | "bootcamp"
  | "intern_experience"
  | "intern_conversion"
  | "intern"
  | "contest"
  | "job";

export type Project = { name: string; role: string | null; stack: string[]; outcomes: string[] };

export type Spec = {
  name: string | null;
  school: string | null;
  major: string | null;
  grade: string | null;
  gpa: string | null;
  desired_roles: string[];
  skills: string[];
  projects: Project[];
  experiences: string[];
  certificates: string[];
  awards: string[];
  languages: string[];
  links: string[];
};

export type Posting = {
  id: string;
  type: PostingType;
  org: string | null;
  title: string;
  deadline: string | null; // YYYY-MM-DD, 없으면 상시/채용 시 마감
  tags: string[];
  url: string | null;
  apply_url: string | null;
  source: string;
  details: Record<string, string>;
  custom: boolean;
};

export type PostingSource = { name: string; count: number; live: boolean };
export type PostingList = { postings: Posting[]; sources: PostingSource[] };

export type Requirement = {
  text: string;
  kind: "required" | "preferred" | "certificate";
  status: "met" | "gap" | "check"; // check: 스펙으로 알 수 없어 본인이 확인할 조건 (점수에서 제외)
  evidence: string[];
};

export type Analysis = {
  summary: string;
  basis: "original" | "estimated"; // estimated: 원문 요건이 없어 직무 일반 요건으로 추정
  score: number | null;
  requirements: Requirement[];
  essay_questions: string[];
  schedule: string[];
  stale: boolean; // 분석 뒤에 스펙이 바뀜
};

/** 전형 한 단계. 앞 단계에 합격해야 다음 단계의 결과를 적을 수 있다 */
export type Stage = { name: string; result: "passed" | "rejected" | null };

export type SavedPosting = {
  posting: Posting;
  saved_at: string;
  source_text: string | null;
  analysis: Analysis | null;
  stages: Stage[]; // 1차, 2차, n차 전형
  rejected: boolean; // 한 단계라도 불합격. 일정에서는 빠지고 끝낸 준비만 남는다
  passed: boolean; // 모든 단계 합격. 표시만 하고 일정은 그대로 둔다
};

export type Me = { spec: Spec | null; saved: SavedPosting[]; storage: "supabase" | "memory" };

// ---- 개취뽀: 준비 일정 (칸반) ----

export type CardKind = "study" | "cert" | "essay" | "resume" | "work" | "test" | "interview" | "submit";
export type CardStatus = "todo" | "doing" | "done";

export type ExamInfo = {
  name: string;
  round: string;
  apply: [string, string] | null;
  exam_date: string;
  result_date: string | null;
  in_time: boolean | null; // 지원 마감 전에 결과가 나오는지. 알 수 없으면 null
  verified: boolean;
  url: string;
};

/** 이미 완료한 카드로 해결된다는 제안. applied가 true면 이 카드는 보완 카드다 */
export type Reuse = {
  card_id: string; // 완료한 카드
  match: "same" | "partial";
  reason: string;
  title: string;
  hours: number;
  steps: string[];
  applied: boolean;
};

export type PlanCard = {
  id: string;
  kind: CardKind;
  title: string;
  hours: number;
  steps: string[];
  status: CardStatus;
  sources: { posting_id: string; text: string }[];
  exam_id: string | null;
  posting_ids: string[];
  start: string | null; // 이날에는 시작해야 함
  due: string | null; // 마감일이 없는 공고면 null
  saved_hours: number;
  exam: ExamInfo | null;
  reuse: Reuse | null;
  common_for: string[]; // 회사와 상관없이 한 번만 하는 준비면, 이 준비를 쓰는 공고 전부
  transferred: boolean; // 불합격한 공고에서 환승해 온 공고의 남은 준비
};

/** 노선도에서 공고 하나. 여러 노선에 같은 card_id가 있으면 환승역이다 */
export type Line = {
  posting_id: string;
  rejected: boolean;
  stations: { card_id: string; title: string; done: boolean }[];
  remaining: number;
  transfers: { posting_id: string; remaining: number; reused: string[] }[];
  transferred_to: string | null;
};

/** 공고 하나에 지원하는 데 드는 예상 시간. 면접은 합격한 뒤의 일이라 따로 적는다 */
export type Price = {
  posting_id: string;
  full: number; // 정가: 끝낸 준비까지 더한 시간
  discount: number; // 끝낸 준비의 시간
  current: number; // 앞으로 드는 시간
  discounted: string[]; // 할인된 준비 이름
  items: { card_id: string; title: string; hours: number; done: boolean; reduced: boolean }[]; // reduced: 시간이 줄어든 보완 카드
  interview_hours: number; // 합격하면 더 드는 면접 준비 시간
};

/** 내 시간 잔액. 마감일이 있는 공고가 없으면 until, available, balance가 null이다 */
export type Budget = {
  daily_hours: number;
  until: string | null; // 가장 늦은 마감
  available: number | null;
  needed: number; // 함께 쓰는 준비는 한 번만 센다
  balance: number | null; // 음수면 부족한 시간
};

export type PlanView = {
  cards: PlanCard[];
  focus: { card_id: string; reason: string }[];
  warnings: string[];
  saved_hours: number;
  needs_sync: boolean; // 아직 카드로 만들지 않은 요건이 있음
  lines: Line[];
  prices: Price[]; // 불합격했거나 마감이 지난 공고는 빠진다
  budget: Budget;
};

// ---- 개취뽀: 이력서·자소서 도우미 ----

export type Criterion = { name: string; score: number; reason: string; suggestion: string };
export type Evaluation = {
  score: number;
  criteria: Criterion[];
  questions: string[]; // 답을 메모에 적으면 글이 좋아지는 질문
};
export type Evidence = { sentence: string; sources: string[] }; // sources가 비면 본인이 확인할 문장
export type Version = { text: string; evidence: Evidence[]; evaluation: Evaluation | null };
export type Writing = Version & {
  note: string;
  adapted_from: string | null; // 비슷한 문항의 답을 바꿔 썼으면 그 공고 이름
  previous: Version | null; // 개선을 반영하기 전 글
};
export type EssayQuestion = { text: string; limit: number | null };
export type DocumentsView = {
  resume: Writing | null;
  essays: Record<string, Writing>;
  interview: Interview | null;
  questions: EssayQuestion[];
  questions_basis: "original" | "common"; // common: 공고에 문항이 없어 흔한 문항을 씀
};
export type WritingRequest = {
  question: string | null; // null이면 이력서
  action: "draft" | "evaluate" | "improve" | "restore";
  text?: string;
  note?: string;
};

// ---- 개취뽀: AI 면접 ----

export type InterviewTurn = {
  kind: "기술" | "인성" | "자소서 확인" | "꼬리 질문";
  question: string;
  answer: string | null;
  feedback: { score: number; good: string; improve: string; example: string } | null;
};
export type Interview = {
  turns: InterviewTurn[]; // 물어본 질문. 마지막 하나만 답이 없을 수 있다
  remaining: number; // 지금 질문 뒤에 남은 질문 수 (꼬리 질문 제외)
  report: { score: number; summary: string; strengths: string[]; improvements: string[] } | null;
};
export type InterviewRequest = { action: "start" | "answer" | "finish"; answer?: string };

// ---- 개취뽀: 불합격한 준비 되살리기 ----

export type Recycle = {
  spent_hours: number;
  kept_hours: number;
  works: { title: string; hours: number; kept: number }[];
};
export type NextPosting = {
  posting: Posting;
  saved: boolean; // 이미 담은 공고면 내 일정으로 계산하고, 아니면 추정한다
  extra_hours: number;
  reused: string[]; // 다시 쓰는 준비
  todo: { title: string; hours: number }[];
};

// ---- 개취뽀: 공부 루틴 ----

export type Lesson = {
  summary: string[];
  problems: { question: string; answer: string }[];
  quiz: { question: string; choices: string[]; answer: number; explanation: string }[];
  sites: { name: string; url: string }[];
};
export type StudyDay = {
  title: string;
  tasks: string[];
  lesson: Lesson | null; // 그날 공부를 열 때 만든다
  answers: number[] | null; // 마지막으로 낸 퀴즈 답
  done: boolean;
};
export type StudyView = { card: PlanCard; study: { started_on: string; days: StudyDay[] } | null };

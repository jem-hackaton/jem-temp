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

export type SavedPosting = {
  posting: Posting;
  saved_at: string;
  source_text: string | null;
  analysis: Analysis | null;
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
};

export type PlanView = {
  cards: PlanCard[];
  focus: { card_id: string; reason: string }[];
  warnings: string[];
  saved_hours: number;
  needs_sync: boolean; // 아직 카드로 만들지 않은 요건이 있음
};

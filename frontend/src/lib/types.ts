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

/** 모든 칸은 비워 둘 수 있다. 달은 YYYY-MM, 날짜는 YYYY-MM-DD */
export type Military = { status: string | null; start: string | null; end: string | null };
export type HighSchool = { name: string | null; start: string | null; end: string | null };
export type University = {
  name: string | null;
  major: string | null;
  start: string | null;
  end: string | null;
  status: string | null;
  gpa: string | null;
  gpa_max: string | null;
};
export type Career = {
  employment: string | null;
  company: string | null;
  department: string | null;
  start: string | null;
  end: string | null; // 재직 중이면 null
  position: string | null;
  duties: string | null;
};
export type Activity = { kind: string | null; name: string | null; start: string | null; end: string | null; description: string | null };
export type GlobalExperience = {
  kind: string | null;
  country: string | null;
  start: string | null;
  end: string | null;
  language: string | null;
  note: string | null;
};
export type Certificate = { name: string | null; issuer: string | null; acquired: string | null };
export type LanguageScore = { test: string | null; score: string | null; acquired: string | null };
export type Award = { name: string | null; organizer: string | null; date: string | null; description: string | null };
/** 올린 PDF. text는 서버가 뽑은 글자이고, 읽지 못했으면 비어 있다 */
export type Portfolio = { filename: string; size: number; uploaded_at: string; text: string };

export type Spec = {
  name: string | null;
  birth_date: string | null;
  gender: string | null;
  email: string | null;
  phone: string | null;
  military: Military | null;
  nationality: string | null;
  veteran: string | null;
  disability: string | null;
  desired_roles: string[];
  high_schools: HighSchool[];
  universities: University[];
  careers: Career[];
  activities: Activity[];
  global_experiences: GlobalExperience[];
  certificates: Certificate[];
  languages: LanguageScore[];
  awards: Award[];
  skills: string[];
  links: string[];
  portfolio: Portfolio | null; // /api/spec/portfolio 로만 바꾼다. PUT /api/spec 에 보낸 값은 서버가 무시한다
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
  closed?: boolean; // 지원 페이지가 없어져 마감된 것으로 보임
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
export type ApplyStage = "document" | "test" | "interview" | "final";
// 실제 지원 기록
export type ApplyRecord = {
  result: "passed" | "failed" | null;
  stage: ApplyStage | null; // 결과가 나온 전형
  interview_questions: string[]; // 실제로 받은 질문
  essay: string; // 다른 곳에서 써서 제출한 자기소개서
};

export type SavedPosting = {
  posting: Posting;
  saved_at: string;
  source_text: string | null;
  analysis: Analysis | null;
  stages: Stage[]; // 1차, 2차, n차 전형
  rejected: boolean; // 한 단계라도 불합격. 일정에서는 빠지고 끝낸 준비만 남는다
  passed: boolean; // 모든 단계 합격. 표시만 하고 일정은 그대로 둔다
  record: ApplyRecord | null;
};

export type Me = { spec: Spec | null; saved: SavedPosting[]; storage: "supabase" | "memory" };

// ---- 개취뽀: 준비 일정 (칸반) ----

export type CardKind = "study" | "cert" | "essay" | "work" | "test" | "interview" | "submit";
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
  sources: { posting_id: string; text: string; linked?: boolean }[]; // linked: 불합격한 뒤에 이은 요건
  exam_id: string | null;
  recommended: boolean; // 추천을 보고 직접 넣은 자격증
  posting_ids: string[];
  start: string | null; // 이날에는 시작해야 함
  due: string | null; // 마감일이 없는 공고면 null
  saved_hours: number;
  exam: ExamInfo | null;
  reuse: Reuse | null;
  common_for: string[]; // 회사와 상관없이 한 번만 하는 준비면, 이 준비를 쓰는 공고 전부
  transferred: boolean; // 불합격한 공고에서 환승해 온 공고의 남은 준비
  base_hours?: number; // 처음 잡은 예상 시간. hours는 지금 계산에 쓰는 값
  low?: number;
  high?: number;
  edited?: boolean; // 사용자가 직접 고침
  calibrated?: boolean; // 내 기록으로 보정함
  actual_hours?: number | null;
};

/** 카드 종류별 보정 (ADR 0027) */
export type Calibration = {
  kind: CardKind;
  count: number;
  ratio: number; // 실제/예상의 평균
  factor: number; // 남은 카드에 곱하는 값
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

/** 준비할 공고를 고른 한 가지 방법. 함께 쓰는 카드는 한 번만 센다 */
export type Choice = { posting_ids: string[]; card_ids: string[]; hours: number };

/** 남은 시간 안에 몇 곳에 지원할 수 있는지 코드로 계산한 결과 (ADR 0023) */
export type Optimization = {
  daily_hours: number;
  candidates: number;
  by_deadline: Choice; // 마감 급한 순
  best: Choice; // 골라서
  exact: boolean; // false면 탐색 한도에 닿아, 찾은 것 중 가장 좋은 결과
};

/** 시연용 예시 데이터로 계산한 결과 */
export type OptimizationExample = {
  names: Record<string, string>;
  cards: Record<string, string>;
  deadlines: Record<string, number>; // 마감까지 남은 날
  result: Optimization;
};

export type StudyToday = {
  card_id: string;
  card_title: string;
  number: number; // 며칠째 분량인지 (1부터)
  total: number;
  title: string;
  tasks: string[];
  late: number; // 밀린 날 수
  task?: string; // 아직 체크하지 않은 첫 할 일
  minutes?: number; // 그 할 일의 예상 시간
  left?: number; // 그날 남은 할 일의 시간 합
};

export type CertSuggestion = {
  exam_id: string;
  name: string;
  fit: "named" | "high" | "some"; // 공고에 적힘 > 핵심 업무와 맞음 > 일부 도움
  reason: string;
  note: string | null; // 응시 자격처럼 미리 확인할 것
  hours: number;
  posting_ids: string[];
  exam: ExamInfo | null;
};

export type KeywordDetail = {
  summary: string;
  questions: { question: string; answer: string }[];
  mine: string | null; // 관련 경험이 있을 때만
  site: { name: string; url: string } | null;
};

export type Keyword = {
  id: string;
  title: string;
  reason: string;
  posting_ids: string[];
  detail: KeywordDetail | null; // 처음 누를 때 만든다
};

export type CodingTopic = {
  title: string;
  about: string;
  reason: string;
  problems: { title: string; url: string; level: number }[];
};

export type KeywordAdvice = {
  developer: boolean; // 개발 공고가 없으면 직무 면접 개념만 추천한다
  interview: Keyword[];
  coding: CodingTopic[];
};

export type PlanView = {
  cards: PlanCard[];
  focus: { card_id: string; reason: string }[];
  today: StudyToday[]; // 시작한 공부 루틴의 오늘 분량
  warnings: string[];
  saved_hours: number;
  needs_sync: boolean; // 아직 카드로 만들지 않은 요건이 있음
  lines: Line[];
  prices: Price[]; // 불합격했거나 마감이 지난 공고는 빠진다
  budget: Budget;
  optimization?: Optimization | null;
  calibrations?: Calibration[];
};

// ---- 개취뽀: 자소서 도우미 ----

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
export type EssayQuestionInput = { text: string; limit: number | null }; // limit: 최대 글자 수 (공백 포함)
export type EssayQuestion = EssayQuestionInput & { id: string };
export type DocumentsView = {
  essays: Record<string, Writing>;
  interview: Interview | null; // 진행 중인 면접
  interviews: Interview[]; // 끝난 면접 기록. 최근 것부터
  questions: EssayQuestion[];
};
export type WritingRequest = {
  question: string;
  action: "draft" | "evaluate" | "improve" | "restore";
  text?: string;
  note?: string;
};

// ---- 개취뽀: AI 면접 ----

// 답하는 동안 브라우저가 웹캠과 음성 인식으로 잰 수치. 영상과 소리는 서버로 보내지 않는다.
// 웹캠을 끄면 얼굴·자세 값이, 글로 답하면 말 값이 null이다.
export type AnswerSignals = {
  seconds: number; // 답한 시간
  face: number | null; // 얼굴이 화면에 보인 비율 0~1
  gaze: number | null; // 얼굴이 보일 때 정면을 본 비율 0~1
  head_tilt: number | null; // 고개 좌우 기울기 평균(도)
  head_motion: number | null; // 고개 방향이 흔들린 정도(도)
  smile: number | null; // 미소 비율 0~1
  stiff: number | null; // 굳은 표정 비율 0~1
  shoulder_tilt: number | null; // 어깨 기울기 평균(도)
  slouch: number | null; // 처음 자세보다 구부정한 비율 0~1
  chars_per_min: number | null; // 말한 글자 수(공백 제외) / 분
  fillers: number | null; // 군말 횟수
};
export type InterviewTurn = {
  kind: "기술" | "인성" | "자소서 확인" | "꼬리 질문";
  question: string;
  answer: string | null;
  feedback: { score: number; good: string; improve: string; example: string; manner: string | null } | null;
  signals: AnswerSignals | null;
};
export type Interview = {
  id: string | null; // 끝난 면접에만 있다
  at: string | null; // 끝난 시각. 기록을 쌓기 전에 본 면접은 끝나도 null이다
  turns: InterviewTurn[]; // 물어본 질문. 마지막 하나만 답이 없을 수 있다
  remaining: number; // 지금 질문 뒤에 남은 질문 수 (꼬리 질문 제외)
  report: {
    score: number; // 답변 내용 점수. 태도는 넣지 않는다
    summary: string;
    strengths: string[];
    improvements: string[];
    manner: string | null; // 태도 총평
    signals: AnswerSignals | null; // 답한 시간으로 가중 평균 (군말은 합계)
  } | null;
};
export type InterviewRequest = { action: "start" | "answer" | "finish"; answer?: string; signals?: AnswerSignals | null };

// ---- 개취뽀: 기록을 이어서 찾은 것 ----

export type Insights = {
  levers: {
    card_id: string;
    title: string;
    hours: number;
    gains: { posting: string; before: number | null; after: number | null }[]; // 적합도 점수
  }[];
  experiences: {
    name: string;
    used_in: string[]; // 이 경험을 자소서에 쓴 공고
    fits: { posting_id: string; posting: string; requirement: string }[]; // 근거가 되는데 아직 쓰지 않은 공고
  }[];
  failures: { stage: ApplyStage | null; count: number }[];
  patterns: { title: string; done: boolean; failed: string[]; active: string[] }[];
};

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

export type StudyTask = {
  text: string;
  kind: string; // 읽기, 따라 하기, 직접 만들기, 문제 풀기
  method: string[]; // 어떻게 하는지 2~3단계
  minutes: number;
  done_when: string; // 끝났다고 볼 수 있는 기준
  amount?: string; // 분량 (예: 3문제)
  site?: { name: string; url: string } | null; // 이 할 일을 하는 곳
  done: boolean;
};
export type StudyDay = {
  title: string;
  tasks: string[];
  plan?: StudyTask[]; // 할 일별 방법과 시간. 예전에 만든 루틴에는 없다
  sites: { name: string; url: string }[];
  done: boolean;
};
/** 처음부터 끝까지의 공부법 (ADR 0029) */
export type StudyGuide = {
  steps: { title: string; goal: string }[];
  approach: string;
  reason: string;
  mistakes: string[];
  stuck: string;
};
export type StudyView = { card: PlanCard; study: { started_on: string; guide?: StudyGuide | null; days: StudyDay[] } | null };

// ---- 개취뽀: 크루 (ADR 0036) ----

/** 크루원에게 보여 줄 것. essays는 자소서를 보여 줄 공고 id */
export type CrewShare = { progress: boolean; postings: boolean; spec: boolean; essays: string[] };
export type CrewMember = {
  id: string;
  name: string;
  me: boolean;
  progress: { done: number; total: number; hours: number } | null; // 비공개면 null
};
/** 크루원이 끝낸 준비 */
export type CrewNews = {
  id: string;
  name: string;
  me: boolean;
  kind: CardKind;
  title: string | null; // 준비 이름을 공개하지 않았으면 null
  hours: number;
  cheers: string[]; // 응원한 사람 이름
  cheered: boolean;
};
export type CrewView = {
  name: string;
  code: string; // 초대 링크에 넣는 값
  hours: number; // 열차가 온 거리
  station_hours: number;
  members: CrewMember[];
  news: CrewNews[];
  share: CrewShare; // 내 공개 설정
};
export type CrewInvite = { name: string; members: string[]; full: boolean };
/** 공개한 것만 들어 있다. 비공개면 null */
export type CrewMemberDetail = {
  postings: { title: string; org: string | null; deadline: string | null }[] | null;
  spec: string[] | null;
  essays: { posting: string; answers: { question: string; text: string }[] }[];
};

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

"use client";

import { useCallback, useRef, useState } from "react";

import { postJson, StreamCutError, streamEvents } from "@/lib/api";
import type { AgentEvent, ApprovalRequest, Step } from "@/lib/types";

export type Turn = { role: "user" | "assistant"; text: string };

type Request = { path: string; body: Record<string, unknown> };

export function useAgent() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryable, setRetryable] = useState(false); // 스트림이 끊겼을 때만 "다시 보내기" 노출
  const abortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<string | null>(null); // 다음 질문에 붙여 보내 대화를 이어간다
  const lastRequestRef = useRef<Request | null>(null);

  const handle = useCallback((ev: AgentEvent) => {
    switch (ev.type) {
      case "session":
        sessionRef.current = ev.session_id;
        break;
      case "step":
        setSteps((prev) => {
          const i = prev.findIndex((s) => s.step_id === ev.step_id);
          if (i === -1) return [...prev, ev];
          const next = [...prev];
          next[i] = ev;
          return next;
        });
        break;
      case "text":
        setTurns((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role === "assistant") {
            return [...prev.slice(0, -1), { ...last, text: last.text + ev.delta }];
          }
          return [...prev, { role: "assistant", text: ev.delta }];
        });
        break;
      case "text_reset":
        // 서버가 같은 턴을 다시 받으므로 방금 흘려보낸 텍스트를 지운다
        setTurns((prev) => {
          const last = prev[prev.length - 1];
          if (last?.role !== "assistant") return prev;
          const text = last.text.slice(0, Math.max(0, last.text.length - ev.chars));
          return text ? [...prev.slice(0, -1), { ...last, text }] : prev.slice(0, -1);
        });
        break;
      case "notice":
        setNotice(ev.message);
        break;
      case "approval_request":
        setApproval(ev);
        break;
      case "error":
        setError(ev.message);
        break;
    }
  }, []);

  const run = useCallback(
    async (req: Request) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      lastRequestRef.current = req;
      setBusy(true);
      setError(null);
      setRetryable(false);
      try {
        await streamEvents(req.path, req.body, handle, ctrl.signal);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : String(e));
        setRetryable(e instanceof StreamCutError || e instanceof TypeError); // TypeError: fetch 자체 실패
      } finally {
        if (abortRef.current === ctrl) setBusy(false);
      }
    },
    [handle],
  );

  const send = useCallback(
    (message: string) => {
      setTurns((prev) => [...prev, { role: "user", text: message }]);
      setSteps([]);
      setApproval(null);
      setNotice(null);
      return run({ path: "/api/agent/run", body: { message, session_id: sessionRef.current } });
    },
    [run],
  );

  const decide = useCallback(
    (approved: boolean, feedback?: string) => {
      if (!approval) return;
      const session_id = approval.session_id;
      setApproval(null);
      // 다음 응답 텍스트가 새 말풍선으로 시작되게 구분
      setTurns((prev) => [...prev, { role: "user", text: approved ? "✅ 승인" : `❌ 거절${feedback ? `: ${feedback}` : ""}` }]);
      return run({ path: "/api/agent/approve", body: { session_id, approved, feedback: feedback ?? null } });
    },
    [approval, run],
  );

  /** 끊긴 마지막 요청을 그대로 다시 보낸다 (말풍선은 추가하지 않음) */
  const retry = useCallback(() => {
    const req = lastRequestRef.current;
    if (!req) return;
    // 대화를 이어가는 요청이면 최신 session_id로 갱신 (서버가 새 세션을 만들었을 수 있음)
    const body = "message" in req.body ? { ...req.body, session_id: sessionRef.current } : req.body;
    return run({ ...req, body });
  }, [run]);

  const reset = useCallback(async () => {
    abortRef.current?.abort();
    const session_id = sessionRef.current;
    sessionRef.current = null;
    lastRequestRef.current = null;
    setTurns([]);
    setSteps([]);
    setApproval(null);
    setError(null);
    setNotice(null);
    setRetryable(false);
    setBusy(false);
    // 내 세션만 지운다 (다른 사용자 세션은 그대로)
    await postJson("/api/reset", { session_id }).catch(() => undefined);
  }, []);

  return { turns, steps, approval, busy, error, notice, retryable, send, decide, retry, reset };
}

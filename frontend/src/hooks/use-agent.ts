"use client";

import { useCallback, useRef, useState } from "react";

import { postJson, streamEvents } from "@/lib/api";
import type { AgentEvent, ApprovalRequest, Step } from "@/lib/types";

export type Turn = { role: "user" | "assistant"; text: string };

export function useAgent() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [approval, setApproval] = useState<ApprovalRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handle = useCallback((ev: AgentEvent) => {
    switch (ev.type) {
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
      case "approval_request":
        setApproval(ev);
        break;
      case "error":
        setError(ev.message);
        break;
    }
  }, []);

  const run = useCallback(
    async (path: string, body: unknown) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setBusy(true);
      setError(null);
      try {
        await streamEvents(path, body, handle, ctrl.signal);
      } catch (e) {
        if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [handle],
  );

  const send = useCallback(
    (message: string) => {
      setTurns((prev) => [...prev, { role: "user", text: message }]);
      setSteps([]);
      setApproval(null);
      return run("/api/agent/run", { message });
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
      return run("/api/agent/approve", { session_id, approved, feedback: feedback ?? null });
    },
    [approval, run],
  );

  const reset = useCallback(async () => {
    abortRef.current?.abort();
    setTurns([]);
    setSteps([]);
    setApproval(null);
    setError(null);
    await postJson("/api/reset").catch(() => undefined);
  }, []);

  return { turns, steps, approval, busy, error, send, decide, reset };
}

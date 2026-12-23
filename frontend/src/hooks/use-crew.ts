import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "@/lib/api";
import type { CrewShare, CrewView } from "@/lib/types";

const POLL_MS = 5000;
const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

/** 내 크루. 화면을 보고 있는 동안 크루원의 소식을 이어서 받는다 */
export function useCrew() {
  const [crew, setCrew] = useState<CrewView | null | undefined>(undefined); // undefined: 불러오는 중, null: 크루가 없음
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const turn = useRef(0); // 내가 바꾼 결과를, 그 전에 보낸 새로 고침의 늦은 응답이 덮지 않게 한다
  const working = useRef(false);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await request<CrewView | null>("GET", "/api/crew");
      if (mine !== turn.current) return;
      setCrew(next);
      setError(null);
    } catch (e) {
      if (mine === turn.current) setError(message(e));
    }
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    let stopped = false;
    // 앞의 응답을 받은 뒤에 다음을 보낸다
    const next = async (first: boolean) => {
      if (first || (document.visibilityState === "visible" && !working.current)) await load();
      if (!stopped) timer = window.setTimeout(() => next(false), POLL_MS);
    };
    void next(true);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [load]);

  /** 바꾸고 새 크루를 보여 준다. 성공했는지 돌려준다 */
  const change = async (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) => {
    if (working.current) return false;
    working.current = true;
    setBusy(true);
    turn.current++;
    try {
      setCrew((await request<CrewView | undefined>(method, `/api/crew${path}`, body)) ?? null);
      setError(null);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  return {
    crew,
    error,
    busy,
    clearError: () => setError(null),
    create: (name: string, member_name: string) => change("POST", "", { name, member_name }),
    join: (code: string, member_name: string) => change("POST", "/join", { code, member_name }),
    leave: () => change("DELETE", "/me"),
    // 누르면 바로 바뀌고, 저장하지 못하면 되돌린다
    setShare: async (share: CrewShare) => {
      const before = crew?.share;
      setCrew((c) => c && { ...c, share });
      if (!(await change("PUT", "/me/share", share)) && before) setCrew((c) => c && { ...c, share: before });
    },
    cheer: (news_id: string, on: boolean) => change("POST", "/cheer", { news_id, on }),
  };
}

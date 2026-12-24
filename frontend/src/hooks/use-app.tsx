"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { request } from "@/lib/api";
import { getSupabase, hasSupabase } from "@/lib/supabase";
import type { ApplyRecord, Me, PostingList, SavedPosting, Spec, Stage } from "@/lib/types";

type User = { id: string; email: string };

type AppState = {
  user: User | null | undefined; // undefined: 로그인했는지 확인하는 중
  login: () => Promise<void>;
  logout: () => Promise<void>;
  me: Me | null;
  board: PostingList | null;
  loadError: string | null;
  error: string | null;
  analyzing: ReadonlySet<string>;
  clearError: () => void;
  reload: () => void;
  save: (postingId: string) => Promise<void>;
  unsave: (postingId: string) => Promise<void>;
  analyze: (postingId: string, text?: string) => Promise<void>;
  setResult: (postingId: string, change: { rejected: boolean } | { stages: Stage[] }) => Promise<void>;
  saveRecord: (postingId: string, record: ApplyRecord) => Promise<boolean>;
  importPosting: (text: string, url: string) => Promise<boolean>;
  saveSpec: (spec: Spec) => Promise<boolean>;
  /** 포트폴리오 PDF를 올린다. null이면 지운다. 실패하면 에러를 던진다 */
  savePortfolio: (file: File | null) => Promise<void>;
};

// 서버가 공용 계정을 켜 두면 Google 로그인 없이 들어간다. 새로고침해도 이어지게 브라우저에 표시해 둔다 (ADR 0043)
const SHARED_KEY = "shared-login";
const SHARED_USER: User = { id: "shared", email: "공용 계정" };

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp은 AppProvider 안에서만 쓸 수 있습니다.");
  return app;
}

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(hasSupabase ? undefined : null);
  const [me, setMe] = useState<Me | null>(null);
  const [board, setBoard] = useState<PostingList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!hasSupabase) return;
    // Google 로그인을 취소하거나 실패하면 주소에 error를 붙여 돌아온다
    const failed = /[?&#]error=/.test(window.location.search + window.location.hash);
    const { data } = getSupabase().auth.onAuthStateChange((event, session) => {
      const next = session
        ? { id: session.user.id, email: session.user.email ?? "" }
        : localStorage.getItem(SHARED_KEY) ? SHARED_USER : null;
      setUser((u) => (u && next && u.id === next.id ? u : next)); // 토큰만 갱신됐으면 그대로 둔다
      if (event === "INITIAL_SESSION" && failed && !session) setError("Google 로그인을 끝내지 못했어요. 다시 시도해 주세요.");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const loadBoard = useCallback(() => {
    request<PostingList>("GET", "/api/postings").then(setBoard, (e) => setLoadError(message(e)));
  }, []);
  useEffect(loadBoard, [loadBoard]);

  const userId = user?.id;
  const loadMe = useCallback(() => {
    if (!userId) return;
    let stale = false; // 계정이 바뀐 뒤에 도착한 이전 계정의 응답은 버린다
    request<Me>("GET", "/api/me").then(
      (m) => !stale && setMe(m),
      (e) => !stale && setLoadError(message(e)),
    );
    return () => {
      stale = true;
      setMe(null);
      setLoadError(null);
    };
  }, [userId]);
  useEffect(loadMe, [loadMe]);

  const put = useCallback((s: SavedPosting) => {
    setMe((m) => {
      if (!m) return m;
      const exists = m.saved.some((x) => x.posting.id === s.posting.id);
      return { ...m, saved: exists ? m.saved.map((x) => (x.posting.id === s.posting.id ? s : x)) : [s, ...m.saved] };
    });
  }, []);

  const analyze = useCallback(
    async (id: string, text?: string) => {
      setAnalyzing((a) => new Set(a).add(id));
      try {
        put(await request<SavedPosting>("POST", `/api/saved/${id}/analyze`, { text: text || null }));
      } catch (e) {
        setError(message(e));
      } finally {
        setAnalyzing((a) => new Set([...a].filter((x) => x !== id)));
      }
    },
    [put],
  );

  const hasSpec = !!me?.spec;
  const value = useMemo<AppState>(
    () => ({
      user,
      login: async () => {
        setUser(undefined);
        const shared = await request<Me>("GET", "/api/me").then(() => true, () => false);
        if (shared) {
          localStorage.setItem(SHARED_KEY, "1");
          return setUser(SHARED_USER);
        }
        setUser(null);
        // 지난번에 실패한 흔적이 주소에 남아 있으면 다음 로그인도 실패로 처리되므로 지운다
        const back = new URL(window.location.href);
        back.hash = "";
        for (const key of ["error", "error_code", "error_description"]) back.searchParams.delete(key);
        try {
          const { error: failed } = await getSupabase().auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo: back.href, queryParams: { prompt: "select_account" } },
          });
          if (failed) throw failed;
        } catch (e) {
          setError(message(e));
        }
      },
      logout: async () => {
        localStorage.removeItem(SHARED_KEY);
        if (user?.id === SHARED_USER.id) return setUser(null);
        // 이 브라우저에서만 로그아웃한다
        const { error: failed } = await getSupabase().auth.signOut({ scope: "local" });
        if (failed) setError("로그아웃하지 못했어요. 다시 시도해 주세요.");
      },
      me,
      board,
      loadError,
      error,
      analyzing,
      analyze,
      clearError: () => setError(null),
      reload: () => {
        setLoadError(null);
        loadBoard();
        loadMe();
      },
      save: async (posting_id) => {
        try {
          put(await request<SavedPosting>("POST", "/api/saved", { posting_id }));
          if (hasSpec) void analyze(posting_id);
        } catch (e) {
          setError(message(e));
        }
      },
      unsave: async (id) => {
        try {
          await request("DELETE", `/api/saved/${id}`);
          setMe((m) => m && { ...m, saved: m.saved.filter((s) => s.posting.id !== id) });
        } catch (e) {
          setError(message(e));
        }
      },
      setResult: async (id, change) => {
        try {
          put(await request<SavedPosting>("PATCH", `/api/saved/${id}`, change));
        } catch (e) {
          setError(message(e));
        }
      },
      saveRecord: async (id, record) => {
        try {
          put(await request<SavedPosting>("PUT", `/api/saved/${id}/record`, record));
          return true;
        } catch (e) {
          setError(message(e));
          return false;
        }
      },
      importPosting: async (text, url) => {
        try {
          const s = await request<SavedPosting>("POST", "/api/saved/import", { text, url: url || null });
          put(s);
          if (hasSpec) void analyze(s.posting.id);
          return true;
        } catch (e) {
          setError(message(e));
          return false;
        }
      },
      saveSpec: async (spec) => {
        try {
          setMe(await request<Me>("PUT", "/api/spec", spec));
          return true;
        } catch (e) {
          setError(message(e));
          return false;
        }
      },
      savePortfolio: async (file) => {
        const body = new FormData();
        if (file) body.append("file", file);
        setMe(await request<Me>(file ? "PUT" : "DELETE", "/api/spec/portfolio", file ? body : undefined));
      },
    }),
    [user, me, board, loadError, error, analyzing, analyze, loadBoard, loadMe, put, hasSpec],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

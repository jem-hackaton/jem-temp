"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { request } from "@/lib/api";
import type { Me, PostingList, SavedPosting, Spec } from "@/lib/types";

type AppState = {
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
  setRejected: (postingId: string, rejected: boolean) => Promise<void>;
  importPosting: (text: string, url: string) => Promise<boolean>;
  saveSpec: (spec: Spec) => Promise<boolean>;
};

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp은 AppProvider 안에서만 쓸 수 있습니다.");
  return app;
}

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [board, setBoard] = useState<PostingList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<ReadonlySet<string>>(new Set());

  const load = useCallback(() => {
    const fail = (e: unknown) => setLoadError(message(e));
    request<Me>("GET", "/api/me").then(setMe, fail);
    request<PostingList>("GET", "/api/postings").then(setBoard, fail);
  }, []);

  useEffect(load, [load]);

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
      me,
      board,
      loadError,
      error,
      analyzing,
      analyze,
      clearError: () => setError(null),
      reload: () => {
        setLoadError(null);
        load();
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
      setRejected: async (id, rejected) => {
        try {
          put(await request<SavedPosting>("PATCH", `/api/saved/${id}`, { rejected }));
        } catch (e) {
          setError(message(e));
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
    }),
    [me, board, loadError, error, analyzing, analyze, load, put, hasSpec],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

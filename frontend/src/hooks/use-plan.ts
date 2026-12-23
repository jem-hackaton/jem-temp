import { useCallback, useEffect, useRef, useState } from "react";
import type { PriceDrop } from "@/components/price";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import type { CardStatus, PlanView } from "@/lib/types";

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

/** 준비 일정을 불러오고, 새 요건이 있으면 이어서 카드로 합친다. */
export function usePlan() {
  const { me, analyzing } = useApp();
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  // 서버에 아직 저장 중인 카드 이동. 응답이 늦어도 화면은 바로 바뀐다
  const [moving, setMoving] = useState<ReadonlyMap<string, CardStatus>>(new Map());
  // 응답이 뒤바뀌어 옛 일정으로 덮이지 않게 요청을 차례로 보낸다
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // 방금 끝낸 준비 때문에 시간이 줄어든 공고
  const [drops, setDrops] = useState<PriceDrop[]>([]);
  const [finished, setFinished] = useState<string | null>(null); // 그 준비의 이름. 환승처럼 카드를 끝낸 게 아니면 null
  const latest = useRef<PlanView | null>(null);

  const show = useCallback((next: PlanView) => {
    latest.current = next;
    setPlan(next);
  }, []);
  /** 사용자가 한 일의 결과를 보여 주고, 시간이 줄어든 공고가 있으면 알린다 */
  const showChange = useCallback(
    (next: PlanView, title: string | null = null) => {
      const before = new Map(latest.current?.prices.map((p) => [p.posting_id, p.current]));
      const lower = next.prices.flatMap((p) => {
        const from = before.get(p.posting_id);
        return from !== undefined && p.current < from ? [{ id: p.posting_id, from, to: p.current }] : [];
      });
      if (lower.length) {
        setDrops(lower);
        setFinished(title);
      }
      show(next);
    },
    [show],
  );

  const enqueue = useCallback((job: () => Promise<void>) => {
    queue.current = queue.current.then(job).catch((e) => setError(message(e)));
    return queue.current;
  }, []);

  const load = useCallback(
    () =>
      enqueue(async () => {
        const current = await request<PlanView>("GET", "/api/plan");
        show(current);
        setError(null);
        if (!current.needs_sync) return;
        setSyncing(true);
        try {
          show(await request<PlanView>("POST", "/api/plan/sync"));
        } finally {
          setSyncing(false);
        }
      }),
    [enqueue, show],
  );

  // 분석이 모두 끝난 뒤에 한 번만 합친다
  const saved = me?.saved;
  const ready = !!saved && analyzing.size === 0;
  useEffect(() => {
    if (ready) void load();
  }, [ready, saved, load]);

  const move = (id: string, status: CardStatus) => {
    setMoving((m) => new Map(m).set(id, status));
    void enqueue(async () => {
      const next = await request<PlanView>("PATCH", `/api/plan/cards/${encodeURIComponent(id)}`, { status });
      showChange(next, status === "done" ? next.cards.find((c) => c.id === id)?.title : null);
    }).then(() =>
      setMoving((m) => {
        if (m.get(id) !== status) return m; // 그사이 다시 옮겼다
        const next = new Map(m);
        next.delete(id);
        return next;
      }),
    );
  };

  const send = (path: string, body: unknown) =>
    enqueue(async () => {
      showChange(await request<PlanView>("POST", path, body));
      setError(null);
    });
  const setDaily = (daily_hours: number) =>
    enqueue(async () => {
      show(await request<PlanView>("PATCH", "/api/plan", { daily_hours }));
      setError(null);
    });
  const updateCard = (id: string, change: { hours?: number | null; actual_hours?: number }) =>
    enqueue(async () => {
      showChange(await request<PlanView>("PATCH", `/api/plan/cards/${encodeURIComponent(id)}`, change));
      setError(null);
    });
  const closeDrops = () => setDrops([]);
  const decideReuse = (id: string, apply: boolean) => send(`/api/plan/cards/${encodeURIComponent(id)}/reuse`, { apply });
  const transfer = (from_id: string, to_id: string) => send("/api/plan/transfer", { from_id, to_id });
  const addCert = (examId: string, posting_ids: string[]) => send(`/api/plan/certs/${encodeURIComponent(examId)}`, { posting_ids });

  const cards = plan?.cards.map((c) => (moving.has(c.id) ? { ...c, status: moving.get(c.id)! } : c));
  return { plan, cards, error, syncing, drops, finished, closeDrops, move, updateCard, setDaily, decideReuse, transfer, addCert, reload: load };
}

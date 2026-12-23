"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { request } from "@/lib/api";
import type { Choice, Optimization, OptimizationExample } from "@/lib/types";
import { cn } from "@/lib/utils";

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8];

function difference({ best, by_deadline }: Optimization) {
  const more = best.posting_ids.length - by_deadline.posting_ids.length;
  if (more > 0) return `골라서 준비하면 ${more}곳 더 지원할 수 있어요.`;
  if (best.hours < by_deadline.hours) return `지원할 수 있는 곳 수는 같고, 골라서 하면 ${by_deadline.hours - best.hours}시간 덜 들어요.`;
  return "지금은 마감순으로 해도 차이가 없어요.";
}

function Count({ label, choice, strong }: { label: string; choice: Choice; strong?: boolean }) {
  return (
    <div className={cn("rounded-2xl bg-tint p-5", strong && "ring-2 ring-primary")}>
      <p className="text-sm font-semibold">{label}</p>
      <p className="mt-1 text-4xl font-semibold tracking-[-0.022em] tabular-nums">{choice.posting_ids.length}곳</p>
      <p className="text-sm text-muted-foreground tabular-nums">예상 {choice.hours}시간</p>
    </div>
  );
}

/** 남은 시간 안에 가장 많은 공고에 지원하려면 무엇을 준비할지. 계산은 서버가 LLM 없이 한다 (ADR 0023) */
export function Optimizer({
  result,
  names,
  cards,
  unanalyzed,
  onDaily,
}: {
  result: Optimization;
  names: Map<string, string>;
  cards: Map<string, string>;
  unanalyzed: number;
  onDaily: (hours: number) => void;
}) {
  const [example, setExample] = useState<OptimizationExample | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadExample = async (hours: number) => {
    try {
      setExample(await request<OptimizationExample>("GET", `/api/plan/optimize/example?daily_hours=${hours}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    }
  };

  const shown = example?.result ?? result;
  const postingName = (id: string) => (example ? example.names[id] : names.get(id)) ?? id;
  const cardName = (id: string) => (example ? example.cards[id] : cards.get(id)) ?? id;

  return (
    <section aria-label="준비 시간 최적화" className="panel p-5 break-keep sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">어디에 시간을 쓸까요?</h2>
        <Button size="sm" variant="outline" onClick={() => (example ? setExample(null) : void loadExample(2))}>
          {example ? "내 일정으로 돌아가기" : "예시로 보기"}
        </Button>
      </div>
      {example && <p className="mt-3 w-fit rounded-full bg-secondary px-3 py-1 text-sm font-semibold">예시 데이터예요. 내 일정이 아니에요.</p>}
      {error && (
        <p role="alert" className="mt-3 text-sm text-urgent">
          {error}
        </p>
      )}
      <div role="group" aria-label="하루 준비 시간" className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="mr-2 text-sm font-semibold">하루 준비 시간</span>
        {HOURS.map((h) => (
          <Button
            key={h}
            size="sm"
            variant={h === shown.daily_hours ? "default" : "outline"}
            aria-pressed={h === shown.daily_hours}
            onClick={() => (example ? void loadExample(h) : onDaily(h))}
          >
            {h}시간
          </Button>
        ))}
      </div>
      {shown.candidates === 0 ? (
        <p className="mt-4 text-muted-foreground">지금 고를 수 있는 공고가 없어요.</p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Count label="마감순으로 하면" choice={shown.by_deadline} />
            <Count label="골라서 하면" choice={shown.best} strong />
          </div>
          <p className="mt-3 text-lg font-semibold">{difference(shown)}</p>
          {shown.best.posting_ids.length > 0 && (
            <>
              <h3 className="mt-4 text-sm font-semibold">고른 공고</h3>
              <ul aria-label="고른 공고" className="mt-2 flex flex-wrap gap-2">
                {shown.best.posting_ids.map((id) => (
                  <li key={id} className="rounded-full border px-3 py-1 text-sm">
                    {postingName(id)}
                    {example && <span className="text-muted-foreground"> D-{example.deadlines[id]}</span>}
                  </li>
                ))}
              </ul>
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-semibold">할 카드 {shown.best.card_ids.length}개 보기</summary>
                <ul aria-label="할 카드" className="mt-2 list-disc space-y-1 pl-5">
                  {shown.best.card_ids.map((id) => (
                    <li key={id}>{cardName(id)}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </>
      )}
      {!example && unanalyzed > 0 && <p className="mt-3 text-sm text-urgent">비교 전인 공고 {unanalyzed}곳은 시간이 적게 잡혀요.</p>}
      <details className="mt-4 text-sm text-muted-foreground">
        <summary className="cursor-pointer">계산 기준</summary>
        <p className="mt-2">
          시간은 처음 잡은 예상 시간이고, 고치거나 걸린 시간을 적으면 그 값으로 다시 계산해요. 면접 준비는 합격한 뒤의 일이라 빼고, 지원서를 낸 공고는 세지 않아요.
          {!shown.exact && " 공고가 많아 정해진 범위에서 찾은 가장 좋은 결과예요."}
        </p>
      </details>
    </section>
  );
}

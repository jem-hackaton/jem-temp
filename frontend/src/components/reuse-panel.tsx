"use client";

import { Button } from "@/components/ui/button";
import type { PlanCard, Posting } from "@/lib/types";

/** 이미 완료한 준비를 새 공고에 다시 쓰자는 제안. 적용을 눌러야 일정이 바뀐다 */
export function ReusePanel({
  cards,
  postings,
  onDecide,
}: {
  cards: PlanCard[];
  postings: Map<string, Posting>;
  onDecide: (cardId: string, apply: boolean) => void;
}) {
  const offers = cards.flatMap((card) => (card.reuse && !card.reuse.applied ? [{ card, reuse: card.reuse }] : []));
  if (!offers.length) return null;
  const titles = new Map(cards.map((c) => [c.id, c.title]));
  const names = (card: PlanCard) =>
    card.posting_ids.map((id) => postings.get(id)?.org ?? postings.get(id)?.title).filter(Boolean).join(", ");
  return (
    <section aria-label="재사용 제안" className="rounded-[1.75rem] bg-tint p-5 sm:p-10">
      <h2 className="section-title">이미 끝낸 준비를 다시 쓸 수 있어요</h2>
      <p className="mt-2 text-sm break-keep text-muted-foreground">적용을 눌러야 일정이 바뀌어요.</p>
      <ul className="mt-5 space-y-3">
        {offers.map(({ card, reuse }) => (
          <li key={card.id} className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-2xl bg-card p-5">
            <div className="min-w-0 flex-1 basis-64 break-keep">
              <p className="text-sm">
                <strong className="mr-2 rounded-full bg-secondary px-2.5 py-1 text-xs">
                  {reuse.match === "same" ? "이미 완료" : "보완 필요"}
                </strong>
                <span className="text-muted-foreground">{names(card)}</span>
              </p>
              <h3 className="mt-2.5 text-lg leading-snug font-semibold">{card.title}</h3>
              <p className="mt-1 text-sm text-brand">끝낸 준비: {titles.get(reuse.card_id)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{reuse.reason}</p>
              <p className="mt-2 text-sm">
                {reuse.match === "same"
                  ? `적용하면 ${card.hours}시간짜리 카드가 완료한 카드에 합쳐져요.`
                  : `적용하면 '${reuse.title}' ${reuse.hours}시간만 남아요. (지금 ${card.hours}시간)`}
              </p>
            </div>
            <div className="flex gap-2">
              <Button aria-label={`${card.title} 재사용 적용`} onClick={() => onDecide(card.id, true)}>
                적용
              </Button>
              <Button variant="ghost" aria-label={`${card.title} 새로 준비`} onClick={() => onDecide(card.id, false)}>
                새로 준비
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

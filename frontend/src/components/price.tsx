import type { Price } from "@/lib/types";

/** 남은 예상 시간과, 전체 중 끝낸 만큼 채운 막대 */
export function TimeBar({ price }: { price: Price }) {
  return (
    <div className="tabular-nums">
      <p className="flex items-baseline justify-between gap-3">
        <strong className="text-lg font-semibold whitespace-nowrap">{price.current}시간 남음</strong>
        <span className="text-sm text-muted-foreground">
          {price.full}시간 중 {price.discount}시간 완료
        </span>
      </p>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-input not-dark:bg-foreground/8">
        <div className="h-full rounded-full bg-ring" style={{ width: `${price.full ? (price.discount / price.full) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/** 공고 하나에 드는 시간을 준비별로 나눠 보여 준다 */
export function Receipt({ price, name, analyzed }: { price: Price; name: string; analyzed: boolean }) {
  return (
    <section aria-label={`${name} 예상 시간`} className="rounded-2xl bg-tint p-5">
      <TimeBar price={price} />
      <ul className="mt-4 space-y-2 border-t pt-4 text-sm">
        {price.items.map((i) => (
          <li key={i.card_id} className="flex justify-between gap-3">
            <span className={i.done ? "min-w-0 break-keep text-muted-foreground" : "min-w-0 break-keep"}>
              {i.title}
              {i.done && <span className="ml-2 font-semibold text-brand">완료</span>}
              {i.reduced && <span className="ml-2 text-muted-foreground">줄어든 시간</span>}
            </span>
            <span className="shrink-0 tabular-nums">{i.hours}시간</span>
          </li>
        ))}
      </ul>
      {price.interview_hours > 0 && <p className="mt-3 text-sm text-muted-foreground">합격하면 면접 준비 +{price.interview_hours}시간</p>}
      {!analyzed && <p className="mt-3 text-sm text-muted-foreground">분석 전이라 기본 준비만 셌어요.</p>}
    </section>
  );
}

export type PriceDrop = { id: string; from: number; to: number };

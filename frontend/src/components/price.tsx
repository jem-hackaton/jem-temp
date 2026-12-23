import type { Price } from "@/lib/types";

/** 공고 하나에 앞으로 드는 예상 시간. 화면에서 가장 크게 보이는 숫자다 */
export function PriceTag({ price, name }: { price: Price; name: string }) {
  return (
    <section aria-label={`${name} 예상 시간`} className="mt-6">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-lg font-semibold">예상</span>
        {price.discount > 0 && (
          <>
            <s className="text-2xl text-muted-foreground tabular-nums">
              <span className="sr-only">할인 전 </span>
              {price.full}시간
            </s>
            <span aria-hidden className="text-2xl text-muted-foreground">
              →
            </span>
          </>
        )}
        <strong className="font-display text-6xl leading-none font-normal whitespace-nowrap text-brand sm:text-7xl">{price.current}시간</strong>
      </p>
      {price.discount > 0 && <p className="mt-2 font-semibold text-brand">이미 한 준비로 {price.discount}시간 할인</p>}
      {price.interview_hours > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">합격하면 면접 준비 +{price.interview_hours}시간</p>
      )}
      <details className="mt-3 max-w-md text-sm">
        <summary className="cursor-pointer font-medium">영수증 보기</summary>
        <div className="mt-2 rounded-2xl bg-tint p-4">
          <ul className="space-y-1.5">
            {price.items.map((i) => (
              <li key={i.card_id} className="flex justify-between gap-3">
                <span className="min-w-0 break-keep">
                  {i.title}
                  {i.done && <span className="ml-2 font-semibold text-brand">완료</span>}
                  {i.reduced && <span className="ml-2 text-muted-foreground">줄어든 시간</span>}
                </span>
                <span className="shrink-0 tabular-nums">{i.hours}시간</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t pt-3 tabular-nums">
            {[
              ["전체", `${price.full}시간`],
              ["할인", `-${price.discount}시간`],
              ["남은 예상 시간", `${price.current}시간`],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-3 last:font-semibold">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
    </section>
  );
}

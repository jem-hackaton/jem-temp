"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { Line, Price } from "@/lib/types";

const priceLine = (p: Price) =>
  p.discount > 0 ? `이미 한 준비로 ${p.discount}시간 할인, 예상 ${p.current}시간이면 지원 가능` : `예상 ${p.current}시간이면 지원 가능`;

/** 불합격한 공고에서, 이미 담은 다른 공고로 준비를 이어 간다 */
export function TransferPanel({ line, prices, names, busy, onTransfer }: { line: Line; prices: Price[]; names: Map<string, string>; busy: boolean; onTransfer: (to: string) => void }) {
  const target = line.transfers.find((t) => t.posting_id === line.transferred_to);
  const targetPrice = prices.find((p) => p.posting_id === target?.posting_id);
  if (target)
    return (
      <p role="status" className="rounded-2xl border border-primary/30 bg-tint p-5 leading-relaxed break-keep wrap-anywhere sm:p-6">
        {names.get(target.posting_id)}로 환승했어요. 남은 준비 {target.remaining}개가 마감일에 맞춰 일정에 있어요.{" "}
        {targetPrice && <span className="my-2 block text-lg font-semibold">{priceLine(targetPrice)}</span>}
        <Link href="/plan" className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
          일정 보기
        </Link>
      </p>
    );
  // 적게 드는 공고부터
  const others = prices.filter((p) => p.posting_id !== line.posting_id).sort((a, b) => a.current - b.current);
  if (!others.length) return null;
  return (
    <section className="min-w-0 rounded-2xl border border-primary/30 bg-tint p-4 sm:p-6">
      <h3 className="section-title">담은 공고로 환승하기</h3>
      <ul aria-label="남은 공고" className="mt-4 divide-y">
        {others.map((p) => {
          const name = names.get(p.posting_id);
          const t = line.transfers.find((x) => x.posting_id === p.posting_id);
          return (
            <li key={p.posting_id} className="flex flex-col items-stretch gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-5">
              <div className="min-w-0 flex-1 break-keep wrap-anywhere">
                <p className="font-semibold">{t ? `${name}로 환승하면 준비 ${t.remaining}개 남음` : name}</p>
                <p className="mt-2 text-lg leading-snug font-semibold text-brand">{priceLine(p)}</p>
                {t && t.reused.length > 0 && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">이미 끝낸 준비: {t.reused.join(", ")}</p>}
              </div>
              {t && (
                <Button className="min-h-11 sm:self-center" disabled={busy} aria-label={`${name}로 환승하기`} onClick={() => onTransfer(p.posting_id)}>
                  환승하기
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

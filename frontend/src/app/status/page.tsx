"use client";

import Link from "next/link";
import { useState } from "react";
import cubes from "@/art/cubes.webp";
import { LineMap } from "@/components/line-map";
import { Page } from "@/components/page";
import { PriceDrops } from "@/components/price-drops";
import { ReusePanel } from "@/components/reuse-panel";
import { Stages, stageStatus } from "@/components/stages";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import type { Line, Price, SavedPosting, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

const priceLine = (p: Price) =>
  p.discount > 0 ? `이미 한 준비로 ${p.discount}시간 할인, 예상 ${p.current}시간이면 지원 가능` : `예상 ${p.current}시간이면 지원 가능`;

interface RowProps {
  line: Line;
  saved: SavedPosting;
  names: Map<string, string>;
  prices: Price[];
  onTransfer: (to: string) => void;
  busy: boolean;
}

function StatusRow({ line, saved, names, prices, onTransfer, busy }: RowProps) {
  const { setResult } = useApp();
  const [saving, setSaving] = useState(false);
  const name = names.get(line.posting_id) ?? "";
  // 단계를 통째로 보내므로, 저장이 끝나기 전에 또 누르면 앞의 변경을 덮어쓴다
  async function change(stages: Stage[]) {
    setSaving(true);
    await setResult(line.posting_id, { stages });
    setSaving(false);
  }
  const target = line.transfers.find((t) => t.posting_id === line.transferred_to);
  const targetPrice = prices.find((p) => p.posting_id === target?.posting_id);
  // 불합격하면 남은 공고를 적게 드는 순서로 보여 준다
  const others = prices.filter((p) => p.posting_id !== line.posting_id).sort((a, b) => a.current - b.current);
  return (
    <li className="py-5">
      <p className={cn("flex flex-wrap items-baseline gap-x-3 text-lg font-semibold break-keep", saved.rejected && "text-muted-foreground")}>
        {name}
        <span className={cn("text-base", saved.passed && "text-brand")}>{stageStatus(saved.stages)}</span>
        {!saved.rejected && line.remaining > 0 && (
          <span className="text-base font-normal text-muted-foreground">준비 {line.remaining}개 남음</span>
        )}
      </p>
      <Stages name={name} stages={saved.stages} busy={busy || saving} onChange={change} />
      {line.rejected && target && (
        <p role="status" className="mt-3 rounded-2xl bg-secondary p-4 break-keep">
          {names.get(target.posting_id)}로 환승했어요. 남은 {target.remaining}정거장이 마감일에 맞춰 일정에 있어요.{" "}
          {targetPrice && <span className="my-2 block text-lg font-semibold">{priceLine(targetPrice)}</span>}
          <Link href="/plan" className="font-medium text-brand underline underline-offset-4">
            일정 보기
          </Link>
        </p>
      )}
      {line.rejected && !target && others.length > 0 && (
        <ul aria-label="남은 공고" className="mt-3 space-y-3">
          {others.map((p) => {
            const t = line.transfers.find((x) => x.posting_id === p.posting_id);
            return (
              <li key={p.posting_id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-secondary p-4">
                <div className="min-w-0 flex-1 basis-60 break-keep">
                  <p className="font-semibold">{t ? `${names.get(p.posting_id)}로 환승하면 ${t.remaining}정거장` : names.get(p.posting_id)}</p>
                  <p className="mt-1 text-2xl leading-snug font-bold text-brand">{priceLine(p)}</p>
                  {t && t.reused.length > 0 && <p className="mt-1 text-sm">이미 지난 역: {t.reused.join(", ")}</p>}
                </div>
                {t && (
                  <Button disabled={busy} aria-label={`${names.get(p.posting_id)}로 환승하기`} onClick={() => onTransfer(p.posting_id)}>
                    환승하기
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {line.rejected && !others.length && (
        <p className="mt-2 text-sm break-keep text-muted-foreground">
          남은 공고가 아직 없어요.{" "}
          <Link href="/saved" className="font-medium text-brand underline underline-offset-4">
            이 준비로 갈 수 있는 공고 찾기
          </Link>
        </p>
      )}
    </li>
  );
}

/** 지원 현황: 공고별 합격과 불합격, 환승, 재사용 제안. 노선도는 한눈에 보는 보조 그림이다 */
export default function StatusPage() {
  const { me, analyzing } = useApp();
  const { plan, cards, error, syncing, drops, finished, closeDrops, decideReuse, transfer, reload } = usePlan();
  const items = new Map(me?.saved.map((s) => [s.posting.id, s]));
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const names = new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]));
  const busy = syncing || analyzing.size > 0;
  // 방금 뺀 공고가 일정 응답보다 먼저 사라질 수 있다
  const lines = plan?.lines.filter((l) => postings.has(l.posting_id)) ?? [];
  return (
    <Page
      art={cubes}
      title="지원 현황"
      lead={
        <p role="status" className="min-h-7">
          {analyzing.size > 0
            ? "담은 공고를 분석하고 있어요. 끝나면 준비를 나눠 드릴게요."
            : syncing
              ? "이미 끝낸 준비와 겹치는지 비교하고 있어요."
              : "1차, 2차 결과가 나올 때마다 합격이나 불합격을 눌러 주세요. 떨어져도 끝낸 준비는 다른 회사에 이어 써요."}
        </p>
      }
      action={
        <Link href="/saved" className={buttonVariants({ variant: "light", size: "lg" })}>
          공고 등록
        </Link>
      }
    >
      {error && (
        <div role="alert" className="mb-6 flex items-center justify-between gap-3 rounded-2xl border border-urgent bg-card px-4 py-2 text-sm">
          <p>{error}</p>
          <Button size="sm" variant="outline" onClick={() => void reload()}>
            다시 시도
          </Button>
        </div>
      )}
      {me?.saved.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-muted-foreground">공고를 담으면 지원 결과와 남은 준비를 여기에서 볼 수 있어요.</p>
          <Link href="/postings" className="mt-2 inline-block font-medium text-brand underline underline-offset-4">
            공고 보러 가기
          </Link>
        </div>
      )}
      {!!me?.saved.length && !plan && !error && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {!!me?.saved.length && plan && cards && (
        <div className="space-y-4">
          {!me?.spec && (
            <p className="break-keep">
              <Link href="/spec" className="font-medium text-brand underline underline-offset-4">
                내 스펙을 등록
              </Link>
              하면 공고마다 부족한 준비도 알려 드려요.
            </p>
          )}
          <ReusePanel cards={cards} postings={postings} onDecide={decideReuse} />
          <section aria-label="지원 결과" className="panel px-5 sm:px-8">
            <ul className="divide-y">
              {lines.map((l) => (
                <StatusRow key={l.posting_id} line={l} saved={items.get(l.posting_id)!} names={names} prices={plan.prices} busy={busy} onTransfer={(to) => transfer(l.posting_id, to)} />
              ))}
            </ul>
          </section>
          <section aria-labelledby="map" className="panel p-5 sm:p-8">
            <h2 id="map" className="section-title">
              노선도로 한눈에 보기
            </h2>
            <p className="mt-2 mb-6 break-keep text-muted-foreground">
              선 하나가 회사 하나, 동그라미가 준비 하나예요. 선이 겹치는 곳은 한 번만 준비하면 여러 회사에 쓰여요.
            </p>
            <LineMap lines={lines} names={names} />
          </section>
        </div>
      )}
      <PriceDrops title={finished} drops={drops} names={names} onClose={closeDrops} />
    </Page>
  );
}

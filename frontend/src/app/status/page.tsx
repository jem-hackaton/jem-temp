"use client";

import Link from "next/link";
import { LineMap } from "@/components/line-map";
import { Page } from "@/components/page";
import { ReusePanel } from "@/components/reuse-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp, type Result } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import type { Line, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

const RESULTS: { value: Result; label: string }[] = [
  { value: "passed", label: "합격" },
  { value: "rejected", label: "불합격" },
];

interface RowProps {
  line: Line;
  saved: SavedPosting;
  names: Map<string, string>;
  onTransfer: (to: string) => void;
  busy: boolean;
}

function StatusRow({ line, saved, names, onTransfer, busy }: RowProps) {
  const { setResult } = useApp();
  const name = names.get(line.posting_id);
  const result = saved.rejected ? "rejected" : saved.passed ? "passed" : null;
  const target = line.transfers.find((t) => t.posting_id === line.transferred_to);
  return (
    <li className="py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className={cn("text-lg font-semibold break-keep", line.rejected && "text-muted-foreground")}>
          {name}
          <span className="ml-2 text-base font-normal">
            {saved.rejected ? "불합격" : saved.passed ? "합격" : line.remaining ? `준비 ${line.remaining}개 남음` : "준비를 모두 끝냈어요"}
          </span>
        </p>
        <div role="group" aria-label={`${name} 결과`} className="flex gap-2">
          {RESULTS.map(({ value, label }) => (
            <Button
              key={value}
              size="sm"
              variant={result === value ? "default" : "outline"}
              aria-label={`${name} ${label}`}
              aria-pressed={result === value}
              disabled={busy}
              onClick={() => setResult(line.posting_id, result === value ? null : value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {line.rejected && target && (
        <p role="status" className="mt-3 rounded-2xl bg-secondary p-4 break-keep">
          {names.get(target.posting_id)}로 환승했어요. 남은 {target.remaining}정거장이 마감일에 맞춰 일정에 있어요.{" "}
          <Link href="/plan" className="font-medium text-brand underline underline-offset-4">
            일정 보기
          </Link>
        </p>
      )}
      {line.rejected && !target && line.transfers.length > 0 && (
        <ul className="mt-3 space-y-3">
          {line.transfers.slice(0, 3).map((t) => (
            <li key={t.posting_id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-secondary p-4">
              <div className="min-w-0 flex-1 basis-60 break-keep">
                <p className="text-lg font-semibold">
                  {names.get(t.posting_id)}로 환승하면 {t.remaining}정거장
                </p>
                <p className="mt-1 text-sm">
                  {t.reused.length ? `이미 지난 역: ${t.reused.join(", ")}` : "공통 노선을 함께 써요. 아직 완료한 역은 없어요."}
                </p>
              </div>
              <Button disabled={busy} aria-label={`${names.get(t.posting_id)}로 환승하기`} onClick={() => onTransfer(t.posting_id)}>
                환승하기
              </Button>
            </li>
          ))}
        </ul>
      )}
      {line.rejected && !line.transfers.length && (
        <p className="mt-2 text-sm break-keep text-muted-foreground">
          준비를 함께 쓰는 다른 공고가 아직 없어요.{" "}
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
  const { plan, cards, error, syncing, decideReuse, transfer, reload } = usePlan();
  const items = new Map(me?.saved.map((s) => [s.posting.id, s]));
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const names = new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]));
  const busy = syncing || analyzing.size > 0;
  // 방금 뺀 공고가 일정 응답보다 먼저 사라질 수 있다
  const lines = plan?.lines.filter((l) => postings.has(l.posting_id)) ?? [];
  return (
    <Page
      title="지원 현황"
      lead={
        <p role="status" className="min-h-7">
          {analyzing.size > 0
            ? "담은 공고를 분석하고 있어요. 끝나면 준비를 나눠 드릴게요."
            : syncing
              ? "이미 끝낸 준비와 겹치는지 비교하고 있어요."
              : "결과가 나오면 합격이나 불합격을 눌러 주세요. 떨어져도 끝낸 준비는 다른 회사에 이어 써요."}
        </p>
      }
      action={
        <Link href="/saved" className={buttonVariants({ variant: "outline", size: "lg", className: "border-transparent" })}>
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
        <div className="space-y-12">
          {!me?.spec && (
            <p className="break-keep">
              <Link href="/spec" className="font-medium text-brand underline underline-offset-4">
                내 스펙을 등록
              </Link>
              하면 공고마다 부족한 준비도 알려 드려요.
            </p>
          )}
          <ReusePanel cards={cards} postings={postings} onDecide={decideReuse} />
          <section aria-label="지원 결과">
            <ul className="divide-y border-y">
              {lines.map((l) => (
                <StatusRow key={l.posting_id} line={l} saved={items.get(l.posting_id)!} names={names} busy={busy} onTransfer={(to) => transfer(l.posting_id, to)} />
              ))}
            </ul>
          </section>
          <section aria-labelledby="map">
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
    </Page>
  );
}

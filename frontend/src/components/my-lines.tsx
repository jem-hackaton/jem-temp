"use client";

import Link from "next/link";
import { LineMap } from "@/components/line-map";
import { Page } from "@/components/page";
import { ReusePanel } from "@/components/reuse-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import type { Line } from "@/lib/types";
import { cn } from "@/lib/utils";

function LineRow({ line, names, onTransfer, busy }: { line: Line; names: Map<string, string>; onTransfer: (to: string) => void; busy: boolean }) {
  const { setRejected } = useApp();
  const name = names.get(line.posting_id);
  const target = line.transfers.find((t) => t.posting_id === line.transferred_to);
  return (
    <li className="py-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className={cn("text-lg font-semibold break-keep", line.rejected && "text-muted-foreground")}>
          {name}
          <span className="ml-2 text-base font-normal">
            {line.rejected ? "불합격" : line.remaining ? `${line.remaining}정거장 남음` : "모든 역을 지났어요"}
          </span>
        </p>
        <Button
          size="sm"
          variant={line.rejected ? "ghost" : "outline"}
          aria-label={`${name} ${line.rejected ? "불합격 취소" : "불합격"}`}
          disabled={busy}
          onClick={() => setRejected(line.posting_id, !line.rejected)}
        >
          {line.rejected ? "불합격 취소" : "불합격"}
        </Button>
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
          {line.transfers.map((t) => (
            <li key={t.posting_id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-secondary p-4">
              <div className="min-w-0 flex-1 basis-60 break-keep">
                <p className="text-lg font-semibold">
                  {names.get(t.posting_id)}로 환승하면 {t.remaining}정거장
                </p>
                <p className="mt-1 text-sm">이미 지난 역: {t.reused.join(", ")}</p>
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
          끝낸 준비를 함께 쓰는 공고가 아직 없어요.{" "}
          <Link href="/saved" className="font-medium text-brand underline underline-offset-4">
            이 준비로 갈 수 있는 공고 찾기
          </Link>
        </p>
      )}
    </li>
  );
}

/** 담은 공고가 있는 사용자의 첫 화면: 노선도, 재사용 제안, 불합격과 환승 */
export function MyLines() {
  const { me, analyzing } = useApp();
  const { plan, cards, error, syncing, decideReuse, transfer, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const names = new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]));
  const busy = syncing || analyzing.size > 0;
  // 방금 뺀 공고가 일정 응답보다 먼저 사라질 수 있다
  const lines = plan?.lines.filter((l) => postings.has(l.posting_id)) ?? [];
  return (
    <Page
      title={
        <>
          떨어져도 처음부터 다시
          <br />
          타지 말고 환승하세요
        </>
      }
      lead={
        <p role="status" className="min-h-7">
          {analyzing.size > 0
            ? "담은 공고를 분석하고 있어요. 끝나면 노선을 이을게요."
            : syncing
              ? "이미 끝낸 준비와 겹치는지 비교하고 있어요."
              : "회사는 노선, 준비는 역이에요. 함께 쓰는 준비가 환승역이에요."}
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
      {!plan && !error && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {plan && cards && (
        <div className="space-y-12">
          <LineMap lines={lines} names={names} />
          <ReusePanel cards={cards} postings={postings} onDecide={decideReuse} />
          <section aria-label="내 노선">
            <h2 className="section-title">내 노선</h2>
            <ul className="mt-3 divide-y border-y">
              {lines.map((l) => (
                <LineRow key={l.posting_id} line={l} names={names} busy={busy} onTransfer={(to) => transfer(l.posting_id, to)} />
              ))}
            </ul>
          </section>
        </div>
      )}
    </Page>
  );
}

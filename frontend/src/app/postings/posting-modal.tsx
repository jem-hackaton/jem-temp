"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { Dday } from "@/components/dday";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { deadlineLabel, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { Similar } from "@/lib/similar";
import type { Posting } from "@/lib/types";
import { type Overlap, SaveButton } from "./save-button";

/** 공고 하나의 모든 내용. 목록에서 공고를 누르거나 공고 링크로 들어오면 열린다 */
export function PostingModal({
  posting,
  overlaps,
  position,
  similar,
  onMove,
  onShow,
  onClose,
}: {
  posting: Posting;
  overlaps: Overlap[];
  position: { index: number; total: number } | null; // 지금 목록에 없는 공고면 null
  similar: Similar[]; // 상세 내용이 없을 때 대신 보여 줄 공고
  onMove: (step: 1 | -1) => void;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const { me, error, clearError } = useApp();
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  const url = safeUrl(posting.url);
  const applyUrl = safeUrl(posting.apply_url);
  const shownTags = new Set(overlaps.flatMap((o) => o.names.map((n) => n.toLowerCase())));
  const tags = posting.tags.filter((t) => !shownTags.has(t.toLowerCase()));
  const canMove = (step: 1 | -1) => !!position && position.index + step >= 0 && position.index + step < position.total;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/60 transition-opacity duration-150 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          // 넘겨 본 뒤에 닫으면 처음 누른 공고가 아니라 마지막에 본 공고로 돌아간다
          finalFocus={() => document.getElementById(`posting-${posting.id}`) ?? true}
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : null;
            if (!step || !canMove(step)) return;
            e.preventDefault();
            onMove(step);
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card outline-none transition-[scale,opacity] duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(52rem,90dvh)] sm:w-[calc(100%-3rem)] sm:max-w-5xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
        >
          <header className="flex max-h-[40dvh] shrink-0 items-start gap-4 overflow-y-auto border-b p-5 sm:items-center sm:gap-6 sm:px-8 sm:py-6">
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">
                {TYPE_LABELS[posting.type]} <span className="font-medium text-foreground">{posting.org}</span>
                <span className="ml-2 font-medium text-foreground sm:hidden">{deadlineLabel(posting.deadline)}</span>
              </p>
              <Dialog.Title className="mt-1 text-xl leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-2xl">{posting.title}</Dialog.Title>
              {posting.closed && <p className="mt-1.5 text-sm font-medium text-urgent">마감된 것 같아요. 지원 페이지가 없어졌어요.</p>}
            </div>
            <div className="hidden sm:block">
              <Dday deadline={posting.deadline} />
            </div>
            <Dialog.Close aria-label="닫기" className={buttonVariants({ variant: "ghost", size: "icon-lg", className: "size-10 motion-reduce:transition-none" })}>
              <X className="size-5" />
            </Dialog.Close>
          </header>

          {error && (
            <div role="alert" className="mx-5 mt-4 flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-urgent px-4 py-2 text-sm sm:mx-8">
              <p>{error}</p>
              <Button variant="outline" className="motion-reduce:transition-none" onClick={clearError}>
                확인
              </Button>
            </div>
          )}

          {/* 다른 공고로 넘기면 맨 위부터 보여 준다 */}
          <div key={posting.id} className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-5 sm:flex-row sm:gap-8 sm:overflow-hidden sm:px-8 sm:py-6">
            <aside className="shrink-0 border-b pb-5 sm:order-2 sm:w-52 sm:overflow-y-auto sm:overscroll-contain sm:border-b-0 sm:border-l sm:pb-0 sm:pl-6 lg:w-64">
              {(url || (applyUrl && applyUrl !== url)) && (
                <div className="mb-5 flex flex-wrap gap-2">
                  {url && (
                    <a className={buttonVariants({ variant: "outline", className: "motion-reduce:transition-none" })} href={url} target="_blank" rel="noreferrer">
                      공고 원문
                    </a>
                  )}
                  {applyUrl && applyUrl !== url && (
                    <a className={buttonVariants({ variant: "outline", className: "motion-reduce:transition-none" })} href={applyUrl} target="_blank" rel="noreferrer">
                      지원 페이지
                    </a>
                  )}
                </div>
              )}
              <dl className="grid gap-4 text-sm leading-6 wrap-anywhere [&_dt]:mb-1 [&_dt]:font-medium [&_dt]:text-muted-foreground">
                <div>
                  <dt>출처</dt>
                  <dd>{posting.source}</dd>
                </div>
                {tags.length > 0 && (
                  <div>
                    <dt>관련 분야와 기술</dt>
                    <dd>{tags.join(", ")}</dd>
                  </div>
                )}
                {overlaps.map((o) => (
                  <div key={o.label}>
                    <dt>{o.label}</dt>
                    <dd>{o.names.join(", ")}</dd>
                  </div>
                ))}
              </dl>
            </aside>
            <div className="min-w-0 shrink-0 sm:order-1 sm:min-h-0 sm:flex-1 sm:overflow-y-auto sm:overscroll-contain sm:pr-2">
              {Object.keys(posting.details).length === 0 && (
                <p className="max-w-prose text-sm leading-6 break-keep text-muted-foreground wrap-anywhere">{url ? "가져온 상세 내용이 없어요. 공고 원문에서 확인해 주세요." : "가져온 상세 내용이 없어요."}</p>
              )}
              {similar.length > 0 && (
                <section aria-label="비슷한 공고" className="mt-6">
                  <h3 className="section-title">비슷한 공고</h3>
                  <ul className="mt-3 grid gap-4">
                    {similar.map(({ posting: p, reason }) => (
                      <li key={p.id} className="relative min-w-0 rounded-2xl border border-border bg-tint p-4 transition-colors hover:border-ring/60 hover:bg-accent focus-within:bg-accent motion-reduce:transition-none sm:p-5">
                        <p className="flex items-start gap-3 text-sm text-muted-foreground">
                          <span className="min-w-0 flex-1 truncate">{TYPE_LABELS[p.type]} <span className="font-medium text-foreground">{p.org}</span></span>
                          <span className="shrink-0 rounded-full border border-border px-2 text-xs leading-5 tabular-nums">{deadlineLabel(p.deadline)}</span>
                        </p>
                        <button type="button" onClick={() => onShow(p.id)} className="mt-2 line-clamp-2 w-full cursor-pointer text-left leading-6 font-semibold break-keep wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset">
                          {p.title}
                        </button>
                        <p className="mt-2 text-sm leading-6 font-medium text-brand wrap-anywhere">{reason}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <dl className="divide-y divide-border text-sm leading-7 wrap-anywhere [&>div]:py-5 [&>div:first-child]:pt-0 [&_dt]:mb-2 [&_dt]:font-medium [&_dt]:text-muted-foreground [&_dd]:max-w-prose">
                {Object.entries(posting.details).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className="whitespace-pre-line">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <footer className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-8">
            <div className="justify-self-start">
              <SaveButton posting={posting} variant="default" />
            </div>
            {saved && (
              <Link href={`/saved?${new URLSearchParams({ posting: posting.id })}`} className={buttonVariants({ variant: "ghost", className: "col-span-2 row-start-2 justify-self-start text-brand motion-reduce:transition-none sm:col-span-1 sm:col-start-2 sm:row-start-1" })}>
                담은 공고에서 보기
              </Link>
            )}
            {position && position.total > 1 && (
              <nav aria-label="공고 넘기기" className="col-start-2 row-start-1 flex items-center gap-1 sm:col-start-3">
                {/* 끝에 닿아도 초점이 사라지지 않게 disabled 대신 aria-disabled를 쓴다 */}
                <Button variant="ghost" size="icon-lg" aria-label="이전 공고" aria-disabled={!canMove(-1)} className="size-10 aria-disabled:opacity-50 motion-reduce:transition-none" onClick={() => canMove(-1) && onMove(-1)}>
                  <ChevronLeft className="size-5" />
                </Button>
                <span aria-live="polite" className="min-w-16 text-center text-sm whitespace-nowrap tabular-nums">
                  {position.index + 1} / {position.total}
                </span>
                <Button variant="ghost" size="icon-lg" aria-label="다음 공고" aria-disabled={!canMove(1)} className="size-10 aria-disabled:opacity-50 motion-reduce:transition-none" onClick={() => canMove(1) && onMove(1)}>
                  <ChevronRight className="size-5" />
                </Button>
              </nav>
            )}
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

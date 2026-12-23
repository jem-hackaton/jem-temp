import { Dialog } from "@base-ui/react/dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { ActualHours, EstimateHours, type CardChange } from "@/components/card-hours";
import { Button, buttonVariants } from "@/components/ui/button";
import { prepareHref } from "@/lib/postings";
import type { CardStatus, PlanCard, Posting } from "@/lib/types";
import { DueDay, Exam, HELPERS, KIND_LABELS, linkClass, MOVES, postingNames, range, STUDY_KINDS, studyHref } from "./card-parts";

const badge = "rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-foreground";

/** 준비 카드 하나의 모든 내용. 일정에서 카드를 누르면 열리고, 같은 열의 앞뒤 카드로 넘길 수 있다 */
export function CardDialog({
  card,
  siblings,
  postings,
  error,
  onShow,
  onMove,
  onUpdate,
  onClose,
}: {
  card: PlanCard;
  siblings: PlanCard[]; // 같은 열의 카드. 화면에 보이는 순서
  postings: Map<string, Posting>;
  error: string | null;
  onShow: (id: string) => void;
  onMove: (id: string, status: CardStatus) => void;
  onUpdate: (id: string, change: CardChange) => void;
  onClose: () => void;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const done = card.status === "done";
  const index = siblings.findIndex((c) => c.id === card.id);
  const show = (step: number) => {
    const next = siblings[index + step];
    if (next) onShow(next.id);
  };
  const helper = HELPERS[card.kind];
  const names = postingNames(card, postings);
  const commonEssay = card.kind === "essay" && card.common_for.length > 0;
  // 공통 자소서는 그 문항이 실제로 있는 공고에서만 쓴다. 다른 공고로 보내면 공통 문항이 아닌 문항이 열린다
  const targets = commonEssay
    ? names.filter((n) => card.sources.some((s) => s.posting_id === n.id))
    : card.common_for.length
      ? names.slice(0, 1)
      : names;
  const study = STUDY_KINDS.includes(card.kind);
  const [next, back] = MOVES[card.status];

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-150 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          // 넘겨 보거나 다른 열로 옮겼어도 마지막에 본 카드로 돌아간다
          finalFocus={() => document.querySelector<HTMLElement>(`[data-card="${CSS.escape(card.id)}"]`)}
          onKeyDown={(e) => {
            if (e.target instanceof HTMLInputElement) return;
            if (e.key === "ArrowLeft") show(-1);
            if (e.key === "ArrowRight") show(1);
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card outline-none transition-[scale,opacity] duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[90dvh] sm:w-[calc(100%-3rem)] sm:max-w-3xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border"
        >
          <header className="flex items-start gap-4 border-b p-5 sm:px-8 sm:py-6">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {KIND_LABELS[card.kind]}
                {!done && <DueDay due={card.due} />}
                {!done && card.reuse?.applied && <span className={badge}>보완 필요</span>}
                {!done && card.transferred && <span className={badge}>환승</span>}
                {card.recommended && <span className={badge}>추천받아 넣은 자격증</span>}
              </p>
              <Dialog.Title className="mt-2 text-xl leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-2xl">{card.title}</Dialog.Title>
            </div>
            <Dialog.Close aria-label="닫기" className={buttonVariants({ variant: "ghost", size: "icon-lg" })}>
              <X className="size-5" />
            </Dialog.Close>
          </header>

          {/* key: 다른 카드로 넘기면 맨 위부터 보여 주고, 열어 둔 시간 입력을 닫는다 */}
          <div key={card.id} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 break-keep sm:px-8 sm:py-6">
            {error && (
              <p role="alert" className="mb-5 text-sm text-urgent">
                {error}
              </p>
            )}
            <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
              <div className="min-w-0 space-y-6">
                {card.steps.length > 0 && (
                  <section>
                    <h3 className="section-title">{commonEssay ? `공통 문항 ${card.steps.length}개` : "할 일 순서"}</h3>
                    <ol className="mt-2 list-decimal space-y-2 pl-5">
                      {card.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  </section>
                )}
                {/* 지나온 화면은 상태까지 남으므로(Cache Components), 닫고 가야 돌아왔을 때 창이 열려 있지 않다 */}
                {(study || (!done && helper && targets.length > 0)) && (
                  <ul className="flex flex-wrap gap-x-4 gap-y-2">
                    {study && (
                      <li>
                        <Link className={linkClass} href={studyHref(card.id)} onClick={onClose}>
                          {done ? "공부한 내용 보기" : "AI와 공부하기"}
                        </Link>
                      </li>
                    )}
                    {!done &&
                      helper &&
                      targets.map((n) => (
                        <li key={n.id}>
                          <Link className={linkClass} href={prepareHref(n.id, helper.tab, card.sources.find((s) => s.posting_id === n.id)?.text)} onClick={onClose}>
                            {commonEssay || (names.length > 1 && !card.common_for.length) ? `${n.short}에 쓰기` : helper.label}
                          </Link>
                        </li>
                      ))}
                  </ul>
                )}
                {names.length > 0 && (
                  <section>
                    <h3 className="section-title">
                      관련 공고 <span className="text-brand tabular-nums">{names.length}</span>
                    </h3>
                    {card.saved_hours > 0 && <p className="mt-1 text-sm font-medium text-brand">한 번에 준비해서 {card.saved_hours}시간 절약</p>}
                    <ul className="mt-1 divide-y">
                      {names.map((n) => {
                        const texts = card.sources.filter((s) => s.posting_id === n.id).map((s) => s.text);
                        return (
                          <li key={n.id} className="py-3">
                            <p className="font-semibold">{n.full}</p>
                            {texts.length > 0 && <p className="mt-1 text-sm text-muted-foreground">{texts.join(", ")}</p>}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>
              <div className="min-w-0 space-y-5 self-start rounded-2xl bg-tint p-5 text-sm">
                {card.start && card.due && (
                  <section>
                    <h3 className="text-xs text-muted-foreground">권장 기간</h3>
                    <p className="mt-1 text-base font-semibold tabular-nums">{range(card.start, card.due)}</p>
                  </section>
                )}
                <section>
                  <h3 className="mb-1.5 text-xs text-muted-foreground">{done ? "걸린 시간" : "예상 시간"}</h3>
                  {done ? (
                    <>
                      <p className="text-base font-semibold">예상 {card.hours}시간</p>
                      <ActualHours card={card} asking={false} onChange={(change) => onUpdate(card.id, change)} onClose={() => {}} />
                    </>
                  ) : (
                    <EstimateHours card={card} kind={KIND_LABELS[card.kind]} onChange={(change) => onUpdate(card.id, change)} />
                  )}
                </section>
                {!done && card.exam && (
                  <section>
                    <h3 className="text-xs text-muted-foreground">시험 일정</h3>
                    <Exam exam={card.exam} />
                  </section>
                )}
              </div>
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t p-4 sm:px-8">
            <nav aria-label="카드 넘기기" className="flex items-center gap-1">
              <Button size="icon-lg" variant="ghost" aria-label="이전 카드" disabled={index <= 0} focusableWhenDisabled className="data-disabled:opacity-40" onClick={() => show(-1)}>
                <ChevronLeft className="size-5" />
              </Button>
              <span role="status" className="min-w-13 text-center text-sm text-muted-foreground tabular-nums">
                {index + 1} / {siblings.length}
              </span>
              <Button
                size="icon-lg"
                variant="ghost"
                aria-label="다음 카드"
                disabled={index >= siblings.length - 1}
                focusableWhenDisabled
                className="data-disabled:opacity-40"
                onClick={() => show(1)}
              >
                <ChevronRight className="size-5" />
              </Button>
            </nav>
            <div className="flex gap-2">
              {back && (
                <Button variant="ghost" onClick={() => onMove(card.id, back.to)}>
                  {back.label}
                </Button>
              )}
              <Button variant={done ? "outline" : "default"} onClick={() => onMove(card.id, next.to)}>
                {next.label}
              </Button>
            </div>
          </footer>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Menu } from "@base-ui/react/menu";
import { Ellipsis, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Dday } from "@/components/dday";
import { Receipt } from "@/components/price";
import { RecordForm } from "@/components/record-form";
import { RecyclePanel } from "@/components/recycle-panel";
import { ScoreRing } from "@/components/score-mark";
import { Stages } from "@/components/stages";
import { TransferPanel } from "@/components/transfer-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { deadlineLabel, interviewHref, prepareHref, safeUrl, TYPE_LABELS } from "@/lib/postings";
import { needsResult, statusText, type Group } from "@/lib/stages";
import type { Analysis, Line, Price, Requirement, SavedPosting, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<Requirement["kind"], string> = {
  required: "필수",
  preferred: "우대",
  certificate: "자격증·어학",
};

const menuItem = "flex h-10 w-full cursor-default items-center rounded-xl px-3 text-sm outline-none data-disabled:opacity-50 data-highlighted:bg-muted";

function RequirementList({ title, items, empty }: { title: string; items: Requirement[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section>
      <h3 className="section-title">
        {title} <span className="text-brand tabular-nums">{items.length}</span>
      </h3>
      {items.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
      <ul className="mt-2 divide-y">
        {items.map((r, i) => (
          <li key={i} className="py-2.5">
            <p className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-keep">{r.text}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{KIND_LABELS[r.kind]}</span>
            </p>
            {r.evidence.length > 0 && (
              <details className="mt-0.5 text-sm text-muted-foreground">
                <summary className="w-fit cursor-pointer">근거 보기</summary>
                {r.evidence.map((e) => (
                  <p key={e} className="mt-1 border-l-2 border-brand pl-2">
                    {e}
                  </p>
                ))}
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function PasteSource({ postingId, busy }: { postingId: string; busy: boolean }) {
  const { analyze } = useApp();
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  return (
    <div className="text-sm">
      <p className="inline break-keep text-muted-foreground">
        불러온 공고에 지원 요건이 없어서, 이 직무의 일반적인 요건으로 <strong className="text-foreground">추정</strong>한 결과예요.
      </p>
      {pasting ? (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setPasting(false);
            void analyze(postingId, text);
          }}
        >
          <Textarea
            aria-label="공고 원문"
            minLength={30}
            maxLength={20000}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="공고의 지원 자격, 우대 사항, 자소서 문항을 붙여 넣으세요."
            className="max-h-60"
          />
          <Button type="submit" size="sm" disabled={busy}>
            원문으로 다시 분석
          </Button>
        </form>
      ) : (
        <Button className="ml-1 align-baseline text-brand" size="sm" variant="ghost" onClick={() => setPasting(true)}>
          공고 원문 붙여 넣기
        </Button>
      )}
    </div>
  );
}

function Requirements({ postingId, analysis, busy }: { postingId: string; analysis: Analysis; busy: boolean }) {
  const by = (status: Requirement["status"]) => analysis.requirements.filter((r) => r.status === status);
  return (
    <>
      {analysis.stale && <p className="text-sm text-urgent">분석한 뒤에 스펙이 바뀌었어요. 다시 분석해 주세요.</p>}
      <p className="break-keep text-foreground/75">
        {analysis.summary}
        {analysis.score === null && " 비교할 요건이 적어 점수는 내지 않았어요."}
      </p>
      {analysis.basis === "estimated" && <PasteSource postingId={postingId} busy={busy} />}
      <RequirementList title="준비할 것" items={by("gap")} empty="부족한 요건이 없어요." />
      <RequirementList title="갖춘 것" items={by("met")} empty="아직 확인된 요건이 없어요." />
      <RequirementList title="직접 확인할 것" items={by("check")} />
      {analysis.essay_questions.length > 0 && (
        <section>
          <h3 className="section-title">
            자기소개서 문항 <span className="text-brand tabular-nums">{analysis.essay_questions.length}</span>
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 break-keep">
            {analysis.essay_questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

/** 담은 공고 하나의 모든 내용. 목록에서 공고를 누르면 열린다 */
export function PostingDialog({
  item,
  group,
  price,
  counting,
  line,
  prices,
  names,
  planBusy,
  planError,
  onTransfer,
  onClose,
}: {
  item: SavedPosting;
  group: Group;
  price?: Price;
  counting: boolean;
  line?: Line;
  prices: Price[];
  names: Map<string, string>;
  planBusy: boolean;
  planError: string | null;
  onTransfer: (to: string) => void;
  onClose: () => void;
}) {
  const { me, analyze, analyzing, unsave, setResult, error: appError, clearError } = useApp();
  const { posting, rejected } = item;
  const analysis = rejected ? null : item.analysis;
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = analyzing.has(posting.id);
  const needsAnalysis = !!me?.spec && !rejected && (!analysis || analysis.stale);
  const link = safeUrl(posting.apply_url) ?? safeUrl(posting.url);
  const schedule = analysis?.schedule ?? [];
  const hasSide = !rejected && (!!price || counting || schedule.length > 0);

  // 단계를 통째로 보내므로, 저장이 끝나기 전에 또 누르면 앞의 변경을 덮어쓴다
  async function change(stages: Stage[]) {
    setSaving(true);
    await setResult(posting.id, { stages });
    setSaving(false);
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-150 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-card outline-none transition-[scale,opacity] duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[90dvh] sm:w-[calc(100%-3rem)] sm:max-w-5xl sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border">
          <header className="flex items-start gap-4 border-b p-5 sm:items-center sm:gap-6 sm:px-8 sm:py-6">
            {typeof analysis?.score === "number" && <ScoreRing score={analysis.score} />}
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                {TYPE_LABELS[posting.type]} <span className="font-medium text-foreground">{posting.org}</span>
                <span className="font-medium text-foreground sm:hidden">{deadlineLabel(posting.deadline)}</span>
                <strong className={cn("rounded-full px-2.5 py-1 text-xs", needsResult(item) ? "bg-urgent/10 text-urgent" : rejected || item.passed ? "bg-paper text-ink" : "bg-tint text-foreground")}>
                  {statusText(item, group)}
                </strong>
              </p>
              <Dialog.Title className="mt-1 text-xl leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-2xl">{posting.title}</Dialog.Title>
            </div>
            <div className="hidden sm:block">
              <Dday deadline={posting.deadline} />
            </div>
            <Dialog.Close aria-label="닫기" className={buttonVariants({ variant: "ghost", size: "icon-lg" })}>
              <X className="size-5" />
            </Dialog.Close>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:px-8 sm:py-6">
            {planError && (
              <p role="alert" className="mb-5 text-sm text-urgent">
                {planError}
              </p>
            )}
            {appError && (
              <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-urgent px-4 py-2 text-sm">
                <p>{appError}</p>
                <Button size="sm" variant="outline" onClick={clearError}>
                  확인
                </Button>
              </div>
            )}
            {recording ? (
              <>
                <h3 className="section-title">지원 기록</h3>
                <RecordForm item={item} onDone={() => setRecording(false)} />
              </>
            ) : (
              <>
                <section aria-label="전형 결과" className="mb-6 min-w-0 border-b pb-4">
                  <h3 className="section-title">전형 결과</h3>
                  <Stages name={posting.org ?? posting.title} stages={item.stages} busy={busy || saving} onChange={change} />
                </section>
                {rejected ? (
                  <div className="min-w-0 space-y-6">
                    {line && <TransferPanel line={line} prices={prices} names={names} busy={planBusy} onTransfer={onTransfer} />}
                    <RecyclePanel postingId={posting.id} />
                  </div>
                ) : (
                  <div className={hasSide ? "grid gap-8 md:grid-cols-[minmax(0,1fr)_20rem]" : undefined}>
                    <div className="min-w-0 space-y-6">
                      {analysis ? (
                        <Requirements postingId={posting.id} analysis={analysis} busy={busy} />
                      ) : (
                        <p className="break-keep text-foreground/75">
                          {me?.spec ? "내 스펙과 비교하면 무엇을 준비할지 알려 드려요." : "자소서와 면접을 이 공고에 맞춰 준비할 수 있어요."}
                        </p>
                      )}
                    </div>
                    {hasSide && (
                      <div className="space-y-6">
                        {price ? (
                          <Receipt price={price} name={posting.org ?? posting.title} analyzed={!!analysis} />
                        ) : (
                          counting && (
                            <p role="status" className="text-sm text-muted-foreground">
                              예상 시간을 계산하는 중이에요.
                            </p>
                          )
                        )}
                        {schedule.length > 0 && (
                          <section>
                            <h3 className="section-title">전형 일정</h3>
                            <ul className="mt-2 space-y-1.5 break-keep">
                              {schedule.map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </section>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {!recording && (
            <footer className="flex flex-wrap items-center gap-2 border-t p-4 sm:px-8">
              {needsAnalysis && (
                <Button disabled={busy} onClick={() => analyze(posting.id)}>
                  {busy ? "분석하는 중" : analysis ? "다시 분석" : "내 스펙과 비교"}
                </Button>
              )}
              <Link className={buttonVariants({ variant: needsAnalysis || rejected ? "outline" : "default" })} href={prepareHref(posting.id, "essay")}>
                자소서 준비
              </Link>
              <Link className={buttonVariants({ variant: "outline" })} href={interviewHref(posting.id)}>
                AI 면접
              </Link>
              {me?.spec && analysis && (
                <Link className={buttonVariants({ variant: "outline" })} href={`/committee?posting=${encodeURIComponent(posting.id)}`}>
                  취업 시뮬레이션
                </Link>
              )}
              <Menu.Root>
                <Menu.Trigger aria-label="더보기" className={buttonVariants({ variant: "ghost", className: "ml-auto w-10 px-0" })}>
                  <Ellipsis className="size-5" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side="top" align="end" sideOffset={8} className="z-60 outline-none">
                    <Menu.Popup className="min-w-40 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none">
                      {me?.spec && analysis && !needsAnalysis && (
                        <Menu.Item className={menuItem} disabled={busy} onClick={() => analyze(posting.id)}>
                          {busy ? "분석하는 중" : "다시 분석"}
                        </Menu.Item>
                      )}
                      {link && (
                        <Menu.LinkItem className={menuItem} href={link} target="_blank" rel="noreferrer" closeOnClick>
                          공고 열기
                        </Menu.LinkItem>
                      )}
                      <Menu.Item className={menuItem} disabled={busy} onClick={() => setRecording(true)}>
                        지원 기록
                      </Menu.Item>
                      <Menu.Item
                        className={menuItem}
                        disabled={busy}
                        onClick={() => {
                          onClose();
                          void unsave(posting.id);
                        }}
                      >
                        빼기
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </footer>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

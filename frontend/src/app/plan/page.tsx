"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarExport } from "@/components/calendar-export";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import { request } from "@/lib/api";
import { daysLeft, ddayLabel, prepareHref, safeUrl, type PrepareTab } from "@/lib/postings";
import type { CardKind, CardStatus, CertSuggestion, ExamInfo, PlanCard, PlanView, Posting, StudyToday } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<CardKind, string> = {
  study: "공부",
  cert: "자격증·어학",
  essay: "자기소개서",
  resume: "이력서",
  work: "작품",
  test: "시험",
  interview: "면접",
  submit: "제출",
};

// AI 도우미가 있는 카드
const HELPERS: Partial<Record<CardKind, { tab: PrepareTab; label: string }>> = {
  resume: { tab: "resume", label: "AI와 함께 쓰기" },
  essay: { tab: "essay", label: "AI와 함께 쓰기" },
  interview: { tab: "interview", label: "AI 면접 보기" },
};

const STUDY_KINDS: CardKind[] = ["study", "cert", "test"];

const COLUMNS: { status: CardStatus; label: string; empty: string }[] = [
  { status: "todo", label: "할 일", empty: "남은 할 일이 없어요." },
  { status: "doing", label: "진행 중", empty: "시작한 일을 여기로 옮기세요." },
  { status: "done", label: "완료", empty: "끝낸 일이 여기에 모여요." },
];

const MOVES: Record<CardStatus, { to: CardStatus; label: string }[]> = {
  todo: [{ to: "doing", label: "시작" }],
  doing: [
    { to: "done", label: "완료" },
    { to: "todo", label: "할 일로" },
  ],
  done: [{ to: "doing", label: "다시 하기" }],
};

const studyHref = (cardId: string) => `/study?card=${encodeURIComponent(cardId)}`;
const linkClass = "font-medium text-brand underline underline-offset-4";

const md = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8))}`;
const range = (a: string, b: string) => (a === b ? md(a) : `${md(a)}~${md(b)}`);

function Exam({ exam }: { exam: ExamInfo }) {
  return (
    <div className="mt-2 text-xs">
      <p>
        {exam.name} {exam.round}
      </p>
      <p className="tabular-nums">
        {exam.apply && `접수 ${range(...exam.apply)}, `}시험 {md(exam.exam_date)}
      </p>
      {exam.in_time === false && <p className="text-urgent">이번 지원 마감 전에는 결과가 나오지 않아요.</p>}
      {!exam.verified && (
        <p className="text-muted-foreground">
          확정된 일정이 아니에요.{" "}
          <a className="underline underline-offset-2" href={safeUrl(exam.url)} target="_blank" rel="noreferrer">
            공식 사이트에서 확인
          </a>
        </p>
      )}
    </div>
  );
}

function PlanCardItem({
  card,
  postings,
  onMove,
}: {
  card: PlanCard;
  postings: Map<string, Posting>;
  onMove: (id: string, status: CardStatus) => void;
}) {
  const days = daysLeft(card.due);
  const helper = HELPERS[card.kind];
  const done = card.status === "done";
  const names = card.posting_ids.flatMap((id) => {
    const p = postings.get(id);
    return p ? [{ id, short: p.org ?? p.title, full: [p.org, p.title].filter(Boolean).join(" ") }] : [];
  });
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", card.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="cursor-grab rounded-2xl bg-card p-4 text-sm ring-1 ring-border hover:ring-brand active:cursor-grabbing"
    >
      <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {KIND_LABELS[card.kind]}, {card.hours}시간
        </span>
        {!done && days !== null && (
          <span className={cn("font-semibold tabular-nums text-brand", days <= 3 && "text-urgent")}>
            {days < 0 ? "기한 지남" : ddayLabel(days)}
          </span>
        )}
      </div>
      <h3 className={cn("mt-1.5 text-base leading-snug font-semibold break-keep", done && "text-muted-foreground")}>{card.title}</h3>
      {names.length > 1 ? (
        <p className="mt-1.5 font-medium text-brand">
          공고 {names.length}개 공통{card.saved_hours > 0 && `, ${card.saved_hours}시간 절약`}
        </p>
      ) : (
        names[0] && <p className="mt-1 truncate text-muted-foreground">{names[0].short}</p>
      )}
      {card.recommended && <p className="mt-1 text-muted-foreground">추천받아 넣은 자격증</p>}
      {!done && card.exam && <Exam exam={card.exam} />}
      {STUDY_KINDS.includes(card.kind) && (
        <Link
          className="mt-2 inline-block font-medium text-brand underline underline-offset-4"
          href={studyHref(card.id)}
        >
          {done ? "공부한 내용 보기" : "AI와 공부하기"}
        </Link>
      )}
      {!done && helper && (
        <ul className="mt-2 space-y-1">
          {names.map((n) => (
            <li key={n.id}>
              <Link
                className="font-medium text-brand underline underline-offset-4"
                href={prepareHref(
                  n.id,
                  helper.tab,
                  card.sources.find((s) => s.posting_id === n.id)?.text,
                )}
              >
                {names.length > 1 ? `${n.short}에 쓰기` : helper.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex items-start justify-between gap-2">
        <details className="min-w-0 flex-1 pt-1 text-muted-foreground">
          <summary className="cursor-pointer">자세히</summary>
          <div className="mt-2 space-y-2 break-keep">
            {card.start && card.due && <p className="tabular-nums">권장 기간 {range(card.start, card.due)}</p>}
            {card.steps.length > 0 && (
              <ol className="list-decimal space-y-1 pl-4 text-foreground">
                {card.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ol>
            )}
            <ul className="space-y-1">
              {names.map((n) => {
                const texts = card.sources.filter((s) => s.posting_id === n.id).map((s) => s.text);
                return (
                  <li key={n.id}>
                    {n.full}
                    {texts.length > 0 && `: ${texts.join(", ")}`}
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
        <div className="flex shrink-0 gap-1">
          {MOVES[card.status].map((m) => (
            <Button
              key={m.to}
              size="sm"
              variant={m.to === "todo" ? "ghost" : "outline"}
              aria-label={`${card.title} ${m.label}`}
              onClick={() => onMove(card.id, m.to)}
            >
              {m.label}
            </Button>
          ))}
        </div>
      </div>
    </li>
  );
}

function Column({
  label,
  empty,
  cards,
  postings,
  onDropCard,
  onMove,
}: {
  label: string;
  empty: string;
  cards: PlanCard[];
  postings: Map<string, Posting>;
  onDropCard: (id: string) => void;
  onMove: (id: string, status: CardStatus) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <section
      aria-label={label}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDropCard(e.dataTransfer.getData("text/plain"));
      }}
      className={cn("rounded-[1.75rem] bg-tint p-3 sm:p-4", over && "ring-2 ring-brand")}
    >
      <h2 className="section-title flex items-baseline justify-between px-2 pt-1">
        {label} <span className="text-brand">{cards.length}</span>
      </h2>
      {cards.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>}
      <ul className="mt-3 space-y-3">
        {cards.map((c) => (
          <PlanCardItem key={c.id} card={c} postings={postings} onMove={onMove} />
        ))}
      </ul>
    </section>
  );
}

/** 원 두 개가 겹친 자리에 아낀 시간을 넣는다. 원은 준비를 함께 쓰는 공고 */
function OverlapFigure({ names, hours }: { names: string[]; hours: number }) {
  const circle = "absolute top-0 flex aspect-square w-[58%] items-center rounded-full border border-white bg-white/40 text-sm";
  return (
    <div aria-hidden className="relative mx-auto aspect-[1.72] w-full max-w-md">
      <p className={cn(circle, "left-0")}>
        <span className="w-[62%] truncate pl-6">{names[0]}</span>
      </p>
      <p className={cn(circle, "right-0 justify-end text-right")}>
        <span className="w-[62%] truncate pr-6">{names[1]}</span>
      </p>
      <p className="absolute inset-0 grid place-items-center font-display text-4xl font-light tracking-tighter sm:text-5xl">
        {hours}
      </p>
    </div>
  );
}

function Summary({ plan, postings }: { plan: PlanView; postings: Map<string, Posting> }) {
  const titles = new Map(plan.cards.map((c) => [c.id, c.title]));
  const shared = plan.cards.find((c) => c.saved_hours > 0);
  const names = (shared?.posting_ids ?? []).slice(0, 2).map((id) => postings.get(id)?.org ?? postings.get(id)?.title ?? "");
  return (
    <div className="space-y-10">
      {plan.saved_hours > 0 && (
        <div className="feature grid items-center gap-8 lg:grid-cols-2">
          <p className="feature-title">
            겹치는 준비를 한 번에 묶어 약 <strong className="font-normal">{plan.saved_hours}시간</strong>을 아꼈어요.
          </p>
          <OverlapFigure names={names} hours={plan.saved_hours} />
        </div>
      )}
      {plan.warnings.length > 0 && (
        <ul aria-label="일정 주의" className="space-y-1 border-l-2 border-urgent pl-4 break-keep">
          {plan.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {plan.focus.length > 0 && (
        <section aria-label="먼저 할 일" className="grid gap-4 md:grid-cols-[1fr_2fr]">
          <h2 className="section-title">먼저 할 일</h2>
          <ol className="divide-y border-y">
            {plan.focus.map((f, i) => (
              <li key={f.card_id} className="flex gap-6 py-4">
                <span className="w-6 font-display text-3xl leading-none font-light text-brand">{i + 1}</span>
                <div className="min-w-0 break-keep">
                  <p className="text-lg font-semibold">{titles.get(f.card_id)}</p>
                  <p className="text-muted-foreground">{f.reason}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** 시작한 공부 루틴들의 오늘 분량 */
function TodayStudy({ items }: { items: StudyToday[] }) {
  return (
    <section aria-label="오늘 할 공부" className="mb-10 rounded-[1.75rem] bg-tint p-5 sm:p-10">
      <h2 className="section-title">오늘 할 공부</h2>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {items.map((t) => (
          <li key={t.card_id} className="rounded-2xl bg-card p-5 break-keep">
            <p className="text-sm text-muted-foreground">
              {t.card_title}, {t.total}일 중 {t.number}일차
              {t.late > 0 && <span className="font-medium text-urgent"> {t.late}일 밀렸어요</span>}
            </p>
            <h3 className="mt-1 text-lg font-semibold">{t.title}</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {t.tasks.map((x, i) => (
                <li key={i}>{x.replaceAll("`", "")}</li>
              ))}
            </ul>
            <Link href={studyHref(t.card_id)} aria-label={`${t.card_title} 이어서 공부하기`} className={cn(linkClass, "mt-3 inline-block")}>
              이어서 공부하기
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 담은 공고의 직무에 도움이 될 자격증을 추천받아 고른 것만 일정에 넣는다 */
function CertAdvice({
  cards,
  postings,
  onAdd,
}: {
  cards: PlanCard[];
  postings: Map<string, Posting>;
  onAdd: (examId: string, postingIds: string[]) => Promise<unknown>;
}) {
  const [found, setFound] = useState<CertSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggest = async () => {
    setBusy(true);
    setError(null);
    try {
      setFound(await request<CertSuggestion[]>("POST", "/api/plan/certs"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(false);
    }
  };
  const add = async (c: CertSuggestion) => {
    setBusy(true);
    await onAdd(c.exam_id, c.posting_ids);
    setBusy(false);
  };

  return (
    <section aria-label="자격증 추천" className="mt-10">
      <h2 className="section-title">도움이 될 자격증</h2>
      <p className="mt-2 text-sm break-keep text-muted-foreground">
        담은 공고의 직무에 맞는 자격증을 정보처리기사, SQLD, ADsP, 토익 중에서 골라 드려요. 넣은 자격증은 공부 루틴으로 준비할 수 있어요.
      </p>
      {found && found.length > 0 && (
        <ul className="mt-4 divide-y border-y">
          {found.map((c) => {
            const card = cards.find((x) => x.exam_id === c.exam_id);
            const names = c.posting_ids.flatMap((id) => postings.get(id)?.org ?? postings.get(id)?.title ?? []);
            return (
              <li key={c.exam_id} className="flex flex-wrap items-start justify-between gap-4 py-5">
                <div className="min-w-0 flex-1 basis-64 break-keep">
                  <h3 className="text-lg font-semibold">{c.name}</h3>
                  <p className="mt-1">{c.reason}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    약 {c.hours}시간{names.length > 0 && `, 도움이 되는 공고: ${names.join(", ")}`}
                  </p>
                  {c.note && <p className="mt-1 text-sm">{c.note}</p>}
                  {c.exam && <Exam exam={c.exam} />}
                </div>
                {card ? (
                  <Link href={studyHref(card.id)} className={linkClass}>
                    일정에 넣었어요. 공부하러 가기
                  </Link>
                ) : (
                  <Button size="sm" aria-label={`${c.name} 일정에 넣기`} disabled={busy} onClick={() => void add(c)}>
                    일정에 넣기
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="outline" className="mt-4" disabled={busy} onClick={() => void suggest()}>
        {found ? "다시 추천받기" : "자격증 추천받기"}
      </Button>
      <p role="status" className="mt-3 text-sm break-keep empty:hidden">
        {busy ? "잠시만 기다려 주세요." : found?.length === 0 && "지금 새로 추천할 자격증이 없어요. 이미 땄거나 일정에 있는 자격증은 빼고 찾았어요."}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-urgent">
          {error}
        </p>
      )}
    </section>
  );
}

export default function PlanPage() {
  const { me, analyzing, loadError } = useApp();
  const { plan, cards, error, syncing, move, addCert, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const working = syncing || analyzing.size > 0;

  return (
    <Page
      title="준비 일정"
      lead={
        <p role="status" className="min-h-7">
          {analyzing.size > 0
            ? "담은 공고를 분석하고 있어요. 끝나면 일정에 넣을게요."
            : syncing && "공고마다 필요한 준비를 비교해 겹치는 것을 묶고 있어요."}
        </p>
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
      {!plan && !error && !loadError && !working && (
        <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>
      )}
      {me?.saved.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-muted-foreground">공고를 담으면 마감일에 맞춰 할 일을 나눠 드려요.</p>
          <Link href="/postings" className="mt-2 inline-block font-medium text-brand underline underline-offset-4">
            공고 보러 가기
          </Link>
        </div>
      ) : (
        plan &&
        cards && (
          <>
            {me && !me.spec && (
              <p className="mb-6">
                <Link href="/spec" className="font-medium text-brand underline underline-offset-4">
                  내 스펙을 등록
                </Link>
                하면 공고마다 부족한 준비도 일정에 넣어 드려요.
              </p>
            )}
            {plan.today.length > 0 && <TodayStudy items={plan.today} />}
            <Summary plan={plan} postings={postings} />
            <CertAdvice cards={cards} postings={postings} onAdd={addCert} />
            <CalendarExport cards={cards} postings={postings} />
            <div className="mt-6 grid items-start gap-4 md:grid-cols-3">
              {COLUMNS.map((col) => (
                <Column
                  key={col.status}
                  label={col.label}
                  empty={col.empty}
                  cards={cards.filter((c) => c.status === col.status)}
                  postings={postings}
                  onMove={move}
                  onDropCard={(id) => {
                    if (cards.some((c) => c.id === id && c.status !== col.status)) move(id, col.status);
                  }}
                />
              ))}
            </div>
          </>
        )
      )}
    </Page>
  );
}

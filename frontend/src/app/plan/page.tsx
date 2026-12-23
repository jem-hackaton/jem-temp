"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import cubes from "@/art/cubes.webp";
import { CalendarExport } from "@/components/calendar-export";
import { Page } from "@/components/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import { daysLeft, ddayLabel, prepareHref, safeUrl, type PrepareTab } from "@/lib/postings";
import type { CardKind, CardStatus, ExamInfo, PlanCard, PlanView, Posting } from "@/lib/types";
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
      className={cn(
        "cursor-grab rounded-2xl border border-white/8 bg-card p-5 text-sm outline-none hover:border-ring active:cursor-grabbing",
        done && "bg-card/50",
      )}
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
      <h3 className={cn("mt-2 text-lg leading-snug font-semibold tracking-[-0.02em] break-keep", done && "text-muted-foreground")}>{card.title}</h3>
      {names.length > 1 ? (
        <p className="mt-2 w-fit rounded-full bg-primary/25 px-2.5 py-1 text-xs font-medium text-brand">
          공고 {names.length}개 공통{card.saved_hours > 0 && `, ${card.saved_hours}시간 절약`}
        </p>
      ) : (
        names[0] && <p className="mt-1 truncate text-muted-foreground">{names[0].short}</p>
      )}
      {!done && card.exam && <Exam exam={card.exam} />}
      {STUDY_KINDS.includes(card.kind) && (
        <Link
          className="mt-2 inline-block font-medium text-brand underline underline-offset-4"
          href={`/study?card=${encodeURIComponent(card.id)}`}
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
      className={cn("panel min-h-40 p-3", over && "ring-2 ring-ring")}
    >
      <h2 className="flex items-baseline justify-between px-3 pt-2 text-lg font-bold">
        {label} <span className="text-brand tabular-nums">{cards.length}</span>
      </h2>
      {cards.length === 0 && (
        <p className="mt-3 rounded-2xl border border-dashed border-input py-8 text-center text-sm text-muted-foreground">{empty}</p>
      )}
      <ul className="mt-3 space-y-2.5">
        {cards.map((c) => (
          <PlanCardItem key={c.id} card={c} postings={postings} onMove={onMove} />
        ))}
      </ul>
    </section>
  );
}

/** 가장 먼저 할 카드 하나를 크게 보여 주고, 바로 시작할 수 있게 한다 */
function FocusCard({
  items,
  onMove,
}: {
  items: { card: PlanCard; reason: string }[];
  onMove: (id: string, status: CardStatus) => void;
}) {
  const [{ card, reason }, ...rest] = items;
  const helper = HELPERS[card.kind];
  const href = STUDY_KINDS.includes(card.kind)
    ? `/study?card=${encodeURIComponent(card.id)}`
    : helper && card.posting_ids[0] && prepareHref(card.posting_ids[0], helper.tab, card.sources.find((s) => s.posting_id === card.posting_ids[0])?.text);
  return (
    <section aria-label="먼저 할 일" className="feature relative isolate flex min-h-72 flex-col justify-between gap-8 overflow-hidden break-keep">
      <Image src={cubes} alt="" fill sizes="(min-width: 1024px) 50rem, 100vw" className="-z-10 mask-[linear-gradient(to_right,transparent_25%,#000)] object-cover opacity-90 mix-blend-luminosity max-sm:opacity-30" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-medium text-white/80">지금 먼저 할 일</h2>
          <p className="mt-2 text-4xl leading-tight font-semibold tracking-[-0.045em] sm:text-5xl sm:leading-tight">{card.title}</p>
          <p className="mt-1 text-white/80">{reason}</p>
        </div>
        {href ? (
          <Link href={href} className={buttonVariants({ variant: "light", size: "lg" })}>
            {card.status === "doing" ? "이어서 하기" : "바로 하기"}
          </Link>
        ) : (
          card.status === "todo" && (
            <Button variant="light" size="lg" onClick={() => onMove(card.id, "doing")}>
              진행 중으로 옮기기
            </Button>
          )
        )}
      </div>
      {rest.length > 0 && (
        <ol start={2} aria-label="그다음 할 일" className="space-y-1.5 border-t border-white/25 pt-4 text-sm">
          {rest.map(({ card: next, reason: why }, i) => (
            <li key={next.id} className="flex gap-3">
              <span className="text-white/80 tabular-nums">{i + 2}</span>
              <span>
                <span className="font-semibold">{next.title}</span> <span className="text-white/80">{why}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Summary({
  plan,
  cards,
  postings,
  onMove,
}: {
  plan: PlanView;
  cards: PlanCard[];
  postings: Map<string, Posting>;
  onMove: (id: string, status: CardStatus) => void;
}) {
  const focus = plan.focus.flatMap(({ card_id, reason }) => {
    const card = cards.find((c) => c.id === card_id && c.status !== "done");
    return card ? [{ card, reason }] : [];
  });
  const shared = new Set(cards.filter((c) => c.saved_hours > 0).flatMap((c) => c.posting_ids));
  const names = [...shared].flatMap((id) => postings.get(id)?.org ?? postings.get(id)?.title ?? []);
  return (
    <div className="space-y-4">
      <div className={cn("grid gap-4", focus.length > 0 && plan.saved_hours > 0 && "lg:grid-cols-[5fr_3fr]")}>
        {focus.length > 0 && <FocusCard items={focus} onMove={onMove} />}
        {plan.saved_hours > 0 && (
          <div className="paper flex flex-col justify-between gap-6 p-6 sm:p-8">
            <p className="text-lg font-semibold break-keep">
              겹치는 준비를 묶어 약
              <br />
              <strong className="mr-1 text-5xl leading-tight font-semibold tracking-[-0.06em] text-primary sm:text-7xl sm:leading-tight">
                {plan.saved_hours}시간
              </strong>
              을 아꼈어요.
            </p>
            {names.length > 0 && (
              <ul aria-label="함께 준비하는 공고" className="flex flex-wrap gap-1.5 text-xs font-medium">
                {names.map((name, i) => (
                  <li key={i} className="max-w-full truncate rounded-full bg-ink/8 px-2.5 py-1">
                    {name}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {plan.warnings.length > 0 && (
        <ul aria-label="일정 주의" className="panel space-y-1 px-5 py-4 font-medium break-keep text-urgent sm:px-8">
          {plan.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function PlanPage() {
  const { me, analyzing, loadError } = useApp();
  const { plan, cards, error, syncing, move, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const working = syncing || analyzing.size > 0;

  return (
    <Page
      art={cubes}
      title="준비 일정"
      lead={
        <p role="status">
          {analyzing.size > 0
            ? "담은 공고를 분석하고 있어요. 끝나면 일정에 넣을게요."
            : syncing
              ? "공고마다 필요한 준비를 비교해 겹치는 것을 묶고 있어요."
              : "마감일부터 거꾸로 나눈 할 일이에요. 카드를 끌어서 옮길 수 있어요."}
        </p>
      }
    >
      {error && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-urgent bg-card px-4 py-2 text-sm">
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
            <Summary plan={plan} cards={cards} postings={postings} onMove={move} />
            <CalendarExport cards={cards} postings={postings} />
            <div className="mt-6 grid items-stretch gap-4 md:grid-cols-3">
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

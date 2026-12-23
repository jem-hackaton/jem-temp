"use client";

import Link from "next/link";
import { useState } from "react";
import { TimeBudget } from "@/components/budget";
import { CalendarExport } from "@/components/calendar-export";
import { Page } from "@/components/page";
import { PriceDrops } from "@/components/price";
import { ReusePanel } from "@/components/reuse-panel";
import { Button } from "@/components/ui/button";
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
  const commonEssay = card.kind === "essay" && card.common_for.length > 0;
  const names = card.posting_ids.flatMap((id) => {
    const p = postings.get(id);
    return p ? [{ id, short: p.org ?? p.title, full: [p.org, p.title].filter(Boolean).join(" ") }] : [];
  });
  // 공통 자소서는 그 문항이 실제로 있는 공고에서만 쓴다. 다른 공고로 보내면 공통 문항이 아닌 문항이 열린다
  const targets = commonEssay
    ? names.filter((n) => card.sources.some((s) => s.posting_id === n.id))
    : card.common_for.length
      ? names.slice(0, 1)
      : names;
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
          {card.common_for.length > 0 && "한 번만 준비하면 돼요. "}공고 {names.length}개 공통{card.saved_hours > 0 && `, ${card.saved_hours}시간 절약`}
        </p>
      ) : (
        names[0] && <p className="mt-1 truncate text-muted-foreground">{names[0].short}</p>
      )}
      {commonEssay && (
        <div className="mt-3 rounded-xl bg-tint p-3 break-keep">
          <p className="font-semibold">공통 문항 {card.steps.length}개</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            {card.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          {card.sources.length > 0 && (
            <>
              <p className="mt-3 font-semibold">공고에 실제로 나온 문항</p>
              <ul className="mt-1.5 space-y-1">
                {card.sources.map((s) => (
                  <li key={`${s.posting_id} ${s.text}`}>
                    <span className="text-muted-foreground">{names.find((n) => n.id === s.posting_id)?.short}</span> {s.text}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {!done && (card.reuse?.applied || card.transferred) && (
        <p className="mt-2 flex gap-1.5 text-xs font-semibold">
          {card.reuse?.applied && <span className="rounded-full bg-secondary px-2.5 py-1">보완 필요</span>}
          {card.transferred && <span className="rounded-full bg-secondary px-2.5 py-1">환승</span>}
        </p>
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
          {targets.map((n) => (
            <li key={n.id}>
              <Link
                className="font-medium text-brand underline underline-offset-4"
                href={prepareHref(
                  n.id,
                  helper.tab,
                  card.sources.find((s) => s.posting_id === n.id)?.text,
                )}
              >
                {commonEssay || (names.length > 1 && !card.common_for.length) ? `${n.short}에 쓰기` : helper.label}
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
            {card.steps.length > 0 && !commonEssay && (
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

function Summary({ plan, postings }: { plan: PlanView; postings: Map<string, Posting> }) {
  // 회사마다 같은 이름의 할 일이 있어, 한 공고의 일이면 회사 이름을 붙인다
  const titles = new Map(
    plan.cards.map((c) => {
      const p = c.posting_ids.length === 1 ? postings.get(c.posting_ids[0]) : undefined;
      const name = p && (p.org ?? p.title);
      return [c.id, name && !c.title.includes(name) ? `${name} ${c.title}` : c.title];
    }),
  );
  const shared = plan.cards.filter((c) => c.saved_hours > 0).sort((a, b) => b.saved_hours - a.saved_hours);
  return (
    <div className="space-y-10">
      {plan.saved_hours > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <p className="section-title">겹치는 준비를 한 번에 묶어 약 {plan.saved_hours}시간을 아꼈어요.</p>
          <ul aria-label="한 번에 묶은 준비" className="divide-y border-y">
            {shared.slice(0, 5).map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-4 py-3 break-keep">
                <span className="font-semibold">{c.title}</span>
                <span className="shrink-0 text-sm">공고 {c.posting_ids.length}개에 한 번</span>
              </li>
            ))}
          </ul>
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

/** 등록한 공고를 모두 보여 준다. 누르면 그 공고의 준비만 남긴다 */
function PostingFilter({ list, cards, only, onChange }: { list: Posting[]; cards: PlanCard[]; only: string | null; onChange: (id: string | null) => void }) {
  const chip = (id: string | null, label: string, detail: string) => (
    <li key={id ?? "all"}>
      <Button variant={only === id ? "default" : "outline"} aria-pressed={only === id} onClick={() => onChange(id)}>
        {label} <span className="font-normal tabular-nums">{detail}</span>
      </Button>
    </li>
  );
  return (
    <section aria-label="공고별로 보기" className="mt-10">
      <h2 className="section-title">등록한 공고 {list.length}개</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {chip(null, "전체", `${cards.length}개`)}
        {list.map((p) => {
          const left = cards.filter((c) => c.status !== "done" && c.posting_ids.includes(p.id)).length;
          return chip(p.id, p.org ?? p.title, `${ddayLabel(daysLeft(p.deadline))}, 남은 준비 ${left}개`);
        })}
      </ul>
    </section>
  );
}

export default function PlanPage() {
  const { me, analyzing, loadError } = useApp();
  const { plan, cards, error, syncing, drops, closeDrops, move, setDaily, decideReuse, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const active = (me?.saved ?? []).filter((s) => !s.rejected).map((s) => s.posting);
  active.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const [picked, setPicked] = useState<string | null>(null);
  const only = active.some((p) => p.id === picked) ? picked : null; // 고른 공고를 빼거나 불합격으로 바꾸면 전체로 돌아간다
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
            {plan.prices.length > 0 && (
              <div className="mb-10">
                <TimeBudget budget={plan.budget} onChange={setDaily} />
              </div>
            )}
            <div className="mb-10 empty:hidden">
              <ReusePanel cards={cards} postings={postings} onDecide={decideReuse} />
            </div>
            <Summary plan={plan} postings={postings} />
            <CalendarExport cards={cards} postings={postings} />
            <PostingFilter list={active} cards={cards} only={only} onChange={setPicked} />
            <div className="mt-6 grid items-start gap-4 md:grid-cols-3">
              {COLUMNS.map((col) => (
                <Column
                  key={col.status}
                  label={col.label}
                  empty={col.empty}
                  cards={cards.filter((c) => c.status === col.status && (!only || c.posting_ids.includes(only)))}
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
      <PriceDrops drops={drops} names={new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]))} onClose={closeDrops} />
    </Page>
  );
}

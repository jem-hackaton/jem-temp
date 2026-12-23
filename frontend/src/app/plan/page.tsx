"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import cubes from "@/art/cubes.webp";
import { TimeBudget } from "@/components/budget";
import { CalendarExport } from "@/components/calendar-export";
import { InsightsPanel } from "@/components/insights-panel";
import { Optimizer } from "@/components/optimizer";
import { Page } from "@/components/page";
import { PriceDrops } from "@/components/price-drops";
import { ReusePanel } from "@/components/reuse-panel";
import { Button, buttonVariants } from "@/components/ui/button";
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
  work: "작품",
  test: "시험",
  interview: "면접",
  submit: "제출",
};

// AI 도우미가 있는 카드
const HELPERS: Partial<Record<CardKind, { tab: PrepareTab; label: string }>> = {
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

// 열마다 마감이 급한 카드만 먼저 보여 준다
const SHOWN = 4;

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
      className={cn(
        "cursor-grab rounded-2xl border border-foreground/8 bg-card p-5 text-sm outline-none hover:border-ring active:cursor-grabbing",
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
      <h3 className={cn("mt-2 text-lg leading-snug font-semibold tracking-[-0.01em] break-keep", done && "text-muted-foreground")}>{card.title}</h3>
      {names.length > 1 ? (
        <p className="mt-2 w-fit rounded-full bg-primary/25 px-2.5 py-1 text-xs font-medium text-brand">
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
  const [open, setOpen] = useState(false);
  const sorted = [...cards].sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const hidden = cards.length - SHOWN;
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
        {(open ? sorted : sorted.slice(0, SHOWN)).map((c) => (
          <PlanCardItem key={c.id} card={c} postings={postings} onMove={onMove} />
        ))}
      </ul>
      {hidden > 0 && (
        <Button variant="outline" className="mt-3 w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "접기" : `나머지 ${hidden}개 더 보기`}
        </Button>
      )}
    </section>
  );
}

/** 가장 먼저 할 카드 하나를 크게 보여 주고, 바로 시작할 수 있게 한다 */
function FocusCard({
  items,
  postings,
  onMove,
}: {
  items: { card: PlanCard; reason: string }[];
  postings: Map<string, Posting>;
  onMove: (id: string, status: CardStatus) => void;
}) {
  const [{ card, reason }, ...rest] = items;
  // 회사마다 같은 이름의 할 일이 있어, 한 공고의 일이면 회사 이름을 붙인다
  const title = (c: PlanCard) => {
    const p = c.posting_ids.length === 1 ? postings.get(c.posting_ids[0]) : undefined;
    const name = p && (p.org ?? p.title);
    return name && !c.title.includes(name) ? `${name} ${c.title}` : c.title;
  };
  const helper = HELPERS[card.kind];
  // 공통 자소서는 그 문항이 있는 공고에서만 쓸 수 있다
  const target = card.kind === "essay" && card.common_for.length ? card.sources[0]?.posting_id : card.posting_ids[0];
  const href = STUDY_KINDS.includes(card.kind)
    ? `/study?card=${encodeURIComponent(card.id)}`
    : helper && target && prepareHref(target, helper.tab, card.sources.find((s) => s.posting_id === target)?.text);
  return (
    <section aria-label="먼저 할 일" className="feature relative isolate flex min-h-72 flex-col justify-between gap-8 overflow-hidden break-keep">
      <Image src={cubes} alt="" fill sizes="(min-width: 1024px) 50rem, 100vw" className="-z-10 mask-[linear-gradient(to_right,transparent_25%,#000)] object-cover opacity-90 mix-blend-luminosity max-sm:opacity-30 not-dark:opacity-20 not-dark:mix-blend-screen" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-medium text-white/80">지금 먼저 할 일</h2>
          <p className="mt-2 text-4xl leading-tight font-semibold tracking-[-0.022em] sm:text-5xl sm:leading-tight">{title(card)}</p>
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
                <span className="font-semibold">{title(next)}</span> <span className="text-white/80">{why}</span>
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
        {focus.length > 0 && <FocusCard items={focus} postings={postings} onMove={onMove} />}
        {plan.saved_hours > 0 && (
          <div className="paper flex flex-col justify-between gap-6 p-6 sm:p-8">
            <p className="text-lg font-semibold break-keep">
              겹치는 준비를 묶어 약
              <br />
              <strong className="mr-1 text-5xl leading-tight font-semibold tracking-[-0.03em] text-primary sm:text-7xl sm:leading-tight">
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

/** 시작한 공부 루틴들의 오늘 분량 */
function TodayStudy({ items }: { items: StudyToday[] }) {
  return (
    <section aria-label="오늘 할 공부" className="panel mb-4 p-5 sm:p-8">
      <h2 className="section-title">오늘 할 공부</h2>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {items.map((t) => (
          <li key={t.card_id} className="rounded-2xl bg-tint p-5 break-keep">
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
    <section aria-label="자격증 추천" className="panel mt-4 p-5 sm:p-8">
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
  const { plan, cards, error, syncing, drops, finished, closeDrops, move, setDaily, decideReuse, addCert, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const active = (me?.saved ?? []).filter((s) => !s.rejected).map((s) => s.posting);
  active.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const [picked, setPicked] = useState<string | null>(null);
  const only = active.some((p) => p.id === picked) ? picked : null; // 고른 공고를 빼거나 불합격으로 바꾸면 전체로 돌아간다
  const working = syncing || analyzing.size > 0;

  return (
    <Page
      art="cubes"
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
            <div className="mb-4 empty:hidden">
              <ReusePanel cards={cards} postings={postings} onDecide={decideReuse} />
            </div>
            {plan.today.length > 0 && <TodayStudy items={plan.today} />}
            <Summary plan={plan} cards={cards} postings={postings} onMove={move} />
            {plan.optimization && (
              <Optimizer
                result={plan.optimization}
                names={new Map([...postings].map(([id, p]) => [id, [p.org, p.title].filter(Boolean).join(" ")]))}
                cards={new Map(cards.map((c) => [c.id, `${c.title} (${c.hours}시간)`]))}
                unanalyzed={(me?.saved ?? []).filter((s) => !s.rejected && !s.analysis && (daysLeft(s.posting.deadline) ?? 0) >= 0).length}
                onDaily={setDaily}
              />
            )}
            <details className="group mt-4">
              <summary className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer list-none")}>
                <span className="group-open:hidden">남은 시간과 분석 보기</span>
                <span className="hidden group-open:inline">남은 시간과 분석 접기</span>
              </summary>
              <div className="mt-4 space-y-4">
                {plan.prices.length > 0 && <TimeBudget budget={plan.budget} onChange={setDaily} />}
                <InsightsPanel plan={plan} />
              </div>
            </details>
            <CalendarExport cards={cards} postings={postings} />
            <PostingFilter list={active} cards={cards} only={only} onChange={setPicked} />
            <div className="mt-6 grid items-stretch gap-4 md:grid-cols-3">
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
            <CertAdvice cards={cards} postings={postings} onAdd={addCert} />
          </>
        )
      )}
      <PriceDrops title={finished} drops={drops} names={new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]))} onClose={closeDrops} />
    </Page>
  );
}

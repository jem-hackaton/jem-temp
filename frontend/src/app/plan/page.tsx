"use client";

import Link from "next/link";
import { useState } from "react";
import { TimeBudget } from "@/components/budget";
import { CalendarExport } from "@/components/calendar-export";
import { InsightsPanel } from "@/components/insights-panel";
import { KeywordAdvice } from "@/components/keyword-advice";
import { Optimizer } from "@/components/optimizer";
import { Page } from "@/components/page";
import { PriceDrops } from "@/components/price-drops";
import { ReusePanel } from "@/components/reuse-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import { request } from "@/lib/api";
import { daysLeft, ddayLabel, prepareHref } from "@/lib/postings";
import type { CardStatus, CertSuggestion, PlanCard, PlanView, Posting, StudyToday } from "@/lib/types";
import { Waiting } from "@/components/waiting";
import { cn } from "@/lib/utils";
import { Board } from "./board";
import { Exam, HELPERS, KIND_LABELS, linkClass, STUDY_KINDS, studyHref } from "./card-parts";

const TABS = [
  { id: "todo", label: "할 일" },
  { id: "time", label: "시간 배분" },
  { id: "cert", label: "자격증·키워드" },
] as const;

const CERT_COUNT = 18; // backend/app/jobs/certs.py 의 CERTS
const CERT_FIT: Record<CertSuggestion["fit"], string> = {
  named: "공고에 적혀 있어요",
  high: "핵심 업무와 잘 맞아요",
  some: "일부 업무에 도움이 돼요",
};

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
    <section aria-label="먼저 할 일" className="feature relative isolate flex min-h-72 flex-col justify-between gap-8 overflow-hidden break-keep" style={{ backgroundImage: "linear-gradient(135deg, #2f6bff, #1440e0 55%, #1748ca)" }}>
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
  const best = plan.optimization;
  // 남은 준비의 범위. 함께 쓰는 카드는 한 번만 더한다
  const ids = new Set(plan.prices.flatMap((p) => p.items.filter((i) => !i.done).map((i) => i.card_id)));
  const left = cards.filter((c) => ids.has(c.id));
  const low = left.reduce((sum, c) => sum + (c.low ?? c.hours), 0);
  const high = left.reduce((sum, c) => sum + (c.high ?? c.hours), 0);
  const stats = [
    plan.saved_hours > 0 && { label: "겹쳐서 아낀 시간", value: `${plan.saved_hours}시간` },
    plan.prices.length > 0 && { label: "남은 준비", value: `${plan.budget.needed}시간`, note: low < high ? `${low}~${high}시간 예상` : undefined },
    best && best.candidates > 0 && { label: "지원 가능", value: `${best.best.posting_ids.length}/${best.candidates}곳` },
  ].filter((s) => !!s);
  return (
    <div className="space-y-3">
      {focus.length > 0 && <FocusCard items={focus} postings={postings} onMove={onMove} />}
      {stats.length > 0 && (
        <dl role="group" aria-label="요약" className="grid grid-cols-3 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="panel px-3 py-4 break-keep sm:px-5">
              <dt className="text-xs text-muted-foreground sm:text-sm">{s.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tracking-[-0.022em] tabular-nums sm:text-3xl">{s.value}</dd>
              {"note" in s && s.note && <dd className="text-xs text-muted-foreground tabular-nums">{s.note}</dd>}
            </div>
          ))}
        </dl>
      )}
      {!!plan.calibrations?.length && (
        <ul aria-label="내 기록으로 보정" className="panel space-y-1 px-5 py-3 text-sm break-keep">
          {plan.calibrations.map((c) => (
            <li key={c.kind}>
              {KIND_LABELS[c.kind]} 시간은 예상의 {c.ratio}배 걸렸어요(기록 {c.count}개). 남은 {KIND_LABELS[c.kind]}에는 {c.factor}배를 곱했어요.
            </li>
          ))}
        </ul>
      )}
      {plan.warnings.length > 0 && (
        <details className="panel px-5 py-3 break-keep text-urgent">
          <summary className="cursor-pointer font-semibold">주의할 일정 {plan.warnings.length}건</summary>
          <ul aria-label="일정 주의" className="mt-2 space-y-1 text-sm">
            {plan.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** 시작한 공부 루틴들의 오늘 분량 */
function TodayStudy({ items }: { items: StudyToday[] }) {
  return (
    <section aria-label="오늘 할 공부" className="panel mb-3 px-5 py-4">
      <h2 className="font-bold">오늘 할 공부</h2>
      <ul className="mt-2 divide-y">
        {items.map((t) => (
          <li key={t.card_id} className="flex flex-wrap items-center justify-between gap-2 py-2 break-keep">
            <p className="min-w-0 flex-1 basis-60">
              <span className="font-semibold">{t.title}</span>
              <span className="ml-2 text-sm text-muted-foreground">
                {t.card_title} {t.number}/{t.total}일
                {t.late > 0 && <span className="font-medium text-urgent"> {t.late}일 밀렸어요</span>}
              </span>
              {t.task && (
                <span className="mt-0.5 block text-sm">
                  {t.task} <span className="font-medium text-brand tabular-nums">{t.minutes}분</span>
                  {!!t.left && <span className="text-muted-foreground"> · 오늘 {t.left}분 남음</span>}
                </span>
              )}
            </p>
            <Link href={studyHref(t.card_id)} aria-label={`${t.card_title} 이어서 공부하기`} className={linkClass}>
              이어서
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
  const [busy, setBusy] = useState<"suggest" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const suggest = async () => {
    setBusy("suggest");
    setError(null);
    try {
      setFound(await request<CertSuggestion[]>("POST", "/api/plan/certs"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(null);
    }
  };
  const add = async (c: CertSuggestion) => {
    setBusy("add");
    await onAdd(c.exam_id, c.posting_ids);
    setBusy(null);
  };

  return (
    <section aria-label="자격증 추천" className="panel p-5 sm:p-8">
      <h2 className="section-title">도움이 될 자격증</h2>
      <p className="mt-2 text-sm break-keep text-muted-foreground">
        개발 직무 자격증 {CERT_COUNT}개 중에서 담은 공고에 잘 맞는 순서로 최대 6개를 골라 드려요.
      </p>
      {found && found.length > 0 && (
        <ol className="mt-4 divide-y border-y">
          {found.map((c, i) => {
            const card = cards.find((x) => x.exam_id === c.exam_id);
            const names = c.posting_ids.flatMap((id) => postings.get(id)?.org ?? postings.get(id)?.title ?? []);
            return (
              <li key={c.exam_id} className="flex flex-wrap items-start justify-between gap-4 py-5">
                <div className="min-w-0 flex-1 basis-64 break-keep">
                  <p className={cn("text-sm font-medium", c.fit === "some" ? "text-muted-foreground" : "text-brand")}>
                    <span className="tabular-nums">{i + 1}순위</span> {CERT_FIT[c.fit]}
                  </p>
                  <h3 className="mt-1 text-lg font-semibold">{c.name}</h3>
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
                  <Button size="sm" aria-label={`${c.name} 일정에 넣기`} disabled={!!busy} onClick={() => void add(c)}>
                    일정에 넣기
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {busy === "suggest" && <Waiting text="도움이 될 자격증을 고르고 있어요." note={`담은 공고의 요건과 내 스펙을 자격증 ${CERT_COUNT}개와 비교해요.`} className="py-6" />}
      <Button variant="outline" className="mt-4" disabled={!!busy} onClick={() => void suggest()}>
        {found ? "다시 추천받기" : "자격증 추천받기"}
      </Button>
      <p role="status" className="mt-3 text-sm break-keep empty:hidden">
        {busy === "add" ? "일정에 넣고 있어요." : !busy && found?.length === 0 && "지금 새로 추천할 자격증이 없어요. 이미 땄거나 일정에 있는 자격증은 빼고 찾았어요."}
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
    <section aria-label="공고별로 보기">
      <ul className="flex flex-wrap gap-2">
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
  const { plan, cards, error, syncing, drops, finished, closeDrops, move, updateCard, setDaily, decideReuse, addCert, reload } = usePlan();
  const postings = new Map(me?.saved.map((s) => [s.posting.id, s.posting]));
  const active = (me?.saved ?? []).filter((s) => !s.rejected).map((s) => s.posting);
  active.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const [picked, setPicked] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("todo");
  const [asking, setAsking] = useState<string | null>(null); // 방금 끝낸 카드. 걸린 시간을 묻는다
  const moveCard = (id: string, status: CardStatus) => {
    move(id, status);
    setAsking(status === "done" ? id : null);
  };
  const only = active.some((p) => p.id === picked) ? picked : null; // 고른 공고를 빼거나 불합격으로 바꾸면 전체로 돌아간다
  const working = syncing || analyzing.size > 0;

  return (
    <Page
      art="cubes"
      title="일정 관리"
      lead={
        (analyzing.size > 0 || syncing) && (
          <p role="status">
            {analyzing.size > 0
              ? "담은 공고를 분석하고 있어요. 끝나면 일정에 넣을게요."
              : "공고마다 필요한 준비를 비교해 겹치는 것을 묶고 있어요."}
          </p>
        )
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
            <Summary plan={plan} cards={cards} postings={postings} onMove={moveCard} />
            <div role="tablist" aria-label="일정 보기" className="mt-8 mb-4 flex gap-1 border-b">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`panel-${t.id}`}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 px-4 py-2.5 font-semibold",
                    tab === t.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground",
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="panel-todo" aria-labelledby="tab-todo" hidden={tab !== "todo"}>
              <PostingFilter list={active} cards={cards} only={only} onChange={setPicked} />
              <Board
                cards={cards.filter((c) => !only || c.posting_ids.includes(only))}
                postings={postings}
                asking={asking}
                error={error}
                onMove={moveCard}
                onUpdate={updateCard}
                onAsked={() => setAsking(null)}
              />
              <CalendarExport cards={cards} postings={postings} />
            </div>
            <div role="tabpanel" id="panel-time" aria-labelledby="tab-time" hidden={tab !== "time"}>
              {plan.optimization && (
                <Optimizer
                  result={plan.optimization}
                  names={new Map([...postings].map(([id, p]) => [id, [p.org, p.title].filter(Boolean).join(" ")]))}
                  cards={new Map(cards.map((c) => [c.id, `${c.title} (${c.hours}시간)`]))}
                  unanalyzed={(me?.saved ?? []).filter((s) => !s.rejected && !s.analysis && (daysLeft(s.posting.deadline) ?? 0) >= 0).length}
                  onDaily={setDaily}
                />
              )}
              {plan.prices.length > 0 && <TimeBudget budget={plan.budget} />}
              <InsightsPanel plan={plan} />
            </div>
            <div role="tabpanel" id="panel-cert" aria-labelledby="tab-cert" hidden={tab !== "cert"} className="space-y-4">
              <CertAdvice cards={cards} postings={postings} onAdd={addCert} />
              <KeywordAdvice postings={postings} />
            </div>
          </>
        )
      )}
      <PriceDrops title={finished} drops={drops} names={new Map([...postings].map(([id, p]) => [id, p.org ?? p.title]))} onClose={closeDrops} />
    </Page>
  );
}

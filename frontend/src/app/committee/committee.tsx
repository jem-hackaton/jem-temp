"use client";

import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { InterviewResult } from "@/components/interview";
import { Page } from "@/components/page";
import { RankClimb } from "@/components/rank-climb";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { byValue, GRADES, JUDGE_NAMES, loadReview, storeReview } from "@/lib/committee";
import type { Applicant, Check as Controls, Effect, Final, JudgeId, Ranked, Review, Turn, Verdict } from "@/lib/committee";
import { interviewHref, prepareHref, recordDate } from "@/lib/postings";
import type { DocumentsView, Interview, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

const JUDGES = Object.keys(JUDGE_NAMES) as JudgeId[];
const STEPS = {
  pool: "공고와 자소서 문항에 맞춰 가상 지원자 30명을 만들고 있어요.",
  judge: "세 심사위원이 이름을 가린 지원서 31개를 심사하고 토론하고 있어요.",
  whatif: "남은 준비를 하나씩 끝냈다고 보고 3번씩 다시 심사하고 있어요.",
  combo: "마감까지 할 수 있는 준비 조합을 심사해 일정에 반영하고 있어요.",
};
type Step = keyof typeof STEPS;
const STEP_NAMES: Record<Step, string> = { pool: "지원자 만들기", judge: "심사와 토론", whatif: "준비 효과 시험", combo: "조합 찾기" };
const ORDER = Object.keys(STEPS) as Step[];

/** 심사는 AI를 여러 번 불러 오래 걸리므로, 지금 단계와 지난 시간을 보여 준다 */
function Loading({ step }: { step: Step }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const current = ORDER.indexOf(step);
  return (
    <section aria-label="심사 진행" className="panel p-5 text-center sm:p-8">
      <LoaderCircle aria-hidden className="mx-auto size-12 animate-spin text-primary motion-reduce:animate-none" />
      <p role="status" className="mt-4 text-lg font-semibold break-keep">
        {STEPS[step]}
      </p>
      <p className="mt-1 text-sm break-keep text-muted-foreground tabular-nums">{seconds}초 지났어요. 이 화면을 닫지 말고 기다려 주세요.</p>
      <ol className="mt-6 grid gap-2 text-left sm:grid-cols-4">
        {ORDER.map((key, i) => (
          <li key={key} aria-current={i === current ? "step" : undefined} className={cn("rounded-2xl bg-tint p-4", i === current && "ring-2 ring-primary")}>
            <span className="flex items-center gap-2 text-sm font-semibold">
              {i < current ? <Check aria-label="완료" className="size-4 text-primary" /> : <span className="tabular-nums">{i + 1}</span>}
              {STEP_NAMES[key]}
            </span>
            <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-muted">
              <span className={cn("block h-full rounded-full bg-primary", i < current ? "w-full" : i === current ? "w-2/3 animate-pulse motion-reduce:animate-none" : "w-0")} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
const label = (r: Ranked) => (r.me ? "내 지원서" : `${r.alias} (가상)`);
const written = (docs: DocumentsView, question: string) => !!docs.essays[question]?.text.trim();
const move = (before: number, after: number) => (before === after ? `${after}위 그대로` : `${before}위 → ${after}위`);

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const runs = (values: number[]) => values.map((v) => `${signed(v)}점`).join(", ");

/** 왜 이 등급인지 대조군과 견줘 설명한다 */
function why({ grade, check, changes, rank, rank_before }: Effect): string {
  const beaten = changes.filter((c) => c > check.noise).length;
  if (grade === "clear") return `3번 모두 우연(최대 ${check.noise}점)보다 많이 올랐어요.`;
  if (grade === "unsure") return beaten < changes.length ? `3번 가운데 ${beaten}번만 우연(최대 ${check.noise}점)보다 많이 올랐어요.` : "점수는 올랐지만 순위가 그대로인 심사가 있었어요.";
  return rank >= rank_before && beaten > 1 ? "점수는 올랐지만 순위는 오르지 않았어요." : `점수 변화를 우연(최대 ${check.noise}점)과 구분할 수 없어요.`;
}

function Trust({ check }: { check: Controls }) {
  const fooled = Math.min(...check.placebo) > Math.max(...check.twin.map(Math.abs));
  return (
    <details className="mt-4 rounded-2xl bg-tint p-4 text-sm">
      <summary className="cursor-pointer break-keep">
        <strong>이 심사를 믿어도 될까요?</strong> 내 것과 똑같은 지원서와 직무와 무관한 준비를 몰래 섞어 보니, 우연히 벌어진 점수는 최대 {check.noise}점이었어요.
      </summary>
      <dl className="mt-3 space-y-2 break-keep tabular-nums">
        <Lines title="똑같은 지원서" items={[runs(check.twin)]} />
        <Lines title={`무관한 준비 (${check.placebo_title})`} items={[runs(check.placebo)]} />
      </dl>
      <p className="mt-3 break-keep text-muted-foreground">이보다 큰 변화만 효과로 봐요. 가상 심사 안에서 결과가 흔들리지 않는지 본 것이고, 실제 채용 결과와 맞는지 확인한 것은 아니에요.</p>
      {fooled && <p className="mt-2 font-semibold break-keep text-urgent">무관한 준비에도 점수가 올랐어요. 이번 결과는 참고만 하세요.</p>}
    </details>
  );
}

function EffectItem({ effect: e }: { effect: Effect }) {
  const up = e.rank_before - e.rank;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5">
      <div className="min-w-0 flex-1 basis-64">
        <h3 className="text-lg font-semibold break-keep">
          {e.title} <span className="text-base font-normal text-muted-foreground">{e.hours}시간</span>
        </h3>
        <p className="mt-1 text-sm break-keep text-muted-foreground">{e.reason}</p>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer">
            <strong className={cn(e.grade === "clear" && "text-brand", e.grade === "none" && "text-muted-foreground")}>{GRADES[e.grade]}</strong>
          </summary>
          <p className="mt-1 break-keep text-muted-foreground tabular-nums">
            {why(e)} 회차별로 {runs(e.changes)}이에요.
          </p>
        </details>
      </div>
      <div className="text-right">
        <p className={cn("text-2xl font-semibold whitespace-nowrap tabular-nums", up > 0 ? "text-brand" : "text-muted-foreground")}>
          <span className="text-sm font-normal text-muted-foreground">서류</span> {move(e.rank_before, e.rank)}
        </p>
        {e.final_before !== null && e.final_rank !== null && (
          <p className="font-semibold whitespace-nowrap tabular-nums">
            <span className="text-sm font-normal text-muted-foreground">최종</span> {move(e.final_before, e.final_rank)}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          {e.best === e.worst ? "3번 모두 같은 서류 순위" : `3번 심사에서 서류 ${e.best}~${e.worst}위`}
        </p>
      </div>
    </li>
  );
}

function Effects({ effects, planned, busy, onAdd }: { effects: Effect[]; planned: boolean; busy: boolean; onAdd: (title: string, hours: number) => Promise<boolean> }) {
  const [title, setTitle] = useState("");
  const [hours, setHours] = useState("8");
  const sorted = [...effects].sort(byValue);
  const useful = sorted.filter((e) => e.grade !== "none");
  const later = sorted.filter((e) => e.grade === "none");
  const check = effects.find((e) => e.card_id)?.check;
  return (
    <section aria-labelledby="effects" className="panel p-5 sm:p-8">
      <h2 id="effects" className="section-title">
        무엇을 준비하면 순위가 오를까요?
      </h2>
      <p className="mt-2 break-keep text-muted-foreground">조건을 하나만 바꿔 3번씩 다시 심사한 가운데 순위예요. 들인 시간에 비해 서류 순위가 많이 오르는 순서예요.{effects.some((e) => e.final_rank !== null) && " 최종 순위는 내 면접 점수를 그대로 두고 계산했어요."}</p>
      {planned && useful.some((e) => e.grade === "clear" && e.card_id) && (
        <p className="mt-2 break-keep">
          남은 시간에 가장 좋은 준비 조합을 찾아{" "}
          <Link href="/plan" className="font-semibold text-brand underline underline-offset-4">일정 관리의 먼저 할 일</Link>에 반영했어요.
        </p>
      )}
      {check && <Trust check={check} />}
      {effects.length === 0 && <p className="mt-5 break-keep">일정에 남은 준비가 없어요. 아래에 궁금한 조건을 적어 보세요.</p>}
      {useful.length > 0 && (
        <ul className="mt-3 divide-y">
          {useful.map((e, i) => (
            <EffectItem key={i} effect={e} />
          ))}
        </ul>
      )}
      {later.length > 0 && (
        <div className="mt-6 rounded-2xl bg-tint px-5 pt-5">
          <h3 className="font-bold break-keep">효과가 확인되지 않은 준비</h3>
          <p className="mt-1 text-sm break-keep text-muted-foreground">이번 심사에서는 순위가 오르지 않았거나 우연과 구분되지 않았어요. 제출에 꼭 필요한 준비라면 빼지 마세요.</p>
          <ul className="divide-y">
            {later.map((e, i) => (
              <EffectItem key={i} effect={e} />
            ))}
          </ul>
        </div>
      )}
      <form
        className="mt-6 flex flex-wrap items-end gap-3 border-t pt-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await onAdd(title.trim(), Number(hours))) setTitle("");
        }}
      >
        <label className="flex min-w-0 flex-1 basis-60 flex-col gap-2 text-sm font-medium">
          <span>궁금한 조건</span>
          <Input required minLength={2} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Docker를 배웠다면?" />
        </label>
        <label className="flex w-28 flex-col gap-2 text-sm font-medium">
          <span>걸리는 시간</span>
          <Input required type="number" min={1} max={500} value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <Button type="submit" disabled={busy}>
          다시 심사
        </Button>
      </form>
    </section>
  );
}

function Debate({ turns, ranking }: { turns: Turn[]; ranking: Ranked[] }) {
  const numbers = [...new Set(turns.map((t) => t.number))];
  const topics = numbers.map((n) => ranking.find((r) => r.number === n)).filter((r) => r !== undefined);
  topics.sort((a, b) => Number(b.me) - Number(a.me) || a.rank - b.rank);
  return (
    <section aria-labelledby="debate" className="panel p-5 sm:p-8">
      <h2 id="debate" className="section-title">
        심사위원 토론
      </h2>
      <p className="mt-2 break-keep text-muted-foreground">
        내 지원서와 의견이 가장 갈린 지원자를 두고 토론했어요. 심사위원은 어느 것이 내 지원서인지 몰라요.
      </p>
      <div className="mt-5 space-y-3">
        {topics.map((r) => (
          <details key={r.number} open={r.me} className="rounded-2xl bg-tint p-5">
            <summary className="cursor-pointer font-bold">
              {label(r)} <span className="font-normal text-muted-foreground">서류 {r.rank}위</span>
            </summary>
            <ol className="mt-4 space-y-4">
              {turns
                .filter((t) => t.number === r.number)
                .map((t, i) => (
                  <li key={i}>
                    <p className="text-sm">
                      <strong className={cn(t.judge === "skeptic" && "text-brand")}>{JUDGE_NAMES[t.judge]}</strong>{" "}
                      <span className="text-muted-foreground tabular-nums">
                        {t.before === t.after ? `${t.after}점 유지` : `${t.before}점 → ${t.after}점`}
                      </span>
                    </p>
                    <p className="mt-1 break-keep">{t.text}</p>
                  </li>
                ))}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}

function Lines({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <dt className="text-muted-foreground">{title}</dt>
      {items.map((x, i) => (
        <dd key={i} className="break-keep wrap-anywhere">
          {x}
        </dd>
      ))}
    </div>
  );
}

function Ranking({ ranking, questions }: { ranking: Ranked[]; questions: string[] }) {
  return (
    <section aria-labelledby="ranking" className="panel p-5 sm:p-8">
      <h2 id="ranking" className="section-title">
        전체 순위
      </h2>
      <p className="mt-2 break-keep text-muted-foreground">나를 뺀 30명은 AI가 만든 가상 지원자이고 이름도 가명이에요. 누르면 지원서와 점수를 볼 수 있어요.</p>
      <ol className="mt-4 divide-y">
        {ranking.map((r) => (
          <li key={r.number}>
            <details className={cn("rounded-xl", r.me && "bg-paper text-ink")}>
              <summary className="flex cursor-pointer items-baseline gap-3 px-3 py-3">
                <strong className="w-12 shrink-0 tabular-nums">{r.final_rank ?? r.rank}위</strong>
                <span className="min-w-0 flex-1 truncate">
                  <span className={cn(r.me && "font-bold")}>{label(r)}</span>{" "}
                  <span className={cn("text-sm", !r.me && "text-muted-foreground")}>{r.tagline ?? r.application.skills.slice(0, 4).join(", ")}</span>
                </span>
                <span className="shrink-0 tabular-nums">{r.total ?? r.average}점</span>
              </summary>
              <dl className={cn("space-y-3 px-3 pb-5 text-sm", r.me && "[&_dt]:text-ink/70")}>
                <Lines title="점수" items={[`서류 ${r.average}점(${r.rank}위)` + (r.interview === null ? "" : `, 면접 ${r.interview}점`)]} />
                <Lines title="배경" items={[r.application.background]} />
                <Lines title="기술" items={[r.application.skills.join(", ")].filter(Boolean)} />
                <Lines title="프로젝트" items={r.application.projects} />
                <Lines title="활동" items={r.application.experiences} />
                <Lines title="자격증·어학" items={r.application.certificates} />
                {questions.map((q, i) => (
                  <Lines key={q} title={`자소서: ${q}`} items={[r.application.essays[i]]} />
                ))}
                <Lines title="첫 심사 이유와 토론 뒤 서류 점수" items={JUDGES.map((j) => `${JUDGE_NAMES[j]} ${r.scores[j]}점: ${r.reasons[j]}`)} />
              </dl>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Result({ mine, best, previous }: { mine: Ranked; best: Effect | undefined; previous: Review["previous"] }) {
  const rank = mine.final_rank ?? mine.rank;
  return (
    <section aria-label="내 순위" className="feature">
      <p className="feature-title">
        가상 지원자 30명과 겨뤄 <strong className="font-extrabold whitespace-nowrap">31명 중 {rank}위</strong>예요.
      </p>
      {mine.final_rank === null ? (
        <p className="mt-6 text-xl break-keep">스펙과 자소서만 심사한 서류 순위이고, 점수는 {mine.average}점이에요.</p>
      ) : (
        <>
          <p className="mt-6 text-xl break-keep">
            {mine.rank === rank
              ? `서류 ${mine.rank}위였고, 면접 뒤에도 순위가 그대로예요.`
              : `서류 ${mine.rank}위에서 면접 뒤 ${rank}위로 ${rank < mine.rank ? "올랐어요" : "내려갔어요"}.`}
          </p>
          <p className="mt-2 break-keep tabular-nums">
            서류 {mine.average}점(40%)과 면접 {mine.interview}점(60%)을 합쳐 {mine.total}점이에요.
          </p>
        </>
      )}
      {best && (
        <p className="mt-2 break-keep">
          {best.title} {best.hours}시간이면 서류 {best.rank}위{best.final_rank !== null && `, 최종 ${best.final_rank}위`}가 될 수 있어요.
        </p>
      )}
      {previous && (
        <p className="mt-2 break-keep">
          지난 심사와 비교하면 서류는 {move(previous.rank, mine.rank)}
          {previous.final_rank !== null && mine.final_rank !== null && `, 최종은 ${move(previous.final_rank, mine.final_rank)}`}예요. 가상 지원자가 새로 만들어져서 참고만 하세요.
        </p>
      )}
      <p className="mt-6 text-sm break-keep text-white/80">
        실제 합격률이 아니라 AI가 만든 지원자들 사이의 가상 순위예요.
        {mine.final_rank !== null && " 가상 지원자의 면접 점수는 서류 점수의 위아래 10점 안에서 무작위로 정했어요."}
      </p>
    </section>
  );
}

function EssayCheck({ postingId, docs }: { postingId: string; docs: DocumentsView }) {
  const href = prepareHref(postingId, "essay");
  return (
    <section aria-labelledby="essays" className="panel p-5 sm:p-8">
      <h2 id="essays" className="section-title">
        자소서를 먼저 완성해 주세요
      </h2>
      <p className="mt-2 break-keep text-muted-foreground">
        {docs.questions.length
          ? "심사위원이 자소서도 함께 읽어요. 모든 문항에 답을 쓰면 심사를 시작할 수 있어요."
          : "이 공고의 자소서 문항을 추가하고 답을 쓰면 심사를 시작할 수 있어요."}
      </p>
      {docs.questions.length ? (
        <ol className="mt-4 divide-y border-y">
          {docs.questions.map((q) => (
            <li key={q.id} className="flex items-center justify-between gap-4 py-4">
              <span className="min-w-0 break-keep wrap-anywhere">{q.text}</span>
              {written(docs, q.text) ? (
                <span className="shrink-0 text-muted-foreground">작성함</span>
              ) : (
                <Link href={`${href}&n=${encodeURIComponent(q.id)}`} className={cn(buttonVariants({ variant: "outline" }), "shrink-0")}>
                  쓰러 가기
                </Link>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <Link href={href} className={cn(buttonVariants(), "mt-4")}>
          문항 추가하기
        </Link>
      )}
    </section>
  );
}

/** AI 면접 메뉴에서 본 같은 공고의 면접을 가져오거나, 새로 보러 간다 */
function InterviewPick({ postingId, docs, used, onPick }: { postingId: string; docs: DocumentsView; used: Interview | null; onPick: (i: Interview) => void }) {
  const [open, setOpen] = useState(false);
  const records = docs.interviews;
  return (
    <section aria-labelledby="interview" className="panel p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="interview" className="section-title">
            {used ? "다른 면접 기록으로 바꿔 볼 수 있어요" : "면접까지 더해 순위를 다시 매겨 볼까요?"}
          </h2>
          <p className="mt-2 break-keep text-muted-foreground">
            {used
              ? "가상 지원자의 면접 점수는 그대로 두고 내 점수만 바꿔서, 면접이 나아졌는지 알 수 있어요."
              : records.length
                ? "선택이에요. 이 공고로 본 AI 면접 기록을 가져오면 서류 40%, 면접 60%로 최종 순위를 매겨요."
                : "선택이에요. 이 공고로 AI 면접을 보고 오면 서류 40%, 면접 60%로 최종 순위를 매겨요. 10분쯤 걸려요."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {records.length > 0 && (
            <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
              기록 가져오기
            </Button>
          )}
          <Link className={buttonVariants({ variant: "outline" })} href={interviewHref(postingId)}>
            면접 보러 가기
          </Link>
        </div>
      </div>
      {open && (
        <ul aria-label="면접 기록" className="mt-6 divide-y border-y">
          {records.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <p className="tabular-nums">
                {recordDate(i.at)}, <span className="font-semibold">{i.report!.score}점</span>
              </p>
              {i.id === used?.id ? (
                <span className="text-muted-foreground">지금 순위에 넣은 기록</span>
              ) : (
                <Button variant="outline" aria-label={`${recordDate(i.at)} ${i.report!.score}점 기록 가져오기`} onClick={() => onPick(i)}>
                  가져오기
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Room({ item, userId, docs }: { item: SavedPosting; userId: string; docs: DocumentsView }) {
  const [review, setReview] = useState<Review | null>(() => loadReview(userId, item.posting.id));
  const latest = useRef(review); // 기다리는 동안 바뀐 결과를 덮어쓰지 않게 한다
  const [step, setStep] = useState<Step | "final" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/saved/${encodeURIComponent(item.posting.id)}/committee`;

  function keep(next: Review) {
    latest.current = next;
    setReview(next);
    storeReview(userId, item.posting.id, next);
  }

  async function work(run: () => Promise<void>): Promise<boolean> {
    setError(null);
    try {
      await run();
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setStep(null);
    }
  }

  async function test() {
    const ranking = latest.current!.verdict!.ranking;
    if (!latest.current!.effects) {
      setStep("whatif");
      keep({ ...latest.current!, effects: await request<Effect[]>("POST", `${path}/what-if`, { ranking }) });
    }
    setStep("combo");
    // 함께 심사한 지원서가 달라지면 점수도 달라져서, 준비별 효과도 조합과 나란히 잰 값으로 바꾼다
    const again = await request<Effect[]>("POST", `${path}/combo`, { ranking, effects: latest.current!.effects });
    const custom = latest.current!.effects!.filter((e) => !e.card_id);
    keep({ ...latest.current!, effects: [...again, ...custom], planned: true });
  }

  const judgePapers = () =>
    work(async () => {
      setStep("pool");
      const applicants = await request<Applicant[]>("POST", `${path}/pool`);
      setStep("judge");
      const verdict = await request<Verdict>("POST", `${path}/judge`, { applicants });
      keep({ ...latest.current!, verdict });
      await test();
    });

  function start() {
    if (review && !window.confirm("처음부터 다시 심사할까요? 지금 결과는 지워지고, 내 순위만 비교하려고 남겨 둬요.")) return;
    const old = review?.verdict?.ranking.find((r) => r.me);
    const previous = old ? { rank: old.rank, final_rank: old.final_rank } : review?.previous;
    keep({ at: new Date().toISOString(), verdict: null, interview: null, effects: null, previous });
    void judgePapers();
  }

  /** 가져온 면접 기록을 더해 최종 순위를 매긴다 */
  const settle = (interview: Interview) =>
    work(async () => {
      setStep("final");
      const now = latest.current!;
      const body = { ranking: now.verdict!.ranking, effects: now.effects ?? [], interview_id: interview.id };
      const final = await request<Final>("POST", `${path}/final`, body);
      keep({ ...now, verdict: { ...now.verdict!, ranking: final.ranking }, effects: now.effects && final.effects, interview });
    });

  const add = (title: string, hours: number) =>
    work(async () => {
      setStep("whatif");
      const custom = { title, hours, kind: "custom" };
      const more = await request<Effect[]>("POST", `${path}/what-if`, { ranking: latest.current!.verdict!.ranking, custom });
      const now = latest.current!;
      keep({ ...now, effects: [...(now.effects ?? []), ...more] });
    });

  const busy = step !== null;
  const loading = step && step !== "final" && <Loading step={step} />;
  const alert = error && (
    <p role="alert" className="text-urgent">
      {error}
    </p>
  );
  const verdict = review?.verdict;
  const mine = verdict?.ranking.find((r) => r.me);

  const interviewed = !!mine && mine.final_rank !== null;
  const best = review?.effects ? [...review.effects].sort(byValue).find((e) => e.grade !== "none") : undefined;
  const ready = docs.questions.length > 0 && docs.questions.every((q) => written(docs, q.text));
  return (
    <div className="space-y-4">
      {mine && <Result mine={mine} best={best} previous={review?.previous} />}
      {!review && (
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">이렇게 심사해요</h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 break-keep">
            <li>이 공고에 지원할 법한 가상 지원자 30명을 만들어요. 지원자마다 경험이 다르고, 나와 같은 자소서 문항에 답해요.</li>
            <li>실무 팀장, 인사 담당자, 반대 위원이 이름과 학교를 가린 스펙과 자소서를 심사하고 토론해 순위를 매겨요.</li>
            <li>남은 준비를 하나씩 끝냈다고 보고 다시 심사해, 시간에 비해 효과가 큰 준비와 조합을 찾아 일정의 먼저 할 일에 반영해요. 똑같은 지원서와 무관한 준비를 몰래 섞어 우연인지도 확인해요.</li>
            <li>원하면 AI 면접 기록을 가져와 최종 순위를 매겨요. 건너뛰어도 돼요.</li>
          </ol>
          <p className="mt-4 text-sm break-keep text-muted-foreground">모두 2분쯤 걸려요. 결과는 실제 합격률이 아닌 가상 순위예요.</p>
        </section>
      )}
      {alert}
      {loading}
      {review && !verdict && !busy && (
        <Button size="lg" onClick={() => void judgePapers()}>
          서류 심사 다시 하기
        </Button>
      )}
      {step === "final" && (
        <p role="status" className="panel p-5 text-lg sm:p-8">
          최종 순위를 매기고 있어요.
        </p>
      )}
      {mine && !busy && (
        <InterviewPick postingId={item.posting.id} docs={docs} used={interviewed ? review!.interview : null} onPick={(i) => void settle(i)} />
      )}
      {mine && !review?.planned && !busy && (
        <Button size="lg" onClick={() => void work(test)}>
          {review?.effects ? "준비 조합을 찾아 일정에 반영하기" : "남은 준비 시험하기"}
        </Button>
      )}
      {/* 다시 심사했거나 최종 순위가 바뀌면 고른 준비를 비운다 */}
      {mine && review?.effects && <RankClimb key={`${review.at} ${mine.final_rank} ${review.planned}`} ranking={verdict!.ranking} effects={review.effects} />}
      {mine && review?.effects && <Effects effects={review.effects} planned={!!review.planned} busy={busy} onAdd={add} />}
      {verdict && <Debate turns={verdict.debate} ranking={verdict.ranking} />}
      {interviewed && review?.interview?.report && (
        <details className="space-y-4">
          <summary className="panel cursor-pointer p-5 font-bold sm:px-8">AI 면접 피드백 {review.interview.report.score}점</summary>
          <InterviewResult interview={review.interview} />
        </details>
      )}
      {verdict && <Ranking ranking={verdict.ranking} questions={verdict.questions} />}
      {!ready && !busy && <EssayCheck postingId={item.posting.id} docs={docs} />}
      {ready && !busy && (
        <Button size="lg" variant={review ? "outline" : "default"} onClick={start}>
          {review ? "처음부터 다시 심사" : "서류 심사 시작"}
        </Button>
      )}
    </div>
  );
}

/** 자소서를 불러온 뒤 심사 화면을 연다 */
function Entrance({ item, userId }: { item: SavedPosting; userId: string }) {
  const [docs, setDocs] = useState<DocumentsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = item.posting.id;
  useEffect(() => {
    request<DocumentsView>("GET", `/api/saved/${encodeURIComponent(id)}/documents`).then(
      (d) => {
        setDocs(d);
        setError(null);
      },
      (e) => setError(message(e)),
    );
  }, [id]);
  if (docs) return <Room item={item} userId={userId} docs={docs} />;
  return error ? (
    <p role="alert" className="text-urgent">
      {error}
    </p>
  ) : (
    <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>
  );
}

/** 지원하기 전에 가상 지원자들과 함께 심사받아 보는 화면 */
export function Committee() {
  const id = useSearchParams().get("posting");
  const { me, user, loadError, analyze, analyzing } = useApp();
  const item = me?.saved.find((s) => s.posting.id === id);
  const ready = !!me?.spec && !!item?.analysis;
  const comparing = !!item && analyzing.has(item.posting.id);
  return (
    <Page
      art="chairs"
      title="취업 시뮬레이션"
      above={item && `${item.posting.org ?? ""} ${item.posting.title}`}
      lead="지원하기 전에 가상 채용위원회의 심사를 받고, 무엇부터 준비할지 정해요."
    >
      {user === null && <p className="py-12 text-center text-muted-foreground">로그인하면 취업 시뮬레이션을 해 볼 수 있어요.</p>}
      {user && !me && !loadError && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {me && !item && me.saved.length > 0 && (
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">어느 공고로 심사받을까요?</h2>
          <ul className="mt-4 divide-y border-y">
            {me.saved.map((s) => (
              <li key={s.posting.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <p className="min-w-0 flex-1 basis-64 break-keep">
                  {s.posting.org} {s.posting.title}
                  {!s.analysis && <span className="block text-sm text-muted-foreground">아직 내 스펙과 비교하기 전이에요.</span>}
                </p>
                <Link className={buttonVariants({ variant: "outline" })} href={`/committee?posting=${encodeURIComponent(s.posting.id)}`}>
                  이 공고로 심사
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {me && !ready && (item || me.saved.length === 0) && (
        <div className="py-12 text-center">
          <p className="break-keep text-muted-foreground">
            {!item ? "공고를 먼저 담으면 심사받을 수 있어요." : !me.spec ? "내 스펙을 등록하면 심사받을 수 있어요." : "이 공고를 내 스펙과 먼저 비교해야 심사받을 수 있어요."}
          </p>
          {item && me.spec ? (
            <Button className="mt-4" disabled={comparing} onClick={() => void analyze(item.posting.id)}>
              {comparing && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
              {comparing ? "비교하는 중" : "내 스펙과 비교하기"}
            </Button>
          ) : (
            <Link href={!item ? "/postings" : "/spec"} className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>
              {!item ? "공고 보러 가기" : "내 스펙 등록"}
            </Link>
          )}
        </div>
      )}
      {user && item && ready && <Entrance key={item.posting.id} item={item} userId={user.id} />}
    </Page>
  );
}

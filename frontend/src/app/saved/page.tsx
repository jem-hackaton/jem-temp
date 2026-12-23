"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import papers from "@/art/papers.webp";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { TimeBar } from "@/components/price";
import { resultLabel } from "@/components/record-form";
import { ScoreRing } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import demo from "@/lib/demo.json";
import { daysLeft, TYPE_LABELS } from "@/lib/postings";
import type { Price, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PostingDialog } from "./posting-dialog";

type Sort = "score" | "deadline" | "hours";
const SORTS: [Sort, string][] = [
  ["score", "점수 높은 순"],
  ["deadline", "마감 빠른 순"],
  ["hours", "시간 적은 순"],
];

const expired = (s: SavedPosting) => (daysLeft(s.posting.deadline) ?? 0) < 0;
/** 불합격했거나, 합격한 전형 없이 마감이 지난 공고 */
const ended = (s: SavedPosting) =>
  s.rejected || (expired(s) && !s.passed && s.record?.result !== "passed" && !s.stages.some((x) => x.result === "passed"));

/** 마감이 3일 이내면 어떤 정렬에서도 맨 위에 둔다 */
function urgent({ posting }: SavedPosting) {
  const days = daysLeft(posting.deadline);
  return days !== null && days >= 0 && days <= 3;
}

function SavedRow({ item, price, counting, onOpen }: { item: SavedPosting; price?: Price; counting: boolean; onOpen: () => void }) {
  const { me, analyzing } = useApp();
  const { posting, rejected } = item;
  const analysis = rejected ? null : item.analysis;
  const busy = analyzing.has(posting.id);
  return (
    <li
      className={cn(
        "panel relative grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 p-4 transition-colors hover:border-ring sm:gap-x-6 sm:px-6 lg:grid-cols-[4rem_minmax(0,1fr)_16rem_6rem]",
        !rejected && ended(item) && "border-urgent",
      )}
    >
      {typeof analysis?.score === "number" ? (
        <ScoreRing score={analysis.score} />
      ) : (
        <p className="grid size-16 place-items-center rounded-full border-2 border-dashed border-input text-center text-xs leading-tight text-muted-foreground">
          {rejected ? "불합격" : busy ? "분석 중" : analysis ? "점수 없음" : "분석 전"}
        </p>
      )}
      <div className="min-w-0">
        <p className="text-sm text-muted-foreground">
          {TYPE_LABELS[posting.type]} <span className="font-medium text-foreground">{posting.org}</span>
          {(rejected || item.passed || item.record?.result) && (
            <strong className="ml-2 rounded-full bg-paper px-2.5 py-1 text-xs whitespace-nowrap text-ink">{resultLabel(item)}</strong>
          )}
        </p>
        <h2 className="mt-1 leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-xl">
          {/* 줄 전체를 눌러도 열린다 */}
          <button type="button" aria-haspopup="dialog" onClick={onOpen} className="cursor-pointer rounded-3xl text-left outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring">
            {posting.title}
          </button>
        </h2>
        {me?.spec && analysis?.stale && !busy && <p className="mt-1 text-sm text-urgent">스펙이 바뀌어 다시 분석해야 해요.</p>}
      </div>
      {/* 좁은 화면에서는 아래 줄로 내려간다 */}
      <div className="col-span-full empty:hidden lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:empty:block">
        {!rejected && (price ? <TimeBar price={price} /> : (busy || counting) && <p className="text-sm text-muted-foreground">시간을 계산하는 중이에요.</p>)}
      </div>
      <div className="col-start-3 row-start-1 text-right lg:col-start-4">
        <Dday deadline={posting.deadline} />
      </div>
    </li>
  );
}

function ImportForm({ onDone }: { onDone: () => void }) {
  const { importPosting } = useApp();
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="panel mb-4 space-y-4 p-5 sm:p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await importPosting(text, url.trim());
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <label className="flex flex-col gap-2 text-sm font-medium">
        <span>공고 내용</span>
        <Textarea
          required
          minLength={30}
          maxLength={20000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="max-h-72 min-h-32"
          placeholder="공고문을 그대로 붙여 넣으세요. 회사, 마감일, 지원 자격을 AI가 정리해요."
        />
      </label>
      <label className="flex flex-col gap-2 text-sm font-medium">
        <span>공고 링크 (선택)</span>
        <Input
          type="url"
          pattern="https?://.*"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "정리하는 중" : "공고 등록"}
        </Button>
        {demo.postings.map((p) => (
          <Button key={p.label} variant="outline" onClick={() => setText(p.text)} disabled={busy}>
            {p.label}
          </Button>
        ))}
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          취소
        </Button>
      </div>
    </form>
  );
}

export default function SavedPage() {
  const { me, loadError } = useApp();
  const { plan, syncing, error } = usePlan();
  const prices = new Map(plan?.prices.map((p) => [p.posting_id, p]));
  const [importing, setImporting] = useState(false);
  const [sort, setSort] = useState<Sort>("score");
  const [openId, setOpenId] = useState<string | null>(null);
  // 다른 화면으로 가도 이 화면은 숨은 채 남으므로, 돌아왔을 때 모달이 열려 있지 않게 닫는다
  useEffect(() => () => setOpenId(null), []);

  // 작을수록 먼저. 비교할 값이 없는 공고는 맨 뒤로 보낸다
  const rank = ({ posting, analysis }: SavedPosting) =>
    (sort === "score" ? (typeof analysis?.score === "number" ? -analysis.score : null) : sort === "deadline" ? daysLeft(posting.deadline) : prices.get(posting.id)?.current) ?? Infinity;
  const saved = me?.saved ?? [];
  const active = saved
    .filter((s) => !ended(s))
    .sort((a, b) => Number(urgent(b)) - Number(urgent(a)) || (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
  const done = saved.filter(ended);
  const counting = syncing || (!plan && !error);
  const opened = saved.find((s) => s.posting.id === openId);
  const row = (s: SavedPosting) => (
    <SavedRow key={s.posting.id} item={s} price={prices.get(s.posting.id)} counting={counting && !ended(s)} onOpen={() => setOpenId(s.posting.id)} />
  );
  return (
    <Page
      art={papers}
      title="담은 공고"
      lead="내 스펙과 견줘 무엇을 준비할지 보고, 서류와 면접으로 이어 가세요."
      action={
        !importing && (
          <Button size="lg" variant="light" onClick={() => setImporting(true)} disabled={!me}>
            공고 직접 등록
          </Button>
        )
      }
    >
      {importing && <ImportForm onDone={() => setImporting(false)} />}
      {me && !me.spec && (
        <p className="mb-6">
          <Link href="/spec" className="font-medium text-brand underline underline-offset-4">
            내 스펙을 등록
          </Link>
          하면 공고마다 무엇을 준비해야 하는지 비교해 드려요.
        </p>
      )}
      {me?.storage === "memory" && (
        <p className="mb-6 text-sm text-muted-foreground">
          데이터베이스가 연결되지 않아, 서버를 다시 시작하면 담은 공고와 스펙이 사라져요.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-6 text-sm text-urgent">
          예상 시간을 불러오지 못했어요. {error}
        </p>
      )}
      {!me && !loadError && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {me?.saved.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-muted-foreground">아직 담은 공고가 없어요.</p>
          <Link href="/postings" className="mt-2 inline-block font-medium text-brand underline underline-offset-4">
            공고 보러 가기
          </Link>
        </div>
      )}
      {active.length > 1 && (
        <div role="group" aria-label="정렬" className="mb-4 flex flex-wrap gap-2">
          {SORTS.map(([value, label]) => (
            <Button key={value} size="sm" variant={sort === value ? "light" : "outline"} aria-pressed={sort === value} onClick={() => setSort(value)}>
              {label}
            </Button>
          ))}
        </div>
      )}
      <ul aria-label="진행 중인 공고" className="space-y-3">
        {active.map(row)}
      </ul>
      {done.length > 0 && (
        <details className="mt-8">
          <summary className="w-fit cursor-pointer font-semibold">끝난 공고 {done.length}개</summary>
          <ul aria-label="끝난 공고" className="mt-4 space-y-3">
            {done.map(row)}
          </ul>
        </details>
      )}
      {opened && (
        <PostingDialog key={opened.posting.id} item={opened} price={prices.get(opened.posting.id)} counting={counting && !ended(opened)} onClose={() => setOpenId(null)} />
      )}
    </Page>
  );
}

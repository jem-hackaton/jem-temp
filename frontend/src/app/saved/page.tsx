"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { TimeBar } from "@/components/price";
import { PriceDrops } from "@/components/price-drops";
import { ScoreRing } from "@/components/score-mark";
import { ResultButtons } from "@/components/stages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import demo from "@/lib/demo.json";
import { daysLeft, TYPE_LABELS } from "@/lib/postings";
import { expired, groupOf, GROUPS, needsResult, stageStatus, summarize, type Group } from "@/lib/stages";
import type { Price, SavedPosting, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PostingDialog } from "./posting-dialog";

type Sort = "score" | "deadline" | "hours";
const SORTS: [Sort, string][] = [
  ["score", "점수 높은 순"],
  ["deadline", "마감 빠른 순"],
  ["hours", "시간 적은 순"],
];

/** 마감이 3일 이내면 어떤 정렬에서도 맨 위에 둔다 */
function urgent({ posting }: SavedPosting) {
  const days = daysLeft(posting.deadline);
  return days !== null && days >= 0 && days <= 3;
}

function SavedRow({ item, group, price, counting, onOpen }: { item: SavedPosting; group: Group; price?: Price; counting: boolean; onOpen: () => void }) {
  const { me, analyzing, setResult } = useApp();
  const { posting, rejected, stages } = item;
  const [saving, setSaving] = useState(false);
  const now = stages.findIndex((s) => s.result === null);
  const asks = needsResult(item);
  // 단계를 통째로 보내므로, 저장이 끝나기 전에 또 누르면 앞의 변경을 덮어쓴다
  async function change(next: Stage[]) {
    setSaving(true);
    await setResult(posting.id, { stages: next });
    setSaving(false);
  }
  const analysis = rejected ? null : item.analysis;
  const busy = analyzing.has(posting.id);
  return (
    <li
      className="panel relative grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 p-4 transition-colors hover:border-ring sm:gap-x-6 sm:px-6 lg:grid-cols-[4rem_minmax(0,1fr)_16rem_6rem]"
    >
      {typeof analysis?.score === "number" ? (
        <ScoreRing score={analysis.score} />
      ) : (
        <p className="grid size-16 place-items-center rounded-full border-2 border-dashed border-input text-center text-xs leading-tight text-muted-foreground">
          {rejected ? "불합격" : busy ? "분석 중" : analysis ? "점수 없음" : "분석 전"}
        </p>
      )}
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground sm:text-sm">
          {TYPE_LABELS[posting.type]} <span className="font-semibold text-foreground">{posting.org}</span>
        </p>
        <h2 className="mt-1 leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-xl">
          {/* 줄 전체를 눌러도 열린다 */}
          <button type="button" aria-haspopup="dialog" onClick={onOpen} className="cursor-pointer rounded-3xl text-left outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring">
            {posting.title}
          </button>
        </h2>
        {me?.spec && analysis?.stale && !busy && <p className="mt-1 text-sm text-urgent">스펙이 바뀌어 다시 분석해야 해요.</p>}
      </div>
      <div className={cn(
        "col-span-full flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-2 text-sm",
        asks && "rounded-xl border-t-0 border-l-2 border-urgent bg-urgent/10 px-3 py-1.5",
      )}>
        <p className={cn("font-medium break-keep wrap-anywhere", item.passed && "text-brand", asks && "font-semibold text-urgent", group === "preparing" && !asks && "text-muted-foreground")}>
          {asks ? `${stages[now].name} 결과가 나왔나요?` : group === "preparing" ? `${now + 1}차 ${stages[now].name} 준비 중` : stageStatus(stages)}
        </p>
        {/* 줄 전체를 덮는 버튼보다 위에 둔다 */}
        {now >= 0 && !rejected && (
          <div className={cn("relative z-1", group === "preparing" && !asks && "[&_button]:border-transparent [&_button]:bg-transparent [&_button]:text-muted-foreground [&_button:hover]:bg-muted [&_button:hover]:text-foreground")}>
            <ResultButtons name={posting.org ?? posting.title} stages={stages} index={now} busy={busy || saving} onChange={change} />
          </div>
        )}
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

/** 공고 찾기에서 넘어오면(/saved?posting=...) 그 공고를 바로 연다. 닫은 뒤 다시 열리지 않게 주소에서는 지운다 */
function OpenFromLink({ onOpen }: { onOpen: (id: string) => void }) {
  const id = useSearchParams().get("posting");
  const here = usePathname() === "/saved";
  useEffect(() => {
    if (!id || !here) return;
    onOpen(id);
    window.history.replaceState(null, "", "/saved");
  }, [id, here, onOpen]);
  return null;
}

export default function SavedPage() {
  const { me, loadError } = useApp();
  const { plan, syncing, error, drops, finished, closeDrops, transfer } = usePlan();
  const prices = new Map(plan?.prices.map((p) => [p.posting_id, p]));
  const [importing, setImporting] = useState(false);
  const [sort, setSort] = useState<Sort>("score");
  const [picked, setPicked] = useState<Group | null>(null); // null이면 전체
  const [openId, setOpenId] = useState<string | null>(null);
  // 다른 화면으로 가도 이 화면은 숨은 채 남으므로, 돌아왔을 때 모달이 열려 있지 않게 닫는다
  useEffect(() => () => setOpenId(null), []);

  // 작을수록 먼저. 비교할 값이 없는 공고는 맨 뒤로 보낸다
  const rank = ({ posting, analysis }: SavedPosting) =>
    (sort === "score" ? (typeof analysis?.score === "number" ? -analysis.score : null) : sort === "deadline" ? daysLeft(posting.deadline) : prices.get(posting.id)?.current) ?? Infinity;
  const saved = me?.saved ?? [];
  const submitted = new Set(plan?.cards.filter((c) => c.kind === "submit" && c.status === "done").flatMap((c) => c.posting_ids));
  const groups = new Map(saved.map((s) => [s.posting.id, groupOf(s, submitted.has(s.posting.id))]));
  const count = (g: Group) => saved.filter((s) => groups.get(s.posting.id) === g).length;
  const only = picked && count(picked) ? picked : null; // 고른 상태의 공고가 모두 옮겨 가면 전체로 돌아간다
  const shown = saved
    .filter((s) => !only || groups.get(s.posting.id) === only)
    .sort(
      (a, b) =>
        Number(a.rejected) - Number(b.rejected) || // 불합격한 공고는 늘 맨 뒤
        Number(urgent(b)) - Number(urgent(a)) ||
        (rank(a) === rank(b) ? 0 : rank(a) - rank(b)),
    );
  const results = summarize(saved, submitted);
  const names = new Map(saved.map(({ posting: p }) => [p.id, p.org ?? p.title]));
  const counting = syncing || (!plan && !error);
  const opened = saved.find((s) => s.posting.id === openId);
  const pricing = (s: SavedPosting) => counting && !s.rejected && !expired(s);
  return (
    <Page
      art="papers"
      title="담은 공고"
      lead="내 스펙과 견줘 무엇을 준비할지 보고, 결과가 나오면 합격이나 불합격을 눌러 주세요."
      action={
        !importing && (
          <Button size="lg" variant="light" onClick={() => setImporting(true)} disabled={!me}>
            공고 직접 등록
          </Button>
        )
      }
    >
      <Suspense fallback={null}>
        <OpenFromLink onOpen={setOpenId} />
      </Suspense>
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
          일정을 불러오지 못했어요. {error}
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
      {results.length > 0 && (
        <p aria-label="지원 요약" role="status" className="mb-3 text-sm leading-relaxed break-keep text-muted-foreground">
          {results.join(", ")}
        </p>
      )}
      <div className={saved.length > 0 ? "mb-4 flex flex-col gap-2 border-b pb-3 lg:flex-row lg:items-end lg:justify-between lg:gap-4" : undefined}>
        {saved.length > 0 && (
          <div role="group" aria-label="지원 상태" className="flex flex-wrap gap-1.5">
            {([[null, "전체", saved.length], ...GROUPS.map(([g, label]) => [g, label, count(g)])] as [Group | null, string, number][]).map(([g, label, n]) => (
              <Button key={label} size="sm" variant={only === g ? "light" : "ghost"} className="h-10 px-3" aria-pressed={only === g} disabled={!n} onClick={() => setPicked(g)}>
                {label} {n}
              </Button>
            ))}
          </div>
        )}
        {shown.length > 1 && (
          <div role="group" aria-label="정렬" className="flex flex-wrap gap-1 lg:shrink-0">
            {SORTS.map(([value, label]) => (
              <Button key={value} size="sm" variant="ghost" className={cn("h-10 rounded-lg px-2 text-xs font-normal text-muted-foreground", sort === value && "font-semibold text-foreground underline decoration-brand decoration-2 underline-offset-8")} aria-pressed={sort === value} onClick={() => setSort(value)}>
                {label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <ul aria-label="담은 공고" className="space-y-4">
        {shown.map((s) => (
          <SavedRow key={s.posting.id} item={s} group={groups.get(s.posting.id)!} price={prices.get(s.posting.id)} counting={pricing(s)} onOpen={() => setOpenId(s.posting.id)} />
        ))}
      </ul>
      {opened && (
        <PostingDialog
          key={opened.posting.id}
          item={opened}
          price={prices.get(opened.posting.id)}
          counting={pricing(opened)}
          line={plan?.lines.find((l) => l.posting_id === opened.posting.id)}
          prices={plan?.prices ?? []}
          names={names}
          planBusy={syncing}
          planError={error}
          onTransfer={(to) => void transfer(opened.posting.id, to)}
          onClose={() => setOpenId(null)}
        />
      )}
      <PriceDrops title={finished} drops={drops} names={names} onClose={closeDrops} />
    </Page>
  );
}

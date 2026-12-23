"use client";

import Link from "next/link";
import { useState } from "react";
import papers from "@/art/papers.webp";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { PriceTag } from "@/components/price";
import { RecordForm, resultLabel } from "@/components/record-form";
import { RecyclePanel } from "@/components/recycle-panel";
import { ScoreRing } from "@/components/score-mark";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import demo from "@/lib/demo.json";
import { prepareHref, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { Analysis, Price, Requirement, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_LABELS: Record<Requirement["kind"], string> = {
  required: "필수",
  preferred: "우대",
  certificate: "자격증·어학",
};

function RequirementList({ title, items, empty }: { title: string; items: Requirement[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section className="rounded-2xl bg-tint p-5">
      <h3 className="flex items-baseline justify-between font-bold">
        {title} <span className="text-brand tabular-nums">{items.length}</span>
      </h3>
      {items.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
      <ul className="mt-3 space-y-2">
        {items.map((r, i) => (
          <li key={i}>
            <p className="break-keep">
              {r.text} <span className="text-sm text-muted-foreground">{KIND_LABELS[r.kind]}</span>
            </p>
            {r.evidence.length > 0 && (
              <details className="text-sm text-muted-foreground">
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

function AnalysisView({ analysis }: { analysis: Analysis }) {
  const by = (status: Requirement["status"]) => analysis.requirements.filter((r) => r.status === status);
  const check = by("check");
  return (
    <div className="space-y-5">
      <div className={cn("grid gap-3 md:grid-cols-2", check.length > 0 && "lg:grid-cols-3")}>
        <RequirementList title="준비할 것" items={by("gap")} empty="부족한 요건이 없어요." />
        <RequirementList title="갖춘 것" items={by("met")} empty="아직 확인된 요건이 없어요." />
        <RequirementList title="직접 확인할 것" items={check} />
      </div>
      {(analysis.essay_questions.length > 0 || analysis.schedule.length > 0) && (
        <div className="grid gap-6 text-sm md:grid-cols-2">
          {analysis.essay_questions.length > 0 && (
            <section>
              <h3 className="section-title">자기소개서 문항</h3>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {analysis.essay_questions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ol>
            </section>
          )}
          {analysis.schedule.length > 0 && (
            <section>
              <h3 className="section-title">전형 일정</h3>
              <ul className="mt-2 space-y-1">
                {analysis.schedule.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function SavedItem({ item, price, counting }: { item: SavedPosting; price?: Price; counting: boolean }) {
  const { me, analyze, analyzing, unsave, setResult } = useApp();
  const { posting, rejected } = item;
  const analysis = rejected ? null : item.analysis;
  const [pasting, setPasting] = useState(false);
  const [recording, setRecording] = useState(false);
  const [text, setText] = useState("");
  const busy = analyzing.has(posting.id);
  const needsAnalysis = !!me?.spec && (!analysis || analysis.stale);
  const link = safeUrl(posting.apply_url) ?? safeUrl(posting.url);

  return (
    <li className="panel grid overflow-hidden lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className="flex flex-col justify-between gap-10 bg-[linear-gradient(150deg,rgb(31_91_255/0.2),rgb(31_91_255/0.05)_60%,transparent)] dark:bg-[linear-gradient(150deg,rgb(31_91_255/0.5),rgb(31_91_255/0.08)_60%,transparent)] p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <Dday deadline={posting.deadline} />
          {analysis && analysis.score !== null && <ScoreRing score={analysis.score} />}
        </div>
        <div>
          <p className="text-sm text-foreground/75">
            {TYPE_LABELS[posting.type]} <span className="font-medium text-foreground">{posting.org}</span>
            {(rejected || item.passed || item.record?.result) && (
              <strong className="ml-2 rounded-full bg-paper px-2.5 py-1 text-xs text-ink">{resultLabel(item)}</strong>
            )}
          </p>
          <h2 className="mt-2 text-2xl leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere">{posting.title}</h2>
          {!rejected &&
            (busy || (counting && !price) ? (
              <p role="status" className="mt-6 text-sm text-foreground/75">
                예상 시간을 계산하는 중이에요.
              </p>
            ) : (
              price && (
                <>
                  <PriceTag price={price} name={posting.org ?? posting.title} />
                  {!item.analysis && <p className="mt-2 text-sm text-foreground/75">분석 전이라 기본 준비만 셌어요.</p>}
                </>
              )
            ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-col p-6 sm:p-8">
      {analysis && (
        <p className="mb-6 text-xl leading-snug font-medium tracking-[-0.01em] break-keep sm:text-2xl sm:leading-snug">
          {analysis.summary}
          {analysis.score === null && " 비교할 요건이 적어 점수는 내지 않았어요."}
        </p>
      )}
      {!analysis && !rejected && (
        <p className="mb-6 text-lg break-keep text-foreground/75">
          {me?.spec ? "내 스펙과 비교하면 무엇을 준비할지 알려 드려요." : "자소서와 면접을 이 공고에 맞춰 준비할 수 있어요."}
        </p>
      )}
      {rejected && <RecyclePanel postingId={posting.id} />}
      {analysis && (
        <div>
          {analysis.stale && (
            <p className="mb-4 text-sm text-urgent">분석한 뒤에 스펙이 바뀌었어요. 다시 분석해 주세요.</p>
          )}
          <AnalysisView analysis={analysis} />
        </div>
      )}
      {analysis?.basis === "estimated" && (
        <div className="mt-4 text-sm">
          <p className="inline break-keep text-muted-foreground">
            불러온 공고에 지원 요건이 없어서, 이 직무의 일반적인 요건으로 <strong className="text-foreground">추정</strong>한
            결과예요.
          </p>
          {pasting ? (
            <form
              className="mt-2 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                setPasting(false);
                void analyze(posting.id, text);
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
      )}

      {recording && <RecordForm item={item} onDone={() => setRecording(false)} />}

      <div className="mt-auto pt-6">
      <div className="flex flex-wrap items-center gap-2 border-t pt-6">
        <Link className={cn(buttonVariants({ variant: needsAnalysis || rejected ? "outline" : "default" }))} href={prepareHref(posting.id, "essay")}>
          자소서·면접 준비
        </Link>
        {me?.spec && analysis && (
          <Link className={buttonVariants({ variant: "outline" })} href={`/committee?posting=${encodeURIComponent(posting.id)}`}>
            먼저 떨어져 보기
          </Link>
        )}
        {me?.spec && !rejected && (
          <Button variant={needsAnalysis ? "default" : "outline"} disabled={busy} onClick={() => analyze(posting.id)}>
            {busy ? "분석하는 중" : analysis ? "다시 분석" : "내 스펙과 비교"}
          </Button>
        )}
        {link && (
          <a className={buttonVariants({ variant: "ghost" })} href={link} target="_blank" rel="noreferrer">
            공고 열기
          </a>
        )}
        <div className="flex gap-1 text-muted-foreground sm:ml-auto">
          {!recording && (
            <Button variant="ghost" onClick={() => setRecording(true)} disabled={busy}>
              지원 기록
            </Button>
          )}
          <Button variant="ghost" onClick={() => setResult(posting.id, { rejected: !rejected })} disabled={busy}>
            {rejected ? "불합격 취소" : "불합격"}
          </Button>
          <Button variant="ghost" onClick={() => unsave(posting.id)} disabled={busy}>
            빼기
          </Button>
        </div>
      </div>
      </div>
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
      <ul className="space-y-4">
        {me?.saved.map((s) => (
          <SavedItem key={s.posting.id} item={s} price={prices.get(s.posting.id)} counting={syncing || (!plan && !error)} />
        ))}
      </ul>
    </Page>
  );
}

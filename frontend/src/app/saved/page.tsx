"use client";

import Link from "next/link";
import { useState } from "react";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { PriceTag } from "@/components/price";
import { RecyclePanel } from "@/components/recycle-panel";
import { ScoreMark } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import { usePlan } from "@/hooks/use-plan";
import demo from "@/lib/demo.json";
import { prepareHref, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { Analysis, Price, Requirement, SavedPosting } from "@/lib/types";

const KIND_LABELS: Record<Requirement["kind"], string> = {
  required: "필수",
  preferred: "우대",
  certificate: "자격증·어학",
};

function RequirementList({ title, items, empty }: { title: string; items: Requirement[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section>
      <h3 className="section-title flex items-baseline justify-between border-b pb-3">
        {title} <span className="text-brand">{items.length}</span>
      </h3>
      {items.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
      <ul className="mt-4 space-y-3">
        {items.map((r, i) => (
          <li key={i}>
            <p>
              {r.text} <span className="text-muted-foreground">{KIND_LABELS[r.kind]}</span>
            </p>
            {r.evidence.length > 0 && (
              <details className="text-muted-foreground">
                <summary className="cursor-pointer">근거 보기</summary>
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
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        {analysis.score === null ? (
          <p className="text-sm text-muted-foreground">비교할 요건이 적어 점수는 내지 않았어요.</p>
        ) : (
          <ScoreMark score={analysis.score} small />
        )}
        <p className="min-w-0 flex-1 basis-72 text-xl leading-relaxed break-keep">{analysis.summary}</p>
      </div>
      <div className="grid gap-8 md:grid-cols-3">
        <RequirementList title="준비할 것" items={by("gap")} empty="부족한 요건이 없어요." />
        <RequirementList title="갖춘 것" items={by("met")} empty="아직 확인된 요건이 없어요." />
        <RequirementList title="직접 확인할 것" items={by("check")} />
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
  const [text, setText] = useState("");
  const busy = analyzing.has(posting.id);
  const link = safeUrl(posting.apply_url) ?? safeUrl(posting.url);

  return (
    <li className="panel p-5 sm:p-10">
      <div className="flex gap-3 sm:gap-6">
        <Dday deadline={posting.deadline} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[posting.type]} <span className="text-foreground">{posting.org}</span>
            {item.passed && <strong className="ml-2 rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground">최종 합격</strong>}
            {rejected && <strong className="ml-2 rounded-full bg-secondary px-2.5 py-1 text-xs text-foreground">불합격</strong>}
          </p>
          <h2 className="mt-1.5 text-2xl leading-snug font-bold tracking-tight break-keep sm:text-3xl">{posting.title}</h2>
          {!rejected &&
            (busy || (counting && !price) ? (
              <p role="status" className="mt-6 text-muted-foreground">
                예상 시간을 계산하는 중이에요.
              </p>
            ) : (
              price && (
                <>
                  <PriceTag price={price} name={posting.org ?? posting.title} />
                  {!item.analysis && <p className="mt-2 text-sm text-muted-foreground">분석 전이라 기본 준비만 셌어요.</p>}
                </>
              )
            ))}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {me?.spec && !rejected && (
              <Button
                size="sm"
                variant={analysis && !analysis.stale ? "outline" : "default"}
                disabled={busy}
                onClick={() => analyze(posting.id)}
              >
                {busy ? "분석하는 중" : analysis ? "다시 분석" : "내 스펙과 비교"}
              </Button>
            )}
            <Link className="px-1 text-sm underline underline-offset-4" href={prepareHref(posting.id, "resume")}>
              이력서·자소서·면접 준비
            </Link>
            {link && (
              <a className="px-1 text-sm underline underline-offset-4" href={link} target="_blank" rel="noreferrer">
                공고 열기
              </a>
            )}
            <Button size="sm" variant="ghost" onClick={() => setResult(posting.id, { rejected: !rejected })} disabled={busy}>
              {rejected ? "불합격 취소" : "불합격"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => unsave(posting.id)} disabled={busy}>
              빼기
            </Button>
          </div>
        </div>
      </div>

      {rejected && <RecyclePanel postingId={posting.id} />}
      {analysis && (
        <div className="mt-8 border-t pt-8">
          {analysis.stale && (
            <p className="mb-4 text-sm text-urgent">분석한 뒤에 스펙이 바뀌었어요. 다시 분석해 주세요.</p>
          )}
          <AnalysisView analysis={analysis} />
        </div>
      )}
      {analysis?.basis === "estimated" && (
        <div className="mt-6 text-sm">
          <p className="break-keep text-muted-foreground">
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
            <Button className="mt-2" size="sm" variant="outline" onClick={() => setPasting(true)}>
              공고 원문 붙여 넣기
            </Button>
          )}
        </div>
      )}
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
      className="panel mb-8 space-y-4 p-5 sm:p-10"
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
      title="담은 공고"
      action={
        !importing && (
          <Button size="lg" variant="outline" className="border-transparent" onClick={() => setImporting(true)} disabled={!me}>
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
      <ul className="space-y-6">
        {me?.saved.map((s) => (
          <SavedItem key={s.posting.id} item={s} price={prices.get(s.posting.id)} counting={syncing || (!plan && !error)} />
        ))}
      </ul>
    </Page>
  );
}

"use client";

import { useState } from "react";
import { ScoreMark } from "@/components/score-mark";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import type { Evaluation, Evidence, Writing, WritingRequest } from "@/lib/types";
import { Waiting } from "@/components/waiting";
import { cn } from "@/lib/utils";

const WAITS: Record<WritingRequest["action"], { text: string; note?: string }> = {
  draft: { text: "자소서 초안을 쓰고 있어요.", note: "공고에 맞는 내 경험을 고르고, 적은 사실만으로 써요." },
  evaluate: { text: "글을 평가하고 있어요.", note: "공고의 요건과 비교해 항목마다 점수를 매겨요." },
  improve: { text: "글을 고치고 다시 평가하고 있어요.", note: "10초쯤 걸려요." },
  restore: { text: "개선 전 글로 되돌리고 있어요." },
};

function Score({ evaluation, before }: { evaluation: Evaluation; before?: number }) {
  return (
    <section aria-label="평가">
      <ScoreMark score={evaluation.score} before={before} />
      <ul className="mt-8 space-y-6 text-sm">
        {evaluation.criteria.map((c) => (
          <li key={c.name}>
            <div className="flex items-baseline justify-between text-base font-semibold">
              <span>{c.name}</span>
              <span className="tabular-nums text-brand">{c.score}/25</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-foreground/10">
              <div className="h-full rounded-full bg-ring" style={{ width: `${c.score * 4}%` }} />
            </div>
            <p className="mt-1.5 break-keep text-muted-foreground">{c.reason}</p>
            <p className="mt-0.5 break-keep">{c.suggestion}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EvidenceList({ evidence, text }: { evidence: Evidence[]; text: string }) {
  const kept = evidence.filter((e) => text.includes(e.sentence)); // 직접 고친 문장은 뺀다
  const unproven = kept.filter((e) => e.sources.length === 0);
  const proven = kept.filter((e) => e.sources.length > 0);
  return (
    <div className="space-y-3 text-sm">
      {unproven.length > 0 && (
        <section>
          <h3 className="font-semibold">내 생각과 맞는지 확인할 문장 {unproven.length}개</h3>
          <p className="mt-0.5 text-muted-foreground">스펙에 근거가 없는 문장이에요. 사실과 다르면 고쳐 주세요.</p>
          <ul className="mt-2 space-y-1.5">
            {unproven.map((e, i) => (
              <li key={i} className="border-l-2 border-urgent pl-2 break-keep">
                {e.sentence}
              </li>
            ))}
          </ul>
        </section>
      )}
      {proven.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">스펙에 근거가 있는 문장 {proven.length}개</summary>
          <ul className="mt-2 space-y-2">
            {proven.map((e, i) => (
              <li key={i} className="border-l-2 border-brand pl-2 break-keep">
                {e.sentence}
                <p className="text-muted-foreground">{e.sources.join(" / ")}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** 자소서 문항 하나를 쓰고 평가받는 편집기 */
export function WritingEditor({
  postingId,
  question,
  limit,
  writing,
  onSaved,
}: {
  postingId: string;
  question: string;
  limit: number | null;
  writing: Writing | null;
  onSaved: (w: Writing) => void;
}) {
  const [text, setText] = useState(writing?.text ?? "");
  const [note, setNote] = useState(writing?.note ?? "");
  const [busy, setBusy] = useState<WritingRequest["action"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (action: WritingRequest["action"]) => {
    setBusy(action);
    setError(null);
    try {
      const body: WritingRequest = { question, action, text: action === "draft" ? "" : text, note };
      const w = await request<Writing>("POST", `/api/saved/${encodeURIComponent(postingId)}/documents`, body);
      setText(w.text);
      setNote(w.note);
      onSaved(w);
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(null);
    }
  };

  const evaluation = writing?.evaluation ?? null;
  const edited = !!writing && writing.text !== text;
  const hasText = !!text.trim();

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="panel min-w-0 space-y-5 p-5 sm:p-8">
        {writing?.adapted_from && (
          <p className="text-sm font-medium text-brand">
            {writing.adapted_from}에 쓴 비슷한 답을 이 공고에 맞게 바꿨어요.
          </p>
        )}
        <div className="relative">
          {busy && (
            <div className="absolute inset-0 z-10 grid place-items-center rounded-xl bg-card/90 p-5">
              <Waiting {...WAITS[busy]} />
            </div>
          )}
          <Textarea
            aria-label={question}
            value={text}
            maxLength={10000}
            disabled={!!busy}
            onChange={(e) => setText(e.target.value)}
            placeholder="직접 쓰거나, 초안을 받아 고치세요."
            className="min-h-80 rounded-xl p-5 leading-relaxed sm:p-6 md:text-lg md:leading-relaxed"
          />
          <p
            className={cn(
              "mt-1 text-right text-sm text-muted-foreground tabular-nums",
              limit && text.length > limit && "text-urgent",
            )}
          >
            {text.length.toLocaleString()}
            {limit && ` / ${limit.toLocaleString()}`}자
          </p>
        </div>

        {!!evaluation?.questions.length && (
          <section>
            <h3 className="font-semibold">답해 주면 글이 좋아지는 질문</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm break-keep">
              {evaluation.questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </section>
        )}
        <label className="flex flex-col gap-2">
          <span className="text-sm font-medium">
            {evaluation ? "질문의 답이나 더 넣을 내용" : "이 글에 쓰고 싶은 경험 (선택)"}
          </span>
          <Textarea
            value={note}
            maxLength={3000}
            disabled={!!busy}
            onChange={(e) => setNote(e.target.value)}
            placeholder="있었던 일을 편하게 적으세요. 적은 사실만 글에 넣어요."
            className="min-h-20"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          {!hasText && (
            <Button onClick={() => run("draft")} disabled={!!busy}>
              초안 쓰기
            </Button>
          )}
          {hasText && (
            <>
              <Button
                variant={evaluation && !edited ? "outline" : "default"}
                onClick={() => run("evaluate")}
                disabled={!!busy}
              >
                평가받기
              </Button>
              <Button
                variant={evaluation && !edited ? "default" : "outline"}
                onClick={() => run("improve")}
                disabled={!!busy}
              >
                개선 반영
              </Button>
              {writing?.previous && (
                <Button variant="ghost" onClick={() => run("restore")} disabled={!!busy}>
                  개선 전으로
                </Button>
              )}
              <Button
                variant="ghost"
                onClick={async () => {
                  await navigator.clipboard.writeText(text);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? "복사했어요" : "복사"}
              </Button>
              <Button
                variant="ghost"
                disabled={!!busy}
                onClick={() => {
                  if (window.confirm("지금 글을 지우고 초안을 새로 쓸까요?")) void run("draft");
                }}
              >
                새로 쓰기
              </Button>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-urgent">
            {error}
          </p>
        )}
      </div>

      <aside className="panel space-y-8 p-5 sm:p-8">
        {evaluation ? (
          <div>
            {edited && <p className="mb-2 text-sm text-urgent">글을 고친 뒤에는 다시 평가받아 주세요.</p>}
            <Score evaluation={evaluation} before={writing?.previous?.evaluation?.score} />
          </div>
        ) : (
          <p className="text-sm break-keep text-muted-foreground">
            평가받으면 직무 적합도, 구체성, 공고 키워드, 문장 완성도를 25점씩 채점하고 고칠 점을 알려 드려요.
          </p>
        )}
        {writing && <EvidenceList evidence={writing.evidence} text={text} />}
      </aside>
    </div>
  );
}

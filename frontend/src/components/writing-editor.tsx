"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import type { Evaluation, Evidence, Writing, WritingRequest } from "@/lib/types";
import { cn } from "@/lib/utils";

const BUSY_LABELS: Record<WritingRequest["action"], string> = {
  draft: "내 스펙에서 쓸 내용을 골라 쓰고 있어요.",
  evaluate: "공고와 비교해 채점하고 있어요.",
  improve: "고친 뒤 다시 채점하고 있어요. 10초쯤 걸려요.",
  restore: "되돌리는 중이에요.",
};

function Score({ evaluation, before }: { evaluation: Evaluation; before?: number }) {
  return (
    <section aria-label="평가">
      <p className="crt px-5 py-5 text-base">
        {before !== undefined && <span className="text-2xl text-phosphor/80">{before}점 → </span>}
        <strong className="text-5xl leading-none font-normal sm:text-[4rem]">{evaluation.score}</strong>점
      </p>
      <ul className="mt-6 space-y-5 text-sm">
        {evaluation.criteria.map((c) => (
          <li key={c.name}>
            <div className="flex items-center gap-3 font-semibold">
              <span>{c.name}</span>
              <span aria-hidden className="leader text-phosphor" />
              <span className="font-pixel text-base font-normal text-phosphor">{c.score}/25</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-foreground/10">
              <div className="h-full rounded-full bg-phosphor" style={{ width: `${c.score * 4}%` }} />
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
              <li key={i} className="border-l-2 border-phosphor pl-2 break-keep">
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

/** 이력서나 자소서 문항 하나를 쓰고 평가받는 편집기. question이 null이면 이력서 */
export function WritingEditor({
  postingId,
  question,
  limit,
  writing,
  onSaved,
}: {
  postingId: string;
  question: string | null;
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
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div className="glass space-y-5 p-4 sm:p-8">
        {writing?.adapted_from && (
          <p className="text-sm font-medium text-phosphor">
            {writing.adapted_from}에 쓴 비슷한 답을 이 공고에 맞게 바꿨어요.
          </p>
        )}
        <div>
          <Textarea
            aria-label={question ?? "이력서"}
            value={text}
            maxLength={10000}
            disabled={!!busy}
            onChange={(e) => setText(e.target.value)}
            placeholder={question ? "직접 쓰거나, 초안을 받아 고치세요." : "초안을 받으면 내 스펙을 이 공고에 맞는 순서로 정리해요."}
            className="min-h-72 leading-relaxed md:text-base"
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
        <p role="status" className="min-h-5 text-sm text-muted-foreground">
          {busy && BUSY_LABELS[busy]}
        </p>
        {error && (
          <p role="alert" className="text-sm text-urgent">
            {error}
          </p>
        )}
      </div>

      <aside className="glass space-y-6 p-4 sm:p-6">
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

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import type { ApplyRecord, ApplyStage, SavedPosting } from "@/lib/types";

export const STAGE_LABELS: Record<ApplyStage, string> = {
  document: "서류",
  test: "코딩테스트·필기",
  interview: "면접",
  final: "최종",
};

export function resultLabel({ rejected, passed, record }: SavedPosting): string {
  if (passed) return "최종 합격";
  return [record?.stage && STAGE_LABELS[record.stage], rejected ? "불합격" : "합격"].filter(Boolean).join(" ");
}

const selectClass = "h-11 rounded-xl border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** 실제 지원 결과, 받은 면접 질문, 제출한 자소서를 남긴다 */
export function RecordForm({ item, onDone }: { item: SavedPosting; onDone: () => void }) {
  const { saveRecord } = useApp();
  const { record } = item;
  const [result, setResult] = useState<string>(record?.result ?? (item.rejected ? "failed" : ""));
  const [stage, setStage] = useState<string>(record?.stage ?? "");
  const [questions, setQuestions] = useState(record?.interview_questions.join("\n") ?? "");
  const [essay, setEssay] = useState(record?.essay ?? "");
  const [busy, setBusy] = useState(false);
  const lines = questions.split("\n").map((q) => q.trim()).filter(Boolean);
  const invalid = lines.length > 30 || lines.some((q) => q.length > 500);

  return (
    <form
      aria-label="지원 기록"
      className="mt-6 space-y-4 rounded-2xl bg-tint p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await saveRecord(item.posting.id, {
          result: (result || null) as ApplyRecord["result"],
          stage: (stage || null) as ApplyRecord["stage"],
          interview_questions: lines,
          essay,
        });
        setBusy(false);
        if (ok) onDone();
      }}
    >
      <p className="text-sm break-keep text-muted-foreground">
        기록이 쌓이면 반복해서 부족했던 준비를 일정에서 알려 주고, 받았던 질문은 AI 면접에서 다시 연습할 수 있어요.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-medium">
          <span>결과</span>
          <select aria-label="결과" className={selectClass} value={result} onChange={(e) => setResult(e.target.value)}>
            <option value="">아직 모름</option>
            <option value="passed">합격</option>
            <option value="failed">불합격</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">
          <span>전형</span>
          <select aria-label="전형" className={selectClass} value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">선택 안 함</option>
            {Object.entries(STAGE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-2 text-sm font-medium">
        <span>실제로 받은 면접 질문</span>
        <Textarea value={questions} onChange={(e) => setQuestions(e.target.value)} className="max-h-60" placeholder="한 줄에 하나씩 적으세요." />
      </label>
      {invalid && <p className="text-sm text-urgent">질문은 30개까지, 하나에 500자까지 적을 수 있어요.</p>}
      <label className="flex flex-col gap-2 text-sm font-medium">
        <span>제출한 자기소개서</span>
        <Textarea
          value={essay}
          maxLength={20000}
          onChange={(e) => setEssay(e.target.value)}
          className="max-h-72"
          placeholder="여기서 쓴 자소서는 자동으로 이어지니, 다른 곳에서 써서 낸 글만 붙여 넣으세요."
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || invalid}>
          {busy ? "저장하는 중" : "기록 저장"}
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          취소
        </Button>
      </div>
    </form>
  );
}

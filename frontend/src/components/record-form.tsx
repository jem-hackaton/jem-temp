"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/hooks/use-app";
import type { ApplyStage, SavedPosting } from "@/lib/types";

export const STAGE_LABELS: Record<ApplyStage, string> = {
  document: "서류",
  test: "코딩테스트·필기",
  interview: "면접",
  final: "최종",
};

/** 받은 면접 질문, 제출한 자소서를 남긴다 */
export function RecordForm({ item, onDone }: { item: SavedPosting; onDone: () => void }) {
  const { saveRecord } = useApp();
  const { record } = item;
  const [questions, setQuestions] = useState(record?.interview_questions.join("\n") ?? "");
  const [essay, setEssay] = useState(record?.essay ?? "");
  const [busy, setBusy] = useState(false);
  const lines = questions.split("\n").map((q) => q.trim()).filter(Boolean);
  const invalid = lines.length > 30 || lines.some((q) => q.length > 500);

  return (
    <form
      aria-label="지원 기록"
      className="mt-3 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await saveRecord(item.posting.id, {
          // 결과는 전형 단계에서 적는다. 여기서는 지금 값을 그대로 보낸다
          result: item.rejected ? "failed" : (record?.result ?? null),
          stage: record?.stage ?? null,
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
          닫기
        </Button>
      </div>
    </form>
  );
}

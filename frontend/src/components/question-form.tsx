"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EssayQuestionInput } from "@/lib/types";

/** 자기소개서 문항과 최대 글자 수를 추가하거나 고치는 폼 */
export function QuestionForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: EssayQuestionInput;
  submitLabel: string;
  onSubmit: (q: EssayQuestionInput) => Promise<void>;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial.text);
  const [limit, setLimit] = useState(initial.limit?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="mb-8 space-y-4 rounded-[1.75rem] bg-tint p-5 sm:p-10"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          await onSubmit({ text: text.trim(), limit: limit ? Number(limit) : null });
        } catch (err) {
          setError(err instanceof Error ? err.message : "알 수 없는 오류가 났어요.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">문항</span>
        <Textarea
          value={text}
          maxLength={1000}
          onChange={(e) => setText(e.target.value)}
          placeholder="공고에 적힌 문항을 그대로 붙여 넣으세요."
          className="min-h-20"
        />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium">최대 글자 수 (선택, 공백 포함)</span>
        <Input
          type="number"
          min={1}
          max={10000}
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          placeholder="예: 700"
          className="max-w-40"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !text.trim()}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            취소
          </Button>
        )}
      </div>
    </form>
  );
}

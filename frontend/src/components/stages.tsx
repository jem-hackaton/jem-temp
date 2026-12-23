"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

const RESULTS = [
  { value: "passed", label: "합격" },
  { value: "rejected", label: "불합격" },
] as const;
const MAX = 8;

interface Props {
  name: string; // 회사 이름
  stages: Stage[];
  busy: boolean;
  onChange: (stages: Stage[]) => void;
}

function Editor({ name, stages, busy, onSave, onClose }: Omit<Props, "onChange"> & { onSave: (stages: Stage[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(() => stages.map((s, key) => ({ ...s, key })));
  const names = draft.map((s) => s.name.trim());
  return (
    <form
      className="mt-4 rounded-2xl bg-tint p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(draft.map((s) => ({ name: s.name.trim(), result: s.result })));
      }}
    >
      <ol className="space-y-2">
        {draft.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="w-9 shrink-0 font-semibold tabular-nums">{i + 1}차</span>
            <Input
              aria-label={`${name} ${i + 1}차 이름`}
              value={s.name}
              maxLength={20}
              placeholder="예: 코딩테스트"
              className="max-w-60 bg-card"
              onChange={(e) => setDraft(draft.map((d) => (d.key === s.key ? { ...d, name: e.target.value } : d)))}
            />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`${name} ${i + 1}차 빼기`}
              disabled={draft.length === 1}
              onClick={() => setDraft(draft.filter((d) => d.key !== s.key))}
            >
              빼기
            </Button>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={draft.length >= MAX}
          onClick={() => setDraft([...draft, { name: "", result: null, key: Math.max(...draft.map((d) => d.key)) + 1 }])}
        >
          단계 추가
        </Button>
        <Button type="submit" size="sm" disabled={busy || names.some((n) => !n)}>
          저장
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          취소
        </Button>
      </div>
    </form>
  );
}

/** 한 단계의 합격과 불합격 버튼. 다시 누르면 취소한다 */
export function ResultButtons({ name, stages, index, busy, onChange }: Props & { index: number }) {
  const { name: stage, result } = stages[index];
  return (
    <span className="flex shrink-0 gap-1.5">
      {RESULTS.map(({ value, label }) => (
        <Button
          key={value}
          size="sm"
          className="h-10 min-w-12 px-3 sm:h-9"
          variant={result === value ? "default" : "outline"}
          aria-label={`${name} ${index + 1}차 ${stage} ${label}`}
          aria-pressed={result === value}
          disabled={busy}
          onClick={() => onChange(stages.map((x, n) => (n === index ? { ...x, result: result === value ? null : value } : x)))}
        >
          {label}
        </Button>
      ))}
    </span>
  );
}

/** 1차, 2차, n차 전형 결과. 앞 단계에 합격해야 다음 단계의 버튼이 나온다 */
export function Stages({ name, stages, busy, onChange }: Props) {
  const [editing, setEditing] = useState(false);
  const reached = stages.findIndex((s) => s.result !== "passed");
  if (editing)
    return (
      <Editor
        name={name}
        stages={stages}
        busy={busy}
        onClose={() => setEditing(false)}
        onSave={(next) => {
          onChange(next);
          setEditing(false);
        }}
      />
    );
  return (
    <div className="mt-3 min-w-0">
      <ol aria-label={`${name} 전형`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stages.map((s, i) => {
          const open = reached < 0 || i <= reached;
          return (
            <li
              key={i}
              className={cn(
                "relative flex min-w-0 items-center justify-between gap-2 rounded-2xl border p-3 max-sm:not-last:after:absolute max-sm:not-last:after:top-full max-sm:not-last:after:left-7 max-sm:not-last:after:h-3 max-sm:not-last:after:border-l sm:flex-col sm:items-start sm:gap-3",
                open ? "bg-card" : "border-dashed text-muted-foreground",
                s.result === "passed" && "border-primary/40 bg-tint",
                s.result === "rejected" && "border-urgent/40",
              )}
            >
              <span className="flex min-w-0 items-center gap-2 text-sm break-keep wrap-anywhere">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-tint text-xs font-semibold tabular-nums", s.result === "passed" && "bg-primary text-primary-foreground", s.result === "rejected" && "text-urgent")}>{i + 1}차</span> {s.name}
              </span>
              {open ? (
                <ResultButtons name={name} stages={stages} index={i} busy={busy} onChange={onChange} />
              ) : (
                <span className="text-sm">대기</span>
              )}
            </li>
          );
        })}
      </ol>
      <Button size="sm" variant="ghost" className="mt-2 h-10 text-muted-foreground" aria-label={`${name} 단계 고치기`} disabled={busy} onClick={() => setEditing(true)}>
        단계 고치기
      </Button>
    </div>
  );
}

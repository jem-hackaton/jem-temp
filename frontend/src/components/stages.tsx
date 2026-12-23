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

/** 지금 상태를 한 줄로: 몇 차에서 결과를 기다리는지, 붙었는지, 떨어졌는지 */
export function stageStatus(stages: Stage[]): string {
  const lost = stages.findIndex((s) => s.result === "rejected");
  if (lost >= 0) return `${lost + 1}차 ${stages[lost].name} 불합격`;
  const now = stages.findIndex((s) => s.result === null);
  return now < 0 ? "최종 합격" : `${now + 1}차 ${stages[now].name} 결과 대기`;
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
    <div className="mt-3 flex flex-wrap items-stretch gap-2">
      <ol aria-label={`${name} 전형`} className="flex flex-wrap gap-2 max-sm:w-full max-sm:flex-col">
        {stages.map((s, i) => {
          const open = reached < 0 || i <= reached;
          return (
            <li
              key={i}
              className={cn(
                "flex min-h-12 items-center justify-between gap-3 rounded-2xl border px-4 py-1.5",
                open ? "bg-card" : "border-dashed text-muted-foreground",
                s.result === "passed" && "border-primary bg-tint",
              )}
            >
              <span className="break-keep">
                <span className="font-semibold tabular-nums">{i + 1}차</span> {s.name}
              </span>
              {open ? (
                <span className="flex shrink-0 gap-1">
                  {RESULTS.map(({ value, label }) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={s.result === value ? "default" : "outline"}
                      aria-label={`${name} ${i + 1}차 ${s.name} ${label}`}
                      aria-pressed={s.result === value}
                      disabled={busy}
                      onClick={() => onChange(stages.map((x, n) => (n === i ? { ...x, result: s.result === value ? null : value } : x)))}
                    >
                      {label}
                    </Button>
                  ))}
                </span>
              ) : (
                <span className="text-sm">대기</span>
              )}
            </li>
          );
        })}
      </ol>
      <Button size="sm" variant="ghost" className="self-center" aria-label={`${name} 단계 고치기`} disabled={busy} onClick={() => setEditing(true)}>
        단계 고치기
      </Button>
    </div>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PlanCard } from "@/lib/types";

export type CardChange = { hours?: number | null; actual_hours?: number };

function HoursForm({ label, initial, max, cancel, onSave, onCancel }: {
  label: string;
  initial: number | "";
  max: number;
  cancel: string;
  onSave: (hours: number) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(String(initial));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(Number(value));
  };
  return (
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-center gap-1.5">
      <Input type="number" required min={1} max={max} step={1} aria-label={label} value={value} onChange={(e) => setValue(e.target.value)} className="h-8 w-20" />
      <span className="text-xs">시간</span>
      <Button type="submit" size="sm">
        저장
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
        {cancel}
      </Button>
    </form>
  );
}

/** 남은 카드의 예상 시간(범위)을 보여 주고 직접 고친다 */
export function EstimateHours({ card, kind, onChange }: { card: PlanCard; kind: string; onChange: (change: CardChange) => void }) {
  const [editing, setEditing] = useState(false);
  const ranged = card.low !== undefined && card.high !== undefined && card.low < card.high;
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-label={`${card.title} 예상 시간 고치기`}
        aria-expanded={editing}
        onClick={() => setEditing(!editing)}
        className="cursor-pointer rounded-full bg-tint px-2.5 py-1 font-medium"
      >
        {kind} {card.hours}시간 <span aria-hidden>✎</span>
      </button>
      {ranged && <span className="ml-2 text-muted-foreground tabular-nums">{card.low}~{card.high}시간 예상</span>}
      {card.edited && <span className="ml-2 text-muted-foreground">직접 고침</span>}
      {editing && (
        <>
          <HoursForm
            label="예상 시간"
            initial={card.hours}
            max={100}
            cancel="닫기"
            onSave={(hours) => {
              onChange({ hours });
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
          {card.base_hours !== undefined && (
            <p className="mt-1 text-muted-foreground">
              처음 잡은 예상 시간 {card.base_hours}시간
              {card.edited && (
                <button type="button" className="ml-2 cursor-pointer font-medium text-brand underline" onClick={() => onChange({ hours: null })}>
                  처음 값으로
                </button>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}

/** 끝낸 카드에 실제로 걸린 시간을 적는다. 안 적어도 된다 */
export function ActualHours({ card, asking, onChange, onClose }: { card: PlanCard; asking: boolean; onChange: (change: CardChange) => void; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    onClose();
  };
  if (!asking && !open)
    return (
      <button type="button" aria-label={`${card.title} 실제 시간 적기`} className="mt-2 cursor-pointer text-xs font-medium text-brand underline underline-offset-4" onClick={() => setOpen(true)}>
        {card.actual_hours ? `실제 ${card.actual_hours}시간 걸림` : "실제 시간 적기"}
      </button>
    );
  return (
    <div className="mt-3 rounded-xl bg-tint p-3">
      <p className="text-sm font-semibold">실제 몇 시간 걸렸나요?</p>
      <HoursForm
        label="실제 걸린 시간"
        initial={card.actual_hours ?? ""}
        max={200}
        cancel="건너뛰기"
        onSave={(actual_hours) => {
          onChange({ actual_hours });
          close();
        }}
        onCancel={close}
      />
    </div>
  );
}

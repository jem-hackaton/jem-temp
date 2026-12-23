"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PortfolioUpload } from "@/components/portfolio";
import { SiteIcon, withScheme } from "@/components/site-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import demo from "@/lib/demo.json";
import {
  emptyRow,
  EMPTY_SPEC,
  MILITARY,
  PERSONAL,
  ROLES,
  SERVED,
  STEPS,
  type Field,
  type Row,
  type RowKey,
  type RowSection,
} from "@/lib/spec-fields";
import type { Portfolio, Spec } from "@/lib/types";
import { cn } from "@/lib/utils";

const ROW_SECTIONS = STEPS.flatMap((s) => s.rows);
const HIGH_SCHOOL = ROW_SECTIONS.find((s) => s.key === "high_schools")!;

/** 입력하는 동안의 스펙. 기술은 쉼표로 구분한 글, 링크와 여러 개짜리 항목은 빈 칸도 들고 있는다 */
type Draft = Omit<Spec, RowKey | "skills" | "military"> & { rows: Record<RowKey, Row[]>; skills: string; military: Row };

function toDraft(spec: Spec): Draft {
  const rows = Object.fromEntries(ROW_SECTIONS.map((s) => [s.key, spec[s.key] as Row[]])) as Record<RowKey, Row[]>;
  // 고등학교는 처음부터 한 칸을 보여 준다. 비워 두면 저장할 때 빠진다
  if (rows.high_schools.length === 0) rows.high_schools = [emptyRow(HIGH_SCHOOL)];
  return {
    ...spec,
    rows,
    skills: spec.skills.join(", "),
    links: spec.links.length ? spec.links : [""],
    military: spec.military ?? { status: null, start: null, end: null },
  };
}

const unique = (items: string[]) => [...new Set(items.map((s) => s.trim()).filter(Boolean))];
const trimmed = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v?.trim() || null]));

function toSpec({ rows, skills, links, military, ...rest }: Draft): Spec {
  const served = SERVED.includes(military.status ?? "");
  return {
    ...rest,
    ...trimmed(Object.fromEntries(PERSONAL.map((f) => [f.key, rest[f.key as keyof typeof rest] as string | null]))),
    ...Object.fromEntries(ROW_SECTIONS.map((s) => [s.key, rows[s.key].map(trimmed).filter((r) => Object.values(r).some(Boolean))])),
    military: military.status
      ? { status: military.status, start: served ? military.start : null, end: served ? military.end : null }
      : null,
    skills: unique(skills.split(",")),
    links: unique(links).map(withScheme),
  } as Spec;
}

const control =
  "h-10 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";

function FieldInput({ field, row, onChange }: { field: Field; row: Row; onChange: (value: string | null) => void }) {
  const value = row[field.key] ?? "";
  const shared = {
    value,
    placeholder: field.example && `예: ${field.example}`,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange(e.target.value || null),
  };
  return (
    <label className={cn("flex flex-col justify-end gap-2 text-sm", field.type === "long" && "sm:col-span-full")}>
      <span className="font-medium">{field.label}</span>
      {field.options ? (
        <select className={control} value={value} onChange={shared.onChange}>
          <option value="">선택 안 함</option>
          {field.options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : field.type === "long" ? (
        <Textarea {...shared} />
      ) : (
        <Input
          {...shared}
          type={field.type ?? "text"}
          min={(field.after && row[field.after]) || undefined}
          // 달력이 없는 브라우저에서는 글자로 적는다
          {...(field.type === "month" && { placeholder: "예: 2026-03", pattern: "\\d{4}-(0[1-9]|1[0-2])", title: "2026-03처럼 적어 주세요" })}
        />
      )}
    </label>
  );
}

const Grid = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t pt-7 first:border-t-0 first:pt-0">
      <h3 className="text-lg font-bold">{title}</h3>
      {note && <p className="mt-1 text-sm break-keep text-muted-foreground">{note}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function RowsEditor({ section, rows, onChange }: { section: RowSection; rows: Row[]; onChange: (rows: Row[]) => void }) {
  return (
    <Group title={section.title}>
      {rows.map((row, i) => (
        <fieldset key={i} aria-label={`${section.item} ${i + 1}`} className="space-y-4 rounded-2xl bg-tint p-5">
          <Grid>
            {section.fields.map((f) => (
              <FieldInput key={f.key} field={f} row={row} onChange={(v) => onChange(rows.map((r, n) => (n === i ? { ...r, [f.key]: v } : r)))} />
            ))}
          </Grid>
          <Button variant="ghost" size="sm" aria-label={`${section.item} ${i + 1} 삭제`} onClick={() => onChange(rows.filter((_, n) => n !== i))}>
            삭제
          </Button>
        </fieldset>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...rows, emptyRow(section)])}>
        {section.item} 추가
      </Button>
    </Group>
  );
}

function Roles({ value, onChange }: { value: string[]; onChange: (roles: string[]) => void }) {
  const [custom, setCustom] = useState("");
  const add = () => {
    onChange(unique([...value, custom]));
    setCustom("");
  };
  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {unique([...ROLES, ...value]).map((role) => {
          const on = value.includes(role);
          return (
            <li key={role}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? value.filter((r) => r !== role) : [...value, role])}
                className={cn(
                  "h-10 rounded-full border border-input bg-white/75 dark:border-foreground/12 dark:bg-foreground/5 px-4 text-sm font-semibold outline-none hover:bg-accent dark:hover:bg-foreground/12 focus-visible:ring-3 focus-visible:ring-ring",
                  on && "border-transparent bg-paper text-ink hover:bg-paper dark:border-transparent dark:bg-paper dark:hover:bg-paper not-dark:bg-primary not-dark:text-white not-dark:hover:bg-primary",
                )}
              >
                {role}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex max-w-md gap-2">
        <Input
          aria-label="희망 직무 직접 입력"
          value={custom}
          placeholder="목록에 없으면 직접 적어 주세요"
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault(); // 폼이 넘어가지 않게
            add();
          }}
        />
        <Button variant="outline" disabled={!custom.trim()} onClick={add}>
          직무 추가
        </Button>
      </div>
    </>
  );
}

function Links({ value, onChange }: { value: string[]; onChange: (links: string[]) => void }) {
  return (
    <>
      <ul className="space-y-2">
        {value.map((url, i) => (
          <li key={i} className="flex items-center gap-3">
            <SiteIcon url={url} />
            <Input
              aria-label={`링크 ${i + 1}`}
              inputMode="url"
              value={url}
              placeholder="예: github.com/내아이디"
              onChange={(e) => onChange(value.map((x, n) => (n === i ? e.target.value : x)))}
            />
            <Button variant="ghost" size="icon-lg" aria-label={`링크 ${i + 1} 삭제`} onClick={() => onChange(value.filter((_, n) => n !== i))}>
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="sm" onClick={() => onChange([...value, ""])}>
        링크 추가
      </Button>
    </>
  );
}

/** 단계별 입력. 단계를 옮길 때마다 저장한다. 포트폴리오 파일만 고르는 즉시 올라간다 */
export function SpecForm({
  saved,
  portfolio,
  onSave,
  onFinish,
  onCancel,
}: {
  saved: Spec | null;
  portfolio: Portfolio | null;
  onSave: (spec: Spec) => Promise<boolean>;
  onFinish: () => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(saved ?? EMPTY_SPEC));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const last = useRef(saved && JSON.stringify(toSpec(toDraft(saved)))); // 마지막으로 저장한 내용
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "start" });
  }, [step]);

  /** 저장하고 next 단계로 간다. null이면 마친다 */
  async function go(next: number | null) {
    if (busy || !form.current?.reportValidity()) return;
    const spec = toSpec(draft);
    const text = JSON.stringify(spec);
    if (text !== last.current) {
      setBusy(true);
      const ok = await onSave(spec);
      setBusy(false);
      if (!ok) return;
      last.current = text;
    }
    if (next === null) onFinish();
    else setStep(next);
  }

  const { title, rows } = STEPS[step];
  const isLast = step === STEPS.length - 1;
  return (
    <form
      ref={form}
      className="scroll-mt-32 md:scroll-mt-20"
      onSubmit={(e) => {
        e.preventDefault();
        go(isLast ? null : step + 1);
      }}
    >
      <nav aria-label="스펙 입력 단계" className="mb-4">
        <ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                aria-current={i === step ? "step" : undefined}
                onClick={() => i !== step && go(i)}
                className={cn(
                  "glass flex h-full w-full items-center gap-2.5 rounded-2xl px-4 py-3 text-left text-sm font-semibold break-keep outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring",
                  i === step && "border-transparent bg-paper text-ink not-dark:bg-primary not-dark:text-white",
                )}
              >
                <span className={cn("tabular-nums", i === step ? "text-primary not-dark:text-white" : "text-brand")}>{i + 1}</span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="panel p-5 sm:p-8">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <h2 ref={heading} tabIndex={-1} className="section-title outline-none">
            {title}
          </h2>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setDraft(toDraft(demo.spec as Spec))}>
              예시로 채우기
            </Button>
            {onCancel && (
              <Button variant="ghost" size="sm" onClick={onCancel}>
                저장하지 않고 닫기
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-8">
          {step === 0 && (
            <>
              <Group title="기본 정보" note="모든 칸은 비워 둘 수 있어요. 기본 정보와 병역사항은 내 계정에 저장만 하고 AI에 보내지 않아요.">
                <Grid>
                  {PERSONAL.map((f) => (
                    <FieldInput key={f.key} field={f} row={draft as unknown as Row} onChange={(v) => set({ [f.key]: v })} />
                  ))}
                </Grid>
              </Group>
              <Group title="병역사항">
                <Grid>
                  {(SERVED.includes(draft.military.status ?? "") ? MILITARY : MILITARY.slice(0, 1)).map((f) => (
                    <FieldInput key={f.key} field={f} row={draft.military} onChange={(v) => set({ military: { ...draft.military, [f.key]: v } })} />
                  ))}
                </Grid>
              </Group>
              <Group title="희망 직무" note="여러 개 고를 수 있어요. 고른 직무와 겹치는 공고를 먼저 보여 드려요.">
                <Roles value={draft.desired_roles} onChange={(desired_roles) => set({ desired_roles })} />
              </Group>
            </>
          )}
          {rows.map((s) => (
            <RowsEditor key={s.key} section={s} rows={draft.rows[s.key]} onChange={(r) => set({ rows: { ...draft.rows, [s.key]: r } })} />
          ))}
          {isLast && (
            <>
              <Group title="기술스택">
                <label className="flex flex-col gap-2 text-sm">
                  <span className="font-medium">기술 (쉼표로 구분)</span>
                  <Input value={draft.skills} onChange={(e) => set({ skills: e.target.value })} placeholder="예: Java, Spring Boot, MySQL, Git" />
                </label>
              </Group>
              <Group title="링크" note="깃허브, 기술블로그 같은 주소를 적으면 아이콘으로 알아보기 쉽게 보여 드려요.">
                <Links value={draft.links} onChange={(links) => set({ links })} />
              </Group>
              <Group title="포트폴리오">
                <PortfolioUpload file={portfolio} />
              </Group>
            </>
          )}
        </div>

        <div className="mt-9 flex flex-wrap items-center gap-2 border-t pt-6">
          {step > 0 && (
            <Button variant="ghost" size="lg" disabled={busy} onClick={() => go(step - 1)}>
              이전
            </Button>
          )}
          <span className="grow" />
          {!isLast && (
            <Button variant="outline" size="lg" disabled={busy} onClick={() => go(null)}>
              저장하고 마치기
            </Button>
          )}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "저장하는 중" : isLast ? "저장하고 마치기" : "다음"}
          </Button>
        </div>
      </div>
    </form>
  );
}

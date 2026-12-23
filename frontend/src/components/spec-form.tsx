"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Project, Spec } from "@/lib/types";

const split = (text: string, by: RegExp) =>
  text
    .split(by)
    .map((s) => s.trim())
    .filter(Boolean);

type ProjectDraft = { id: number; name: string; role: string; stack: string; outcomes: string };
const toDraft = (p: Project, id: number): ProjectDraft => ({
  id,
  name: p.name,
  role: p.role ?? "",
  stack: p.stack.join(", "),
  outcomes: p.outcomes.join("\n"),
});

const TEXT_FIELDS = [
  ["name", "이름"],
  ["school", "학교"],
  ["major", "전공"],
  ["grade", "학년"],
  ["gpa", "학점"],
] as const;
const COMMA_FIELDS = [
  ["desired_roles", "희망 직무 (쉼표로 구분)"],
  ["skills", "기술 (쉼표로 구분)"],
] as const;
const LINE_FIELDS = [
  ["experiences", "경력과 활동"],
  ["certificates", "자격증"],
  ["awards", "수상"],
  ["languages", "어학"],
  ["links", "링크"],
] as const;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

export function SpecForm({ initial, onSave }: { initial: Spec; onSave: (spec: Spec) => Promise<void> }) {
  const [projects, setProjects] = useState(() => initial.projects.map(toDraft));
  const [nextId, setNextId] = useState(initial.projects.length);
  const [busy, setBusy] = useState(false);

  const edit = (id: number, patch: Partial<ProjectDraft>) =>
    setProjects((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (k: string) => String(form.get(k) ?? "").trim();
    const next: Spec = { ...initial };
    for (const [k] of TEXT_FIELDS) next[k] = text(k) || null;
    for (const [k] of COMMA_FIELDS) next[k] = split(text(k), /,/);
    for (const [k] of LINE_FIELDS) next[k] = split(text(k), /\n/);
    next.projects = projects
      .filter((p) => p.name.trim())
      .map((p) => ({
        name: p.name.trim(),
        role: p.role.trim() || null,
        stack: split(p.stack, /,/),
        outcomes: split(p.outcomes, /\n/),
      }));
    setBusy(true);
    await onSave(next);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-6">
      <div className="grid gap-4 *:sm:col-span-2 *:nth-[n+4]:sm:col-span-3 sm:grid-cols-6">
        {TEXT_FIELDS.map(([k, label]) => (
          <Field key={k} label={label}>
            <Input name={k} defaultValue={initial[k] ?? ""} />
          </Field>
        ))}
      </div>
      {COMMA_FIELDS.map(([k, label]) => (
        <Field key={k} label={label}>
          <Input name={k} defaultValue={initial[k].join(", ")} />
        </Field>
      ))}

      <fieldset className="space-y-4">
        <legend className="mb-3 font-bold">프로젝트</legend>
        {projects.map((p) => (
          <div key={p.id} className="space-y-3 rounded-2xl bg-tint p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="프로젝트 이름">
                <Input value={p.name} onChange={(e) => edit(p.id, { name: e.target.value })} />
              </Field>
              <Field label="맡은 역할">
                <Input value={p.role} onChange={(e) => edit(p.id, { role: e.target.value })} />
              </Field>
            </div>
            <Field label="사용 기술 (쉼표로 구분)">
              <Input value={p.stack} onChange={(e) => edit(p.id, { stack: e.target.value })} />
            </Field>
            <Field label="성과 (한 줄에 하나)">
              <Textarea value={p.outcomes} onChange={(e) => edit(p.id, { outcomes: e.target.value })} />
            </Field>
            <Button variant="ghost" size="sm" onClick={() => setProjects((ps) => ps.filter((x) => x.id !== p.id))}>
              이 프로젝트 삭제
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setProjects((ps) => [...ps, { id: nextId, name: "", role: "", stack: "", outcomes: "" }]);
            setNextId(nextId + 1);
          }}
        >
          프로젝트 추가
        </Button>
      </fieldset>

      <div className="grid gap-4 *:last:sm:col-span-2 sm:grid-cols-2">
        {LINE_FIELDS.map(([k, label]) => (
          <Field key={k} label={`${label} (한 줄에 하나)`}>
            <Textarea name={k} defaultValue={initial[k].join("\n")} />
          </Field>
        ))}
      </div>
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "저장하는 중" : "스펙 저장"}
      </Button>
    </form>
  );
}

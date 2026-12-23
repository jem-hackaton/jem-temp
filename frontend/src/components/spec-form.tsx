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
  ["name", "이름", "김세종"],
  ["school", "학교", "세종대"],
  ["major", "전공", "컴퓨터공학과"],
  ["grade", "학년", "3학년"],
  ["gpa", "학점", "3.62/4.5"],
] as const;
const COMMA_FIELDS = [
  ["desired_roles", "희망 직무 (쉼표로 구분)", "백엔드 개발자, 데이터 엔지니어"],
  ["skills", "기술 (쉼표로 구분)", "Java, Spring Boot, MySQL, Git"],
] as const;
const EMPTY_SPEC: Spec = {
  name: null,
  school: null,
  major: null,
  grade: null,
  gpa: null,
  desired_roles: [],
  skills: [],
  projects: [],
  experiences: [],
  certificates: [],
  awards: [],
  languages: [],
  links: [],
};
const EMPTY_PROJECT: Project = { name: "", role: null, stack: [], outcomes: [] };
const LINE_FIELDS = [
  ["experiences", "경력과 활동", "교내 알고리즘 동아리 1년"],
  ["certificates", "자격증", "SQLD"],
  ["awards", "수상", "교내 해커톤 장려상 (2025)"],
  ["languages", "어학", "TOEIC 815"],
  ["links", "링크", "https://github.com/내아이디"],
] as const;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

export function SpecForm({ saved, onSave }: { saved: Spec | null; onSave: (spec: Spec) => Promise<void> }) {
  const initial = saved ?? EMPTY_SPEC;
  // 프로젝트가 없으면 빈 칸 하나를 보여 준다. 이름이 비어 있으면 저장할 때 빠진다
  const [projects, setProjects] = useState(() =>
    (initial.projects.length ? initial.projects : [EMPTY_PROJECT]).map(toDraft),
  );
  const [nextId, setNextId] = useState(projects.length);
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
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-4 *:sm:col-span-2 *:nth-[n+4]:sm:col-span-3 sm:grid-cols-6">
        {TEXT_FIELDS.map(([k, label, example]) => (
          <Field key={k} label={label}>
            <Input name={k} defaultValue={initial[k] ?? ""} placeholder={`예: ${example}`} />
          </Field>
        ))}
      </div>
      {COMMA_FIELDS.map(([k, label, example]) => (
        <Field key={k} label={label}>
          <Input name={k} defaultValue={initial[k].join(", ")} placeholder={`예: ${example}`} />
        </Field>
      ))}

      <fieldset className="space-y-4">
        <legend className="mb-3 font-bold">프로젝트</legend>
        {projects.map((p) => (
          <div key={p.id} className="space-y-3 rounded-2xl bg-tint p-5 sm:p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="프로젝트 이름">
                <Input
                  required={!!(p.role + p.stack + p.outcomes).trim()}
                  value={p.name}
                  onChange={(e) => edit(p.id, { name: e.target.value })}
                  placeholder="예: 학식 알리미"
                />
              </Field>
              <Field label="맡은 역할">
                <Input value={p.role} onChange={(e) => edit(p.id, { role: e.target.value })} placeholder="예: 백엔드" />
              </Field>
            </div>
            <Field label="사용 기술 (쉼표로 구분)">
              <Input
                value={p.stack}
                onChange={(e) => edit(p.id, { stack: e.target.value })}
                placeholder="예: Spring Boot, MySQL, Redis"
              />
            </Field>
            <Field label="성과 (한 줄에 하나)">
              <Textarea
                value={p.outcomes}
                onChange={(e) => edit(p.id, { outcomes: e.target.value })}
                placeholder="예: 메뉴 조회 응답 시간을 800ms에서 120ms로 개선"
              />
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
        {LINE_FIELDS.map(([k, label, example]) => (
          <Field key={k} label={`${label} (한 줄에 하나)`}>
            <Textarea name={k} defaultValue={initial[k].join("\n")} placeholder={`예: ${example}`} />
          </Field>
        ))}
      </div>
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? "저장하는 중" : "스펙 저장"}
      </Button>
    </form>
  );
}

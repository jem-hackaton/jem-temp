"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { request } from "@/lib/api";
import type { CrewInvite, CrewView } from "@/lib/types";
import { InviteActions, Ticket } from "./ticket";
import styles from "./crew.module.css";

const FIRST_SHARE = "처음에는 이름과 진행률만 보여요. 공고, 스펙, 자소서는 직접 켜야 보여요.";
const message = (e: unknown) => e instanceof Error ? e.message : "초대를 확인하지 못했어요. 다시 시도해 주세요.";

export function EntryFrame({ title, lead, children }: { title: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <main className={`${styles.entry} rise`}>
      <header className={styles.heading}>
        <h1 ref={heading} tabIndex={-1} className="text-3xl leading-tight font-bold tracking-tight break-keep sm:text-4xl lg:text-5xl">{title}</h1>
        {lead && <div className="mt-4 break-keep text-muted-foreground">{lead}</div>}
      </header>
      {children}
    </main>
  );
}

function EntryArt({ ticket = false }: { ticket?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 320 160" className={styles.illustration} fill="none">
      <ellipse cx="160" cy="139" rx="114" ry="13" fill="var(--tint)" />
      {ticket ? (
        <g transform="rotate(-9 160 80)">
          <rect x="44" y="26" width="232" height="110" rx="16" fill="var(--paper)" stroke="var(--primary)" strokeWidth="2" />
          <path d="M210 29v104" stroke="var(--primary)" strokeDasharray="5 6" />
          <path d="M65 53h76m-76 15h48" stroke="var(--primary)" strokeWidth="5" strokeLinecap="round" />
          <path d="M66 105h112" stroke="var(--primary)" strokeWidth="2" />
          {[225, 232, 240, 246, 255].map((x) => <path key={x} d={`M${x} 52v55`} stroke="var(--primary)" strokeWidth={x % 2 ? 3 : 2} />)}
          <circle cx="210" cy="26" r="7" fill="var(--panel-from)" /><circle cx="210" cy="136" r="7" fill="var(--panel-from)" />
        </g>
      ) : (
        <>
          <path d="m81 145 28-35m130 35-28-35M87 137h145M97 125h125" stroke="var(--primary)" strokeWidth="2" />
          <path d="M112 108V49q0-29 48-29t48 29v59q0 19-18 19h-60q-18 0-18-19Z" fill="var(--primary)" />
          <rect x="124" y="44" width="72" height="39" rx="10" fill="var(--paper)" />
          <path d="M160 45v36" stroke="var(--primary)" strokeWidth="3" />
          <path d="M143 31h34" stroke="var(--paper)" strokeWidth="3" strokeLinecap="round" />
          <circle cx="133" cy="104" r="6" fill="var(--paper)" /><circle cx="187" cy="104" r="6" fill="var(--paper)" />
          <path d="M150 111h20" stroke="var(--paper)" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

function NameField({ label, value, max, onChange }: { label: string; value: string; max: number; onChange: (v: string) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-2">
      <span className="flex justify-between gap-3 text-sm font-semibold"><span>{label}</span><span aria-hidden className="font-normal text-muted-foreground">최대 {max}자</span></span>
      <Input className="h-12 text-base" required maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </label>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return <Button type="button" size="lg" variant="ghost" onClick={onClick}>← 뒤로 가기</Button>;
}

function CreateForm({ busy, error, onBack, onCreate }: { busy: boolean; error: string | null; onBack: () => void; onCreate: (name: string, member: string) => void }) {
  const [name, setName] = useState("");
  const [member, setMember] = useState("");
  return (
    <EntryFrame title="크루 만들기" lead="함께 준비할 크루에 이름을 붙여 주세요.">
      <div className="mb-3"><Back onClick={onBack} /></div>
      <div className={styles.formGrid}>
        <Ticket name={name} member={member} />
        <form className="panel space-y-5 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); onCreate(name.trim(), member.trim()); }}>
          <NameField label="크루 이름" value={name} max={20} onChange={setName} />
          <NameField label="크루에서 쓸 내 이름" value={member} max={10} onChange={setMember} />
          <p className="text-sm leading-relaxed break-keep text-muted-foreground">{FIRST_SHARE}</p>
          {error && <p role="alert" className="break-keep text-urgent">{error}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy || !name.trim() || !member.trim()}>크루 만들기</Button>
        </form>
      </div>
    </EntryFrame>
  );
}

export function Created({ crew, onEnter }: { crew: CrewView; onEnter: () => void }) {
  return (
    <EntryFrame title="크루가 만들어졌어요" lead="승차권을 보내 함께할 친구를 초대해 보세요.">
      <div className="mx-auto max-w-xl space-y-6">
        <Ticket name={crew.name} code={crew.code} member={crew.members.find((m) => m.me)?.name ?? ""} />
        <div className="text-center"><p className="text-sm text-muted-foreground">초대 코드</p><p className="mt-1 font-mono text-4xl font-bold tracking-[.18em] text-brand sm:text-5xl">{crew.code}</p></div>
        <InviteActions name={crew.name} code={crew.code} member={crew.members.find((m) => m.me)?.name ?? ""} />
        <Button size="lg" className="w-full" onClick={onEnter}>크루로 들어가기</Button>
      </div>
    </EntryFrame>
  );
}

function normalizeCode(value: string) {
  const query = value.indexOf("?");
  const invite = query >= 0 ? new URLSearchParams(value.slice(query + 1).split("#")[0]).get("invite") : null;
  return (invite ?? value).toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, "").slice(0, 6);
}

function CodeForm({ onBack, onConfirm }: { onBack: () => void; onConfirm: (code: string) => void }) {
  const [code, setCode] = useState("");
  const composing = useRef(false);
  const clean = normalizeCode(code);
  return (
    <EntryFrame title="크루 참여하기" lead="친구에게 받은 초대 코드나 링크를 넣어 주세요.">
      <div className="mx-auto max-w-md">
        <div className="mb-3"><Back onClick={onBack} /></div>
        <form className="panel space-y-6 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); if (clean.length === 6 && !composing.current) onConfirm(clean); }}>
          <label className="block">
            <span className="mb-3 block text-sm font-semibold">초대 코드</span>
            <div className={styles.codeField}>
              <input className={styles.codeInput} value={code} aria-describedby="crew-code-hint" autoComplete="off" autoCapitalize="characters" spellCheck={false} inputMode="text" required
                onChange={(e) => setCode(composing.current ? e.target.value : normalizeCode(e.target.value))}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={(e) => { composing.current = false; setCode(normalizeCode(e.currentTarget.value)); }}
                onPaste={(e) => { e.preventDefault(); setCode(normalizeCode(e.clipboardData.getData("text"))); }} />
              <span aria-hidden className={styles.codeCells}>{Array.from({ length: 6 }, (_, i) => <span key={i}>{clean[i] || ""}</span>)}</span>
            </div>
          </label>
          <p id="crew-code-hint" className="text-sm text-muted-foreground">영문과 숫자로 된 6자리 코드예요.</p>
          <Button type="submit" size="lg" className="w-full" disabled={clean.length !== 6}>초대 확인하기</Button>
        </form>
      </div>
    </EntryFrame>
  );
}

function Invitation({ code, busy, error: joinError, onJoin, onCreate, onCode, onSkip }: { code: string; busy: boolean; error: string | null; onJoin: (code: string, member: string) => void; onCreate: () => void; onCode: () => void; onSkip: () => void }) {
  const [invite, setInvite] = useState<CrewInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState("");
  useEffect(() => {
    let stale = false;
    request<CrewInvite>("GET", `/api/crew/invite/${encodeURIComponent(code)}`).then(
      (value) => { if (!stale) setInvite(value); },
      (e) => { if (!stale) setError(message(e)); },
    );
    return () => { stale = true; };
  }, [code]);
  if (!invite && !error) return <EntryFrame title="초대를 확인하는 중이에요"><p role="status" className="panel mx-auto max-w-xl p-8 text-center text-muted-foreground">잠시만 기다려 주세요.</p></EntryFrame>;
  if (!invite || invite.full) return (
    <EntryFrame title={invite?.name ?? "초대를 확인해 주세요"}>
      <div className="panel mx-auto max-w-xl space-y-6 p-6 text-center sm:p-8">
        <p role="alert" className="break-keep">{error ?? `${invite?.name} 크루가 꽉 찼어요.`}</p>
        <div className="flex flex-wrap justify-center gap-2"><Button size="lg" onClick={onCreate}>새 크루 만들기</Button><Button size="lg" variant="outline" onClick={onCode}>코드 다시 입력하기</Button></div>
      </div>
    </EntryFrame>
  );
  return (
    <EntryFrame title={`${invite.name} 크루에 초대받았어요`} lead={`함께하는 사람: ${invite.members.join(", ")}`}>
      <div className={styles.formGrid}>
        <Ticket name={invite.name} member={member} code={code} />
        <form className="panel space-y-5 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); onJoin(code, member.trim()); }}>
          <NameField label="크루에서 쓸 내 이름" value={member} max={10} onChange={setMember} />
          <p className="text-sm leading-relaxed break-keep text-muted-foreground">{FIRST_SHARE}</p>
          {joinError && <p role="alert" className="break-keep text-urgent">{joinError}</p>}
          <div className="flex flex-wrap gap-2"><Button type="submit" size="lg" disabled={busy || !member.trim()}>크루 참여하기</Button><Button type="button" size="lg" variant="ghost" onClick={onSkip}>나중에</Button></div>
        </form>
      </div>
    </EntryFrame>
  );
}

export function Entry({ inviteCode, busy, error, onClear, onCreate, onJoin }: { inviteCode: string | null; busy: boolean; error: string | null; onClear: () => void; onCreate: (name: string, member: string) => void; onJoin: (code: string, member: string) => void }) {
  const [screen, setScreen] = useState<"choice" | "create" | "code">("choice");
  const [code, setCode] = useState<string | null>(inviteCode);
  const [source, setSource] = useState(inviteCode);
  if (source !== inviteCode) {
    setSource(inviteCode);
    if (inviteCode !== null) setCode(inviteCode);
  }
  const go = (next: typeof screen) => { setCode(null); setScreen(next); onClear(); };
  if (code !== null) return <Invitation key={code} code={code} busy={busy} error={error} onJoin={onJoin} onCreate={() => go("create")} onCode={() => go("code")} onSkip={() => go("choice")} />;
  if (screen === "create") return <CreateForm busy={busy} error={error} onCreate={onCreate} onBack={() => go("choice")} />;
  if (screen === "code") return <CodeForm onConfirm={setCode} onBack={() => go("choice")} />;
  return (
    <EntryFrame title="함께 달릴 크루를 만나요" lead="최대 5명이 한 열차에서 함께 준비해요.">
      <div className={styles.choices}>
        <button type="button" aria-label="크루 만들기" className={`panel button-press ${styles.choice}`} onClick={() => go("create")}>
          <EntryArt /><span className="flex items-center justify-between gap-4"><span className="text-2xl font-bold">크루 만들기</span><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-tint text-xl text-brand">→</span></span>
          <span className="mt-2 block break-keep text-muted-foreground">우리만의 열차를 만들고 친구를 초대해요.</span>
        </button>
        <button type="button" aria-label="크루 참여하기" className={`panel button-press ${styles.choice}`} onClick={() => go("code")}>
          <EntryArt ticket /><span className="flex items-center justify-between gap-4"><span className="text-2xl font-bold">크루 참여하기</span><span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-tint text-xl text-brand">→</span></span>
          <span className="mt-2 block break-keep text-muted-foreground">초대 코드로 함께할 크루를 찾아요.</span>
        </button>
      </div>
    </EntryFrame>
  );
}

"use client";

import { Heart, Link2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/hooks/use-app";
import { useCrew } from "@/hooks/use-crew";
import { request } from "@/lib/api";
import { deadlineLabel } from "@/lib/postings";
import type { CardKind, CrewInvite, CrewMember, CrewMemberDetail, CrewNews, CrewShare, CrewView } from "@/lib/types";
import { Train } from "./train";

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

const KINDS: Record<CardKind, string> = {
  study: "공부",
  cert: "자격증 준비",
  essay: "자소서",
  work: "작품 준비",
  test: "시험 준비",
  interview: "면접 준비",
  submit: "지원서 제출",
};

function NameField({ label, value, max, onChange }: { label: string; value: string; max: number; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-sm font-semibold">{label}</span>
      <Input required maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const FIRST_SHARE = "처음에는 이름과 진행률만 보여요. 공고, 스펙, 자소서는 직접 켜야 보여요.";

function CreateForm({ busy, onCreate }: { busy: boolean; onCreate: (name: string, member: string) => void }) {
  const [name, setName] = useState("");
  const [member, setMember] = useState("");
  return (
    <form
      className="panel max-w-xl space-y-5 p-5 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        onCreate(name, member);
      }}
    >
      <h2 className="section-title">크루 만들기</h2>
      <NameField label="크루 이름" value={name} max={20} onChange={setName} />
      <NameField label="크루에서 쓸 내 이름" value={member} max={10} onChange={setMember} />
      <p className="text-sm break-keep text-muted-foreground">{FIRST_SHARE}</p>
      <Button type="submit" size="lg" disabled={busy || !name.trim() || !member.trim()}>
        크루 만들기
      </Button>
    </form>
  );
}

function JoinForm({ code, busy, onJoin, onSkip }: { code: string; busy: boolean; onJoin: (member: string) => void; onSkip: () => void }) {
  const [invite, setInvite] = useState<CrewInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [member, setMember] = useState("");
  useEffect(() => {
    let stale = false;
    request<CrewInvite>("GET", `/api/crew/invite/${encodeURIComponent(code)}`).then(
      (i) => !stale && setInvite(i),
      (e) => !stale && setError(message(e)),
    );
    return () => {
      stale = true;
    };
  }, [code]);

  if (!invite && !error) return <p className="py-12 text-center text-muted-foreground">초대를 확인하는 중이에요.</p>;
  if (!invite || invite.full)
    return (
      <div className="panel max-w-xl p-5 sm:p-8">
        <p role="alert" className="break-keep">{error ?? `${invite?.name} 크루가 꽉 찼어요.`}</p>
        <Button className="mt-5" onClick={onSkip}>
          새 크루 만들기
        </Button>
      </div>
    );
  return (
    <form
      className="panel max-w-xl space-y-5 p-5 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        onJoin(member);
      }}
    >
      <div>
        <h2 className="section-title">{invite.name} 크루에 초대받았어요</h2>
        <p className="mt-2 break-keep">함께하는 사람: {invite.members.join(", ")}</p>
      </div>
      <NameField label="크루에서 쓸 내 이름" value={member} max={10} onChange={setMember} />
      <p className="text-sm break-keep text-muted-foreground">{FIRST_SHARE}</p>
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={busy || !member.trim()}>
          열차 타기
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={onSkip}>
          나중에
        </Button>
      </div>
    </form>
  );
}

function InviteButton({ code }: { code: string }) {
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  async function copy() {
    const url = `${window.location.origin}/crew?invite=${encodeURIComponent(code)}`;
    setLink(url);
    setCopied(await navigator.clipboard.writeText(url).then(() => true, () => false));
  }
  return (
    <div className="max-w-full">
      <Button size="lg" onClick={copy}>
        <Link2 /> 초대 링크 복사
      </Button>
      {link && (
        <p role="status" className="mt-2 text-sm break-all">
          {copied ? "복사했어요. 친구에게 보내 주세요." : `이 주소를 복사해 주세요: ${link}`}
        </p>
      )}
    </div>
  );
}

function NewsRow({ news, busy, onCheer }: { news: CrewNews; busy: boolean; onCheer: (on: boolean) => void }) {
  return (
    <li className="flex items-center justify-between gap-4 py-4">
      <div className="min-w-0 break-keep">
        <p className="font-semibold">
          {news.name}님이 {news.title ? `‘${news.title}’ 준비를` : `${KINDS[news.kind]} 하나를`} 끝냈어요
        </p>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          열차가 {news.hours}시간 나아갔어요
          {news.cheers.length > 0 && `, ${news.cheers.join(", ")}님이 응원했어요`}
        </p>
      </div>
      {!news.me && (
        <Button
          variant={news.cheered ? "default" : "outline"}
          disabled={busy}
          aria-pressed={news.cheered}
          aria-label={`${news.name}님 응원하기`}
          onClick={() => onCheer(!news.cheered)}
        >
          <Heart className={news.cheered ? "fill-current" : undefined} /> 응원
        </Button>
      )}
    </li>
  );
}

function Shared({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      <div className="mt-2 break-keep">{children}</div>
    </div>
  );
}

function MemberDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<CrewMemberDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    request<CrewMemberDetail>("GET", `/api/crew/members/${id}`).then(
      (d) => !stale && setDetail(d),
      (e) => !stale && setError(message(e)),
    );
    return () => {
      stale = true;
    };
  }, [id]);
  if (error) return <p role="alert">{error}</p>;
  if (!detail) return <p className="text-muted-foreground">불러오는 중이에요.</p>;
  const hidden = <p className="text-muted-foreground">비공개예요.</p>;
  return (
    <div className="space-y-6 text-sm">
      <Shared title="지원 중인 공고">
        {!detail.postings ? hidden : !detail.postings.length ? "아직 없어요." : (
          <ul className="space-y-1.5">
            {detail.postings.map((p, i) => (
              <li key={i} className="flex justify-between gap-3">
                {[p.org, p.title].filter(Boolean).join(" ")}
                <span className="shrink-0 font-semibold text-brand tabular-nums">{deadlineLabel(p.deadline)}</span>
              </li>
            ))}
          </ul>
        )}
      </Shared>
      <Shared title="스펙">
        {!detail.spec ? hidden : !detail.spec.length ? "아직 없어요." : (
          <ul className="space-y-1.5">
            {detail.spec.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        )}
      </Shared>
      <Shared title="자소서">
        {!detail.essays.length ? hidden : (
          <div className="space-y-4">
            {detail.essays.map((e, i) => (
              <div key={i} className="rounded-2xl bg-tint p-5">
                <p className="font-semibold">{e.posting}</p>
                {!e.answers.length && <p className="mt-2">아직 쓴 글이 없어요.</p>}
                {e.answers.map((a) => (
                  <div key={a.question} className="mt-4">
                    <p className="font-medium">{a.question}</p>
                    <p className="mt-1 leading-relaxed whitespace-pre-wrap">{a.text}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Shared>
    </div>
  );
}

function MemberRow({ member, version }: { member: CrewMember; version: string }) {
  const [open, setOpen] = useState(false);
  const p = member.progress;
  const percent = p?.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <li className="py-5">
      <button
        type="button"
        aria-expanded={open}
        className="w-full rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => setOpen(!open)}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-lg font-semibold">
            {member.name}
            {member.me && " "}
            {member.me && <span className="ml-1 text-sm font-medium text-brand">나</span>}
          </span>
          <span className="text-sm tabular-nums">{p ? `준비 ${p.total}개 중 ${p.done}개 완료` : "진행률 비공개"}</span>
        </span>
        {p && (
          <span aria-hidden className="mt-3 block h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
          </span>
        )}
        <span className="mt-2 block text-sm font-medium text-brand">
          {open ? "접기" : member.me ? "크루원에게 보이는 내 모습" : "공개한 내용 보기"}
        </span>
      </button>
      {open && (
        <div className="mt-5">
          <MemberDetail key={version} id={member.id} />
        </div>
      )}
    </li>
  );
}

function Toggle({ label, hint, on, disabled, onChange }: { label: string; hint?: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span className="min-w-0 break-keep">
        <span className="block font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>}
      </span>
      <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function ShareSettings({ share, busy, onChange }: { share: CrewShare; busy: boolean; onChange: (share: CrewShare) => void }) {
  const { me } = useApp();
  return (
    <section className="panel p-5 sm:p-8">
      <h2 className="section-title">크루에 공개할 내용</h2>
      <p className="mt-2 text-sm break-keep text-muted-foreground">
        스펙에 적은 이름과 연락처 같은 인적사항, 링크, 포트폴리오는 어떤 설정에서도 보이지 않아요.
      </p>
      <div className="mt-4 divide-y">
        <Toggle label="진행률" hint="끄면 내가 끝낸 시간이 열차에 더해지지 않아요." on={share.progress} disabled={busy} onChange={(progress) => onChange({ ...share, progress })} />
        <Toggle label="지원 중인 공고와 준비 이름" on={share.postings} disabled={busy} onChange={(postings) => onChange({ ...share, postings })} />
        <Toggle label="스펙" hint="학력, 학점, 기술, 경력과 활동, 자격증, 어학, 수상" on={share.spec} disabled={busy} onChange={(spec) => onChange({ ...share, spec })} />
      </div>
      {!!me?.saved.length && (
        <fieldset className="mt-5">
          <legend className="font-semibold">공고별 자소서</legend>
          <p className="mt-1 text-sm break-keep text-muted-foreground">켜면 그 공고의 이름, 문항, 쓴 글을 크루원이 읽을 수 있어요.</p>
          <div className="mt-2 divide-y">
            {me.saved.map(({ posting: p }) => (
              <Toggle
                key={p.id}
                label={[p.org, p.title].filter(Boolean).join(" ")}
                on={share.essays.includes(p.id)}
                disabled={busy}
                onChange={(on) => onChange({ ...share, essays: on ? [...share.essays, p.id] : share.essays.filter((x) => x !== p.id) })}
              />
            ))}
          </div>
        </fieldset>
      )}
    </section>
  );
}

function LeaveButton({ busy, onLeave }: { busy: boolean; onLeave: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <Button variant="ghost" onClick={() => setAsking(true)}>
        크루 나가기
      </Button>
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm break-keep">나가면 내가 더한 시간도 열차에서 빠져요. 나갈까요?</p>
      <Button variant="destructive" disabled={busy} onClick={onLeave}>
        나가기
      </Button>
      <Button variant="ghost" onClick={() => setAsking(false)}>
        취소
      </Button>
    </div>
  );
}

function Joined({ crew, state }: { crew: CrewView; state: ReturnType<typeof useCrew> }) {
  return (
    <div className="space-y-4">
      <Train crew={crew} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">함께하는 사람</h2>
          <ul className="mt-2 divide-y">
            {crew.members.map((x) => (
              <MemberRow key={x.id} member={x} version={x.me ? JSON.stringify(crew.share) : ""} />
            ))}
          </ul>
        </section>
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">최근 소식</h2>
          {crew.news.length ? (
            <ul className="mt-2 divide-y">
              {crew.news.map((n) => (
                <NewsRow key={n.id} news={n} busy={state.busy} onCheer={(on) => state.cheer(n.id, on)} />
              ))}
            </ul>
          ) : (
            <p className="mt-3 break-keep text-muted-foreground">일정에서 준비를 끝내면 여기에 소식이 올라와요.</p>
          )}
        </section>
      </div>
      <ShareSettings share={crew.share} busy={state.busy} onChange={state.setShare} />
      <LeaveButton busy={state.busy} onLeave={state.leave} />
    </div>
  );
}

export function CrewRoom() {
  const code = useSearchParams().get("invite");
  const router = useRouter();
  const state = useCrew();
  const { crew, error, busy } = state;
  const clear = () => router.replace("/crew");
  return (
    <Page
      art="rings"
      title={crew ? crew.name : "크루"}
      lead={crew ? "누구든 준비를 끝내면 그 시간만큼 열차가 나아가요." : "혼자 하던 취업 준비를 최대 5명이 한 열차에서 함께해요."}
      action={crew && <InviteButton code={crew.code} />}
    >
      {error && (
        <p role="alert" className="mb-4 rounded-2xl border border-urgent bg-card px-5 py-3 break-keep">
          {error}
        </p>
      )}
      {crew === undefined && !error && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {crew && code && code !== crew.code && (
        <p className="panel mb-4 px-5 py-3 break-keep">다른 크루의 초대 링크예요. 옮기려면 지금 크루에서 먼저 나가 주세요.</p>
      )}
      {crew && <Joined crew={crew} state={state} />}
      {crew === null &&
        (code ? (
          <JoinForm key={code} code={code} busy={busy} onSkip={clear} onJoin={async (member) => (await state.join(code, member)) && clear()} />
        ) : (
          <CreateForm busy={busy} onCreate={state.create} />
        ))}
    </Page>
  );
}

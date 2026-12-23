"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { FRIENDS, findOverlaps, type Friend, type Overlap } from "@/lib/friends";
import { ddayLabel } from "@/lib/postings";
import type { PlanView, Posting } from "@/lib/types";

// 내가 담은 첫 공고를 함께 준비하는 것으로 보여 줄 친구
const PARTNER = FRIENDS[0];
const SAVED_HOURS = FRIENDS.reduce((sum, f) => sum + f.finished.planned - f.finished.hours, 0);

const linkClass = "font-medium text-brand underline underline-offset-4";

function FinishedSummary() {
  return (
    <section aria-label="친구가 먼저 끝낸 준비" className="feature">
      <p className="feature-title">
        친구들이 먼저 끝낸 준비에서{" "}
        <strong className="font-normal whitespace-nowrap">{SAVED_HOURS}시간</strong>을 아꼈어요.
      </p>
      <ul className="mt-8 divide-y divide-foreground/15 border-y border-foreground/15">
        {FRIENDS.map(({ name, finished }) => (
          <li key={name} className="flex justify-between gap-3 py-3">
            <span className="min-w-0 break-keep">{finished.title}</span>
            <span className="shrink-0">
              {finished.planned}→{finished.hours}시간
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-5 break-keep">어떻게 줄였는지는 아래 친구 카드에 있어요.</p>
    </section>
  );
}

function OverlapItem({ overlap: { card, doing, finished } }: { overlap: Overlap }) {
  return (
    <li className="rounded-2xl bg-card p-5 text-sm break-keep">
      <h3 className="text-base font-semibold">{card.title}</h3>
      <ul className="mt-2 space-y-2">
        {doing.map(({ friend, prep }) => (
          <li key={friend.name + prep.title}>
            <span className="font-medium text-brand">{friend.name} 님이 이번 주에 하고 있어요.</span> {prep.title}
          </li>
        ))}
        {finished.map((f) => (
          <li key={f.name}>
            <span className="font-medium text-brand">
              {f.name} 님은 {f.finished.hours}시간 만에 끝냈어요.
            </span>{" "}
            {f.finished.tip}
          </li>
        ))}
      </ul>
    </li>
  );
}

function Together({ posting }: { posting: Posting }) {
  const { me } = useApp();
  const saved = me?.saved;
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    request<PlanView>("GET", "/api/plan").then(
      (p) => {
        if (stale) return;
        setPlan(p);
        setFailed(false);
      },
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
  }, [saved]);

  const overlaps = plan && findOverlaps(plan.cards);
  return (
    <>
      <section aria-label="같은 공고를 준비하는 친구">
        <h2 className="section-title">같은 공고를 준비하는 친구</h2>
        <div className="mt-4 flex gap-4 rounded-2xl bg-card p-5">
          <Dday deadline={posting.deadline} />
          <div className="min-w-0 break-keep">
            <p className="font-semibold">{posting.title}</p>
            <p className="mt-1 text-sm font-medium text-brand">{PARTNER.name} 님도 준비하고 있어요.</p>
          </div>
        </div>
      </section>
      <section aria-label="같이 준비하기 좋은 것" className="mt-6">
        <h2 className="section-title">같이 준비하기 좋은 것</h2>
        {failed ? (
          <p role="alert" className="mt-3 text-sm text-urgent">
            내 일정을 불러오지 못해 겹치는 준비를 찾지 못했어요.
          </p>
        ) : !overlaps ? (
          <p className="mt-3 text-sm text-muted-foreground">내 일정과 비교하고 있어요.</p>
        ) : overlaps.length > 0 ? (
          <ul className="mt-3 space-y-3">
            {overlaps.map((o) => (
              <OverlapItem key={o.card.id} overlap={o} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm break-keep text-muted-foreground">
            {plan?.needs_sync ? "아직 일정에 넣지 않은 준비가 있어요. " : "지금은 친구와 겹치는 공부가 없어요. "}
            <Link href="/plan" className={linkClass}>
              내 일정 보기
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

function FriendCard({ friend, shared }: { friend: Friend; shared?: Posting }) {
  const { finished } = friend;
  const counts = [
    { label: "할 일", count: friend.todoCount },
    { label: "진행 중", count: friend.doing.length },
    { label: "완료", count: friend.doneCount },
  ];
  return (
    <li className="panel flex flex-col gap-6 p-5 break-keep sm:p-7">
      <div>
        <h3 className="section-title">{friend.name}</h3>
        <p className="text-sm text-muted-foreground">희망 직무: {friend.role}</p>
      </div>
      <dl className="grid grid-cols-3 divide-x border-y py-4 text-center">
        {counts.map(({ label, count }) => (
          <div key={label} className="flex flex-col-reverse gap-1">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-display text-4xl leading-none font-light text-brand">{count}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h4 className="text-sm font-semibold">지원 중인 공고</h4>
        <ul className="mt-2 space-y-1.5 text-sm">
          {shared && (
            <li>
              {shared.title} <span className="font-medium whitespace-nowrap text-brand">나와 같은 공고</span>
            </li>
          )}
          {friend.postings.map((p) => (
            <li key={p.title} className="flex items-center justify-between gap-3">
              {p.title}
              <span className="shrink-0 font-semibold tabular-nums text-brand">{ddayLabel(p.days)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="text-sm font-semibold">이번 주에 하는 준비</h4>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm marker:text-brand">
          {friend.doing.map((p) => (
            <li key={p.title}>{p.title}</li>
          ))}
        </ul>
      </div>
      <div className="mt-auto rounded-2xl bg-tint p-5 text-sm">
        <h4 className="font-semibold">먼저 끝낸 준비: {finished.title}</h4>
        <p className="mt-1.5">{finished.tip}</p>
        <p className="mt-1.5 font-medium text-brand">
          {finished.planned}시간을 예상했는데 {finished.hours}시간에 끝냈어요.
        </p>
      </div>
    </li>
  );
}

export default function FriendsPage() {
  const { me, loadError } = useApp();
  const posting = me?.saved.find((s) => !s.rejected)?.posting;

  return (
    <Page title="친구">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm break-keep">
        <Badge className="h-7 px-3 text-sm">예시 데이터</Badge>
        <p>친구와 친구의 기록은 모두 지어낸 예시예요. 내가 담은 공고와 내 일정만 실제 내용이에요.</p>
      </div>
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
        <FinishedSummary />
        <div className="rounded-[1.75rem] bg-tint p-5 sm:p-10">
          {posting ? (
            <Together posting={posting} />
          ) : (
            <section aria-label="나와 겹치는 준비">
              <h2 className="section-title">나와 겹치는 준비</h2>
              {me ? (
                <p className="mt-3 break-keep">
                  공고를 담으면 같은 공고를 준비하는 친구와, 같이 준비하기 좋은 공부를 여기에 보여 드려요.{" "}
                  <Link href="/postings" className={linkClass}>
                    공고 보러 가기
                  </Link>
                </p>
              ) : (
                <p className="mt-3 text-muted-foreground">
                  {loadError ? "내 공고를 불러오지 못했어요." : "내 공고를 불러오는 중이에요."}
                </p>
              )}
            </section>
          )}
        </div>
      </div>
      <section aria-label="친구들의 준비" className="mt-16">
        <h2 className="section-title">친구들의 준비</h2>
        <ul className="mt-4 grid gap-4 lg:grid-cols-3">
          {FRIENDS.map((f) => (
            <FriendCard key={f.name} friend={f} shared={f === PARTNER ? posting : undefined} />
          ))}
        </ul>
      </section>
    </Page>
  );
}

"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/hooks/use-app";
import { daysLeft, ddayLabel, TYPE_LABELS } from "@/lib/postings";
import type { PostingType } from "@/lib/types";
import { cn } from "@/lib/utils";

const SERVICES = [
  { title: "공고 고르기", body: "채용, 인턴, 부트캠프, 공모전, 대외활동을 한곳에서 봐요. 내 스펙과 겹치는 공고부터 보여요.", href: "/postings" },
  { title: "일정 짜기", body: "마감일부터 거꾸로 할 일을 나눠요. 먼저 할 일과 시간이 모자란 공고도 알려 줘요.", href: "/plan" },
  { title: "서류와 면접", body: "이력서와 자소서를 쓰고 평가받고, AI 면접을 연습해요.", href: "/saved" },
  { title: "준비 다시 쓰기", body: "불합격해도 해 둔 준비로 지원할 수 있는 다른 공고와, 더 필요한 시간을 찾아 줘요.", href: "/saved" },
];

// 공고 2개를 담은 예시. [준비, 따로 할 때 시간, 합쳤을 때 시간]
const EXAMPLE: [string, number, number][] = [
  ["SQL 연습", 40, 20],
  ["Docker 익히기", 16, 8],
  ["지원서 2개 쓰기", 12, 12],
];
const sum = (i: 1 | 2) => EXAMPLE.reduce((total, row) => total + row[i], 0);
const SAVED = sum(1) - sum(2);

const glass = "rounded-2xl border border-white/20 bg-white/12 backdrop-blur-md";
const heading = "text-3xl leading-[1.15] font-bold tracking-[-0.05em] break-keep sm:text-5xl lg:text-6xl";

const PILLS = {
  white: ["bg-card text-foreground", "bg-primary text-primary-foreground"],
  blue: ["bg-primary text-primary-foreground", "bg-card text-brand"],
  line: ["border border-white/40 text-white", "bg-card text-brand"],
};

/** 글자 옆 동그라미에 화살표가 든 알약 버튼 */
function PillLink({ href, tone, className, children }: { href: string; tone: keyof typeof PILLS; className?: string; children: React.ReactNode }) {
  const [pill, dot] = PILLS[tone];
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex h-12 items-center justify-between gap-4 rounded-full pr-1.5 pl-6 font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring",
        pill,
        className,
      )}
    >
      {children}
      <span className={cn("grid size-9 place-items-center rounded-full", dot)}>
        <ArrowUpRight aria-hidden className="size-4 transition-transform group-hover:rotate-45 motion-reduce:transition-none" />
      </span>
    </Link>
  );
}

function Tag({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <p className={cn("flex w-fit items-center gap-2 rounded-full border border-brand/30 px-3.5 py-1.5 text-sm font-medium text-brand", className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </p>
  );
}

/** 공고 두 개가 겹치는 자리에 함께 쓰는 준비가 모이는 그림 */
function OverlapArt() {
  const chip = "absolute flex items-center gap-3 rounded-xl bg-card px-4 py-3 text-sm font-semibold whitespace-nowrap text-foreground shadow-[0_12px_32px_rgb(3_24_43/0.35)]";
  return (
    <div aria-hidden className="pointer-events-none absolute top-24 left-[38.5%] hidden size-[30rem] xl:block">
      <div className="absolute top-0 left-0 size-80 rounded-full border border-white/40 bg-linear-to-br from-white/30 to-white/0" />
      <div className="absolute right-0 bottom-6 size-80 rounded-full border border-white/40 bg-linear-to-tl from-white/35 to-white/5" />
      <p className={cn(chip, "top-16 left-28 -rotate-6")}>
        SQL 연습 <span className="text-brand">공고 2개 공통</span>
      </p>
      <p className={cn(chip, "top-48 left-36 rotate-3")}>
        Docker 익히기 <span className="text-brand">공고 2개 공통</span>
      </p>
      <p className={cn(chip, "top-80 left-48 -rotate-3")}>
        지원서 쓰기 <span className="text-brand">D-6</span>
      </p>
    </div>
  );
}

function ClosingSoon() {
  const { board } = useApp();
  // 서버가 마감순으로 보낸다
  const soon = (board?.postings ?? []).filter((p) => (daysLeft(p.deadline) ?? -1) >= 0).slice(0, 3);
  if (soon.length === 0) return null;
  return (
    <section aria-label="곧 마감되는 공고" className={cn(glass, "w-full p-4 lg:w-80")}>
      <h2 className="flex items-center gap-2 px-1 text-sm text-white/85">
        <span aria-hidden className="size-1.5 rounded-full bg-[#7ee0a8]" />곧 마감되는 공고
      </h2>
      <ul className="mt-3 divide-y rounded-xl bg-card px-4 text-foreground">
        {soon.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-muted-foreground">{p.org ?? TYPE_LABELS[p.type]}</p>
              <p className="truncate text-sm font-semibold">{p.title}</p>
            </div>
            <span className="shrink-0 text-sm font-bold text-urgent tabular-nums">{ddayLabel(daysLeft(p.deadline))}</span>
          </li>
        ))}
      </ul>
      <PillLink href="/postings" tone="blue" className="mt-3 w-full">
        공고 모두 보기
      </PillLink>
    </section>
  );
}

export default function LandingPage() {
  const { me, board } = useApp();
  const total = board?.postings.length;
  const closing = board?.postings.filter((p) => {
    const days = daysLeft(p.deadline);
    return days !== null && days >= 0 && days <= 3;
  }).length;
  const counts = (Object.keys(TYPE_LABELS) as PostingType[]).map((t) => [TYPE_LABELS[t], board?.postings.filter((p) => p.type === t).length] as const);

  return (
    <main className="flex-1 overflow-x-clip pb-24">
      {/* 메뉴 뒤까지 올라가도록 메뉴 높이만큼 당긴다 */}
      <div className="relative isolate mx-2 -mt-[7.5rem] overflow-hidden rounded-[2rem] bg-[linear-gradient(160deg,#04213a,#0868b0)] pt-[7.5rem] text-white sm:mx-4 md:-mt-[4.75rem] md:pt-[4.75rem] lg:bg-[linear-gradient(115deg,#04213a_0%,#07477c_42%,#1583cf_72%,#7cc8f3_100%)]">
        <OverlapArt />
        <div className="wrap relative flex flex-col gap-10 pt-14 pb-6 lg:min-h-[44rem] lg:justify-between lg:pt-16 lg:pb-8">
          <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-start">
            <div>
              <Tag className="border-white/30 text-white">취업 준비 일정 도우미</Tag>
              <h1 className="mt-6 text-[2.75rem] leading-[1.08] font-bold tracking-[-0.06em] break-keep sm:text-7xl lg:text-[5.25rem]">
                공고를 담으면
                <br />
                취업 준비가 <br />
                <span className="font-light text-[#bfe4fb]">일정이 돼요</span>
              </h1>
            </div>
            <ClosingSoon />
          </div>

          <div className="grid items-end gap-6 lg:grid-cols-[auto_1fr]">
            <dl className="grid grid-cols-2 gap-3 *:flex *:min-h-32 *:flex-col-reverse *:justify-between *:p-4 lg:*:w-44">
              <div className="rounded-2xl bg-card text-foreground">
                <dt className="text-sm break-keep text-muted-foreground">지금 지원할 수 있는 공고</dt>
                <dd className="text-4xl font-bold tracking-[-0.05em] tabular-nums">{total ?? "-"}개</dd>
              </div>
              <div className={glass}>
                <dt className="text-sm break-keep text-white/85">공고 2개를 합쳤을 때 아끼는 시간 (예시)</dt>
                <dd className="text-4xl font-bold tracking-[-0.05em]">{SAVED}시간</dd>
              </div>
            </dl>
            <div className="lg:pl-10">
              <p className="max-w-md break-keep text-white/90">
                여러 공고의 준비를 한 일정으로 합쳐요. 같은 공부를 두 번 계획하지 않고, 자소서와 면접까지 이어서 준비하세요.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {/* 로그인하지 않았으면 /spec에서 로그인부터 안내한다 */}
                <PillLink href={me?.spec ? "/postings" : "/spec"} tone="white">
                  시작하기
                </PillLink>
                <PillLink href="/postings" tone="line" className="bg-[#07477c]/50">
                  공고 먼저 보기
                </PillLink>
              </div>
            </div>
          </div>
        </div>
      </div>

      <dl aria-label="유형별 공고 수" className="wrap flex flex-wrap items-baseline gap-x-6 gap-y-3 py-8 lg:justify-between">
        {counts.map(([label, count]) => (
          <div key={label} className="flex items-baseline gap-2">
            <dt className="font-semibold text-muted-foreground">{label}</dt>
            <dd className="font-bold text-brand tabular-nums">{count ?? "-"}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="example" className="wrap pt-14 lg:pt-24">
        <div className="grid gap-5 lg:grid-cols-[1fr_3fr]">
          <Tag className="h-fit">한 번에 준비하기</Tag>
          <h2 id="example" className={heading}>
            공고마다 겹치는 준비는
            <br />
            <span className="text-brand">한 번만 해요</span>
          </h2>
        </div>
        <div className="mt-10 grid gap-4 lg:mt-14 lg:grid-cols-3">
          <div className="flex flex-col justify-between gap-8 rounded-2xl bg-[linear-gradient(160deg,#04213a,#0868b0)] p-6 text-white sm:p-8 lg:row-span-2">
            <div>
              <p className="text-white/85">예시: 공고 2개를 담았을 때</p>
              <ul className="mt-5 space-y-2.5">
                {EXAMPLE.map(([name, apart, merged]) => (
                  <li key={name} className={cn(glass, "p-4")}>
                    <p className="font-semibold">{name}</p>
                    <p className="mt-1 text-sm text-white/85 tabular-nums">
                      {apart === merged ? `${merged}시간, 공고마다 따로` : `${apart}시간 → ${merged}시간`}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
            <p className={cn(glass, "w-fit rounded-full px-4 py-2 text-sm")}>
              모두 더해 <strong>{sum(1)}시간 → {sum(2)}시간</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-6 py-2 lg:col-span-2 lg:pl-4">
            <p className="max-w-2xl text-xl leading-relaxed font-medium break-keep sm:text-2xl sm:leading-relaxed">
              같은 자격증, 같은 기술 공부, 비슷한 자소서 문항을 찾아 카드 하나로 묶어요. 담은 공고가 늘어도 할 일은 그만큼 늘지 않아요.
            </p>
            <PillLink href="/plan" tone="blue">
              내 일정 보기
            </PillLink>
          </div>
          <div className="panel flex min-h-56 flex-col justify-between p-6 sm:p-8">
            <p className="text-5xl font-bold tracking-[-0.05em] sm:text-6xl">{SAVED}시간</p>
            <p className="break-keep text-muted-foreground">예시에서 겹치는 준비를 묶어 아낀 시간이에요.</p>
          </div>
          <div className="flex min-h-56 flex-col justify-between rounded-2xl bg-[linear-gradient(135deg,#8fd2f7,#c9e9fc)] p-6 sm:p-8">
            <p className="text-5xl font-bold tracking-[-0.05em] tabular-nums sm:text-6xl">{closing ?? "-"}개</p>
            <p className="break-keep">3일 안에 마감되는 공고예요. 마감일부터 거꾸로 일정을 짜 드려요.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="steps" className="wrap pt-20 lg:pt-32">
        <div className="flex flex-col justify-between gap-5 lg:flex-row">
          <Tag className="h-fit">할 수 있는 일</Tag>
          <h2 id="steps" className={cn(heading, "lg:text-right")}>
            <span className="text-brand">공고 찾기부터</span>
            <br />
            면접까지 이어서 해요
          </h2>
        </div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-4">
          {SERVICES.map(({ title, body, href }, i) => (
            <li key={title} className={cn(i % 2 === 1 && "lg:mt-12")}>
              <Link
                href={href}
                className={cn(
                  "group flex min-h-64 flex-col justify-between gap-8 rounded-2xl p-6 outline-none focus-visible:ring-3 focus-visible:ring-ring lg:min-h-80",
                  i === 1 ? "bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <h3 className="text-2xl leading-snug font-bold tracking-[-0.04em] break-keep">{title}</h3>
                  <span className={cn("grid size-10 shrink-0 place-items-center rounded-full", i === 1 ? "bg-card text-brand" : "bg-foreground text-card")}>
                    <ArrowUpRight aria-hidden className="size-4 transition-transform group-hover:rotate-45 motion-reduce:transition-none" />
                  </span>
                </span>
                <span className={cn("break-keep", i === 1 ? "text-secondary" : "text-muted-foreground")}>{body}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

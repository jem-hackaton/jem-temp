"use client";

import { ArrowUpRight } from "lucide-react";
import { ThemeArt } from "@/components/theme-art";
import type { ArtName } from "@/lib/art";
import Link from "next/link";
import { useApp } from "@/hooks/use-app";
import { STEPS } from "@/components/step-guide";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { daysLeft, ddayLabel, TYPE_LABELS } from "@/lib/postings";
import type { PostingType } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGES = ["소개", "한 번에 준비하기", "할 수 있는 일", "모집 중인 공고"];

const SERVICES: { title: string; body: string; href: string; art: ArtName }[] = [
  { title: "공고 고르기", body: "채용, 인턴, 부트캠프, 공모전을 한곳에서 봐요. 내 스펙과 겹치는 공고부터 보여요.", href: "/postings", art: "papers" },
  { title: "일정 짜기", body: "마감일부터 거꾸로 할 일을 나눠요. 먼저 할 일과 시간이 모자란 공고도 알려 줘요.", href: "/plan", art: "cubes" },
  { title: "서류와 면접", body: "자소서를 쓰고 평가받고, AI 면접을 연습해요.", href: "/saved", art: "mic" },
  { title: "준비 다시 쓰기", body: "불합격해도 해 둔 준비로 지원할 수 있는 다른 공고를 찾아 줘요.", href: "/saved", art: "rings" },
];

// 공고 2개를 담은 예시. [준비, 따로 할 때 시간, 합쳤을 때 시간]
const EXAMPLE: [string, number, number][] = [
  ["SQL 연습", 40, 20],
  ["Docker 익히기", 16, 8],
  ["지원서 2개 쓰기", 12, 12],
];
const sum = (i: 1 | 2) => EXAMPLE.reduce((total, row) => total + row[i], 0);
const SAVED = sum(1) - sum(2);

const heading = "text-4xl leading-[1.1] font-semibold tracking-[-0.028em] break-keep sm:text-5xl lg:text-[clamp(3rem,7.4svh,4.5rem)]";
const number = "text-5xl leading-none font-semibold tracking-[-0.03em] tabular-nums";
// 화면 한 장. 메뉴가 떠 있는 만큼 위를 비운다
const page = "relative isolate flex min-h-svh flex-col overflow-clip pt-32 pb-10 md:pt-24 lg:pb-[5svh]";

const PILLS = {
  light: ["bg-paper text-ink not-dark:bg-primary not-dark:text-white", "bg-primary text-white not-dark:bg-paper not-dark:text-ink"],
  blue: ["bg-primary text-white", "bg-paper text-ink"],
  line: ["glass text-foreground", "bg-paper text-ink"],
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
      <Arrow className={dot} />
    </Link>
  );
}

function Arrow({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", className)}>
      <ArrowUpRight aria-hidden className="size-4 transition-transform duration-300 group-hover:rotate-45 motion-reduce:transition-none" />
    </span>
  );
}

function ClosingSoon() {
  const { board } = useApp();
  // 서버가 마감순으로 보낸다
  const soon = (board?.postings ?? []).filter((p) => (daysLeft(p.deadline) ?? -1) >= 0).slice(0, 3);
  if (soon.length === 0) return null;
  return (
    <section aria-label="곧 마감되는 공고" className="glass w-full shrink-0 rounded-3xl not-dark:bg-white/80! dark:bg-black/45! p-3 lg:w-72">
      <h2 className="flex items-center gap-2 px-2 pt-1 text-sm text-foreground/85 dark:text-white/85">
        <span aria-hidden className="size-1.5 rounded-full bg-[#6df0a8]" />곧 마감되는 공고
      </h2>
      <ul className="mt-3 divide-y divide-foreground/10 dark:divide-white/10 rounded-2xl bg-tint dark:bg-black/50 px-4">
        {soon.map((p) => (
          <li key={p.id} className="flex items-baseline justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate text-xs text-muted-foreground dark:text-white/65">{p.org ?? TYPE_LABELS[p.type]}</p>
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
  const { ref, active, goTo } = usePageScroll();
  const closing = board?.postings.filter((p) => {
    const days = daysLeft(p.deadline);
    return days !== null && days >= 0 && days <= 3;
  }).length;
  const counts = (Object.keys(TYPE_LABELS) as PostingType[]).map((t) => [TYPE_LABELS[t], board?.postings.filter((p) => p.type === t).length] as const);

  return (
    <main ref={ref} data-pages className="flex-1 overflow-x-clip">
      <section aria-label={PAGES[0]} className={cn(page, "bg-background")}>
        <ThemeArt art="hourglass" fill fetchPriority="high" sizes="100vw" className="-z-10 object-cover object-[55%_50%] lg:not-dark:translate-x-[8vw] lg:not-dark:mask-[linear-gradient(to_right,transparent,#000_16%)]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,#f5f8ff,transparent_48%),linear-gradient(to_right,rgb(245_248_255/0.94),rgb(245_248_255/0.45)_38%,transparent_65%)] max-lg:bg-[linear-gradient(rgb(245_248_255/0.55),rgb(245_248_255/0.7)_35%,#f5f8ff_85%)] dark:bg-[linear-gradient(to_top,rgb(2_3_6/0.95),rgb(2_3_6/0.6)_22%,transparent_48%)] dark:max-lg:bg-[linear-gradient(rgb(2_3_6/0.55),rgb(2_3_6/0.35)_35%,rgb(2_3_6/0.9)_80%)]" />
        <div className="wrap flex flex-1 flex-col justify-center gap-10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-[3.25rem] leading-[1.04] font-semibold tracking-[-0.033em] break-keep sm:text-7xl lg:text-[clamp(4.5rem,11.5svh,7rem)]">
              공고부터 면접까지,
              <br />
              하나로 잇는 <br />
              <span className="font-extralight">취업 준비</span>
            </h1>
            <div className="mt-8 flex flex-wrap gap-3 lg:mt-[6svh]">
              {/* 로그인하지 않았으면 /spec에서 로그인부터 안내한다 */}
              <PillLink href={me?.spec ? "/postings" : "/spec"} tone="light">
                시작하기
              </PillLink>
              <PillLink href="/postings" tone="line">
                공고 먼저 보기
              </PillLink>
            </div>
            <ol aria-label="시작하는 순서" className="mt-6 flex flex-wrap gap-2 text-sm lg:mt-[4svh]">
              {STEPS.map(({ href, title }, i) => (
                <li key={href}>
                  <Link href={href} className="glass flex h-10 items-center gap-2 rounded-full pr-4 pl-1.5 font-semibold outline-none hover:bg-accent dark:hover:bg-white/20 focus-visible:ring-3 focus-visible:ring-ring">
                    <span className="grid size-7 place-items-center rounded-full bg-primary text-white">{i + 1}</span>
                    {title}
                  </Link>
                </li>
              ))}
            </ol>
          </div>
          <ClosingSoon />
        </div>
      </section>

      <section aria-label={PAGES[1]} className={page}>
        <div className="wrap flex flex-1 flex-col justify-center gap-8 lg:gap-[5svh]">
          <h2 className={heading}>
            공고마다 겹치는 준비는
            <br />
            <span className="text-primary dark:text-[#4f83ff]">한 번만 해요</span>
          </h2>
          <div className="grid gap-4 lg:h-[min(30rem,54svh)] lg:grid-cols-3 lg:grid-rows-[1fr_1.05fr]">
            <div className="not-dark:shadow-(--lift) relative isolate min-h-80 overflow-hidden rounded-3xl lg:row-span-2 lg:min-h-0">
              <ThemeArt art="cubes" fill sizes="(min-width: 1024px) 26rem, 100vw" className="-z-10 object-cover" />
              <p className="glass absolute bottom-4 left-4 rounded-full px-4 py-2 text-sm">
                예시: 공고 2개에 <strong className="tabular-nums">{sum(1)}시간 → {sum(2)}시간</strong>
              </p>
            </div>
            <div className="flex flex-col justify-between gap-5 lg:col-span-2 lg:pl-4">
              <p className="max-w-3xl text-xl leading-snug font-medium tracking-[-0.01em] break-keep sm:text-2xl lg:text-[1.7rem] lg:leading-snug">
                같은 자격증, 같은 기술 공부, 비슷한 자소서 문항을 찾아 카드 하나로 묶어요. 담은 공고가 늘어도 할 일은 그만큼 늘지 않아요.
              </p>
              <PillLink href="/plan" tone="line" className="w-fit lg:mb-4">
                내 일정 보기
              </PillLink>
            </div>
            <div className="paper flex min-h-52 flex-col justify-between gap-4 p-6 lg:min-h-0">
              <div>
                <p className={number}>{SAVED}시간</p>
                <p className="mt-2 text-sm break-keep text-ink/70">예시에서 겹치는 준비를 묶어 아낀 시간</p>
              </div>
              <ul className="space-y-1 text-sm font-semibold lg:[@media(max-height:820px)]:hidden">
                {EXAMPLE.map(([name, apart, merged]) => (
                  <li key={name} className="flex justify-between gap-3 border-t border-ink/12 pt-1">
                    {name}
                    <span className="text-primary tabular-nums">{apart === merged ? `${merged}시간` : `${apart} → ${merged}시간`}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="not-dark:shadow-(--lift) relative isolate flex min-h-52 flex-col justify-end overflow-hidden rounded-3xl p-6 lg:min-h-0">
              <ThemeArt art="hourglass" fill sizes="(min-width: 1024px) 52rem, 200vw" className="-z-10 scale-150 object-cover object-[62%_50%]" />
              <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-background/95 to-transparent dark:from-black/85" />
              <p className={number}>{closing ?? "-"}개</p>
              <p className="mt-2 text-sm break-keep text-foreground/85 dark:text-white/85">3일 안에 마감되는 공고. 마감일부터 거꾸로 일정을 짜 드려요.</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-label={PAGES[2]} className={page}>
        <div className="wrap flex flex-1 flex-col justify-center gap-8 lg:gap-[5svh]">
          <h2 className={cn(heading, "lg:text-right")}>
            <span className="text-primary dark:text-[#4f83ff]">공고 찾기부터</span>
            <br />
            면접까지 이어서 해요
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:h-[min(30rem,56svh)] lg:grid-cols-4">
            {SERVICES.map(({ title, body, href, art }, i) => (
              <li key={title} className={cn("h-64 lg:h-auto", i % 2 === 1 ? "lg:pt-10" : "lg:pb-10")}>
                <Link
                  href={href}
                  className="not-dark:shadow-(--lift) group relative isolate flex h-full flex-col justify-between gap-6 overflow-hidden rounded-3xl border border-(--glass-border) dark:border-white/10 p-5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <ThemeArt
                    art={art}
                    fill
                    sizes="(min-width: 1024px) 30rem, 100vw"
                    className="-z-10 object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none"
                  />
                  <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(rgb(245_248_255/0.95),transparent_40%,rgb(245_248_255/0.8)_65%,#f5f8ff_90%)] dark:bg-[linear-gradient(rgb(2_3_6/0.7),transparent_35%,transparent_50%,rgb(2_3_6/0.94)_82%)]" />
                  <span className="flex items-start justify-between gap-3">
                    <h3 className="text-2xl leading-snug font-semibold tracking-[-0.02em] break-keep">{title}</h3>
                    <Arrow className="bg-paper text-ink" />
                  </span>
                  <span className="text-sm leading-relaxed break-keep text-foreground/85 dark:text-white/85">{body}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-label={PAGES[3]} className={cn(page, "bg-background dark:bg-transparent")}>
        <div aria-hidden className="absolute inset-y-0 right-0 -z-10 w-full opacity-40 lg:w-3/5 lg:opacity-100">
          <ThemeArt art="rings" fill sizes="(min-width: 1024px) 60vw, 100vw" className="mask-[radial-gradient(closest-side,#000_45%,transparent)] object-cover" />
        </div>
        <div className="wrap flex flex-1 flex-col justify-between gap-10 lg:pt-[8svh]">
          <div>
            <h2 className={cn(heading, "text-5xl sm:text-6xl lg:text-[clamp(4rem,10svh,6rem)]")}>
              공고 하나만 담아도
              <br />
              <span className="font-extralight">준비가 시작돼요</span>
            </h2>
            <PillLink href="/postings" tone="blue" className="mt-8">
              공고 보러 가기
            </PillLink>
          </div>
          <dl aria-label="유형별 공고 수" className="glass grid grid-cols-2 gap-x-4 gap-y-6 rounded-3xl p-6 sm:grid-cols-4 lg:grid-cols-7 lg:p-8">
            {counts.map(([label, count]) => (
              <div key={label} className="flex flex-col-reverse gap-2">
                <dt className="text-sm text-foreground/75 dark:text-white/75">{label}</dt>
                <dd className={cn(number, "text-4xl")}>{count ?? "-"}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <nav
        aria-label="소개 화면 넘기기"
        className="fixed top-1/2 right-1 z-10 min-[1400px]:right-5 hidden -translate-y-1/2 lg:block"
      >
        <ul>
          {PAGES.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                aria-label={label}
                aria-current={i === active ? "true" : undefined}
                onClick={() => goTo(i)}
                className="group grid size-6 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <span className={cn("w-1.5 rounded-full bg-foreground/35 transition-all duration-500 group-hover:bg-foreground", i === active ? "h-5 bg-foreground" : "h-1.5")} />
              </button>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}

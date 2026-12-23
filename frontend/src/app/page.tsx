"use client";

import { ArrowUpRight } from "lucide-react";
import { ThemeArt } from "@/components/theme-art";
import type { ArtName } from "@/lib/art";
import Link from "next/link";
import { MergeStory } from "@/components/merge-story";
import { useApp } from "@/hooks/use-app";
import { PrepLine } from "@/components/prep-line";
import { useStart } from "@/hooks/use-start";
import { usePageScroll } from "@/hooks/use-page-scroll";
import { TYPE_LABELS } from "@/lib/postings";
import type { PostingType } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGES = ["소개", "한 번에 준비하기", "할 수 있는 일", "모집 중인 공고"];

const SERVICES: { title: string; body: string; href: string; art: ArtName; objectPosition?: string }[] = [
  { title: "공고 고르기", body: "채용, 인턴, 부트캠프, 공모전을 한곳에서 봐요. 내 스펙과 겹치는 공고부터 보여요.", href: "/postings", art: "magnifier", objectPosition: "object-[75%_50%]" },
  { title: "일정 짜기", body: "마감일부터 거꾸로 할 일을 나눠요. 먼저 할 일과 시간이 모자란 공고도 알려 줘요.", href: "/plan", art: "cubes", objectPosition: "object-[78%_50%]" },
  { title: "서류와 면접", body: "자소서를 쓰고 평가받고, AI 면접을 연습해요.", href: "/saved", art: "mic" },
  { title: "준비 다시 쓰기", body: "불합격해도 해 둔 준비로 지원할 수 있는 다른 공고를 찾아 줘요.", href: "/saved", art: "rings" },
];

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

export default function LandingPage() {
  const { board } = useApp();
  const { start, checking, entering } = useStart();
  const { ref, active, goTo } = usePageScroll();
  const counts = (Object.keys(TYPE_LABELS) as PostingType[]).map((t) => [TYPE_LABELS[t], board?.postings.filter((p) => p.type === t).length] as const);

  return (
    <main ref={ref} data-pages className="flex-1 overflow-x-clip">
      <section aria-label={PAGES[0]} className={cn(page, "bg-background")}>
        {/* 원본마다 다른 모래줄기 위치를 화면 중앙에 맞춘다. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 mask-[radial-gradient(ellipse_65%_65%_at_50%_48%,#000_25%,transparent_85%)]">
          <div className="absolute top-0 left-1/2 h-full w-[max(100vw,177.78svh)] -translate-x-[64.4%] dark:-translate-x-[54.8%]">
            <ThemeArt art="hourglass" fill fetchPriority="high" sizes="(max-aspect-ratio: 16/9) 178vh, 100vw" className="object-cover opacity-50" />
          </div>
        </div>
        <div className="wrap flex flex-1 flex-col items-center justify-center gap-12 text-center lg:gap-[10svh]">
          <div className="relative isolate flex flex-col items-center gap-8">
            <div aria-hidden className="pointer-events-none absolute -inset-x-8 -inset-y-6 -z-10 bg-background/90 mask-[linear-gradient(to_right,transparent,#000_24px,#000_calc(100%-24px),transparent)]" />
            <h1 className="text-[1.875rem] leading-[1.4] font-semibold tracking-[-0.033em] break-keep sm:text-4xl lg:text-[clamp(2.5rem,4vw,3.75rem)] lg:whitespace-nowrap">
              공고부터 면접까지,{" "}
              <span className="inline-block">하나로 잇는 <span className="font-extralight">취업 준비</span></span>
            </h1>
            <button
              type="button"
              onClick={start}
              disabled={checking || entering}
              className={cn(
                "group inline-flex h-12 items-center justify-between gap-6 rounded-full pr-1.5 pl-6 font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring",
                PILLS.light[0],
                entering && "opacity-70",
              )}
            >
              {entering ? "들어가는 중…" : "시작하기"}
              <Arrow className={PILLS.light[1]} />
            </button>
          </div>
          <PrepLine />
        </div>
      </section>

      <section aria-label={PAGES[1]} className={page}>
        <div className="wrap flex flex-1 flex-col justify-center gap-8 lg:gap-[5svh]">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            <h2 className={heading}>
              공고마다 겹치는 준비는
              <br />
              <span className="text-primary dark:text-[#4f83ff]">한 번만 해요</span>
            </h2>
            <PillLink href="/plan" tone="line">
              내 일정 보기
            </PillLink>
          </div>
          <MergeStory active={active === 1} />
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
            {SERVICES.map(({ title, body, href, art, objectPosition }, i) => (
              <li key={title} className={cn("h-64 lg:h-auto", i % 2 === 1 ? "lg:pt-10" : "lg:pb-10")}>
                <Link
                  href={href}
                  className="not-dark:shadow-(--lift) group relative isolate flex h-full flex-col justify-between gap-6 overflow-hidden rounded-3xl border border-(--glass-border) dark:border-white/10 p-5 outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <ThemeArt
                    art={art}
                    fill
                    sizes="(min-width: 1024px) 30rem, 100vw"
                    className={cn("-z-10 object-cover transition-transform duration-700 ease-out group-hover:scale-105 motion-reduce:transition-none", objectPosition)}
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

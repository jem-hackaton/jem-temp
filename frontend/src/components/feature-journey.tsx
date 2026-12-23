"use client";

import { useRef } from "react";
import * as m from "motion/react-m";
import { useScroll, useTransform, type MotionValue } from "motion/react";
import { ArrowRight } from "lucide-react";
import { ThemeArt } from "@/components/theme-art";
import type { ArtName } from "@/lib/art";

const CHAPTERS: { title: string; body: string; art: ArtName }[] = [
  { title: "공고 찾기", body: "채용, 인턴, 부트캠프, 공모전을 한곳에서 봐요. 내 스펙과 겹치는 공고부터 보여요.", art: "magnifier" },
  { title: "일정 관리", body: "마감일부터 거꾸로 할 일을 나눠요. 먼저 할 일과 시간이 모자란 공고도 알려 줘요.", art: "cubes" },
  { title: "공부와 자격증", body: "일정 관리에서 준비할 시간에 맞춰 공부를 날짜별로 나누고, 마감 전에 볼 수 있는 시험을 찾아요.", art: "book" },
  { title: "자소서 쓰기", body: "일정 관리나 담은 공고에서 문항별로 초안을 쓰고, 평가받고, 고친 뒤 점수 변화를 봐요.", art: "papers" },
  { title: "취업 시뮬레이션", body: "가상 지원자와 함께 심사받고, 어떤 준비가 순위를 올리는지 확인해요.", art: "chairs" },
  { title: "AI 면접", body: "면접관의 질문에 말로 답하고, 끝나면 답변별 피드백을 받아요.", art: "mic" },
];

const ART_POSITION: Partial<Record<ArtName, string>> = {
  magnifier: "object-[100%_50%]",
  cubes: "object-[100%_50%]",
  book: "object-[100%_50%]",
  papers: "object-[95%_50%]",
  chairs: "object-[100%_50%]",
};

function Chapter({ chapter, index, progress }: { chapter: typeof CHAPTERS[number]; index: number; progress: MotionValue<number> }) {
  // 중앙에서는 패널이 평평해지고 숫자는 조금 늦게 지나간다.
  const distance = useTransform(progress, (value) => Math.max(-1, Math.min(1, value * 6 - index)));
  const rotateY = useTransform(distance, [-1, 0, 1], [7, 0, -7]);
  const markX = useTransform(distance, (value) => `calc(${value} * var(--mark-travel))`);

  return (
    <article className="grid h-svh w-screen shrink-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-3 overflow-clip border-l border-border px-7 pt-24 pb-14 motion-reduce:h-auto motion-reduce:min-h-svh motion-reduce:py-24 lg:grid-cols-[0.65fr_1fr_1fr] lg:grid-rows-1 lg:items-center lg:gap-[4vw] lg:px-[6vw] lg:pt-28 lg:pb-20">
      <m.p aria-hidden="true" style={{ x: markX }} className="min-w-0 text-[64px] leading-none font-semibold tracking-[-0.07em] text-brand [--mark-travel:12px] motion-reduce:transform-none! lg:text-[clamp(14rem,27vw,27rem)] lg:[--mark-travel:48px]">
        <span>0</span><span className="font-extralight text-foreground">{index}</span>
      </m.p>
      <div className="relative z-10 flex min-h-0 items-center justify-center perspective-[1200px] motion-reduce:py-6">
        <m.div style={{ rotateY }} className={`relative h-full max-h-[38svh] w-auto overflow-hidden border border-brand/30 bg-tint motion-reduce:h-[38svh] motion-reduce:transform-none! lg:h-[60svh] lg:max-h-[620px] ${chapter.art === "cubes" ? "aspect-[2/3] lg:w-auto" : "aspect-[3/4] lg:w-full"}`}>
          <ThemeArt art={chapter.art} fill sizes="(min-width: 1024px) 32vw, 70vw" className={`object-cover ${ART_POSITION[chapter.art] ?? "object-center"}`} />
        </m.div>
      </div>
      <div className="max-w-md">
        <h3 className="text-[32px] leading-tight font-semibold tracking-[-0.035em] break-keep lg:text-[clamp(2.5rem,3.6vw,3.5rem)]">{chapter.title}</h3>
        <p className="mt-3 text-[17px] leading-relaxed break-keep text-muted-foreground lg:mt-6 lg:text-lg">{chapter.body}</p>
      </div>
    </article>
  );
}

export function FeatureJourney() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  // 600svh 동안 이동한 뒤 마지막 50svh는 AI 면접 장면을 유지한다.
  const progress = useTransform(scrollYProgress, [0, 12 / 13], [0, 1]);
  const x = useTransform(progress, [0, 1], ["0%", "-85.7142857%"]);

  return (
    <section ref={ref} aria-label="할 수 있는 일" className="relative h-[750svh] bg-background motion-reduce:h-auto">
      <div className="sticky top-0 h-svh overflow-hidden motion-reduce:static motion-reduce:h-auto">
        <m.div style={{ x }} className="flex h-full w-[700vw] motion-reduce:h-auto motion-reduce:w-full motion-reduce:flex-col motion-reduce:transform-none!">
          <div className="flex h-svh w-screen shrink-0 flex-col justify-center gap-10 px-7 pt-24 pb-16 lg:px-[8vw]">
            <h2 className="text-[clamp(2.75rem,7vw,7rem)] leading-[1.15] font-semibold tracking-[-0.045em] break-keep">
              <span className="text-brand">공고 찾기부터</span><br />면접까지<span className="lg:hidden"><br /></span><span className="hidden lg:inline"> </span>이어서 해요
            </h2>
            <ArrowRight aria-hidden="true" className="size-9 text-brand motion-reduce:hidden" />
          </div>
          {CHAPTERS.map((chapter, i) => <Chapter key={chapter.title} chapter={chapter} index={i + 1} progress={progress} />)}
        </m.div>
        <div aria-hidden="true" className="absolute inset-x-7 bottom-6 motion-reduce:hidden lg:inset-x-[6vw]">
          <div className="h-0.5 bg-border"><m.div style={{ scaleX: progress }} className="h-full origin-left bg-brand" /></div>
          <div className="relative mt-2 h-4 text-xs tabular-nums text-muted-foreground">{CHAPTERS.map((_, i) => <span key={i} style={{ left: `${(i + 1) / CHAPTERS.length * 100}%` }} className={`absolute ${i === CHAPTERS.length - 1 ? "-translate-x-full" : "-translate-x-1/2"}`}>{String(i + 1).padStart(2, "0")}</span>)}</div>
        </div>
      </div>
    </section>
  );
}

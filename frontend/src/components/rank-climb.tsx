"use client";

import { useEffect, useRef, useState } from "react";
import * as m from "motion/react-m";
import { animate, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import { EASE, SPRING } from "@/components/motion";
import { byValue, type Effect, type Ranked } from "@/lib/committee";

const travel = (value: number) => Math.max(0, Math.min(1, (value - 0.12) / 0.76));

function ApplicantDot({ index, base, target, progress, step, horizontal }: {
  index: number; base: number; target: number; progress: MotionValue<number>;
  step: number; horizontal: boolean;
}) {
  const shift = useTransform(progress, (value) => {
    const position = base + (target - base) * travel(value);
    const offset = target < base && index >= target && index < base
      ? Math.max(0, Math.min(1, index + 1 - position))
      : target > base && index > base && index <= target
        ? -Math.max(0, Math.min(1, position - index + 1)) : 0;
    return offset * step * (horizontal ? -1 : 1);
  });
  return <m.circle data-applicant cx={horizontal ? -index * step : 0} cy={horizontal ? 0 : index * step}
    r={horizontal ? 8 : 5} style={horizontal ? { x: shift } : { y: shift }} className="fill-muted-foreground/60" />;
}

export function RankClimb({ ranking, effects }: { ranking: Ranked[]; effects: Effect[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 100, horizontal: false });
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, horizontal: window.innerWidth >= 1024 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [effects.length]);
  const preference = useReducedMotion();
  const [mediaReduced, setMediaReduced] = useState<boolean | null>(null);
  const reduced = mediaReduced ?? preference;
  const progress = useMotionValue(0);
  const run = useRef(0);
  const [active, setActive] = useState<Effect | null>(null);
  const [shown, setShown] = useState<Effect | null>(null);
  const [settled, setSettled] = useState(true);
  const me = ranking.find((applicant) => applicant.me);
  const baseRank = effects[0]?.rank_before ?? me?.rank ?? 1;
  const base = Math.max(0, Math.min(ranking.length - 1, baseRank - 1));
  const target = Math.max(0, Math.min(ranking.length - 1, (shown?.rank ?? baseRank) - 1));
  // 동순위는 배열 순서를 지키고, 내 위치는 기준 순위에 맞춰요.
  const queue = ranking.filter((applicant) => !applicant.me).sort((a, b) => a.rank - b.rank);
  if (me) queue.splice(base, 0, me);
  const horizontal = size.horizontal;
  const step = horizontal ? (size.width - 64) / Math.max(1, queue.length - 1) : 14;
  const distance = (target - base) * step;
  const lift = horizontal ? 60 : 26;
  const across = useTransform(progress, (value) => distance * travel(value) * (horizontal ? -1 : 1));
  const arc = useTransform(progress, (value) => {
    if (target === base) return 0;
    const settle = Math.max(0, Math.min(1, (value - 0.88) / 0.12));
    return -lift * Math.sin(Math.PI * value) ** 2 + 3 * Math.sin(Math.PI * settle) ** 2;
  });
  const count = useTransform(progress, (value) => Math.round(baseRank + ((shown?.rank ?? baseRank) - baseRank) * travel(value)));
  const label = useTransform(count, (value) => `나 ${value}위`);
  const traceOpacity = useTransform(progress, [0, 0.12, 1], [0, 0.25, 0.25]);

  useEffect(() => () => {
    run.current += 1;
    progress.stop();
  }, [progress]);

  useEffect(() => {
    // 설치된 훅은 최초 설정만 읽어서, 도중에 움직임을 꺼도 즉시 마쳐요.
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = (event: MediaQueryListEvent) => {
      setMediaReduced(event.matches);
      if (!event.matches) return;
      run.current += 1;
      progress.stop();
      setShown(active);
      progress.set(active ? 1 : 0);
      setSettled(true);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [active, progress]);

  async function choose(effect: Effect) {
    const next = active === effect ? null : effect;
    const ticket = ++run.current;
    progress.stop();
    setActive(next);
    setSettled(false);
    if (!reduced && progress.get() > 0) {
      await animate(progress, 0, { duration: 0.32, ease: EASE });
      if (ticket !== run.current) return;
    }
    progress.set(0);
    setShown(next);
    // 새 비교는 언제나 기준 순위에서 시작해요.
    if (next) {
      if (reduced || next.rank === baseRank) progress.set(1);
      else {
        await animate(progress, 1, { duration: 2, ease: "linear" });
        if (ticket !== run.current) return;
      }
    }
    setSettled(true);
  }

  if (!effects.length || !me) return null;

  const result = active ? `${active.rank}위${active.rank === baseRank ? " 그대로" : ""}` : `${baseRank}위`;
  const change = baseRank - (active?.rank ?? baseRank);

  const originX = horizontal ? size.width - 32 : 54;
  const originY = horizontal ? 112 : 28;
  const start = horizontal ? -base * step : base * step;
  const end = horizontal ? -target * step : target * step;
  const path = horizontal
    ? `M ${start} 0 C ${start} -80 ${end} -80 ${end} 0`
    : `M 0 ${start} C -35 ${start} -35 ${end} 0 ${end}`;

  return (
    <section aria-label="순위 변화" className="panel p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">준비 하나, 달라지는 순위</h2>
        <span className="text-xs text-muted-foreground">취업 시뮬레이션 · {ranking.length}명</span>
      </div>
      <div className="grid grid-cols-[100px_minmax(0,1fr)] gap-x-3 lg:grid-cols-1">
        <div ref={stage} aria-hidden="true" className="relative row-span-2 w-full lg:order-2 lg:row-span-1" style={{ height: horizontal ? 158 : (queue.length - 1) * 14 + 58 }}>
          <svg width="100%" height="100%" className="overflow-visible">
            <g transform={`translate(${originX} ${originY})`}>
              <path d={horizontal ? `M ${-(queue.length - 1) * step} 0 H 0` : `M 0 0 V ${(queue.length - 1) * step}`} className="stroke-border" />
              {target !== base && <>
                <m.path d={path} fill="none" strokeWidth="2" style={{ opacity: traceOpacity }} className="stroke-brand" />
                <m.circle cx={horizontal ? start : 0} cy={horizontal ? 0 : start} r={horizontal ? 13 : 10} fill="none" strokeWidth="1.5" style={{ opacity: traceOpacity }} className="stroke-brand" />
              </>}
              {queue.map((applicant, index) => applicant.me ? (
                <m.g key={applicant.number} data-me style={horizontal ? { x: across, y: arc } : { x: arc, y: across }}>
                  <g transform={horizontal ? `translate(${start} 0)` : `translate(0 ${start})`}>
                    <circle r={horizontal ? 13 : 9} className="fill-primary stroke-background" strokeWidth="2" />
                    <m.text y={horizontal ? -24 : -16} textAnchor="middle" paintOrder="stroke" strokeWidth="6" strokeLinejoin="round" className="fill-brand stroke-card text-sm font-semibold tabular-nums">{label}</m.text>
                  </g>
                </m.g>
              ) : <ApplicantDot key={applicant.number} index={index} base={base} target={target} progress={progress} step={step} horizontal={horizontal} />)}
              <text y={horizontal ? 32 : -17} textAnchor="middle" className="fill-foreground text-xs font-semibold">1위</text>
              <text x={horizontal ? -(queue.length - 1) * step : 0} y={horizontal ? 32 : (queue.length - 1) * step + 26} textAnchor="middle" className="fill-muted-foreground text-xs">{queue.length}위</text>
            </g>
          </svg>
        </div>
        <div className="min-w-0 lg:order-1 lg:relative lg:pr-[60%]">
          <p className="text-xs text-muted-foreground">서류 순위 · 기준 {baseRank}위</p>
          <div aria-hidden="true" className="flex items-baseline gap-1 tabular-nums">
            <m.span className="text-6xl leading-tight font-semibold tracking-[-0.05em] lg:text-7xl">{count}</m.span>
            <span className="text-lg font-medium">위</span>
          </div>
          <p role="status" className="min-h-6 text-sm font-medium text-brand">
            {settled ? active ? `${result}${change > 0 ? ` · ${change}계단 올라요` : change < 0 ? ` · ${-change}계단 내려요` : ""}` : "준비를 골라 비교해 보세요" : "순위를 다시 보고 있어요"}
          </p>
          <p className="mt-1 min-h-9 text-sm leading-relaxed text-muted-foreground lg:absolute lg:top-2 lg:right-0 lg:max-w-[45%]">
            {active && active.final_rank != null && `면접까지 합친 최종 순위 ${active.final_before === active.final_rank ? `${active.final_rank}위 그대로` : `${active.final_before}위 → ${active.final_rank}위`}`}
          </p>
        </div>
        <div className="min-w-0 lg:order-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap" aria-label="준비별 비교">
            {[...effects].sort(byValue).map((effect, index) => (
              <m.button key={index} type="button" aria-pressed={active === effect} onClick={() => void choose(effect)}
                whileTap={reduced ? undefined : { scale: 0.98 }} transition={SPRING}
                className={`min-h-10 min-w-0 rounded-xl border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring lg:flex-1 lg:basis-[21%] ${active === effect ? "border-transparent bg-primary text-white dark:bg-paper dark:text-ink" : "border-border bg-tint hover:border-foreground/30"}`}>
                <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold break-keep">{effect.title}</span>
                  <span className="shrink-0 text-xs tabular-nums">{effect.hours}시간</span>
                </span>
                <span className={`mt-1 block text-xs tabular-nums ${active === effect ? "text-white/85 dark:text-ink/70" : "text-muted-foreground"}`}>
                  서류 {effect.rank}위{effect.rank === baseRank ? " 그대로" : ""}
                  {effect.best !== effect.worst && ` · 범위 ${effect.best}~${effect.worst}위`}
                </span>
              </m.button>
            ))}
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs leading-relaxed break-keep text-muted-foreground">각 준비를 따로 3번 심사한 중앙값이에요. 효과는 합치지 않아요. 다시 누르면 기준 순위로 돌아가요.</p>
      <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed break-keep text-muted-foreground">가상 지원자와 비교한 순위예요. 실제 합격률을 뜻하지 않아요.</p>
    </section>
  );
}

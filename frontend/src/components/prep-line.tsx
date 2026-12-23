"use client";

import * as m from "motion/react-m";
import { useReducedMotion } from "motion/react";
import { Search, CalendarDays, BookOpen, FilePenLine, ChartNoAxesColumnIncreasing, Mic } from "lucide-react";
import type { CSSProperties } from "react";
import { EASE } from "@/components/motion";

const STEPS = [
  { title: "공고 찾기", line: "내 스펙과 맞는 공고부터", icon: Search, slot: 2, y: 30, rotate: -12 },
  { title: "일정 관리", line: "마감일부터 거꾸로", icon: CalendarDays, slot: -1, y: -20, rotate: 9 },
  { title: "공부와 자격증", line: "일정 관리에서 나눠서", icon: BookOpen, slot: 3, y: 36, rotate: -8 },
  { title: "자소서 쓰기", line: "담은 공고에서 평가까지", icon: FilePenLine, slot: -2, y: -24, rotate: 12 },
  { title: "취업 시뮬레이션", line: "지원 전에 내 순위 확인", icon: ChartNoAxesColumnIncreasing, slot: -1, y: 24, rotate: -10 },
  { title: "AI 면접", line: "말로 답하고 피드백까지", icon: Mic, slot: -1, y: -12, rotate: 7 },
];

export function PrepLine() {
  const reduced = useReducedMotion();

  return (
    <div className="relative mx-auto w-full max-w-sm px-4 text-left lg:max-w-6xl lg:px-6">
      <m.div
        aria-hidden="true"
        initial={{ scaleX: 0, scaleY: 0 }}
        animate={{ scaleX: 1, scaleY: 1 }}
        transition={{ duration: reduced ? 0 : 2.1, delay: reduced ? 0 : 0.45, ease: EASE }}
        className="absolute inset-y-6 left-[21px] w-px origin-top bg-brand motion-reduce:transform-none! lg:inset-x-6 lg:top-auto lg:bottom-1.5 lg:h-px lg:w-auto lg:origin-left"
      />
      <ol aria-label="취뽀챌린저가 도와주는 것" className="grid gap-2 lg:grid-cols-6 lg:gap-3">
        {STEPS.map(({ title, line, icon: Icon, slot, y, rotate }, i) => (
          <li key={title} className="relative pl-5 lg:pb-7 lg:pl-0">
            {/* 첫 렌더 값은 공통으로 두고, 모션 축소는 CSS로도 즉시 반영한다. */}
            <m.div
              initial={{ x: "var(--scatter-x)", y: "var(--scatter-y)", rotate }}
              animate={{ x: 0, y: 0, rotate: 0 }}
              transition={{ duration: reduced ? 0 : 2, delay: reduced ? 0 : 0.2 + i * 0.07, ease: EASE }}
              style={{ "--offset": `calc(${slot * 100}% + ${slot * 12}px)`, "--rise": `${y}px`, "--mobile-x": i % 2 ? "-4px" : "4px", "--mobile-y": i % 2 ? "-8px" : "8px" } as CSSProperties}
              className={`relative flex min-h-12 items-center gap-3 rounded-xl border bg-card px-2 py-1 [--scatter-x:var(--mobile-x)] [--scatter-y:var(--mobile-y)] motion-reduce:transform-none! lg:min-h-36 lg:flex-col lg:items-start lg:gap-3 lg:px-3 lg:py-4 lg:[--scatter-x:var(--offset)] lg:[--scatter-y:var(--rise)] ${i === 5 ? "border-brand/40 bg-linear-to-b from-brand/10 to-transparent" : "border-border shadow-(--lift)"}`}
            >
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-tint text-brand">
                <Icon className="size-4" />
              </span>
              <div>
                <p className="text-base leading-tight font-semibold tracking-tight lg:text-[17px]">{title}</p>
                <p className="mt-0.5 text-[13px] leading-snug break-keep text-muted-foreground lg:mt-2">{line}</p>
              </div>
            </m.div>
            <m.span
              aria-hidden="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduced ? 0 : 0.2, delay: reduced ? 0 : 1.3 + i * 0.2, ease: EASE }}
              className="absolute top-1/2 left-0 size-3 -translate-y-1/2 rounded-full bg-brand motion-reduce:opacity-100! lg:top-auto lg:bottom-0 lg:left-1/2 lg:-translate-x-1/2 lg:translate-y-0"
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

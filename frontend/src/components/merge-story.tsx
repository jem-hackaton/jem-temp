"use client";

import * as m from "motion/react-m";
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { EASE, SPRING } from "@/components/motion";

const PREPARATIONS = [
  { title: "SQL 연습", hours: 20, contact: 0.85 },
  { title: "Docker 익히기", hours: 8, contact: 1.35 },
];

function StoryRun({ started }: { started: boolean }) {
  const reduced = useReducedMotion();
  const [total, setTotal] = useState(68);
  const [done, setDone] = useState(false);
  const finished = started && (reduced || done);

  useEffect(() => {
    if (!started || reduced) return;
    const count = animate(68, 40, {
      delay: 0.85,
      duration: 1.05,
      ease: EASE,
      onUpdate: (value) => setTotal(Math.round(value)),
      onComplete: () => setDone(true),
    });
    return () => count.stop();
  }, [started, reduced]);

  return (
    <>
      <div aria-hidden="true" className="grid grid-cols-2 gap-4 text-center text-base font-semibold sm:text-xl">
        <p>예시 A사</p>
        <p>예시 B사</p>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {PREPARATIONS.map(({ title, hours, contact }) => (
          <div key={title} className="relative min-h-0 flex-1">
            {[0, 1].map((side) => (
              <m.div
                key={side}
                aria-hidden="true"
                initial={reduced ? false : { x: 0, opacity: 1 }}
                animate={started ? {
                  x: reduced ? 0 : side === 0 ? "calc(50% + 8px)" : "calc(-50% - 8px)",
                  opacity: 0,
                } : { x: 0, opacity: 1 }}
                transition={reduced ? { duration: 0 } : {
                  x: { duration: 0.6, delay: contact - 0.6, ease: EASE },
                  opacity: { duration: 0.08, delay: contact },
                }}
                className={`absolute inset-y-0 flex w-[calc(50%-8px)] flex-col justify-center rounded-2xl border border-foreground/12 bg-card px-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 ${side === 0 ? "left-0" : "right-0"}`}
              >
                <span className="text-base font-semibold sm:text-2xl">{title}</span>
                <span className="text-lg font-semibold tabular-nums sm:text-3xl">{hours}<span className="ml-1 text-xs font-medium sm:text-base">시간</span></span>
              </m.div>
            ))}
            <m.div
              aria-hidden="true"
              initial={reduced ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: started ? 1 : 0, scale: started ? 1 : 0.96 }}
              transition={reduced ? { duration: 0 } : {
                opacity: { duration: 0.08, delay: contact },
                scale: { ...SPRING, velocity: 0.8, delay: contact },
              }}
              className="absolute inset-y-0 left-1/2 flex w-[calc(50%-8px)] -translate-x-1/2 flex-col justify-center rounded-2xl border border-brand/35 bg-paper px-3 text-ink sm:px-6"
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-sm font-semibold tracking-tight sm:text-2xl">{title}</span>
                <span className="shrink-0 text-base font-semibold tabular-nums sm:text-2xl">{hours}<span className="ml-0.5 text-[10px] font-medium sm:ml-1 sm:text-base">시간</span></span>
              </div>
              <span className="text-xs font-medium text-primary sm:text-sm">공고 2개 공통</span>
            </m.div>
          </div>
        ))}
        <div aria-hidden="true" className="grid min-h-0 flex-1 grid-cols-2 gap-4">
          {["A", "B"].map((company) => (
            <div key={company} className="flex flex-col justify-center rounded-2xl border border-foreground/12 bg-card px-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span className="text-base font-semibold sm:text-2xl">지원서 쓰기</span>
              <span className="text-lg font-semibold tabular-nums sm:text-3xl">6<span className="ml-1 text-xs font-medium sm:text-base">시간</span></span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-t border-foreground/12 pt-2">
        <div aria-hidden="true" className="flex items-baseline gap-2 sm:gap-4">
          <span className="text-xs text-muted-foreground sm:text-base">총 준비</span>
          <span className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{finished ? 40 : total}<span className="ml-1 text-sm font-medium sm:text-lg">시간</span></span>
        </div>
        <m.p
          aria-hidden="true"
          initial={false}
          animate={{ opacity: finished ? 1 : 0, y: finished || reduced ? 0 : 6 }}
          transition={{ duration: reduced ? 0 : 0.2, ease: EASE }}
          className="text-lg font-semibold text-brand sm:text-3xl"
        >28시간을 아껴요</m.p>
        <p role="status" className="sr-only">
          {finished
            ? "예시: SQL 20시간과 Docker 8시간은 공고 2개 공통이에요. 지원서는 각각 6시간이에요. 총 40시간으로, 28시간을 아껴요."
            : "예시 A사와 예시 B사를 각각 준비해요. 각각 SQL 연습 20시간, Docker 익히기 8시간, 지원서 쓰기 6시간으로 총 68시간이에요."}
        </p>
      </div>
    </>
  );
}

export function MergeStory({ active }: { active: boolean }) {
  const [started, setStarted] = useState(false);
  const [replay, setReplay] = useState(0);

  // 섹션을 다시 방문해도 재생하지 않고, 다시 보기에서만 장면을 새로 만들어요.
  if (active && !started) setStarted(true);

  return (
    <div aria-label="공고 두 개의 준비를 합치는 예시" className="flex h-[min(30rem,54svh)] w-full flex-col gap-3 rounded-3xl border border-foreground/12 bg-tint p-3 sm:px-6 sm:py-4">
      <div className="flex h-10 shrink-0 items-center justify-between gap-4">
        <p className="text-sm font-medium text-muted-foreground">예시 · 같은 준비는 한 번만 해요</p>
        <button
          type="button"
          onClick={() => { setStarted(true); setReplay((value) => value + 1); }}
          className="h-10 shrink-0 rounded-full px-3 text-sm font-semibold outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring"
        >다시 보기</button>
      </div>
      <StoryRun key={replay} started={started} />
    </div>
  );
}

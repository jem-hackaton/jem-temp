"use client";

import * as m from "motion/react-m";
import { animate, useReducedMotion, useInView } from "motion/react";
import { useEffect, useState, useRef } from "react";
import { EASE, SPRING } from "@/components/motion";

const PREPARATIONS = [
  { title: "SQL 연습", hours: 20, contact: 2.0 },
  { title: "Docker 익히기", hours: 8, contact: 2.5 },
];

export function ScheduleBoard() {
  const ref = useRef<HTMLDivElement>(null);
  const active = useInView(ref, { once: true, amount: 0.5 }); // 낮은 화면(가로로 눕힌 휴대폰)에서도 시작되게 절반만 본다
  const [replay, setReplay] = useState(0);
  return <div className="overflow-hidden rounded-[2rem] border border-border bg-card shadow-(--lift)">
    <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
      <div className="flex items-center gap-3"><span aria-hidden="true" className="flex gap-1">{[0, 1, 2].map(n => <i key={n} className="size-2 rounded-full bg-brand/40" />)}</span><span className="text-[15px] font-semibold">내 준비 일정 <span className="text-muted-foreground">· 예시</span></span></div>
      <button type="button" className="min-h-11 rounded-full px-3 text-[15px] font-semibold hover:bg-tint focus-visible:outline-2 focus-visible:outline-ring" onClick={() => setReplay(n => n + 1)}>다시 보기</button>
    </div>
    <div className="flex flex-wrap gap-3 border-b border-border bg-tint p-5 text-[15px]">{["예시 A사 · D-14", "예시 B사 · D-21"].map((label, i) => <m.span key={label} initial={false} animate={{ y: active ? 0 : 6 }} transition={{ delay: i * .2 }} className="rounded-full border border-border bg-card px-4 py-2">✓ {label} 담았어요</m.span>)}</div>
    <div className="grid gap-4 p-4 lg:grid-cols-[2fr_1fr] lg:p-6">
      <div ref={ref} className="flex min-h-[460px] flex-col gap-4 rounded-2xl bg-tint p-3 sm:p-5"><h3 className="font-semibold">할 일</h3><StoryRun key={replay} started={active || replay > 0} /></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <div className="rounded-2xl bg-tint p-5"><h3 className="font-semibold">진행 중</h3><div className="mt-4 rounded-xl border border-border bg-card p-4"><p className="text-[15px] text-muted-foreground">예시 A사 · D-14</p><p className="mt-2 font-semibold">포트폴리오 정리</p><p className="mt-3 text-[15px] text-brand">오늘 할 일부터 차근차근</p></div></div>
        <div className="rounded-2xl bg-tint p-5"><h3 className="font-semibold">완료</h3><div className="mt-4 rounded-xl border border-brand/30 bg-card p-4"><p className="text-[15px] text-brand">✓ 스펙 등록</p><p className="mt-2 text-[15px] text-muted-foreground">해 둔 준비는 다음 공고에도 이어져요.</p></div></div>
      </div>
    </div>
  </div>;
}

function StoryRun({ started }: { started: boolean }) {
  const reduced = useReducedMotion();
  const [total, setTotal] = useState(68);
  const [done, setDone] = useState(false);
  const finished = started && (reduced || done);

  useEffect(() => {
    if (!started || reduced) return;
    const count = animate(68, 40, {
      delay: 2.0,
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
                initial={{ x: 0, opacity: 1 }}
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
                <span className="text-lg font-semibold tabular-nums sm:text-3xl">{hours}<span className="ml-1 text-[15px] font-medium sm:text-base">시간</span></span>
              </m.div>
            ))}
            <m.div
              aria-hidden="true"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: started ? 1 : 0, scale: started ? 1 : 0.96 }}
              transition={reduced ? { duration: 0 } : {
                opacity: { duration: 0.08, delay: contact },
                scale: { ...SPRING, velocity: 0.8, delay: contact },
              }}
              className="absolute inset-y-0 left-1/2 flex w-[calc(100%-16px)] -translate-x-1/2 sm:w-[calc(50%-8px)] flex-col justify-center rounded-2xl border border-brand/35 bg-paper px-3 text-ink sm:px-6"
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[15px] font-semibold tracking-tight sm:text-2xl">{title}</span>
                <span className="shrink-0 text-base font-semibold tabular-nums sm:text-2xl">{hours}<span className="ml-0.5 text-[13px] font-medium sm:ml-1 sm:text-base">시간</span></span>
              </div>
              <span className="text-[15px] font-medium text-primary sm:text-[15px]">공고 2개 공통</span>
            </m.div>
          </div>
        ))}
        <div aria-hidden="true" className="grid min-h-0 flex-1 grid-cols-2 gap-4">
          {["A", "B"].map((company) => (
            <div key={company} className="flex flex-col justify-center rounded-2xl border border-foreground/12 bg-card px-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span className="text-base font-semibold sm:text-2xl">지원서 쓰기</span>
              <span className="text-lg font-semibold tabular-nums sm:text-3xl">6<span className="ml-1 text-[15px] font-medium sm:text-base">시간</span></span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-t border-foreground/12 pt-2">
        <div aria-hidden="true" className="flex items-baseline gap-2 sm:gap-4">
          <span className="text-[15px] text-muted-foreground sm:text-base">총 준비</span>
          <span className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">{finished ? 40 : total}<span className="ml-1 text-[15px] font-medium sm:text-lg">시간</span></span>
        </div>
        <m.p
          aria-hidden="true"
          initial={false}
          animate={{ opacity: finished ? 1 : 0, y: finished ? 0 : 6 }}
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


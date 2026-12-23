"use client";

import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

function Seconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return <>{seconds}초 지났어요. </>;
}

/** AI를 기다리는 동안 결과가 나올 자리에 두고, 지금 무엇을 하는지 보여 준다. 화면 밖에 있으면 보이는 곳까지 움직인다 */
export function Waiting({ text, note, steps, current = 0, timed, className }: {
  text: string;
  note?: string;
  steps?: string[]; // 단계가 있으면 current가 지금 단계다
  current?: number;
  timed?: boolean; // 오래 걸리는 일은 지난 시간도 보여 준다
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.scrollIntoView({ block: "nearest", behavior: calm ? "instant" : "smooth" });
  }, []);
  return (
    <div ref={box} className={cn("scroll-mt-32 scroll-mb-6 text-center", className)}>
      <LoaderCircle aria-hidden className="mx-auto size-10 animate-spin text-brand motion-reduce:animate-none" />
      <p role="status" className="mt-3 text-lg font-semibold break-keep">
        {text}
      </p>
      {(timed || note) && (
        <p className="mt-1 text-sm break-keep text-muted-foreground tabular-nums">
          {timed && <Seconds />}
          {note}
        </p>
      )}
      {steps && (
        <ol className={cn("mt-5 grid gap-2 text-left", steps.length > 3 ? "sm:grid-cols-4" : "grid-cols-3")}>
          {steps.map((name, i) => (
            <li key={name} aria-current={i === current ? "step" : undefined} className={cn("flex flex-col justify-between gap-3 rounded-2xl bg-tint p-3 sm:p-4", i === current && "ring-2 ring-primary")}>
              <span className="flex items-center gap-2 text-sm font-semibold break-keep">
                {i < current ? <Check aria-label="완료" className="size-4 shrink-0 text-brand" /> : <span className="tabular-nums">{i + 1}</span>}
                {name}
              </span>
              <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
                <span className={cn("block h-full rounded-full bg-primary", i < current ? "w-full" : i === current ? "w-2/3 animate-pulse motion-reduce:animate-none" : "w-0")} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

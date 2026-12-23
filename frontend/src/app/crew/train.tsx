"use client";

import { TrainFront } from "lucide-react";
import * as m from "motion/react-m";
import { useState } from "react";
import { SPRING } from "@/components/motion";
import type { CrewView } from "@/lib/types";

const STOPS = 5; // 한 번에 보여 주는 역의 수

/** 크루가 끝낸 준비 시간만큼 열차가 나아간다 */
export function Train({ crew }: { crew: CrewView }) {
  const { hours, station_hours: gap } = crew;
  const span = gap * STOPS;
  const from = Math.floor(Math.max(0, hours - 1) / span) * span; // 마지막 역에 도착하면 다음 구간으로 바로 넘기지 않는다
  const left = gap - (hours % gap);
  const arrived = hours > 0 && hours % gap === 0;

  // 화면을 보는 동안 나아간 만큼 알린다
  const [seen, setSeen] = useState({ hours, moved: 0 });
  if (seen.hours !== hours) setSeen({ hours, moved: hours - seen.hours });

  return (
    <section aria-label="크루 열차" className="feature p-6 sm:p-10">
      <p className="font-medium">함께 {hours}시간을 달렸어요</p>
      <h2 className="feature-title mt-2 break-keep">
        {arrived ? `${hours}시간 역에 도착했어요` : hours ? `다음 역까지 ${left}시간 남았어요` : "준비를 하나 끝내면 열차가 출발해요"}
      </h2>
      <div aria-hidden className="relative mx-5 mt-14 h-12 sm:mx-8">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-foreground/25" />
        <m.div
          key={`line-${from}`}
          className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-paper"
          initial={{ width: "0%" }}
          animate={{ width: `${((hours - from) / span) * 100}%` }}
          transition={SPRING}
        />
        {Array.from({ length: STOPS + 1 }, (_, i) => {
          const at = from + i * gap;
          return (
            <div key={at} className="absolute top-1/2 -translate-1/2" style={{ left: `${(i / STOPS) * 100}%` }}>
              <span className={`block size-4 rounded-full border-3 border-paper ${at <= hours ? "bg-paper" : "bg-primary"}`} />
              <span className="absolute top-8 left-1/2 -translate-x-1/2 text-xs font-medium whitespace-nowrap tabular-nums sm:text-sm">
                {at ? `${at}시간` : "출발"}
              </span>
            </div>
          );
        })}
        <m.div
          key={`train-${from}`}
          className="absolute top-1/2 -mt-6 -ml-6 grid size-12 place-items-center rounded-2xl bg-paper text-primary shadow-lg"
          initial={{ left: "0%" }}
          animate={{ left: `${((hours - from) / span) * 100}%` }}
          transition={SPRING}
        >
          <TrainFront className="size-7" />
        </m.div>
      </div>
      <p role="status" className="mt-10 min-h-6 text-sm font-semibold">
        {seen.moved > 0 && `방금 열차가 ${seen.moved}시간 나아갔어요`}
      </p>
    </section>
  );
}

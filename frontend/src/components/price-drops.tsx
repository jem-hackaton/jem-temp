"use client";

import { useEffect, useState } from "react";
import * as m from "motion/react-m";
import { animate, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { EASE, SPRING } from "@/components/motion";
import type { PriceDrop } from "@/components/price";

function TimeChange({ drop, delay }: { drop: PriceDrop; delay: number }) {
  const reduced = useReducedMotion();
  const value = useMotionValue(reduced ? drop.to : drop.from);
  const rounded = useTransform(value, (n) => Math.round(n));

  useEffect(() => {
    if (reduced) {
      value.set(drop.to);
      return;
    }
    const controls = animate(value, drop.to, { delay, duration: 0.65, ease: EASE });
    return () => controls.stop();
  }, [delay, drop.to, reduced, value]);

  return (
    <span className="whitespace-nowrap text-xs tabular-nums">
      <span className="sr-only">예상 {drop.from}시간 → {drop.to}시간</span>
      <span aria-hidden="true">
        예상 {drop.from}시간 → <strong className="ml-1 text-2xl font-semibold text-brand"><m.span>{reduced ? drop.to : rounded}</m.span>시간</strong>
      </span>
    </span>
  );
}

function Announcement({ text, duration }: { text: string; duration: number }) {
  const reduced = useReducedMotion();
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setFinished(true), duration * 1000);
    return () => window.clearTimeout(timer);
  }, [duration]);
  return reduced || finished ? text : null;
}

function Connector({ index }: { index: number }) {
  const reduced = useReducedMotion();
  const end = 32 + index * 64;
  const arrival = 0.75 + index * 0.07;
  const path = index === 0 ? "M0 32 H24" : `M0 32 H6 Q12 32 12 38 V${end - 6} Q12 ${end} 18 ${end} H24`;
  return (
    <svg className="absolute top-0 left-0 overflow-visible" width="24" height={end + 4} fill="none">
      <path d={path} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.2" />
      {index === 0 ? (
        <m.path d={path} stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ transformOrigin: "0px 32px" }} initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: reduced ? 0 : 0.18, duration: reduced ? 0 : arrival - 0.18, ease: "linear" }} />
      ) : [
        { d: "M0 32 H6", at: 0, span: 0.08, axis: "scaleX", origin: "0px 32px" },
        { d: "M6 32 Q12 32 12 38", at: 0.08, span: 0.1, axis: "opacity", origin: "0px 0px" },
        { d: `M12 38 V${end - 6}`, at: 0.18, span: 0.54, axis: "scaleY", origin: "12px 38px" },
        { d: `M12 ${end - 6} Q12 ${end} 18 ${end}`, at: 0.72, span: 0.12, axis: "opacity", origin: "0px 0px" },
        { d: `M18 ${end} H24`, at: 0.84, span: 0.1, axis: "scaleX", origin: `18px ${end}px` },
      ].map((part, i) => (
        <m.path key={i} d={part.d} stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ transformOrigin: part.origin }} initial={reduced ? false : { [part.axis]: 0 }} animate={{ [part.axis]: 1 }} transition={{ delay: reduced ? 0 : 0.18 + (arrival - 0.18) * part.at, duration: reduced ? 0 : (arrival - 0.18) * part.span, ease: "linear" }} />
      ))}
      {!reduced && <m.circle r="2.5" fill="currentColor" initial={{ x: 0, y: 32, opacity: 0 }} animate={index === 0 ? { x: [0, 24, 24], y: [32, 32, 32], opacity: [1, 1, 0] } : { x: [0, 6, 10, 12, 12, 14, 18, 24, 24], y: [32, 32, 34, 38, end - 6, end - 2, end, end, end], opacity: [1, 1, 1, 1, 1, 1, 1, 1, 0] }} transition={{ delay: 0.18, duration: arrival - 0.18 + 0.06, times: index === 0 ? [0, 0.9, 1] : [0, 0.08, 0.12, 0.18, 0.72, 0.78, 0.84, 0.94, 1], ease: "linear" }} />}
    </svg>
  );
}

export function PriceDrops({
  title,
  drops,
  names,
  onClose,
}: {
  title: string | null;
  drops: PriceDrop[];
  names: Map<string, string>;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const scene = JSON.stringify([title, drops]);
  const finish = (title ? 0.75 : 0.18) + Math.max(0, drops.length - 1) * 0.07 + 0.82;
  const heading = `공고 ${drops.length}개의 예상 시간이 줄었어요`;
  const message = title
    ? drops.length > 1 ? "한 번 준비하면 여러 공고에 쓰여요" : "끝낸 준비가 이 공고에 쓰여요"
    : "준비에 필요한 시간이 줄었어요";

  return (
    <>
      {/* 숫자 프레임과 분리해 최종 결과만 한 번 알린다. */}
      <div role="status" aria-atomic="true" className="sr-only">
        {drops.length > 0 && (
          <Announcement key={scene} duration={finish} text={`${heading}. ${title ? `${title} 완료. ` : ""}${drops.map((d) => `${names.get(d.id) ?? "공고"}, 예상 ${d.from}시간 → ${d.to}시간`).join(". ")}`} />
        )}
      </div>
      {drops.length > 0 && (
        <m.section
          key={scene}
          aria-label="준비 시간 변경"
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduced ? { duration: 0 } : SPRING}
          className="fixed inset-x-4 bottom-4 z-50 mx-auto max-h-[50vh] max-w-md sm:max-w-xl overflow-y-auto overscroll-contain rounded-2xl border border-brand/50 bg-card p-4 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold break-keep">{heading}</h2>
              <p className="mt-1 text-xs break-keep text-muted-foreground">{message}</p>
            </div>
            <button type="button" onClick={onClose} className="-mt-1 -mr-1 min-h-10 shrink-0 rounded-lg px-3 text-sm font-medium hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">닫기</button>
          </div>
          <div className={`relative mt-3 ${title ? "grid grid-cols-[88px_24px_minmax(0,1fr)] sm:grid-cols-[104px_24px_minmax(0,1fr)]" : ""}`}>
            {title && (
              <>
                <div className="relative col-start-1 row-start-1 self-start rounded-xl border bg-tint px-2 py-2.5">
                  <p className="flex items-center gap-1 text-xs font-medium text-brand">
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="m3 8 3 3 7-7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    준비 완료
                  </p>
                  <p className="mt-1 text-xs leading-4 [overflow-wrap:anywhere]">{title}</p>
                </div>
                {/* 64px 행과 24px 연결 통로를 공유해 크기 측정 없이 선을 붙인다. */}
                <div aria-hidden="true" className="pointer-events-none relative col-start-2 row-start-1 text-brand">
                  {drops.map((drop, i) => <Connector key={drop.id} index={i} />)}
                </div>
              </>
            )}
            <ul className={`min-w-0 ${title ? "col-start-3 row-start-1" : ""}`}>
              {drops.map((drop, i) => {
                const arrival = (title ? 0.75 : 0.18) + i * 0.07;
                return (
                  <li key={drop.id} className="relative flex h-16 min-w-0 flex-col justify-center border-b border-foreground/8 last:border-0">
                    {!reduced && <m.div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-lg bg-brand/15" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0] }} transition={{ delay: arrival, duration: 0.35, times: [0, 0.3, 1], ease: EASE }} />}
                    <p className="truncate text-xs text-muted-foreground" title={names.get(drop.id)}>{names.get(drop.id) ?? "공고"}</p>
                    <TimeChange drop={drop} delay={arrival + 0.12} />
                  </li>
                );
              })}
            </ul>
          </div>
        </m.section>
      )}
    </>
  );
}

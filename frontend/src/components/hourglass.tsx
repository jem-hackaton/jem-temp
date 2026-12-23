"use client";

import { useEffect, useRef } from "react";

const HALF = 9; // 위아래 각각의 줄 수
const RADIUS = 13; // 가장 넓은 곳의 반지름(글자 수)
const FRAMES = 160;

/** 글자로 그린 모래시계의 한 장면. t는 0(위가 가득)에서 1(아래가 가득) */
function draw(t: number, tick: number): string {
  const width = RADIUS * 2 + 1;
  const lines = ["=".repeat(width)];
  for (let y = 0; y < HALF * 2; y++) {
    const top = y < HALF;
    const fromNeck = top ? HALF - y : y - HALF + 1;
    const r = Math.round((fromNeck / HALF) ** 0.8 * (RADIUS - 1)) + 1;
    let line = "";
    for (let x = -RADIUS; x <= RADIUS; x++) {
      const d = Math.abs(x);
      if (d > r) line += " ";
      else if (d === r) line += top === x < 0 ? "\\" : "/";
      else {
        const slope = (d / RADIUS) * 2.5;
        const sand = top ? fromNeck <= (1 - t) * HALF + slope - 1 : HALF - fromNeck < t * HALF - slope;
        const stream = x === 0 && (!top || fromNeck <= 2) && t < 1;
        if (sand) line += "@%#*"[(x * 7 + y * 13 + 400) % 4];
        else if (stream) line += (y + tick) % 2 ? ":" : ".";
        else line += " ";
      }
    }
    lines.push(line);
  }
  return [...lines, "=".repeat(width)].join("\n");
}

const FIRST = draw(0.35, 0);

export function Hourglass({ className }: { className?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = Math.round(FRAMES * 0.35);
    const id = setInterval(() => {
      frame = (frame + 1) % (FRAMES + 12); // 다 떨어지면 잠깐 멈췄다가 뒤집는다
      if (ref.current) ref.current.textContent = draw(Math.min(1, frame / FRAMES), frame);
    }, 120);
    return () => clearInterval(id);
  }, []);
  return (
    <pre ref={ref} aria-hidden className={className}>
      {FIRST}
    </pre>
  );
}

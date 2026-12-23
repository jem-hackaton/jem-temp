"use client";

import { useEffect, useId } from "react";
import { useMotionValue } from "motion/react";
import * as m from "motion/react-m";

export function Mascot({ size = 160, mood = "idle" }: { size?: number; mood?: "idle" | "happy" | "thinking" }) {
  const id = useId();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      x.set((event.clientX / window.innerWidth - 0.5) * 5);
      y.set((event.clientY / window.innerHeight - 0.5) * 3);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [x, y]);
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 160 160" className="landing-drop max-w-full overflow-visible">
      <defs>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#d9f4ff" /><stop offset=".38" stopColor="#57baff" /><stop offset=".8" stopColor="#1a4fe0" /><stop offset="1" stopColor="#14399d" /></linearGradient>
        <linearGradient id={`${id}-shine`} x2="0.8" y2="1"><stop stopColor="white" stopOpacity=".9" /><stop offset="1" stopColor="white" stopOpacity="0" /></linearGradient>
      </defs>
      <ellipse cx="80" cy="147" rx="34" ry="5" fill="var(--brand)" opacity=".1" />
      <g className="landing-drop-body">
        <path d="M77 12C73 35 30 55 28 91C25 123 48 141 80 141C113 141 137 121 132 91C129 64 104 47 92 29C86 20 84 11 77 12Z" fill={`url(#${id}-body)`} stroke="#a9ddff" strokeWidth="1.5" />
        <path d="M73 33C60 49 40 66 39 86C38 98 47 99 50 89C53 67 64 55 77 43Z" fill={`url(#${id}-shine)`} />
        <m.g style={{ x, y }} className="motion-reduce:transform-none!">
          <g className="landing-eyes" style={{ transformOrigin: "80px 91px" }}>
            <ellipse cx="65" cy={mood === "thinking" ? 87 : 91} rx="4" ry="6" fill="#081c49" />
            <ellipse cx="96" cy="91" rx="4" ry="6" fill="#081c49" />
            <circle cx="66" cy="89" r="1.3" fill="white" /><circle cx="97" cy="89" r="1.3" fill="white" />
          </g>
          <path d={mood === "happy" ? "M71 106Q81 121 92 106" : "M75 108Q81 113 87 108"} fill="none" stroke="#081c49" strokeWidth="3" strokeLinecap="round" />
        </m.g>
      </g>
    </svg>
  );
}

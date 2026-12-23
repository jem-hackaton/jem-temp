"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const DURATION = 900;
const ease = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * 바퀴를 한 번 굴리거나 방향 키를 누르면 section 하나가 통째로 넘어간다.
 * 움직임을 줄이도록 설정했거나, 좁은 화면이거나, section이 화면보다 길면 보통 스크롤로 둔다.
 */
export function usePageScroll() {
  const ref = useRef<HTMLElement>(null);
  const frame = useRef(0);
  const [active, setActive] = useState(0);

  const pages = useCallback(() => Array.from(ref.current?.querySelectorAll<HTMLElement>(":scope > section") ?? []), []);

  const goTo = useCallback(
    (index: number) => {
      const page = pages()[index];
      if (!page) return;
      cancelAnimationFrame(frame.current);
      const from = window.scrollY;
      const to = page.getBoundingClientRect().top + from;
      if (reduced()) return window.scrollTo(0, to);
      const started = performance.now();
      const step = (now: number) => {
        const t = Math.min((now - started) / DURATION, 1);
        window.scrollTo({ top: from + (to - from) * ease(t), behavior: "instant" });
        frame.current = t < 1 ? requestAnimationFrame(step) : 0;
      };
      frame.current = requestAnimationFrame(step);
    },
    [pages],
  );

  useEffect(() => {
    const nearest = () => {
      const tops = pages().map((p) => Math.abs(p.getBoundingClientRect().top));
      return tops.indexOf(Math.min(...tops));
    };
    const enabled = () =>
      window.innerWidth >= 1024 && !reduced() && pages().every((p) => p.offsetHeight <= window.innerHeight + 2);

    let lastTime = 0;
    let lastSize = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY || !enabled()) return; // ctrl + 바퀴는 확대
      e.preventDefault();
      const size = Math.abs(e.deltaY);
      // 트랙패드는 손을 떼도 점점 작아지는 신호를 계속 보낸다. 새로 민 것과 마우스 바퀴만 센다
      const fresh = e.timeStamp - lastTime > 150 || size > lastSize * 1.4 || (size >= 80 && size === lastSize);
      lastTime = e.timeStamp;
      lastSize = size;
      if (!frame.current && fresh) goTo(nearest() + Math.sign(e.deltaY));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !enabled()) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      const onControl = !!(e.target as HTMLElement).closest("a, button");
      const down = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey && !onControl);
      const up = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey && !onControl);
      const edge = e.key === "Home" ? 0 : e.key === "End" ? pages().length - 1 : null;
      if (!down && !up && edge === null) return;
      e.preventDefault();
      if (edge !== null) goTo(edge);
      else if (!frame.current) goTo(nearest() + (down ? 1 : -1));
    };
    const onScroll = () => setActive(nearest());

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll);
    };
  }, [goTo, pages]);

  return { ref, active, goTo };
}

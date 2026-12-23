"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function usePageScroll() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const pages = useCallback(() => Array.from(ref.current?.querySelectorAll<HTMLElement>(":scope > section") ?? []), []);

  const goTo = useCallback((index: number) => {
    pages()[index]?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "start",
    });
  }, [pages]);

  useEffect(() => {
    const update = () => {
      const sections = pages();
      const index = sections.findIndex((section) => section.getBoundingClientRect().bottom > window.innerHeight / 2);
      setActive(index < 0 ? Math.max(0, sections.length - 1) : index);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [pages]);

  return { ref, active, goTo };
}

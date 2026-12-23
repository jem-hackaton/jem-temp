"use client";

import { Moon, Sun } from "lucide-react";

function toggle() {
  const dark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem("theme", dark ? "dark" : "light");
  } catch {
    // 저장이 막힌 브라우저에서는 지금 화면만 바꾼다
  }
}

/** 지금 모드는 <html>의 dark 클래스에만 있다. 아이콘은 CSS로 고른다 */
export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={toggle}
      className="glass grid size-11 shrink-0 place-items-center rounded-full text-foreground outline-none hover:text-brand focus-visible:ring-3 focus-visible:ring-ring"
    >
      <Sun aria-hidden className="hidden size-5 dark:block" />
      <Moon aria-hidden className="size-5 dark:hidden" />
      <span className="sr-only dark:hidden">다크모드로 바꾸기</span>
      <span className="sr-only not-dark:hidden">화이트모드로 바꾸기</span>
    </button>
  );
}

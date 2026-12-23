"use client";

import { Moon, Sun } from "lucide-react";
import { useRef } from "react";

function applyTheme(dark: boolean) {
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem("theme", dark ? "dark" : "light");
  } catch {
    // 저장이 막힌 브라우저에서는 지금 화면만 바꾼다
  }
}

async function decodeArt() {
  const visible = Array.from(document.querySelectorAll<HTMLImageElement>("img[data-theme-art]")).filter((img) => {
    const rect = img.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  });
  // 새 그림을 잠깐 기다리되 느린 네트워크가 전환을 붙잡지 않게 한다
  let timer: ReturnType<typeof setTimeout>;
  await Promise.race([
    Promise.allSettled(visible.map((img) => img.decode())),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, 180); }),
  ]).finally(() => clearTimeout(timer));
}

/** 지금 모드는 <html>의 dark 클래스에만 있다. 아이콘은 CSS로 고른다 */
export function ThemeToggle() {
  const pending = useRef<{ dark: boolean; x: number; y: number } | null>(null);

  async function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const root = document.documentElement;
    const rect = event.currentTarget.getBoundingClientRect();
    const running = pending.current !== null;
    pending.current = {
      dark: !(pending.current?.dark ?? root.classList.contains("dark")),
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    if (running) return;
    try {
      // 빠르게 여러 번 눌러도 마지막 선택까지 순서대로 반영한다
      while (pending.current.dark !== root.classList.contains("dark")) {
        const { dark, x, y } = pending.current;
        if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
          applyTheme(dark);
          continue;
        }
        root.setAttribute("data-theme-transition", "");
        const transition = document.startViewTransition(async () => {
          applyTheme(dark);
          await decodeArt();
        });
        try {
          await transition.ready;
          const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
          await root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 480, easing: "cubic-bezier(.2,.7,.2,1)", pseudoElement: "::view-transition-new(root)" },
          ).finished;
        } catch {
          // 캡처가 취소되어도 선택한 테마는 유지한다
          transition.skipTransition();
        } finally {
          await transition.finished.catch(() => {});
          root.removeAttribute("data-theme-transition");
        }
      }
    } finally {
      pending.current = null;
    }
  }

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

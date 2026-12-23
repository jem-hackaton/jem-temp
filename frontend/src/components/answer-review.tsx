"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

/** 답변을 끝낸 뒤 음성 인식 결과를 보여 주고, 제출할지 다시 말할지 고르게 한다. 글은 고칠 수 없다 (ADR 0033) */
export function AnswerReview({
  text,
  seconds,
  large,
  busy,
  onSubmit,
  onRetry,
}: {
  text: string;
  seconds: number;
  large: boolean; // 음성 면접은 걸으면서도 누르기 쉽게 버튼을 크게 한다
  busy: boolean;
  onSubmit: () => void;
  onRetry: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // 누른 버튼이 사라지므로 스크린리더와 키보드가 이어서 읽을 자리를 준다
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    // 질문은 되도록 남기고 두 버튼까지 보이는 만큼만 움직인다
    const node = section.current;
    if (!node) return;
    const margin = parseFloat(getComputedStyle(node).scrollMarginTop);
    node.scrollIntoView({
      block: node.offsetHeight + margin + 16 <= window.innerHeight ? "nearest" : "end",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }, []);
  const s = Math.round(seconds);
  const short = text.length <= 80;

  return (
    <section ref={section} aria-label="내 답변 확인" className={`relative mx-auto w-full min-w-0 max-w-3xl scroll-mt-32 scroll-mb-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200 md:scroll-mt-24 ${large ? "space-y-4" : "flex flex-col gap-4"}`}>
      <div className={large ? "space-y-4" : "flex min-h-0 flex-col gap-3 rounded-2xl border bg-background/95 p-4 text-foreground backdrop-blur-xl sm:absolute sm:inset-x-3 sm:bottom-[calc(100%+2rem)] sm:max-h-[calc(37.5cqw-0.75rem)]"}>
        <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 ref={title} tabIndex={-1} className="section-title">
            이렇게 답했어요
          </h3>
          <p className="text-sm text-muted-foreground">
            답변 시간 <span className="ml-1 tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>
          </p>
        </div>
        <p
          role="region"
          aria-label="받아 적은 답변"
          tabIndex={0}
          className={`overflow-y-auto leading-relaxed whitespace-pre-wrap text-foreground break-keep wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring ${large ? "max-h-[clamp(6rem,25svh,16rem)] rounded-2xl bg-tint p-5 sm:p-6" : "min-h-0 max-h-[25svh] rounded-sm sm:max-h-none"} ${short ? "text-xl font-medium sm:text-2xl" : "text-base sm:text-lg"}`}
        >
          {text}
        </p>
        <p className={`${large ? "text-sm" : "shrink-0 text-xs"} leading-relaxed text-muted-foreground`}>잘못 받아 적힌 곳이 있으면 다시 답변해 주세요.</p>
      </div>
      <div className={large ? "grid gap-3" : "grid gap-3 sm:grid-cols-[2fr_1fr]"}>
        <Button size="lg" className={large ? "h-20 w-full text-xl" : "w-full"} onClick={onSubmit} disabled={busy}>
          이 답변 제출하기
        </Button>
        <Button size="lg" variant="outline" className="w-full" onClick={onRetry} disabled={busy}>
          다시 답변하기
        </Button>
      </div>
    </section>
  );
}

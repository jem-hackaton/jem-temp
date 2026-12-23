"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { cn } from "@/lib/utils";

export const STEPS = [
  { href: "/spec", title: "스펙 등록", body: "학교, 기술, 프로젝트를 한 번만 적어요.", cta: "스펙 등록하기" },
  { href: "/postings", title: "공고 담기", body: "마음에 드는 공고를 담아요.", cta: "공고 담으러 가기" },
  { href: "/plan", title: "일정 확인", body: "마감일에 맞춰 할 일을 확인해요.", cta: "일정 확인하기" },
];

const PAGES = ["/spec", "/saved", "/plan"]; // 공고 찾기에서는 목록부터 보이게 띄우지 않는다 (2026-12-24 사용자 결정)
const SEEN = "plan-seen";

const subscribe = (change: () => void) => {
  window.addEventListener("storage", change);
  return () => window.removeEventListener("storage", change);
};

function readSeen() {
  try {
    return localStorage.getItem(SEEN) === "1";
  } catch {
    return false;
  }
}

/** 처음 쓰는 사람에게 지금 몇 단계인지와 다음 할 일을 알려 준다. 세 단계를 마치면 사라진다 */
export function StepGuide() {
  const pathname = usePathname();
  const { user, me } = useApp();
  const seen = useSyncExternalStore(subscribe, readSeen, () => false);
  const done = [!!me?.spec, !!me?.saved.length];
  const onPlan = pathname === "/plan" && done[0] && done[1];

  useEffect(() => {
    if (!onPlan) return;
    try {
      localStorage.setItem(SEEN, "1");
    } catch {
      // 저장이 막힌 브라우저에서는 안내가 한 번 더 보일 뿐이다
    }
  }, [onPlan]);

  // 불러오는 동안에는 단계를 알 수 없으니 보여 주지 않는다
  if (!PAGES.includes(pathname) || user === undefined || (user && !me)) return null;
  const steps = [...done, onPlan || (done[0] && done[1] && seen)];
  const current = steps.indexOf(false);
  if (current < 0 || onPlan) return null;
  const next = STEPS[current];
  const compact = pathname === "/saved"; // 공고 목록이 아래로 밀리지 않게 한 줄로 줄인다

  return (
    <section aria-label="시작 안내" className={cn("panel mb-4", compact ? "px-5 py-3" : "p-5 sm:p-6")}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {compact ? (
          <p className="min-w-0 flex-1 text-sm font-medium break-keep">
            3단계 중 {steps.filter(Boolean).length}단계를 마쳤어요
          </p>
        ) : (
          <p className="section-title">3단계만 하면 마감일에 맞춘 취업 준비 일정이 나와요</p>
        )}
        {pathname === next.href ? (
          <p className="text-sm font-semibold text-brand">지금 이 화면에서 {next.title}을 해 주세요</p>
        ) : (
          <Link href={next.href} className={buttonVariants({ size: compact ? "sm" : "default" })}>
            {next.cta}
          </Link>
        )}
      </div>
      {!compact && (
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li
              key={s.href}
              aria-current={i === current ? "step" : undefined}
              className={cn("flex gap-3 rounded-2xl bg-tint p-4 break-keep", i === current && "ring-2 ring-primary")}
            >
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold", steps[i] || i === current ? "bg-primary text-white" : "bg-muted")}>
                {steps[i] ? <Check aria-label="완료" className="size-4" /> : i + 1}
              </span>
              <span>
                <span className="block font-semibold">{s.title}</span>
                <span className="text-sm text-muted-foreground">{s.body}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

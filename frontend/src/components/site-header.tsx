"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { daysLeft, ddayLabel } from "@/lib/postings";
import { cn } from "@/lib/utils";

/** 맨 위 띠배너: 스펙이 없으면 등록 안내, 있으면 담은 공고 중 가장 빠른 마감 */
function Notice() {
  const { me } = useApp();
  const next = me?.saved
    .filter((s) => !s.rejected)
    .map((s) => ({ posting: s.posting, days: daysLeft(s.posting.deadline) }))
    .filter((s): s is typeof s & { days: number } => s.days !== null && s.days >= 0)
    .sort((a, b) => a.days - b.days)[0];
  const box =
    "flex min-h-11 items-center justify-center gap-3 rounded-lg bg-primary px-4 py-2 text-center text-primary-foreground text-sm font-semibold break-keep";

  if (me && !me.spec)
    return (
      <Link href="/spec" className={cn(box, "hover:underline")}>
        내 스펙을 등록하면 나와 겹치는 공고부터 보여 드려요.
      </Link>
    );
  if (next)
    return (
      <Link href="/plan" className={cn(box, "group")}>
        <span className="shrink-0">가장 빠른 마감</span>
        <span className="shrink-0 font-pixel text-base font-normal">{ddayLabel(next.days)}</span>
        <span className="truncate font-medium group-hover:underline">{next.posting.title}</span>
      </Link>
    );
  return <p className={box}>공고를 담으면 마감에 맞춰 준비할 일을 정리해 드려요.</p>;
}

export function SiteHeader() {
  const pathname = usePathname();
  const { user, login, logout, me, error, clearError, loadError, reload } = useApp();
  const items = [
    { href: "/", label: "공고" },
    { href: "/saved", label: "담은 공고", count: me?.saved.length },
    { href: "/plan", label: "일정" },
    { href: "/friends", label: "친구" },
    { href: "/spec", label: "내 스펙" },
  ];
  return (
    <>
      <div className="flex items-center gap-2 px-3 pt-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <Notice />
        </div>
        {user === null && (
          <Button variant="outline" onClick={login}>
            로그인
          </Button>
        )}
        {user && (
          <Button variant="outline" title={user.email} onClick={logout}>
            로그아웃
          </Button>
        )}
      </div>
      <header className="sticky top-3 z-10 mx-3 mt-3 sm:mx-5">
        <div className="glass flex h-16 items-center justify-between gap-1 px-2 sm:gap-2 sm:px-6">
          <Link href="/" className="shrink-0 font-pixel text-xl text-phosphor sm:text-[2rem]">
            개취뽀
          </Link>
          <nav aria-label="주 메뉴" className="flex sm:gap-2">
            {items.map(({ href, label, count }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  "flex h-10 items-center gap-1 rounded-full px-1.5 text-sm font-semibold whitespace-nowrap hover:bg-secondary sm:gap-1.5 sm:px-4 sm:text-base",
                  pathname === href && "bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {label}
                {!!count && <span className="font-pixel text-base font-normal">{count}</span>}
              </Link>
            ))}
          </nav>
        </div>
        {(error || loadError) && (
          <div role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-urgent bg-card px-4 py-2 text-sm sm:px-6">
            <p>{error ?? loadError}</p>
            <Button variant="outline" size="sm" onClick={error ? clearError : reload}>
              {error ? "닫기" : "다시 불러오기"}
            </Button>
          </div>
        )}
      </header>
    </>
  );
}

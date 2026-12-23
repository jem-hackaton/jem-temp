"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const { user, login, logout, me, error, clearError, loadError, reload } = useApp();
  const items = [
    { href: "/postings", label: "공고" },
    { href: "/saved", label: "담은 공고", count: me?.saved.length },
    { href: "/plan", label: "일정" },
    { href: "/friends", label: "친구" },
    { href: "/spec", label: "내 스펙" },
  ];
  return (
    <header className="sticky top-3 z-10 mx-3 mt-3 sm:mx-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border bg-card/90 px-3 py-2 backdrop-blur-xl sm:px-6 md:h-16 md:flex-nowrap md:py-0">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-2xl font-extrabold tracking-tight">
          <Image src="/icon.svg" alt="" width={40} height={40} />
          개취뽀
        </Link>
        <nav aria-label="주 메뉴" className="order-last flex w-full justify-between md:order-none md:ml-auto md:w-auto md:gap-1">
          {items.map(({ href, label, count }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold whitespace-nowrap hover:bg-secondary lg:px-4 lg:text-base",
                pathname === href && "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              {label}
              {!!count && <span className="tabular-nums">{count}</span>}
            </Link>
          ))}
        </nav>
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
      {(error || loadError) && (
        <div role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-urgent bg-card px-4 py-2 text-sm sm:px-6">
          <p>{error ?? loadError}</p>
          <Button variant="outline" size="sm" onClick={error ? clearError : reload}>
            {error ? "닫기" : "다시 불러오기"}
          </Button>
        </div>
      )}
    </header>
  );
}

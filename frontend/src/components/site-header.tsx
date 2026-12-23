"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const { user, login, logout, me, error, clearError, loadError, reload } = useApp();
  const items = [
    { href: "/spec", label: "내 스펙" },
    { href: "/postings", label: "공고" },
    { href: "/saved", label: "담은 공고", count: me?.saved.length },
    { href: "/plan", label: "일정" },
    { href: "/committee", label: "모의 심사" },
    { href: "/status", label: "지원 현황" },
  ];
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 bg-linear-to-b from-background/85 to-transparent dark:from-background/80 pt-3 pb-5 *:pointer-events-auto">
      <div className="wrap">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 md:flex-nowrap lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Link href="/" className="flex h-11 w-fit shrink-0 items-center gap-2 rounded-full bg-(--glass) pr-4 pl-2 text-xl font-extrabold tracking-tight dark:bg-transparent dark:px-0">
          <Image src="/icon.svg" alt="" width={30} height={30} className="rounded-lg" />
          취뽀챌린저
        </Link>
        <nav aria-label="주 메뉴" className="glass order-last flex w-full gap-0.5 rounded-full p-1 md:order-none md:w-auto">
        {items.map(({ href, label, count }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "flex h-9 grow items-center justify-center gap-1 rounded-full px-1 text-[13px] font-semibold whitespace-nowrap text-foreground/80 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring sm:px-2 sm:text-sm lg:px-4",
                pathname === href && "bg-paper text-ink hover:bg-paper hover:text-ink not-dark:bg-primary not-dark:text-white not-dark:hover:bg-primary not-dark:hover:text-white",
              )}
            >
              {label}
              {!!count && <span className={cn("tabular-nums", pathname === href ? "text-primary not-dark:text-white" : "text-brand")}>{count}</span>}
            </Link>
          ))}
        </nav>
        <div className="flex gap-2 lg:justify-self-end">
          <ThemeToggle />
          {user === null && (
            <Button className="h-11 px-6" onClick={login}>
              로그인
            </Button>
          )}
          {user && (
            <Button variant="outline" className="glass h-11 bg-(--glass) px-5 hover:bg-(--glass)" title={user.email} onClick={logout}>
              로그아웃
            </Button>
          )}
        </div>
      </div>
      {(error || loadError) && (
        <div role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-urgent bg-card px-4 py-2 text-sm sm:px-6">
          <p>{error ?? loadError}</p>
          <Button variant="outline" size="sm" onClick={error ? clearError : reload}>
            {error ? "닫기" : "다시 불러오기"}
          </Button>
        </div>
      )}
      </div>
    </header>
  );
}

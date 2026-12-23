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
    <header
      className={cn(
        "top-0 z-10 pt-3 pb-1",
        pathname === "/" ? "fixed inset-x-0" : "sticky bg-background/85 backdrop-blur-sm", // 소개 화면은 첫 패널이 메뉴 뒤까지 화면을 채운다
      )}
    >
      <div className="wrap">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-card p-2 md:flex-nowrap md:pl-4">
        <Link href="/" className="flex h-10 shrink-0 items-center gap-2 rounded-lg px-1 text-xl font-extrabold tracking-tight">
          <Image src="/icon.svg" alt="" width={30} height={30} className="rounded-lg" />
          개취뽀
        </Link>
        <nav aria-label="주 메뉴" className="order-last flex w-full gap-1 md:order-none md:ml-auto md:w-auto">
          {items.map(({ href, label, count }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "flex h-10 grow items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground md:px-4 md:text-base",
                pathname === href && "bg-secondary text-brand hover:bg-secondary hover:text-brand",
              )}
            >
              {label}
              {!!count && <span className="text-brand tabular-nums">{count}</span>}
            </Link>
          ))}
        </nav>
        {user === null && (
          <Button onClick={login}>
            로그인
          </Button>
        )}
        {user && (
          <Button variant="ghost" className="text-muted-foreground" title={user.email} onClick={logout}>
            로그아웃
          </Button>
        )}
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

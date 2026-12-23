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
    { href: "/status", label: "지원 현황" },
    { href: "/spec", label: "내 스펙" },
  ];
  // 높이가 0이라 제목 영역이 메뉴 뒤까지 올라온다
  return (
    <header className="sticky top-3 z-10 mx-3 h-0 sm:mx-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 *:drop-shadow-[0_1px_5px_rgb(12_42_67/0.14)] md:flex-nowrap">
        <Link href="/" className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-card pr-5 pl-1.5 text-xl font-extrabold tracking-tight">
          <Image src="/icon.svg" alt="" width={32} height={32} className="rounded-full" />
          개취뽀
        </Link>
        <nav aria-label="주 메뉴" className="order-last isolate flex w-full gap-2 md:order-none md:ml-auto md:w-auto">
          {items.map(({ href, label, count }) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={cn(
                "neck flex h-11 grow items-center justify-center gap-1.5 rounded-full bg-card px-1.5 text-sm sm:px-2.5 font-semibold whitespace-nowrap first:before:hidden hover:text-brand md:px-4 lg:px-5 lg:text-base",
                pathname === href && "bg-primary text-primary-foreground hover:text-primary-foreground",
              )}
            >
              {label}
              {!!count && <span className="tabular-nums">{count}</span>}
            </Link>
          ))}
        </nav>
        {user === null && (
          <Button variant="outline" className="h-11 border-transparent px-5" onClick={login}>
            로그인
          </Button>
        )}
        {user && (
          <Button variant="outline" className="h-11 border-transparent px-5" title={user.email} onClick={logout}>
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
    </header>
  );
}

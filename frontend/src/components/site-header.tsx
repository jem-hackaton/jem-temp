"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const { me, error, clearError, loadError, reload } = useApp();
  const items = [
    { href: "/", label: "공고" },
    { href: "/saved", label: "담은 공고", count: me?.saved.length },
    { href: "/plan", label: "일정" },
    { href: "/spec", label: "내 스펙" },
  ];
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="text-lg font-bold text-primary">
            개취뽀
          </Link>
          <nav aria-label="주 메뉴" className="flex h-full gap-4 sm:gap-6">
            {items.map(({ href, label, count }) => (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={cn(
                  "flex items-center gap-1.5 border-b-2 border-transparent text-sm text-muted-foreground hover:text-foreground",
                  pathname === href && "border-primary font-semibold text-foreground",
                )}
              >
                {label}
                {!!count && <span className="text-primary tabular-nums">{count}</span>}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      {(error || loadError) && (
        <div role="alert" className="border-b bg-urgent/10 text-sm">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <p>{error ?? loadError}</p>
            <Button variant="outline" size="sm" onClick={error ? clearError : reload}>
              {error ? "닫기" : "다시 불러오기"}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

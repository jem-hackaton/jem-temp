"use client";

import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";

// 로그인하지 않아도 볼 수 있는 화면. /agent는 메뉴에 없는 개발용 화면이다
const PUBLIC = ["/", "/postings", "/agent"];

/** 소개와 공고 목록이 아닌 화면은 로그인해야 보인다 */
export function LoginGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, login } = useApp();

  // 계정이 바뀌면 이전 계정의 내용이 남지 않게 화면을 새로 만든다
  if (user || PUBLIC.includes(pathname)) return <Fragment key={user?.id ?? "guest"}>{children}</Fragment>;
  return (
    <main className="page">
      {user === undefined ? (
        <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>
      ) : (
        <>
          <h1 className="page-title">로그인하고 준비를 시작하세요</h1>
          <div className="glass mt-8 p-4 sm:p-8">
            <p className="break-keep">담은 공고, 내 스펙, 준비 일정, 자소서와 면접 기록을 내 계정에 저장해요.</p>
            <Button className="mt-5" size="lg" onClick={login}>
              Google로 로그인
            </Button>
            <p className="mt-3 text-sm break-keep text-muted-foreground">
              로그인할 때는 이름과 이메일만 받아요. 캘린더 권한은 일정을 등록할 때 따로 물어봐요.
            </p>
          </div>
        </>
      )}
    </main>
  );
}

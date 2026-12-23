"use client";

import { usePathname } from "next/navigation";
import { Fragment } from "react";
import hourglass from "@/art/hourglass.webp";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";

// 로그인하지 않아도 볼 수 있는 화면
const PUBLIC = ["/", "/postings"];

/** 소개와 공고 목록이 아닌 화면은 로그인해야 보인다 */
export function LoginGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, login } = useApp();

  // 계정이 바뀌면 이전 계정의 내용이 남지 않게 화면을 새로 만든다
  if (user || PUBLIC.includes(pathname)) return <Fragment key={user?.id ?? "guest"}>{children}</Fragment>;
  if (user === undefined) return <Page title="불러오는 중이에요" />;
  return (
    <Page
      art={hourglass}
      title="로그인하고 준비를 시작하세요"
      lead="담은 공고, 내 스펙, 준비 일정, 자소서와 면접 기록을 내 계정에 저장해요."
    >
      <Button size="lg" onClick={login}>
        Google로 로그인
      </Button>
      <p className="mt-4 text-sm break-keep text-muted-foreground">
        로그인할 때는 이름과 이메일만 받아요. 캘린더 권한은 일정을 등록할 때 따로 물어봐요.
      </p>
    </Page>
  );
}

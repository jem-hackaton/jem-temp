"use client";

import Link from "next/link";
import mic from "@/art/mic.webp";
import { Page } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { deadlineLabel, prepareHref } from "@/lib/postings";
import { cn } from "@/lib/utils";

/** 메뉴에서 바로 들어와 면접 볼 공고를 고르는 화면. 면접은 지원 준비 화면(/prepare)에서 한다 */
export default function InterviewPage() {
  const { me, loadError } = useApp();
  // 면접 질문은 공고와 내 스펙으로 만들므로 둘 다 있어야 한다
  const missing =
    me && !me.spec
      ? { text: "내 스펙을 등록하면 내 경험에 맞춰 질문해요.", href: "/spec", label: "내 스펙 등록" }
      : me && me.saved.length === 0
        ? { text: "공고를 먼저 담으면 그 공고에 맞춰 질문해요.", href: "/postings", label: "공고 보러 가기" }
        : null;
  return (
    <Page art={mic} title="AI 면접" lead="면접관의 질문을 듣고 말로 답해요. 화상으로도, 휴대폰만 들고 음성으로도 할 수 있어요.">
      {!me && !loadError && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {missing && (
        <div className="py-12 text-center">
          <p className="break-keep text-muted-foreground">{missing.text}</p>
          <Link href={missing.href} className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>
            {missing.label}
          </Link>
        </div>
      )}
      {me && !missing && (
        <section className="panel p-5 sm:p-8">
          <h2 className="section-title">어느 공고로 면접 볼까요?</h2>
          <ul className="mt-4 divide-y border-y">
            {me.saved.map(({ posting: p }) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0 flex-1 basis-64 break-keep">
                  <p className="font-semibold">{p.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground tabular-nums">
                    {[p.org, deadlineLabel(p.deadline)].filter(Boolean).join(", ")}
                  </p>
                </div>
                <Link aria-label={`${p.title} 면접 보기`} className={buttonVariants({ variant: "outline" })} href={prepareHref(p.id, "interview")}>
                  면접 보기
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Page>
  );
}

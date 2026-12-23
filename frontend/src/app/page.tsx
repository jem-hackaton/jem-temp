"use client";

import Link from "next/link";
import { Hero } from "@/components/hero";
import { MyLines } from "@/components/my-lines";
import { buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";

const STEPS = [
  { title: "공고를 한곳에서 골라요", body: "채용, 인턴, 부트캠프, 공모전, 대외활동 공고를 모았어요. 스펙은 한 번만 등록하면 나와 겹치는 공고부터 보여요." },
  { title: "마감일부터 거꾸로 일정을 짜요", body: "공고마다 필요한 준비를 뽑고, 겹치는 준비는 카드 하나로 합쳐요. 먼저 할 일과 시간이 모자란 공고도 알려 줘요." },
  { title: "일정에서 바로 준비해요", body: "이력서와 자소서를 쓰고 평가받고, AI 면접을 연습하고, 날짜별 학습지로 공부해요." },
  { title: "불합격해도 준비는 남아요", body: "이미 해 둔 준비로 지원할 수 있는 다른 공고와, 더 필요한 시간을 찾아 줘요." },
];

// 공고 2개를 담은 예시. [준비, 따로 할 때 시간, 합쳤을 때 시간]
const EXAMPLE: [string, number, number][] = [
  ["SQL 연습", 40, 20],
  ["Docker 익히기", 16, 8],
  ["지원서 2개 쓰기", 12, 12],
];
const sum = (i: 1 | 2) => EXAMPLE.reduce((total, row) => total + row[i], 0);

export default function LandingPage() {
  const { me } = useApp();
  if (me?.saved.length) return <MyLines />; // 담은 공고가 있으면 소개 대신 내 노선도를 보여 준다
  return (
    <main className="flex flex-1 flex-col">
      <Hero>
        <div className="wrap flex min-h-svh flex-col items-center justify-center pt-36 pb-28 text-center">
          <h1 className="font-display text-[2.15rem] leading-[1.2] font-light tracking-[-0.06em] break-keep sm:text-7xl lg:text-[5.5rem]">
            공고를 담으면
            <br />
            취업 준비가 일정이 돼요
          </h1>
          <p className="mt-7 max-w-xl text-lg break-keep">
            개취뽀는 여러 공고의 준비를 한 일정으로 합쳐요. 같은 공부를 두 번 계획하지 않고, 자소서와 면접까지 이어서 준비하세요.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3">
            {/* 로그인하지 않았으면 /spec에서 로그인부터 안내한다 */}
            <Link href={me?.spec ? "/postings" : "/spec"} className={buttonVariants({ size: "lg", className: "px-8 text-base" })}>
              시작하기
            </Link>
            <Link
              href="/postings"
              className={buttonVariants({ variant: "outline", size: "lg", className: "border-transparent px-8 text-base" })}
            >
              공고 먼저 보기
            </Link>
          </div>
        </div>
      </Hero>

      <section aria-labelledby="example" className="wrap grid gap-x-16 gap-y-8 py-20 lg:grid-cols-2 lg:py-28">
        <div>
          <h2 id="example" className="page-title">
            겹치는 준비는
            <br />한 번만 해요
          </h2>
          <p className="mt-4 text-muted-foreground">예시: 공고 2개를 담았을 때</p>
        </div>
        <div>
          <ul className="divide-y border-y text-lg">
            {EXAMPLE.map(([name, apart, merged]) => (
              <li key={name} className="flex justify-between gap-3 py-5">
                {name}
                <span className="tabular-nums">
                  {apart !== merged && <del className="mr-3 text-muted-foreground">{apart}시간</del>}
                  <span className="font-semibold">{merged}시간</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="feature mt-6 flex items-baseline justify-between gap-3 text-lg">
            아낀 시간 <span className="font-display text-5xl leading-none font-light tracking-tighter sm:text-7xl">{sum(1) - sum(2)}시간</span>
          </p>
        </div>
      </section>

      <section aria-labelledby="steps" className="bg-tint">
        <div className="wrap py-20 lg:py-28">
          <h2 id="steps" className="page-title">
            이렇게 준비해요
          </h2>
          <ol className="mt-10 divide-y border-t sm:mt-16">
            {STEPS.map(({ title, body }, i) => (
              <li key={title} className="flex gap-5 py-8 sm:gap-10">
                <span aria-hidden className="w-8 font-display text-4xl leading-none font-light text-brand sm:w-16 sm:text-6xl">
                  {i + 1}
                </span>
                <div className="grid flex-1 gap-x-10 gap-y-2 md:grid-cols-2">
                  <h3 className="text-xl font-semibold break-keep">{title}</h3>
                  <p className="break-keep text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}

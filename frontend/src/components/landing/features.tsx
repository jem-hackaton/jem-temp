"use client";

import { useRef } from "react";
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, Clock, Award } from "lucide-react";

const FEATURES = [
  { title: "공부법 안내", lines: ["무엇을 어떻게 공부할지", "날짜별 할 일로 나눠요."], icon: BookOpen, rows: ["월 · SQL JOIN 개념 읽기", "화 · 예제 쿼리 직접 써 보기", "수 · 틀린 문제 다시 풀기"] },
  { title: "자격증 추천", lines: ["준비하는 공고에 도움이 되고", "마감 전에 볼 수 있는 시험을 찾아요."], icon: Award, rows: ["정보처리기사", "공고 마감 전에 응시 가능", "관련 공고와 함께 준비해요"] },
  { title: "내 시간 잔액", lines: ["하루에 쓸 수 있는 시간으로", "끝낼 수 있는 준비인지 계산해요."], icon: Clock, rows: ["하루 준비 시간 · 2시간", "쓸 수 있는 시간 · 40시간", "필요한 준비 · 32시간"] },
  { title: "지원 결과 기록", lines: ["담은 공고에서 단계별 결과를 남기고", "받은 면접 질문도 함께 기록해요."], icon: Check, rows: ["서류 전형 · 합격", "실무 면접 · 준비 중", "받은 질문 · 협업 경험은?"] },
  { title: "캘린더 등록", lines: ["Google 캘린더에 옮기거나", "파일로 받아 일정을 챙겨요."], icon: CalendarDays, rows: ["SQL 연습 · 오늘 오후", "Google 캘린더에 등록", "일정 파일로 내려받기"] },
];

export function Features() {
  const ref = useRef<HTMLDivElement>(null);
  const move = (direction: number) => ref.current?.scrollBy({ left: direction * (ref.current.clientWidth * .8), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  return <div>
    <div ref={ref} role="region" aria-label="작은 기능 카드" tabIndex={0} onKeyDown={e => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); move(e.key === "ArrowRight" ? 1 : -1); } }} className="flex snap-x snap-mandatory gap-4 overflow-x-auto rounded-3xl pb-5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {FEATURES.map(({ title, lines, icon: Icon, rows }) => <article key={title} className="w-[min(82vw,340px)] shrink-0 snap-start rounded-3xl border border-border bg-card p-6">
        <div className="min-h-56 rounded-2xl bg-tint p-4"><div className="mb-4 flex items-center justify-between"><Icon aria-hidden="true" className="size-6 text-brand" /><span className="text-[15px] text-muted-foreground">예시</span></div>{rows.map((row, i) => <p key={row} className="my-2 rounded-lg border border-border bg-card px-3 py-2 text-[15px]">{i === 0 ? "✓ " : ""}{row}</p>)}</div>
        <h3 className="mt-6 text-xl font-semibold">{title}</h3><p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{lines[0]}<br />{lines[1]}</p>
      </article>)}
    </div>
    <div className="mt-5 flex justify-center gap-3">{[-1, 1].map(d => <button key={d} type="button" aria-label={d < 0 ? "이전 기능" : "다음 기능"} onClick={() => move(d)} className="grid size-12 place-items-center rounded-full border border-border bg-tint focus-visible:outline-2 focus-visible:outline-ring">{d < 0 ? <ArrowLeft aria-hidden="true" className="size-5" /> : <ArrowRight aria-hidden="true" className="size-5" />}</button>)}</div>
  </div>;
}

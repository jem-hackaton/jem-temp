"use client";

import { useId, useRef, useState } from "react";
import { Mascot } from "@/components/mascot";

const CHATS = [
  ["공고 찾기", "공고가 너무 많아서 뭘 봐야 할지 모르겠어", "스펙과 겹치는 공고부터 보여 드릴게요."],
  ["일정 관리", "마감이 두 개나 겹쳤어", "마감일부터 거꾸로 나눠서, 오늘 먼저 할 일을 골랐어요."],
  ["자소서 쓰기", "초안은 썼는데 괜찮은지 모르겠어", "점수와 고칠 점을 알려 드릴게요. 고치면 얼마나 올랐는지도 보여요."],
  ["취업 시뮬레이션", "내가 붙을 수 있을까?", "가상 지원자들과 함께 심사해 봤어요. 순위를 올리는 준비부터 해요."],
  ["AI 면접", "면접이 처음이라 떨려", "질문을 읽어 드릴게요. 말로 답하면 끝나고 답변별로 피드백해요."],
  ["불합격했을 때", "떨어졌어… 처음부터 다시 해야 해?", "아니에요. 끝낸 준비를 다시 쓸 수 있는 공고를 찾았어요."],
];

function Result({ index }: { index: number }) {
  const box = "rounded-2xl border border-border bg-card p-5 shadow-(--lift) sm:p-6";
  if (index === 0) return <div className="grid gap-3">{["예시 A사 백엔드 인턴", "예시 B사 신입 개발자"].map(t => <div key={t} className={box}><p className="font-semibold">{t}</p><p className="mt-2 text-[15px] text-muted-foreground">겹치는 키워드</p><div className="mt-2 flex gap-2">{["Python", "SQL"].map(k => <span key={k} className="rounded-full bg-tint px-3 py-1 text-[15px] text-brand">{k}</span>)}</div></div>)}</div>;
  if (index === 1) return <div className={box}><p className="text-brand">먼저 할 일</p><p className="mt-3 font-semibold">SQL 연습 · 오늘 1시간</p><p className="mt-3 text-[15px] text-muted-foreground">공고 2개 공통 · 마감 D-7</p></div>;
  if (index === 2) return <div className={box}><p>자소서 평가</p><p className="my-4 text-4xl font-semibold tabular-nums"><span className="text-muted-foreground">68점</span> <span className="text-brand">→ 86점</span></p><p className="text-[15px] text-muted-foreground">경험의 결과를 구체적으로 고쳤어요.</p></div>;
  if (index === 3) return <div className={box}><p>취업 시뮬레이션 결과</p><p className="my-4 text-4xl font-semibold text-brand">12위 → 5위</p><p className="text-[15px] text-muted-foreground">SQL 준비를 마친 뒤의 순위예요.</p></div>;
  if (index === 4) return <div className={box}><div aria-hidden="true" className="flex h-14 items-center justify-center gap-2">{[16, 30, 44, 24, 38, 20, 32].map((h, i) => <span key={i} style={{ height: h }} className="w-2 rounded-full bg-brand" />)}</div><p className="mt-4 font-semibold">경험과 결과를 잘 연결했어요.</p><p className="mt-2 text-[15px] text-muted-foreground">다음에는 맡았던 역할도 덧붙여 볼까요?</p></div>;
  return <div className={box}><p className="text-brand">끝낸 준비 28시간을 다시 써요</p><p className="mt-4 font-semibold">예시 C사 백엔드 채용</p><p className="mt-2 text-[15px] text-muted-foreground">SQL · Docker 준비를 이어 갈 수 있어요.</p></div>;
}

export function Situations() {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  return <div>
    <div role="tablist" aria-label="도움이 필요한 상황" className="mb-10 flex flex-wrap justify-center gap-2">
      {CHATS.map(([title], i) => <button key={title} ref={el => { tabs.current[i] = el; }} role="tab" id={`${id}-tab-${i}`} aria-controls={`${id}-panel-${i}`} aria-selected={selected === i} tabIndex={selected === i ? 0 : -1} onClick={() => setSelected(i)} onKeyDown={e => {
        const next = e.key === "ArrowRight" ? (i + 1) % CHATS.length : e.key === "ArrowLeft" ? (i + CHATS.length - 1) % CHATS.length : e.key === "Home" ? 0 : e.key === "End" ? CHATS.length - 1 : null;
        if (next !== null) { e.preventDefault(); setSelected(next); tabs.current[next]?.focus(); }
      }} className={`min-h-11 rounded-full px-5 text-[15px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected === i ? "bg-primary text-white" : "bg-tint text-foreground"}`}>{title}</button>)}
    </div>
    {CHATS.map(([, question, answer], i) => <div key={i} role="tabpanel" id={`${id}-panel-${i}`} aria-labelledby={`${id}-tab-${i}`} hidden={selected !== i} className="rounded-[2rem] border border-border bg-tint p-5 sm:p-10">
      <div className="grid gap-5 lg:h-[360px] lg:grid-cols-2 lg:items-center lg:gap-10">
        <div className="flex h-[340px] flex-col lg:h-[310px] justify-center gap-5 text-[17px] sm:text-lg"><p className="text-[15px] text-muted-foreground">예시 대화</p><p className="landing-chat-user ml-auto w-fit max-w-[95%] rounded-2xl rounded-br-sm bg-primary px-5 py-4 text-white">{question}</p><div className="landing-chat-reply flex items-start gap-3"><Mascot size={40} mood={i === 4 ? "thinking" : "happy"} /><p className="flex-1 rounded-2xl rounded-tl-sm border border-border bg-card px-5 py-4 leading-relaxed">{answer}</p></div></div>
        <div className="landing-chat-result flex h-[340px] flex-col lg:h-[360px] justify-center text-[17px] sm:text-lg"><p className="mb-3 text-[15px] text-muted-foreground">이렇게 보여요 · 예시</p><Result index={i} /></div>
      </div>
    </div>)}
  </div>;
}

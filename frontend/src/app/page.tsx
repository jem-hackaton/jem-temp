import Link from "next/link";
import { ShieldCheck, VideoOff, CalendarCheck, Plus } from "lucide-react";
import { Mascot } from "@/components/mascot";
import { StartButton, FloatingStart } from "@/components/landing/start";
import { ScheduleBoard } from "@/components/landing/board";
import { Situations } from "@/components/landing/situations";
import { Features } from "@/components/landing/features";

const heading = "mx-auto mb-10 max-w-3xl text-center text-3xl leading-snug font-semibold tracking-[-0.035em] break-keep sm:text-4xl lg:text-5xl";
const section = "wrap max-w-6xl! py-20 sm:py-22";
const TRUST = [
  { icon: ShieldCheck, title: "기본 정보는 AI에 보내지 않아요", body: "스펙에 적은 이름, 생년월일, 연락처는 저장만 해요. 포트폴리오 PDF는 이메일과 전화번호를 가리고 보내요." },
  { icon: VideoOff, title: "면접 영상은 남기지 않아요", body: "웹캠 영상은 저장하거나 서버로 보내지 않아요. 시선과 자세를 잰 숫자만 써요." },
  { icon: CalendarCheck, title: "캘린더는 먼저 물어봐요", body: "고른 일정만, 승인한 뒤에 등록해요." },
];
const FAQ = [
  ["취뽀챌린저는 무엇을 도와주나요?", "공고 찾기부터 일정 관리, 공부, 자소서, 취업 시뮬레이션과 AI 면접까지 이어서 준비하도록 도와줘요. 공고마다 겹치는 준비는 한 번만 할 수 있어요."],
  ["어떻게 시작하나요?", "Google 계정으로 로그인하고 스펙을 한 번 등록해 주세요. 관심 있는 공고를 담으면 준비를 시작할 수 있어요."],
  ["로그인하지 않아도 볼 수 있나요?", "네, 공고 목록은 로그인하지 않아도 볼 수 있어요. 내 스펙과 준비를 저장하려면 로그인해 주세요."],
  ["어떤 공고가 있나요?", "채용, 인턴, 부트캠프, 공모전, 대외활동 등 여러 공고를 볼 수 있어요. 원하는 공고를 직접 등록할 수도 있어요."],
  ["AI 면접에는 무엇이 필요한가요?", "Chrome 브라우저와 마이크를 준비해 주세요. 웹캠은 화상 면접을 선택했을 때만 필요해요."],
  ["예상 시간은 정확한가요?", "예상 시간은 준비에 필요한 시간을 가늠하는 추정값이에요. 실제 준비 기록으로 맞춰 가요."],
];
const CHIPS = ["공고 찾기", "마감 D-day", "겹치는 준비 합치기", "자소서 초안", "꼬리 질문 연습", "SQL 공부", "정보처리기사 일정", "포트폴리오 정리", "코딩테스트 준비", "면접 질문 기록"];

export default function LandingPage() {
  return <main className="landing-page overflow-x-clip pb-28 text-base">
    <section aria-label="소개" className="wrap flex min-h-[min(680px,78svh)] flex-col items-center justify-center gap-8 pt-28 pb-16 text-center sm:gap-10">
      <Mascot size={180} />
      <h1 className="text-[clamp(1.75rem,4vw,3.5rem)] leading-[1.4] font-semibold tracking-[-0.045em] break-keep lg:whitespace-nowrap">공고부터 면접까지,{" "}<span className="inline-block">하나로 잇는 <span className="font-light">취업 준비</span></span></h1>
      <StartButton id="hero-start" />
    </section>

    <section aria-label="한 번에 준비하기" className={section}>
      <p className="mb-4 text-center text-[15px] font-semibold text-brand">준비는 가볍게, 기회는 더 넓게</p>
      <h2 className={`${heading} max-sm:text-[6.5vw]`}><span className="inline-block">공고마다 겹치는 준비는</span><br />한 번만 해요</h2>
      <ScheduleBoard />
    </section>

    <section aria-label="상황별 도움" className={section}>
      <h2 className={heading}>이럴 때,<br className="sm:hidden" /> 이렇게 도와줘요</h2>
      <Situations />
    </section>

    <section aria-label="작은 기능" className={section}>
      <h2 className={heading}><span className="inline-block">준비하면서 막히는</span><br className="sm:hidden" /> <span className="inline-block">곳마다 있어요</span></h2>
      <Features />
    </section>

    <section aria-label="안심하고 쓰기" className={section}>
      <h2 className={heading}>맡긴 정보는<br /> 필요한 만큼만 써요</h2>
      <div className="grid gap-4 md:grid-cols-3">{TRUST.map(({ icon: Icon, title, body }) => <article key={title} className="rounded-3xl border border-border bg-tint p-7 sm:p-8"><Icon aria-hidden="true" className="mb-8 size-8 text-brand" /><h3 className="text-xl leading-relaxed font-semibold break-keep">{title}</h3><p className="mt-6 border-t border-border pt-6 text-[15px] leading-relaxed text-muted-foreground">{body}</p></article>)}</div>
    </section>

    <section aria-label="자주 묻는 질문" className={`${section} grid gap-8 lg:grid-cols-[1fr_2fr] lg:gap-20`}>
      <h2 className="text-3xl font-semibold tracking-tight break-keep sm:text-4xl">자주 묻는 질문</h2>
      <div>{FAQ.map(([question, answer], i) => <details key={question} className="group border-b border-border"><summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-5 py-5 font-semibold focus-visible:outline-2 focus-visible:outline-ring">{question}<Plus aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-45 motion-reduce:transition-none" /></summary><p className="pb-6 text-[15px] leading-relaxed text-muted-foreground">{answer}{i === 2 && <> <Link href="/postings" className="inline-flex min-h-11 items-center text-brand underline underline-offset-4">공고 목록 보기</Link></>}</p></details>)}</div>
    </section>

    <section id="landing-closing" aria-label="시작하기" className="relative isolate overflow-hidden py-24 text-center sm:py-26">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_65%_45%_at_50%_50%,var(--glow),transparent_100%)]" />
      <div className="wrap flex flex-col items-center gap-8"><Mascot size={220} mood="happy" /><h2 className="text-3xl leading-snug font-semibold tracking-tight break-keep sm:text-5xl">오늘 할 준비부터<br /> 같이 시작해요</h2><StartButton id="closing-start" /><Link href="/postings" className="inline-flex min-h-11 items-center text-[15px] text-brand underline underline-offset-4">공고 먼저 둘러보기</Link></div>
      <div aria-hidden="true" className="mt-16 space-y-3 overflow-hidden">{[0, 1, 2].map(row => <div key={row} className={`landing-chip-row flex w-max gap-3 ${row === 1 ? "landing-chip-reverse" : ""}`}>{[0, 1].map(copy => <div key={copy} className="flex gap-3">{CHIPS.map((_, i) => <span key={i} className="rounded-full border border-border bg-card px-5 py-3 text-[15px] text-muted-foreground">{CHIPS[(i + row * 3) % CHIPS.length]}</span>)}</div>)}</div>)}</div>
    </section>
    <FloatingStart />
  </main>;
}

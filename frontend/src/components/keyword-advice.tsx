"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { request } from "@/lib/api";
import { safeUrl } from "@/lib/postings";
import type { CodingTopic, Keyword, KeywordAdvice as Advice, KeywordDetail, Posting } from "@/lib/types";
import { cn } from "@/lib/utils";

const PATH = "/api/plan/keywords";
const LEVELS: Record<number, string> = { 1: "쉬움", 2: "보통" };
const linkClass = "font-medium text-brand underline underline-offset-4";
const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

/** 담은 공고 전체를 보고 면접과 코딩테스트에서 공부할 키워드를 추천한다. 일정에는 넣지 않는다 (ADR 0039) */
export function KeywordAdvice({ postings }: { postings: Map<string, Posting> }) {
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [group, setGroup] = useState<"interview" | "coding">("interview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    request<Advice | null>("GET", PATH)
      .then(setAdvice, (e) => setError(message(e)))
      .finally(() => setLoaded(true));
  }, []);

  const suggest = async () => {
    setBusy(true);
    setError(null);
    try {
      setAdvice(await request<Advice>("POST", PATH));
      setGroup("interview");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const keep = (k: Keyword) =>
    setAdvice((a) => a && { ...a, interview: a.interview.map((x) => (x.id === k.id ? k : x)) });

  const title = advice?.developer === false ? "추천 면접 키워드" : "추천 CS 키워드";
  return (
    <section aria-label={title} className="panel p-5 sm:p-8">
      <h2 className="section-title">{title}</h2>
      <p className="mt-2 text-sm break-keep text-muted-foreground">
        담은 공고와 내 스펙, 지난 면접을 함께 보고 지금 공부하면 좋은 것을 골라 드려요.
      </p>
      {advice && (
        <>
          {advice.coding.length > 0 && (
            <div role="group" aria-label="키워드 종류" className="mt-4 flex flex-wrap gap-2">
              <Button variant={group === "interview" ? "default" : "outline"} aria-pressed={group === "interview"} onClick={() => setGroup("interview")}>
                면접 <span className="font-normal tabular-nums">{advice.interview.length}</span>
              </Button>
              <Button variant={group === "coding" ? "default" : "outline"} aria-pressed={group === "coding"} onClick={() => setGroup("coding")}>
                코딩테스트 <span className="font-normal tabular-nums">{advice.coding.length}</span>
              </Button>
            </div>
          )}
          <ul className="mt-4 divide-y border-y">
            {group === "interview" || !advice.coding.length
              ? advice.interview.map((k) => <InterviewKeyword key={k.id} keyword={k} postings={postings} onOpen={keep} />)
              : advice.coding.map((t) => <Topic key={t.title} topic={t} />)}
          </ul>
        </>
      )}
      {loaded && (
        <Button variant="outline" className="mt-4" disabled={busy} onClick={() => void suggest()}>
          {advice ? "키워드 다시 추천받기" : "키워드 추천받기"}
        </Button>
      )}
      <p role="status" className="mt-3 text-sm empty:hidden">
        {busy && "담은 공고를 살펴보고 있어요. 잠시만 기다려 주세요."}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-urgent">
          {error}
        </p>
      )}
    </section>
  );
}

/** 누르면 아래로 펼쳐지는 한 줄 */
function Row({ title, sub, open, onToggle, children }: { title: string; sub: React.ReactNode; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <li className="break-keep">
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle} className="flex w-full cursor-pointer items-center justify-between gap-4 py-5 text-left">
          <span className="min-w-0">
            <span className="block text-lg font-semibold">{title}</span>
            <span className="mt-1 block font-normal">{sub}</span>
          </span>
          <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-5">
        {children}
      </div>
    </li>
  );
}

function InterviewKeyword({ keyword, postings, onOpen }: { keyword: Keyword; postings: Map<string, Posting>; onOpen: (k: Keyword) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = keyword.posting_ids.flatMap((id) => postings.get(id)?.org ?? postings.get(id)?.title ?? []);

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      onOpen(await request<Keyword>("POST", `${PATH}/${encodeURIComponent(keyword.id)}`));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const toggle = () => {
    setOpen(!open);
    if (!open && !keyword.detail && !busy) void load();
  };

  return (
    <Row
      title={keyword.title}
      open={open}
      onToggle={toggle}
      sub={
        <>
          {keyword.reason}
          {names.length > 0 && <span className="mt-1 block text-sm text-muted-foreground">도움이 되는 공고: {names.join(", ")}</span>}
        </>
      }
    >
      {keyword.detail && <Detail detail={keyword.detail} />}
      <p role="status" className="text-sm empty:hidden">
        {busy && "설명과 예상 질문을 만들고 있어요."}
      </p>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-urgent">
          {error}
          <Button size="sm" variant="outline" onClick={() => void load()}>
            다시 시도
          </Button>
        </div>
      )}
    </Row>
  );
}

function Detail({ detail }: { detail: KeywordDetail }) {
  return (
    <div className="space-y-5 rounded-2xl bg-tint p-5">
      <p className="leading-relaxed">{detail.summary}</p>
      <div>
        <h4 className="font-semibold">예상 질문</h4>
        <p className="mt-1 text-sm text-muted-foreground">먼저 답해 보고, 눌러서 답변 요점을 확인하세요.</p>
        <ul className="mt-2 divide-y">
          {detail.questions.map((q) => (
            <li key={q.question}>
              <details>
                <summary className="cursor-pointer py-3 font-medium">{q.question}</summary>
                <p className="pb-3 leading-relaxed">{q.answer}</p>
              </details>
            </li>
          ))}
        </ul>
      </div>
      {detail.mine && (
        <div>
          <h4 className="font-semibold">내 프로젝트에서는</h4>
          <p className="mt-1 leading-relaxed">{detail.mine}</p>
        </div>
      )}
      {detail.site && (
        <div>
          <h4 className="font-semibold">더 공부하기</h4>
          <a className={cn(linkClass, "mt-1 inline-block")} href={safeUrl(detail.site.url)} target="_blank" rel="noreferrer">
            {detail.site.name}
          </a>
        </div>
      )}
      <p className="text-sm text-muted-foreground">AI가 쓴 설명이에요. 중요한 내용은 한 번 더 확인하세요.</p>
    </div>
  );
}

function Topic({ topic }: { topic: CodingTopic }) {
  const [open, setOpen] = useState(false);
  return (
    <Row title={topic.title} sub={topic.reason} open={open} onToggle={() => setOpen(!open)}>
      <div className="space-y-5 rounded-2xl bg-tint p-5">
        <p className="leading-relaxed">{topic.about}</p>
        <div>
          <h4 className="font-semibold">프로그래머스에서 풀어 보기</h4>
          <ul className="mt-2 space-y-2">
            {topic.problems.map((p) => (
              <li key={p.url}>
                <a className={linkClass} href={safeUrl(p.url)} target="_blank" rel="noreferrer">
                  {p.title}
                </a>{" "}
                <span className="text-sm text-muted-foreground">{LEVELS[p.level]}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Row>
  );
}

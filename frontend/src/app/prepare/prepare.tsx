"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import mic from "@/art/mic.webp";
import papers from "@/art/papers.webp";
import { InterviewRoom } from "@/components/interview";
import { Page } from "@/components/page";
import { WritingEditor } from "@/components/writing-editor";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { daysLeft, deadlineLabel, prepareHref, type PrepareTab } from "@/lib/postings";
import type { DocumentsView } from "@/lib/types";
import { cn } from "@/lib/utils";

const TABS: { id: PrepareTab; label: string }[] = [
  { id: "resume", label: "이력서" },
  { id: "essay", label: "자기소개서" },
  { id: "interview", label: "AI 면접" },
];

export function Prepare() {
  const params = useSearchParams();
  const id = params.get("posting") ?? "";
  // 공고를 바꾸면 이전 공고의 글이 남지 않게 새로 만든다
  return <PreparePosting key={id} id={id} tab={params.get("tab")} question={params.get("q")} />;
}

function PreparePosting({ id, tab, question }: { id: string; tab: string | null; question: string | null }) {
  const { me } = useApp();
  const [docs, setDocs] = useState<DocumentsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const posting = me?.saved.find((s) => s.posting.id === id)?.posting;
  const found = !!posting;

  useEffect(() => {
    if (!found) return;
    request<DocumentsView>("GET", `/api/saved/${encodeURIComponent(id)}/documents`).then(
      (d) => {
        setDocs(d);
        setError(null);
      },
      (e) => setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요."),
    );
  }, [id, found]);

  if (!me) return <Page art={papers} title="지원 준비" lead="불러오는 중이에요." />;
  if (!posting)
    return (
      <Page art={papers} title="지원 준비" lead="담은 공고에서 준비할 공고를 골라 주세요.">
        <Link href="/saved" className="font-medium text-brand underline underline-offset-4">
          담은 공고 보기
        </Link>
      </Page>
    );

  const active = TABS.find((t) => t.id === tab)?.id ?? "resume";
  const current = docs?.questions.find((q) => q.text === question) ?? docs?.questions[0];
  const days = daysLeft(posting.deadline);

  return (
    <Page
      art={active === "interview" ? mic : papers}
      title={posting.title}
      above={
        <p className="flex flex-wrap items-center gap-3 text-lg">
          {posting.org}{" "}
          <span
            className={cn(
              "rounded-full bg-paper px-3 py-0.5 text-base font-semibold text-ink tabular-nums",
              days !== null && days <= 3 && "bg-urgent",
            )}
          >
            {deadlineLabel(posting.deadline)}
          </span>
        </p>
      }
    >
      <nav aria-label="준비 도우미" className="glass inline-flex rounded-full p-1">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={prepareHref(id, t.id)}
            replace
            aria-current={active === t.id ? "page" : undefined}
            className={cn(
              "rounded-full px-4 py-2.5 font-semibold hover:bg-white/10 sm:px-7",
              active === t.id && "bg-paper text-ink hover:bg-paper",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {!me.spec && (
        <p className="mt-4">
          <Link href="/spec" className="font-medium text-brand underline underline-offset-4">
            내 스펙을 등록
          </Link>
          해야 초안을 쓰고 면접을 볼 수 있어요.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-urgent">
          {error}
        </p>
      )}
      {!docs && !error && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {docs && active === "resume" && (
        <div className="mt-4">
          <WritingEditor
            postingId={id}
            question={null}
            limit={null}
            writing={docs.resume}
            onSaved={(resume) => setDocs((d) => d && { ...d, resume })}
          />
        </div>
      )}
      {docs && active === "interview" && (
        <div className="mt-4">
          <InterviewRoom
            postingId={id}
            interview={docs.interview}
            onChange={(interview) => setDocs((d) => d && { ...d, interview })}
          />
        </div>
      )}
      {docs && active === "essay" && current && (
        <div className="mt-4">
          {docs.questions_basis === "common" && (
            <p className="mb-3 text-sm break-keep text-muted-foreground">
              공고에 문항이 없어 자주 나오는 문항을 넣었어요. 담은 공고에서 원문을 붙여 넣으면 실제 문항으로 바뀌어요.
            </p>
          )}
          <ol className="mb-4 grid gap-2 md:grid-cols-2">
            {docs.questions.map((q, i) => (
              <li key={q.text}>
                <Link
                  href={prepareHref(id, "essay", q.text)}
                  replace
                  aria-current={q === current ? "true" : undefined}
                  className={cn(
                    "flex h-full gap-3 rounded-2xl border border-white/8 bg-white/5 px-5 py-4 break-keep hover:bg-white/10",
                    q === current && "border-ring bg-primary/25 font-semibold hover:bg-primary/25",
                  )}
                >
                  <span className="tabular-nums">{i + 1}.</span>
                  <span className="flex-1">{q.text}</span>
                  {docs.essays[q.text] && (
                    <span className="shrink-0 font-semibold tabular-nums text-brand">
                      {docs.essays[q.text].evaluation ? `${docs.essays[q.text].evaluation!.score}점` : "작성 중"}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
          <WritingEditor
            key={current.text}
            postingId={id}
            question={current.text}
            limit={current.limit}
            writing={docs.essays[current.text] ?? null}
            onSaved={(w) => setDocs((d) => d && { ...d, essays: { ...d.essays, [current.text]: w } })}
          />
        </div>
      )}
    </Page>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import mic from "@/art/mic.webp";
import papers from "@/art/papers.webp";
import { InterviewRoom } from "@/components/interview";
import { Page } from "@/components/page";
import { QuestionForm } from "@/components/question-form";
import { Button } from "@/components/ui/button";
import { WritingEditor } from "@/components/writing-editor";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { daysLeft, deadlineLabel, prepareHref, type PrepareTab } from "@/lib/postings";
import type { DocumentsView, EssayQuestionInput } from "@/lib/types";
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
  return (
    <PreparePosting
      key={id}
      id={id}
      tab={params.get("tab")}
      question={params.get("q")}
      questionId={params.get("n")}
    />
  );
}

/** question은 준비 일정에서 고른 문항 글, questionId는 이 화면에서 고른 문항 */
function PreparePosting({
  id,
  tab,
  question,
  questionId,
}: {
  id: string;
  tab: string | null;
  question: string | null;
  questionId: string | null;
}) {
  const router = useRouter();
  const { me } = useApp();
  const [form, setForm] = useState<"add" | "edit" | null>(null);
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
  const current =
    docs?.questions.find((q) => q.id === questionId) ??
    (question ? docs?.questions.find((q) => q.text === question) : docs?.questions[0]);
  const adding = form === "add" || !current; // 일정에서 온 문항이 아직 없으면 그 글로 추가 폼을 연다
  const essayHref = (questionId?: string) =>
    prepareHref(id, "essay") + (questionId ? `&n=${encodeURIComponent(questionId)}` : "");
  const select = (questionId?: string) => router.replace(essayHref(questionId), { scroll: false });
  const questionsPath = `/api/saved/${encodeURIComponent(id)}/questions`;

  const saveQuestion = async (input: EssayQuestionInput) => {
    const d =
      form === "edit" && current
        ? await request<DocumentsView>("PUT", `${questionsPath}/${current.id}`, input)
        : await request<DocumentsView>("POST", questionsPath, input);
    setDocs(d);
    if (form !== "edit") select(d.questions.at(-1)!.id);
    setForm(null);
  };
  const deleteQuestion = async () => {
    if (!current || !window.confirm("이 문항을 지울까요? 써 둔 답도 함께 지워져요.")) return;
    try {
      setDocs(await request<DocumentsView>("DELETE", `${questionsPath}/${current.id}`));
      setForm(null);
      setError(null);
      select();
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    }
  };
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
      {docs && active === "essay" && (
        <div className="mt-4">
          {docs.questions.length === 0 && (
            <p className="mb-3 break-keep text-muted-foreground">이 공고의 자기소개서 문항을 추가해 주세요.</p>
          )}
          {docs.questions.length > 0 && (
            <ol className="mb-4 grid gap-2 md:grid-cols-2">
              {docs.questions.map((q, i) => (
                <li key={q.id}>
                  <Link
                    href={essayHref(q.id)}
                    onClick={() => setForm(null)}
                    replace
                    aria-current={q === current ? "true" : undefined}
                    className={cn(
                      "flex h-full gap-3 rounded-2xl border border-white/8 bg-white/5 px-5 py-4 break-keep hover:bg-white/10",
                      q === current && "border-ring bg-primary/25 font-semibold hover:bg-primary/25",
                    )}
                  >
                    <span className="tabular-nums">{i + 1}.</span>
                    <span className="min-w-0 flex-1 break-words">{q.text}</span>
                    {q.limit && (
                      <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
                        {q.limit.toLocaleString()}자
                      </span>
                    )}
                    {docs.essays[q.text] && (
                      <span className="shrink-0 font-semibold tabular-nums text-brand">
                        {docs.essays[q.text].evaluation ? `${docs.essays[q.text].evaluation!.score}점` : "작성 중"}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ol>
          )}
          {adding || form === "edit" ? (
            <QuestionForm
              key={adding ? "form-add" : `form-${current?.id}`}
              initial={adding ? { text: (!current && question) || "", limit: null } : current!}
              submitLabel={adding ? "문항 추가" : "저장"}
              onSubmit={saveQuestion}
              onCancel={
                docs.questions.length > 0
                  ? () => {
                      setForm(null);
                      if (!current) select();
                    }
                  : undefined
              }
            />
          ) : (
            <div className="mb-4 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setForm("add")}>
                문항 추가
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setForm("edit");
                  select(current.id); // 글이 바뀌어도 같은 문항을 가리키게 한다
                }}
              >
                고른 문항 수정
              </Button>
              <Button variant="ghost" onClick={deleteQuestion}>
                고른 문항 삭제
              </Button>
            </div>
          )}
          {current && (
            <WritingEditor
              key={current.id}
              postingId={id}
              question={current.text}
              limit={current.limit}
              writing={docs.essays[current.text] ?? null}
              onSaved={(w) => setDocs((d) => d && { ...d, essays: { ...d.essays, [current.text]: w } })}
            />
          )}
        </div>
      )}
    </Page>
  );
}

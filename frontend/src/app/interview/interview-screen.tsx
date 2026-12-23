"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { InterviewResult, InterviewRoom } from "@/components/interview";
import { Page } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { loadReview } from "@/lib/committee";
import { deadlineLabel, interviewHref, recordDate } from "@/lib/postings";
import type { DocumentsView, Interview, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 공고 하나의 면접장과 지난 기록. 면접은 이 화면에서만 본다 */
function PostingInterview({ item, userId }: { item: SavedPosting; userId: string }) {
  const id = item.posting.id;
  const [docs, setDocs] = useState<DocumentsView | null>(null);
  const [latest, setLatest] = useState<Interview | null>(null); // 방금 끝낸 면접
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    request<DocumentsView>("GET", `/api/saved/${encodeURIComponent(id)}/documents`).then(
      (d) => {
        setDocs(d);
        setError(null);
      },
      (e) => setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요."),
    );
  }, [id]);

  function onChange(next: Interview) {
    setLatest(next.report ? next : null);
    setDocs((d) => d && (next.report ? { ...d, interview: null, interviews: [next, ...d.interviews] } : { ...d, interview: next }));
  }

  if (!docs)
    return error ? (
      <p role="alert" className="text-urgent">
        {error}
      </p>
    ) : (
      <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>
    );
  const past = docs.interviews.filter((i) => i.id !== latest?.id);
  return (
    <div className="space-y-4">
      {latest && loadReview(userId, id)?.verdict && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 p-5 sm:px-8">
          <p className="break-keep">취업 시뮬레이션에서 이 면접 기록을 가져오면 최종 순위를 볼 수 있어요.</p>
          <Link className={buttonVariants({ variant: "outline" })} href={`/committee?posting=${encodeURIComponent(id)}`}>
            취업 시뮬레이션으로 가기
          </Link>
        </div>
      )}
      <InterviewRoom postingId={id} interview={docs.interview ?? latest} onChange={onChange} />
      {past.length > 0 && (
        <section aria-labelledby="records" className="space-y-4 pt-4">
          <h2 id="records" className="section-title">
            지난 면접 기록
          </h2>
          {past.map((i) => (
            <details key={i.id} className="space-y-4">
              <summary className="panel cursor-pointer p-5 font-bold tabular-nums sm:px-8">
                {recordDate(i.at)}, {i.report!.score}점
              </summary>
              <InterviewResult interview={i} />
            </details>
          ))}
        </section>
      )}
    </div>
  );
}

/** 면접 볼 공고를 고르고, 고른 공고의 면접을 본다 */
export function InterviewScreen() {
  const id = useSearchParams().get("posting");
  const { me, user, loadError } = useApp();
  const item = me?.saved.find((s) => s.posting.id === id);
  // 면접 질문은 공고와 내 스펙으로 만들므로 둘 다 있어야 한다
  const missing =
    me && !me.spec
      ? { text: "내 스펙을 등록하면 내 경험에 맞춰 질문해요.", href: "/spec", label: "내 스펙 등록" }
      : me && me.saved.length === 0
        ? { text: "공고를 먼저 담으면 그 공고에 맞춰 질문해요.", href: "/postings", label: "공고 보러 가기" }
        : null;
  return (
    <Page
      art="mic"
      title="AI 면접"
      above={item && `${item.posting.org ?? ""} ${item.posting.title}`}
      lead="면접관의 질문을 듣고 말로 답해요. 화상으로도, 휴대폰만 들고 음성으로도 할 수 있어요."
    >
      {!me && !loadError && <p className="py-12 text-center text-muted-foreground">불러오는 중이에요.</p>}
      {missing && (
        <div className="py-12 text-center">
          <p className="break-keep text-muted-foreground">{missing.text}</p>
          <Link href={missing.href} className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>
            {missing.label}
          </Link>
        </div>
      )}
      {user && item && !missing && (
        <>
          <p className="mb-4">
            <Link href="/interview" className="font-medium text-brand underline underline-offset-4">
              다른 공고 고르기
            </Link>
          </p>
          <PostingInterview key={item.posting.id} item={item} userId={user.id} />
        </>
      )}
      {me && !item && !missing && (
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
                <Link aria-label={`${p.title} 면접 보기`} className={buttonVariants({ variant: "outline" })} href={interviewHref(p.id)}>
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

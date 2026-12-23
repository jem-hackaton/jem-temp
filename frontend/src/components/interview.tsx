"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import type { Interview, InterviewRequest, InterviewTurn } from "@/lib/types";

function Turn({ turn, number }: { turn: InterviewTurn; number: number }) {
  return (
    <li>
      <p className="text-sm text-muted-foreground">
        {number}. {turn.kind}
      </p>
      <p className="mt-0.5 font-semibold break-keep">{turn.question}</p>
      {turn.answer && <p className="mt-2 border-l-2 pl-3 whitespace-pre-wrap">{turn.answer}</p>}
      {turn.feedback && (
        <div className="mt-3 space-y-2 rounded-lg bg-muted p-4 text-sm break-keep">
          <p className="font-semibold tabular-nums">{turn.feedback.score}점</p>
          <p>{turn.feedback.good}</p>
          <p>{turn.feedback.improve}</p>
          <details>
            <summary className="cursor-pointer font-medium">모범 답안 보기</summary>
            <p className="mt-1.5">{turn.feedback.example}</p>
            <p className="mt-1.5 text-muted-foreground">괄호는 내 실제 경험으로 채우세요.</p>
          </details>
        </div>
      )}
    </li>
  );
}

function Report({ report }: { report: NonNullable<Interview["report"]> }) {
  return (
    <section aria-label="면접 결과" className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <p>
        <strong className="text-3xl text-primary tabular-nums">{report.score}</strong>점
      </p>
      <p className="mt-2 break-keep">{report.summary}</p>
      <div className="mt-4 grid gap-5 text-sm md:grid-cols-2">
        {[
          { title: "잘한 점", items: report.strengths },
          { title: "보완할 점", items: report.improvements },
        ].map(
          ({ title, items }) =>
            items.length > 0 && (
              <div key={title}>
                <h3 className="font-semibold">{title}</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 break-keep">
                  {items.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
            ),
        )}
      </div>
    </section>
  );
}

export function InterviewRoom({
  postingId,
  interview,
  onChange,
}: {
  postingId: string;
  interview: Interview | null;
  onChange: (i: Interview) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState<InterviewRequest["action"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: InterviewRequest["action"]) => {
    setBusy(action);
    setError(null);
    try {
      const body: InterviewRequest = { action, answer: action === "answer" ? answer : "" };
      onChange(await request<Interview>("POST", `/api/saved/${encodeURIComponent(postingId)}/interview`, body));
      setAnswer("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");
    } finally {
      setBusy(null);
    }
  };

  const status = (
    <>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {busy === "start" && "공고와 내 이력서, 자소서를 읽고 질문을 준비하고 있어요."}
        {busy === "answer" && (interview?.remaining ? "답변을 듣고 있어요." : "답변을 듣고 있어요. 마지막 답변이면 평가까지 10초쯤 걸려요.")}
        {busy === "finish" && "면접을 평가하고 있어요. 10초쯤 걸려요."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
    </>
  );

  if (!interview)
    return (
      <div className="max-w-2xl space-y-4">
        <p className="break-keep">
          AI 면접관이 이 공고와 내 스펙, 여기서 쓴 이력서와 자소서를 읽고 질문 4개를 해요. 답이 모호하면 꼬리 질문이
          이어지고, 끝나면 답변마다 점수와 모범 답안을 보여 드려요.
        </p>
        <Button onClick={() => run("start")} disabled={!!busy}>
          면접 시작
        </Button>
        {status}
      </div>
    );

  const last = interview.turns[interview.turns.length - 1];
  const waitingForMe = !interview.report && last.answer === null;
  const answered = interview.turns.some((t) => t.answer);
  return (
    <div className="max-w-3xl space-y-8">
      {interview.report && <Report report={interview.report} />}
      <ol className="space-y-8">
        {interview.turns.map((t, i) => (
          <Turn key={i} turn={t} number={i + 1} />
        ))}
      </ol>
      {waitingForMe && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run("answer");
          }}
        >
          <Textarea
            aria-label="내 답변"
            required
            maxLength={3000}
            value={answer}
            disabled={!!busy}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="면접에서 말하듯이 답해 보세요."
            className="min-h-32 bg-card"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!!busy || !answer.trim()}>
              답변하기
            </Button>
            {answered && (
              <Button variant="ghost" onClick={() => run("finish")} disabled={!!busy}>
                여기서 끝내고 평가받기
              </Button>
            )}
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">
              {interview.remaining > 0 ? `남은 질문 ${interview.remaining}개` : "마지막 질문"}
            </span>
          </div>
        </form>
      )}
      {!interview.report && !waitingForMe && (
        // 마지막 답은 저장됐지만 평가가 실패한 경우
        <Button onClick={() => run("finish")} disabled={!!busy}>
          평가받기
        </Button>
      )}
      {interview.report && (
        <Button variant="outline" onClick={() => run("start")} disabled={!!busy}>
          새 질문으로 다시 하기
        </Button>
      )}
      {status}
    </div>
  );
}

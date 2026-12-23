"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { request } from "@/lib/api";
import { daysLeft, ddayLabel } from "@/lib/postings";
import type { Lesson, StudyDay, StudyTask, StudyView } from "@/lib/types";
import { cn } from "@/lib/utils";

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

/** 시작일부터 n일 뒤 날짜 (YYYY-MM-DD) */
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** `명령어`처럼 백틱으로 감싼 부분을 코드로 보여 준다 */
function Rich({ text }: { text: string }) {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] break-all">
        {part}
      </code>
    ) : (
      part
    ),
  );
}

function QuizForm({ lesson, day, busy, onSubmit }: {
  lesson: Lesson;
  day: StudyDay;
  busy: boolean;
  onSubmit: (answers: number[]) => Promise<boolean>;
}) {
  const [picked, setPicked] = useState<(number | null)[]>(() => day.answers ?? lesson.quiz.map(() => null));
  const [graded, setGraded] = useState(!!day.answers);
  const correct = lesson.quiz.filter((q, i) => picked[i] === q.answer).length;

  return (
    <form
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSubmit(picked as number[])) setGraded(true);
      }}
    >
      {lesson.quiz.map((q, i) => (
        <fieldset key={i} disabled={graded || busy}>
          <legend className="font-semibold break-keep">
            {i + 1}. <Rich text={q.question} />
          </legend>
          <div className="mt-2 space-y-1.5">
            {q.choices.map((c, n) => (
              <label
                key={n}
                className={cn(
                  "flex cursor-pointer gap-3 rounded-2xl border bg-card px-5 py-3 break-keep has-checked:border-brand has-checked:bg-paper dark:has-checked:bg-secondary",
                  graded && "cursor-default",
                  graded && n === q.answer && "border-brand font-semibold",
                  graded && picked[i] === n && n !== q.answer && "border-urgent has-checked:border-urgent",
                )}
              >
                <input
                  type="radio"
                  className="shrink-0 accent-primary"
                  name={`quiz-${i}`}
                  required
                  checked={picked[i] === n}
                  onChange={() => setPicked((p) => p.map((x, k) => (k === i ? n : x)))}
                />
                <span className="flex-1"><Rich text={c} /></span>
                {graded && n === q.answer && <span className="shrink-0 text-sm text-brand">정답</span>}
                {graded && picked[i] === n && n !== q.answer && <span className="shrink-0 text-sm text-urgent">내 답</span>}
              </label>
            ))}
          </div>
          {graded && <p className="mt-2 text-sm break-keep text-muted-foreground"><Rich text={q.explanation} /></p>}
        </fieldset>
      ))}
      {graded ? (
        <div className="flex flex-wrap items-center gap-4">
          <p role="status" className="font-semibold">
            {lesson.quiz.length}문제 중 {correct}문제를 맞혔어요.{" "}
            {day.done ? "이날 공부를 끝냈어요." : "3분의 2 이상 맞히면 끝낼 수 있어요."}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              setPicked(lesson.quiz.map(() => null));
              setGraded(false);
            }}
          >
            다시 풀기
          </Button>
        </div>
      ) : (
        <Button type="submit" disabled={busy}>
          채점하기
        </Button>
      )}
    </form>
  );
}

function LessonView({ lesson, day, busy, onSubmit }: {
  lesson: Lesson;
  day: StudyDay;
  busy: boolean;
  onSubmit: (answers: number[]) => Promise<boolean>;
}) {
  return (
    <>
      <section aria-label="핵심 요약" className="border-t pt-8 first:border-t-0 first:pt-0">
        <h2 className="section-title">핵심 요약</h2>
        <ul className="mt-4 list-disc space-y-2.5 pl-5 leading-relaxed break-keep">
          {lesson.summary.map((s, i) => (
            <li key={i}><Rich text={s} /></li>
          ))}
        </ul>
      </section>
      {lesson.problems.length > 0 && (
        <section aria-label="추천 문제" className="border-t pt-8 first:border-t-0 first:pt-0">
          <h2 className="section-title">직접 해 보기</h2>
          <ol className="mt-4 space-y-5">
            {lesson.problems.map((p, i) => (
              <li key={i} className="break-keep">
                <p className="font-medium">
                  {i + 1}. <Rich text={p.question} />
                </p>
                <details className="mt-1.5 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">답 보기</summary>
                  <p className="mt-1.5 whitespace-pre-line"><Rich text={p.answer} /></p>
                </details>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section aria-label="퀴즈" className="border-t pt-8 first:border-t-0 first:pt-0">
        <h2 className="mb-4 section-title">이해했는지 확인하기</h2>
        <QuizForm lesson={lesson} day={day} busy={busy} onSubmit={onSubmit} />
      </section>
    </>
  );
}

/** 할 일과 시간만 보이고, 방법과 완료 기준은 펼쳐서 본다 */
function TaskList({ tasks, busy, onCheck }: { tasks: StudyTask[]; busy: boolean; onCheck: (index: number, done: boolean) => void }) {
  return (
    <ol className="mt-4 space-y-2">
      {tasks.map((t, i) => (
        <li key={i} className="rounded-2xl bg-tint px-4 py-3 break-keep">
          <div className="flex items-start justify-between gap-3">
            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={t.done} disabled={busy} onChange={(e) => onCheck(i, e.target.checked)} />
              <span className={cn("font-semibold", t.done && "text-muted-foreground line-through")}>
                <Rich text={t.text} />
              </span>
            </label>
            <span className="shrink-0 text-sm font-medium tabular-nums text-brand">{t.minutes}분</span>
          </div>
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-muted-foreground">{t.kind || "공부"} 방법과 완료 기준</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              {t.method.map((step, k) => (
                <li key={k}><Rich text={step} /></li>
              ))}
            </ol>
            <p className="mt-2 font-medium">
              완료 기준: <Rich text={t.done_when} />
            </p>
          </details>
        </li>
      ))}
    </ol>
  );
}

export function StudyRoom() {
  const id = useSearchParams().get("card") ?? "";
  return <CardStudy key={id} id={id} />;
}

function CardStudy({ id }: { id: string }) {
  const [view, setView] = useState<StudyView | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/plan/cards/${encodeURIComponent(id)}/study`;

  useEffect(() => {
    if (id) request<StudyView>("GET", path).then(setView, (e) => setError(message(e)));
  }, [id, path]);

  const run = async (label: string, url: string, body?: unknown, method: "POST" | "PATCH" = "POST") => {
    setBusy(label);
    setError(null);
    try {
      setView(await request<StudyView>(method, url, body));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const notice = (
    <>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {busy}
      </p>
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
    </>
  );
  const back = (
    <Link href="/plan" className="font-medium underline underline-offset-4">
      일정으로 돌아가기
    </Link>
  );

  if (!view)
    return (
      <Page art="book" title="공부" lead={!error && (id ? "불러오는 중이에요." : "일정에서 공부할 카드를 골라 주세요.")} above={(error || !id) && back}>
        {error && notice}
      </Page>
    );

  const { card, study } = view;
  const dday = daysLeft(card.due);
  const finished = study?.days.filter((d) => d.done).length ?? 0;
  const firstOpen = study?.days.findIndex((d) => !d.done) ?? 0;
  const current = chosen ?? Math.max(firstOpen, 0);
  const day = study?.days[current];
  // 루틴을 나눌 때 고른 곳과 학습지를 만들 때 고른 곳을 합친다
  const sites = [...new Map([...(day?.sites ?? []), ...(day?.lesson?.sites ?? [])].map((s) => [s.url, s])).values()];
  const lastDate = study && addDays(study.started_on, study.days.length - 1);
  // 오늘 분량은 아직 안 끝낸 첫 날이다. 일정 페이지의 "오늘 할 공부"와 같은 계산이다
  const late = study && firstOpen >= 0 ? -(daysLeft(study.started_on) ?? 0) - firstOpen : -1;
  const left = (study?.days[firstOpen]?.plan ?? []).reduce((sum, t) => sum + (t.done ? 0 : t.minutes), 0);

  return (
    <Page
      art="book"
      title={card.title}
      above={back}
      lead={
        <p>
          약 {card.hours}시간{dday !== null && `, ${dday < 0 ? "기한 지남" : ddayLabel(dday)}`}
          {card.posting_ids.length > 1 && `, 공고 ${card.posting_ids.length}개에 함께 쓰는 공부`}
        </p>
      }
    >

      {!study && (
        <div className="panel max-w-3xl space-y-6 p-5 text-lg sm:p-8">
          <p className="break-keep">
            하루 준비 시간에 맞춰 날짜별로 할 일을 정해 드려요.
          </p>
          <Button onClick={() => run("내 스펙에서 이미 아는 것을 빼고 날짜를 나누고 있어요.", path)} disabled={!!busy}>
            오늘부터 시작
          </Button>
          {notice}
        </div>
      )}

      {study && day && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <section aria-label="날짜별 공부" className="panel p-4 lg:sticky lg:top-28">
            <p className="section-title flex items-baseline justify-between px-3 pt-1">
              끝낸 날{" "}
              <span className="text-brand">
                {finished}/{study.days.length}
              </span>
            </p>
            <div className="mx-3 mt-3 mb-4 h-1.5 rounded-full bg-input">
              <div className="h-full rounded-full bg-ring" style={{ width: `${(finished / study.days.length) * 100}%` }} />
            </div>
            {firstOpen >= 0 && (
              <p role="status" aria-label="오늘 공부 현황" className="mx-3 mb-3 text-sm font-medium">
                {late < 0 ? "오늘 분량을 끝냈어요" : left > 0 ? `오늘 남은 시간 ${left}분` : "오늘 분량이 있어요"}
                {late > 0 && <span className="text-urgent"> · {late}일 밀렸어요</span>}
              </p>
            )}
            {card.due && lastDate && lastDate > card.due && finished < study.days.length && (
              <p className="px-3 pb-2 text-sm break-keep text-urgent">
                하루에 하나씩 하면 기한을 넘겨요. 하루에 두 개씩 해 보세요.
              </p>
            )}
            <ol>
              {study.days.map((d, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-current={i === current ? "true" : undefined}
                    onClick={() => setChosen(i)}
                    className={cn(
                      "flex w-full gap-3 rounded-2xl px-3 py-3 text-left hover:bg-secondary",
                      i === current && "bg-paper ring-2 ring-primary font-semibold dark:bg-secondary dark:ring-0",
                    )}
                  >
                    <span className="w-12 shrink-0 font-medium tabular-nums text-brand">
                      {addDays(study.started_on, i).slice(5).replace("-", ".")}
                    </span>
                    <span className="flex-1 break-keep">{d.title}</span>
                    {d.done && <span className="shrink-0 text-sm text-brand">완료</span>}
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <div className="panel min-w-0 space-y-10 p-5 sm:p-8">
            <section aria-label="오늘 할 일" className="border-t pt-8 first:border-t-0 first:pt-0">
              <p className="text-sm text-muted-foreground">{current + 1}일차</p>
              <h2 className="mt-1 text-3xl font-semibold tracking-[-0.022em] sm:text-4xl break-keep">{day.title}</h2>
              {day.plan?.length ? (
                <TaskList
                  tasks={day.plan}
                  busy={!!busy}
                  onCheck={(i, done) => run("저장하고 있어요.", `${path}/${current}/tasks/${i}`, { done }, "PATCH")}
                />
              ) : (
                <ul className="mt-4 list-disc space-y-1.5 pl-5 break-keep">
                  {day.tasks.map((t, i) => (
                    <li key={i}><Rich text={t} /></li>
                  ))}
                </ul>
              )}
              {sites.length > 0 && (
                <div className="mt-6">
                  <h3 className="font-semibold">공부에 도움이 되는 곳</h3>
                  <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
                    {sites.map((s) => (
                      <li key={s.url}>
                        <a className="text-brand underline underline-offset-4" href={s.url} target="_blank" rel="noreferrer">
                          {s.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!day.lesson && (
                <Button
                  className="mt-5"
                  disabled={!!busy}
                  onClick={() => run("요약과 문제, 퀴즈를 만들고 있어요. 10초쯤 걸려요.", `${path}/${current}`)}
                >
                  학습지 열기
                </Button>
              )}
            </section>
            {notice}
            {card.status === "done" && (
              <p className="font-semibold text-brand">모든 날을 끝내서 일정의 카드를 완료로 옮겼어요.</p>
            )}
            {day.lesson && (
              <LessonView
                key={current}
                lesson={day.lesson}
                day={day}
                busy={!!busy}
                onSubmit={(answers) => run("채점하고 있어요.", `${path}/${current}/quiz`, { answers })}
              />
            )}
            {day.done && current + 1 < study.days.length && (
              <Button onClick={() => setChosen(current + 1)}>다음 날 공부로</Button>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}

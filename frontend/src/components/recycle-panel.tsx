"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Dday } from "@/components/dday";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { NextPosting, Recycle } from "@/lib/types";

const message = (e: unknown) => (e instanceof Error ? e.message : "알 수 없는 오류가 났어요.");

function NextItem({ next }: { next: NextPosting }) {
  const { me, save } = useApp();
  const [pending, setPending] = useState(false);
  const { posting } = next;
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  const link = safeUrl(posting.url);
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 rounded-2xl bg-tint p-5">
      <Dday deadline={posting.deadline} />
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm text-muted-foreground">
          {TYPE_LABELS[posting.type]} <span className="text-foreground">{posting.org}</span>
        </p>
        <h4 className="font-semibold break-keep">
          {link ? (
            <a className="hover:underline" href={link} target="_blank" rel="noreferrer">
              {posting.title}
            </a>
          ) : (
            posting.title
          )}
        </h4>
        <p className="mt-1 text-sm break-keep text-brand">다시 쓰는 준비: {next.reused.join(", ")}</p>
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-muted-foreground">더 할 일 {next.todo.length}개</summary>
          <ul className="mt-1.5 space-y-1">
            {next.todo.map((t, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="break-keep">{t.title}</span>
                <span className="shrink-0 tabular-nums">{t.hours}시간</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div className="ml-auto text-right">
        <p className="font-display text-2xl leading-none whitespace-nowrap text-brand">+{next.extra_hours}시간</p>
        <p className="mt-1 text-xs text-muted-foreground">{next.saved ? "내 일정 기준" : "요건을 추정한 값"}</p>
        <div className="mt-2">
          {saved ? (
            <Link className="text-sm underline underline-offset-4" href="/plan">
              일정 보기
            </Link>
          ) : (
            <Button
              size="sm"
              aria-label={`${posting.title} 담기`}
              disabled={pending}
              onClick={async () => {
                setPending(true);
                await save(posting.id);
                setPending(false);
              }}
            >
              담기
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

/** 불합격한 공고에서 남은 준비와, 그 준비로 갈 수 있는 다음 공고 */
export function RecyclePanel({ postingId }: { postingId: string }) {
  const [recycle, setRecycle] = useState<Recycle | null>(null);
  const [next, setNext] = useState<NextPosting[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/saved/${encodeURIComponent(postingId)}/recycle`;

  useEffect(() => {
    request<Recycle>("GET", path).then(setRecycle, (e) => setError(message(e)));
  }, [path]);

  const find = async () => {
    setBusy(true);
    setError(null);
    try {
      setNext(await request<NextPosting[]>("POST", path));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="남은 준비" className="mt-6 space-y-5 border-t pt-6">
      <Link href="/status" className="inline-block font-medium text-brand underline underline-offset-4">
        지원 현황에서 담은 공고로 환승하기
      </Link>
      {recycle?.spent_hours === 0 && (
        <p className="text-sm break-keep text-muted-foreground">
          완료한 준비가 없어 다시 쓸 시간을 셀 수 없어요. 이미 끝낸 일이 있으면 불합격을 취소하고{" "}
          <Link className="underline underline-offset-4" href="/plan">
            일정
          </Link>
          에서 완료로 옮겨 주세요.
        </p>
      )}
      {recycle && recycle.spent_hours > 0 && (
        <>
          <div className="feature">
            <p className="feature-title">
              여기에 쓴 {recycle.spent_hours}시간 중{" "}
              <strong className="font-normal whitespace-nowrap">{recycle.kept_hours}시간</strong>은 남아 있어요.
            </p>
            <ul className="mt-8 divide-y divide-foreground/15 border-t border-foreground/15">
              {recycle.works
                .filter((w) => w.kept > 0)
                .map((w, i) => (
                  <li key={i} className="flex justify-between gap-3 py-3">
                    <span className="min-w-0 break-keep">{w.title}</span>
                    <span className="shrink-0">{w.kept}시간</span>
                  </li>
                ))}
            </ul>
          </div>
          <p className="text-sm break-keep text-muted-foreground">
            공부와 자격증, 공통 이력서·자소서·면접 답변은 그대로 세고, 회사에 맞춘 글과 면접은 절반만 셌어요.
          </p>
          {!next && (
            <Button onClick={find} disabled={busy}>
              이 준비로 갈 수 있는 공고 찾기
            </Button>
          )}
        </>
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {busy && "모집 중인 공고에서 내 준비를 다시 쓸 수 있는 곳을 찾고 있어요. 15초쯤 걸려요."}
      </p>
      {error && (
        <p role="alert" className="text-sm text-urgent">
          {error}
        </p>
      )}
      {next?.length === 0 && (
        <p className="text-sm break-keep text-muted-foreground">
          지금 모집 중인 공고 중에는 이 준비를 다시 쓰면서 마감에 맞출 수 있는 곳을 찾지 못했어요.
        </p>
      )}
      {!!next?.length && (
        <div>
          <h3 className="section-title">조금만 더하면 지원할 수 있어요</h3>
          <ul className="mt-3 space-y-3">
            {next.map((n) => (
              <NextItem key={n.posting.id} next={n} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

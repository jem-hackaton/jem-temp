"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { Dday } from "@/components/dday";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApp } from "@/hooks/use-app";
import { matchedKeywords, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { Posting, PostingType } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 40;

function Row({ posting, matched }: { posting: Posting; matched: string[] }) {
  const { me, save, unsave } = useApp();
  const [pending, setPending] = useState(false);
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  const matchedSet = new Set(matched.map((k) => k.toLowerCase()));

  async function toggle() {
    setPending(true);
    await (saved ? unsave(posting.id) : save(posting.id));
    setPending(false);
  }

  return (
    <li className="flex gap-3 border-b py-4 sm:gap-5">
      <Dday deadline={posting.deadline} />
      <details className="group min-w-0 flex-1">
        <summary className="cursor-pointer list-none rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[posting.type]}
            {posting.org && <span className="text-foreground"> {posting.org}</span>}
          </p>
          <h2 className="mt-0.5 font-semibold break-keep group-hover:underline">{posting.title}</h2>
          {matched.length > 0 && (
            <p className="mt-1.5 text-sm text-primary">내 스펙과 겹침: {matched.slice(0, 6).join(", ")}</p>
          )}
          <p className="mt-1 line-clamp-1 text-sm text-muted-foreground group-open:line-clamp-none">
            {posting.tags.filter((t) => !matchedSet.has(t.toLowerCase())).join(", ")}
          </p>
        </summary>
        <dl className="mt-3 grid gap-2 text-sm">
          {Object.entries(posting.details).map(([k, v]) => (
            <div key={k} className="grid gap-x-4 sm:grid-cols-[7rem_1fr]">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="whitespace-pre-line">{v}</dd>
            </div>
          ))}
          <div className="grid gap-x-4 sm:grid-cols-[7rem_1fr]">
            <dt className="text-muted-foreground">출처</dt>
            <dd className="flex flex-wrap gap-x-4">
              {posting.source}
              {safeUrl(posting.url) && (
                <a className="underline underline-offset-4" href={safeUrl(posting.url)} target="_blank" rel="noreferrer">
                  공고 원문
                </a>
              )}
              {safeUrl(posting.apply_url) && posting.apply_url !== posting.url && (
                <a className="underline underline-offset-4" href={safeUrl(posting.apply_url)} target="_blank" rel="noreferrer">
                  지원 페이지
                </a>
              )}
            </dd>
          </div>
        </dl>
      </details>
      <Button
        variant={saved ? "secondary" : "default"}
        aria-label={`${posting.title} ${saved ? "빼기" : "담기"}`}
        onClick={toggle}
        disabled={pending || !me}
      >
        {saved ? "담김" : "담기"}
      </Button>
    </li>
  );
}

export default function BoardPage() {
  const { board, me, loadError } = useApp();
  const [type, setType] = useState<PostingType | "all">("all");
  const [query, setQuery] = useState("");
  const [sortChoice, setSort] = useState<"match" | "deadline" | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const search = useDeferredValue(query.trim().toLowerCase());
  const spec = me?.spec ?? null;
  const sort = sortChoice ?? (spec ? "match" : "deadline");

  const all = useMemo(
    () => (board?.postings ?? []).map((posting) => ({ posting, matched: matchedKeywords(posting, spec) })),
    [board, spec],
  );
  const searched = useMemo(
    () =>
      all.filter(({ posting: p }) =>
        search.split(/\s+/).every((w) => [p.title, p.org, ...p.tags].join(" ").toLowerCase().includes(w)),
      ),
    [all, search],
  );
  const shown = useMemo(() => {
    const list = searched.filter(({ posting }) => type === "all" || posting.type === type);
    // 서버가 마감순으로 보내고 sort는 안정 정렬이라, 겹치는 수가 같으면 마감순이 유지된다
    return sort === "match" ? list.sort((a, b) => b.matched.length - a.matched.length) : list;
  }, [searched, type, sort]);

  const counts = (t: PostingType) => searched.filter(({ posting }) => posting.type === t).length;
  const offline = board?.sources.filter((s) => !s.live).map((s) => s.name) ?? [];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-bold break-keep">지금 지원할 수 있는 공고{board && ` ${board.postings.length}개`}</h1>
      {me && !spec && (
        <p className="mt-2 text-muted-foreground">
          <Link href="/spec" className="font-medium text-primary underline underline-offset-4">
            내 스펙을 등록
          </Link>
          하면 나와 겹치는 공고부터 보여 드려요.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="공고 유형">
        {(["all", ...Object.keys(TYPE_LABELS)] as (PostingType | "all")[]).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={type === t}
            onClick={() => {
              setType(t);
              setLimit(PAGE);
            }}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
              type === t && "border-primary bg-primary text-primary-foreground hover:bg-primary",
            )}
          >
            {t === "all" ? "전체" : TYPE_LABELS[t]}{" "}
            <span className="tabular-nums">{t === "all" ? searched.length : counts(t)}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 border-b pb-4">
        <Input
          type="search"
          aria-label="공고 검색"
          placeholder="회사, 직무, 기술로 검색"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          className="max-w-xs"
        />
        <select
          aria-label="정렬"
          value={sort}
          onChange={(e) => setSort(e.target.value as "match" | "deadline")}
          className="h-8 rounded-lg border bg-background px-2 text-sm"
        >
          <option value="deadline">마감 빠른 순</option>
          <option value="match" disabled={!spec}>
            내 스펙과 많이 겹치는 순
          </option>
        </select>
      </div>

      {!board && !loadError && <p className="py-12 text-center text-muted-foreground">공고를 불러오는 중이에요.</p>}
      {board && shown.length === 0 && (
        <p className="py-12 text-center text-muted-foreground">조건에 맞는 공고가 없어요. 검색어나 유형을 바꿔 보세요.</p>
      )}
      <ul>
        {shown.slice(0, limit).map(({ posting, matched }) => (
          <Row key={posting.id} posting={posting} matched={matched} />
        ))}
      </ul>
      {shown.length > limit && (
        <div className="py-6 text-center">
          <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>
            {Math.min(PAGE, shown.length - limit)}개 더 보기
          </Button>
        </div>
      )}
      {offline.length > 0 && (
        <p className="py-4 text-sm text-muted-foreground">
          {offline.join(", ")} 공고는 실시간이 아니라 저장해 둔 목록이에요. 지원 전에 원문을 확인하세요.
        </p>
      )}
    </main>
  );
}

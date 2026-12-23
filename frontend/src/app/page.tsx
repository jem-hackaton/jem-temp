"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Dday } from "@/components/dday";
import { Hourglass } from "@/components/hourglass";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { daysLeft, matchedKeywords, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { Posting, PostingType } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 40;

function Row({ posting, matched }: { posting: Posting; matched: string[] }) {
  const { user, login, me, save, unsave } = useApp();
  const [pending, setPending] = useState(false);
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  const matchedSet = new Set(matched.map((k) => k.toLowerCase()));

  async function toggle() {
    if (!user) return login();
    setPending(true);
    await (saved ? unsave(posting.id) : save(posting.id));
    setPending(false);
  }

  return (
    <li className="flex gap-3 border-b px-4 py-5 last:border-b-0 hover:bg-muted sm:gap-6 sm:px-6">
      <Dday deadline={posting.deadline} />
      <details className="group min-w-0 flex-1">
        <summary className="cursor-pointer list-none rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[posting.type]}
            {posting.org && <span className="font-medium text-foreground"> {posting.org}</span>}
          </p>
          <h2 className="mt-1 text-lg leading-snug font-semibold break-keep group-hover:underline">{posting.title}</h2>
          {matched.length > 0 && (
            <p className="mt-1.5 text-sm font-medium text-phosphor">내 스펙과 겹침: {matched.slice(0, 6).join(", ")}</p>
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
        variant={saved ? "secondary" : "outline"}
        aria-label={`${posting.title} ${saved ? "빼기" : "담기"}`}
        onClick={toggle}
        disabled={pending || (user !== null && !me)}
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

  const closing = all.filter(({ posting }) => {
    const days = daysLeft(posting.deadline);
    return days !== null && days >= 0 && days <= 3;
  }).length;

  return (
    <main className="page">
      <h1 className="page-title">
        지금 지원할 수 있는 공고
        {board && <span className="font-pixel font-normal text-phosphor"> {board.postings.length}</span>}
        {board && "개"}
      </h1>

      <section className="crt crt-on mt-8 p-4 text-base sm:p-8">
        <div className="grid items-center gap-x-12 lg:grid-cols-[auto_1fr]">
          <Hourglass className="hidden px-6 leading-none lg:block" />
          <div>
            <p className="border-b border-phosphor/40 px-3 pb-3">
              {board ? `3일 안에 마감되는 공고 ${closing}개` : loadError ? "공고를 불러오지 못했어요" : "공고를 불러오는 중"}
            </p>
            <div className="mt-3" role="group" aria-label="공고 유형">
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
                    "flex w-full items-center gap-3 px-3 py-1.5 text-left outline-none hover:bg-phosphor/20 focus-visible:ring-2 focus-visible:ring-ring",
                    type === t && "crt-inverse hover:bg-phosphor",
                  )}
                >
                  {t === "all" ? "전체" : TYPE_LABELS[t]} <span aria-hidden className="leader" />
                  <span>{board ? (t === "all" ? searched.length : counts(t)) : "-"}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <label className="mt-5 flex items-center gap-3 border-t border-phosphor/40 px-3 pt-4 focus-within:border-phosphor">
          <span aria-hidden>검색 &gt;</span>
          <input
            type="search"
            aria-label="공고 검색"
            placeholder="회사, 직무, 기술"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            className="h-9 min-w-0 flex-1 bg-transparent outline-none placeholder:text-phosphor/70"
          />
        </label>
      </section>

      <div className="mt-10 mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-semibold">
          {type === "all" ? "전체" : TYPE_LABELS[type]} {board && `${shown.length}개`}
        </p>
        <select
          aria-label="정렬"
          value={sort}
          onChange={(e) => setSort(e.target.value as "match" | "deadline")}
          className="h-10 rounded-full border border-input bg-card px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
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
      <ul className={cn(shown.length > 0 && "glass")}>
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

"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Dday } from "@/components/dday";
import { Hero } from "@/components/hero";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { buildPreps, type Prep } from "@/lib/preps";
import { daysLeft, matchedKeywords, safeUrl, TYPE_LABELS } from "@/lib/postings";
import type { PlanCard, PlanView, Posting, PostingType, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE = 40;
const NO_SAVED: SavedPosting[] = [];
const NO_CARDS: PlanCard[] = [];

function Row({ posting, matched, preps }: { posting: Posting; matched: string[]; preps: Prep[] }) {
  const { user, login, me, save, unsave } = useApp();
  const [pending, setPending] = useState(false);
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  const matchedSet = new Set(matched.map((k) => k.toLowerCase()));

  const names = (state: Prep["state"]) => preps.filter((p) => p.state === state && !matchedSet.has(p.label.toLowerCase())).map((p) => p.label);
  const done = names("done");
  const need = saved ? [] : names("need"); // 담은 공고끼리는 당연히 겹친다

  async function toggle() {
    if (!user) return login();
    setPending(true);
    await (saved ? unsave(posting.id) : save(posting.id));
    setPending(false);
  }

  return (
    <li className={cn("flex gap-3 py-6 sm:gap-8", saved && "bg-tint px-3 sm:px-6")}>
      <Dday deadline={posting.deadline} />
      <details className="group min-w-0 flex-1">
        <summary className="cursor-pointer list-none rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          <p className="text-sm text-muted-foreground">
            {TYPE_LABELS[posting.type]}
            {posting.org && <span className="font-medium text-foreground"> {posting.org}</span>}
          </p>
          <h2 className="mt-1 text-lg leading-snug font-semibold break-keep group-hover:underline">{posting.title}</h2>
          {matched.length > 0 && (
            <p className="mt-1.5 text-sm font-medium text-brand">내 스펙과 겹침: {matched.slice(0, 6).join(", ")}</p>
          )}
          {done.length > 0 && <p className="mt-1.5 text-sm font-semibold text-brand">이미 해둔 준비: {done.slice(0, 6).join(", ")}</p>}
          {need.length > 0 && <p className="mt-1.5 text-sm font-medium">담은 공고와 겹치는 준비: {need.slice(0, 6).join(", ")}</p>}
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
  const { board, me, loadError, analyzing } = useApp();
  const [type, setType] = useState<PostingType | "all">("all");
  const [query, setQuery] = useState("");
  const [sortChoice, setSort] = useState<"match" | "deadline" | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [cards, setCards] = useState(NO_CARDS);
  const search = useDeferredValue(query.trim().toLowerCase());
  const spec = me?.spec ?? null;
  const sort = sortChoice ?? (spec ? "match" : "deadline");

  const all = useMemo(
    () => (board?.postings ?? []).map((posting) => ({ posting, matched: matchedKeywords(posting, spec) })),
    [board, spec],
  );
  // 끝낸 준비를 알아야 겹치는 공고를 짚는다. 카드를 합치는 일(LLM)은 일정 화면에서만 한다
  const saved = me?.saved ?? NO_SAVED;
  const ready = saved.length > 0 && analyzing.size === 0;
  useEffect(() => {
    if (!ready) return;
    let stale = false;
    request<PlanView>("GET", "/api/plan")
      .then((p) => !stale && setCards(p.cards))
      .catch(() => {}); // 못 불러와도 공고의 태그만으로 그린다
    return () => {
      stale = true;
    };
  }, [ready, saved]);
  const mine = saved.length ? cards : NO_CARDS;

  const everything = useMemo(() => {
    const ids = new Set(board?.postings.map((p) => p.id));
    return [...(board?.postings ?? []), ...saved.map((s) => s.posting).filter((p) => !ids.has(p.id))]; // 직접 등록한 공고
  }, [board, saved]);
  const preps = useMemo(() => buildPreps(everything, saved, mine, spec), [everything, saved, mine, spec]);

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
    <main className="flex flex-1 flex-col">
      <Hero>
        <div className="wrap pt-40 pb-12 text-center sm:pt-44 sm:pb-16">
          <h1 className="page-title">
            지금 지원할 수 있는 공고{board && ` ${board.postings.length}개`}
          </h1>
          <p className="mt-4 text-lg">
            {board ? `3일 안에 마감되는 공고 ${closing}개` : loadError ? "공고를 불러오지 못했어요" : "공고를 불러오는 중"}
          </p>
          <input
            type="search"
            aria-label="공고 검색"
            placeholder="회사, 직무, 기술로 검색"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            className="mt-8 h-14 w-full max-w-xl rounded-full bg-card px-7 text-lg outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-brand"
          />
          <div role="group" aria-label="공고 유형" className="mt-12 grid grid-cols-2 gap-2 text-left sm:mt-20 sm:grid-cols-4 lg:grid-cols-8">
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
                  "flex items-center justify-between gap-2 rounded-2xl border border-input/60 bg-white/55 px-4 py-2.5 text-sm font-semibold backdrop-blur-md outline-none hover:bg-white/90 focus-visible:ring-3 focus-visible:ring-brand sm:flex-col sm:items-start sm:rounded-3xl sm:py-4",
                  type === t && "border-primary bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {t === "all" ? "전체" : TYPE_LABELS[t]}{" "}
                <span className="font-display text-2xl leading-none font-light sm:text-4xl">
                  {board ? (t === "all" ? searched.length : counts(t)) : "-"}
                </span>
              </button>
            ))}
          </div>
        </div>
      </Hero>

      <div className="wrap pb-24">
      <div className="mt-4 mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="section-title">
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
      <ul className={cn("divide-y", shown.length > 0 && "border-y")}>
        {shown.slice(0, limit).map(({ posting, matched }) => (
          <Row key={posting.id} posting={posting} matched={matched} preps={preps.of(posting.id)} />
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
      </div>
    </main>
  );
}

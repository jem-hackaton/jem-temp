"use client";

import { Search } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Dday } from "@/components/dday";
import { Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { request } from "@/lib/api";
import { buildPreps } from "@/lib/preps";
import { daysLeft, matchedKeywords, TYPE_LABELS } from "@/lib/postings";
import { desiredRoles, ROLES, type Role, rolesOf } from "@/lib/roles";
import { similarTo, type Similar } from "@/lib/similar";
import type { PlanCard, PlanView, Posting, PostingType, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PostingModal } from "./posting-modal";
import { type Overlap, overlapsOf, SaveButton } from "./save-button";

const PAGE_SIZE = 10;
// 화면에 들어올 때마다 하나를 무작위로 보여 준다. count는 공고를 불러오기 전에는 없다
const TITLES: ((count?: number) => string)[] = [
  (count) => (count === undefined ? "오늘 지원할 수 있는 공고" : `오늘 지원할 수 있는 공고 ${count}개`),
  (count) => (count === undefined ? "공고를 한곳에 모았어요" : `공고 ${count}개, 한곳에 모았어요`),
  () => "준비할 공고를 골라 보세요",
  () => "여기서 취뽀할 곳을 찾아요",
];
const randomTitle = () => TITLES[Math.floor(Math.random() * TITLES.length)];
let currentTitle = randomTitle();
// 화면을 떠날 때 다음에 보여 줄 문구를 골라 둔다
function subscribeTitle(onChange: () => void) {
  onChange();
  return () => {
    currentTitle = randomTitle();
  };
}
const NO_SAVED: SavedPosting[] = [];
const NO_CARDS: PlanCard[] = [];
// Next.js는 최근에 본 몇 화면의 상태만 남긴다. 여러 곳을 다녀와도 고른 직무가 남게 따로 기억한다 (새로고침하면 풀린다)
let lastRoles: Role[] = [];
const inRoles = (own: Role[], picked: Role[]) => picked.length === 0 || picked.some((r) => own.includes(r));
// 직무를 고르면 채용과 인턴 위주로 보여 준다. 부트캠프와 동아리는 유형을 골랐을 때만 나온다
const isExtra = (p: Posting) => p.type === "bootcamp" || p.type === "club";

const postingUrl = (id: string | null) => (id ? `/postings?${new URLSearchParams({ posting: id })}` : "/postings");

function Row({ posting, overlap, onOpen }: { posting: Posting; overlap?: Overlap; onOpen: () => void }) {
  const { me } = useApp();
  const saved = !!me?.saved.some((s) => s.posting.id === posting.id);
  return (
    <li
      className={cn(
        "panel relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] content-start items-start gap-x-4 gap-y-5 p-6 transition-colors hover:border-ring/60 motion-reduce:transition-none",
        saved && "border-ring/60 bg-primary/15",
      )}
    >
      <Dday deadline={posting.deadline} />
      <div className="order-last col-span-2 min-w-0">
        <p className="truncate text-sm text-muted-foreground">
          {TYPE_LABELS[posting.type]} <span className="font-medium text-foreground">{posting.org}</span>
        </p>
        <h2 className="mt-1.5 text-xl leading-7 font-semibold tracking-[-0.01em] break-keep wrap-anywhere md:h-14">
          {/* 카드 전체를 눌러도 열린다 */}
          <button
            id={`posting-${posting.id}`}
            type="button"
            aria-haspopup="dialog"
            onClick={onOpen}
            className="line-clamp-2 w-full cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
          >
            {posting.title}
          </button>
        </h2>
        {posting.closed && <p className="mt-1.5 text-sm font-medium text-urgent">마감된 것 같아요. 지원 페이지가 없어졌어요.</p>}
        {overlap && (
          <p className="mt-3 truncate text-sm font-medium text-brand">
            {overlap.label}: {overlap.names.join(", ")}
          </p>
        )}
      </div>
      {/* 카드 전체를 덮는 버튼보다 위에 둔다 */}
      <div className="relative z-1">
        <SaveButton posting={posting} />
      </div>
    </li>
  );
}

/** 주소의 공고를 모달로 연다. 주소를 읽는 부분만 나눠서 목록은 먼저 그려지게 한다 */
function OpenPosting({
  list,
  find,
  overlapsFor,
  similarFor,
  ready,
  onShow,
  onClose,
}: {
  list: Posting[]; // 지금 목록 (이전·다음 순서)
  find: (id: string) => Posting | undefined;
  overlapsFor: (posting: Posting) => Overlap[];
  similarFor: (posting: Posting) => Similar[];
  ready: boolean;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const id = useSearchParams().get("posting");
  const here = usePathname() === "/postings"; // 다른 화면의 주소에도 posting이 있다
  if (!id || !here) return null;
  const posting = find(id);
  if (!posting) {
    return ready && (
      <p role="status" className="mt-6 text-sm text-muted-foreground">
        링크의 공고를 찾지 못했어요. 마감됐거나 내려간 공고일 수 있어요.
      </p>
    );
  }
  const index = list.findIndex((p) => p.id === id);
  return (
    <PostingModal
      posting={posting}
      overlaps={overlapsFor(posting)}
      position={index < 0 ? null : { index, total: list.length }}
      similar={Object.keys(posting.details).length > 0 ? [] : similarFor(posting)}
      onMove={(step) => onShow(list[index + step].id)}
      onShow={onShow}
      onClose={onClose}
    />
  );
}

function Chip({ label, count, on, onClick }: { label: string; count?: number | string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-11 shrink-0 items-center gap-2 rounded-full border border-input bg-white/75 px-4 text-sm font-semibold whitespace-nowrap outline-none hover:bg-accent dark:border-foreground/12 dark:bg-foreground/5 dark:hover:bg-foreground/12 focus-visible:ring-3 focus-visible:ring-ring",
        on && "border-transparent bg-paper text-ink hover:bg-paper dark:border-transparent dark:bg-paper dark:hover:bg-paper not-dark:bg-primary not-dark:text-white not-dark:hover:bg-primary not-dark:hover:text-white",
        count === 0 && !on && "opacity-60",
      )}
    >
      {label} {count !== undefined && <span className={cn("tabular-nums", on ? "text-primary not-dark:text-white" : "text-brand")}>{count}</span>}
    </button>
  );
}

export default function BoardPage() {
  const { user, board, me, loadError, analyzing } = useApp();
  const [type, setType] = useState<PostingType | "all">("all");
  const [roles, setRoles] = useState<Role[]>(() => lastRoles); // 비어 있으면 모든 직무
  const [withUnknown, setWithUnknown] = useState(false); // 직무가 적혀 있지 않은 공고도 함께 보기
  const [query, setQuery] = useState("");
  const [sortChoice, setSort] = useState<"match" | "deadline" | null>(null);
  const [page, setPage] = useState(1);
  const [cards, setCards] = useState(NO_CARDS);
  // 서버가 그린 화면과 어긋나지 않게 문구는 브라우저에서만 고른다. 그전에는 빈 줄로 자리만 잡는다
  const title = useSyncExternalStore(subscribeTitle, () => currentTitle, () => null);
  const listTop = useRef<HTMLDivElement>(null);
  const search = useDeferredValue(query.trim().toLowerCase());
  const spec = me?.spec ?? null;
  const sort = sortChoice ?? (spec ? "match" : "deadline");

  const all = useMemo(
    () => (board?.postings ?? []).map((posting) => ({ posting, matched: matchedKeywords(posting, spec), roles: rolesOf(posting) })),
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
  const typed = useMemo(() => searched.filter(({ posting }) => type === "all" || posting.type === type), [searched, type]);
  const shown = useMemo(() => {
    const list = typed.filter(
      (p) => (inRoles(p.roles, roles) || (withUnknown && p.roles.length === 0)) && !(roles.length > 0 && type === "all" && isExtra(p.posting)),
    );
    // 서버가 마감순으로 보내고 sort는 안정 정렬이라, 겹치는 수가 같으면 마감순이 유지된다
    if (sort === "match") list.sort((a, b) => b.matched.length - a.matched.length);
    // 직무를 고르면 공모전은 채용과 인턴 뒤에 둔다
    return roles.length > 0 ? list.sort((a, b) => Number(a.posting.type === "contest") - Number(b.posting.type === "contest")) : list;
  }, [typed, roles, withUnknown, sort, type]);

  const pages = Math.ceil(shown.length / PAGE_SIZE);
  const current = Math.min(page, Math.max(pages, 1)); // 다시 불러온 목록이 짧아져도 빈 쪽을 보여주지 않는다
  function goTo(next: number) {
    setPage(next);
    listTop.current?.scrollIntoView();
  }

  // 목록에서 열었으면 뒤로 가기로 닫고, 링크로 바로 들어왔으면 주소만 지운다
  const pushed = useRef(false);
  function openPosting(id: string) {
    pushed.current = true;
    window.history.pushState(null, "", postingUrl(id));
  }
  function closePosting() {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, "", postingUrl(null));
    pushed.current = false;
  }
  function showPosting(id: string) {
    window.history.replaceState(null, "", postingUrl(id));
    const index = shown.findIndex((p) => p.posting.id === id);
    if (index >= 0) setPage(Math.floor(index / PAGE_SIZE) + 1); // 닫았을 때 마지막에 본 공고가 목록에 보이게 한다
  }
  const overlapsFor = (p: Posting) => overlapsOf(matchedKeywords(p, spec), preps.of(p.id), saved.some((s) => s.posting.id === p.id));

  const byRole = searched.filter((p) => inRoles(p.roles, roles) || (withUnknown && p.roles.length === 0));
  const counts = (t: PostingType) => byRole.filter(({ posting }) => posting.type === t).length;
  const extra = roles.length > 0 ? byRole.filter((p) => isExtra(p.posting)).length : 0;
  const unknown = typed.filter((p) => p.roles.length === 0).length;
  const desired = desiredRoles(spec?.desired_roles ?? []);
  const desiredOn = desired.length > 0 && desired.length === roles.length && desired.every((r) => roles.includes(r));
  function pickRoles(next: Role[]) {
    lastRoles = next;
    setRoles(next);
    if (next.length === 0) setWithUnknown(false);
    setPage(1);
  }
  const offline = board?.sources.filter((s) => !s.live).map((s) => s.name) ?? [];

  const closing = all.filter(({ posting }) => {
    const days = daysLeft(posting.deadline);
    return days !== null && days >= 0 && days <= 3;
  }).length;

  return (
    <Page
      art="magnifier"
      title={title?.(board?.postings.length) ?? "\u00a0"}
      lead={board ? `3일 안에 마감되는 공고 ${closing}개` : loadError ? "공고를 불러오지 못했어요" : "공고를 불러오는 중"}
    >
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-6 z-10 size-5 -translate-y-1/2 text-brand" />
            <input
              type="search"
              aria-label="공고 검색"
              placeholder="회사, 직무, 기술로 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              className="glass h-16 w-full rounded-full pr-6 pl-14 text-lg outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring"
            />
          </div>
          <div role="group" aria-label="공고 유형" className="mt-4 flex flex-wrap gap-2">
            {(["all", ...Object.keys(TYPE_LABELS)] as (PostingType | "all")[]).map((t) => (
              <Chip
                key={t}
                label={t === "all" ? "전체" : TYPE_LABELS[t]}
                count={board ? (t === "all" ? byRole.length - extra : counts(t)) : "-"}
                on={type === t}
                onClick={() => {
                  setType(t);
                  setPage(1);
                }}
              />
            ))}
          </div>
          {/* 휴대폰에서는 한 줄로 두고 옆으로 민다. 안쪽 여백은 초점 테두리가 잘리지 않게 한다 */}
          <div role="group" aria-label="직무" className="-mx-1 mt-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:none] md:flex-wrap">
            <Chip label="모든 직무" on={roles.length === 0} onClick={() => pickRoles([])} />
            {desired.length > 0 && <Chip label="내 희망 직무" on={desiredOn} onClick={() => pickRoles(desiredOn ? [] : desired)} />}
            {ROLES.map((r) => (
              <Chip
                key={r}
                label={r}
                count={board ? typed.filter((p) => p.roles.includes(r) && !(type === "all" && isExtra(p.posting))).length : "-"}
                on={roles.includes(r)}
                onClick={() => pickRoles(roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r])}
              />
            ))}
          </div>
          {type === "all" && extra > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">채용과 인턴 위주로 보여 드려요. 부트캠프와 동아리 {extra}개는 위에서 유형을 고르면 볼 수 있어요.</p>
          )}
          {roles.length > 0 && unknown > 0 && (
            <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={withUnknown}
                onChange={(e) => {
                  setWithUnknown(e.target.checked);
                  setPage(1);
                }}
                className="size-4 accent-primary"
              />
              직무가 적혀 있지 않은 개발 공고 {unknown}개도 함께 보기
            </label>
          )}

      <div ref={listTop} className="mt-10 mb-4 flex scroll-mt-28 flex-wrap items-center justify-between gap-3">
        <p className="section-title">
          {[...(type === "all" ? [] : [TYPE_LABELS[type]]), ...roles].join(", ") || "전체"} {board && `${shown.length}개`}
        </p>
        <select
          aria-label="정렬"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value as "match" | "deadline");
            setPage(1);
          }}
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
        <p className="py-12 text-center text-muted-foreground">조건에 맞는 공고가 없어요. 검색어나 유형, 직무를 바꿔 보세요.</p>
      )}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(({ posting }) => (
          <Row key={posting.id} posting={posting} overlap={overlapsFor(posting)[0]} onOpen={() => openPosting(posting.id)} />
        ))}
      </ul>
      <Suspense fallback={null}>
        <OpenPosting
          list={shown.map((p) => p.posting)}
          find={(id) => everything.find((p) => p.id === id)}
          overlapsFor={overlapsFor}
          similarFor={(p) => similarTo(p, board?.postings ?? [], preps)}
          ready={!!board && (user === null || !!me)}
          onShow={showPosting}
          onClose={closePosting}
        />
      </Suspense>
      {pages > 1 && (
        <nav aria-label="공고 페이지" className="flex items-center justify-center gap-4 py-6">
          <Button variant="outline" disabled={current === 1} onClick={() => goTo(current - 1)}>
            이전
          </Button>
          <span aria-live="polite" className="text-sm tabular-nums">
            {current} / {pages}
          </span>
          <Button variant="outline" disabled={current === pages} onClick={() => goTo(current + 1)}>
            다음
          </Button>
        </nav>
      )}
      {offline.length > 0 && (
        <p className="py-4 text-sm text-muted-foreground">
          {offline.join(", ")} 공고는 실시간이 아니라 저장해 둔 목록이에요. 지원 전에 원문을 확인하세요.
        </p>
      )}
    </Page>
  );
}

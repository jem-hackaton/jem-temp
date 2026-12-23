"use client";

import { useMemo, type KeyboardEvent } from "react";
import { layoutGraph, type Dot, type Preps, type PrepState } from "@/lib/posting-graph";
import type { Posting, SavedPosting } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Pick = { kind: "prep" | "posting"; id: string; label: string };

interface Props {
  postings: Posting[];
  saved: SavedPosting[];
  preps: Preps;
  pick: Pick | null;
  onPick: (pick: Pick | null) => void;
}

const DOT: Record<PrepState, string> = {
  done: "fill-primary",
  need: "fill-[#8cc8f2]",
  other: "fill-[#cfdae2]",
};
// 글자 크기가 화면 폭에 따라 작아지지 않게 폭마다 따로 배치한다
const SIZES = [
  { width: 340, className: "max-w-sm md:hidden" },
  { width: 680, className: "hidden md:block xl:hidden" },
  { width: 1200, className: "hidden xl:block" },
];

function Diagram({ postings, saved, preps, pick, onPick, width, className }: Props & { width: number; className: string }) {
  const graph = useMemo(() => layoutGraph(postings, saved, preps, width), [postings, saved, preps, width]);
  const picked = pick?.kind === "prep" ? pick.id : null;
  const pickedIds = new Set(picked ? preps.byKey.get(picked)?.ids : pick ? [pick.id] : []);
  const hub = new Map(graph.hubs.map((h) => [h.prep?.key, h]));
  const center = picked ? hub.get(picked) : undefined;
  const lit = (id: string) => !pick || pickedIds.has(id);

  const toggle = (next: Pick) => onPick(pick?.kind === next.kind && pick.id === next.id ? null : next);
  const button = (next: Pick) => ({
    role: "button",
    tabIndex: 0,
    "aria-pressed": pick?.kind === next.kind && pick.id === next.id,
    className: "cursor-pointer outline-none focus-visible:[&>*:first-child]:stroke-foreground focus-visible:[&>*:first-child]:stroke-[3]",
    onClick: () => toggle(next),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      toggle(next);
    },
  });
  const name = (p: Posting) => `${p.org ? `${p.org} ` : ""}${p.title}`;
  const dot = (d: Dot) => (
    <circle
      key={d.posting.id}
      cx={d.x}
      cy={d.y}
      r={2.8 + Math.min(d.count, 4) * 0.3}
      opacity={lit(d.posting.id) ? 1 : 0.25}
      className={cn("cursor-pointer hover:stroke-foreground hover:stroke-2", DOT[d.state])}
      onClick={() => toggle({ kind: "posting", id: d.posting.id, label: name(d.posting) })}
    >
      <title>{name(d.posting)}</title>
    </circle>
  );

  return (
    <svg viewBox={`0 0 ${graph.width} ${graph.height}`} role="group" aria-label="전체 공고 그래프" className={cn("mx-auto w-full", className)}>
      <g className="stroke-primary" strokeWidth={1.5}>
        {graph.pills.flatMap((p) =>
          p.hubs.map((k) => {
            const h = hub.get(k)!;
            const on = !pick || picked === k || pick.id === p.saved.posting.id;
            return <line key={`${p.saved.posting.id}-${k}`} x1={p.x} y1={p.y} x2={h.x} y2={h.y} opacity={on ? 0.35 : 0.06} />;
          }),
        )}
        {center &&
          graph.hubs.flatMap((h) =>
            h.dots
              .filter((d) => pickedIds.has(d.posting.id))
              .map((d) => <line key={d.posting.id} x1={center.x} y1={center.y} x2={d.x} y2={d.y} strokeWidth={1} opacity={0.3} />),
          )}
      </g>
      <g aria-hidden>
        {/* 점 사이의 빈 곳을 눌러도 그 준비가 골라진다 */}
        {graph.hubs.map(
          ({ prep, x, y, hh, label }) =>
            prep && <circle key={prep.key} cx={x} cy={y} r={hh} fill="transparent" className="cursor-pointer" onClick={() => toggle({ kind: "prep", id: prep.key, label })} />,
        )}
        {graph.hubs.flatMap((h) => h.dots.map(dot))}
      </g>
      {graph.hubs.map((h) => {
        const mine = h.prep && h.prep.state !== "other";
        const total = h.prep ? h.prep.ids.length : h.dots.length;
        const body = (
          <>
            <circle
              cx={h.x}
              cy={h.y}
              r={16}
              className={cn(h.prep?.state === "done" ? "fill-primary" : "fill-card", mine ? "stroke-primary" : "stroke-[#9aabb8]")}
              strokeWidth={mine ? 2.5 : 1.5}
            />
            <text x={h.x} y={h.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} className={h.prep?.state === "done" ? "fill-primary-foreground" : "fill-foreground"}>
              {total}
            </text>
            <text
              x={h.x}
              y={h.y - h.hh - 6}
              textAnchor="middle"
              fontSize={14}
              fontWeight={mine ? 700 : 500}
              paintOrder="stroke"
              strokeWidth={4}
              strokeLinejoin="round"
              className={cn("stroke-card", mine ? "fill-brand" : "fill-foreground")}
            >
              {h.label}
            </text>
          </>
        );
        return h.prep ? (
          <g key={h.prep.key} aria-label={`${h.label} 공고 ${total}개`} {...button({ kind: "prep", id: h.prep.key, label: h.label })}>
            {body}
          </g>
        ) : (
          <g key="">{body}</g>
        );
      })}
      {graph.pills.map((p) => (
        <g
          key={p.saved.posting.id}
          aria-label={`담은 공고 ${p.saved.posting.org ?? p.saved.posting.title}`}
          opacity={lit(p.saved.posting.id) ? 1 : 0.4}
          {...button({ kind: "posting", id: p.saved.posting.id, label: name(p.saved.posting) })}
        >
          <rect x={p.x - p.hw} y={p.y - p.hh} width={p.hw * 2} height={p.hh * 2} rx={p.hh} className={p.saved.rejected ? "fill-muted-foreground" : "fill-primary"} />
          <text x={p.x} y={p.y + 5} textAnchor="middle" fontSize={14} fontWeight={700} className="fill-primary-foreground">
            {p.name}
          </text>
        </g>
      ))}
    </svg>
  );
}

const LEGEND = [
  ["bg-primary", "이미 해둔 준비와 겹치는 공고"],
  ["bg-[#8cc8f2]", "담은 공고와 준비가 겹치는 공고"],
  ["bg-[#cfdae2]", "그 밖의 공고"],
];

/** 전체 공고를 준비별로 묶은 그래프. 아래 목록에 같은 내용이 글로 있다 */
export function PostingGraph(props: Props) {
  return (
    <section aria-label="공고 그래프">
      {SIZES.map((s) => (
        <Diagram key={s.width} {...props} {...s} />
      ))}
      <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
        {LEGEND.map(([color, text]) => (
          <li key={text} className="flex items-center gap-2">
            <span aria-hidden className={cn("size-3 rounded-full", color)} />
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}

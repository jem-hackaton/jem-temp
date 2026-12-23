"use client";

import Link from "next/link";
import { Dday } from "@/components/dday";
import { PostingScore } from "@/components/score-mark";
import { useApp } from "@/hooks/use-app";
import { TYPE_LABELS } from "@/lib/postings";
import { expired, urgent } from "@/lib/stages";
import type { SavedPosting } from "@/lib/types";

const score = (s: SavedPosting) => s.analysis?.score ?? -1;
const ended = (s: SavedPosting) => s.rejected || expired(s);

/** 담은 공고 중 하나를 고르는 목록. 담은 공고 화면과 같은 모양이고, 줄 전체가 링크다 */
export function PostingPicker({ title, action, href }: { title: string; action: string; href: (postingId: string) => string }) {
  const { me, analyzing } = useApp();
  // 마감이 가까운 공고 먼저, 나머지는 점수 높은 순. 불합격했거나 마감된 공고는 맨 뒤
  const items = [...(me?.saved ?? [])].sort(
    (a, b) => Number(ended(a)) - Number(ended(b)) || Number(urgent(b)) - Number(urgent(a)) || score(b) - score(a),
  );
  return (
    <section aria-labelledby="picker">
      <h2 id="picker" className="section-title">
        {title}
      </h2>
      <ul className="mt-4 space-y-4">
        {items.map((s) => (
          <li
            key={s.posting.id}
            className="panel relative grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-x-3 p-4 transition-colors hover:border-ring sm:gap-x-6 sm:px-6"
          >
            <PostingScore analysis={s.analysis} busy={analyzing.has(s.posting.id)} />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground sm:text-sm">
                {TYPE_LABELS[s.posting.type]} <span className="font-semibold text-foreground">{s.posting.org}</span>
              </p>
              <h3 className="mt-1 leading-snug font-semibold tracking-[-0.015em] break-keep wrap-anywhere sm:text-xl">
                <Link
                  href={href(s.posting.id)}
                  aria-label={`${s.posting.title} ${action}`}
                  className="outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
                >
                  {s.posting.title}
                </Link>
              </h3>
            </div>
            <div className="text-right">
              <Dday deadline={s.posting.deadline} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

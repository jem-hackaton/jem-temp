"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { STAGE_LABELS } from "@/components/record-form";
import { request } from "@/lib/api";
import { prepareHref } from "@/lib/postings";
import type { Insights, PlanView } from "@/lib/types";

const linkClass = "font-medium text-brand underline underline-offset-4";

function Lever({ levers: [first, ...rest] }: { levers: Insights["levers"] }) {
  return (
    <section className="rounded-2xl bg-tint p-5">
      <h3 className="text-sm text-muted-foreground">가장 효과가 큰 준비</h3>
      <p className="mt-2 text-xl leading-snug font-semibold">{first.title}</p>
      <p className="mt-1">
        {first.hours}시간이면 공고 {first.gains.length}개의 부족한 요건이 채워져요.
      </p>
      <ul aria-label="적합도 변화" className="mt-3 space-y-1.5 text-sm">
        {first.gains.map((g, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{g.posting}</span>
            {g.before !== null && g.after !== null && (
              <span className="shrink-0 text-brand tabular-nums">
                {g.before}점 → {g.after}점
              </span>
            )}
          </li>
        ))}
      </ul>
      {rest.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          그다음: {rest.map((l) => `${l.title} (공고 ${l.gains.length}개, ${l.hours}시간)`).join(", ")}
        </p>
      )}
    </section>
  );
}

function Experiences({ items }: { items: Insights["experiences"] }) {
  const unused = items.filter((e) => e.used_in.length === 0);
  const used = items.filter((e) => e.used_in.length > 0);
  const hint = items.find((e) => e.fits.length > 0);
  return (
    <section className="rounded-2xl bg-tint p-5">
      <h3 className="text-sm text-muted-foreground">자소서에 쓴 경험</h3>
      <p className="mt-2 text-xl leading-snug font-semibold">
        {unused.length > 0 ? `아직 안 쓴 경험이 ${unused.length}개 있어요` : "모든 경험을 한 번 이상 썼어요"}
      </p>
      {unused.length > 0 && <p className="mt-1">{unused.map((e) => e.name).join(", ")}</p>}
      {hint && (
        <p className="mt-3 text-sm">
          &lsquo;{hint.name}&rsquo; 경험은 {hint.fits[0].posting}의 &lsquo;{hint.fits[0].requirement}&rsquo; 요건에 근거가 돼요.{" "}
          <Link className={linkClass} href={prepareHref(hint.fits[0].posting_id, "essay")} aria-label={`${hint.fits[0].posting} 자소서 쓰기`}>
            자소서 쓰기
          </Link>
        </p>
      )}
      {used.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          쓴 경험: {used.map((e) => `${e.name} (공고 ${e.used_in.length}개)`).join(", ")}
        </p>
      )}
    </section>
  );
}

function Failures({ failures, patterns }: Pick<Insights, "failures" | "patterns">) {
  const stages = failures.flatMap((f) => (f.stage ? [`${STAGE_LABELS[f.stage]} ${f.count}번`] : []));
  const [first, ...rest] = patterns;
  return (
    <section className="rounded-2xl bg-tint p-5">
      <h3 className="text-sm text-muted-foreground">반복해서 부족했던 준비</h3>
      <p className="mt-2 text-xl leading-snug font-semibold">{first.title}</p>
      <p className="mt-1">불합격한 공고 {first.failed.length}개에서 부족했어요.</p>
      <p className="mt-3 text-sm">
        {first.done
          ? "그 뒤에 준비를 끝냈으니 내 스펙에도 적어 두세요."
          : first.active.length > 0
            ? `지금 담은 공고 ${first.active.length}개도 요구해요: ${first.active.join(", ")}`
            : "지금 담은 공고에는 필요하지 않아요."}
      </p>
      {rest.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          그다음: {rest.map((p) => `${p.title} (불합격 ${p.failed.length}개)`).join(", ")}
        </p>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        {stages.length > 0 && `탈락한 전형은 ${stages.join(", ")}이에요. `}탈락 이유라고 단정할 수는 없어요.
      </p>
    </section>
  );
}

/** 공고, 준비, 경험, 자소서, 지원 결과를 이어야 보이는 것 */
export function InsightsPanel({ plan }: { plan: PlanView }) {
  const [found, setFound] = useState<Insights | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let stale = false;
    request<Insights>("GET", "/api/insights").then(
      (x) => {
        if (stale) return;
        setFound(x);
        setError(false);
      },
      () => !stale && setError(true),
    );
    return () => {
      stale = true;
    };
  }, [plan]);

  if (error) return <p className="mt-4 text-sm text-urgent">내 기록에서 찾은 것을 불러오지 못했어요.</p>;
  if (!found || !(found.levers.length || found.experiences.length || found.patterns.length)) return null;
  return (
    <section aria-label="내 기록에서 찾은 것" className="panel mt-4 p-5 break-keep sm:p-8">
      <h2 className="section-title">내 기록에서 찾은 것</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        담은 공고, 준비, 경험, 자소서, 지원 결과를 이어서 찾았어요. 점수는 준비를 끝내 스펙에 넣었을 때의 예상이에요.
      </p>
      <div className="mt-4 grid gap-3 lg:auto-cols-fr lg:grid-flow-col">
        {found.levers.length > 0 && <Lever levers={found.levers} />}
        {found.experiences.length > 0 && <Experiences items={found.experiences} />}
        {found.patterns.length > 0 && <Failures failures={found.failures} patterns={found.patterns} />}
      </div>
    </section>
  );
}

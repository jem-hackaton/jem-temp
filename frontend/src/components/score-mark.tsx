import type { CSSProperties } from "react";

/** 목록에서 공고끼리 견줄 때 쓰는 작은 점수 원 */
export function ScoreRing({ score }: { score: number }) {
  return (
    <p
      className="score-fill grid size-16 shrink-0 place-items-center rounded-full p-1"
      style={{ "--score": `${score}%` } as CSSProperties}
    >
      <span className="flex size-full items-center justify-center rounded-full bg-card text-xs">
        <strong className="text-xl font-semibold tracking-tight">{score}</strong>점
      </span>
    </p>
  );
}

/** 둥근 사각형 안의 원에 점수를 넣고, 점수만큼 테두리를 채운다 */
export function ScoreMark({ score, before }: { score: number; before?: number }) {
  return (
    <p className="flex w-fit items-center gap-4 rounded-2xl bg-tint p-3 text-brand">
      {before !== undefined && <span className="pl-3 text-lg text-muted-foreground">{before}점 → </span>}
      <span
        className="score-fill grid size-32 place-items-center rounded-full p-1.5"
        style={{ "--score": `${score}%` } as CSSProperties}
      >
        <span className="flex size-full items-baseline justify-center rounded-full bg-card pt-7">
          <strong className="text-5xl leading-none font-semibold tracking-tighter">{score}</strong>점
        </span>
      </span>
    </p>
  );
}

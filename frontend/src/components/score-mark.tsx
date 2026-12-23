import type { CSSProperties } from "react";
import type { SavedPosting } from "@/lib/types";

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

/** 담은 공고 한 줄의 점수. 아직 없으면 이유를 적은 점선 원을 보여 준다 */
export function PostingScore({ analysis, busy }: { analysis: SavedPosting["analysis"]; busy: boolean }) {
  if (typeof analysis?.score === "number") return <ScoreRing score={analysis.score} />;
  return (
    <p className="grid size-16 place-items-center rounded-full border-2 border-dashed border-input text-center text-xs leading-tight text-muted-foreground">
      {busy ? "분석 중" : analysis ? "점수 없음" : "분석 전"}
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

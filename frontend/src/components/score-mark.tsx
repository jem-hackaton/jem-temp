/** 둥근 사각형 안의 원에 점수를 넣고, 점수만큼 테두리를 채운다 */
export function ScoreMark({ score, before }: { score: number; before?: number }) {
  return (
    <p className="flex w-fit items-center gap-4 rounded-[1.75rem] bg-tint p-3 text-brand">
      {before !== undefined && <span className="pl-3 text-lg text-muted-foreground">{before}점 → </span>}
      <span
        className="grid size-32 place-items-center rounded-full p-1.5"
        style={{ background: `conic-gradient(var(--brand) ${score}%, var(--input) 0)` }}
      >
        <span className="flex size-full items-baseline justify-center rounded-full bg-card pt-7">
          <strong className="font-display text-5xl leading-none font-normal">{score}</strong>점
        </span>
      </span>
    </p>
  );
}

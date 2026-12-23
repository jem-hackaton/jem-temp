import { cn } from "@/lib/utils";

/** 둥근 사각형 안의 원에 점수를 넣고, 점수만큼 테두리를 채운다 */
export function ScoreMark({ score, before, small }: { score: number; before?: number; small?: boolean }) {
  return (
    <p className="flex w-fit items-center gap-4 rounded-[1.75rem] bg-tint p-3 text-brand">
      {before !== undefined && <span className="pl-3 text-lg text-muted-foreground">{before}점 → </span>}
      <span
        className={cn("grid place-items-center rounded-full p-1.5", small ? "size-20" : "size-32")}
        style={{ background: `conic-gradient(var(--brand) ${score}%, var(--input) 0)` }}
      >
        <span className={cn("flex size-full items-baseline justify-center rounded-full bg-card", small ? "pt-5" : "pt-7")}>
          <strong className={cn("font-display leading-none font-normal", small ? "text-2xl" : "text-5xl")}>{score}</strong>점
        </span>
      </span>
    </p>
  );
}

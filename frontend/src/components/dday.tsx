import { daysLeft, deadlineLabel, isDate } from "@/lib/postings";
import { cn } from "@/lib/utils";

export function Dday({ deadline }: { deadline: string | null }) {
  const days = daysLeft(deadline);
  const invalid = deadline !== null && !isDate(deadline);
  return (
    <div className="w-16 shrink-0 sm:w-24">
      <p
        className={cn(
          "text-3xl leading-none font-semibold whitespace-nowrap tracking-[-0.06em] sm:text-4xl",
          days === null && "text-muted-foreground",
          invalid && "text-base leading-none sm:text-lg sm:leading-none",
          days !== null && days <= 3 && "text-urgent",
        )}
      >
        {invalid ? "마감일" : deadlineLabel(deadline)}
      </p>
      {deadline && <p className="mt-1.5 text-sm leading-none text-muted-foreground tabular-nums">{invalid ? "확인 필요" : deadline.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

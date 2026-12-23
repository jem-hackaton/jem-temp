import { daysLeft, ddayLabel } from "@/lib/postings";
import { cn } from "@/lib/utils";

export function Dday({ deadline }: { deadline: string | null }) {
  const days = daysLeft(deadline);
  return (
    <div className="w-16 shrink-0 sm:w-24">
      <p
        className={cn(
          "font-display text-2xl leading-none font-normal tracking-tighter text-brand sm:text-3xl",
          days === null && "text-muted-foreground",
          days !== null && days <= 3 && "text-urgent",
        )}
      >
        {ddayLabel(days)}
      </p>
      {deadline && <p className="mt-1.5 text-sm leading-none text-muted-foreground tabular-nums">{deadline.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

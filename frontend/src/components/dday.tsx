import { daysLeft, ddayLabel } from "@/lib/postings";
import { cn } from "@/lib/utils";

export function Dday({ deadline }: { deadline: string | null }) {
  const days = daysLeft(deadline);
  return (
    <div className="w-16 shrink-0">
      <p
        className={cn(
          "text-xl leading-tight font-bold tabular-nums",
          days === null && "text-muted-foreground",
          days !== null && days <= 3 && "text-urgent",
        )}
      >
        {ddayLabel(days)}
      </p>
      {deadline && <p className="text-xs text-muted-foreground tabular-nums">{deadline.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

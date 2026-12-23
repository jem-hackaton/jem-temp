import { daysLeft, ddayLabel } from "@/lib/postings";
import { cn } from "@/lib/utils";

export function Dday({ deadline }: { deadline: string | null }) {
  const days = daysLeft(deadline);
  return (
    <div className="w-16 shrink-0 font-pixel sm:w-22">
      <p
        className={cn(
          "text-2xl leading-none text-phosphor sm:text-[2rem]",
          days === null && "text-muted-foreground",
          days !== null && days <= 3 && "text-urgent",
        )}
      >
        {ddayLabel(days)}
      </p>
      {deadline && <p className="mt-1.5 text-base leading-none text-muted-foreground">{deadline.slice(5).replace("-", ".")}</p>}
    </div>
  );
}

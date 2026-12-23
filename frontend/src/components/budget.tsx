import { Button } from "@/components/ui/button";
import type { Budget } from "@/lib/types";

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8];
const md = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;

/** 가장 늦은 마감까지 쓸 수 있는 시간에서 남은 준비를 뺀 잔액 */
export function TimeBudget({ budget, onChange }: { budget: Budget; onChange: (hours: number) => void }) {
  const { balance, available, needed, until, daily_hours } = budget;
  return (
    <section aria-label="내 시간 잔액" className="panel mt-4 p-5 sm:p-8">
      <h2 className="section-title">{balance === null ? "남은 준비" : balance < 0 ? "내 시간이 부족해요" : "내 시간 잔액"}</h2>
      <p className="mt-2 text-4xl leading-tight font-semibold tracking-[-0.045em] break-keep sm:text-5xl">
        예상 {balance === null ? `${needed}시간` : `${Math.abs(balance)}시간${balance < 0 ? " 부족" : ""}`}
      </p>
      <p className="mt-1 break-keep text-muted-foreground">
        {until ? `${md(until)}까지 ${available}시간 중 남은 준비 ${needed}시간` : "마감일이 있는 공고가 없어 잔액은 세지 않았어요."}
      </p>
      <div role="group" aria-label="하루에 쓸 수 있는 시간" className="mt-6">
        <p className="text-sm font-semibold">하루에 쓸 수 있는 시간</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {HOURS.map((h) => (
            <Button
              key={h}
              size="sm"
              variant={h === daily_hours ? "default" : "outline"}
              aria-pressed={h === daily_hours}
              className="min-w-14"
              onClick={() => onChange(h)}
            >
              {h}시간
            </Button>
          ))}
        </div>
      </div>
    </section>
  );
}

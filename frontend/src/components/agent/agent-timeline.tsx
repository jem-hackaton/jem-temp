import { CheckCircle2, CircleX, Loader2 } from "lucide-react";

import type { Step } from "@/lib/types";

/** 에이전트가 거친 단계(생각/도구 호출)를 시각화. 기술 난이도를 보여주는 장치 */
export function AgentTimeline({ steps }: { steps: Step[] }) {
  if (steps.length === 0) return null;
  return (
    <ol className="space-y-2">
      {steps.map((s) => (
        <li key={s.step_id} className="flex items-start gap-2 text-sm">
          {s.status === "running" && <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-phosphor/80" />}
          {s.status === "done" && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-phosphor" />}
          {s.status === "error" && <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <div className="min-w-0">
            <p className={s.status === "running" ? "font-medium" : "text-phosphor/80"}>{s.label}</p>
            {s.detail && <p className="truncate text-xs text-phosphor/80">{s.detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

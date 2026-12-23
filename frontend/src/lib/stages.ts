import { daysLeft } from "./postings";
import type { SavedPosting, Stage } from "./types";

export type Group = "preparing" | "waiting" | "passed" | "ended";
export const GROUPS: [Group, string][] = [
  ["preparing", "준비 중"],
  ["waiting", "결과 대기"],
  ["passed", "합격"],
  ["ended", "끝난 공고"],
];

export const expired = (s: SavedPosting) => (daysLeft(s.posting.deadline) ?? 0) < 0;

/** 마감이 3일 이내면 어떤 정렬에서도 맨 위에 둔다 */
export function urgent({ posting }: SavedPosting) {
  const days = daysLeft(posting.deadline);
  return days !== null && days >= 0 && days <= 3;
}

/** 지금 상태를 한 줄로: 몇 차에서 결과를 기다리는지, 붙었는지, 떨어졌는지 */
function stageStatus(stages: Stage[]): string {
  const lost = stages.findIndex((s) => s.result === "rejected");
  if (lost >= 0) return `${lost + 1}차 ${stages[lost].name} 불합격`;
  const now = stages.findIndex((s) => s.result === null);
  return now < 0 ? "최종 합격" : `${now + 1}차 ${stages[now].name} 결과 대기`;
}

/** submitted: 일정에서 지원서 제출 카드를 끝냈다 */
export function groupOf(s: SavedPosting, submitted: boolean): Group {
  if (s.rejected) return "ended";
  if (s.passed) return "passed";
  return submitted || expired(s) || s.stages.some((x) => x.result) ? "waiting" : "preparing";
}

/** 마감이 지났는데 첫 결과도 적지 않은 공고. 결과가 나왔는지 물어본다 */
export const needsResult = (s: SavedPosting) => !s.rejected && !s.passed && expired(s) && !s.stages.some((x) => x.result);

/** 공고 창에 보여 줄 지금 상태 */
export function statusText(s: SavedPosting, group: Group): string {
  const now = s.stages.findIndex((x) => x.result === null);
  if (needsResult(s)) return `${s.stages[now].name} 결과가 나왔나요?`;
  return group === "preparing" ? `${now + 1}차 ${s.stages[now].name} 준비 중` : stageStatus(s.stages);
}

/** 지금까지의 지원 결과. 냈는지 알 수 없는 공고는 세지 않는다 */
export function summarize(saved: SavedPosting[], submitted: ReadonlySet<string>): string[] {
  const applied = saved.filter((s) => submitted.has(s.posting.id) || s.stages.some((x) => x.result));
  if (!applied.length) return [];
  const passed = new Map<string, number>();
  const waiting = new Map<string, number>();
  const add = (map: Map<string, number>, name: string) => map.set(name, (map.get(name) ?? 0) + 1);
  for (const { stages, rejected, passed: all } of applied) {
    if (!all) stages.filter((x) => x.result === "passed").forEach((x) => add(passed, x.name));
    const now = stages.find((x) => x.result === null);
    if (now && !rejected) add(waiting, now.name);
  }
  const final = applied.filter((s) => s.passed).length;
  const lost = applied.filter((s) => s.rejected).length;
  return [
    `지원 ${applied.length}곳`,
    ...[...passed].map(([name, n]) => `${name} 합격 ${n}곳`),
    ...[...waiting].map(([name, n]) => `${name} 대기 ${n}곳`),
    ...(final ? [`최종 합격 ${final}곳`] : []),
    ...(lost ? [`불합격 ${lost}곳`] : []),
  ];
}

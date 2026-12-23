import type { Line } from "./types";

export const TRUNK = "#3d74ff";
export const CLOSED = "#6b7690"; // 불합격한 노선
const COLORS = ["#ff9f5a", "#2fd0b0", "#b394ff", "#ff7db5", "#a3d14f", "#f2c94c", "#6cc7ff", "#ff8a7a"];

export type Stop = { id: string; title: string; done: boolean; at: number; lane: number; color: string; lines: string[] };
export type Branch = {
  id: string;
  lane: number;
  color: string;
  rejected: boolean;
  remaining: number;
  from: number; // 공통 노선에서 갈라지는 역. 0이면 출발역
  start: number; // 회사 노선에 올라선 자리
  end: number; // 종점(회사) 자리
};
export type Layout = { stops: Stop[]; branches: Branch[]; trunkEnd: number; length: number; lanes: [number, number] };

/**
 * 노선도의 자리를 정한다. at은 진행 방향의 순서, lane은 옆으로 떨어진 정도(0이 가운데 공통 노선)다.
 * stacked면 역마다 줄을 따로 써서, 세로로 그릴 때 이름을 노선 오른쪽에 한 줄씩 놓을 수 있다.
 */
export function layout(lines: Line[], stacked: boolean): Layout {
  const riders = new Map<string, string[]>();
  for (const l of lines) for (const s of l.stations) riders.set(s.card_id, [...(riders.get(s.card_id) ?? []), l.posting_id]);

  // 두 공고 이상이 함께 쓰는 준비만 공통 노선에 둔다. 많이 쓰는 역일수록 앞에 온다. 0번 자리는 출발역이다
  const shared = new Map(lines.flatMap((l) => l.stations).filter((s) => riders.get(s.card_id)!.length > 1).map((s) => [s.card_id, s]));
  const trunk = [...shared.values()].sort((a, b) => riders.get(b.card_id)!.length - riders.get(a.card_id)!.length);
  const at = new Map(trunk.map((s, i) => [s.card_id, i + 1]));
  const stops: Stop[] = trunk.map((s, i) => ({ id: s.card_id, title: s.title, done: s.done, at: i + 1, lane: 0, color: TRUNK, lines: riders.get(s.card_id)! }));

  // 공통 노선에서 마지막으로 쓰는 역에서 갈라진다. 중간에 나가는 노선은 위로 보내야 공통 역 이름(아래쪽)을 지나지 않는다
  const exits = lines.map((l, i) => ({ l, i, from: Math.max(0, ...l.stations.map((s) => at.get(s.card_id) ?? 0)) }));
  const early = exits.filter((e) => e.from < trunk.length).sort((a, b) => b.from - a.from);
  const full = exits.filter((e) => e.from === trunk.length);
  const up = Math.max(0, Math.floor((full.length - early.length) / 2)); // 위아래 노선 수를 맞춘다
  const lanes = new Map<number, number>();
  if (lines.length === 1) lanes.set(0, 0);
  else {
    [...full.slice(0, up), ...early].forEach((e, n) => lanes.set(e.i, -(n + 1)));
    full.slice(up).forEach((e, n) => lanes.set(e.i, n + 1));
  }

  let row = trunk.length + 1;
  const branches = exits.map(({ l, i, from }): Branch => {
    const lane = lanes.get(i)!;
    const color = l.rejected ? CLOSED : COLORS[i % COLORS.length];
    const own = l.stations.filter((s) => !shared.has(s.card_id));
    const start = stacked ? row : from + 1; // 가로에서는 노선마다 줄이 달라 갈라진 자리 바로 뒤에 놓는다
    own.forEach((s, n) => stops.push({ id: s.card_id, title: s.title, done: s.done, at: start + n, lane, color, lines: [l.posting_id] }));
    const end = start + own.length;
    row = end + 1;
    return { id: l.posting_id, lane, color, rejected: l.rejected, remaining: l.remaining, from, start, end };
  });
  const used = [0, ...branches.map((b) => b.lane)];
  return {
    stops,
    branches,
    trunkEnd: trunk.length,
    length: Math.max(0, ...branches.map((b) => b.end)) + 1,
    lanes: [Math.min(...used), Math.max(...used)],
  };
}

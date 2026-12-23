import type { Line } from "./types";

export const TRUNK = "#0868b0";
export const CLOSED = "#9aabb8"; // 불합격한 노선
const COLORS = ["#d2691e", "#0a8f7a", "#7a55c7", "#c23b78", "#5b7f13"];

export type Stop = { id: string; title: string; done: boolean; at: number; lane: number; color: string; lines: string[] };
export type Branch = {
  id: string;
  lane: number;
  color: string;
  rejected: boolean;
  remaining: number;
  joined: boolean; // 공통 노선을 지나는지. 함께 쓰는 준비가 없으면 따로 그린다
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

  // 두 공고 이상이 함께 쓰는 준비만 공통 노선에 둔다. 0번 자리는 출발역이다
  const shared = new Map(lines.flatMap((l) => l.stations).filter((s) => riders.get(s.card_id)!.length > 1).map((s) => [s.card_id, s]));
  const trunk = [...shared.values()].sort((a, b) => Number(b.done) - Number(a.done));
  const stops: Stop[] = trunk.map((s, i) => ({
    id: s.card_id,
    title: s.title,
    done: s.done,
    at: i + 1,
    lane: 0,
    color: TRUNK,
    lines: riders.get(s.card_id)!,
  }));

  let row = trunk.length + 1;
  const branches = lines.map((l, i): Branch => {
    const lane = lines.length === 1 ? 0 : (i % 2 ? 1 : -1) * (Math.floor(i / 2) + 1);
    const color = l.rejected ? CLOSED : COLORS[i % COLORS.length];
    const own = l.stations.filter((s) => !shared.has(s.card_id));
    const start = stacked ? row : trunk.length + 1;
    own.forEach((s, n) =>
      stops.push({ id: s.card_id, title: s.title, done: s.done, at: start + n, lane, color, lines: [l.posting_id] }),
    );
    const end = start + own.length;
    row = end + 1;
    return { id: l.posting_id, lane, color, rejected: l.rejected, remaining: l.remaining, joined: own.length < l.stations.length || lane === 0, start, end };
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

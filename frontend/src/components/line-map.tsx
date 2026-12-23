"use client";

import { CLOSED, layout, TRUNK, type Branch } from "@/lib/line-map";
import type { Line } from "@/lib/types";
import { cn } from "@/lib/utils";

type Props = { lines: Line[]; names: Map<string, string> };

const goal = (b: Branch, name: string) =>
  b.rejected ? `${name} 불합격` : b.remaining ? `${name}까지 ${b.remaining}정거장` : `${name} 도착`;

/** 노선과 역은 SVG로, 이름은 그 위에 글자로 놓는다. 줄바꿈과 말줄임을 브라우저에 맡겨 노선과 겹치지 않게 한다 */
function Diagram({ lines, names, vertical }: Props & { vertical: boolean }) {
  const map = layout(lines, vertical);
  const count = map.lanes[1] - map.lanes[0];
  const tight = vertical && count > 4; // 노선이 많으면 간격과 역을 줄여 이름 자리를 남긴다
  const lane = vertical ? (tight ? Math.max(13, 112 / count) : 26) : 124;
  const pad = vertical ? (tight ? 16 : 22) : 52;
  // 가로는 갈라지는 곡선이 역 이름을 지나지 않게 공통 노선 뒤를 비우고, 되도록 본문 폭(1216px)에 맞춘다
  const gap = vertical || !map.trunkEnd ? 0 : 0.9;
  const step = vertical ? 56 : Math.min(128, Math.max(86, (1216 - pad * 2) / (map.length - 1 + gap)));
  const top = 56; // 가로일 때 맨 위 노선의 회사 이름 자리
  const width = vertical ? (map.lanes[1] - map.lanes[0]) * lane + pad * 2 : (map.length - 1 + gap) * step + pad * 2;
  const height = vertical ? map.length * step : (map.lanes[1] - map.lanes[0]) * lane + top + 100;
  const xy = (at: number, l: number) => {
    const along = (vertical ? step / 2 : pad) + (at + (at > map.trunkEnd ? gap : 0)) * step;
    const across = (vertical ? pad : top) + (l - map.lanes[0]) * lane;
    return vertical ? { x: across, y: along } : { x: along, y: across };
  };
  const path = (b: Branch) => {
    const e = xy(b.end, b.lane);
    const a = xy(b.from, 0);
    if (!vertical && b.from < map.trunkEnd) {
      const r = 22; // 중간에 나가는 노선은 곧게 올라가 자기 노선으로 꺾는다
      return `M${a.x} ${a.y} L${a.x} ${e.y + r} Q${a.x} ${e.y} ${a.x + r} ${e.y} L${e.x} ${e.y}`;
    }
    const c = xy(b.from + 1, b.lane);
    const half = step / 2; // 역 이름의 폭
    const mid = (a.x + c.x) / 2;
    const curve = vertical
      ? `C${a.x} ${a.y + step * 0.6} ${c.x} ${c.y - step * 0.6} ${c.x} ${c.y}`
      : `L${a.x + half} ${a.y} C${mid} ${a.y} ${mid} ${c.y} ${c.x - half} ${c.y}`;
    return `M${a.x} ${a.y} ${curve} L${e.x} ${e.y}`;
  };
  const origin = xy(0, 0);
  const last = xy(map.trunkEnd, 0);
  const label = (at: number, l: number) => {
    const { x, y } = xy(at, l);
    // 세로: 모든 노선의 오른쪽. 가로: 역 바로 아래
    return vertical
      ? { left: width, right: 0, top: y - step / 2, height: step }
      : { left: x - step / 2 + 4, top: y + 17, width: step - 8 };
  };
  // 세로: 종점 옆. 가로: 스크롤하지 않아도 보이게 회사 노선이 시작하는 곳 위
  const sign = (b: Branch) => {
    const { x, y } = xy(b.start, b.lane);
    return vertical ? label(b.end, b.lane) : { left: x - 12, top: y - 42, width: Math.max(220, width - x) };
  };
  const text = cn("absolute wrap-anywhere break-keep", vertical ? "flex items-center gap-2 text-sm leading-tight" : "text-[13px] leading-[18px]");

  return (
    <div className="relative" style={vertical ? { height } : { width, height }}>
      <svg aria-hidden width={width} height={height} className="absolute top-0 left-0" fill="none" strokeLinecap="round">
        {/* 닫힌 노선이 다른 노선을 가리지 않게 먼저 그린다 */}
        {[...map.branches]
          .sort((a, b) => Number(b.rejected) - Number(a.rejected))
          .map((b) => (
            <path key={b.id} d={path(b)} stroke={b.color} strokeWidth={tight ? 4 : 6} strokeDasharray={b.rejected ? "2 11" : undefined} />
          ))}
        {map.trunkEnd > 0 && <path d={`M${origin.x} ${origin.y} L${last.x} ${last.y}`} stroke={TRUNK} strokeWidth={10} />}
        <circle cx={origin.x} cy={origin.y} r={7} fill={TRUNK} />
        {map.stops.map((s) => {
          const { x, y } = xy(s.at, s.lane);
          return (
            <circle
              key={s.id}
              data-station={s.done ? "done" : "todo"}
              cx={x}
              cy={y}
              r={s.lines.length > 1 ? (tight ? 9 : 11) : tight ? 5 : 8}
              fill={s.done ? s.color : "var(--background)"}
              stroke={s.color}
              strokeWidth={tight ? 3 : 4}
            />
          );
        })}
        {map.branches.map((b) => {
          const { x, y } = xy(b.end, b.lane);
          const half = tight ? 7 : 11;
          return <rect key={b.id} x={x - half} y={y - half} width={half * 2} height={half * 2} rx={half / 2} fill={b.color} />;
        })}
      </svg>
      <p className={cn(text, "font-semibold", !vertical && "text-center")} style={label(0, 0)}>
        출발
      </p>
      {map.stops.map((s) => {
        const closed = s.color === CLOSED;
        return (
          <div key={s.id} className={cn(text, !vertical && "text-center", closed && "text-muted-foreground")} style={label(s.at, s.lane)}>
            <p title={s.title} className={cn("line-clamp-2", !vertical && "line-clamp-3", s.lines.length > 1 && "font-semibold")}>
              {s.title}
              <span className="sr-only">{s.done ? " 완료" : " 남음"}</span>
            </p>
            {s.lines.length > 1 && (
              <span className={cn("shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium", !vertical && "mt-1 inline-block")}>
                {s.lines.length}개 노선
              </span>
            )}
          </div>
        );
      })}
      {map.branches.map((b) => (
        <p
          key={b.id}
          className={cn(text, "text-base font-bold", !vertical && "truncate", b.rejected && "text-muted-foreground")}
          style={sign(b)}
        >
          {goal(b, names.get(b.id) ?? "공고")}
        </p>
      ))}
    </div>
  );
}

/** 회사는 노선, 준비 카드는 역. 넓은 화면은 가로, 좁은 화면은 세로로 그린다 */
export function LineMap({ lines, names }: Props) {
  return (
    <div role="group" aria-label="노선도">
      <div className="lg:hidden">
        <Diagram lines={lines} names={names} vertical />
      </div>
      <div className="hidden overflow-x-auto pb-2 lg:block">
        <Diagram lines={lines} names={names} vertical={false} />
      </div>
      <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
        {[
          { label: "완료한 역", fill: TRUNK },
          { label: "남은 역", fill: "var(--background)" },
        ].map((k) => (
          <li key={k.label} className="flex items-center gap-2">
            <svg aria-hidden width="16" height="16">
              <circle cx="8" cy="8" r="6" fill={k.fill} stroke={TRUNK} strokeWidth="3" />
            </svg>
            {k.label}
          </li>
        ))}
        <li>굵은 파란 노선은 한 번만 준비하면 여러 회사에 쓰는 환승역이에요.</li>
      </ul>
    </div>
  );
}

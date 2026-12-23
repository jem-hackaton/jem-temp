import { contains } from "./postings";
import type { PlanCard, Posting, PostingType, SavedPosting, Spec } from "./types";

/** done: 이미 끝냈거나 스펙에 있는 준비, need: 담은 공고에도 필요한 준비 */
export type PrepState = "done" | "need" | "other";
export type Prep = { key: string; label: string; state: PrepState; ids: string[] };
export type Preps = { byKey: Map<string, Prep>; of: (postingId: string) => Prep[] };

// 같은 기술의 다른 표기
const ALIAS: Record<string, string> = { 파이썬: "python", 도커: "docker", 자바: "java", 쿠버네티스: "kubernetes", 리액트: "react" };
// 태그 중 준비할 거리가 아니라 직무나 분야 이름인 것
const FIELD = /\/.*(개발|엔지니어|보안|기획|PM|PO)|^(AI|IT|기타IT|QA|프론트엔드|백엔드|풀스택|인턴십|마케팅|크리에이터|아이디어\/기획)$|[·].*(개발|인공지능|PM)|엔지니어$/;
// 태그에는 없고 본문에만 적히는 준비
const WRITTEN: [string, RegExp][] = [
  ["코딩테스트", /코딩\s*테스트|코테/],
  ["포트폴리오", /포트폴리오/],
];

const keyOf = (tag: string) => {
  const k = tag.toLowerCase().replace(/\s/g, "");
  return ALIAS[k] ?? k;
};

/** 공고에 적힌 준비만 센다. 적혀 있지 않은 것은 추측하지 않는다 */
export function buildPreps(postings: Posting[], saved: SavedPosting[], cards: PlanCard[], spec: Spec | null): Preps {
  const byKey = new Map<string, Prep>();
  const keys = new Map<string, string[]>();
  for (const p of postings) {
    const text = [p.title, ...p.tags, ...Object.values(p.details)].join(" ");
    const labels = [...WRITTEN.filter(([, re]) => re.test(text)).map(([l]) => l), ...p.tags.filter((t) => !FIELD.test(t))];
    const mine = new Set<string>();
    for (const label of labels) {
      const key = keyOf(label);
      if (mine.has(key)) continue;
      mine.add(key);
      const prep = byKey.get(key) ?? { key, label, state: "other", ids: [] };
      prep.ids.push(p.id);
      byKey.set(key, prep);
    }
    keys.set(p.id, [...mine]);
  }

  const texts = (done: boolean) =>
    cards
      .filter((c) => ["study", "cert", "test"].includes(c.kind) && (c.status === "done") === done)
      .map((c) => [c.title, ...c.sources.map((s) => s.text)].join(" ").toLowerCase());
  const finished = texts(true);
  const planned = texts(false);
  const skills = new Set(spec?.skills.map(keyOf));
  const wanted = new Set(saved.filter((s) => !s.rejected).flatMap((s) => keys.get(s.posting.id) ?? []));
  for (const p of byKey.values()) {
    if (skills.has(p.key) || finished.some((t) => contains(t, p.label))) p.state = "done";
    else if (wanted.has(p.key) || planned.some((t) => contains(t, p.label))) p.state = "need";
  }
  return { byKey, of: (id) => (keys.get(id) ?? []).map((k) => byKey.get(k)!) };
}

const HIRING: PostingType[] = ["job", "intern", "intern_conversion", "intern_experience"];

/** 끝낸 공통 준비(이력서, 자소서, 면접)를 다시 쓸 수 있는 다른 공고 수 */
export function reusable(card: PlanCard, postings: Posting[]): number {
  const types = card.kind === "essay" ? [...HIRING, "bootcamp", "club"] : HIRING;
  return postings.filter((p) => types.includes(p.type) && !card.common_for.includes(p.id)).length;
}

// ---------- 자리 잡기 ----------

type Box = { x: number; y: number; hw: number; hh: number };
export type Dot = { posting: Posting; x: number; y: number; state: PrepState; count: number };
export type Hub = Box & { prep: Prep | null; label: string; dots: Dot[] }; // prep이 null이면 묶을 준비가 없는 공고
export type Pill = Box & { saved: SavedPosting; name: string; hubs: string[] };
export type Graph = { width: number; height: number; hubs: Hub[]; pills: Pill[] };

const MAX_HUBS = 12;
const INNER = 22; // 가운데 원 바깥에서 점이 시작하는 거리
const textWidth = (s: string, size: number) => [...s].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 1 : 0.62) * size, 0);
const short = (s: string) => (s.length > 9 ? `${s.slice(0, 8)}…` : s);

function chooseHubs(preps: Preps, free: Set<string>): Prep[] {
  const rank = (p: Prep) => (p.state === "done" ? 0 : p.key === "코딩테스트" ? 1 : p.state === "need" ? 2 : 3);
  return [...preps.byKey.values()]
    .filter((p) => p.ids.some((id) => free.has(id)))
    .sort((a, b) => rank(a) - rank(b) || b.ids.length - a.ids.length)
    .slice(0, MAX_HUBS);
}

/** 담은 공고를 가운데 두고, 준비마다 그 준비가 필요한 공고를 점으로 둘러싼다. 같은 입력이면 늘 같은 모양이다 */
export function layoutGraph(postings: Posting[], saved: SavedPosting[], preps: Preps, width: number): Graph {
  const savedIds = new Set(saved.map((s) => s.posting.id));
  const others = postings.filter((p) => !savedIds.has(p.id));
  const chosen = chooseHubs(preps, new Set(others.map((p) => p.id)));
  const keys = new Set(chosen.map((p) => p.key));

  // 점은 한 번만 찍는다. 여러 준비가 겹치면 공고 수가 적은 쪽에 두어 묶음 크기를 고르게 한다
  const groups = new Map<string, Posting[]>();
  for (const p of others) {
    const home = preps.of(p.id).filter((x) => keys.has(x.key)).sort((a, b) => a.ids.length - b.ids.length)[0]?.key ?? "";
    groups.set(home, [...(groups.get(home) ?? []), p]);
  }

  const placed: Box[] = [];
  const place = (hw: number, hh: number): { x: number; y: number } => {
    let best = { x: width / 2, y: 0 };
    let cost = Infinity;
    const limit = placed.reduce((m, b) => Math.max(m, Math.abs(b.y) + b.hh), 0) + hh + 12;
    for (let y = -limit; y <= limit; y += 8)
      for (let x = Math.min(hw, width / 2); x <= Math.max(width - hw, width / 2); x += 8) {
        const c = (x - width / 2) ** 2 * 0.25 + y * y;
        if (c < cost && placed.every((b) => Math.abs(b.x - x) >= b.hw + hw + 10 || Math.abs(b.y - y) >= b.hh + hh + 10)) {
          best = { x, y };
          cost = c;
        }
      }
    placed.push({ ...best, hw, hh });
    return best;
  };

  const pill = (s: SavedPosting): Pill => {
    const name = short(s.posting.org ?? s.posting.title);
    const hw = textWidth(name, 14) / 2 + 14;
    return { saved: s, name, hw, hh: 17, ...place(hw, 17), hubs: preps.of(s.posting.id).map((p) => p.key).filter((k) => keys.has(k)) };
  };
  // 이어질 준비가 없는 공고는 바깥에 둔다. 가운데 있으면 뒤로 지나는 선과 이어진 것처럼 보인다
  const linked = (s: SavedPosting) => preps.of(s.posting.id).some((p) => keys.has(p.key));
  const pills = saved.filter(linked).map(pill);

  const sized = [...chosen, null]
    .map((prep) => ({ prep, list: groups.get(prep?.key ?? "") ?? [] }))
    .filter(({ prep, list }) => prep || list.length)
    .sort((a, b) => Number(!a.prep) - Number(!b.prep) || b.list.length - a.list.length);
  const hubs = sized.map(({ prep, list }): Hub => {
    const at = (i: number) => Math.sqrt(INNER ** 2 + 52 * i);
    const r = at(list.length) + 6;
    const label = prep?.label ?? "그 밖의 공고";
    const hw = Math.max(r, textWidth(label, 14) / 2);
    const c = place(hw, r + 11);
    const cy = c.y + 11; // 위쪽 22px은 이름 자리
    const dots = list.map((posting, i): Dot => {
      const mine = preps.of(posting.id).filter((p) => p.state !== "other");
      const angle = i * 2.39996;
      return {
        posting,
        x: c.x + Math.cos(angle) * at(i + 0.5),
        y: cy + Math.sin(angle) * at(i + 0.5),
        state: mine.some((p) => p.state === "done") ? "done" : mine.length ? "need" : "other",
        count: mine.length,
      };
    });
    return { prep, label, dots, x: c.x, y: cy, hw, hh: r };
  });
  pills.push(...saved.filter((s) => !linked(s)).map(pill));

  const top = Math.min(0, ...placed.map((b) => b.y - b.hh)) - 6;
  const bottom = Math.max(0, ...placed.map((b) => b.y + b.hh)) + 6;
  for (const h of hubs) {
    h.y -= top;
    for (const d of h.dots) d.y -= top;
  }
  for (const p of pills) p.y -= top;
  return { width, height: bottom - top, hubs, pills };
}

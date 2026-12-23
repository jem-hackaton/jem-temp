import { contains } from "./postings";
import type { PlanCard, Posting, SavedPosting, Spec } from "./types";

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

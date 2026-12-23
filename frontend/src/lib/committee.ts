/** 모의 채용위원회 API 타입. 원본은 backend/app/jobs/committee.py */

export type JudgeId = "lead" | "hr" | "skeptic";

export const JUDGE_NAMES: Record<JudgeId, string> = { lead: "실무 팀장", hr: "인사 담당자", skeptic: "반대 위원" };

export interface Application {
  background: string;
  skills: string[];
  projects: string[];
  experiences: string[];
  certificates: string[];
  essay: string;
}

export interface Ranked {
  number: number;
  me: boolean;
  application: Application;
  scores: Record<JudgeId, number>;
  reasons: Record<JudgeId, string>;
  average: number;
  rank: number;
}

export interface Turn {
  judge: JudgeId;
  number: number;
  text: string;
  before: number;
  after: number;
}

export interface Verdict {
  ranking: Ranked[];
  debate: Turn[];
}

export interface Effect {
  title: string;
  hours: number;
  kind: "study" | "cert" | "work" | "essay" | "custom";
  rank_before: number;
  rank: number;
  best: number;
  worst: number;
  score_change: number;
  reason: string;
}

/** 심사 결과는 서버에 저장하지 않고 이 브라우저에만 둔다 */
export interface Review {
  at: string;
  verdict: Verdict;
  effects: Effect[] | null; // null: 재심사를 아직 못 했다
}

const key = (userId: string, postingId: string) => `committee:${userId}:${postingId}`;

export function loadReview(userId: string, postingId: string): Review | null {
  try {
    return JSON.parse(localStorage.getItem(key(userId, postingId)) ?? "null") as Review | null;
  } catch {
    return null;
  }
}

export function storeReview(userId: string, postingId: string, review: Review): void {
  try {
    localStorage.setItem(key(userId, postingId), JSON.stringify(review));
  } catch {
    // 저장 공간이 없으면 이번 화면에서만 보여 준다
  }
}

/** 한 시간을 써서 오르는 순위가 큰 것부터 */
export function byValue(a: Effect, b: Effect): number {
  const value = (e: Effect) => (e.rank_before - e.rank) / e.hours;
  return value(b) - value(a) || b.score_change / b.hours - a.score_change / a.hours;
}

/** 모의 채용위원회 API 타입. 원본은 backend/app/jobs/committee.py */

import type { Interview } from "./types";

export type JudgeId = "lead" | "hr" | "skeptic";

export const JUDGE_NAMES: Record<JudgeId, string> = { lead: "실무 팀장", hr: "인사 담당자", skeptic: "반대 위원" };

export interface Application {
  background: string;
  skills: string[];
  projects: string[];
  experiences: string[];
  certificates: string[];
  essays: string[]; // 문항 순서대로 쓴 답
}

export interface Applicant extends Application {
  alias: string;
  tagline: string;
}

export interface Ranked {
  number: number;
  me: boolean;
  alias: string | null; // 나는 null
  tagline: string | null;
  application: Application;
  scores: Record<JudgeId, number>;
  reasons: Record<JudgeId, string>;
  average: number; // 서류 점수
  rank: number; // 서류 순위
  interview: number | null; // 아래는 면접까지 봤을 때만 있다
  total: number | null;
  final_rank: number | null;
}

export interface Turn {
  judge: JudgeId;
  number: number;
  text: string;
  before: number;
  after: number;
}

export interface Verdict {
  questions: string[];
  ranking: Ranked[];
  debate: Turn[];
}

export type Grade = "clear" | "unsure" | "none";

export const GRADES: Record<Grade, string> = { clear: "효과 뚜렷", unsure: "애매", none: "효과 없음" };

/** 같은 심사에 몰래 섞은 대조군. 숫자는 회차마다 원래 지원서와 벌어진 점수다 */
export interface Check {
  twin: number[]; // 원래 지원서와 똑같은 지원서
  placebo: number[]; // 직무와 무관한 준비를 넣은 지원서
  placebo_title: string;
  noise: number; // 대조군이 가장 크게 벌어진 점수. 이보다 큰 변화만 효과로 본다
}

export interface Measured {
  rank_before: number;
  rank: number;
  best: number;
  worst: number;
  final_before: number | null; // 면접까지 봤을 때만 있다
  final_rank: number | null;
  score_change: number;
  changes: number[]; // 회차마다 바뀐 점수
  check: Check;
  grade: Grade;
}

export interface Effect extends Measured {
  title: string;
  hours: number;
  kind: "study" | "cert" | "work" | "custom";
  card_id: string | null; // 직접 적은 조건은 null
  reason: string;
}

export interface Final {
  ranking: Ranked[];
  effects: Effect[];
}

/** 심사 결과는 서버에 저장하지 않고 이 브라우저에만 둔다 */
export interface Review {
  at: string;
  verdict: Verdict | null; // null: 서류 심사가 아직 안 끝났다
  interview: Interview | null; // 최종 순위에 넣은 면접 기록
  previous?: { rank: number; final_rank: number | null } | null; // 직전 심사의 내 순위
  effects: Effect[] | null; // null: 재심사를 아직 못 했다
  planned?: boolean; // 준비 조합까지 심사해 일정의 먼저 할 일에 반영했다
}

const key = (userId: string, postingId: string) => `committee-v2:${userId}:${postingId}`;

export function loadReview(userId: string, postingId: string): Review | null {
  try {
    const review = JSON.parse(localStorage.getItem(key(userId, postingId)) ?? "null") as Review | null;
    // 신뢰도를 재기 전에 저장한 준비 효과는 버리고 다시 시험하게 한다
    return review?.effects?.some((e) => !e.check) ? { ...review, effects: null } : review;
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

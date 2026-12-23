import type { Posting, PostingType, Spec } from "./types";

export const TYPE_LABELS: Record<PostingType, string> = {
  job: "채용",
  intern_conversion: "채용연계형 인턴",
  intern_experience: "체험형 인턴",
  intern: "인턴",
  bootcamp: "부트캠프",
  contest: "공모전",
  club: "동아리",
};

/** 출처가 2026-12-98처럼 달력에 없는 날짜를 보낼 때가 있다 */
export function isDate(day: string): boolean {
  const time = Date.parse(day);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day);
}

/** 오늘(한국 시간)부터 마감까지 남은 날. 마감일이 없거나 달력에 없는 날짜면 null */
export function daysLeft(deadline: string | null): number | null {
  if (!deadline || !isDate(deadline)) return null;
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(deadline) - Date.parse(today)) / 86_400_000);
}

export function ddayLabel(days: number | null): string {
  if (days === null) return "상시";
  if (days < 0) return "마감";
  return days === 0 ? "오늘" : `D-${days}`;
}

/** 공고 마감일 표시. 날짜가 잘못됐으면 상시로 보이지 않게 구분한다 */
export function deadlineLabel(deadline: string | null): string {
  return deadline && !isDate(deadline) ? "확인 필요" : ddayLabel(daysLeft(deadline));
}

export type PrepareTab = "essay" | "interview";

/** 공고별 AI 면접 주소 */
export const interviewHref = (postingId: string) => `/interview?${new URLSearchParams({ posting: postingId })}`;

/** 면접 기록을 부르는 이름 */
export const recordDate = (at: string | null) =>
  at ? new Date(at).toLocaleString("ko-KR", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) : "이전에 본 면접";

/** 공고별 자소서·면접 도우미 주소 */
export function prepareHref(postingId: string, tab: PrepareTab, question?: string): string {
  if (tab === "interview") return interviewHref(postingId);
  const params = new URLSearchParams({ posting: postingId });
  if (question) params.set("q", question);
  return `/prepare?${params}`;
}

/** 외부에서 온 링크는 http(s)만 허용한다 */
export function safeUrl(url: string | null): string | undefined {
  return url && /^https?:\/\//i.test(url) ? url : undefined;
}

export function contains(text: string, term: string): boolean {
  const t = term.toLowerCase().trim();
  if (!t) return false;
  // 영문 기술명은 단어 단위로 비교한다 (Java가 JavaScript에 걸리지 않게)
  if (/^[\x20-\x7e]+$/.test(t)) {
    const pattern = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
    return new RegExp(`(?<![a-z0-9+#])${pattern}(?![a-z0-9+#])`).test(text);
  }
  return text.replace(/\s/g, "").includes(t.replace(/\s/g, ""));
}

/** 내 희망 직무와 기술 중 공고에 나오는 것 */
export function matchedKeywords(posting: Posting, spec: Spec | null): string[] {
  if (!spec) return [];
  const text = [posting.title, ...posting.tags, posting.details["지원 자격"] ?? ""].join(" ").toLowerCase();
  // "AI/ML 엔지니어"는 AI와 ML로 나눠 찾는다
  const roles = spec.desired_roles.flatMap((r) => r.replace(/\s*(개발자|엔지니어|디자이너|개발)$/, "").split("/"));
  return [...new Set([...roles, ...spec.skills])].filter((k) => contains(text, k));
}

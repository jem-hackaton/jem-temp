import { daysLeft } from "./postings";
import type { Preps } from "./preps";
import { rolesOf } from "./roles";
import type { Posting } from "./types";

export type Similar = { posting: Posting; reason: string };

// 채용과 인턴은 서로 견주고, 부트캠프, 공모전, 동아리는 같은 유형끼리만 견준다
const kindOf = (p: Posting) => (["bootcamp", "contest", "club"].includes(p.type) ? p.type : "job");
// "기타"는 직무를 알 수 없는 공고도 들어 있어 비슷하다고 볼 수 없다
const rolesIn = (p: Posting) => rolesOf(p).filter((r) => r !== "기타");

/** 겹치는 준비와 같은 직무가 많은 공고. 겹치는 것이 없으면 넣지 않는다 */
export function similarTo(target: Posting, postings: Posting[], preps: Preps, limit = 3): Similar[] {
  const keys = new Set(preps.of(target.id).map((p) => p.key));
  const roles = rolesIn(target);
  return postings
    .filter((p) => p.id !== target.id && kindOf(p) === kindOf(target) && !p.closed && (daysLeft(p.deadline) ?? 0) >= 0)
    .map((posting) => {
      const own = preps.of(posting.id);
      const ownRoles = rolesIn(posting);
      const shared = own.filter((p) => keys.has(p.key)).map((p) => p.label);
      const same = ownRoles.filter((r) => roles.includes(r));
      // 여러 직무를 한꺼번에 뽑는 공고가 늘 앞에 오지 않게 전체 개수로 나눈다
      const score = (shared.length + same.length) / (keys.size + roles.length + own.length + ownRoles.length || 1);
      return { posting, score, reason: shared.length > 0 ? `겹치는 준비: ${shared.join(", ")}` : `같은 직무: ${same.join(", ")}` };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

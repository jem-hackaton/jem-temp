import type { Posting } from "./types";

// 화면에 나오는 순서. 개발 직무를 앞에 둔다. 출처마다 태그가 달라서 제목과 태그에 나오는 말로 나눈다
const PATTERNS = {
  프론트엔드: /프론트|front-?\s?end|react|웹\s?퍼블리/,
  "백엔드·풀스택": /백엔드|back-?\s?end|서버\s?개발|풀스택|full-?\s?stack|웹\s?개발|web\s?개발|spring|java(?!script)/,
  앱: /android|안드로이드|(?<![a-z])ios(?![a-z])|모바일|앱\s?개발|flutter|플러터/,
  "AI·ML": /(?<![a-z])(ai|ml|llm|mlops)(?![a-z])|인공지능|머신러닝|딥러닝/,
  데이터: /데이터\s?(분석|엔지니어|사이언|과학)|빅데이터|data\s?(analy|engineer|scien)/,
  "인프라·보안": /devops|데브옵스|클라우드|cloud|인프라|데이터센터|(?<![a-z])(idc|sre|aws)(?![a-z])|네트워크|network|보안|security/,
  게임: /게임|unity|unreal|언리얼/,
  "기획·PM": /(서비스|it|상품|웹)\s?기획|기획\/pm|(?<![a-z])p[mo](?![a-z])|product manager/,
  기타: /(?<![a-z])(qa|erp|fw)(?![a-z])|임베디드|embedded|펌웨어|firmware|로봇|시스템프로그래머/,
};
export type Role = keyof typeof PATTERNS;
export const ROLES = Object.keys(PATTERNS) as Role[];

const find = (text: string) => ROLES.filter((r) => PATTERNS[r].test(text.toLowerCase()));

/** 공고의 직무. 여러 개일 수 있고, 개발 공고인데 어떤 직무인지 적혀 있지 않으면 빈 배열이다 */
export function rolesOf({ title, org, tags }: Posting): Role[] {
  // "[NAVER CLOUD] 음성 AI 연구"가 인프라로 잡히지 않게 회사 이름은 뺀다
  const found = find([org ? title.replace(org, "") : title, ...tags].join(" "));
  return found.length > 0 || tags.includes("IT/개발") ? found : ["기타"];
}

/** 스펙에 적은 희망 직무를 공고 직무로 바꾼다 */
export const desiredRoles = (desired: string[]): Role[] => ROLES.filter((r) => desired.some((d) => find(d).includes(r)));

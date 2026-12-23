import { contains } from "./postings";
import type { PlanCard } from "./types";

// 친구 화면의 예시 데이터. 사람, 회사, 기록 모두 지어낸 것이다

/** keywords: 내 일정의 공부 카드 제목에 이 말이 있으면 겹치는 준비로 본다 */
type Prep = { title: string; keywords: string[] };
type FinishedPrep = Prep & { planned: number; hours: number; tip: string };

export type Friend = {
  name: string;
  role: string;
  postings: { title: string; days: number }[];
  doing: Prep[]; // 이번 주에 하는 준비
  finished: FinishedPrep; // 끝낸 준비 중 참고할 만한 것
  todoCount: number;
  doneCount: number;
};

export const FRIENDS: Friend[] = [
  {
    name: "하린",
    role: "백엔드 개발자",
    postings: [
      { title: "A사 서버 개발 인턴", days: 6 },
      { title: "B 백엔드 부트캠프", days: 12 },
    ],
    doing: [
      { title: "Docker로 배포해 보기", keywords: ["Docker", "도커", "컨테이너"] },
      { title: "SQL 문제 풀기", keywords: ["SQL"] },
    ],
    finished: {
      title: "Spring Boot API 만들기",
      keywords: ["Spring", "Spring Boot", "스프링"],
      planned: 16,
      hours: 11,
      tip: "새 프로젝트를 시작하지 않고, 수업 과제에 API 세 개를 더했어요.",
    },
    todoCount: 4,
    doneCount: 5,
  },
  {
    name: "도윤",
    role: "프론트엔드 개발자",
    postings: [{ title: "C사 웹 프론트엔드 신입", days: 9 }],
    doing: [
      { title: "React 상태 관리 정리", keywords: ["React", "리액트"] },
      { title: "자기소개서 지원 동기 고치기", keywords: [] },
    ],
    finished: {
      title: "TypeScript 기초 다지기",
      keywords: ["TypeScript", "타입스크립트"],
      planned: 12,
      hours: 8,
      tip: "문서를 처음부터 읽지 않고, 예전 코드에 타입을 붙이다 막히는 부분만 찾아봤어요.",
    },
    todoCount: 3,
    doneCount: 7,
  },
  {
    name: "서우",
    role: "데이터 엔지니어",
    postings: [
      { title: "D사 데이터 분석 인턴", days: 4 },
      { title: "E 데이터 공모전", days: 15 },
    ],
    doing: [
      { title: "AWS에 올려 보기", keywords: ["AWS", "클라우드"] },
      { title: "Python 코딩테스트 풀기", keywords: ["Python", "파이썬", "코딩테스트", "알고리즘"] },
    ],
    finished: {
      title: "SQL 기초 익히기",
      keywords: ["SQL"],
      planned: 10,
      hours: 6,
      tip: "강의를 다 듣는 대신 문제부터 풀고, 틀린 유형만 골라 봤어요.",
    },
    todoCount: 6,
    doneCount: 4,
  },
];

export type Overlap = { card: PlanCard; doing: { friend: Friend; prep: Prep }[]; finished: Friend[] };

/** 아직 끝내지 않은 내 공부 카드 중 친구의 준비와 겹치는 것 */
export function findOverlaps(cards: PlanCard[]): Overlap[] {
  return cards
    .filter((c) => c.kind === "study" && c.status !== "done")
    .map((card) => {
      const title = card.title.toLowerCase();
      const same = (p: Prep) => p.keywords.some((k) => contains(title, k));
      return {
        card,
        doing: FRIENDS.flatMap((friend) => friend.doing.filter(same).map((prep) => ({ friend, prep }))),
        finished: FRIENDS.filter((f) => same(f.finished)),
      };
    })
    .filter((o) => o.doing.length + o.finished.length > 0);
}

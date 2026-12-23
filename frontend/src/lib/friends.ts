// 친구 화면의 예시 데이터. 사람, 회사, 기록 모두 지어낸 것이다
export type Friend = {
  name: string;
  role: string;
  postings: { title: string; days: number }[];
  doing: string[]; // 이번 주에 하는 준비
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
    doing: ["Docker로 배포해 보기", "SQL 문제 풀기"],
    todoCount: 4,
    doneCount: 5,
  },
  {
    name: "도윤",
    role: "프론트엔드 개발자",
    postings: [{ title: "C사 웹 프론트엔드 신입", days: 9 }],
    doing: ["React 상태 관리 정리", "자기소개서 지원 동기 고치기"],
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
    doing: ["AWS에 올려 보기", "Python 코딩테스트 풀기"],
    todoCount: 6,
    doneCount: 4,
  },
];

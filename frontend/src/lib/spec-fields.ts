import type { Spec } from "./types";

// 내 스펙의 입력 폼(spec-form)과 읽기 화면(spec-view)이 함께 쓰는 항목 정의.
// 선택지는 backend/app/schemas.py의 Literal과 같아야 한다

export type Row = Record<string, string | null>;
export type Field = {
  key: string;
  label: string;
  type?: "text" | "email" | "tel" | "date" | "month" | "long";
  options?: readonly string[];
  example?: string;
  after?: string; // 이 칸의 날짜보다 빠를 수 없다
};
export type RowKey =
  | "high_schools"
  | "universities"
  | "careers"
  | "activities"
  | "global_experiences"
  | "certificates"
  | "languages"
  | "awards";
export type RowSection = { key: RowKey; title: string; item: string; fields: readonly Field[] };

export const PERSONAL: readonly Field[] = [
  { key: "name", label: "이름", example: "김세종" },
  { key: "birth_date", label: "생년월일", type: "date" },
  { key: "gender", label: "성별", options: ["남", "여"] },
  { key: "email", label: "이메일", type: "email", example: "me@example.com" },
  { key: "phone", label: "전화번호", type: "tel", example: "010-1234-5678" },
  { key: "nationality", label: "국적", example: "대한민국" },
  { key: "veteran", label: "보훈대상", options: ["대상", "비대상"] },
  { key: "disability", label: "장애여부", options: ["대상", "비대상"] },
];
export const MILITARY: readonly Field[] = [
  { key: "status", label: "병역구분", options: ["군필", "복무 중", "미필", "면제", "해당 없음"] },
  { key: "start", label: "복무 시작일", type: "date" },
  { key: "end", label: "전역(예정)일", type: "date", after: "start" },
];
/** 복무기간을 적는 병역구분 */
export const SERVED = ["군필", "복무 중"];

export const ROLES = [
  "백엔드 개발자",
  "프론트엔드 개발자",
  "풀스택 개발자",
  "안드로이드 개발자",
  "iOS 개발자",
  "데이터 엔지니어",
  "데이터 분석",
  "AI/ML 엔지니어",
  "DevOps/클라우드 엔지니어",
  "보안 엔지니어",
  "임베디드 개발자",
  "게임 개발자",
  "QA 엔지니어",
  "기획/PM",
  "UX/UI 디자이너",
];

const SCHOOL_CAREER: readonly RowSection[] = [
  {
    key: "high_schools",
    title: "고등학교",
    item: "고등학교",
    fields: [
      { key: "name", label: "학교명", example: "한빛고등학교" },
      { key: "start", label: "입학년월", type: "month" },
      { key: "end", label: "졸업년월", type: "month", after: "start" },
    ],
  },
  {
    key: "universities",
    title: "대학교",
    item: "대학교",
    fields: [
      { key: "name", label: "학교명", example: "세종대학교" },
      { key: "major", label: "전공", example: "컴퓨터공학과" },
      { key: "status", label: "학적 상태", options: ["재학", "휴학", "졸업예정", "졸업", "수료", "중퇴"] },
      { key: "start", label: "입학년월", type: "month" },
      { key: "end", label: "졸업(예정)년월", type: "month", after: "start" },
      { key: "gpa", label: "학점", example: "3.62" },
      { key: "gpa_max", label: "학점 만점", example: "4.5" },
    ],
  },
  {
    key: "careers",
    title: "경력사항",
    item: "경력",
    fields: [
      { key: "company", label: "고용주", example: "가온소프트" },
      { key: "employment", label: "고용형태", options: ["정규직", "계약직", "인턴", "아르바이트", "프리랜서", "기타"] },
      { key: "department", label: "부서명", example: "플랫폼개발팀" },
      { key: "position", label: "직책", example: "사원" },
      { key: "start", label: "입사일", type: "date" },
      { key: "end", label: "퇴사일 (재직 중이면 비워 두기)", type: "date", after: "start" },
      { key: "duties", label: "업무내용 (요약)", type: "long", example: "주문 API 개발과 배포 자동화" },
    ],
  },
  {
    key: "activities",
    title: "대외활동",
    item: "대외활동",
    fields: [
      { key: "name", label: "활동·단체명", example: "교내 알고리즘 동아리" },
      { key: "kind", label: "구분", options: ["동아리", "학생회", "봉사", "서포터즈", "교육", "기타"] },
      { key: "start", label: "시작년월", type: "month" },
      { key: "end", label: "종료년월", type: "month", after: "start" },
      { key: "description", label: "내용", type: "long", example: "매주 문제 풀이 발표, 스터디장 6개월" },
    ],
  },
  {
    key: "global_experiences",
    title: "글로벌경험",
    item: "글로벌경험",
    fields: [
      { key: "country", label: "국가명", example: "캐나다" },
      { key: "kind", label: "구분", options: ["교환학생", "어학연수", "유학", "해외 인턴", "봉사", "워킹홀리데이", "거주", "기타"] },
      { key: "language", label: "사용언어", example: "영어" },
      { key: "start", label: "시작년월", type: "month" },
      { key: "end", label: "종료년월", type: "month", after: "start" },
      { key: "note", label: "비고 (목적)", type: "long", example: "전공 수업 수강과 팀 프로젝트" },
    ],
  },
];
const PROOF: readonly RowSection[] = [
  {
    key: "certificates",
    title: "자격사항",
    item: "자격",
    fields: [
      { key: "name", label: "자격증 이름", example: "SQLD" },
      { key: "issuer", label: "발급기관", example: "한국데이터산업진흥원" },
      { key: "acquired", label: "취득년월", type: "month" },
    ],
  },
  {
    key: "languages",
    title: "어학사항",
    item: "어학",
    fields: [
      { key: "test", label: "시험 이름", example: "TOEIC, OPIc" },
      { key: "score", label: "점수·등급", example: "815, IH" },
      { key: "acquired", label: "취득년월", type: "month" },
    ],
  },
  {
    key: "awards",
    title: "수상",
    item: "수상",
    fields: [
      { key: "name", label: "수상명", example: "교내 해커톤 장려상" },
      { key: "organizer", label: "주최", example: "세종대학교" },
      { key: "date", label: "수상년월", type: "month" },
      { key: "description", label: "내용", type: "long", example: "24시간 동안 4명이 학식 알리미 제작" },
    ],
  },
];

export const STEPS: readonly { title: string; rows: readonly RowSection[] }[] = [
  { title: "인적사항", rows: [] },
  { title: "학력·경력·글로벌경험", rows: SCHOOL_CAREER },
  { title: "자격·어학·수상", rows: PROOF },
  { title: "기술·링크·포트폴리오", rows: [] },
];

export const emptyRow = (section: RowSection): Row => Object.fromEntries(section.fields.map((f) => [f.key, null]));

export const EMPTY_SPEC: Spec = {
  name: null,
  birth_date: null,
  gender: null,
  email: null,
  phone: null,
  military: null,
  nationality: "대한민국",
  veteran: null,
  disability: null,
  desired_roles: [],
  high_schools: [],
  universities: [],
  careers: [],
  activities: [],
  global_experiences: [],
  certificates: [],
  languages: [],
  awards: [],
  skills: [],
  links: [],
  portfolio: null,
};

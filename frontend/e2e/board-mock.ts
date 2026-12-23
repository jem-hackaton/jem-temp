import type { Page } from "@playwright/test";
import { EMPTY_SPEC } from "../src/lib/spec-fields";
import type { DocumentsView, Insights, Interview, KeywordAdvice, Me, NextPosting, PlanCard, PlanView, Posting, SavedPosting, Spec, StudyView, Writing } from "../src/lib/types";
import { signIn } from "./login";

// 외부 공고 출처와 LLM에 의존하지 않도록 API 응답을 흉내 낸다. 실제 API는 backend/tests/test_jobs.py 에서 확인한다
export const API = "http://localhost:8000/api/**";
export const deadline = (days: number) =>
  new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
export const posting = (id: string, title: string, over: Partial<Posting>): Posting => ({
  id,
  title,
  type: "job",
  org: "회사",
  deadline: null,
  tags: [],
  url: "https://example.com",
  apply_url: null,
  source: "테스트",
  details: {},
  custom: false,
  ...over,
});
export const POSTINGS = [
  posting("p1", "프론트엔드 채용", { deadline: deadline(2), tags: ["JavaScript"] }),
  posting("p2", "서버 인턴", { type: "intern_conversion", deadline: deadline(9), tags: ["백엔드", "Java"] }),
];
export const SPEC: Spec = {
  ...EMPTY_SPEC,
  name: "김세종",
  desired_roles: ["백엔드 개발자"],
  universities: [{ name: "세종대", major: null, start: null, end: null, status: null, gpa: null, gpa_max: null }],
  skills: ["Java"],
};

export const planCard = (id: string, title: string, over: Partial<PlanCard>): PlanCard => ({
  id,
  title,
  kind: "study",
  hours: 8,
  steps: [],
  status: "todo",
  sources: [],
  exam_id: null,
  recommended: false,
  posting_ids: [],
  start: deadline(0),
  due: deadline(1),
  saved_hours: 0,
  exam: null,
  reuse: null,
  common_for: [],
  transferred: false,
  ...over,
});

export const insights: Insights = {
  levers: [
    { card_id: "c1", title: "Docker 익히기", hours: 8, gains: [{ posting: "프론트엔드 채용", before: 33, after: 67 }, { posting: "서버 인턴", before: null, after: null }] },
  ],
  experiences: [
    { name: "봉사 동아리", used_in: [], fits: [{ posting_id: "p1", posting: "프론트엔드 채용", requirement: "협업" }] },
    { name: "학식 알리미", used_in: ["서버 인턴"], fits: [] },
  ],
  failures: [{ stage: "document", count: 2 }],
  patterns: [{ title: "SQL 익히기", done: false, failed: ["가", "나"], active: ["서버 인턴"] }],
};

type SentAnswer = { answer: string; signals: { seconds: number; face: number | null; gaze: number | null; chars_per_min: number | null; fillers: number | null } };
export const sentAnswers: SentAnswer[] = []; // 면접에서 보낸 답과 태도 수치
export const voice = { works: false, calls: 0 }; // 서버의 면접관 목소리. 꺼 두면 브라우저 내장 음성으로 읽는다

/** 소리 없는 1초짜리 wav (Playwright의 Chromium은 mp3를 못 튼다) */
function silentWav(): Buffer {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + 8000, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write("data", 36); head.writeUInt32LE(8000, 40);
  return Buffer.concat([head, Buffer.alloc(8000, 128)]);
}

/** 공고 모달의 더보기 메뉴에서 고른다 */
export async function more(page: Page, name: string) {
  await page.getByRole("button", { name: "더보기" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

export async function mockApi(page: Page) {
  sentAnswers.length = 0;
  Object.assign(voice, { works: false, calls: 0 });
  const me: Me = { spec: null, saved: [], storage: "supabase" };
  const plan: PlanView = { cards: [], focus: [], today: [], warnings: [], saved_hours: 0, needs_sync: true, lines: [], prices: [], budget: { daily_hours: 4, until: null, available: null, needed: 0, balance: null } };
  const study: StudyView = { card: planCard("c1", "Docker 익히기", {}), study: null };
  const docs: DocumentsView = {
    essays: {},
    interview: null,
    interviews: [],
    questions: [],
  };
  let keywords: KeywordAdvice | null = null;
  await signIn(page);
  await page.route(API, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type,authorization",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (body: unknown) =>
      route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });

    if (path === "/api/postings")
      return json({ postings: POSTINGS, sources: [{ name: "동아리", count: 0, live: false }] });
    if (path === "/api/me") return json(me);
    if (req.method() === "PATCH" && path.startsWith("/api/saved/")) {
      me.saved[0].stages = req.postDataJSON().stages;
      me.saved[0].rejected = me.saved[0].stages.some((x) => x.result === "rejected");
      return json(me.saved[0]);
    }
    if (path.endsWith("/record")) {
      me.saved[0].record = req.postDataJSON();
      me.saved[0].rejected = req.postDataJSON().result === "failed";
      return json(me.saved[0]);
    }
    if (path === "/api/insights") return json(insights);
    if (path.endsWith("/recycle")) {
      if (req.method() === "GET")
        return json({ spent_hours: 21, kept_hours: 16, works: [{ title: "Docker 익히기", hours: 16, kept: 16 }] });
      const next: NextPosting = {
        posting: POSTINGS[0],
        saved: false,
        extra_hours: 5,
        reused: ["Docker 익히기"],
        todo: [{ title: "자기소개서 쓰기", hours: 3 }],
      };
      return json([next]);
    }
    if (path.endsWith("/interview/voice")) {
      voice.calls++;
      if (!voice.works) return route.fulfill({ status: 502, json: { detail: "실패" }, headers: { "access-control-allow-origin": "*" } });
      await new Promise((r) => setTimeout(r, 1000)); // 소리를 만드는 시간
      return route.fulfill({ contentType: "audio/wav", body: silentWav(), headers: { "access-control-allow-origin": "*" } });
    }
    if (path.endsWith("/interview")) {
      const { action, answer, signals } = req.postDataJSON();
      if (action === "answer") sentAnswers.push({ answer, signals });
      const turn = (kind: Interview["turns"][number]["kind"], question: string) => ({ kind, question, answer: null, feedback: null, signals: null });
      if (action === "start") docs.interview = { id: null, at: null, turns: [turn("기술", "왜 Redis를 썼나요?")], remaining: 0, report: null };
      const now = docs.interview!;
      if (action === "answer") {
        now.turns.at(-1)!.answer = answer;
        if (now.turns.length === 1) now.turns.push(turn("꼬리 질문", "만료 시간은 어떻게 정했나요?"));
        else {
          now.turns.forEach((t) => (t.feedback = { score: 70, good: "좋아요.", improve: "수치를 넣으세요.", example: "모범 답안입니다.", manner: null }));
          now.report = { score: 70, summary: "잘했어요.", strengths: ["구체적이에요."], improvements: [], manner: "시선이 안정적이었어요.",
            signals: { seconds: 40, face: 1, gaze: 0.8, head_tilt: 3, head_motion: 2, smile: 0.2, stiff: 0.1, shoulder_tilt: 2, slouch: 0, chars_per_min: null, fillers: null } };
          Object.assign(now, { id: `i${docs.interviews.length + 1}`, at: "2026-12-24T01:00:00Z" });
          docs.interviews.unshift(now);
          docs.interview = null;
        }
      }
      return json(now);
    }
    if (path.includes("/questions")) {
      const qid = path.split("/questions/")[1];
      const i = docs.questions.findIndex((q) => q.id === qid);
      if (req.method() === "POST") docs.questions.push({ id: `q${docs.questions.length + 1}`, ...req.postDataJSON() });
      else {
        const old = docs.questions[i].text;
        const answer = docs.essays[old];
        delete docs.essays[old];
        if (req.method() === "DELETE") docs.questions.splice(i, 1);
        else {
          docs.questions[i] = { id: qid, ...req.postDataJSON() };
          if (answer) docs.essays[docs.questions[i].text] = answer;
        }
      }
      return json(docs);
    }
    if (path.endsWith("/documents")) {
      if (req.method() === "GET") return json(docs);
      const { action, question, text, note } = req.postDataJSON();
      const evaluation = (score: number) => ({
        score,
        criteria: [{ name: "구체성", score: score / 4, reason: "이유예요.", suggestion: "숫자를 넣으세요." }],
        questions: ["오류가 얼마나 줄었나요?"],
      });
      const base = { text, evidence: [], evaluation: null, note, adapted_from: null, previous: null };
      const evidence = [
        { sentence: "API 형식을 맞췄습니다.", sources: ["프로젝트: 학식 알리미"] },
        { sentence: "꾸준히 배우겠습니다.", sources: [] },
      ];
      const w: Writing =
        action === "draft"
          ? { ...base, text: "API 형식을 맞췄습니다. 꾸준히 배우겠습니다.", evidence }
          : action === "evaluate"
            ? { ...base, evidence, evaluation: evaluation(68) }
            : { ...base, text: note, evaluation: evaluation(84), previous: { text, evidence, evaluation: evaluation(68) } };
      docs.essays[question] = w;
      return json(w);
    }
    if (path === "/api/plan") {
      const d = study.study?.days[0];
      const c = study.card;
      plan.today = d && !d.done ? [{ card_id: c.id, card_title: c.title, number: 1, total: 1, title: d.title, tasks: d.tasks, late: 0 }] : [];
      return json(plan);
    }
    if (path === "/api/plan/certs")
      return json([
        { exam_id: "sqld", name: "SQLD", fit: "high", reason: "데이터를 다루는 업무에 도움이 돼요.", note: null, hours: 20, posting_ids: ["p2"], exam: null },
        { exam_id: "aws-ccp", name: "AWS Cloud Practitioner", fit: "some", reason: "클라우드 기초를 보여 줄 수 있어요.", note: null, hours: 16, posting_ids: ["p2"], exam: null },
      ]);
    if (path === "/api/plan/certs/sqld") {
      plan.cards.push(planCard("sqld", "SQLD 준비하기", { kind: "cert", exam_id: "sqld", recommended: true, posting_ids: req.postDataJSON().posting_ids }));
      return json(plan);
    }
    if (path === "/api/plan/keywords") {
      if (req.method() === "POST")
        keywords = {
          developer: true,
          interview: [
            { id: "k1", title: "트랜잭션 격리 수준", reason: "주문 데이터를 다루는 업무와 이어져요.", posting_ids: ["p2"], detail: null },
            { id: "k2", title: "HTTP 캐시", reason: "응답 속도를 높이는 업무와 이어져요.", posting_ids: ["p2"], detail: null },
          ],
          coding: [
            {
              title: "해시", about: "값을 키로 저장해 한 번에 찾아요.", reason: "기초 유형이에요.",
              problems: [
                { title: "폰켓몬", url: "https://school.programmers.co.kr/learn/courses/30/lessons/1845", level: 1 },
                { title: "전화번호 목록", url: "https://school.programmers.co.kr/learn/courses/30/lessons/42577", level: 2 },
              ],
            },
          ],
        };
      return json(keywords);
    }
    if (path === "/api/plan/keywords/k1") {
      const k = keywords!.interview[0];
      k.detail = {
        summary: "동시에 실행되는 트랜잭션이 서로의 변경을 어디까지 볼 수 있는지 정하는 약속이에요.",
        questions: [{ question: "격리 수준을 높이면 무엇이 느려지나요?", answer: "잠금이 늘어 동시에 처리하는 양이 줄어요." }],
        mine: "주문 프로젝트에서 재고를 맞춘 경험을 말해 보세요.",
        site: { name: "PostgreSQL 트랜잭션", url: "https://www.postgresql.org/docs/current/tutorial-transactions.html" },
      };
      return json(k);
    }
    if (path === "/api/plan/sync") {
      const ids = me.saved.map((s) => s.posting.id);
      Object.assign(plan, {
        needs_sync: false,
        saved_hours: 8,
        warnings: ["마감이 2개 몰려 있어요."],
        cards: [
          planCard("c1", "Docker 익히기", { posting_ids: ids, saved_hours: 8, steps: ["이미지 만들기"] }),
          planCard("common:essay", "자소서 공통 문항 쓰기", {
            kind: "essay", posting_ids: ids, common_for: ids, steps: ["성장 과정과 가치관", "강점과 약점"],
            sources: [{ posting_id: "p2", text: "협업 경험을 써 주세요." }],
          }),
          planCard("submit:p1", "지원서 제출하기", { kind: "submit", hours: 1, posting_ids: ["p1"], due: deadline(2) }),
        ],
        focus: [{ card_id: "c1", reason: "공고 2개에 함께 쓰여요" }],
      });
      return json(plan);
    }
    if (path.includes("/study")) {
      const card = plan.cards.find((c) => c.id === "c1")!;
      study.card = card;
      const day = study.study?.days[0];
      if (req.method() === "POST")
        study.study = {
          started_on: deadline(0),
          guide: { steps: [{ title: "컨테이너 익히기", goal: "직접 실행해요" }], approach: "따라 하며 익혀요", reason: "손에 익어요", mistakes: ["읽기만 하기"], stuck: "공식 문서를 다시 봐요" },
          days: [{ title: "이미지와 컨테이너", tasks: ["실행하기"], sites: [], done: false, plan: [{ text: "실행하기", kind: "따라 하기", method: ["명령을 실행해요"], minutes: 60, amount: "2개", done_when: "실행돼요", done: false, site: { name: "첫 Dockerfile 쓰기", url: "https://docs.docker.com/learn/content/write-your-first-dockerfile/" } }] }],
        };
      else if (req.method() === "PATCH") {
        day!.plan![0].done = day!.done = req.postDataJSON().done;
        card.status = day!.done ? "done" : "doing";
      }
      return json(study);
    }
    if (path.startsWith("/api/plan/cards/")) {
      const id = decodeURIComponent(path.split("/").pop()!);
      plan.cards.find((c) => c.id === id)!.status = req.postDataJSON().status;
      return json(plan);
    }
    if (path === "/api/spec") {
      me.spec = req.postDataJSON();
      return json(me);
    }
    if (path === "/api/saved") {
      const found = POSTINGS.find((p) => p.id === req.postDataJSON().posting_id)!;
      const saved: SavedPosting = { posting: found, saved_at: "2026-12-23", source_text: null, analysis: null, stages: [{ name: "서류", result: null }, { name: "면접", result: null }], rejected: false, passed: false, record: null };
      me.saved.push(saved);
      return json(saved);
    }
    if (path.endsWith("/analyze")) {
      me.saved[0].analysis = {
        summary: "컨테이너 경험을 보완하세요.",
        basis: "estimated",
        score: 50,
        stale: false,
        essay_questions: [],
        schedule: [],
        requirements: [
          { text: "Java 능숙", kind: "required", status: "met", evidence: ["기술: Java"] },
          { text: "Docker 경험", kind: "required", status: "gap", evidence: [] },
        ],
      };
      return json(me.saved[0]);
    }
    if (req.method() === "DELETE") {
      me.saved = [];
      return route.fulfill({ status: 204, headers });
    }
    return route.abort();
  });
}

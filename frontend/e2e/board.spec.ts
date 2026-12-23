import { expect, test, type Page } from "@playwright/test";
import { EMPTY_SPEC } from "../src/lib/spec-fields";
import type { DocumentsView, Insights, Interview, Me, NextPosting, PlanCard, PlanView, Posting, SavedPosting, Spec, StudyView, Writing } from "../src/lib/types";
import { signIn } from "./login";
import { fakeManner, setManner } from "./manner";
import { fakeSpeech } from "./speech";

// 외부 공고 출처와 LLM에 의존하지 않도록 API 응답을 흉내 낸다. 실제 API는 backend/tests/test_jobs.py 에서 확인한다
const API = "http://localhost:8000/api/**";
const deadline = (days: number) =>
  new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
const posting = (id: string, title: string, over: Partial<Posting>): Posting => ({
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
const POSTINGS = [
  posting("p1", "프론트엔드 채용", { deadline: deadline(2), tags: ["JavaScript"] }),
  posting("p2", "서버 인턴", { type: "intern_conversion", deadline: deadline(9), tags: ["백엔드", "Java"] }),
];
const SPEC: Spec = {
  ...EMPTY_SPEC,
  name: "김세종",
  desired_roles: ["백엔드 개발자"],
  universities: [{ name: "세종대", major: null, start: null, end: null, status: null, gpa: null, gpa_max: null }],
  skills: ["Java"],
};

const planCard = (id: string, title: string, over: Partial<PlanCard>): PlanCard => ({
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

const insights: Insights = {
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
const sentAnswers: SentAnswer[] = []; // 면접에서 보낸 답과 태도 수치
const voice = { works: false, calls: 0 }; // 서버의 면접관 목소리. 꺼 두면 브라우저 내장 음성으로 읽는다

/** 소리 없는 1초짜리 wav (Playwright의 Chromium은 mp3를 못 튼다) */
function silentWav(): Buffer {
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + 8000, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write("data", 36); head.writeUInt32LE(8000, 40);
  return Buffer.concat([head, Buffer.alloc(8000, 128)]);
}

/** 공고 모달의 더보기 메뉴에서 고른다 */
async function more(page: Page, name: string) {
  await page.getByRole("button", { name: "더보기" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

async function mockApi(page: Page) {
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
      return json([{ exam_id: "sqld", name: "SQLD", reason: "데이터를 다루는 업무에 도움이 돼요.", note: null, hours: 20, posting_ids: ["p2"], exam: null }]);
    if (path === "/api/plan/certs/sqld") {
      plan.cards.push(planCard("sqld", "SQLD 준비하기", { kind: "cert", exam_id: "sqld", recommended: true, posting_ids: req.postDataJSON().posting_ids }));
      return json(plan);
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

test("스펙 등록 → 겹치는 공고 먼저 보기 → 담기 → 갭 분석 → 빼기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/spec");
  await page.getByLabel("이름", { exact: true }).fill("김세종");
  await page.getByRole("button", { name: "백엔드 개발자" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "대학교 추가" }).click();
  await page.getByRole("group", { name: "대학교 1" }).getByLabel("학교명").fill("세종대");
  await page.getByRole("button", { name: /기술·링크/ }).click();
  await page.getByLabel("기술 (쉼표로 구분)").fill("Java, ");
  const put = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/api/spec"));
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  expect((await put).postDataJSON()).toEqual(SPEC);
  await page.getByRole("link", { name: "나와 겹치는 공고 보기" }).click();

  // JavaScript 공고가 Java로 잘못 잡히지 않고, 겹치는 공고가 마감이 늦어도 먼저 온다
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("서버 인턴");
  await expect(page.getByText(/내 스펙과 겹침/)).toHaveText("내 스펙과 겹침: 백엔드, Java");

  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await expect(page.getByText("Docker 경험")).toBeVisible();
  await expect(page.getByText("추정", { exact: true })).toBeVisible();
  await page.getByText("근거 보기").click();
  await expect(page.getByText("기술: Java", { exact: true })).toBeVisible();

  await more(page, "빼기");
  await expect(page.getByText("아직 담은 공고가 없어요.")).toBeVisible();
});

test("담은 공고 → 겹치는 준비를 합친 일정 → 버튼과 끌어서 옮기기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();

  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(page.getByRole("group", { name: "요약" })).toContainText("8시간");
  await expect(page.getByRole("region", { name: "먼저 할 일" })).toContainText("Docker 익히기");
  await expect(column("할 일").getByText("공고 2개 공통, 8시간 절약")).toBeVisible();

  // 공통 문항은 펼치지 않아도 보이고, 등록한 공고가 모두 나온다
  const essay = column("할 일").getByRole("listitem").filter({ has: page.getByRole("heading", { name: "자소서 공통 문항 쓰기" }) });
  await essay.getByText("자세히").click();
  await expect(essay.getByText("성장 과정과 가치관")).toBeVisible();
  await expect(essay.getByText("협업 경험을 써 주세요.").first()).toBeVisible();
  const filter = page.getByRole("region", { name: "공고별로 보기" });
  await expect(filter.getByRole("button")).toHaveText([/전체/, /D-2, 남은 준비 3개/, /D-9, 남은 준비 2개/]);
  await filter.getByRole("button", { name: /D-9/ }).click();
  await expect(page.getByRole("heading", { name: "지원서 제출하기" })).toHaveCount(0);
  await filter.getByRole("button", { name: /전체/ }).click();

  await page.getByRole("button", { name: "Docker 익히기 시작" }).click();
  await expect(column("진행 중").getByRole("heading", { name: "Docker 익히기" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 2400 }); // 누른 채로 스크롤되면 옆 카드가 잡힌다
  await column("할 일").getByRole("listitem").filter({ hasText: "지원서 제출하기" }).dragTo(column("완료"));
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();

  await page.reload();
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();
});

test("자소서 초안 → 평가 → 질문에 답해 개선 → 점수 변화", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("link", { name: "자소서 준비" }).click();

  await page.getByRole("textbox", { name: "문항", exact: true }).fill("협업 경험");
  await page.getByLabel("최대 글자 수").fill("700");
  await page.getByRole("button", { name: "문항 추가" }).click();

  const answer = page.getByRole("textbox", { name: "협업 경험" });
  await expect(answer).toBeVisible();
  await page.getByRole("button", { name: "초안 쓰기" }).click();
  await expect(answer).toHaveValue(/API 형식을 맞췄습니다/);
  await expect(page.getByText("내 생각과 맞는지 확인할 문장 1개")).toBeVisible();

  await page.getByRole("button", { name: "평가받기" }).click();
  await expect(page.getByRole("region", { name: "평가" })).toContainText("68점");
  await expect(page.getByText("오류가 얼마나 줄었나요?")).toBeVisible();

  await page.getByLabel("질문의 답이나 더 넣을 내용").fill("오류가 6건에서 1건으로 줄었습니다.");
  await page.getByRole("button", { name: "개선 반영" }).click();
  await expect(page.getByRole("region", { name: "평가" })).toContainText("68점 → 84점");
  await expect(answer).toHaveValue("오류가 6건에서 1건으로 줄었습니다.");

  await page.reload();
  await expect(answer).toHaveValue("오류가 6건에서 1건으로 줄었습니다.");
});

test("자소서 문항 추가 → 수정해도 쓰던 글 유지 → 삭제", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("link", { name: "자소서 준비" }).click();

  const add = async (text: string, limit: string) => {
    await page.getByRole("textbox", { name: "문항", exact: true }).fill(text);
    await page.getByLabel("최대 글자 수").fill(limit);
    await page.getByRole("button", { name: "문항 추가" }).click();
    await expect(page.getByRole("textbox", { name: text })).toBeVisible();
  };
  await add("지원 동기", "500");
  await page.getByRole("button", { name: "문항 추가" }).click();
  await add("협업 경험", "");

  await page.getByRole("link", { name: /지원 동기/ }).click();
  await page.getByRole("textbox", { name: "지원 동기" }).fill("아직 저장하지 않은 글");
  await page.getByRole("button", { name: "고른 문항 수정" }).click();
  await page.getByRole("textbox", { name: "문항", exact: true }).fill("지원 이유");
  await page.getByLabel("최대 글자 수").fill("5");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("textbox", { name: "지원 이유" })).toHaveValue("아직 저장하지 않은 글");
  await expect(page.getByText("12 / 5자")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "고른 문항 삭제" }).click();
  await expect(page.getByRole("link", { name: /지원 이유/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "협업 경험" })).toBeVisible();
});


test("담은 공고 → 정렬을 바꾸고, 지원 상태로 거르고, 결과를 묻는다", async ({ page }) => {
  await mockApi(page);
  const item = (id: string, due: string, score: number, over: Partial<SavedPosting> = {}): SavedPosting => ({
    posting: { ...POSTINGS[0], id, title: id, deadline: due },
    saved_at: "2026-12-23", source_text: null, stages: [{ name: "서류", result: null }, { name: "면접", result: null }], rejected: false, passed: false, record: null,
    analysis: { summary: "", requirements: [], essay_questions: [], schedule: [], score, basis: "original", stale: false },
    ...over,
  });
  const saved = [
    item("급한 공고", deadline(2), 30),
    item("잘 맞는 공고", deadline(20), 80),
    item("결과 기다리는 공고", deadline(-3), 50, { stages: [{ name: "서류", result: "passed" }, { name: "면접", result: null }] }),
    item("지나간 공고", deadline(-1), 90),
    item("떨어진 공고", deadline(5), 90, { stages: [{ name: "서류", result: "rejected" }], rejected: true }),
    item("붙은 공고", deadline(-9), 10, { stages: [{ name: "서류", result: "passed" }], passed: true }),
  ];
  await page.route("**/api/me", (r) => r.fulfill({ json: { spec: SPEC, saved, storage: "supabase" } satisfies Me }));
  await page.goto("/saved");
  const list = page.getByRole("list", { name: "담은 공고" });
  const titles = list.getByRole("heading");
  // 마감 3일 이내는 점수가 낮아도 맨 위, 불합격은 점수가 높아도 맨 뒤
  await expect(titles).toHaveText(["급한 공고", "지나간 공고", "잘 맞는 공고", "결과 기다리는 공고", "붙은 공고", "떨어진 공고"]);
  await page.getByRole("button", { name: "마감 빠른 순" }).click();
  await expect(titles).toHaveText(["급한 공고", "붙은 공고", "결과 기다리는 공고", "지나간 공고", "잘 맞는 공고", "떨어진 공고"]);
  await expect(page.getByLabel("지원 요약")).toHaveText("지원 3곳, 서류 합격 1곳, 면접 대기 1곳, 최종 합격 1곳, 불합격 1곳");

  // 마감이 지났는데 결과가 없는 공고에만 묻는다
  await expect(page.getByText("서류 결과가 나왔나요?")).toHaveCount(1);
  await expect(list.getByRole("listitem").filter({ hasText: "지나간 공고" })).toContainText("서류 결과가 나왔나요?");

  const pick = (name: string) => page.getByRole("group", { name: "지원 상태" }).getByRole("button", { name, exact: true }).click();
  await pick("준비 중 2");
  await expect(titles).toHaveText(["급한 공고", "잘 맞는 공고"]);
  await pick("결과 대기 2");
  await expect(titles).toHaveText(["결과 기다리는 공고", "지나간 공고"]);
  await pick("합격 1");
  await expect(titles).toHaveText(["붙은 공고"]);
  await pick("끝난 공고 1");
  await expect(titles).toHaveText(["떨어진 공고"]);
  await page.setViewportSize({ width: 375, height: 800 });
  await pick("전체 6");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("불합격 → 남은 준비 → 조금만 더하면 되는 공고 담기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("button", { name: "회사 1차 서류 불합격" }).click();

  const panel = page.getByRole("region", { name: "남은 준비" });
  await expect(panel).toContainText("여기에 쓴 21시간 중 16시간은 남아 있어요.");
  await page.getByRole("button", { name: "이 준비로 갈 수 있는 공고 찾기" }).click();
  await expect(panel).toContainText("+5시간");
  await panel.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await expect(panel.getByRole("link", { name: "일정 보기" })).toBeVisible();

  await page.getByRole("button", { name: "회사 1차 서류 불합격" }).click(); // 다시 누르면 취소된다
  await expect(panel).toBeHidden();
});

test("지원 기록 → 면접 질문, 자소서를 남기고 다시 열어 고친다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.goto("/saved");
  await page.getByRole("button", { name: "프론트엔드 채용", exact: true }).click();
  await more(page, "지원 기록");
  await page.getByLabel("실제로 받은 면접 질문").fill("인덱스란?\n협업 경험은?");
  await page.getByLabel("제출한 자기소개서").fill("동아리에서 배웠습니다.");
  await page.getByRole("button", { name: "기록 저장" }).click();
  await more(page, "지원 기록");
  await expect(page.getByLabel("실제로 받은 면접 질문")).toHaveValue("인덱스란?\n협업 경험은?");
});

test("일정에서 효과가 큰 준비, 안 쓴 경험, 반복된 부족을 알려 준다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.goto("/plan");
  await page.getByRole("tab", { name: "시간 배분" }).click();
  const found = page.getByRole("region", { name: "내 기록에서 찾은 것" });
  await expect(found.getByText("공고 2개의 부족한 요건이 채워져요.")).toBeVisible();
  await expect(found.getByText("33점 → 67점")).toBeVisible();
  await expect(found.getByRole("link", { name: "프론트엔드 채용 자소서 쓰기" })).toBeVisible();
  await expect(found.getByText("불합격한 공고 2개에서 부족했어요.")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("공부법 안내 → 할 일을 모두 체크하면 카드 완료", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("link", { name: "AI와 공부하기" }).click();
  await expect(page.getByRole("region", { name: "전체 공부법" })).toContainText("컨테이너 익히기"); // 열면 바로 만든다
  await expect(page.getByRole("link", { name: "첫 Dockerfile 쓰기" })).toBeVisible();

  await page.getByRole("link", { name: "일정으로 돌아가기" }).click();
  const today = page.getByRole("region", { name: "오늘 할 공부" });
  await expect(today).toContainText("이미지와 컨테이너");
  await today.getByRole("link", { name: "Docker 익히기 이어서 공부하기" }).click();
  await page.getByRole("checkbox", { name: "실행하기" }).click(); // 저장한 뒤에 체크된다
  await expect(page.getByText("일정의 카드를 완료로 옮겼어요.", { exact: false })).toBeVisible();

  await page.getByRole("link", { name: "일정으로 돌아가기" }).click();
  await expect(page.getByRole("region", { name: "완료", exact: true })).toContainText("Docker 익히기");
});

test("자격증 추천 → 고른 것만 일정에 추가", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("tab", { name: "자격증" }).click();
  await page.getByRole("button", { name: "자격증 추천받기" }).click();
  const advice = page.getByRole("region", { name: "자격증 추천" });
  await expect(advice).toContainText("데이터를 다루는 업무에 도움이 돼요.");
  const todo = page.getByRole("region", { name: "할 일", exact: true });
  await advice.getByRole("button", { name: "SQLD 일정에 넣기" }).click();
  await expect(advice.getByRole("link", { name: /공부하러 가기/ })).toHaveAttribute("href", "/study?card=sqld");
  await page.getByRole("tab", { name: "할 일" }).click();
  await expect(todo).toContainText("SQLD 준비하기");
});

test("유형과 검색어로 공고를 거른다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["프론트엔드 채용", "서버 인턴"]);
  await page.getByRole("button", { name: /채용연계형 인턴/ }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["서버 인턴"]);
  await page.getByLabel("공고 검색").fill("없는 회사");
  await expect(page.getByText("조건에 맞는 공고가 없어요.", { exact: false })).toBeVisible();
});

test("마감일이 달력에 없는 날짜면 확인이 필요하다고 알린다", async ({ page }) => {
  await mockApi(page);
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { postings: [posting("bad", "날짜가 잘못된 공고", { deadline: "2026-12-98" })], sources: [] },
    }),
  );
  await page.goto("/postings");
  const row = page.getByRole("listitem").filter({ hasText: "날짜가 잘못된 공고" });
  await expect(row).toContainText("확인 필요");
  await expect(row).not.toContainText("NaN");
  await expect(row).not.toContainText("상시");
});

test("지원 페이지가 없어진 공고는 마감된 것 같다고 알린다", async ({ page }) => {
  await mockApi(page);
  const details = { "지원 자격": "Java 경험\nSQL 경험", "상세 출처": "공식 페이지 아님, 확인 필요\nhttps://example.com/jobs/1" };
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { postings: [posting("gone", "내려간 공고", { closed: true }), posting("open", "열린 공고", { details })], sources: [] },
    }),
  );
  await page.goto("/postings");
  const row = (title: string) => page.getByRole("listitem").filter({ hasText: title });
  await expect(row("내려간 공고")).toContainText("마감된 것 같아요");
  await expect(row("열린 공고")).not.toContainText("마감된 것 같아요");
  await row("열린 공고").getByRole("heading").click();
  await expect(row("열린 공고").getByText("공식 페이지 아님, 확인 필요")).toBeVisible();
});

test("공고를 10개씩 나눠 보여주고 페이지를 넘긴다", async ({ page }) => {
  await mockApi(page);
  const postings = Array.from({ length: 12 }, (_, i) => posting(`n${i + 1}`, `공고 ${i + 1}`, {}));
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings, sources: [] } }),
  );
  await page.goto("/postings");
  const titles = page.getByRole("heading", { level: 2 });
  const pager = page.getByRole("navigation", { name: "공고 페이지" });
  await expect(titles).toHaveCount(10);
  await pager.getByRole("button", { name: "다음" }).click();
  await expect(titles).toHaveText(["공고 11", "공고 12"]);
  await expect(titles.first()).toBeInViewport();
  await expect(pager.getByRole("button", { name: "다음" })).toBeDisabled();
  // 검색하면 첫 페이지로 돌아간다
  await page.getByLabel("공고 검색").fill("공고");
  await expect(pager).toContainText("1 / 2");
  await expect(titles).toHaveCount(10);
});

test("서버에 연결하지 못하면 안내하고 다시 불러올 수 있다", async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await page.goto("/postings");
  await expect(page.getByText("서버에 연결하지 못했어요.", { exact: false })).toBeVisible();
  await page.unroute(API);
  await mockApi(page);
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
});

// 가짜 목소리: 읽은 질문을 window.__spoken에 모은다. voices가 비한국어뿐이면 읽지 못하는 기기다
const fakeVoice = (lang: string) => {
  const spoken: string[] = [];
  const synth = {
    getVoices: () => [{ lang, name: "가짜 목소리" }],
    speak: (u: { text: string; onstart?: () => void; onend?: () => void }) => {
      if (u.text.trim()) spoken.push(u.text);
      setTimeout(() => (u.onstart?.(), u.onend?.()), 0);
    },
    cancel: () => {},
  };
  class FakeUtterance {
    constructor(public text: string) {}
  }
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.assign(window, { SpeechSynthesisUtterance: FakeUtterance, __spoken: spoken });
};
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

/** 면접장의 원이나 막대가 하나만 있고, 실제로 움직이는지 */
async function expectMoving(page: Page) {
  const canvas = page.getByRole("region", { name: "면접장" }).locator("canvas");
  await expect(canvas).toHaveCount(1);
  const shot = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await shot();
  await expect.poll(shot).not.toBe(before);
}

async function openInterview(page: Page) {
  await mockApi(page);
  await page.goto("/spec"); // 스펙이 있어야 면접을 볼 수 있다
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "AI 면접" }).click();
}

async function say(page: Page, words: string, start = "답변 시작하기") {
  await page.getByRole("button", { name: start }).click();
  await expect(page.getByText(/답변 중 \d:\d\d/)).toBeVisible();
  await page.waitForTimeout(1200); // 웹캠이 몇 장면 분석할 시간
  await page.evaluate((w) => ((window as unknown as { __say: string }).__say = w), words);
  await page.getByRole("button", { name: "답변 끝내기" }).click();
  await expect(page.getByRole("region", { name: "내 답변 확인" })).toContainText(words);
}
const submit = (page: Page) => page.getByRole("button", { name: "이 답변 제출하기" }).click();

test("메뉴의 AI 면접에서 공고를 골라 바로 면접 화면으로 간다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/interview");
  await expect(page.getByRole("link", { name: "내 스펙 등록" })).toBeVisible();
  await page.goto("/spec");
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();

  const menu = page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "AI 면접" });
  await menu.click();
  await expect(page.getByRole("link", { name: "공고 보러 가기" })).toBeVisible();
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "서버 인턴 면접 보기" }).click();
  await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeVisible();
});

test.describe("AI 면접", () => {
  // 가짜 카메라(테스트 화면)라 얼굴은 없지만, 모델을 불러와 분석하고 수치를 보내는지 확인한다
  test.use({ permissions: ["camera", "microphone"] });

  test("웹캠을 보며 말로 답하고, 끝나면 답변별 피드백과 태도를 본다", async ({ page }) => {
    test.setTimeout(90_000); // CI는 MediaPipe 모델을 CPU로 불러와 느리다
    await page.addInitScript(fakeSpeech);
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();

    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible({ timeout: 30_000 });
    await expect(room.getByLabel("내 모습")).toBeVisible();
    await say(page, "잘못 알아들은 말");
    expect(sentAnswers).toEqual([]); // 확인하기 전에는 보내지 않는다
    await say(page, "음 조회가 느려서 어 캐시를 넣었습니다", "다시 답변하기");
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect(page.getByText("음 조회가 느려서")).toHaveCount(0); // 진행 중에는 지난 답을 보여 주지 않는다
    await say(page, "자정으로 정했습니다");
    await submit(page);

    const result = page.getByRole("region", { name: "면접 결과" });
    await expect(result).toContainText("70점");
    await expect(result).toContainText("시선이 안정적이었어요.");
    await expect(result).toContainText("정면 응시80%");
    await expect(room).toBeHidden(); // 끝나면 카메라를 끈다
    await page.getByText("모범 답안 보기").first().click();
    await expect(page.getByText("모범 답안입니다.").first()).toBeVisible();

    const [first] = sentAnswers;
    expect(first.answer).toBe("음 조회가 느려서 어 캐시를 넣었습니다");
    expect(first.signals.seconds).toBeGreaterThan(1);
    expect(first.signals.face).toBe(0); // 테스트 화면에는 얼굴이 없다
    expect(first.signals.gaze).toBeNull();
    expect(first.signals.fillers).toBe(2);
    expect(first.signals.chars_per_min).toBeGreaterThan(0);
  });

  test("답하는 동안 흐트러진 순간만 끝난 뒤 짧은 클립으로 반복해 보여 준다", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeManner);
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();
    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(4000); // 바른 자세의 기준을 잡는 시간

    await page.getByRole("button", { name: "답변 시작하기" }).click();
    for (const [pose, ms] of [["good", 1500], ["gaze", 2000], ["tremble", 3000], ["hands", 4000], ["good", 800]] as const) {
      await setManner(page, pose);
      await page.waitForTimeout(ms);
    }
    await page.evaluate(() => ((window as unknown as { __say: string }).__say = "캐시를 넣었습니다"));
    await page.getByRole("button", { name: "답변 끝내기" }).click();
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(0); // 진행 중에는 보여 주지 않는다
    await say(page, "자정으로 정했습니다"); // 바르게 답해서 클립이 없다
    await submit(page);

    const clips = page.getByRole("figure");
    await expect(clips).toHaveCount(2);
    await expect(clips.nth(0)).toContainText(/0:0[12] 시선이 벗어났어요$/);
    await expect(clips.nth(1)).toContainText(/0:0[678] 손동작이 컸어요$/); // 떨림은 잡지 않는다
    const video = clips.nth(1).locator("video");
    const at = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
    await expect.poll(at).toBeGreaterThan(5);
    const times: number[] = [];
    for (let i = 0; i < 24; i++) {
      times.push(await at());
      await page.waitForTimeout(250);
    }
    expect(Math.min(...times)).toBeGreaterThan(4.5); // 앞부분은 나오지 않는다
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(2);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(4.6);
    expect(times.some((t, i) => i > 0 && t < times[i - 1])).toBe(true); // 반복한다
    await page.screenshot({ path: test.info().outputPath("clips.png"), fullPage: true });

    await clips.nth(1).getByRole("button", { name: /멈추기/ }).click();
    await expect(clips.nth(1).getByRole("button", { name: /재생하기/ })).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

    // 화면을 떠나면 녹화본을 지운다
    const url = (await video.getAttribute("src"))!;
    const alive = () => page.evaluate((u) => fetch(u).then(() => true, () => false), url);
    expect(await alive()).toBe(true);
    await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: /담은 공고/ }).click();
    await expect.poll(alive).toBe(false);
  });

  test("끝난 면접은 기록으로 남고, 다시 보면 지난 기록에 쌓인다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await openInterview(page);
    const result = page.getByRole("region", { name: "면접 결과" });
    const past = page.getByRole("region", { name: "지난 면접 기록" });
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await say(page, "첫 답");
    await submit(page);
    await say(page, "둘째 답");
    await submit(page);
    await expect(result).toContainText("70점");
    await expect(past).toHaveCount(0); // 방금 본 결과는 위에 한 번만 보여 준다

    await page.reload();
    await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeVisible();
    await past.getByText(/12월 24일.*70점/).click();
    await expect(past.getByText("첫 답")).toBeVisible();

    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await say(page, "새 답");
    await submit(page);
    await say(page, "새 둘째 답");
    await submit(page);
    await expect(result.locator("visible=true")).toHaveCount(2); // 방금 본 결과와 펼쳐 둔 지난 기록
    await page.reload();
    await expect(past.getByText(/12월 24일.*70점/)).toHaveCount(2);
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("records.png"), fullPage: true });
  });

  test("음성 면접은 카메라 없이 질문을 듣고 말로 답한다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "ko-KR");
    await page.addInitScript(() => {
      // 카메라를 요청하면 바로 실패하게 해, 마이크만 쓰는지 확인한다
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (c) => (c?.video ? Promise.reject(new DOMException("", "NotAllowedError")) : original(c));
    });
    await openInterview(page);
    await page.getByRole("button", { name: "음성 면접 시작" }).click();

    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible();
    await expect(room.getByLabel("내 모습")).toBeHidden();
    await expect.poll(() => spoken(page)).toEqual(["왜 Redis를 썼나요?"]);
    await room.getByRole("button", { name: "질문 다시 듣기" }).click();
    await expect.poll(() => spoken(page)).toHaveLength(2);

    await say(page, "조회가 느려서 캐시를 넣었습니다");
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe("만료 시간은 어떻게 정했나요?");
    await say(page, "자정으로 정했습니다");
    await submit(page);
    await expect(page.getByRole("region", { name: "면접 결과" })).toContainText("70점");

    const [first] = sentAnswers;
    expect(first.signals.face).toBeNull();
    expect(first.signals.gaze).toBeNull();
    expect(first.signals.chars_per_min).toBeGreaterThan(0);
  });

  test("서버가 만든 면접관 목소리를 틀고, 다시 들을 때는 받아 둔 소리를 쓴다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "ko-KR");
    await openInterview(page);
    voice.works = true;
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    const again = page.getByRole("button", { name: "질문 다시 듣기" });
    await expect(page.getByRole("button", { name: "소리 준비 중" })).toBeVisible();
    await expect(page.getByRole("button", { name: "답변 시작하기" })).toBeDisabled(); // 소리가 나오기 전에는 기다린다
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeVisible();
    await expect(again).toBeEnabled(); // 끝까지 읽었다
    await expectMoving(page); // 면접관 원
    await again.click();
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeVisible();
    await page.getByRole("button", { name: "답변 시작하기" }).click(); // 읽는 중에 답하면 바로 멈춘다
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeHidden();
    await expectMoving(page); // 가짜 마이크의 삑 소리에 막대가 움직인다
    expect(voice.calls).toBe(1);
    expect(await spoken(page)).toEqual([]); // 내장 음성은 쓰지 않는다
  });

  test("한국어 목소리가 없으면 알려 주고 글로 된 질문에 답하게 한다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "en-US");
    await openInterview(page);
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await expect(page.getByText("화면의 질문을 보고 답해 주세요", { exact: false })).toBeVisible();
    expect(await spoken(page)).toEqual([]);
    await expect(page.getByRole("button", { name: "답변 시작하기" })).toBeEnabled();
  });

  test("음성 인식을 못 쓰는 브라우저면 면접을 시작하지 않는다", async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
      delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    });
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();
    await expect(page.getByText("Chrome으로 열어 주세요", { exact: false })).toBeVisible();
    expect(sentAnswers).toEqual([]);
    await expect(page.getByRole("region", { name: "면접장" })).toBeHidden();
  });
});

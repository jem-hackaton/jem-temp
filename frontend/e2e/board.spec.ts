import { expect, test, type Page } from "@playwright/test";
import type { Me, PlanCard, PlanView, Posting, SavedPosting, Spec } from "../src/lib/types";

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
  name: "김세종",
  school: "세종대",
  major: null,
  grade: null,
  gpa: null,
  desired_roles: ["백엔드 개발자"],
  skills: ["Java"],
  projects: [{ name: "학식 알리미", role: null, stack: ["Java"], outcomes: [] }],
  experiences: [],
  certificates: [],
  awards: [],
  languages: [],
  links: [],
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
  posting_ids: [],
  start: deadline(0),
  due: deadline(1),
  saved_hours: 0,
  exam: null,
  ...over,
});

async function mockApi(page: Page) {
  const me: Me = { spec: null, saved: [], storage: "supabase" };
  const plan: PlanView = { cards: [], focus: [], warnings: [], saved_hours: 0, needs_sync: true };
  await page.route(API, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type,x-user-id",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const json = (body: unknown) =>
      route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });

    if (path === "/api/postings")
      return json({ postings: POSTINGS, sources: [{ name: "동아리", count: 0, live: false }] });
    if (path === "/api/me") return json(me);
    if (path === "/api/plan") return json(plan);
    if (path === "/api/plan/sync") {
      const ids = me.saved.map((s) => s.posting.id);
      Object.assign(plan, {
        needs_sync: false,
        saved_hours: 8,
        warnings: ["마감이 2개 몰려 있어요."],
        cards: [
          planCard("c1", "Docker 익히기", { posting_ids: ids, saved_hours: 8, steps: ["이미지 만들기"] }),
          planCard("submit:p1", "지원서 제출하기", { kind: "submit", hours: 1, posting_ids: ["p1"], due: deadline(2) }),
        ],
        focus: [{ card_id: "c1", reason: "공고 2개에 함께 쓰여요" }],
      });
      return json(plan);
    }
    if (path.startsWith("/api/plan/cards/")) {
      const id = decodeURIComponent(path.split("/").pop()!);
      plan.cards.find((c) => c.id === id)!.status = req.postDataJSON().status;
      return json(plan);
    }
    if (path === "/api/spec/parse") return json(SPEC);
    if (path === "/api/spec") {
      me.spec = req.postDataJSON();
      return json(me);
    }
    if (path === "/api/saved") {
      const found = POSTINGS.find((p) => p.id === req.postDataJSON().posting_id)!;
      const saved: SavedPosting = { posting: found, saved_at: "2026-12-23", source_text: null, analysis: null };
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
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "항목별로 정리" }).click();
  await expect(page.locator("input[name=skills]")).toHaveValue("Java");
  await page.getByRole("button", { name: "스펙 저장" }).click();
  await page.getByRole("link", { name: "나와 겹치는 공고 보기" }).click();

  // JavaScript 공고가 Java로 잘못 잡히지 않고, 겹치는 공고가 마감이 늦어도 먼저 온다
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("서버 인턴");
  await expect(page.getByText(/내 스펙과 겹침/)).toHaveText("내 스펙과 겹침: 백엔드, Java");

  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page.getByText("Docker 경험")).toBeVisible();
  await expect(page.getByText("추정", { exact: true })).toBeVisible();
  await page.getByText("근거 보기").click();
  await expect(page.getByText("기술: Java", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "빼기" }).click();
  await expect(page.getByText("아직 담은 공고가 없어요.")).toBeVisible();
});

test("담은 공고 → 겹치는 준비를 합친 일정 → 버튼과 끌어서 옮기기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.getByRole("link", { name: "일정" }).click();

  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(page.getByText("8시간을 아꼈어요", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "먼저 할 일" })).toContainText("Docker 익히기");
  await expect(column("할 일").getByText("공고 2개 공통, 8시간 절약")).toBeVisible();

  await page.getByRole("button", { name: "Docker 익히기 시작" }).click();
  await expect(column("진행 중").getByRole("heading", { name: "Docker 익히기" })).toBeVisible();

  await column("할 일").getByRole("listitem").filter({ hasText: "지원서 제출하기" }).dragTo(column("완료"));
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();

  await page.reload();
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();
});

test("유형과 검색어로 공고를 거른다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["프론트엔드 채용", "서버 인턴"]);
  await page.getByRole("button", { name: /채용연계형 인턴/ }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["서버 인턴"]);
  await page.getByLabel("공고 검색").fill("없는 회사");
  await expect(page.getByText("조건에 맞는 공고가 없어요.", { exact: false })).toBeVisible();
});

test("서버에 연결하지 못하면 안내하고 다시 불러올 수 있다", async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("서버에 연결하지 못했어요.", { exact: false })).toBeVisible();
  await page.unroute(API);
  await mockApi(page);
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
});

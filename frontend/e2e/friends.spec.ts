import { expect, test, type Page } from "@playwright/test";
import type { Me, PlanCard, PlanView, SavedPosting } from "../src/lib/types";
import { signIn } from "./login";

// 친구는 화면에 든 예시 데이터고, 내 공고와 일정만 API 응답을 흉내 낸다
const API = "http://localhost:8000/api/**";

const saved = (id: string, title: string, rejected = false): SavedPosting => ({
  posting: {
    id,
    title,
    type: "intern",
    org: "회사",
    deadline: null,
    tags: [],
    url: null,
    apply_url: null,
    source: "테스트",
    details: {},
    custom: false,
  },
  saved_at: "2026-12-23",
  source_text: null,
  analysis: null,
  rejected,
  stages: [],
  passed: false,
});
const card = (id: string, title: string, over: Partial<PlanCard> = {}): PlanCard => ({
  id,
  title,
  kind: "study",
  hours: 8,
  steps: [],
  status: "todo",
  sources: [],
  exam_id: null,
  posting_ids: ["p2"],
  start: null,
  due: null,
  saved_hours: 0,
  exam: null,
  reuse: null,
  common_for: [],
  transferred: false,
  ...over,
});

/** cards가 null이면 일정 API가 실패한다 */
async function mockApi(page: Page, postings: SavedPosting[], cards: PlanCard[] | null = []) {
  const me: Me = { spec: null, saved: postings, storage: "supabase" };
  const plan: PlanView = { cards: cards ?? [], focus: [], warnings: [], saved_hours: 0, needs_sync: false, lines: [], prices: [], budget: { daily_hours: 4, until: null, available: null, needed: 0, balance: null } };
  await signIn(page);
  await page.route(API, (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ headers, json: me });
    if (path === "/api/postings") return route.fulfill({ headers, json: { postings: [], sources: [] } });
    if (path === "/api/plan" && cards) return route.fulfill({ headers, json: plan });
    return route.abort();
  });
}

test("메뉴에는 없지만 담은 공고가 없어도 주소로 들어가 친구 3명을 볼 수 있다", async ({ page }) => {
  await mockApi(page, []);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "일정", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "친구", exact: true })).toHaveCount(0);
  await page.goto("/friends");

  await expect(page.getByRole("heading", { level: 1, name: "친구" })).toBeVisible();
  await expect(page.getByText("예시 데이터", { exact: true })).toBeVisible();
  const friends = page.getByRole("region", { name: "친구들의 준비" });
  await expect(friends.getByRole("heading", { level: 3 })).toHaveText(["하린", "도윤", "서우"]);
  await expect(friends).toContainText("희망 직무: 백엔드 개발자");
  await expect(friends).toContainText("A사 서버 개발 인턴");
  await expect(friends).toContainText("Docker로 배포해 보기");
  await expect(page.getByRole("region", { name: "나와 겹치는 준비" })).toContainText("공고를 담으면");
  await expect(friends.getByText("나와 같은 공고")).toHaveCount(0);
});

test("불합격을 뺀 첫 공고와, 끝내지 않은 공부 카드만 친구와 겹쳐 보여 준다", async ({ page }) => {
  await mockApi(
    page,
    [saved("p1", "불합격한 공고", true), saved("p2", "서버 인턴"), saved("p3", "나중 공고")],
    [
      card("c1", "Docker 익히기"),
      card("c2", "SQL 연습"),
      card("c3", "React 복습", { status: "done" }),
      card("c4", "AWS 자격증", { kind: "cert" }),
      card("c5", "Kotlin 익히기"),
    ],
  );
  await page.goto("/friends");

  const same = page.getByRole("region", { name: "같은 공고를 준비하는 친구" });
  await expect(same).toContainText("서버 인턴");
  await expect(same).toContainText("하린 님도 준비하고 있어요.");
  await expect(page.getByText("나와 같은 공고")).toHaveCount(1);

  const together = page.getByRole("region", { name: "같이 준비하기 좋은 것" });
  await expect(together.getByRole("heading", { level: 3 })).toHaveText(["Docker 익히기", "SQL 연습"]);
  await expect(together).toContainText("하린 님이 이번 주에 하고 있어요.");
  await expect(together).toContainText("서우 님은 6시간 만에 끝냈어요.");
});

test("겹치는 공부가 없거나 일정을 못 불러오면 알려 준다", async ({ page }) => {
  await mockApi(page, [saved("p2", "서버 인턴")], [card("c5", "Kotlin 익히기")]);
  await page.goto("/friends");
  const together = page.getByRole("region", { name: "같이 준비하기 좋은 것" });
  await expect(together).toContainText("지금은 친구와 겹치는 공부가 없어요.");

  await page.unroute(API);
  await mockApi(page, [saved("p2", "서버 인턴")], null);
  await page.reload();
  await expect(together.getByRole("alert")).toContainText("내 일정을 불러오지 못해");
});

for (const width of [375, 640, 1440]) {
  test(`${width}px에서 메뉴와 화면이 가로로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const many = Array.from({ length: 12 }, (_, i) => saved(`p${i}`, `공고 ${i}`)); // 메뉴의 개수가 두 자리일 때
    await mockApi(page, many, [card("c1", "Docker 익히기")]);
    await page.goto("/friends");
    await expect(page.getByRole("link", { name: "담은 공고 12" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Docker 익히기" })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "주 메뉴" });
    await expect(nav.getByRole("link")).toHaveCount(5);
    const [navBox, logoBox, barBox] = await Promise.all([
      nav.boundingBox(),
      page.getByRole("link", { name: "개취뽀" }).boundingBox(),
      nav.locator("..").boundingBox(),
    ]);
    // 좁은 화면에서는 메뉴가 로고 아래 줄로 내려간다
    if (navBox!.y < logoBox!.y + logoBox!.height) expect(navBox!.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
    expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(barBox!.x + barBox!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

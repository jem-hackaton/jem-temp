import { expect, test, type Page } from "@playwright/test";
import type { Me, SavedPosting } from "../src/lib/types";
import { signIn } from "./login";

// 친구는 화면에 든 예시 데이터고, 메뉴에 나오는 내 공고 수만 API 응답을 흉내 낸다
const API = "http://localhost:8000/api/**";

const saved = (id: string, title: string): SavedPosting => ({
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
  stages: [{ name: "서류", result: null }, { name: "면접", result: null }],
  rejected: false,
  passed: false,
  record: null,
});

async function mockApi(page: Page, postings: SavedPosting[]) {
  const me: Me = { spec: null, saved: postings, storage: "supabase" };
  await signIn(page);
  await page.route(API, (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me") return route.fulfill({ headers, json: me });
    if (path === "/api/postings") return route.fulfill({ headers, json: { postings: [], sources: [] } });
    return route.abort();
  });
}

test("메뉴에는 없지만 주소로 들어가면 친구 목록이 보이고, 누르면 세부사항이 펼쳐진다", async ({ page }) => {
  await mockApi(page, []);
  await page.goto("/postings");
  await expect(page.getByRole("link", { name: "일정 관리", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "친구", exact: true })).toHaveCount(0);
  await page.goto("/friends");

  await expect(page.getByRole("heading", { level: 1, name: "친구" })).toBeVisible();
  await expect(page.getByText("예시 데이터", { exact: true })).toBeVisible();
  for (const name of ["하린", "도윤", "서우"]) await expect(page.getByText(name, { exact: true })).toBeVisible();
  const posting = page.getByText("A사 서버 개발 인턴");
  await expect(posting).toBeHidden();

  await page.getByText("하린", { exact: true }).click();
  await expect(posting).toBeVisible();
  await expect(page.getByText("D-6", { exact: true })).toBeVisible();
  await expect(page.getByText("Docker로 배포해 보기")).toBeVisible();
  await expect(page.getByText("할 일 4, 진행 중 2, 완료 5")).toBeVisible();
  await expect(page.getByText("C사 웹 프론트엔드 신입")).toBeHidden();

  await page.getByText("하린", { exact: true }).click();
  await expect(posting).toBeHidden();
});

for (const width of [375, 640, 768, 1024, 1440]) {
  test(`${width}px에서 메뉴와 화면이 가로로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const many = Array.from({ length: 12 }, (_, i) => saved(`p${i}`, `공고 ${i}`)); // 메뉴의 개수가 두 자리일 때
    await mockApi(page, many);
    await page.goto("/friends");
    await expect(page.getByRole("link", { name: "담은 공고 12" })).toBeVisible();
    await page.getByText("하린", { exact: true }).click();
    await expect(page.getByText("A사 서버 개발 인턴")).toBeVisible();

    const nav = page.getByRole("navigation", { name: "주 메뉴" });
    await expect(nav.getByRole("link")).toHaveCount(6);
    await nav.getByRole("link", { name: "AI 면접" }).click({ trial: true }); // 밀어서 마지막 메뉴까지 누를 수 있다
    const [navBox, logoBox, barBox] = await Promise.all([
      nav.boundingBox(),
      page.getByRole("link", { name: "취뽀챌린저" }).boundingBox(),
      nav.locator("..").boundingBox(),
    ]);
    // 좁은 화면에서는 메뉴가 로고 아래 줄로 내려간다
    if (navBox!.y < logoBox!.y + logoBox!.height) expect(navBox!.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
    expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(barBox!.x + barBox!.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

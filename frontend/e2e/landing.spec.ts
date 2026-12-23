import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) =>
  page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings: [], sources: [] } }),
  ),
);

test("겹치는 준비를 합치는 과정을 보여 주고 다시 볼 수 있다", async ({ page }) => {
  await page.goto("/");
  const story = page.getByRole("region", { name: "한 번에 준비하기" });
  await story.scrollIntoViewIfNeeded();
  await story.getByRole("button", { name: "다시 보기" }).click();
  await expect(story.getByText("28시간을 아껴요", { exact: true })).toBeVisible({ timeout: 15_000 });
});

test("가로로 눕힌 휴대폰처럼 낮은 화면에서도 합치는 과정이 끝까지 나온다", async ({ page }) => {
  await page.setViewportSize({ width: 812, height: 375 });
  await page.goto("/");
  await page.getByText("Docker 익히기").last().scrollIntoViewIfNeeded();
  await expect(page.getByText("28시간을 아껴요", { exact: true })).toHaveCSS("opacity", "1", { timeout: 15_000 });
});

test("상황을 고르면 그에 맞는 대화가 나오고, 방향 키로도 옮긴다", async ({ page }) => {
  await page.goto("/");
  const help = page.getByRole("region", { name: "상황별 도움" });
  const tab = (name: string) => help.getByRole("tab", { name });
  await tab("자소서 쓰기").click();
  await expect(help.getByRole("tabpanel")).toContainText("초안은 썼는데");
  await tab("자소서 쓰기").press("ArrowRight");
  await expect(tab("취업 시뮬레이션")).toBeFocused();
  await expect(tab("취업 시뮬레이션")).toHaveAttribute("aria-selected", "true");
  await expect(help.getByRole("tabpanel")).toContainText("내가 붙을 수 있을까?");
});

test("첫 버튼이 지나가면 따라다니는 시작하기가 나오고, 마지막 버튼에서는 사라진다", async ({ page }) => {
  await page.goto("/");
  const start = page.getByRole("button", { name: "시작하기" });
  await expect(start).toHaveCount(2); // 첫 장과 마지막 장
  await page.getByRole("region", { name: "상황별 도움" }).scrollIntoViewIfNeeded();
  await expect(start).toHaveCount(3);
  await page.getByRole("region", { name: "시작하기" }).getByRole("button", { name: "시작하기" }).scrollIntoViewIfNeeded();
  await expect(start).toHaveCount(2);
});

test("움직임을 줄여도 모든 내용이 보이고 좁은 화면에서 넘치지 않는다", async ({ page }) => {
  const mismatches: string[] = []; // 서버가 그린 화면과 달라지면 React가 콘솔에 남긴다
  page.on("console", (m) => /hydrat/i.test(m.text()) && mismatches.push(m.text()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    for (const name of ["소개", "한 번에 준비하기", "상황별 도움", "작은 기능", "안심하고 쓰기", "자주 묻는 질문", "시작하기"])
      await expect(page.getByRole("region", { name, exact: true })).toBeVisible();
    await page.getByText("28시간을 아껴요", { exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByText("28시간을 아껴요", { exact: true })).toHaveCSS("opacity", "1");
    await page.getByText("로그인하지 않아도 볼 수 있나요?").click();
    await expect(page.getByRole("region", { name: "자주 묻는 질문" }).getByRole("link")).toHaveAttribute("href", "/postings");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(mismatches).toEqual([]);
});

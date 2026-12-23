import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) =>
  page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings: [], sources: [] } }),
  ),
);

test("소개를 아래로 스크롤하면 화면이 고정된 채 도와주는 것이 옆으로 지나간다", async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const journey = page.getByRole("region", { name: "할 수 있는 일" });
    const [first, last] = [journey.getByRole("heading", { name: "공고 찾기", exact: true }), journey.getByRole("heading", { name: "AI 면접" })];
    await expect(last).not.toBeInViewport();

    const scrollTo = (part: number) =>
      journey.evaluate((s: HTMLElement, p) => window.scrollTo(0, s.getBoundingClientRect().top + scrollY + (s.offsetHeight - innerHeight) * p), part);
    await scrollTo(1);
    await expect(last).toBeInViewport();
    await expect(first).not.toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  }
});

test("오른쪽 점을 누르면 그 장으로 간다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const dots = page.getByRole("navigation", { name: "소개 화면 넘기기" });
  for (const name of ["할 수 있는 일", "한 번에 준비하기", "모집 중인 공고", "소개"]) {
    const dot = dots.getByRole("button", { name, exact: true });
    await dot.click();
    await expect(dot).toHaveAttribute("aria-current", "true");
  }
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test("움직임을 줄이도록 설정하면 도와주는 것을 아래로 차례로 보여 준다", async ({ page }) => {
  const mismatches: string[] = []; // 서버가 그린 화면과 달라지면 React가 콘솔에 남긴다
  page.on("console", (m) => /hydrat/i.test(m.text()) && mismatches.push(m.text()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const journey = page.getByRole("region", { name: "할 수 있는 일" });
  for (const name of ["공고 찾기", "일정 관리", "공부와 자격증", "자소서 쓰기", "취업 시뮬레이션", "AI 면접"]) {
    const title = journey.getByRole("heading", { name, exact: true });
    await title.scrollIntoViewIfNeeded();
    await expect(title).toBeInViewport();
  }

  // 카드 합치기는 움직임 없이 끝난 모습을 바로 보여 준다
  await page.getByRole("button", { name: "한 번에 준비하기" }).click();
  await expect(page.getByText("28시간을 아껴요", { exact: true })).toHaveCSS("opacity", "1");
  expect(mismatches).toEqual([]);
});

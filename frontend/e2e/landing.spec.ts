import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) =>
  page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings: [], sources: [] } }),
  ),
);

test("소개 화면은 바퀴를 한 번 굴리면 한 장씩 넘어간다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const dots = page.getByRole("navigation", { name: "소개 화면 넘기기" });
  await expect(dots.getByRole("button", { name: "소개", exact: true })).toHaveAttribute("aria-current", "true");

  await page.mouse.move(700, 450);
  await expect(async () => {
    await page.mouse.wheel(0, 100); // 화면이 준비되기 전의 바퀴는 무시될 수 있다
    await expect(dots.getByRole("button", { name: "한 번에 준비하기" })).toHaveAttribute("aria-current", "true", { timeout: 1500 });
  }).toPass();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(900);

  await page.keyboard.press("End");
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(2700);
  await dots.getByRole("button", { name: "소개", exact: true }).click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test("움직임을 줄이도록 설정하면 보통 스크롤로 움직인다", async ({ page }) => {
  const mismatches: string[] = []; // 서버가 그린 화면과 달라지면 React가 콘솔에 남긴다
  page.on("console", (m) => /hydrat/i.test(m.text()) && mismatches.push(m.text()));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(100);

  // 카드 합치기는 움직임 없이 끝난 모습을 바로 보여 준다
  await page.getByRole("button", { name: "한 번에 준비하기" }).click();
  await expect(page.getByText("28시간을 아껴요", { exact: true })).toHaveCSS("opacity", "1");
  expect(mismatches).toEqual([]);
});

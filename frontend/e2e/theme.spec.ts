import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) =>
  page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings: [], sources: [] } }),
  ),
);

for (const [scheme, first, second] of [
  ["light", "다크모드로 바꾸기", "화이트모드로 바꾸기"],
  ["dark", "화이트모드로 바꾸기", "다크모드로 바꾸기"],
] as const)
  test(`처음에는 기기 설정(${scheme})을 따르고, 바꾸면 새로 열어도 유지한다`, async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && /hydrat|script/i.test(m.text()) && errors.push(m.text()));
    await page.setViewportSize({ width: 375, height: 800 });
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/postings");
    const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const before = await background();

    await page.getByRole("button", { name: first }).click();
    await expect(page.getByRole("button", { name: second })).toBeVisible();
    const after = await background();
    expect(after).not.toBe(before);

    await page.reload();
    await expect(page.getByRole("button", { name: second })).toBeVisible();
    expect(await background()).toBe(after);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

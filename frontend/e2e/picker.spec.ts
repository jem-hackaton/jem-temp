import { expect, test } from "@playwright/test";
import type { Me, SavedPosting } from "../src/lib/types";
import { deadline, mockApi, posting, SPEC } from "./board-mock";

const saved = (id: string, title: string, days: number, score: number | null, rejected = false): SavedPosting => ({
  posting: posting(id, title, { deadline: deadline(days) }),
  saved_at: "2026-12-23", source_text: null, stages: [{ name: "서류", result: rejected ? "rejected" : null }], rejected, passed: false, record: null,
  analysis: score === null ? null : { summary: "", basis: "original", score, stale: false, essay_questions: [], schedule: [], requirements: [] },
});
const me: Me = {
  spec: SPEC,
  storage: "supabase",
  saved: [saved("a", "마감된 공고", -1, 99), saved("b", "분석 전 공고", 20, null), saved("c", "불합격 공고", 20, 95, true), saved("d", "낮은 점수", 20, 40), saved("e", "높은 점수", 20, 80), saved("f", "급한 공고", 2, 10)],
};

for (const [path, action] of [["/committee", "심사받기"], ["/interview", "면접 보기"]]) {
  test(`${path}에서 담은 공고를 카드로 보여 주고 줄을 누르면 고른다`, async ({ page }) => {
    await mockApi(page);
    await page.route("**/api/me", (r) => r.fulfill({ json: me, headers: { "access-control-allow-origin": "*" } }));
    await page.goto(path);
    // 급한 공고, 점수 높은 순, 분석 전, 끝난 공고 순서
    await expect(page.locator("main li h3")).toHaveText(["급한 공고", "높은 점수", "낮은 점수", "분석 전 공고", "마감된 공고", "불합격 공고"]);
    await expect(page.getByRole("listitem").filter({ hasText: "분석 전 공고" }).getByText("분석 전", { exact: true })).toBeVisible();
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath(`${width}.png`), fullPage: true, animations: "disabled" });
    }
    // 제목이 아닌 점수를 눌러도 들어간다
    await page.getByRole("listitem").filter({ hasText: "높은 점수" }).click({ position: { x: 40, y: 40 } });
    await expect(page).toHaveURL(new RegExp(`${path}\\?posting=e$`));
    await page.goBack();
    await expect(page.getByRole("link", { name: `급한 공고 ${action}` })).toBeVisible();
  });
}

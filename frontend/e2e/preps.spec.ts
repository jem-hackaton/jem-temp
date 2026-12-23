import { expect, test, type Page } from "@playwright/test";
import type { Me, PlanCard, Posting, SavedPosting } from "../src/lib/types";
import { signIn } from "./login";

const API = "http://localhost:8000/api/**";
const posting = (id: string, title: string, tags: string[], details: Record<string, string> = {}): Posting => ({
  id, title, tags, details, type: "job", org: `회사${id}`, deadline: null, url: null, apply_url: null, source: "테스트", custom: false,
});
const POSTINGS = [
  posting("1", "담은 채용", ["Docker", "SQL"]),
  posting("2", "도커 채용", ["도커"]),
  posting("3", "분석 채용", ["SQL"], { "전형": "서류, 코딩 테스트, 면접" }),
  posting("4", "디자인 채용", ["Figma"]),
];
const card = (id: string, title: string, over: Partial<PlanCard>): PlanCard => ({
  id, title, kind: "study", hours: 8, steps: [], status: "done", sources: [], exam_id: null, recommended: false, posting_ids: ["1"], start: null, due: null,
  saved_hours: 0, exam: null, reuse: null, common_for: [], transferred: false, ...over,
});

async function mock(page: Page, calls: string[]) {
  const saved: SavedPosting = { posting: POSTINGS[0], saved_at: "2026-12-23", source_text: null, analysis: null, stages: [{ name: "서류", result: null }, { name: "면접", result: null }], rejected: false, passed: false, record: null };
  const me: Me = { spec: null, saved: [saved], storage: "supabase" };
  const cards = [card("c1", "Docker 익히기", {}), card("common:essay", "자소서 공통 문항 쓰기", { kind: "essay", common_for: ["1"] })];
  await signIn(page);
  await page.route(API, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    calls.push(`${req.method()} ${path}`);
    const body = path === "/api/me" ? me : path === "/api/plan" ? { cards, focus: [], today: [], warnings: [], saved_hours: 0, needs_sync: true, lines: [] } : { postings: POSTINGS, sources: [] };
    return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });
  });
}

test("공고 목록에서 이미 해둔 준비와 담은 공고와 겹치는 준비를 짚는다", async ({ page }) => {
  const calls: string[] = [];
  await mock(page, calls);
  await page.goto("/postings");
  const row = (title: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(row("도커 채용")).toContainText("이미 해둔 준비: Docker"); // 도커와 Docker는 같은 준비
  await expect(row("분석 채용")).toContainText("담은 공고와 겹치는 준비: SQL");
  await expect(row("디자인 채용")).not.toContainText("준비");
  expect(calls).not.toContain("POST /api/plan/sync"); // 목록을 보는 것만으로 LLM을 부르지 않는다

  // 상세 내용이 없는 공고는 모달에서 비슷한 공고를 보여 주고, 누르면 그 공고로 바뀐다
  await page.getByRole("button", { name: "도커 채용", exact: true }).click();
  const similar = page.getByRole("dialog", { name: "도커 채용" }).getByRole("region", { name: "비슷한 공고" });
  await expect(similar.getByRole("listitem")).toHaveCount(1); // 겹치는 것이 없는 공고는 채우지 않는다
  await expect(similar).toContainText("겹치는 준비: Docker");
  await similar.getByRole("button", { name: "담은 채용", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "담은 채용" })).toBeVisible();
  await page.keyboard.press("ArrowRight"); // 누른 버튼이 사라져도 키보드로 계속 넘길 수 있다
  await expect(page.getByRole("dialog", { name: "도커 채용" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "분석 채용" }).getByRole("region", { name: "비슷한 공고" })).toHaveCount(0); // 상세 내용이 있다
  await page.keyboard.press("Escape");

  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

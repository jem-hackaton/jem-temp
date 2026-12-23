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
  id, title, kind: "study", hours: 8, steps: [], status: "done", sources: [], exam_id: null, posting_ids: ["1"], start: null, due: null,
  saved_hours: 0, exam: null, reuse: null, common_for: [], transferred: false, ...over,
});

async function mock(page: Page, calls: string[]) {
  const saved: SavedPosting = { posting: POSTINGS[0], saved_at: "2026-12-23", source_text: null, analysis: null, rejected: false, passed: false };
  const me: Me = { spec: null, saved: [saved], storage: "supabase" };
  const cards = [card("c1", "Docker 익히기", {}), card("common:essay", "자소서 공통 문항 쓰기", { kind: "essay", common_for: ["1"] })];
  await signIn(page);
  await page.route(API, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    calls.push(`${req.method()} ${path}`);
    const body = path === "/api/me" ? me : path === "/api/plan" ? { cards, focus: [], warnings: [], saved_hours: 0, needs_sync: true, lines: [] } : { postings: POSTINGS, sources: [] };
    return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(body) });
  });
}

test("전체 공고 그래프에서 끝낸 준비와 겹치는 준비를 짚고, 준비를 누르면 그 공고만 보인다", async ({ page }) => {
  const calls: string[] = [];
  await mock(page, calls);
  await page.goto("/postings");
  const row = (title: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(row("도커 채용")).toContainText("이미 해둔 준비: Docker"); // 도커와 Docker는 같은 준비
  await expect(row("분석 채용")).toContainText("담은 공고와 겹치는 준비: SQL");
  await expect(row("디자인 채용")).not.toContainText("준비");
  await expect(page.getByText("다른 공고 3개를 준비할 때 다시 쓸 수 있어요.", { exact: false })).toBeVisible();

  const graph = page.getByRole("group", { name: "전체 공고 그래프" });
  await expect(graph.getByRole("button", { name: "담은 공고 회사1" })).toBeVisible();
  await expect(graph.getByRole("button", { name: "코딩테스트 공고 1개" })).toBeVisible();
  await graph.getByRole("button", { name: "Docker 공고 2개" }).getByText("Docker").click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["담은 채용", "도커 채용"]);
  await graph.getByRole("button", { name: "담은 공고 회사1" }).press("Enter");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["담은 채용"]);
  await page.getByRole("button", { name: "전체 보기" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(4);
  expect(calls).not.toContain("POST /api/plan/sync"); // 목록을 보는 것만으로 LLM을 부르지 않는다

  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(graph).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

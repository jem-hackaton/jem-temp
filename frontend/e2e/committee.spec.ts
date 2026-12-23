import { expect, test } from "@playwright/test";
import demo from "../src/lib/demo.json";
import type { Application, Effect, Ranked, Verdict } from "../src/lib/committee";
import type { Me } from "../src/lib/types";
import { signIn } from "./login";

// 공고 등록과 분석은 실제 백엔드(녹화본)를 쓰고, 위원회 응답만 테스트용 가짜 값이다. 서버 계산은 backend/tests/test_committee.py에서 확인한다
const API = "http://localhost:8000/api";
const application = (n: number): Application => ({
  background: "컴퓨터공학 4학년", skills: ["Java", `기술${n}`], projects: ["주문 API 개발"], experiences: [], certificates: [], essay: "글",
});
const ranking: Ranked[] = Array.from({ length: 31 }, (_, i) => ({
  number: i + 1, me: i === 17, application: application(i + 1), scores: { lead: 90 - i, hr: 90 - i, skeptic: 90 - i },
  reasons: { lead: "이유", hr: "이유", skeptic: "이유" }, average: 90 - i, rank: i + 1,
}));
const verdict: Verdict = {
  ranking,
  debate: (["skeptic", "lead", "hr", "skeptic"] as const).map((judge) => ({ judge, number: 18, text: "배포 경험이 보이지 않아요.", before: 75, after: 73 })),
};
const effect = (title: string, hours: number, rank: number): Effect => ({
  title, hours, kind: "study", rank_before: 18, rank, best: rank, worst: rank, score_change: 18 - rank, reason: "필수 요건을 채워요.",
});

test("모의 심사 → 순위와 토론 → 남은 준비의 효과 → 직접 적은 조건", async ({ page, request }) => {
  const me: Me = await (await request.get(`${API}/me`)).json();
  for (const s of me.saved) await request.delete(`${API}/saved/${s.posting.id}`);
  await request.put(`${API}/spec`, { data: demo.spec });
  await signIn(page);
  await page.route("**/committee/pool", (r) => r.fulfill({ json: ranking.slice(1).map((x) => x.application) }));
  await page.route("**/committee/judge", (r) => r.fulfill({ json: verdict }));
  let fail = true; // 재심사만 실패해도 앞 단계의 결과는 남아야 한다
  await page.route("**/committee/what-if", (r) => {
    if (fail) return r.fulfill({ status: 502, json: { detail: "AI 분석에 실패했어요." } });
    const custom = (r.request().postDataJSON() as { custom?: { title: string; hours: number } }).custom;
    return r.fulfill({ json: custom ? [effect(custom.title, custom.hours, 9)] : [effect("자격증 따기", 40, 18), effect("Docker 익히기", 8, 7)] });
  });

  await page.goto("/saved");
  await page.getByRole("button", { name: "공고 직접 등록" }).click();
  await page.getByRole("button", { name: demo.postings[0].label }).click();
  await page.getByRole("button", { name: "공고 등록", exact: true }).click();
  await page.getByRole("list", { name: "진행 중인 공고" }).getByRole("button").click();
  await page.getByRole("dialog").getByRole("link", { name: "모의 심사" }).click();
  await page.getByRole("button", { name: "모의 심사 시작" }).click();

  const result = page.getByRole("region", { name: "내 순위" });
  await expect(result).toContainText("31명 중 18위");
  await expect(result).toContainText("실제 합격률이 아니라");
  await expect(page.getByRole("region", { name: "전체 순위" }).getByRole("listitem")).toHaveCount(31);
  await expect(page.getByRole("region", { name: "심사위원 토론" }).getByText("배포 경험이").first()).toBeVisible();
  await expect(page.getByText("AI 분석에 실패했어요.")).toBeVisible();

  fail = false;
  await page.getByRole("button", { name: "남은 준비 시험하기" }).click();
  await expect(result).toContainText("Docker 익히기 8시간이면 7위까지");
  const effects = page.getByRole("region", { name: "무엇을 준비하면 순위가 오를까요?" });
  await expect(effects.getByText("18위 → 7위")).toBeVisible();
  await expect(effects.getByText("18위 그대로")).toBeVisible();
  await page.getByLabel("궁금한 조건").fill("Docker를 배웠다면?");
  await page.getByRole("button", { name: "다시 심사", exact: true }).click();
  await expect(effects.getByText("18위 → 9위")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("wide.png"), fullPage: true });

  // 새로 고쳐도 결과가 남고, 좁은 화면에서 가로로 넘치지 않는다
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(effects.getByText("18위 → 9위")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("narrow.png"), fullPage: true });
});

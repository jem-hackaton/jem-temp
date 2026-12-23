import { expect, test, type Page } from "@playwright/test";
import demo from "../src/lib/demo.json";
import type { Me, PlanView } from "../src/lib/types";
import { signIn } from "./login";

// API를 흉내 내지 않고 실제 백엔드를 쓴다. LLM 답은 녹화본(fixtures/e2e_cache)이고 저장은 메모리다
const API = "http://localhost:8000/api";
const DONE = ["자소서 공통", "면접 공통", "Docker"]; // backend/scripts/record_transfer_demo.py 와 같아야 한다

async function register(page: Page, label: string, total: number) {
  await page.goto("/saved");
  await page.getByRole("button", { name: "공고 직접 등록" }).click();
  await page.getByRole("button", { name: label }).click();
  await page.getByRole("button", { name: "공고 등록", exact: true }).click();
  await expect(page.getByRole("main").getByText(/^\d+점$/)).toHaveCount(total); // 새 공고까지 분석이 끝나야 한다
}

test("A사 등록 → 3개 완료 → B사 등록 → 재사용 적용 → 불합격 → 환승 → 남은 카드만 일정에", async ({ page, request }) => {
  test.setTimeout(90_000); // 등록, 완료, 환승까지 단계가 많다
  const plan = async (): Promise<PlanView> => (await request.get(`${API}/plan`)).json();
  const me: Me = await (await request.get(`${API}/me`)).json();
  for (const c of (await plan()).cards.filter((x) => x.status === "done"))
    await request.patch(`${API}/plan/cards/${encodeURIComponent(c.id)}`, { data: { status: "todo" } }); // 끝낸 공통 준비는 공고를 빼도 남는다
  for (const s of me.saved) await request.delete(`${API}/saved/${s.posting.id}`); // 다시 돌려도 처음부터
  await signIn(page);

  await request.delete(`${API}/spec/portfolio`); // 포트폴리오가 있으면 녹화본과 입력이 달라진다
  await page.goto("/spec");
  if (me.spec) await page.getByRole("button", { name: "수정하기" }).click();
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();

  await register(page, demo.postings[0].label, 1);
  await page.goto("/plan");
  const done = page.getByRole("region", { name: "완료", exact: true });
  await expect(page.getByRole("region", { name: "할 일", exact: true }).getByText("Docker").first()).toBeVisible();
  const first = (await plan()).cards.filter((c) => DONE.some((w) => c.title.includes(w)));
  expect(first).toHaveLength(3);
  await page.getByRole("button", { name: /더 보기/ }).click(); // 급하지 않은 카드는 접혀 있다
  for (const c of first) {
    await page.getByRole("button", { name: `${c.title} 시작` }).click();
    await page.getByRole("button", { name: `${c.title} 완료` }).click();
    await expect(done.getByRole("heading", { name: c.title })).toBeVisible();
  }

  // 화면은 저장보다 먼저 바뀌므로, 넘어가기 전에 저장을 기다린다
  await expect.poll(async () => (await plan()).cards.filter((c) => c.status === "done").length).toBe(3);

  // 일정에서 제안을 보고 적용한다. 적용하기 전에는 일정이 그대로다
  await register(page, demo.postings[1].label, 2);
  await page.goto("/plan");
  const offers = page.getByRole("region", { name: "재사용 제안" });
  await expect(offers.getByText("이미 완료", { exact: true })).toBeVisible();
  await expect(offers.getByText("보완 필요", { exact: true }).first()).toBeVisible();
  await expect(offers.getByText(/지원.*동기/)).toHaveCount(0);
  const before = await plan();
  const [a, b] = before.lines;
  const same = before.cards.filter((c) => c.reuse?.match === "same").length;
  const count = await offers.getByRole("button", { name: /재사용 적용/ }).count();
  for (let left = count; left > 0; left--) {
    await offers.getByRole("button", { name: /재사용 적용/ }).first().click();
    await expect(page.getByRole("button", { name: /재사용 적용/ })).toHaveCount(left - 1);
  }
  const n = b.remaining - same;

  // 메인은 담은 공고가 있어도 소개 화면이다
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("하나로 잇는 취업 준비");
  await page.getByRole("button", { name: "시작하기" }).first().click(); // 담은 공고가 있으면 일정으로 간다
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("link", { name: "지원 현황" })).toHaveCount(0);
  await page.getByRole("link", { name: /^담은 공고/ }).first().click();

  // 1차에 합격해야 2차 결과를 적을 수 있고, 단계를 더할 수 있다. 어느 단계든 떨어지면 그 회사는 불합격이다
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const rows = page.getByRole("list", { name: "담은 공고" }).getByRole("listitem");
  await rows.filter({ hasText: "누리페이" }).getByRole("button").click();
  await expect(button("누리페이 2차 면접 불합격")).toHaveCount(0);
  await button("누리페이 1차 서류 합격").click();
  await expect(page.getByText("2차 면접 결과 대기")).toBeVisible();
  await expect(page.getByLabel("지원 요약")).toHaveText("지원 1곳, 서류 합격 1곳, 면접 대기 1곳");
  await button("닫기").click();
  await page.getByRole("group", { name: "지원 상태" }).getByRole("button", { name: "결과 대기 1" }).click();
  await expect(page.getByRole("list", { name: "담은 공고" }).getByRole("heading")).toHaveCount(1);

  // 단계를 고치고 환승하는 것도 공고를 눌러 여는 창에서 한다
  await page.getByRole("list", { name: "담은 공고" }).getByRole("heading").getByRole("button").click();
  await button("누리페이 단계 고치기").click();
  await button("단계 추가").click();
  await page.getByLabel("누리페이 3차 이름").fill("임원 면접");
  await button("저장").click();
  await button("누리페이 2차 면접 합격").click();
  await button("누리페이 3차 임원 면접 불합격").click();
  await expect(page.getByText("3차 임원 면접 불합격").first()).toBeVisible();
  await expect(page.getByText(`다온커머스로 환승하면 준비 ${n}개 남음`)).toBeVisible();
  await page.getByRole("button", { name: "다온커머스로 환승하기" }).click();
  await expect(page.getByText("다온커머스로 환승했어요.", { exact: false })).toBeVisible();

  // 일정에는 B사의 남은 카드만 한 번씩 있고, 모두 마감일이 있다
  await page.getByRole("link", { name: "일정 보기" }).click();
  await page.getByRole("button", { name: /더 보기/ }).click();
  await expect(page.getByText("환승", { exact: true })).toHaveCount(n);
  const after = (await plan()).cards;
  const todo = after.filter((c) => c.status !== "done");
  expect(todo).toHaveLength(n);
  expect(todo.every((c) => c.transferred && c.due && c.posting_ids.join() === b.posting_id)).toBe(true);
  expect(new Set(after.map((c) => c.id)).size).toBe(after.length);
  expect(after.filter((c) => c.status === "done").map((c) => c.id).sort()).toEqual(first.map((c) => c.id).sort());
  expect(a.posting_id).not.toBe(b.posting_id);

  // 좁은 화면에서도 가로로 넘치지 않는다
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/saved");
  await page.getByRole("list", { name: "담은 공고" }).getByRole("heading").filter({ hasText: /누리페이|백엔드/ }).last().getByRole("button").click();
  await expect(page.getByText("다온커머스로 환승했어요.", { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

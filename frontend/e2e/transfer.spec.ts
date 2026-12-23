import { expect, test, type Page } from "@playwright/test";
import demo from "../src/lib/demo.json";
import type { Me, PlanView } from "../src/lib/types";
import { signIn } from "./login";

// API를 흉내 내지 않고 실제 백엔드를 쓴다. LLM 답은 녹화본(fixtures/e2e_cache)이고 저장은 메모리다
const API = "http://localhost:8000/api";
const DONE = ["기본 이력서", "자소서 공통", "Docker"]; // backend/scripts/record_transfer_demo.py 와 같아야 한다

async function register(page: Page, label: string) {
  await page.goto("/saved");
  await page.getByRole("button", { name: "공고 직접 등록" }).click();
  await page.getByRole("button", { name: label }).click();
  await page.getByRole("button", { name: "공고 등록", exact: true }).click();
  await expect(page.getByRole("button", { name: "다시 분석" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "분석하는 중" })).toHaveCount(0);
}

test("A사 등록 → 3개 완료 → B사 등록 → 재사용 적용 → 불합격 → 환승 → 남은 카드만 일정에", async ({ page, request }) => {
  test.setTimeout(90_000); // 등록, 완료, 환승까지 단계가 많다
  const plan = async (): Promise<PlanView> => (await request.get(`${API}/plan`)).json();
  const me: Me = await (await request.get(`${API}/me`)).json();
  for (const s of me.saved) await request.delete(`${API}/saved/${s.posting.id}`); // 다시 돌려도 처음부터
  await signIn(page);

  await page.goto("/spec");
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "항목별로 정리" }).click();
  await page.getByRole("button", { name: "스펙 저장" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();

  await register(page, demo.postings[0].label);
  await page.goto("/plan");
  const done = page.getByRole("region", { name: "완료", exact: true });
  await expect(page.getByRole("region", { name: "할 일", exact: true }).getByText("Docker").first()).toBeVisible();
  const first = (await plan()).cards.filter((c) => DONE.some((w) => c.title.includes(w)));
  expect(first).toHaveLength(3);
  for (const c of first) {
    await page.getByRole("button", { name: `${c.title} 시작` }).click();
    await page.getByRole("button", { name: `${c.title} 완료` }).click();
    await expect(done.getByRole("heading", { name: c.title })).toBeVisible();
  }

  // 화면은 저장보다 먼저 바뀌므로, 넘어가기 전에 저장을 기다린다
  await expect.poll(async () => (await plan()).cards.filter((c) => c.status === "done").length).toBe(3);

  // 지원 현황에서 제안을 보고 적용한다. 적용하기 전에는 일정이 그대로다
  await register(page, demo.postings[1].label);
  await page.goto("/status");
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
  const map = page.getByRole("group", { name: "노선도" });
  await expect(map.getByText(`다온커머스까지 ${n}정거장`).filter({ visible: true })).toBeVisible();

  // 메인은 담은 공고가 있어도 소개 화면이다
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("취업 준비가 일정이 돼요");
  await page.getByRole("link", { name: "지원 현황", exact: true }).click();

  // 합격과 불합격은 하나만 켜진다
  const passed = page.getByRole("button", { name: "누리페이 합격", exact: true });
  await passed.click();
  await expect(passed).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "누리페이 불합격", exact: true }).click();
  await expect(passed).toHaveAttribute("aria-pressed", "false");
  await expect(map.getByText("누리페이 불합격").filter({ visible: true })).toBeVisible();
  await expect(page.getByText(`다온커머스로 환승하면 ${n}정거장`)).toBeVisible();
  await page.getByRole("button", { name: "다온커머스로 환승하기" }).click();
  await expect(page.getByText("다온커머스로 환승했어요.", { exact: false })).toBeVisible();

  // 일정에는 B사의 남은 카드만 한 번씩 있고, 모두 마감일이 있다
  await page.getByRole("link", { name: "일정 보기" }).click();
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
  await page.goto("/status");
  await expect(map).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

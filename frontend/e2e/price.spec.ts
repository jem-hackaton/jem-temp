import { expect, test } from "@playwright/test";
import demo from "../src/lib/demo.json";
import type { Me, PlanView } from "../src/lib/types";
import { signIn } from "./login";

// 실제 백엔드를 쓴다. 분석하지 않고 등록만 해서, 공고마다 정해진 카드만으로 가격이 매겨진다
const API = "http://localhost:8000/api";

test("공고 2개 담기 → 가격 → 공통 준비 완료 → 둘 다 할인 → 한 곳 불합격 → 남은 공고 가격", async ({ page, request }) => {
  test.setTimeout(90_000);
  const plan = async (): Promise<PlanView> => (await request.get(`${API}/plan`)).json();
  const me: Me = await (await request.get(`${API}/me`)).json();
  for (const c of (await plan()).cards.filter((x) => x.status === "done"))
    await request.patch(`${API}/plan/cards/${encodeURIComponent(c.id)}`, { data: { status: "todo" } });
  for (const s of me.saved) await request.delete(`${API}/saved/${s.posting.id}`);
  for (const p of demo.postings) await request.post(`${API}/saved/import`, { data: { text: p.text, url: null } });
  await signIn(page);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.setViewportSize({ width: 375, height: 800 });

  const row = (name: string) => page.getByRole("listitem").filter({ hasText: name });
  await page.goto("/saved");
  const before = (await plan()).prices[0].current;
  for (const name of ["누리페이", "다온커머스"]) await expect(row(name)).toContainText(`${before}시간 남음`);
  await row("누리페이").getByRole("heading").getByRole("button").click();
  await expect(page.getByRole("region", { name: "누리페이 예상 시간" }).getByText("자소서 공통 문항 쓰기")).toBeVisible();
  expect(await fits()).toBe(true);

  await page.goto("/plan");
  await page.getByRole("tab", { name: "시간 배분" }).click();
  const hours = page.getByRole("group", { name: "하루 준비 시간" });
  const budget = page.getByRole("region", { name: "내 시간 잔액" });
  await expect(budget).toContainText("1월 29일까지 152시간");
  await hours.getByRole("button", { name: "1시간", exact: true }).click();
  await expect(budget).toContainText("1월 29일까지 38시간");
  await hours.getByRole("button", { name: "4시간", exact: true }).click();
  await expect(budget).toContainText("1월 29일까지 152시간");
  await page.getByRole("tab", { name: "할 일" }).click();
  await expect(page.getByRole("heading", { name: "누리페이 지원서 제출하기" })).toBeVisible();
  await page.getByRole("button", { name: "자소서 공통 문항 쓰기 시작" }).click();
  await page.getByRole("button", { name: "자소서 공통 문항 쓰기 완료" }).click();
  await expect(page.getByText("공고 2개의 예상 시간이 줄었어요")).toBeVisible();
  const drops = page.getByRole("region", { name: "준비 시간 변경" });
  await expect(drops.getByRole("listitem")).toHaveCount(2);
  for (const i of [0, 1]) await expect(drops.getByRole("listitem").nth(i)).toContainText(`예상 ${before}시간 → ${before - 6}시간`);
  expect(await fits()).toBe(true);

  await page.goto("/saved");
  for (const name of ["누리페이", "다온커머스"]) await expect(row(name)).toContainText(`${before}시간 중 6시간 완료`);
  expect(await fits()).toBe(true);

  await page.getByRole("button", { name: "누리페이 1차 서류 불합격", exact: true }).click();
  await expect(page.getByText("1차 서류 불합격")).toBeVisible();
  await row("누리페이").getByRole("heading").getByRole("button").click();
  await expect(page.getByRole("list", { name: "남은 공고" })).toContainText(`이미 한 준비로 6시간 할인, 예상 ${before - 6}시간이면 지원 가능`);
  expect(await fits()).toBe(true);
});

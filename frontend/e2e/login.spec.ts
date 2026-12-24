import { expect, test, type Page } from "@playwright/test";
import type { Me, PlanView, Posting } from "../src/lib/types";
import { SESSION, signIn } from "./login";

// 우리 API와 Supabase Auth를 흉내 낸다. 실제 Google 계정은 쓰지 않는다
const API = "http://localhost:8000/api/**";
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*,authorization",
  "access-control-allow-methods": "GET,POST",
};
const POSTING: Posting = {
  id: "p1", type: "job", org: "회사", title: "서버 개발자", deadline: null, tags: [], url: null, apply_url: null, source: "테스트", details: {}, custom: false,
};

async function mock(page: Page, google = { cancel: false }, shared = false) {
  const tokens: (string | undefined)[] = []; // 사용자별 API에 보낸 Authorization
  const me: Me = { spec: null, saved: [], storage: "supabase" };
  const plan: PlanView = { cards: [], focus: [], today: [], warnings: [], saved_hours: 0, needs_sync: false, lines: [], prices: [], budget: { daily_hours: 4, until: null, available: null, needed: 0, balance: null } };
  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    if (path === "/api/postings")
      return route.fulfill({ headers: cors, json: { postings: [POSTING], sources: [] } });
    if (!req.headers().authorization && !shared) return route.fulfill({ status: 401, headers: cors, json: {} });
    tokens.push(req.headers().authorization);
    return route.fulfill({ headers: cors, json: path === "/api/plan" ? plan : path === "/api/insights" ? { levers: [], experiences: [], failures: [], patterns: [] } : me });
  });
  await page.route("https://e2e.supabase.co/auth/v1/**", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.endsWith("/authorize")) {
      expect(url.searchParams.get("provider")).toBe("google");
      expect(url.searchParams.get("scopes")).toBeNull(); // 캘린더 권한은 로그인할 때 받지 않는다
      const back = new URL(url.searchParams.get("redirect_to")!);
      if (google.cancel) back.searchParams.set("error", "access_denied");
      else back.searchParams.set("code", "e2e-code");
      return route.fulfill({ status: 302, headers: { location: back.href } });
    }
    if (url.pathname.endsWith("/token"))
      return route.fulfill({ headers: cors, json: { ...SESSION, expires_at: Math.floor(Date.now() / 1000) + 3600 } });
    return route.fulfill({ status: 204, headers: cors }); // logout
  });
  return tokens;
}

test("로그인하지 않으면 공고 목록만 보이고, 담기를 누르면 로그인한 뒤 돌아온다", async ({ page }) => {
  const tokens = await mock(page);
  await page.goto("/postings");
  await expect(page.getByRole("heading", { name: "서버 개발자" })).toBeVisible();
  for (const path of ["/saved", "/plan", "/spec", "/crew", "/agent", "/prepare", "/study"]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
  }
  expect(tokens).toEqual([]);

  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 개발자 담기" }).click();
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(page).toHaveURL(/\/postings$/); // 로그인 코드는 주소에서 지운다
  await expect.poll(() => tokens[0]).toBe("Bearer e2e-token");
});

test("보던 화면에서 로그인하고, 로그아웃하면 다시 막힌다", async ({ page }) => {
  await mock(page);
  await page.goto("/saved");
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect(page.getByText("아직 담은 공고가 없어요.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("아직 담은 공고가 없어요.")).toBeVisible();

  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
});

test("로그인을 취소하면 알려 주고, 다시 로그인할 수 있다", async ({ page }) => {
  const google = { cancel: true };
  await mock(page, google);
  await page.goto("/plan");
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect(page.getByRole("banner").getByRole("alert")).toContainText("Google 로그인을 끝내지 못했어요.");

  google.cancel = false;
  await page.getByRole("button", { name: "Google로 로그인" }).click();
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(page).toHaveURL(/\/plan$/);
});

test("375px에서 가로 스크롤이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await mock(page);
  await page.goto("/plan");
  await expect(page.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("소개 화면에서 시작하기를 누르면 바로 로그인하고 스펙 등록으로 이어진다", async ({ page }) => {
  await mock(page);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("하나로 잇는 취업 준비");
    await expect(page.getByRole("navigation", { name: "주 메뉴" })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.getByRole("button", { name: "시작하기" }).first().click();
  await expect(page).toHaveURL(/\/spec$/);
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "주 메뉴" })).toBeVisible();
});

test("공용 계정이 켜져 있으면 Google 로그인 없이 들어가고, 새로고침해도 이어진다", async ({ page }) => {
  const tokens = await mock(page, undefined, true);
  await page.goto("/");
  await page.getByRole("button", { name: "시작하기" }).first().click();
  await expect(page).toHaveURL(/\/spec$/);
  await page.reload();
  await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
  expect(tokens.every((t) => t === undefined)).toBe(true);
  await page.getByRole("button", { name: "로그아웃" }).click();
  await expect(page.getByRole("button", { name: "Google로 로그인" })).toBeVisible();
});

test("소개 화면에서 로그인을 취소하면 소개에 남고, 다시 시작할 수 있다", async ({ page }) => {
  const google = { cancel: true };
  await mock(page, google);
  await page.goto("/");
  await page.getByRole("button", { name: "시작하기" }).first().click();
  await expect(page.getByRole("banner").getByRole("alert")).toContainText("Google 로그인을 끝내지 못했어요.");

  google.cancel = false;
  await page.getByRole("button", { name: "시작하기" }).first().click();
  await expect(page).toHaveURL(/\/spec$/);
});

test("이미 로그인했으면 시작하기가 지금 할 일이 있는 화면으로 보낸다", async ({ page }) => {
  await signIn(page);
  await mock(page);
  const spec = { name: "김세종" };
  for (const [me, url] of [
    [{ spec: null, saved: [] }, /\/spec$/],
    [{ spec, saved: [] }, /\/postings$/],
    [{ spec, saved: [{ posting: POSTING }] }, /\/plan$/],
  ] as const) {
    await page.route("http://localhost:8000/api/me", (route) =>
      route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ headers: cors, json: { ...me, storage: "supabase" } }),
    );
    await page.goto("/");
    await expect(page.getByRole("button", { name: "로그아웃" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/); // 누르기 전에는 소개에 머문다
    await page.getByRole("button", { name: "시작하기" }).first().click();
    await expect(page).toHaveURL(url);
  }
});

import { expect, test, type Page } from "@playwright/test";
import type { Me, SavedPosting } from "../src/lib/types";
import { signIn } from "./login";

// 실제 백엔드(tests/e2e_app.py)에 두 사람이 따로 접속한다. e2e-mate는 준비 카드 하나를 가진 사람이다
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true }).click();

test("초대 링크로 크루에 들어오고, 준비를 끝내면 열차가 나아가고, 응원과 공개한 내용이 보인다", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const mate = await other.newPage();
  await signIn(mate, "e2e-mate");
  await mate.goto("/crew");
  await expect(mate.getByRole("heading", { level: 1, name: "함께 달릴 크루를 만나요" })).toBeVisible();
  await mate.getByRole("button", { name: /크루 만들기/ }).click();
  await mate.getByLabel("크루 이름").fill("새벽 열차");
  await mate.getByLabel("크루에서 쓸 내 이름").fill("하린");
  await mate.getByRole("button", { name: "크루 만들기", exact: true }).click();
  await expect(mate.getByRole("heading", { level: 1, name: "크루가 만들어졌어요" })).toBeVisible();
  await mate.getByRole("button", { name: "코드 복사" }).click();
  await expect.poll(() => mate.evaluate(() => navigator.clipboard.readText())).toMatch(/^[A-Z2-9]{6}$/);
  const code = await mate.evaluate(() => navigator.clipboard.readText());
  await mate.getByRole("button", { name: "초대 링크 복사" }).click();
  await expect.poll(() => mate.evaluate(() => navigator.clipboard.readText())).toContain(`/crew?invite=${code}`);
  const link = await mate.evaluate(() => navigator.clipboard.readText());
  const download = mate.waitForEvent("download");
  await mate.getByRole("button", { name: "승차권 저장" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  await mate.getByRole("button", { name: "크루로 들어가기" }).click();
  await expect(mate.getByRole("heading", { level: 1, name: "새벽 열차" })).toBeVisible();
  await expect.poll(() => mate.evaluate(() => window.scrollY)).toBe(0); // 이전 화면의 스크롤이 남아 제목이 메뉴에 가리지 않는다

  await signIn(page);
  await page.goto("/crew");
  await page.getByRole("button", { name: /크루 참여하기/ }).click();
  await page.getByLabel("초대 코드").fill(code.toLowerCase()); // 손으로 친 코드
  await page.getByRole("button", { name: "초대 확인하기" }).click();
  await expect(page.getByText("함께하는 사람: 하린")).toBeVisible();
  await page.goto(link);
  await expect(page.getByText("함께하는 사람: 하린")).toBeVisible();
  await page.getByLabel("크루에서 쓸 내 이름").fill("도윤");
  await page.getByRole("button", { name: "크루 참여하기", exact: true }).click();
  await expect(page).toHaveURL(/\/crew$/);
  await expect(page.getByRole("heading", { name: "준비를 하나 끝내면 열차가 출발해요" })).toBeVisible();

  // 하린이 준비를 끝내면, 도윤이 새로 고치지 않아도 열차가 나아간다
  const done = await mate.request.patch("http://localhost:8000/api/plan/cards/mate-docker", {
    headers: { Authorization: "Bearer e2e-mate" },
    data: { status: "done" },
  });
  expect(done.ok()).toBe(true);
  await expect(page.getByText("방금 열차가 12시간 나아갔어요")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "다음 역까지 8시간 남았어요" })).toBeVisible();

  // 처음에는 진행률만 보인다
  await expect(page.getByText("하린님이 공부 하나를 끝냈어요")).toBeVisible();
  await tab(page, "크루원");
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await expect(page.getByText("비공개예요.")).toHaveCount(3);
  await tab(page, "크루");

  await page.getByRole("button", { name: "하린님 응원하기" }).click();
  await expect(page.getByRole("button", { name: "하린님 응원하기" })).toHaveAttribute("aria-pressed", "true");
  await expect(mate.getByText("도윤님이 응원했어요")).toBeVisible({ timeout: 15_000 });

  // 하린이 켠 것만 공개된다
  await tab(mate, "설정");
  await mate.getByLabel("지원 중인 공고와 준비 이름").check();
  await expect(mate.getByLabel("스펙")).toBeEnabled();
  await mate.getByLabel("스펙").check();
  await expect(mate.getByLabel("예시 가온 서버 개발 인턴")).toBeEnabled();
  await mate.getByLabel("예시 가온 서버 개발 인턴").check();
  await expect(mate.getByLabel("예시 가온 서버 개발 인턴")).toBeChecked();
  await expect(page.getByText("하린님이 ‘Docker로 배포해 보기’ 준비를 끝냈어요")).toBeVisible({ timeout: 15_000 });
  await tab(page, "크루원");
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await expect(page.getByText("기술: Python")).toBeVisible();
  await expect(page.getByText("배포를 직접 해 보며 서버에 관심이 생겼습니다.")).toBeVisible();
  await expect(page.getByText("실명비공개")).toHaveCount(0);

  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "새벽 열차" })).toBeVisible();
    await tab(page, "크루원");
    await page.getByRole("button", { name: /^하린 준비/ }).click();
    await expect(page.getByText("기술: Python")).toBeVisible();
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await noOverflow(page)).toBe(true);
      if (process.env.SHOTS) {
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${process.env.SHOTS}/crew-${theme}-${width}.png`, fullPage: true });
      }
    }
  }

  // 서버를 함께 쓰는 다른 테스트에 남지 않게 나간다
  for (const p of [page, mate]) {
    await tab(p, "설정");
    await p.getByRole("button", { name: "크루 나가기" }).click();
    await p.getByRole("button", { name: "나가기", exact: true }).click();
    await expect(p.getByRole("button", { name: /크루 만들기/ })).toBeVisible();
  }
  await other.close();
});

test("없는 초대 링크면 알려 주고 새 크루를 만들 수 있다", async ({ page }) => {
  await signIn(page);
  await page.goto("/crew?invite=wrong");
  await expect(page.getByText("초대 코드가 맞지 않거나 없어진 크루예요.")).toBeVisible();
  await page.getByRole("button", { name: "새 크루 만들기" }).click();
  await expect(page.getByLabel("크루 이름")).toBeVisible();
});

test("5명이 다 차면 초대 영역을 숨긴다", async ({ page }) => {
  let count = 4;
  await signIn(page);
  await page.route("http://localhost:8000/api/crew", (route) =>
    route.request().method() === "OPTIONS"
      ? route.fallback()
      : route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: {
            name: "새벽 열차", code: "K7M2QP", hours: 0, station_hours: 10, news: [],
            share: { progress: true, postings: false, spec: false, essays: [] },
            members: Array.from({ length: count }, (_, i) => ({ id: `${i}`, name: `크루원${i}`, me: i === 0, progress: null })),
          },
        }),
  );
  await page.goto("/crew");
  await expect(page.getByRole("button", { name: "코드 복사" })).toBeVisible();
  count = 5;
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "새벽 열차" })).toBeVisible();
  await expect(page.getByRole("button", { name: "코드 복사" })).toHaveCount(0);
});

const saved = (id: string): SavedPosting => ({
  posting: { id, title: `공고 ${id}`, type: "intern", org: "회사", deadline: null, tags: [], url: null, apply_url: null, source: "테스트", details: {}, custom: false },
  saved_at: "2026-12-23",
  source_text: null,
  analysis: null,
  stages: [{ name: "서류", result: null }, { name: "면접", result: null }],
  rejected: false,
  passed: false,
  record: null,
});

for (const width of [375, 640, 768, 1024, 1440]) {
  test(`${width}px에서 메뉴와 화면이 가로로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const me: Me = { spec: null, saved: Array.from({ length: 12 }, (_, i) => saved(`p${i}`)), storage: "supabase" }; // 메뉴의 개수가 두 자리일 때
    await signIn(page);
    await page.route("http://localhost:8000/api/me", (route) =>
      route.request().method() === "OPTIONS"
        ? route.fallback()
        : route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: me }),
    );
    await page.goto("/crew");
    await expect(page.getByRole("link", { name: "담은 공고 12" })).toBeVisible();
    await expect(page.getByRole("button", { name: /크루 만들기/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /크루 참여하기/ })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "주 메뉴" });
    await expect(nav.getByRole("link")).toHaveCount(7);
    await nav.getByRole("link", { name: "크루" }).click({ trial: true }); // 밀어서 마지막 메뉴까지 누를 수 있다
    const [navBox, logoBox, barBox] = await Promise.all([
      nav.boundingBox(),
      page.getByRole("link", { name: "취뽀챌린저" }).boundingBox(),
      nav.locator("..").boundingBox(),
    ]);
    // 좁은 화면에서는 메뉴가 로고 아래 줄로 내려간다
    if (navBox!.y < logoBox!.y + logoBox!.height) expect(navBox!.x).toBeGreaterThanOrEqual(logoBox!.x + logoBox!.width);
    expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(barBox!.x + barBox!.width);
    expect(await noOverflow(page)).toBe(true);
  });
}

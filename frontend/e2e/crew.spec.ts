import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./login";

// 실제 백엔드(tests/e2e_app.py)에 두 사람이 따로 접속한다. e2e-mate는 준비 카드 하나를 가진 사람이다
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test("초대 링크로 크루에 들어오고, 준비를 끝내면 열차가 나아가고, 응원과 공개한 내용이 보인다", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const other = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  const mate = await other.newPage();
  await signIn(mate, "e2e-mate");
  await mate.goto("/crew");
  await mate.getByLabel("크루 이름").fill("새벽 열차");
  await mate.getByLabel("크루에서 쓸 내 이름").fill("하린");
  await mate.getByRole("button", { name: "크루 만들기" }).click();
  await expect(mate.getByRole("heading", { level: 1, name: "새벽 열차" })).toBeVisible();
  await mate.getByRole("button", { name: "초대 링크 복사" }).click();
  await expect(mate.getByText("복사했어요. 친구에게 보내 주세요.")).toBeVisible();
  const link = await mate.evaluate(() => navigator.clipboard.readText());

  await signIn(page);
  await page.goto(link);
  await expect(page.getByText("함께하는 사람: 하린")).toBeVisible();
  await page.getByLabel("크루에서 쓸 내 이름").fill("도윤");
  await page.getByRole("button", { name: "열차 타기" }).click();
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
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await expect(page.getByText("비공개예요.")).toHaveCount(3);

  await page.getByRole("button", { name: "하린님 응원하기" }).click();
  await expect(page.getByRole("button", { name: "하린님 응원하기" })).toHaveAttribute("aria-pressed", "true");
  await expect(mate.getByText("도윤님이 응원했어요")).toBeVisible({ timeout: 15_000 });

  // 하린이 켠 것만 공개된다
  await mate.getByLabel("지원 중인 공고와 준비 이름").check();
  await expect(mate.getByLabel("스펙")).toBeEnabled();
  await mate.getByLabel("스펙").check();
  await expect(mate.getByLabel("예시 가온 서버 개발 인턴")).toBeEnabled();
  await mate.getByLabel("예시 가온 서버 개발 인턴").check();
  await expect(mate.getByLabel("예시 가온 서버 개발 인턴")).toBeChecked();
  await expect(page.getByText("하린님이 ‘Docker로 배포해 보기’ 준비를 끝냈어요")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await page.getByRole("button", { name: /^하린 준비/ }).click();
  await expect(page.getByText("기술: Python")).toBeVisible();
  await expect(page.getByText("배포를 직접 해 보며 서버에 관심이 생겼습니다.")).toBeVisible();
  await expect(page.getByText("실명비공개")).toHaveCount(0);

  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "새벽 열차" })).toBeVisible();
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
    await p.getByRole("button", { name: "크루 나가기" }).click();
    await p.getByRole("button", { name: "나가기", exact: true }).click();
    await expect(p.getByRole("button", { name: "크루 만들기" })).toBeVisible();
  }
  await other.close();
});

test("없는 초대 링크면 알려 주고 새 크루를 만들 수 있다", async ({ page }) => {
  await signIn(page);
  await page.goto("/crew?invite=wrong");
  await expect(page.getByText("초대 링크가 맞지 않거나 없어진 크루예요.")).toBeVisible();
  await page.getByRole("button", { name: "새 크루 만들기" }).click();
  await expect(page.getByLabel("크루 이름")).toBeVisible();
});

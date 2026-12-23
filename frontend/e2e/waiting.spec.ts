import { expect, test, type Page } from "@playwright/test";
import { API, mockApi, voice } from "./board-mock";
import { fakeSpeech } from "./speech";

/** 이 주소로 가는 요청을 붙잡아 둔다. 돌려준 함수를 부르면 원래 흉내 낸 응답이 간다 */
async function hold(page: Page, method: string, end: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === method && new URL(req.url()).pathname.endsWith(end)) await gate;
    return route.fallback();
  });
  return release;
}

async function start(page: Page) {
  await mockApi(page);
  await page.goto("/spec");
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/);
}

test.describe("AI 면접을 기다리는 동안", () => {
  test.use({ permissions: ["camera", "microphone"] });

  test("첫 질문까지 지금 단계를 보여 주고, 답한 뒤에는 다음 질문을 준비한다고 알린다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await start(page);
    await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: "AI 면접" }).click();
    voice.works = true;
    const release = await hold(page, "POST", "/interview");
    await page.getByRole("button", { name: "음성 면접 시작" }).click();

    const room = page.getByRole("region", { name: "면접장" });
    const now = room.locator('[aria-current="step"]');
    await expect(room.getByText("질문을 준비하고 있어요.")).toBeInViewport();
    await expect(now).toContainText("질문 준비");
    await expect(room.getByText("소리를 켜 주세요.")).toBeVisible(); // 첫 질문을 놓치지 않게 미리 알린다
    await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeHidden(); // 면접장만 남긴다
    release();
    await expect(now).toContainText("목소리 준비");
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible();
    await expect(now).toHaveCount(0);

    await page.getByRole("button", { name: "답변 시작하기" }).click();
    await page.evaluate(() => ((window as unknown as { __say: string }).__say = "조회가 느려서 넣었습니다"));
    await page.getByRole("button", { name: "답변 끝내기" }).click();
    const next = await hold(page, "POST", "/interview");
    await page.getByRole("button", { name: "이 답변 제출하기" }).click();
    await expect(room.getByText("답변을 확인하고 있어요.")).toBeInViewport();
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeHidden();
    next();
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
  });

  test("질문을 받지 못하면 이유를 알리고 처음 화면으로 돌아간다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await start(page);
    await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: "AI 면접" }).click();
    await page.route("**/interview", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 502, json: { detail: "AI 응답을 받지 못했어요." }, headers: { "access-control-allow-origin": "*" } })
        : route.fallback(),
    );
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await expect(page.getByText("AI 응답을 받지 못했어요.")).toBeVisible();
    await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeEnabled();
    await expect(page.getByRole("region", { name: "면접장" })).toBeHidden();
  });
});

test("자소서를 쓰는 동안 글이 나올 자리에 안내를 보여 준다", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("link", { name: "자소서 준비" }).click();
  await page.getByRole("textbox", { name: "문항", exact: true }).fill("협업 경험");
  await page.getByRole("button", { name: "문항 추가" }).click();
  const release = await hold(page, "POST", "/documents");
  await page.getByRole("button", { name: "초안 쓰기" }).click();
  const waiting = page.getByText("자소서 초안을 쓰고 있어요.");
  await expect(waiting).toBeInViewport();
  release();
  await expect(waiting).toBeHidden();
  await expect(page.getByRole("button", { name: "평가받기" })).toBeEnabled();
});

test("자격증과 키워드를 고르는 동안 무엇을 견주는지 알려 준다", async ({ page }) => {
  await start(page);
  await page.getByRole("link", { name: "일정 관리" }).first().click();
  await page.getByRole("tab", { name: "자격증·키워드" }).click();
  const certs = await hold(page, "POST", "/plan/certs");
  await page.getByRole("button", { name: "자격증 추천받기" }).click();
  await expect(page.getByText("도움이 될 자격증을 고르고 있어요.")).toBeInViewport();
  certs();
  await expect(page.getByText("도움이 될 자격증을 고르고 있어요.")).toBeHidden();
  const keywords = await hold(page, "POST", "/plan/keywords");
  await page.getByRole("button", { name: "키워드 추천받기" }).click();
  await expect(page.getByText("공부할 키워드를 고르고 있어요.")).toBeInViewport();
  keywords();
  await expect(page.getByText("공부할 키워드를 고르고 있어요.")).toBeHidden();
});

test("공부법을 만드는 동안 무엇을 하는지와 지난 시간을 보여 준다", async ({ page }) => {
  await start(page);
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("button", { name: "Docker 익히기", exact: true }).click();
  const release = await hold(page, "POST", "/study");
  await page.getByRole("link", { name: "AI와 공부하기" }).click();
  await expect(page.getByText("공부법을 만들고 있어요.")).toBeInViewport();
  await expect(page.getByText(/[1-9]초 지났어요/)).toBeVisible();
  release();
  await expect(page.getByRole("region", { name: "전체 공부법" })).toContainText("컨테이너 익히기");
});

import { expect, test } from "@playwright/test";
import { signIn } from "./login";

// backend/scripts/make_e2e_cache.py 의 MESSAGE / FOLLOW_UP 과 같아야 한다
const SCENARIO = "휴학 신청서 작성해서 제출해줘";
const FOLLOW_UP = "언제부터 휴학이 적용돼?";

test.beforeEach(({ page }) => signIn(page));

test("예시 질문 → 도구 실행 → 승인 → 완료", async ({ page }) => {
  await page.goto("/agent");
  await page.getByRole("button", { name: SCENARIO }).click();

  // 에이전트 타임라인과 승인 카드
  await expect(page.getByText("학생 정보 확인")).toBeVisible();
  await expect(page.getByText("'일반휴학 신청서' 제출")).toBeVisible();
  await expect(page.getByPlaceholder("무엇을 도와드릴까요?")).toBeDisabled();

  await page.getByRole("button", { name: "승인하고 실행" }).click();

  await expect(page.getByText("휴학 신청서 제출이 완료됐어요.")).toBeVisible();
  await expect(page.getByText("문서 제출")).toBeVisible();
  await expect(page.getByPlaceholder("무엇을 도와드릴까요?")).toBeEnabled();
});

test("처음부터 버튼이 화면을 초기화한다", async ({ page }) => {
  await page.goto("/agent");
  await page.getByRole("button", { name: SCENARIO }).click();
  await expect(page.getByRole("button", { name: "승인하고 실행" })).toBeVisible();

  await page.getByRole("button", { name: "처음부터" }).click();
  await expect(page.getByRole("button", { name: "승인하고 실행" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: SCENARIO })).toBeVisible();
});

test("녹화되지 않은 질문은 에러를 보여준다", async ({ page }) => {
  await page.goto("/agent");
  const input = page.getByPlaceholder("무엇을 도와드릴까요?");
  await input.fill("녹화 안 된 질문");
  await input.press("Enter");
  await expect(page.getByText(/녹화본 없음/)).toBeVisible();
});

test("완료 후 이어지는 질문은 같은 대화로 답한다", async ({ page }) => {
  await page.goto("/agent");
  await page.getByRole("button", { name: SCENARIO }).click();
  await page.getByRole("button", { name: "승인하고 실행" }).click();
  await expect(page.getByText("휴학 신청서 제출이 완료됐어요.")).toBeVisible();

  const input = page.getByPlaceholder("무엇을 도와드릴까요?");
  await input.fill(FOLLOW_UP);
  await input.press("Enter");
  // 같은 session_id 로 보내야 녹화된 후속 답이 재생된다 (새 세션이면 '녹화본 없음')
  await expect(page.getByText("다음 학기 개시일부터 적용돼요.")).toBeVisible();
  await expect(page.getByText(/녹화본 없음|만료/)).toHaveCount(0);
});

test("스트림이 끊기면 안내와 다시 보내기 버튼이 보인다", async ({ page }) => {
  // 첫 요청만 done 없이 끊긴 응답으로 바꾼다
  let cut = true;
  await page.route("**/api/agent/run", async (route) => {
    if (!cut) return route.continue();
    cut = false;
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream", "access-control-allow-origin": "*" },
      body: 'data: {"type":"session","session_id":"cut"}\n\ndata: {"type":"text","delta":"작성 중"}\n\n',
    });
  });

  await page.goto("/agent");
  await page.getByRole("button", { name: SCENARIO }).click();
  await expect(page.getByText("연결이 끊겼어요.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "다시 보내기" }).click();
  // 서버에는 'cut' 세션이 없으므로 새 대화로 이어서 답하고 안내를 띄운다
  await expect(page.getByText("이전 대화가 만료돼 새 대화로 시작했어요.")).toBeVisible();
  await expect(page.getByText("'일반휴학 신청서' 제출")).toBeVisible();
  await expect(page.getByRole("button", { name: "다시 보내기" })).toHaveCount(0);
});

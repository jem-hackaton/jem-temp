import { expect, test } from "@playwright/test";

// backend/scripts/make_e2e_cache.py 의 MESSAGE 와 같아야 한다
const SCENARIO = "휴학 신청서 작성해서 제출해줘";

test("예시 질문 → 도구 실행 → 승인 → 완료", async ({ page }) => {
  await page.goto("/");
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
  await page.goto("/");
  await page.getByRole("button", { name: SCENARIO }).click();
  await expect(page.getByRole("button", { name: "승인하고 실행" })).toBeVisible();

  await page.getByRole("button", { name: "처음부터" }).click();
  await expect(page.getByRole("button", { name: "승인하고 실행" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: SCENARIO })).toBeVisible();
});

test("녹화되지 않은 질문은 에러를 보여준다", async ({ page }) => {
  await page.goto("/");
  const input = page.getByPlaceholder("무엇을 도와드릴까요?");
  await input.fill("녹화 안 된 질문");
  await input.press("Enter");
  await expect(page.getByText(/녹화본 없음/)).toBeVisible();
});

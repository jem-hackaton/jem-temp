import { expect, test, type Page } from "@playwright/test";
import type { Me } from "../src/lib/types";
import { signIn } from "./login";

// 실제 백엔드를 쓴다. 저장은 메모리다
const API = "http://localhost:8000/api";
const PDF = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>
endobj
4 0 obj
<< /Length 60 >>
stream
BT /F1 12 Tf 72 720 Td (Meal alert API me@example.com) Tj ET
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
trailer
<< /Size 6 /Root 1 0 R >>
startxref
0
%%EOF`;
const EMPTY = { name: "이전 이름" };

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const next = (page: Page) => page.getByRole("button", { name: "다음", exact: true }).click();

test("읽기 화면 → 수정하기 → 4단계 입력과 PDF → 다시 읽기 화면", async ({ page, request }) => {
  await request.delete(`${API}/spec/portfolio`);
  await request.put(`${API}/spec`, { data: EMPTY });
  const saved = async () => ((await (await request.get(`${API}/me`)).json()) as Me).spec!;
  await signIn(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/spec");

  // 저장한 스펙은 보기만 할 수 있다
  await expect(page.getByText("이전 이름")).toBeVisible();
  await expect(page.locator("main").getByRole("textbox")).toHaveCount(0);
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "수정하기" }).click();

  await page.getByLabel("이름", { exact: true }).fill("김세종");
  await page.getByLabel("성별").selectOption("여");
  await expect(page.getByLabel("복무 시작일")).toHaveCount(0);
  await page.getByLabel("병역구분").selectOption("군필");
  await page.getByLabel("복무 시작일").fill("2023-03-06");
  await page.getByLabel("전역(예정)일").fill("2022-01-01");
  await next(page); // 전역일이 시작일보다 빠르면 넘어가지 않는다
  await expect(page.getByRole("heading", { name: "인적사항" })).toBeVisible();
  await page.getByLabel("전역(예정)일").fill("2024-09-05");
  await page.getByRole("button", { name: "AI/ML 엔지니어" }).click();
  await page.getByLabel("희망 직무 직접 입력").fill("로봇 개발자");
  await page.getByLabel("희망 직무 직접 입력").press("Enter");
  expect(await fits(page)).toBe(true);
  await next(page);

  // 넘길 때마다 저장한다
  await expect(page.getByRole("heading", { name: "학력·경력·글로벌경험" })).toBeFocused();
  expect(await saved()).toMatchObject({
    name: "김세종",
    military: { status: "군필", start: "2023-03-06", end: "2024-09-05" },
    desired_roles: ["AI/ML 엔지니어", "로봇 개발자"],
    high_schools: [],
  });
  await expect(page.getByRole("group", { name: "고등학교 1" })).toBeVisible();
  await expect(page.getByRole("group", { name: "대학교 1" })).toHaveCount(0);
  await page.getByRole("button", { name: "경력 추가" }).click();
  const career = page.getByRole("group", { name: "경력 1" });
  await career.getByLabel("고용주").fill("가온소프트");
  await career.getByLabel("고용형태").selectOption("인턴");
  await career.getByLabel("입사일").fill("2026-01-02");
  await career.getByLabel("업무내용").fill("주문 API 개발");
  expect(await fits(page)).toBe(true);
  await next(page);

  await page.getByRole("button", { name: "어학 추가" }).click();
  await page.getByLabel("시험 이름").fill("TOEIC");
  await page.getByLabel("점수·등급").fill("815");
  await next(page);

  await page.getByLabel("기술 (쉼표로 구분)").fill("Java, Git, Java");
  await page.getByLabel("링크 1", { exact: true }).fill("github.com/sejong");
  await expect(page.getByRole("img", { name: "GitHub" })).toBeVisible();
  await page.getByLabel("PDF 올리기").setInputFiles({ name: "내 작업.pdf", mimeType: "application/pdf", buffer: Buffer.from(PDF) });
  await expect(page.getByText("내 작업.pdf")).toBeVisible();
  await expect(page.getByLabel("기술 (쉼표로 구분)")).toHaveValue("Java, Git, Java"); // 파일을 올려도 쓰던 글은 남는다
  await page.getByLabel("다른 PDF로 바꾸기").setInputFiles({ name: "사진.pdf", mimeType: "application/pdf", buffer: Buffer.from("그림") });
  await expect(page.getByText("PDF 파일만 올릴 수 있어요.")).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole("button", { name: "저장하고 마치기" }).click();

  await expect(page.getByText("저장했어요.")).toBeVisible();
  await expect(page.locator("main").getByRole("textbox")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "경력사항" })).toContainText("2026-01-02 ~ 재직 중");
  await expect(page.getByRole("link", { name: "github.com/sejong" })).toHaveAttribute("href", "https://github.com/sejong");
  expect(await fits(page)).toBe(true);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "내려받기" }).click();
  expect((await download).suggestedFilename()).toBe("내 작업.pdf");

  const spec = await saved();
  expect(spec.skills).toEqual(["Java", "Git"]);
  expect(spec.portfolio?.text).toBe("Meal alert API (이메일)");

  // 닫으면 저장하지 않은 내용은 버린다
  await page.getByRole("button", { name: "수정하기" }).click();
  await page.getByLabel("이름", { exact: true }).fill("다른 이름");
  await page.getByRole("button", { name: "저장하지 않고 닫기" }).click();
  await expect(page.getByRole("region", { name: "기본 정보" })).toContainText("김세종");
});

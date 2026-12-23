import { expect, test, type Page } from "@playwright/test";
import { EMPTY_SPEC } from "../src/lib/spec-fields";
import type { Me, Posting, Spec } from "../src/lib/types";
import { signIn } from "./login";

const posting = (id: string, title: string, tags: string[], over: Partial<Posting> = {}): Posting => ({
  id, title, tags, details: {}, type: "job", org: "회사", deadline: null, url: null, apply_url: null, source: "테스트", custom: false, ...over,
});
const POSTINGS = [
  posting("1", "서비스 개발자", ["백엔드/서버개발"]),
  posting("2", "[NAVER CLOUD] 음성 AI 연구", ["AI/ML엔지니어"], { org: "NAVER CLOUD", type: "intern" }),
  posting("3", "웹 풀스택 엔지니어", ["프론트엔드개발", "백엔드/서버개발"], { type: "intern" }),
  posting("4", "신입사원 공개채용", ["IT/개발"]),
  posting("5", "캐릭터 기획자", ["게임개발/기획"]),
  posting("6", "사진 공모전", [], { type: "contest" }),
  posting("7", "JavaScript 개발", ["프론트엔드개발"]),
];
const SPEC: Spec = { ...EMPTY_SPEC, desired_roles: ["백엔드 개발자", "AI/ML 엔지니어"] };

async function open(page: Page, spec: Spec | null, postings = POSTINGS) {
  const me: Me = { spec, saved: [], storage: "supabase" };
  await signIn(page);
  await page.route("http://localhost:8000/api/**", (route) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,authorization" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    return route.fulfill({ headers, json: route.request().url().endsWith("/api/me") ? me : { postings, sources: [] } });
  });
  await page.goto("/postings");
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(postings.length);
}
const role = (page: Page, name: string | RegExp) => page.getByRole("group", { name: "직무" }).getByRole("button", { name });
const titles = (page: Page) => page.getByRole("heading", { level: 2 });

test("직무를 여러 개 고르고 유형과 함께 거른다", async ({ page }) => {
  await open(page, null);
  await expect(role(page, "내 희망 직무")).toHaveCount(0); // 스펙이 없으면 보이지 않는다
  await expect(role(page, "인프라·보안 0")).toBeVisible(); // 회사 이름 NAVER CLOUD로 나누지 않는다
  await expect(role(page, "기획·PM 0")).toBeVisible(); // 게임 기획은 게임이다

  await role(page, /백엔드/).click();
  await expect(titles(page)).toHaveText(["서비스 개발자", "웹 풀스택 엔지니어"]); // JavaScript는 Java가 아니다
  await role(page, /게임/).click();
  await expect(titles(page)).toHaveCount(3);
  await page.getByRole("group", { name: "공고 유형" }).getByRole("button", { name: "인턴 1", exact: true }).click();
  await expect(titles(page)).toHaveText(["웹 풀스택 엔지니어"]);
  await expect(page.getByText("인턴, 백엔드·풀스택, 게임 1개")).toBeVisible();
  await role(page, "모든 직무").click();
  await expect(titles(page)).toHaveCount(2);
});

test("직무가 적혀 있지 않은 개발 공고를 함께 볼 수 있다", async ({ page }) => {
  await open(page, null);
  const unknown = page.getByLabel("직무가 적혀 있지 않은 개발 공고 1개도 함께 보기");
  await expect(unknown).toHaveCount(0);
  await role(page, /백엔드/).click();
  await unknown.check();
  await expect(titles(page)).toHaveText(["서비스 개발자", "웹 풀스택 엔지니어", "신입사원 공개채용"]);
});

test("내 희망 직무를 한 번에 고르고, 좁은 화면에서도 넘치지 않는다", async ({ page }) => {
  await open(page, SPEC);
  await role(page, "내 희망 직무").click();
  await expect(role(page, /백엔드/)).toHaveAttribute("aria-pressed", "true");
  await expect(role(page, /AI·ML/)).toHaveAttribute("aria-pressed", "true");
  await expect(titles(page)).toHaveCount(3);
  await role(page, "내 희망 직무").click();
  await expect(titles(page)).toHaveCount(POSTINGS.length);

  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("직무를 고르면 채용과 인턴을 먼저 보여 주고, 부트캠프는 유형을 골라야 나온다", async ({ page }) => {
  const postings = [
    posting("c", "AI 해커톤", [], { type: "contest" }),
    posting("b", "AI 부트캠프", [], { type: "bootcamp" }),
    posting("j", "AI 엔지니어", []),
  ];
  await open(page, null, postings);
  await role(page, "AI·ML 2").click();
  await expect(titles(page)).toHaveText(["AI 엔지니어", "AI 해커톤"]);
  await expect(page.getByText("부트캠프와 동아리 1개는 위에서 유형을 고르면 볼 수 있어요.")).toBeVisible();
  await page.getByRole("group", { name: "공고 유형" }).getByRole("button", { name: "부트캠프 1" }).click();
  await expect(titles(page)).toHaveText(["AI 부트캠프"]);
});

test("고른 직무는 다른 화면을 여러 곳 다녀와도 남는다", async ({ page }) => {
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings: POSTINGS, sources: [] } }),
  );
  await page.goto("/postings");
  await role(page, /게임/).click();
  for (const name of ["내 스펙", "담은 공고", "일정 관리", "취업 시뮬레이션", "AI 면접"]) {
    await page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
    await expect(page).not.toHaveURL(/postings/);
    await expect(page.getByRole("navigation").getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
  }
  await page.getByRole("navigation").getByRole("link", { name: "공고 찾기", exact: true }).click();
  await expect(role(page, /게임/)).toHaveAttribute("aria-pressed", "true");
  await expect(titles(page)).toHaveText(["캐릭터 기획자"]);
  await expect(role(page, "앱 0")).toHaveCSS("opacity", "0.6"); // 공고가 없는 버튼은 흐리다
});

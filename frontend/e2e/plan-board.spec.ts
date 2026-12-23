import { expect, test, type Page } from "@playwright/test";
import type { Me, PlanCard, PlanView } from "../src/lib/types";
import { deadline, POSTINGS } from "./board-mock";
import { signIn } from "./login";

const card = (n: number, extra: Partial<PlanCard> = {}): PlanCard => ({
  id: `c${n}`, kind: "study", title: `준비 ${String(n).padStart(2, "0")}`, hours: 6, steps: ["개념 보기", "직접 해 보기"], status: "todo",
  sources: [{ posting_id: "p1", text: `요건 ${n}` }], exam_id: null, recommended: false, posting_ids: ["p1"], start: deadline(1), due: deadline(n),
  saved_hours: 0, exam: null, reuse: null, common_for: [], transferred: false, ...extra,
});

async function open(page: Page) {
  const cards = Array.from({ length: 12 }, (_, i) => card(i + 1, i === 1 ? { transferred: true } : {}));
  const plan: PlanView = {
    cards, focus: [], today: [], warnings: [], saved_hours: 0, needs_sync: false, lines: [], prices: [],
    budget: { daily_hours: 4, until: null, available: null, needed: 0, balance: null },
  };
  const me: Me = {
    spec: null, storage: "supabase",
    saved: [{ posting: { ...POSTINGS[0], id: "p1" }, saved_at: "2026-12-23", source_text: null, analysis: null, stages: [], rejected: false, passed: false, record: null }],
  };
  await signIn(page);
  await page.route("http://localhost:8000/api/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...headers, "access-control-allow-headers": "content-type,authorization", "access-control-allow-methods": "GET,PATCH" } });
    if (req.method() === "PATCH") Object.assign(cards.find((c) => path.endsWith(`/${c.id}`))!, req.postDataJSON());
    if (path === "/api/me") return route.fulfill({ headers, json: me });
    if (path === "/api/insights") return route.fulfill({ headers, json: { levers: [], experiences: [], failures: [], patterns: [] } });
    if (path === "/api/plan/keywords") return route.fulfill({ headers, json: null });
    return route.fulfill({ headers, json: plan });
  });
  await page.goto("/plan");
  return (name: string) => page.getByRole("region", { name, exact: true });
}

for (const [width, height] of [[1440, 900], [375, 800]])
  test(`${width}px: 카드가 많아도 열 안에서 스크롤하고 가로로 넘치지 않는다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const column = await open(page);
    const todo = column("할 일");
    const list = todo.getByRole("list");
    await expect(todo.getByRole("listitem")).toHaveCount(12);
    await expect(page.getByRole("button", { name: /더 보기/ })).toHaveCount(0);
    expect((await list.boundingBox())!.height).toBeLessThanOrEqual(height * 0.7 + 1);
    await expect(todo.getByText("아래에 더 있어요")).toBeVisible();

    await list.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await list.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await expect(todo.getByRole("heading", { name: "준비 12" })).toBeInViewport();
    await expect(todo.getByText("아래에 더 있어요")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

test("카드를 누르면 상세 창이 열리고 버튼과 화살표 키로 앞뒤 카드를 본다", async ({ page }) => {
  const column = await open(page);
  await column("할 일").getByText("환승", { exact: true }).click(); // 제목이 아닌 곳을 눌러도 열린다
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("준비 02");
  await expect(dialog.getByRole("status")).toHaveText("2 / 12");
  await expect(dialog.getByText("직접 해 보기")).toBeVisible();
  await expect(dialog.getByText("요건 2", { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "이전 카드" }).click();
  await expect(dialog).toHaveAccessibleName("준비 01");
  await expect(dialog.getByRole("button", { name: "이전 카드" })).toBeDisabled();
  await page.keyboard.press("ArrowRight"); // 끝에 닿아 꺼진 버튼에 있어도 키가 듣는다
  await page.keyboard.press("ArrowRight");
  await expect(dialog).toHaveAccessibleName("준비 03");

  // 시간을 고치는 동안에는 화살표 키로 넘어가지 않는다
  await dialog.getByRole("button", { name: "준비 03 예상 시간 고치기" }).click();
  await dialog.getByLabel("예상 시간", { exact: true }).fill("9");
  await page.keyboard.press("ArrowRight");
  await expect(dialog).toHaveAccessibleName("준비 03");
  await dialog.getByRole("button", { name: "저장" }).click();
  await expect(dialog.getByRole("button", { name: "준비 03 예상 시간 고치기" })).toContainText("9시간");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(column("할 일").getByRole("button", { name: "준비 03", exact: true })).toBeFocused();
});

test("상세 창에서 완료하면 완료 열의 카드에서 걸린 시간을 묻는다", async ({ page }) => {
  const column = await open(page);
  await column("할 일").getByRole("button", { name: "준비 01", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "시작", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText("1 / 1"); // 창은 그대로 두고 옮긴 열에서 센다
  await dialog.getByRole("button", { name: "완료", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const done = column("완료");
  await done.getByLabel("실제 걸린 시간").fill("5");
  await done.getByRole("button", { name: "저장" }).click();
  await expect(done.getByText("실제 5시간", { exact: false })).toBeVisible();
  await expect(done.getByLabel("실제 걸린 시간")).toHaveCount(0);
});

import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { nextDay, planEvents, toIcs } from "../src/lib/calendar";
import type { Me, PlanCard, PlanView, Posting } from "../src/lib/types";
import { signIn } from "./login";

// 우리 API와 Google(로그인 스크립트, Calendar API)을 모두 흉내 낸다. 실제 Google 계정은 쓰지 않는다
const API = "http://localhost:8000/api/**";
const GOOGLE_EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events**";
const day = (days: number) => new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);

const posting = (id: string, org: string, title: string): Posting => ({
  id,
  org,
  title,
  type: "job",
  deadline: day(9),
  tags: [],
  url: null,
  apply_url: null,
  source: "테스트",
  details: {},
  custom: false,
});
const POSTINGS = [posting("p1", "가나소프트", "서버 개발자"), posting("p2", "다라랩", "백엔드 인턴")];
const card = (id: string, title: string, over: Partial<PlanCard>): PlanCard => ({
  id,
  title,
  kind: "study",
  hours: 8,
  steps: [],
  status: "todo",
  sources: [],
  exam_id: null,
  recommended: false,
  posting_ids: ["p1"],
  start: day(1),
  due: day(3),
  saved_hours: 0,
  exam: null,
  reuse: null,
  common_for: [],
  transferred: false,
  ...over,
});
const CARDS = [
  card("c1", "Docker 익히기", { posting_ids: ["p1", "p2"], steps: ["이미지 만들기", "배포하기"] }),
  card("submit:p1", "지원서 제출하기", { kind: "submit", start: day(8), due: day(9) }),
  card("interview:p1", "면접 연습", { kind: "interview", start: day(10), due: day(12) }),
  card("late", "지난 공부", { start: day(-5), due: day(-3) }),
  card("done", "끝낸 공부", { status: "done" }),
  card("always", "상시 공고 공부", { start: null, due: null }),
];
const byId = new Map(POSTINGS.map((p) => [p.id, p]));

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization,content-type",
  "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
};

type GoogleEvent = { id: string; summary: string; description: string; start: { date: string }; end: { date: string } };

/** calendar: 가짜 캘린더, calls: 요청 순서. failAt번째 요청부터 500을 돌려준다 */
async function mock(page: Page, { deny = false, noScript = false, failAt = Infinity } = {}) {
  const calendar = new Map<string, GoogleEvent>();
  const calls: string[] = [];
  const google = { failAt };
  const me: Me = {
    spec: null,
    storage: "supabase",
    saved: POSTINGS.map((p) => ({ posting: p, saved_at: "2026-12-23", source_text: null, analysis: null, stages: [{ name: "서류", result: null }, { name: "면접", result: null }], rejected: false, passed: false, record: null })),
  };
  const plan: PlanView = { cards: CARDS, focus: [], today: [], warnings: [], saved_hours: 0, needs_sync: false, lines: [], prices: [], budget: { daily_hours: 4, until: null, available: null, needed: 0, balance: null } };
  await signIn(page);
  await page.route(API, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname;
    const body = path === "/api/me" ? me : path === "/api/plan" ? plan : path === "/api/plan/keywords" ? null : path === "/api/insights" ? { levers: [], experiences: [], failures: [], patterns: [] } : { postings: POSTINGS, sources: [] };
    return route.fulfill({ headers: cors, json: body });
  });
  await page.route("https://accounts.google.com/gsi/client", (route) =>
    noScript
      ? route.abort()
      : route.fulfill({
          contentType: "text/javascript",
          body: `window.google = { accounts: { oauth2: {
            initTokenClient: (config) => ({ requestAccessToken: () => {
              window.tokenConfig = { client_id: config.client_id, scope: config.scope };
              ${deny ? 'config.error_callback({ type: "popup_closed" })' : 'config.callback({ access_token: "fake-token", scope: config.scope })'};
            } }),
            hasGrantedAllScopes: (response, scope) => response.scope.split(" ").includes(scope),
          } } };`,
        }),
  );
  await page.route(GOOGLE_EVENTS, (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    expect(req.headers().authorization).toBe("Bearer fake-token");
    calls.push(req.method());
    if (calls.length >= google.failAt) return route.fulfill({ status: 500, headers: cors, json: {} });
    const event = req.postDataJSON() as GoogleEvent;
    if (req.method() === "POST" && calendar.has(event.id)) return route.fulfill({ status: 409, headers: cors, json: {} });
    if (req.method() === "PUT") expect(req.url().endsWith(`/${event.id}`)).toBe(true);
    calendar.set(event.id, event);
    return route.fulfill({ headers: cors, json: event });
  });
  await page.goto("/plan");
  await page.getByRole("button", { name: "캘린더에 등록", exact: true }).click();
  return { calendar, calls, google, panel: page.getByRole("region", { name: "캘린더 등록" }) };
}

test("카드를 일정으로: 날짜, 제목, 설명, 고정 id", () => {
  expect(["2026-12-31", "2028-02-28", "2027-02-28"].map(nextDay)).toEqual(["2027-01-01", "2028-02-29", "2027-03-01"]);

  const cert = card("cert1", "정보처리기사 필기", {
    kind: "cert",
    start: "2027-02-20",
    due: "2027-02-28",
    exam: {
      name: "정보처리기사",
      round: "1회",
      apply: ["2027-01-12", "2027-01-15"],
      exam_date: "2027-03-01",
      result_date: null,
      in_time: null,
      verified: false,
      url: "https://www.q-net.or.kr/",
    },
  });
  const events = planEvents([...CARDS, cert], byId);
  const find = (text: string) => events.find((e) => e.title.includes(text))!;

  expect(events).toHaveLength(7); // 완료한 카드와 끝낼 날이 없는 카드는 빠진다
  expect(find("Docker")).toMatchObject({ title: "Docker 익히기 (가나소프트, 다라랩)", start: day(1), end: day(3) });
  expect(find("Docker").description).toContain("1. 이미지 만들기\n2. 배포하기");
  expect(find("지원서")).toMatchObject({ start: day(9), end: day(9) });
  expect(find("면접")).toMatchObject({ title: "[준비 마감] 면접 연습 (가나소프트)", start: day(12), end: day(12) });
  expect(find("면접").description).toContain("실제 면접일이 아니라");
  expect(find("접수")).toMatchObject({ title: "정보처리기사 1회 접수 (확정 전) (가나소프트)", start: "2027-01-12", end: "2027-01-15" });
  expect(find("시험일")).toMatchObject({ start: "2027-03-01", end: "2027-03-01" });
  expect(find("필기")).toMatchObject({ start: "2027-02-20", end: "2027-02-28" });

  expect(new Set(events.map((e) => e.id)).size).toBe(7);
  for (const e of events) expect(e.id).toMatch(/^[0-9a-v]{5,1024}$/); // Google이 허용하는 글자
  expect(planEvents([...CARDS, cert], byId)).toEqual(events);
});

test(".ics: 한글, 줄바꿈, 특수문자, 75바이트 줄 나누기", () => {
  const title = "자소서; 쓰기, 다듬기 \\ 확인 🎉 " + "가나다라마바사".repeat(12);
  const description = "1. 첫 줄, 쉼표; 세미콜론\r\n2. C:\\경로\nBEGIN:VEVENT";
  const ics = toIcs([{ id: "jem01", title, description, start: "2026-12-30", end: "2026-12-31" }], new Date("2026-12-23T01:02:03.456Z"));

  const raw = ics.split("\r\n");
  expect(raw.at(-1)).toBe(""); // CRLF로 끝난다
  expect(ics.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  for (const line of raw) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(ics).not.toContain("\uFFFD");

  const lines = ics.replaceAll("\r\n ", "").split("\r\n");
  expect(lines).toContain("UID:jem01@gaechwippo");
  expect(lines).toContain("DTSTAMP:20261223T010203Z");
  expect(lines).toContain("DTSTART;VALUE=DATE:20261230");
  expect(lines).toContain("DTEND;VALUE=DATE:20270101");
  expect(lines).toContain("DESCRIPTION:1. 첫 줄\\, 쉼표\\; 세미콜론\\n2. C:\\\\경로\\nBEGIN:VEVENT");
  expect(lines.filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
  const summary = lines.find((l) => l.startsWith("SUMMARY:"))!.slice(8);
  expect(summary.replace(/\\(.)/g, "$1")).toBe(title);
});

test("골라서 승인 → Google 등록 → 다시 등록하면 중복 없이 갱신", async ({ page }) => {
  const { calendar, calls, panel } = await mock(page);
  await expect(panel.getByRole("checkbox")).toHaveCount(4);
  await expect(panel.getByRole("checkbox", { name: /지난 공부/ })).not.toBeChecked();
  await expect(panel.getByRole("heading")).toHaveText("3개 일정을 Google 캘린더에 등록할까요?");
  await panel.getByRole("checkbox", { name: /지원서 제출하기/ }).uncheck();
  await expect(panel.getByRole("heading")).toHaveText("2개 일정을 Google 캘린더에 등록할까요?");
  expect(calls).toEqual([]); // 승인하기 전에는 보내지 않는다

  const approve = panel.getByRole("button", { name: "Google 캘린더에 등록" });
  await approve.click();
  await expect(panel.getByRole("status")).toHaveText("2개 일정을 Google 캘린더에 등록했어요.");
  expect(await page.evaluate(() => (window as unknown as { tokenConfig: unknown }).tokenConfig)).toEqual({
    client_id: "e2e-client",
    scope: "https://www.googleapis.com/auth/calendar.events",
  });
  expect([...calendar.values()][0]).toMatchObject({
    summary: "Docker 익히기 (가나소프트, 다라랩)",
    start: { date: day(1) },
    end: { date: day(4) },
  });

  await approve.click();
  await expect.poll(() => calls).toEqual(["POST", "POST", "POST", "PUT", "POST", "PUT"]);
  await expect(panel.getByRole("status")).toHaveText("2개 일정을 Google 캘린더에 등록했어요.");
  expect(calendar.size).toBe(2);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]));
  expect(stored).not.toContain("fake-token");
});

test("중간에 실패하면 등록한 수를 알리고, 다시 등록하면 이어진다", async ({ page }) => {
  const { calendar, google, panel } = await mock(page, { failAt: 2 });
  const approve = panel.getByRole("button", { name: "Google 캘린더에 등록" });
  await approve.click();
  await expect(panel.getByRole("alert")).toContainText("3개 중 1개만 등록했어요.");
  google.failAt = Infinity;
  await approve.click();
  await expect(panel.getByRole("status")).toHaveText("3개 일정을 Google 캘린더에 등록했어요.");
  await expect(panel.getByRole("alert")).toHaveCount(0);
  expect(calendar.size).toBe(3);
});

for (const [name, options, message] of [
  ["로그인 창을 닫아도", { deny: true }, "Google 로그인을 끝내지 않아"],
  ["Google 스크립트가 막혀도", { noScript: true }, "Google 로그인을 불러오지 못했어요."],
] as const) {
  test(`${name} .ics는 내려받을 수 있다`, async ({ page }) => {
    const { calls, panel } = await mock(page, options);
    await panel.getByRole("button", { name: "Google 캘린더에 등록" }).click();
    await expect(panel.getByRole("alert")).toContainText(message);
    expect(calls).toEqual([]);

    const waiting = page.waitForEvent("download");
    await panel.getByRole("button", { name: ".ics 파일 내려받기" }).click();
    const file = await waiting;
    expect(file.suggestedFilename()).toBe("준비일정.ics");
    const ics = await readFile(await file.path(), "utf8");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics.replaceAll("\r\n ", "")).toContain("SUMMARY:Docker 익히기 (가나소프트\\, 다라랩)");
  });
}

test("375px에서 가로 스크롤이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const { panel } = await mock(page);
  await expect(panel).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

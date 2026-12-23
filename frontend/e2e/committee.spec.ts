import { expect, test } from "@playwright/test";
import demo from "../src/lib/demo.json";
import type { Applicant, Effect, Final, Ranked, Verdict } from "../src/lib/committee";
import type { DocumentsView, Interview, Me, Writing } from "../src/lib/types";
import { signIn } from "./login";
import { fakeSpeech } from "./speech";

// 공고 등록과 분석은 실제 백엔드(녹화본)를 쓰고, 자소서, 면접, 위원회 응답은 테스트용 가짜 값이다. 서버 계산은 backend/tests/test_committee.py에서 확인한다
const API = "http://localhost:8000/api";
const QUESTIONS = ["지원한 동기를 써 주세요.", "협업한 경험을 써 주세요."];
const applicant = (n: number): Applicant => ({
  background: "컴퓨터공학 4학년", skills: ["Java", `기술${n}`], projects: ["주문 API 개발"], experiences: [], certificates: [],
  essays: ["동기 답", "협업 답"], alias: `가명${n}`, tagline: `배포 경험 ${n}회`,
});
const ranking: Ranked[] = Array.from({ length: 31 }, (_, i) => {
  const { alias, tagline, ...application } = applicant(i + 1);
  const me = i === 17;
  return {
    number: i + 1, me, alias: me ? null : alias, tagline: me ? null : tagline, application, scores: { lead: 90 - i, hr: 90 - i, skeptic: 90 - i },
    reasons: { lead: "이유", hr: "이유", skeptic: "이유" }, average: 90 - i, rank: i + 1, interview: null, total: null, final_rank: null,
  };
});
const verdict: Verdict = {
  questions: QUESTIONS,
  ranking,
  debate: (["skeptic", "lead", "hr", "skeptic"] as const).map((judge) => ({ judge, number: 18, text: "배포 경험이 보이지 않아요.", before: 75, after: 73 })),
};
// 면접 뒤 내가 18위에서 1위로 오르고 나머지는 한 칸씩 밀린다
const finalRanking = [ranking[17], ...ranking.filter((r) => !r.me)].map((r, i) => ({ ...r, interview: 80, total: 90 - i, final_rank: i + 1 }));
const effect = (title: string, hours: number, rank: number): Effect => ({
  title, hours, kind: "study", card_id: title, rank_before: 18, rank, best: rank, worst: rank, final_before: null, final_rank: null,
  score_change: 18 - rank, reason: "필수 요건을 채워요.", changes: [18 - rank, 18 - rank, 18 - rank],
  check: { twin: [0, -1, 0.5], placebo: [-0.5, 0, 0.3], placebo_title: "캘리그라피 배우기", noise: 1 }, grade: rank < 18 ? "clear" : "none",
});
const question: Interview = { id: null, at: null, turns: [{ kind: "기술", question: "왜 Redis를 썼나요?", answer: null, feedback: null, signals: null }], remaining: 0, report: null };
const finished: Interview = {
  id: "i1",
  at: "2026-12-24T00:00:00Z",
  turns: [{ ...question.turns[0], answer: "느려서요", feedback: { score: 80, good: "좋아요.", improve: "수치를 더해요.", example: "모범 답안입니다.", manner: null } }],
  remaining: 0,
  report: { score: 80, summary: "근거가 분명해요.", strengths: [], improvements: [], manner: null, signals: null },
};
const writing: Writing = { text: "답", evidence: [], evaluation: null, note: "", previous: null, adapted_from: null };

test.use({ permissions: ["camera", "microphone"] });

test("자소서 확인 → 서류 순위와 준비 효과 → 면접 보러 가기 → 기록 가져오기 → 최종 순위 → 다른 기록 → 처음부터 다시", async ({ page, request }) => {
  test.setTimeout(90_000); // CI는 MediaPipe 모델을 CPU로 불러와 느리다
  const me: Me = await (await request.get(`${API}/me`)).json();
  for (const s of me.saved) await request.delete(`${API}/saved/${s.posting.id}`);
  await request.put(`${API}/spec`, { data: demo.spec });
  await signIn(page);
  await page.addInitScript(fakeSpeech);
  page.on("dialog", (d) => d.accept());

  const docs: DocumentsView = { essays: { [QUESTIONS[0]]: writing }, interview: null, interviews: [], questions: QUESTIONS.map((text, i) => ({ id: `${i}`, text, limit: null })) };
  await page.route("**/documents", (r) => r.fulfill({ json: docs }));
  await page.route("**/api/saved/*/interview", (r) => {
    const starting = (r.request().postDataJSON() as { action: string }).action === "start";
    docs.interview = starting ? question : null;
    if (!starting) docs.interviews.unshift(finished);
    return r.fulfill({ json: starting ? question : finished });
  });
  await page.route("**/committee/pool", (r) => r.fulfill({ json: Array.from({ length: 30 }, (_, i) => applicant(i + 1)) }));
  let failJudge = true;
  await page.route("**/committee/judge", (r) =>
    failJudge ? r.fulfill({ status: 502, json: { detail: "AI 분석에 실패했어요." } }) : r.fulfill({ json: verdict }),
  );
  const picked: string[] = []; // 최종 순위에 넣은 면접 기록
  await page.route("**/committee/final", (r) => {
    const { effects, interview_id } = r.request().postDataJSON() as Final & { interview_id: string };
    picked.push(interview_id);
    return r.fulfill({ json: { ranking: finalRanking, effects: effects.map((e) => ({ ...e, final_before: 3, final_rank: e.rank < 18 ? 2 : 3 })) } });
  });
  let failCombo = true; // 조합 심사만 실패해도 준비별 효과는 남고, 조합만 다시 심사한다
  let failTest = true; // 재심사만 실패해도 앞 단계의 결과는 남아야 한다
  await page.route("**/committee/what-if", (r) => {
    if (failTest) return r.fulfill({ status: 502, json: { detail: "AI 분석에 실패했어요." } });
    const custom = (r.request().postDataJSON() as { custom?: { title: string; hours: number } }).custom;
    return r.fulfill({ json: custom ? [{ ...effect(custom.title, custom.hours, 9), kind: "custom", card_id: null }] : [effect("자격증 따기", 40, 18), effect("Docker 익히기", 8, 7)] });
  });

  await page.route("**/committee/combo", (r) =>
    failCombo ? r.fulfill({ status: 502, json: { detail: "AI 분석에 실패했어요." } }) : r.fulfill({ json: [effect("Docker 익히기", 8, 7), effect("자격증 따기", 40, 18)] }),
  );

  await page.goto("/saved");
  await page.getByRole("button", { name: "공고 직접 등록" }).click();
  await page.getByRole("button", { name: demo.postings[0].label }).click();
  await page.getByRole("button", { name: "공고 등록", exact: true }).click();
  await page.getByRole("list", { name: "담은 공고" }).getByRole("heading").getByRole("button").click();
  await page.getByRole("dialog").getByRole("link", { name: "취업 시뮬레이션" }).click();

  // 쓰지 않은 문항이 있으면 시작할 수 없다
  const essays = page.getByRole("region", { name: "자소서를 먼저 완성해 주세요" });
  await expect(essays.getByRole("listitem")).toHaveCount(2);
  await expect(essays.getByRole("link", { name: "쓰러 가기" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "서류 심사 시작" })).toBeHidden();
  docs.essays[QUESTIONS[1]] = writing;
  await page.reload();
  await page.getByRole("button", { name: "서류 심사 시작" }).click();

  await expect(page.getByText("AI 분석에 실패했어요.")).toBeVisible();
  failJudge = false;
  await page.getByRole("button", { name: "서류 심사 다시 하기" }).click();

  // 면접 없이도 서류 순위와 준비 효과까지 본다. 재심사만 실패하면 순위는 남고 재심사만 다시 한다
  const result = page.getByRole("region", { name: "내 순위" });
  await expect(result).toContainText("31명 중 18위");
  await expect(page.getByRole("region", { name: "시작 안내" })).toHaveCount(0); // 순위가 아래로 밀리지 않게 한다
  await expect(result).toContainText("서류 순위");
  await expect(result).toContainText("실제 합격률이 아니라");
  await expect(page.getByText("AI 분석에 실패했어요.")).toBeVisible();
  failTest = false;
  await page.getByRole("button", { name: "남은 준비 시험하기" }).click();
  await expect(result).toContainText("Docker 익히기 8시간이면 서류 7위가");
  await expect(page.getByRole("link", { name: "일정 관리의 먼저 할 일" })).toHaveCount(0);
  failCombo = false;
  await page.getByRole("button", { name: "준비 조합을 찾아 일정에 반영하기" }).click();
  await expect(page.getByRole("link", { name: "일정 관리의 먼저 할 일" })).toHaveAttribute("href", "/plan");
  const effects = page.getByRole("region", { name: "무엇을 준비하면 순위가 오를까요?" });
  await expect(effects.getByText("18위 → 7위")).toBeVisible();
  await expect(effects.getByText("최종", { exact: true })).toHaveCount(0);

  // 준비를 하나씩 눌러 내 순위가 오르는 모습을 본다. 다시 누르면 돌아간다
  const climb = page.getByRole("region", { name: "순위 변화" });
  const docker = climb.getByRole("button", { name: "Docker 익히기" });
  await docker.click();
  await expect(climb.getByRole("status")).toHaveText("7위 · 11계단 올라요");
  await expect(climb.getByText("면접까지 합친 최종 순위")).toHaveCount(0);
  await climb.screenshot({ path: test.info().outputPath("climb.png") });
  await docker.click();
  await expect(docker).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("궁금한 조건").fill("Docker를 배웠다면?");
  await page.getByRole("button", { name: "다시 심사", exact: true }).click();
  await expect(effects.getByText("18위 → 9위")).toBeVisible();

  // 효과가 우연이 아닌지 대조군으로 확인한 근거를 본다
  await effects.getByText("이 심사를 믿어도 될까요?").click();
  await expect(effects.getByText("무관한 준비 (캘리그라피 배우기)")).toBeVisible();
  await effects.getByText("효과 뚜렷").first().click();
  await expect(effects.getByText("3번 모두 우연(최대 1점)보다 많이 올랐어요.").first()).toBeVisible();

  await effects.screenshot({ path: test.info().outputPath("trust.png") });

  const list = page.getByRole("region", { name: "전체 순위" });
  await expect(list.locator("ol > li")).toHaveCount(31);
  await list.getByText("가명1 (가상)").click();
  await expect(list.getByText("협업 답").locator("visible=true")).toHaveCount(1);
  await expect(list.getByText("서류 90점(1위)", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "심사위원 토론" }).getByText("배포 경험이").first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("paper.png"), fullPage: true });

  // 기록이 없으면 면접을 보러 가는 길만 있다. 면접은 AI 면접 화면에서 보고, 도중에 새로 고쳐도 이어진다
  const pick = page.getByRole("region", { name: "면접까지 더해 순위를 다시 매겨 볼까요?" });
  await expect(pick.getByRole("button", { name: "기록 가져오기" })).toHaveCount(0);
  await pick.getByRole("link", { name: "면접 보러 가기" }).click();
  await page.getByRole("button", { name: "음성 면접 시작" }).click();
  await expect(page.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "음성 면접 이어하기" }).click();
  await page.getByRole("button", { name: "답변 시작하기" }).click();
  await page.evaluate(() => ((window as unknown as { __say: string }).__say = "느려서요"));
  await page.getByRole("button", { name: "답변 끝내기" }).click();
  await page.getByRole("button", { name: "이 답변 제출하기" }).click();
  await page.getByRole("link", { name: "취업 시뮬레이션으로 가기" }).click();

  // 돌아오면 서류 결과가 그대로 있고, 기록을 골라야 최종 순위를 매긴다
  await expect(result).toContainText("31명 중 18위");
  await pick.getByRole("button", { name: "기록 가져오기" }).click();
  await pick.getByRole("button", { name: /80점 기록 가져오기/ }).click();
  await expect(result).toContainText("31명 중 1위");
  await expect(result).toContainText("서류 18위에서 면접 뒤 1위로 올랐어요");
  await expect(result).toContainText("무작위로 정했어요");
  await expect(result).toContainText("Docker 익히기 8시간이면 서류 7위, 최종 2위가");
  await expect(effects.getByText("3위 → 2위").first()).toBeVisible();
  await page.getByText("AI 면접 피드백 80점").click();
  await expect(page.getByRole("region", { name: "면접 결과" })).toContainText("근거가 분명해요.");

  // 새로 고쳐도 결과가 남고, 좁은 화면에서 가로로 넘치지 않는다
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(result).toContainText("31명 중 1위");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("narrow.png"), fullPage: true });

  // 다른 면접 기록으로 바꿀 수 있다. 지금 넣은 기록은 다시 고르지 못한다
  docs.interviews.push({ ...finished, id: "i0", at: null, report: { ...finished.report!, score: 60 } });
  await page.reload();
  const swap = page.getByRole("region", { name: "다른 면접 기록으로 바꿔 볼 수 있어요" });
  await swap.getByRole("button", { name: "기록 가져오기" }).click();
  await expect(swap.getByText("지금 순위에 넣은 기록")).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath("pick.png"), fullPage: true });
  await swap.getByRole("button", { name: "이전에 본 면접 60점 기록 가져오기" }).click();
  await expect(page.getByText("AI 면접 피드백 60점")).toBeVisible();
  expect(picked).toEqual(["i1", "i0"]);

  // 처음부터 다시 심사하면 지난 순위와 비교한다
  await page.getByRole("button", { name: "처음부터 다시 심사" }).click();
  await expect(result).toContainText("지난 심사와 비교하면 서류는 18위 그대로");
  await expect(pick.getByRole("button", { name: "기록 가져오기" })).toBeVisible();
});

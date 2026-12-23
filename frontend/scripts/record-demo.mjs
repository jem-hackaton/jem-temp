// 시연 영상 자동 녹화. demo.ps1로 서버를 띄운 뒤 frontend/ 에서: node scripts/record-demo.mjs [저장할 파일.webm]
// PACE=0.1 이면 녹화하지 않고 빠르게 흐름만 점검한다.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const demo = JSON.parse(readFileSync(new URL("../src/lib/demo.json", import.meta.url), "utf8"));
const PACE = Number(process.env.PACE ?? 1);
const out = process.argv[2] ?? "demo.webm";
const URL_ = "http://localhost:3000";
const EMPTY = "00000000-0000-4000-8000-00000000000e";

// 말로 답하는 면접은 문장이 매번 달라 저장된 응답을 쓸 수 없다. backend/scripts/record_committee_demo.py의 ANSWER와 같아야 한다
const ANSWER =
  "학식 알리미에서 메뉴 조회가 800밀리초로 느려서, 자주 읽고 하루에 한 번 바뀌는 데이터라는 점을 보고 Redis 캐시를 넣었습니다. " +
  "제가 백엔드를 맡아 캐시를 적용했고 120밀리초로 줄였습니다. 만료 시간은 메뉴가 바뀌는 자정에 맞췄습니다.";
// 문항과 순서도 record_committee_demo.py의 QUESTIONS와 같아야 한다
const ESSAYS = [
  ["누리페이에 지원한 동기를 써 주세요.", "500"],
  ["팀에서 의견이 달랐을 때 협업한 경험을 써 주세요.", "700"],
];

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const context = await browser.newContext({ permissions: ["microphone"], viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
context.setDefaultTimeout(PACE < 1 ? 35_000 : 60_000);

// 자막, 커서, 개발 도구 숨기기. 화면을 옮겨도 자막이 이어지게 sessionStorage에 둔다
await context.addInitScript(() => {
  const mount = () => {
    const style = document.createElement("style");
    style.textContent = `nextjs-portal{display:none}
#cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99998;max-width:1250px;width:max-content;padding:14px 30px;border-radius:18px;background:rgb(0 0 0/.86);
border:1px solid rgb(255 255 255/.18);color:#fff;font:600 25px/1.45 Pretendard,"Malgun Gothic",sans-serif;text-align:center;word-break:keep-all;white-space:pre-line;pointer-events:none}
#cap:empty{display:none}
#cap.top{top:96px;bottom:auto}
#cur{position:fixed;left:0;top:0;z-index:99999;width:26px;height:26px;margin:-3px 0 0 -4px;pointer-events:none;filter:drop-shadow(0 1px 3px #000)}
#cur.down{scale:.8}`;
    const cap = Object.assign(document.createElement("div"), { id: "cap" });
    const cur = Object.assign(document.createElement("div"), { id: "cur" });
    cur.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 12.5-6.6.8 3.7 7-2.9 1.5-3.6-7L4 21z" fill="#fff" stroke="#000" stroke-width="1.3"/></svg>';
    document.documentElement.append(style, cap, cur);
    cap.textContent = sessionStorage.getItem("cap") ?? "";
    const [x, y] = (sessionStorage.getItem("cur") ?? "800,450").split(",");
    cur.style.transform = `translate(${x}px,${y}px)`;
    addEventListener("mousemove", (e) => {
      cur.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
      sessionStorage.setItem("cur", `${e.clientX},${e.clientY}`);
    }, true);
    addEventListener("mousedown", () => cur.classList.add("down"), true);
    addEventListener("mouseup", () => cur.classList.remove("down"), true);
  };
  if (document.documentElement) mount();
  else addEventListener("DOMContentLoaded", mount);
});

// 음성 인식 대신 준비한 답을 넣는다 (e2e/speech.ts와 같은 방식)
await context.addInitScript((answer) => {
  class FakeRecognition {
    start() {}
    stop() {
      this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: answer } }] });
      setTimeout(() => this.onend?.(), 0);
    }
    abort() {}
  }
  Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
}, ANSWER);
// 준비한 답을 넣으므로 말 속도 같은 수치는 의미가 없어서 보내지 않는다
await context.route("**/api/saved/*/interview", (route) => {
  const req = route.request();
  if (req.method() !== "POST") return route.continue();
  const body = req.postDataJSON();
  delete body.signals;
  return route.continue({ postData: JSON.stringify(body) });
});

// 질문 읽어 주기(과금됨)는 1.5초 무음으로 대신한다. 영상에는 소리가 없다
const silence = Buffer.alloc(44 + 24_000);
silence.write("RIFF", 0);
silence.writeUInt32LE(36 + 24_000, 4);
silence.write("WAVEfmt ", 8);
silence.writeUInt32LE(16, 16);
silence.writeUInt16LE(1, 20);
silence.writeUInt16LE(1, 22);
silence.writeUInt32LE(8000, 24);
silence.writeUInt32LE(16_000, 28);
silence.writeUInt16LE(2, 32);
silence.writeUInt16LE(16, 34);
silence.write("data", 36);
silence.writeUInt32LE(24_000, 40);
await context.route("**/interview/voice", (route) =>
  route.fulfill({ contentType: "audio/wav", headers: { "access-control-allow-origin": "*" }, body: silence }),
);

const page = await context.newPage();
const problems = [];
process.on("uncaughtException", async (e) => {
  console.error(e.message, e.stack?.split("\n").filter((l) => l.includes("record-demo")).at(-1), problems);
  await page.screenshot({ path: "test-results/record-fail.png" }).catch(() => {});
  process.exit(1);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("response", (r) => r.url().includes(":8000") && r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

const started = Date.now();
const sleep = (s) => page.waitForTimeout(s * 1000 * PACE);
const button = (name) => page.getByRole("button", { name, exact: true });
const region = (name) => page.getByRole("region", { name });
let mouse = { x: 800, y: 450 };

async function caption(text, seconds = 0, top = false) {
  const t = Math.round((Date.now() - started) / 1000);
  if (text) console.log(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")} ${text.replaceAll("\n", " / ")}`);
  await page.evaluate(
    ([v, top]) => {
      sessionStorage.setItem("cap", v);
      const cap = document.getElementById("cap");
      cap.textContent = v;
      cap.classList.toggle("top", top);
    },
    [text, top],
  );
  await sleep(seconds);
}
/** 요소가 화면의 at 비율 높이에 오도록 부드럽게 내린다 */
async function look(target, at = 0.42) {
  await target.waitFor();
  await target.evaluate(
    async (el, [at, ms]) => {
      const dialog = el.closest('[role="dialog"]');
      if (dialog) {
        // 모달은 안쪽만 스크롤된다. 위아래에 고정된 버튼은 그대로 둔다
        const body = dialog.querySelector(".overflow-y-auto");
        if (body?.contains(el)) {
          el.scrollIntoView({ block: "center", behavior: ms > 200 ? "smooth" : "instant" });
          await new Promise((done) => setTimeout(done, ms));
        }
        return;
      }
      const r = el.getBoundingClientRect();
      const anchor = r.height > innerHeight * 0.6 ? r.top - 110 : r.top + r.height / 2 - innerHeight * at;
      const from = scrollY;
      const to = Math.max(0, Math.min(from + anchor, document.documentElement.scrollHeight - innerHeight));
      if (Math.abs(to - from) < 30) return;
      const start = performance.now();
      await new Promise((done) => {
        const step = (now) => {
          const k = Math.min(1, (now - start) / ms);
          scrollTo({ top: from + (to - from) * (k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2), behavior: "instant" });
          if (k < 1) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      });
    },
    [at, Math.max(1, 1100 * PACE)],
  );
}
async function point(target) {
  const box = await target.boundingBox();
  const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const steps = PACE < 1 ? 2 : 28;
  for (let i = 1; i <= steps; i++) {
    const k = 1 - (1 - i / steps) ** 3;
    await page.mouse.move(mouse.x + (to.x - mouse.x) * k, mouse.y + (to.y - mouse.y) * k);
    if (PACE >= 1) await page.waitForTimeout(16);
  }
  mouse = to;
}
/** at이 null이면 화면에 고정된 요소라 스크롤하지 않는다 */
async function click(target, at) {
  if (at !== null) await look(target, at);
  await sleep(0.3);
  await point(target);
  await sleep(0.25);
  await target.click();
}
async function type(target, text) {
  await click(target);
  await target.fill("");
  await target.pressSequentially(text, { delay: 55 * PACE });
}
const row = (company) => page.getByRole("list", { name: "담은 공고" }).getByRole("listitem").filter({ hasText: company });
/** 담은 공고에서 공고를 눌러 모달을 연다 */
async function openPosting(company) {
  await click(row(company).getByRole("heading").getByRole("button"));
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await caption(""); // 자막이 모달 아래의 버튼을 가리지 않게 내린다
  await sleep(0.5);
  return dialog;
}
const menu = (name) => click(page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: new RegExp(`^${name}\\s*\\d*$`) }), null);

// ---------- 준비: 빈 계정으로 로그인해 둔다 ----------
await page.goto(`${URL_}/`);
await button("로그인").click();
await page.locator(`a[href*="${EMPTY}"]`).click();
await button("로그아웃").waitFor();
for (const path of ["/spec", "/postings", "/saved", "/plan", "/committee", "/prepare", "/study"]) await page.goto(URL_ + path); // 첫 컴파일 시간을 영상에서 뺀다
await page.goto(`${URL_}/`);
await button("시작하기").waitFor();
await sleep(1.5);
if (PACE >= 1) await page.screencast.start({ path: out, size: { width: 1920, height: 1080 }, quality: 95, fps: 30 });

// ---------- 소개, 스펙, 공고 (짧게) ----------
await caption("취업 준비생은 떨어져도 이유를 모르고, 무엇부터 준비할지 감으로 정합니다", 6);
await caption("취뽀챌린저는 지원하기 전에 ‘먼저 떨어져 보고’,\n준비 순서를 일정으로 만들어 주는 서비스입니다", 6.5);
await click(button("시작하기"));
await caption("스펙은 한 번만 등록합니다. 데모 사용자는 백엔드 지망생 ‘김세종’입니다", 2);
await click(button("예시로 채우기"));
await sleep(3);
await click(button("저장하고 마치기"));
await page.getByText("저장했어요.").waitFor();
await sleep(1);
await menu("공고 찾기");
await page.getByText("내 스펙과 겹침").first().waitFor();
await caption("모집 중인 실제 공고를 한곳에 모아, 내 스펙과 많이 겹치는 순서로 보여 줍니다", 3);
await look(page.getByText("내 스펙과 겹침").nth(3));
await sleep(3);

// ---------- 공고 등록 ----------
await menu("담은 공고");
await caption("다른 곳에서 본 공고는 글을 붙여 넣으면 AI가 정리합니다 (예시용 가상 공고)");
await click(button("공고 직접 등록"));
await click(button(demo.postings[0].label));
await sleep(2);
await click(button("공고 등록"));
await row("누리페이").getByText(/^\d+점$/).waitFor();
await row("누리페이").getByText(/시간 남음/).waitFor();
await look(row("누리페이"));
await caption("내 스펙과 얼마나 맞는지, 준비에 몇 시간이 남았는지, 마감이 언제인지 한 줄로 보여 줍니다", 5);
const posting = await openPosting("누리페이");
await caption("공고를 누르면 부족한 요건과 갖춘 요건, 준비별 예상 시간이 나옵니다", 6);

// ---------- 자소서: 심사받으려면 모든 문항을 써야 한다 ----------
await caption("");
await click(posting.getByRole("link", { name: "자소서 준비" }));
await caption("자소서는 내 스펙에 있는 사실로만 초안을 씁니다");
for (const [i, [text, limit]] of ESSAYS.entries()) {
  if (i > 0) await click(button("문항 추가"));
  await type(page.getByRole("textbox", { name: "문항", exact: true }), text);
  await page.getByLabel("최대 글자 수", { exact: false }).fill(limit);
  await click(button("문항 추가"));
  await page.getByRole("textbox", { name: text }).waitFor();
}
for (const [text] of ESSAYS) {
  await click(page.getByRole("link", { name: text }));
  await page.getByRole("textbox", { name: text }).waitFor();
  await click(button("초안 쓰기"));
  await button("평가받기").waitFor();
  await look(page.getByRole("textbox", { name: text }));
  await sleep(2.5);
}

// ---------- 핵심 1: 취업 시뮬레이션 ----------
await caption("핵심 기능 ① 취업 시뮬레이션: 지원하기 전에 먼저 떨어져 봅니다", 1.5);
await menu("담은 공고");
await click((await openPosting("누리페이")).getByRole("link", { name: "취업 시뮬레이션" }));
await button("서류 심사 시작").waitFor();
await caption("AI가 이 공고에 지원할 법한 가상 지원자 30명을 만들고,\n성향이 다른 심사위원 3명이 이름과 학교를 가린 채 심사합니다", 8);
await click(button("서류 심사 시작"));
await caption("영상에서는 저장해 둔 실제 AI 응답을 재생해 대기 시간을 줄였습니다", 3);
await region("무엇을 준비하면 순위가 오를까요?").waitFor();
await caption("서류 순위를 본 뒤, 원하면 AI 면접까지 봅니다. 화상과 음성 중에 고릅니다.\n녹화용이라 답변은 미리 준비한 글을 넣었습니다");
await click(page.getByRole("link", { name: "면접 보러 가기" }));
await click(button("음성 면접 시작"));
const room = region("면접장");
const back = page.getByRole("link", { name: "취업 시뮬레이션으로 가기" });
for (let n = 0; n < 8; n++) {
  await button("답변 시작하기").or(back).first().waitFor();
  if (await back.isVisible()) break;
  const question = await room.getByRole("heading").innerText();
  if (n === 1) await caption("공고와 내 자소서를 읽고 질문하고, 답이 모호하면 꼬리 질문을 합니다", 3.5);
  await look(room);
  await sleep(n === 0 ? 5 : 1.5);
  await caption(""); // 자막이 답변 버튼을 가리지 않게 내린다
  await click(button("답변 시작하기"), null);
  await sleep(n === 0 ? 3 : 1);
  await click(button("답변 끝내기"), null);
  await sleep(n === 0 ? 3 : 1); // 받아 적은 답변을 보여 준다
  await click(button("이 답변 제출하기"), null);
  await page.waitForFunction((q) => document.querySelector('[aria-label="면접장"] h2')?.textContent !== q, question);
}
await click(back);
await click(button("기록 가져오기"));
await caption("돌아와서 면접 기록을 가져오면 서류와 합쳐 최종 순위를 매깁니다");
await click(page.getByRole("list", { name: "면접 기록" }).getByRole("button").first());
const mine = region("내 순위");
await mine.getByText(/면접 뒤/).waitFor();
const effects = region("무엇을 준비하면 순위가 오를까요?");
await effects.waitFor();
const summary = await mine.innerText();
const finalRank = summary.match(/31명 중 (\d+)위/)[1];
const rank = summary.match(/서류 (\d+)위/)[1];
await page.evaluate(() => scrollTo({ top: 0 }));
await look(mine);
await caption(`지금 지원하면 31명 중 서류 ${rank}위, 면접까지 더하면 ${finalRank}위입니다.\n실제 합격률이 아닌 가상 순위입니다`, 6.5);
const debate = region("심사위원 토론");
await look(debate);
await caption("왜 이 순위인지는 심사위원 토론에서 확인합니다.\n심사위원은 어느 것이 내 지원서인지 모릅니다", 8);
await look(debate.locator("details[open] ol > li").nth(2));
await caption("반대 위원은 Docker와 AWS 배포 근거가 없다고 지적하고,\n다른 위원은 성능 개선 성과를 강점으로 봅니다", 10);
const ranking = region("전체 순위");
const rival = ranking.locator("details").filter({ hasText: "(가상)" }).first();
await look(ranking);
await caption("경쟁자의 지원서도 열어 볼 수 있습니다", 2);
await click(rival.locator("summary"), 0.3);
await look(rival.locator("dl"), 0.4);
await caption("가장 높은 가상 지원자는 무엇이 다른지, 심사위원이 왜 그 점수를 줬는지 보입니다", 8);
await click(rival.locator("summary"), 0.3);
await look(effects);
await caption("가장 중요한 질문: 그래서 무엇부터 준비해야 할까요?", 4);
await caption("남은 준비를 하나씩 끝냈다고 보고 3번씩 다시 심사해,\n들인 시간에 비해 순위가 많이 오르는 순서로 보여 줍니다", 9);
const useless = page.getByRole("heading", { name: "서류 순위가 오르지 않은 준비" });
if (await useless.count()) {
  await look(useless, 0.3);
  await caption("이번 심사에서 서류 순위가 오르지 않은 준비도 따로 알려 줍니다", 7);
}

const TESTS = [
  ["Docker와 AWS 강의를 다 들었다면?", "궁금한 조건은 직접 시험합니다. 먼저 ‘강의 16시간’을 들었다면?"],
  ["학식 알리미를 Docker 이미지로 만들어 AWS EC2에 배포하고 JUnit 테스트를 작성했다면?", "같은 16시간을 ‘내 프로젝트를 실제로 배포’하는 데 썼다면?"],
];
const after = [];
for (const [title, text] of TESTS) {
  await caption(text);
  await type(page.getByLabel("궁금한 조건"), title);
  await page.getByLabel("걸리는 시간").fill("16");
  await click(button("다시 심사"));
  const item = effects.getByRole("listitem").filter({ hasText: title });
  await item.waitFor();
  await look(item, 0.45);
  const line = await item.innerText();
  after.push(line.match(/→ (\d+)위/)?.[1] ?? rank);
  console.log("   >", line.replaceAll("\n", " | "));
  await sleep(5);
}
console.log("   > 순위", rank, after.join(", "));
await caption(
  Number(after[1]) < Number(after[0])
    ? `같은 16시간이어도 서류 순위는 강의 ${after[0]}위, 직접 배포는 ${after[1]}위.\n시간을 쓰기 전에 어디에 쓸지 정할 수 있습니다`
    : `서류 순위는 강의 ${after[0]}위, 직접 배포는 ${after[1]}위.\n시간을 쓰기 전에 효과를 미리 견줘 볼 수 있습니다`,
  8,
);

// ---------- 핵심 2: 일정 도우미 ----------
await caption("핵심 기능 ② 일정 도우미: 정한 준비를 마감일에 맞춘 일정으로 바꿉니다", 1);
await menu("일정 관리");
const focus = region("먼저 할 일");
await focus.waitFor();
await look(focus);
await caption("마감일부터 거꾸로 계산해 ‘지금 먼저 할 일’을 이유와 함께 알려 줍니다", 7);
const todo = page.getByRole("region", { name: "할 일", exact: true });
await look(todo);
await caption("공고의 부족한 요건이 공부, 자소서, 면접, 제출 카드로 나뉘고\n카드마다 마감일과 예상 시간이 있습니다", 8);

await caption("이제 두 번째 공고를 담아 보겠습니다");
await menu("담은 공고");
await click(button("공고 직접 등록"));
await click(button(demo.postings[1].label));
await sleep(1);
await click(button("공고 등록"));
await row("다온커머스").getByText(/^\d+점$/).waitFor();
await row("다온커머스").getByText(/시간 남음/).waitFor();
await look(row("다온커머스"));
await caption("점수, 남은 시간, 마감을 나란히 견줘 어디부터 지원할지 정합니다", 5);
await menu("일정 관리");
const saved = page.getByRole("group", { name: "요약" }).locator("div").filter({ hasText: "겹쳐서 아낀 시간" });
await saved.waitFor();
const hours = (await saved.innerText()).match(/(\d+)시간/)[1];
await look(focus);
await caption(`두 공고에 겹치는 준비를 카드 하나로 묶어 약 ${hours}시간을 아꼈습니다`, 7);
await look(todo.getByText("공고 2개 공통").first());
await caption("Docker처럼 두 회사가 모두 요구하는 준비는 한 번만 하면 됩니다", 7);

await click(page.getByRole("tab", { name: "시간 배분" }));
const budget = region("내 시간 잔액");
await look(budget);
await caption("남은 준비 시간과 마감까지 쓸 수 있는 시간을 비교합니다", 4);
const daily = page.getByRole("group", { name: "하루 준비 시간" });
await click(daily.getByRole("button", { name: "2시간" }));
await sleep(1);
await caption("하루 2시간만 쓸 수 있다면? 시간 잔액과 시작일, 주의할 일정이 바로 다시 계산됩니다", 6.5);
const warnings = page.getByText(/^주의할 일정 \d+건$/);
if (await warnings.count()) {
  await click(warnings);
  await look(page.getByRole("list", { name: "일정 주의" }));
  await caption("시간이 모자라는 마감은 미리 경고합니다", 5);
}
await click(daily.getByRole("button", { name: "4시간" }));
await sleep(1);
const insights = region("내 기록에서 찾은 것");
await look(insights);
await caption("공고 여러 개의 부족한 요건을 한꺼번에 채우는, 가장 효과가 큰 준비도 찾아 줍니다", 7.5);

// 공부 도우미 (짧게)
const docker = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: /Docker/ }) }).filter({ has: page.getByText("AI와 공부하기") });
await click(page.getByRole("tab", { name: "할 일" }));
await caption("카드에서 바로 AI와 공부를 시작합니다");
await click(docker.getByRole("link", { name: "AI와 공부하기" }));
await region("전체 공부법").waitFor();
await look(region("전체 공부법"));
await caption("이 준비에 맞는 공부법을 알려 주고, 날짜별로 할 일과 걸리는 시간을 나눠 줍니다", 5.5);
await look(region("오늘 할 일"));
await sleep(3.5);
await click(page.getByRole("link", { name: "일정으로 돌아가기" }));
await region("오늘 할 공부").waitFor();

// 카드 끌어 옮기기
const done = page.getByRole("region", { name: "완료", exact: true });
const card = page.getByRole("region", { name: "진행 중", exact: true }).getByRole("listitem").filter({ hasText: "Docker" }).first();
await look(card, 0.5);
await caption("준비를 끝내면 카드를 ‘완료’로 끌어 옮깁니다", 1);
await point(card.getByRole("heading"));
await page.mouse.down();
await point(done.getByRole("heading", { name: /완료/ }));
await point(done.getByText("끝낸 일이 여기에 모여요."));
await page.mouse.up();
await page.getByText("공고 2개의 예상 시간이 줄었어요", { exact: true }).waitFor();
await caption("");
await sleep(1);
await caption("하나를 끝냈는데 두 공고에 드는 시간이 함께 줄어듭니다", 6, true);
await click(page.getByRole("region", { name: "준비 시간 변경" }).getByRole("button", { name: "닫기" }), null);
await caption("완성된 일정은 Google 캘린더에 등록하거나 파일로 받을 수 있습니다");
await click(button("캘린더에 등록"), 0.25);
await look(region("캘린더 등록"));
await sleep(5.5);

// ---------- 나머지 기능 (짧게) ----------
await caption("떨어져도 끝낸 준비는 남습니다. 담은 공고를 열어 불합격을 누르면");
await menu("담은 공고");
await openPosting("누리페이");
await button("누리페이 1차 서류 불합격").waitFor();
await click(button("누리페이 1차 서류 불합격"));
await button("다온커머스로 환승하기").waitFor();
await caption("이미 한 준비로 갈 수 있는 다른 공고를 알려 주고, 바로 갈아탈 수 있습니다", 6);
await click(button("다온커머스로 환승하기"));
await page.getByText("다온커머스로 환승했어요.", { exact: false }).waitFor();
await sleep(3);

await menu("담은 공고");
await caption("자소서는 초안에서 끝나지 않고, 채점하고 고쳐 줍니다");
await click((await openPosting("다온커머스")).getByRole("link", { name: "자소서 준비" }));
await type(page.getByLabel("문항", { exact: true }), "다온커머스에 지원한 동기를 써 주세요.");
await page.getByLabel("최대 글자 수", { exact: false }).fill("500");
await click(button("문항 추가"));
await click(button("초안 쓰기"));
await button("평가받기").waitFor();
await sleep(2);
await click(button("평가받기"));
await region("평가").waitFor();
await look(region("평가"));
await sleep(3);
await caption("AI가 되물은 질문에 사실을 적어 주면, 그 내용을 넣어 고치고 다시 채점합니다");
await click(page.getByLabel("질문의 답이나 더 넣을 내용"));
await page.getByLabel("질문의 답이나 더 넣을 내용").pressSequentially(
  "메뉴와 식당을 따로 조회하던 N+1 쿼리를 fetch join으로 한 번에 묶었고, 하루 한 번 바뀌는 메뉴는 Redis에 캐시했다. 다온커머스처럼 주문이 몰리는 서비스의 서버를 만들고 싶다.",
  { delay: 35 * PACE },
);
await click(button("개선 반영"), 0.7);
await button("개선 전으로").waitFor();
await look(region("평가"));
console.log("   > 점수", (await region("평가").innerText()).slice(0, 40).replaceAll("\n", " "));
await sleep(5);
await caption("");
await click(page.getByRole("link", { name: "취뽀챌린저" }), null);
await button("시작하기").waitFor();
await caption("먼저 떨어져 보고, 효과가 큰 준비부터 일정으로.\n취뽀챌린저였습니다", 6);

if (PACE >= 1) await page.screencast.stop();
console.log("문제:", problems.length ? problems : "없음");
await browser.close();

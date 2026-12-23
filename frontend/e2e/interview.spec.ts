import { expect, test, type Page } from "@playwright/test";
import { mockApi, sentAnswers, voice } from "./board-mock";
import { fakeManner, setManner } from "./manner";
import { fakeSpeech } from "./speech";

// 가짜 목소리: 읽은 질문을 window.__spoken에 모은다. voices가 비한국어뿐이면 읽지 못하는 기기다
const fakeVoice = (lang: string) => {
  const spoken: string[] = [];
  const synth = {
    getVoices: () => [{ lang, name: "가짜 목소리" }],
    speak: (u: { text: string; onstart?: () => void; onend?: () => void }) => {
      if (u.text.trim()) spoken.push(u.text);
      setTimeout(() => (u.onstart?.(), u.onend?.()), 0);
    },
    cancel: () => {},
  };
  class FakeUtterance {
    constructor(public text: string) {}
  }
  Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  Object.assign(window, { SpeechSynthesisUtterance: FakeUtterance, __spoken: spoken });
};
const spoken = (page: Page) => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);

/** 면접장의 원이나 막대가 하나만 있고, 실제로 움직이는지 */
async function expectMoving(page: Page) {
  const canvas = page.getByRole("region", { name: "면접장" }).locator("canvas");
  await expect(canvas).toHaveCount(1);
  const shot = () => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await shot();
  await expect.poll(shot).not.toBe(before);
}

async function openInterview(page: Page) {
  await mockApi(page);
  await page.goto("/spec"); // 스펙이 있어야 면접을 볼 수 있다
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/); // 공고 찾기에도 같은 이름의 버튼이 있다
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("dialog").getByRole("link", { name: "AI 면접" }).click();
}

async function say(page: Page, words: string, start = "답변 시작하기") {
  await page.getByRole("button", { name: start }).click();
  await expect(page.getByText(/답변 중 \d:\d\d/)).toBeVisible();
  await page.waitForTimeout(1200); // 웹캠이 몇 장면 분석할 시간
  await page.evaluate((w) => ((window as unknown as { __say: string }).__say = w), words);
  await page.getByRole("button", { name: "답변 끝내기" }).click();
  await expect(page.getByRole("region", { name: "내 답변 확인" })).toContainText(words);
}
const submit = (page: Page) => page.getByRole("button", { name: "이 답변 제출하기" }).click();

test("메뉴의 AI 면접에서 공고를 골라 바로 면접 화면으로 간다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/interview");
  await expect(page.getByRole("link", { name: "내 스펙 등록" })).toBeVisible();
  await page.goto("/spec");
  await page.getByRole("button", { name: "예시로 채우기" }).click();
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  await expect(page.getByText("저장했어요.")).toBeVisible();

  const menu = page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "AI 면접" });
  await menu.click();
  await expect(page.getByRole("link", { name: "공고 보러 가기" })).toBeVisible();
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "서버 인턴 면접 보기" }).click();
  await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeVisible();
});

test.describe("AI 면접", () => {
  // 가짜 카메라(테스트 화면)라 얼굴은 없지만, 모델을 불러와 분석하고 수치를 보내는지 확인한다
  test.use({ permissions: ["camera", "microphone"] });

  test("웹캠을 보며 말로 답하고, 끝나면 답변별 피드백과 태도를 본다", async ({ page }) => {
    test.setTimeout(90_000); // CI는 MediaPipe 모델을 CPU로 불러와 느리다
    await page.addInitScript(fakeSpeech);
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();

    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible({ timeout: 30_000 });
    await expect(room.getByLabel("내 모습")).toBeVisible();
    // 답변을 확인하는 동안에도 웹캠은 같은 자리에 그대로 있다
    const webcam = () => room.getByLabel("내 모습").evaluate((v: HTMLVideoElement) => [v.offsetWidth, v.offsetHeight, Math.round(v.getBoundingClientRect().top + window.scrollY)]);
    const before = await webcam();
    await say(page, "잘못 알아들은 말");
    await expect(room.getByLabel("내 모습")).toBeVisible();
    expect(await webcam()).toEqual(before);
    expect(sentAnswers).toEqual([]); // 확인하기 전에는 보내지 않는다
    await say(page, "음 조회가 느려서 어 캐시를 넣었습니다", "다시 답변하기");
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect(page.getByText("음 조회가 느려서")).toHaveCount(0); // 진행 중에는 지난 답을 보여 주지 않는다
    await say(page, "자정으로 정했습니다");
    await submit(page);

    const result = page.getByRole("region", { name: "면접 결과" });
    await expect(result).toContainText("70점");
    await expect(result).toContainText("시선이 안정적이었어요.");
    await expect(result).toContainText("정면 응시80%");
    await expect(room).toBeHidden(); // 끝나면 카메라를 끈다
    await page.getByText("모범 답안 보기").first().click();
    await expect(page.getByText("모범 답안입니다.").first()).toBeVisible();

    const [first] = sentAnswers;
    expect(first.answer).toBe("음 조회가 느려서 어 캐시를 넣었습니다");
    expect(first.signals.seconds).toBeGreaterThan(1);
    expect(first.signals.face).toBe(0); // 테스트 화면에는 얼굴이 없다
    expect(first.signals.gaze).toBeNull();
    expect(first.signals.fillers).toBe(2);
    expect(first.signals.chars_per_min).toBeGreaterThan(0);
  });

  test("답하는 동안 흐트러진 순간만 끝난 뒤 짧은 클립으로 반복해 보여 준다", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeManner);
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();
    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(4000); // 바른 자세의 기준을 잡는 시간

    await page.getByRole("button", { name: "답변 시작하기" }).click();
    for (const [pose, ms] of [["good", 1500], ["gaze", 2000], ["tremble", 3000], ["hands", 4000], ["good", 800]] as const) {
      await setManner(page, pose);
      await page.waitForTimeout(ms);
    }
    await page.evaluate(() => ((window as unknown as { __say: string }).__say = "캐시를 넣었습니다"));
    await page.getByRole("button", { name: "답변 끝내기" }).click();
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect(page.getByRole("figure")).toHaveCount(0); // 진행 중에는 보여 주지 않는다
    await say(page, "자정으로 정했습니다"); // 바르게 답해서 클립이 없다
    await submit(page);

    const clips = page.getByRole("figure");
    await expect(clips).toHaveCount(2);
    await expect(clips.nth(0)).toContainText(/0:0[12] 시선이 벗어났어요$/);
    await expect(clips.nth(1)).toContainText(/0:0[678] 손동작이 컸어요$/); // 떨림은 잡지 않는다
    const video = clips.nth(1).locator("video");
    const at = () => video.evaluate((v: HTMLVideoElement) => v.currentTime);
    await expect.poll(at).toBeGreaterThan(5);
    const times: number[] = [];
    for (let i = 0; i < 24; i++) {
      times.push(await at());
      await page.waitForTimeout(250);
    }
    expect(Math.min(...times)).toBeGreaterThan(4.5); // 앞부분은 나오지 않는다
    expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(2);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(4.6);
    expect(times.some((t, i) => i > 0 && t < times[i - 1])).toBe(true); // 반복한다
    await page.screenshot({ path: test.info().outputPath("clips.png"), fullPage: true });

    await clips.nth(1).getByRole("button", { name: /멈추기/ }).click();
    await expect(clips.nth(1).getByRole("button", { name: /재생하기/ })).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);

    // 화면을 떠나면 녹화본을 지운다
    const url = (await video.getAttribute("src"))!;
    const alive = () => page.evaluate((u) => fetch(u).then(() => true, () => false), url);
    expect(await alive()).toBe(true);
    await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: /담은 공고/ }).click();
    await expect.poll(alive).toBe(false);
  });

  test("끝난 면접은 기록으로 남고, 다시 보면 지난 기록에 쌓인다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await openInterview(page);
    const result = page.getByRole("region", { name: "면접 결과" });
    const past = page.getByRole("region", { name: "지난 면접 기록" });
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await say(page, "첫 답");
    await submit(page);
    await say(page, "둘째 답");
    await submit(page);
    await expect(result).toContainText("70점");
    await expect(past).toHaveCount(0); // 방금 본 결과는 위에 한 번만 보여 준다

    await page.reload();
    await expect(page.getByRole("button", { name: "음성 면접 시작" })).toBeVisible();
    await past.getByText(/12월 24일.*70점/).click();
    await expect(past.getByText("첫 답")).toBeVisible();

    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await say(page, "새 답");
    await submit(page);
    await say(page, "새 둘째 답");
    await submit(page);
    await expect(result.locator("visible=true")).toHaveCount(2); // 방금 본 결과와 펼쳐 둔 지난 기록
    await page.reload();
    await expect(past.getByText(/12월 24일.*70점/)).toHaveCount(2);
    await page.setViewportSize({ width: 375, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath("records.png"), fullPage: true });
  });

  test("음성 면접은 카메라 없이 질문을 듣고 말로 답한다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "ko-KR");
    await page.addInitScript(() => {
      // 카메라를 요청하면 바로 실패하게 해, 마이크만 쓰는지 확인한다
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (c) => (c?.video ? Promise.reject(new DOMException("", "NotAllowedError")) : original(c));
    });
    await openInterview(page);
    await page.getByRole("button", { name: "음성 면접 시작" }).click();

    const room = page.getByRole("region", { name: "면접장" });
    await expect(room.getByRole("heading", { name: "왜 Redis를 썼나요?" })).toBeVisible();
    await expect(room.getByLabel("내 모습")).toBeHidden();
    await expect.poll(() => spoken(page)).toEqual(["왜 Redis를 썼나요?"]);
    await room.getByRole("button", { name: "질문 다시 듣기" }).click();
    await expect.poll(() => spoken(page)).toHaveLength(2);

    await say(page, "조회가 느려서 캐시를 넣었습니다");
    await submit(page);
    await expect(room.getByRole("heading", { name: "만료 시간은 어떻게 정했나요?" })).toBeVisible();
    await expect.poll(async () => (await spoken(page)).at(-1)).toBe("만료 시간은 어떻게 정했나요?");
    await say(page, "자정으로 정했습니다");
    await submit(page);
    await expect(page.getByRole("region", { name: "면접 결과" })).toContainText("70점");

    const [first] = sentAnswers;
    expect(first.signals.face).toBeNull();
    expect(first.signals.gaze).toBeNull();
    expect(first.signals.chars_per_min).toBeGreaterThan(0);
  });

  test("서버가 만든 면접관 목소리를 틀고, 다시 들을 때는 받아 둔 소리를 쓴다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "ko-KR");
    await openInterview(page);
    voice.works = true;
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    const again = page.getByRole("button", { name: "질문 다시 듣기" });
    await expect(page.getByRole("button", { name: "소리 준비 중" })).toBeVisible();
    await expect(page.getByRole("button", { name: "답변 시작하기" })).toBeDisabled(); // 소리가 나오기 전에는 기다린다
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeVisible();
    await expect(again).toBeEnabled(); // 끝까지 읽었다
    await expectMoving(page); // 면접관 원
    await again.click();
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeVisible();
    await page.getByRole("button", { name: "답변 시작하기" }).click(); // 읽는 중에 답하면 바로 멈춘다
    await expect(page.getByText("면접관이 질문하고 있어요.")).toBeHidden();
    await expectMoving(page); // 가짜 마이크의 삑 소리에 막대가 움직인다
    expect(voice.calls).toBe(1);
    expect(await spoken(page)).toEqual([]); // 내장 음성은 쓰지 않는다
  });

  test("움직임을 줄인 기기에서도 내 목소리에 막대가 크게 움직인다", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "ko-KR");
    await openInterview(page);
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await page.getByRole("button", { name: "답변 시작하기" }).click();
    await expect(page.getByText(/답변 중 \d:\d\d/)).toBeVisible();
    // 가장 긴 막대가 화면 높이에서 차지하는 비율. 가짜 마이크는 1초에 한 번 삑 소리를 낸다
    const tallest = () =>
      page.getByRole("region", { name: "면접장" }).locator("canvas").evaluate((c: HTMLCanvasElement) => {
        const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
        let rows = 0;
        for (let y = 0; y < c.height; y++) if (data.subarray(y * c.width * 4, (y + 1) * c.width * 4).some((v, i) => i % 4 === 3 && v > 0)) rows++;
        return rows / c.height;
      });
    await expect.poll(tallest, { intervals: [50] }).toBeGreaterThan(0.3);
  });

  test("한국어 목소리가 없으면 알려 주고 글로 된 질문에 답하게 한다", async ({ page }) => {
    await page.addInitScript(fakeSpeech);
    await page.addInitScript(fakeVoice, "en-US");
    await openInterview(page);
    await page.getByRole("button", { name: "음성 면접 시작" }).click();
    await expect(page.getByText("화면의 질문을 보고 답해 주세요", { exact: false })).toBeVisible();
    expect(await spoken(page)).toEqual([]);
    await expect(page.getByRole("button", { name: "답변 시작하기" })).toBeEnabled();
  });

  test("음성 인식을 못 쓰는 브라우저면 면접을 시작하지 않는다", async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
      delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    });
    await openInterview(page);
    await page.getByRole("button", { name: "화상 면접 시작" }).click();
    await expect(page.getByText("Chrome으로 열어 주세요", { exact: false })).toBeVisible();
    expect(sentAnswers).toEqual([]);
    await expect(page.getByRole("region", { name: "면접장" })).toBeHidden();
  });
});

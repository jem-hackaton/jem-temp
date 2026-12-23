import { expect, test } from "@playwright/test";
import type { Me, SavedPosting } from "../src/lib/types";
import { API, deadline, mockApi, more, posting, POSTINGS, SPEC } from "./board-mock";

test("스펙 등록 → 겹치는 공고 먼저 보기 → 담기 → 갭 분석 → 빼기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/spec");
  await page.getByLabel("이름", { exact: true }).fill("김세종");
  await page.getByRole("button", { name: "백엔드 개발자" }).click();
  await page.getByRole("button", { name: "다음" }).click();
  await page.getByRole("button", { name: "대학교 추가" }).click();
  await page.getByRole("group", { name: "대학교 1" }).getByLabel("학교명").fill("세종대");
  await page.getByRole("button", { name: /기술·링크/ }).click();
  await page.getByLabel("기술 (쉼표로 구분)").fill("Java, ");
  const put = page.waitForRequest((r) => r.method() === "PUT" && r.url().endsWith("/api/spec"));
  await page.getByRole("button", { name: "저장하고 마치기" }).click();
  expect((await put).postDataJSON()).toEqual(SPEC);
  await page.getByRole("link", { name: "나와 겹치는 공고 보기" }).click();

  // JavaScript 공고가 Java로 잘못 잡히지 않고, 겹치는 공고가 마감이 늦어도 먼저 온다
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("서버 인턴");
  await expect(page.getByText(/내 스펙과 겹침/)).toHaveText("내 스펙과 겹침: 백엔드, Java");

  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/); // 공고 찾기에도 같은 이름의 버튼이 있다
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await expect(page.getByText("Docker 경험")).toBeVisible();
  await expect(page.getByText("추정", { exact: true })).toBeVisible();
  await page.getByText("근거 보기").click();
  await expect(page.getByText("기술: Java", { exact: true })).toBeVisible();

  await more(page, "빼기");
  await expect(page.getByText("아직 담은 공고가 없어요.")).toBeVisible();
});

test("담은 공고 → 겹치는 준비를 합친 일정 → 버튼과 끌어서 옮기기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();

  const column = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(page.getByRole("group", { name: "요약" })).toContainText("8시간");
  await expect(page.getByRole("region", { name: "먼저 할 일" })).toContainText("Docker 익히기");
  await expect(column("할 일").getByText(/공고 2개 공통/).first()).toBeVisible();

  // 카드를 누르면 공통 문항과 등록한 공고가 모두 나온다
  await column("할 일").getByRole("button", { name: "자소서 공통 문항 쓰기", exact: true }).click();
  const essay = page.getByRole("dialog", { name: "자소서 공통 문항 쓰기" });
  await expect(essay.getByText("성장 과정과 가치관")).toBeVisible();
  await expect(essay.getByText("협업 경험을 써 주세요.").first()).toBeVisible();
  await essay.getByRole("button", { name: "닫기" }).click();
  const filter = page.getByRole("region", { name: "공고별로 보기" });
  await expect(filter.getByRole("button")).toHaveText([/전체/, /D-2, 남은 준비 3개/, /D-9, 남은 준비 2개/]);
  await filter.getByRole("button", { name: /D-9/ }).click();
  await expect(page.getByRole("heading", { name: "지원서 제출하기" })).toHaveCount(0);
  await filter.getByRole("button", { name: /전체/ }).click();

  await page.getByRole("button", { name: "Docker 익히기 시작" }).click();
  await expect(column("진행 중").getByRole("heading", { name: "Docker 익히기" })).toBeVisible();

  await page.setViewportSize({ width: 1280, height: 2400 }); // 누른 채로 스크롤되면 옆 카드가 잡힌다
  await column("할 일").getByRole("listitem").filter({ hasText: "지원서 제출하기" }).dragTo(column("완료"));
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();

  await page.reload();
  await expect(column("완료").getByRole("heading", { name: "지원서 제출하기" })).toBeVisible();
});

test("자소서 초안 → 평가 → 질문에 답해 개선 → 점수 변화", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/); // 공고 찾기에도 같은 이름의 버튼이 있다
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("link", { name: "자소서 준비" }).click();

  await page.getByRole("textbox", { name: "문항", exact: true }).fill("협업 경험");
  await page.getByLabel("최대 글자 수").fill("700");
  await page.getByRole("button", { name: "문항 추가" }).click();

  const answer = page.getByRole("textbox", { name: "협업 경험" });
  await expect(answer).toBeVisible();
  await page.getByRole("button", { name: "초안 쓰기" }).click();
  await expect(answer).toHaveValue(/API 형식을 맞췄습니다/);
  await expect(page.getByText("내 생각과 맞는지 확인할 문장 1개")).toBeVisible();

  await page.getByRole("button", { name: "평가받기" }).click();
  await expect(page.getByRole("region", { name: "평가" })).toContainText("68점");
  await expect(page.getByText("오류가 얼마나 줄었나요?")).toBeVisible();

  await page.getByLabel("질문의 답이나 더 넣을 내용").fill("오류가 6건에서 1건으로 줄었습니다.");
  await page.getByRole("button", { name: "개선 반영" }).click();
  await expect(page.getByRole("region", { name: "평가" })).toContainText("68점 → 84점");
  await expect(answer).toHaveValue("오류가 6건에서 1건으로 줄었습니다.");

  await page.reload();
  await expect(answer).toHaveValue("오류가 6건에서 1건으로 줄었습니다.");
});

test("자소서 문항 추가 → 수정해도 쓰던 글 유지 → 삭제", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/); // 공고 찾기에도 같은 이름의 버튼이 있다
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("link", { name: "자소서 준비" }).click();

  const add = async (text: string, limit: string) => {
    await page.getByRole("textbox", { name: "문항", exact: true }).fill(text);
    await page.getByLabel("최대 글자 수").fill(limit);
    await page.getByRole("button", { name: "문항 추가" }).click();
    await expect(page.getByRole("textbox", { name: text })).toBeVisible();
  };
  await add("지원 동기", "500");
  await page.getByRole("button", { name: "문항 추가" }).click();
  await add("협업 경험", "");

  await page.getByRole("link", { name: /지원 동기/ }).click();
  await page.getByRole("textbox", { name: "지원 동기" }).fill("아직 저장하지 않은 글");
  await page.getByRole("button", { name: "고른 문항 수정" }).click();
  await page.getByRole("textbox", { name: "문항", exact: true }).fill("지원 이유");
  await page.getByLabel("최대 글자 수").fill("5");
  await page.getByRole("button", { name: "저장" }).click();
  await expect(page.getByRole("textbox", { name: "지원 이유" })).toHaveValue("아직 저장하지 않은 글");
  await expect(page.getByText("12 / 5자")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "고른 문항 삭제" }).click();
  await expect(page.getByRole("link", { name: /지원 이유/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "협업 경험" })).toBeVisible();
});


test("담은 공고 → 정렬을 바꾸고, 지원 상태로 거르고, 상태는 공고 창에서만 본다", async ({ page }) => {
  await mockApi(page);
  const item = (id: string, due: string, score: number, over: Partial<SavedPosting> = {}): SavedPosting => ({
    posting: { ...POSTINGS[0], id, title: id, deadline: due },
    saved_at: "2026-12-23", source_text: null, stages: [{ name: "서류", result: null }, { name: "면접", result: null }], rejected: false, passed: false, record: null,
    analysis: { summary: "", requirements: [], essay_questions: [], schedule: [], score, basis: "original", stale: false },
    ...over,
  });
  const saved = [
    item("급한 공고", deadline(2), 30),
    item("잘 맞는 공고", deadline(20), 80),
    item("결과 기다리는 공고", deadline(-3), 50, { stages: [{ name: "서류", result: "passed" }, { name: "면접", result: null }] }),
    item("지나간 공고", deadline(-1), 90),
    item("떨어진 공고", deadline(5), 90, { stages: [{ name: "서류", result: "rejected" }], rejected: true }),
    item("붙은 공고", deadline(-9), 10, { stages: [{ name: "서류", result: "passed" }], passed: true }),
  ];
  await page.route("**/api/me", (r) => r.fulfill({ json: { spec: SPEC, saved, storage: "supabase" } satisfies Me }));
  await page.goto("/saved");
  const list = page.getByRole("list", { name: "담은 공고" });
  const titles = list.getByRole("heading");
  // 마감 3일 이내는 점수가 낮아도 맨 위, 불합격은 점수가 높아도 맨 뒤
  await expect(titles).toHaveText(["급한 공고", "지나간 공고", "잘 맞는 공고", "결과 기다리는 공고", "붙은 공고", "떨어진 공고"]);
  await page.getByRole("button", { name: "마감 빠른 순" }).click();
  await expect(titles).toHaveText(["급한 공고", "붙은 공고", "결과 기다리는 공고", "지나간 공고", "잘 맞는 공고", "떨어진 공고"]);
  await expect(page.getByLabel("지원 요약")).toHaveText("지원 3곳, 서류 합격 1곳, 면접 대기 1곳, 최종 합격 1곳, 불합격 1곳");

  // 목록에는 전형 상태와 합격/불합격이 없고, 공고를 누르면 보인다. 마감이 지났는데 결과가 없으면 묻는다
  await expect(list.getByText(/1차|2차|합격|준비 중|결과 대기|나왔나요/)).toHaveCount(0);
  await expect(list.getByRole("button")).toHaveCount(6); // 공고 제목뿐이다
  for (const [name, status] of [["급한 공고", "1차 서류 준비 중"], ["지나간 공고", "서류 결과가 나왔나요?"], ["결과 기다리는 공고", "2차 면접 결과 대기"], ["떨어진 공고", "1차 서류 불합격"], ["붙은 공고", "최종 합격"]]) {
    await list.getByRole("button", { name, exact: true }).click();
    const dialog = page.getByRole("dialog", { name });
    await expect(dialog.getByText(status, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /1차 서류 불합격/ })).toBeVisible();
    await dialog.getByRole("button", { name: "닫기" }).click();
    await expect(dialog).toBeHidden();
  }

  const pick = (name: string) => page.getByRole("group", { name: "지원 상태" }).getByRole("button", { name, exact: true }).click();
  await pick("준비 중 2");
  await expect(titles).toHaveText(["급한 공고", "잘 맞는 공고"]);
  await pick("결과 대기 2");
  await expect(titles).toHaveText(["결과 기다리는 공고", "지나간 공고"]);
  await pick("합격 1");
  await expect(titles).toHaveText(["붙은 공고"]);
  await pick("끝난 공고 1");
  await expect(titles).toHaveText(["떨어진 공고"]);
  await page.setViewportSize({ width: 375, height: 800 });
  await pick("전체 6");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("불합격 → 남은 준비 → 조금만 더하면 되는 공고 담기", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: /담은 공고/ }).click();
  await expect(page).toHaveURL(/\/saved$/); // 공고 찾기에도 같은 이름의 버튼이 있다
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  await page.getByRole("button", { name: "회사 1차 서류 불합격" }).click();

  const panel = page.getByRole("region", { name: "남은 준비" });
  await expect(panel).toContainText("여기에 쓴 21시간 중 16시간은 남아 있어요.");
  await page.getByRole("button", { name: "이 준비로 갈 수 있는 공고 찾기" }).click();
  await expect(panel).toContainText("+5시간");
  await panel.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await expect(panel.getByRole("link", { name: "일정 보기" })).toBeVisible();

  await page.getByRole("button", { name: "회사 1차 서류 불합격" }).click(); // 다시 누르면 취소된다
  await expect(panel).toBeHidden();
});

test("지원 기록 → 면접 질문, 자소서를 남기고 다시 열어 고친다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.goto("/saved");
  await page.getByRole("button", { name: "프론트엔드 채용", exact: true }).click();
  await more(page, "지원 기록");
  await page.getByLabel("실제로 받은 면접 질문").fill("인덱스란?\n협업 경험은?");
  await page.getByLabel("제출한 자기소개서").fill("동아리에서 배웠습니다.");
  await page.getByRole("button", { name: "기록 저장" }).click();
  await more(page, "지원 기록");
  await expect(page.getByLabel("실제로 받은 면접 질문")).toHaveValue("인덱스란?\n협업 경험은?");
});

test("일정에서 효과가 큰 준비, 안 쓴 경험, 반복된 부족을 알려 준다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "프론트엔드 채용 담기" }).click();
  await page.goto("/plan");
  await page.getByRole("tab", { name: "시간 배분" }).click();
  const found = page.getByRole("region", { name: "내 기록에서 찾은 것" });
  await expect(found.getByText("공고 2개의 부족한 요건이 채워져요.")).toBeVisible();
  await expect(found.getByText("33점 → 67점")).toBeVisible();
  await expect(found.getByRole("link", { name: "프론트엔드 채용 자소서 쓰기" })).toBeVisible();
  await expect(found.getByText("불합격한 공고 2개에서 부족했어요.")).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("공부법 안내 → 할 일을 모두 체크하면 카드 완료", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("button", { name: "Docker 익히기", exact: true }).click();
  await page.getByRole("link", { name: "AI와 공부하기" }).click();
  await expect(page.getByRole("region", { name: "전체 공부법" })).toContainText("컨테이너 익히기"); // 열면 바로 만든다
  await expect(page.getByRole("link", { name: "첫 Dockerfile 쓰기" })).toBeVisible();

  await page.getByRole("link", { name: "일정으로 돌아가기" }).click();
  const today = page.getByRole("region", { name: "오늘 할 공부" });
  await expect(today).toContainText("이미지와 컨테이너");
  await today.getByRole("link", { name: "Docker 익히기 이어서 공부하기" }).click();
  await page.getByRole("checkbox", { name: "실행하기" }).click(); // 저장한 뒤에 체크된다
  await expect(page.getByText("일정의 카드를 완료로 옮겼어요.", { exact: false })).toBeVisible();

  await page.getByRole("link", { name: "일정으로 돌아가기" }).click();
  await expect(page.getByRole("region", { name: "완료", exact: true })).toContainText("Docker 익히기");
});

test("자격증 추천 → 고른 것만 일정에 추가", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("tab", { name: "자격증" }).click();
  await page.getByRole("button", { name: "자격증 추천받기" }).click();
  const advice = page.getByRole("region", { name: "자격증 추천" });
  await expect(advice.getByRole("listitem")).toContainText([/1순위 핵심 업무와 잘 맞아요.*SQLD/, /2순위 일부 업무에 도움이 돼요.*AWS Cloud Practitioner/]);
  const todo = page.getByRole("region", { name: "할 일", exact: true });
  await advice.getByRole("button", { name: "SQLD 일정에 넣기" }).click();
  await expect(advice.getByRole("link", { name: /공부하러 가기/ })).toHaveAttribute("href", "/study?card=sqld");
  await page.getByRole("tab", { name: "할 일" }).click();
  await expect(todo).toContainText("SQLD 준비하기");
});

test("CS 키워드 추천 → 눌러서 설명과 예상 질문 보기, 다시 열어도 남는다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴 담기" }).click();
  await page.getByRole("link", { name: "일정 관리", exact: true }).click();
  await page.getByRole("tab", { name: "자격증·키워드" }).click();
  const advice = page.getByRole("region", { name: "추천 CS 키워드" });
  await advice.getByRole("button", { name: "키워드 추천받기" }).click();

  const keyword = advice.getByRole("button", { name: /트랜잭션 격리 수준/ });
  await expect(keyword).toContainText("도움이 되는 공고: 회사");
  await keyword.click();
  await expect(keyword).toHaveAttribute("aria-expanded", "true");
  const answer = advice.getByText("잠금이 늘어 동시에 처리하는 양이 줄어요.");
  await expect(answer).toBeHidden();
  await advice.getByText("격리 수준을 높이면 무엇이 느려지나요?").click();
  await expect(answer).toBeVisible();
  await expect(advice.getByText("주문 프로젝트에서 재고를 맞춘 경험을 말해 보세요.")).toBeVisible();
  await expect(advice.getByRole("link", { name: "PostgreSQL 트랜잭션" })).toBeVisible();

  await advice.getByRole("button", { name: /코딩테스트/ }).click();
  await advice.getByRole("button", { name: /해시/ }).click();
  await expect(advice.getByRole("link", { name: "폰켓몬" })).toHaveAttribute("href", "https://school.programmers.co.kr/learn/courses/30/lessons/1845");

  await page.reload();
  await page.getByRole("tab", { name: "자격증·키워드" }).click();
  await expect(advice.getByRole("button", { name: /트랜잭션 격리 수준/ })).toBeVisible();
});

test("유형과 검색어로 공고를 거른다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["프론트엔드 채용", "서버 인턴"]);
  await expect(page.getByRole("region", { name: "시작 안내" })).toHaveCount(0); // 스펙이 없어도 등록하라는 안내로 목록을 밀지 않는다
  await page.getByRole("button", { name: /채용연계형 인턴/ }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["서버 인턴"]);
  await page.getByLabel("공고 검색").fill("없는 회사");
  await expect(page.getByText("조건에 맞는 공고가 없어요.", { exact: false })).toBeVisible();
});

test("마감일이 달력에 없는 날짜면 확인이 필요하다고 알린다", async ({ page }) => {
  await mockApi(page);
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { postings: [posting("bad", "날짜가 잘못된 공고", { deadline: "2026-12-98" })], sources: [] },
    }),
  );
  await page.goto("/postings");
  const row = page.getByRole("listitem").filter({ hasText: "날짜가 잘못된 공고" });
  await expect(row).toContainText("확인 필요");
  await expect(row).not.toContainText("NaN");
  await expect(row).not.toContainText("상시");
});

test("지원 페이지가 없어진 공고는 마감된 것 같다고 알린다", async ({ page }) => {
  await mockApi(page);
  const details = { "지원 자격": "Java 경험\nSQL 경험", "상세 출처": "공식 페이지 아님, 확인 필요\nhttps://example.com/jobs/1" };
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { postings: [posting("gone", "내려간 공고", { closed: true }), posting("open", "열린 공고", { details })], sources: [] },
    }),
  );
  await page.goto("/postings");
  const row = (title: string) => page.getByRole("listitem").filter({ hasText: title });
  await expect(row("내려간 공고")).toContainText("마감된 것 같아요");
  await expect(row("열린 공고")).not.toContainText("마감된 것 같아요");
  await page.getByRole("button", { name: "열린 공고", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "열린 공고" }).getByText("공식 페이지 아님, 확인 필요")).toBeVisible();
});

test("공고를 누르면 모달로 열리고, 담고, 넘기고, 링크와 뒤로 가기로 여닫는다", async ({ page }) => {
  await mockApi(page);
  const postings = Array.from({ length: 12 }, (_, i) => posting(`n${i + 1}`, `공고 ${i + 1}번`, { url: `https://example.com/${i + 1}`, details: { "지원 자격": `자격 ${i + 1}\n`.repeat(80) } }));
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings, sources: [] } }),
  );
  await page.goto("/postings");
  const card = (n: number) => page.getByRole("button", { name: `공고 ${n}번`, exact: true });
  const modal = (n: number) => page.getByRole("dialog", { name: `공고 ${n}번` });

  // 열어도 목록의 카드 높이는 그대로다
  const items = page.locator("li.panel");
  await expect(items).toHaveCount(10);
  const height = (await items.first().boundingBox())!.height;
  await card(10).click();
  await expect(modal(10)).toBeVisible();
  await expect(page).toHaveURL(/\/postings\?posting=n10$/);
  await expect(modal(10).getByRole("link", { name: "공고 원문" })).toHaveAttribute("href", "https://example.com/10");
  expect((await items.first().boundingBox())!.height).toBe(height);

  // 키보드와 버튼으로 넘기면 다음 쪽까지 이어지고, 끝에서 멈춘다
  await page.keyboard.press("ArrowRight");
  await expect(modal(11)).toContainText("11 / 12");
  await modal(11).getByRole("button", { name: "다음 공고" }).click();
  await expect(modal(12).getByRole("button", { name: "다음 공고" })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("ArrowRight");
  await expect(modal(12)).toBeVisible();

  // 닫으면 마지막에 본 공고로 초점이 돌아간다
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/postings$/);
  await expect(card(12)).toBeFocused();

  // 뒤로 가기로 닫힌다
  await card(11).click();
  await expect(modal(11)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/postings$/);

  // 링크로 바로 들어와도 열리고, 닫으면 목록에 남는다
  await page.goto("/postings?posting=n2");
  await expect(modal(2)).toBeVisible();
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await modal(2).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await expect(modal(2).getByRole("button", { name: "닫기" })).toBeInViewport();
    await expect(modal(2).getByRole("button", { name: "다음 공고" })).toBeInViewport();
  }
  await modal(2).getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/postings$/);

  await page.goto("/postings?posting=none");
  await expect(page.getByText("링크의 공고를 찾지 못했어요.", { exact: false })).toBeVisible();
});

test("모달에서 담으면 창은 그대로 두고 담은 공고로 이어 준다", async ({ page }) => {
  await mockApi(page);
  await page.goto("/postings");
  await page.getByRole("button", { name: "서버 인턴", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "서버 인턴" });
  await expect(modal.getByRole("link", { name: "담은 공고에서 보기" })).toHaveCount(0);
  await modal.getByRole("button", { name: "서버 인턴 담기" }).click();
  await expect(modal.getByRole("button", { name: "서버 인턴 빼기" })).toBeVisible();
  await modal.getByRole("link", { name: "담은 공고에서 보기" }).click();
  await expect(page).toHaveURL(/\/saved$/);
  // 담은 공고의 창이 바로 열리고, 닫으면 다시 열리지 않는다
  const savedModal = page.getByRole("dialog", { name: "서버 인턴" });
  await expect(savedModal.getByRole("region", { name: "전형 결과" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await savedModal.getByRole("button", { name: "닫기" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("공고를 10개씩 나눠 보여주고 페이지를 넘긴다", async ({ page }) => {
  await mockApi(page);
  const postings = Array.from({ length: 12 }, (_, i) => posting(`n${i + 1}`, `공고 ${i + 1}`, {}));
  await page.route("http://localhost:8000/api/postings", (route) =>
    route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { postings, sources: [] } }),
  );
  await page.goto("/postings");
  const titles = page.getByRole("heading", { level: 2 });
  const pager = page.getByRole("navigation", { name: "공고 페이지" });
  await expect(titles).toHaveCount(10);
  await pager.getByRole("button", { name: "다음" }).click();
  await expect(titles).toHaveText(["공고 11", "공고 12"]);
  await expect(titles.first()).toBeInViewport();
  await expect(pager.getByRole("button", { name: "다음" })).toBeDisabled();
  // 검색하면 첫 페이지로 돌아간다
  await page.getByLabel("공고 검색").fill("공고");
  await expect(pager).toContainText("1 / 2");
  await expect(titles).toHaveCount(10);
});

test("서버에 연결하지 못하면 안내하고 다시 불러올 수 있다", async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await page.goto("/postings");
  await expect(page.getByText("서버에 연결하지 못했어요.", { exact: false })).toBeVisible();
  await page.unroute(API);
  await mockApi(page);
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();
});

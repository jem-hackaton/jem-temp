# 공통 작업 규칙

3명이 각자 Claude Code로 같은 레포에서 동시에 개발한다. 목표는 충돌 없이 자주 합치는 것이다.

## 사용자에게 최대한 많이 질문한다

- 작업을 시작하기 전에 요구사항, 범위, 가정, 선택지, 완료 기준 중 불분명한 것을 **모두 질문으로 정리해서 먼저 묻는다.** 답을 받은 뒤 진행한다.
- 해석이 둘 이상이면 고르지 말고 선택지와 장단점을 보여주고 묻는다. 추천안이 있으면 추천 이유와 함께 제시한다.
- 작업 중에도 새로운 판단(구조, 이름, 라이브러리, UI 문구, 데이터 형태, 다른 담당 영역에 영향을 주는 변경)이 필요해지면 멈추고 묻는다.
- 추측으로 진행하지 않는다. 사용자가 "알아서 해"라고 한 부분만 기본값으로 진행하고, 무엇을 가정했는지 결과에 적는다.
- 질문은 한 번에 모아서, 각 질문만 읽어도 이해되게 구체적으로 쓴다.

## 언제 어떤 문서를 볼지

필요한 상황에 해당하는 문서만 읽는다.

| 상황 | 문서 |
|---|---|
| 개발 작업을 시작할 때 | `TASKS.md` (담당자, 담당 폴더, 완료 기준) |
| 주제, 제출 방법, 주최 측 안내를 확인할 때 | `docs/2026-15th-topic-and-briefing.md` |
| 일정, 제출물, 심사 기준을 확인할 때 | `docs/2026-15th-ai-sw-hackathon-info.md` |
| 기술이나 구조를 정하거나 바꿀 때 | `docs/adr/` (작성 규칙은 `docs/adr/README.md`) |
| 이상하게 동작하거나 막혔을 때 | 이 문서의 "Gotchas" |
| 서비스 기능과 범위를 확인할 때 | `docs/idea-spec.md` |
| 프론트 화면을 만들거나 고칠 때 | `docs/design.md` |
| 아이디어 회의를 할 때 | `docs/2026-15th-topic-candidates.md` |

`TASKS.md`는 뼈대를 만들 때 생성한다. 아직 없으면 사용자에게 담당 범위를 물어본다.

## 실행

- 설치: 백엔드 `cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt` (macOS: `.venv/bin/pip`), 프론트 `cd frontend && npm install`
- 실행: 백엔드 `cd backend && .venv/Scripts/python -m uvicorn app.main:app --reload --port 8000`, 프론트 `cd frontend && npm run dev`
- 빌드 확인: `cd frontend && npm run typecheck && npm run lint && npm run build`
- 환경 변수: `backend/.env.example` → `backend/.env`, `frontend/.env.example` → `frontend/.env.local`
- 자세한 안내는 `README.md`

## 라이브러리 문서: Context7 필수

- 라이브러리, 프레임워크, SDK, CLI, 클라우드 서비스(Next.js, shadcn/ui, FastAPI, Pydantic, Supabase, Anthropic SDK, Playwright, Render, Vercel 등)의 코드나 설정을 쓰기 전에, 그리고 그 API·옵션·버전에 대해 답하기 전에 **반드시 Context7 MCP로 최신 문서를 확인한다.** 익숙한 라이브러리라도 확인한다. 학습 데이터가 오래됐을 수 있다.
- 순서: `resolve-library-id`로 라이브러리 ID를 찾고 → `query-docs`로 필요한 주제만 조회한다. `package.json`이나 `requirements.txt`에 버전이 있으면 그 버전으로 조회한다.
- 웹 검색보다 Context7을 먼저 쓴다. Context7에 없거나 오류가 나면 그 사실을 사용자에게 말하고 진행한다.
- Context7 MCP는 레포 루트의 `.mcp.json`에 등록돼 있다. Claude Code에서 처음 열 때 승인하고, `/mcp`로 연결됐는지 확인한다.
- Next.js 작업은 `frontend/AGENTS.md`도 따른다.

## 개발 우선순위

- 시연 시나리오에 나오는 기능을 먼저 만든다. 시나리오에 없는 기능은 만들지 말고 제안만 한다.
- 다른 담당자의 기능이 아직 없으면 공통 데이터 타입에 맞춘 가짜 데이터로 진행한다.
- 외부 API를 쓰는 시연 기능에는 실패 시 보여줄 예시 데이터를 준비하고, 화면에 예시 데이터임을 표시한다.
- 기능 동결 시각(미정) 이후에는 새 기능을 추가하지 않고 버그만 고친다.

## 작업 범위

- 작업 전에 `git config user.name`을 `TASKS.md`의 담당자 표와 대조해 담당자를 확인한다. 확인되지 않을 때만 사용자에게 물어본다.
- 담당 폴더 안의 파일만 수정한다. 다른 폴더를 고쳐야 하면 수정하지 말고, 누구에게 무엇을 요청할지 알려준다.
- 공통 파일(공통 데이터 타입(`backend/app/schemas.py`, `frontend/src/lib/types.ts`), 패키지 설정, 공통 레이아웃, `AGENTS.md`, `.mcp.json`, `TASKS.md`)은 팀원과 합의했는지 사용자에게 확인한 뒤 수정한다.
  - 예외: 패키지 추가와 `TASKS.md`의 본인 항목 상태 변경은 합의 없이 할 수 있다. 패키지를 추가하면 팀원에게 알리도록 사용자에게 말한다.
- 공통 파일 변경은 기능 작업과 섞지 않고 따로 커밋해 바로 합친다.
- 요청과 관련 없는 리팩터링, 파일 이동, 전체 포맷팅을 하지 않는다.
- 규칙 파일은 `AGENTS.md` 하나만 쓴다. `CLAUDE.md`를 만들지 않는다 (`/init` 포함). `CLAUDE.md`가 있으면 Claude Code가 `AGENTS.md`를 읽지 않는다.

## Git

`main`은 항상 실행되는 상태로 유지하고, 직접 커밋하지 않는다. 최초 뼈대만 예외로 한 명이 `main`에 직접 커밋하고, 나머지는 pull 받은 뒤 시작한다.

1. **시작:** `git switch main` → `git pull` → `git switch -c feat/기능이름`
2. **커밋:** 동작하는 단위로 작게 한다. 메시지는 `feat: 질문 화면 추가`처럼 `feat`, `fix`, `docs`, `chore` 중 하나와 한국어 설명으로 쓴다.
3. **합치기 전:** `git fetch` → `git merge origin/main` → 충돌 해결 → 앱 실행 확인
4. **합치기:** 사용자가 합치라고 하면 `git switch main` → `git pull` → `git merge feat/기능이름` → `git push`
5. **합친 후:** 팀원에게 pull 받으라고 알리도록 사용자에게 말하고, 다음 기능은 새 브랜치에서 시작한다.

- 브랜치 하나에는 기능 하나만 담고, 끝나는 대로 합친다.
- `rebase`와 `push --force`를 쓰지 않는다.
- `git pull`은 merge 방식으로 한다. 각자 처음 한 번 `git config pull.rebase false`를 실행한다.
- push가 거절되면 `git pull` 후 앱 실행을 다시 확인하고 push한다.
- 충돌이 나면 양쪽 변경을 모두 살린다. 둘 중 하나를 버려야 하면 사용자에게 먼저 물어본다.
- 패키지 잠금 파일이 충돌하면 직접 편집하지 말고 패키지 매니저로 다시 생성한다.
- `.env`와 API 키는 커밋하지 않는다. 새 환경 변수는 이름만 `.env.example`에 적는다.

## 프로젝트

- **주제**: 일상 속 시간과 자원의 낭비를 줄여라 (대학·지역사회·일상의 기다림, 반복작업, 자원낭비). 자세한 내용은 `docs/2026-15th-topic-and-briefing.md`
- **우리 팀의 주제 해석 / 한 줄 컨셉**: TODO
- **페르소나**: TODO (가상 사용자 1명. 데이터는 `fixtures/persona.json`)
- **시연 시나리오**: TODO (1. … 2. … 3. …)

## 스택

| 영역 | 기술 | 배포 |
|---|---|---|
| 프론트 | Next.js 16 (App Router) + TypeScript + Tailwind v4 + shadcn/ui (base-nova) | Vercel (`frontend/`) |
| 백엔드 | Python + FastAPI + Pydantic v2 + OpenAI SDK / Anthropic SDK | Render (`render.yaml`, `backend/`) |
| DB | Supabase | 프론트는 publishable key, 백엔드는 secret key |
| LLM | `LLM_PROVIDER=openai`(기본): `gpt-6-luna` (env `OPENAI_MODEL`, Responses API) / `anthropic`: `claude-opus-5-5` (env `CLAUDE_MODEL`) | |

- **배포 기준**: `jem-hackaton/jem-temp`(공개)의 `main`에 합치면 Render(`backend/`)와 Vercel(`frontend/`)이 자동 배포한다. 다른 레포(jem-solo, eunji)에 push해도 배포되지 않는다. 커밋은 GitHub 계정에 연결된 이메일로 한다 (ADR 0012).

## API 계약 (공통 데이터 타입)

- 원본: `backend/app/schemas.py` ↔ `frontend/src/lib/types.ts`. 바꾸면 양쪽을 같이 고친다.
- `POST /api/agent/run` `{message, session_id?}` → SSE 이벤트 스트림. 직전 `session` 이벤트의 `session_id`를 보내면 같은 대화를 이어간다. 서버에 없는 세션이면 새 대화로 시작하고 `notice`를 보낸다.
- `POST /api/agent/approve` `{session_id, approved, feedback?}` → SSE 이벤트 스트림
- `POST /api/reset` `{session_id?}`: 그 세션만 지운다. `GET /health`
- `POST /api/plan/cards/{id}/reuse` `{apply}`: 완료한 카드 재사용 제안을 적용하거나 거절. `POST /api/plan/transfer` `{from_id, to_id}`: 불합격한 공고에서 환승. 둘 다 `PlanView`를 돌려준다 (ADR 0019)
- `/api/agent/*`, `/api/reset`과 아래 API는 `Authorization: Bearer <Supabase 로그인 토큰>` 헤더가 필요하다(없거나 틀리면 401). `GET /api/postings`만 로그인 없이 쓴다. 새 엔드포인트는 `app/auth.py`의 `UserId`를 받는다.
  - `GET /api/postings`: 모집 중인 공고와 출처별 실시간 여부. `GET /api/me`: 내 스펙, 담은 공고
  - `POST /api/spec/parse` `{text}` → 스펙 초안(저장 안 함). `PUT /api/spec`: 저장(`portfolio`는 무시). 인적사항은 저장만 하고 LLM에 보내지 않는다 (ADR 0022)
  - `/api/spec/portfolio`: `PUT` PDF 올리기(multipart `file`, 10MB), `GET` 내려받기, `DELETE` 삭제. PDF에서 뽑은 글자는 `spec.portfolio.text`에 저장해 LLM의 근거로 쓴다
  - `POST /api/saved` `{posting_id}`, `POST /api/saved/import` `{text, url?}`, `POST /api/saved/{id}/analyze` `{text?}`, `DELETE /api/saved/{id}`
  - `GET /api/plan`: 준비 일정(카드, 먼저 할 일, 오늘 할 공부, 주의). `POST /api/plan/sync`: 새 요건을 기존 카드와 합침(LLM). `PATCH /api/plan/cards/{id}` `{status}`: 카드 옮기기. `PATCH /api/plan` `{daily_hours}`: 하루 준비 시간(1~8). 공고별 예상 시간(`prices`)과 시간 잔액(`budget`)은 코드가 계산해 일정 응답에 담는다 (ADR 0020)
  - `POST /api/plan/certs`: 담은 공고에 도움이 될 자격증을 맞는 순서로 최대 6개 추천(LLM, 저장 안 함. `fit`은 `named`/`high`/`some`, ADR 0037). `POST /api/plan/certs/{exam_id}` `{posting_ids}`: 고른 자격증을 일정에 넣기
  - `/api/plan/keywords` (ADR 0039): `GET` 마지막으로 추천받은 면접·코딩테스트 키워드(없으면 null), `POST` 담은 공고 전체로 새로 추천해 저장(LLM, 모집 중인 공고가 없으면 409). `POST /api/plan/keywords/{id}`: 설명과 예상 질문을 처음 열 때 만들어 저장. 코딩테스트 문제는 `fixtures/coding_problems.json`에서만 고른다
  - `POST /api/saved/{id}/questions` `{text, limit}`: 자소서 문항 직접 추가(`limit`은 최대 글자 수, 없으면 null). `PUT`, `DELETE .../questions/{question_id}`: 수정(답 유지), 삭제(답도 삭제). 모두 `GET .../documents`와 같은 응답
  - `GET /api/saved/{id}/documents`: 문항별 자소서. `POST` 같은 주소 `{question, action, text, note}` → 글 하나(`action`은 `draft`/`evaluate`/`improve`/`restore`)
  - `POST /api/saved/{id}/interview` `{action, answer, signals?}` (`start`/`answer`/`finish`) → 면접 진행 상태. 평가는 끝난 뒤에만 나온다. 끝난 면접은 `GET .../documents`의 `interviews`에 쌓이고 `interview`에는 진행 중인 것만 있다 (ADR 0031). `signals`는 답하는 동안 브라우저가 웹캠(MediaPipe)과 음성 인식으로 잰 태도 수치(`AnswerSignals`)이고, 영상과 소리는 보내지 않는다 (ADR 0015)
  - `PUT /api/saved/{id}/record` `{result, stage, interview_questions, essay}`: 실제 지원 기록. `result`와 `stage`는 전형 단계(`stages`)에도 맞추고, 단계를 바꾸면 기록에도 맞춘다
  - `GET /api/insights`: 공고, 준비 카드, 경험, 자소서, 지원 기록을 이어서 찾은 것 (LLM 없이 계산, ADR 0018)
  - `PATCH /api/saved/{id}` `{rejected}` 또는 `{stages}`: 전형 단계(1차, 2차, n차)별 결과. 한 단계라도 불합격이면 `rejected`, 모두 합격이면 `passed`로 서버가 정한다. `GET /api/saved/{id}/recycle`: 남은 준비 시간. `POST` 같은 주소 → 그 준비로 갈 수 있는 공고와 추가 시간
  - `/api/plan/cards/{id}/study`: `GET` 공부 루틴, `POST` 전체 공부법과 날짜별 할 일 만들기, `PATCH .../{n}/tasks/{i}` `{done}` 할 일 체크, `PATCH .../{n}` `{done}` 할 일 목록이 없는 예전 루틴의 하루 끝내기 (ADR 0029). 학습 사이트는 `fixtures/study_sites.json`에서만 고른다
  - `/api/crew` (ADR 0036): `GET` 내 크루(없으면 null), `POST` `{name, member_name}` 만들기, `GET /invite/{code}` 초대 확인, `POST /join` `{code, member_name}`, `DELETE /me` 나가기, `PUT /me/share` `{progress, postings, spec, essays}` 공개 설정, `POST /cheer` `{news_id, on}`, `GET /members/{id}` 크루원이 공개한 내용. 공개 범위는 `app/jobs/crew.py`에서만 거르고, 새로 보여 줄 것도 여기에 넣는다
- `GET /.well-known/poppy.json`: 개인 AI 에이전트용 공개 문서(Poppy 1.0). 공고 조회만 공개하고 사용자별 API는 넣지 않는다
- SSE 이벤트 `type`: `session` | `step` | `text` | `text_reset` | `notice` | `approval_request` | `done` | `error`
  - `text_reset {chars}`: 방금 보낸 텍스트의 마지막 `chars` 글자(UTF-16 길이)를 지우라는 신호 (서버가 같은 턴을 재시도할 때)
  - 스트림은 `done` / `error` / `approval_request` 중 하나로 끝나야 한다. 없이 끊기면 프론트는 "다시 보내기"를 보여준다.

## 구현 규칙

- 새 에이전트 도구는 `backend/app/agent/tools.py`의 `TOOLS`에 추가한다. 입력은 `ToolInput`을 상속한 Pydantic 모델로 만든다. 되돌리기 어려운 작업에는 `requires_approval=True`를 붙인다.
- 단발성 분류·요약·추출에는 `generate_structured(prompt, PydanticModel)`을 쓴다.
- LLM 호출은 `backend/app/llm/providers.py`의 제공사 어댑터에서만 한다. `loop.py`는 제공사와 무관하게 쓰고, 대화 기록은 우리 서버 세션에 둔다 (OpenAI `previous_response_id` 안 씀). 실제 API 확인은 `backend/scripts/smoke_live.py` (과금됨).
- 서버 디스크에 상태를 저장하지 않는다 (Render는 재시작하면 파일이 사라진다). Supabase나 커밋된 `fixtures/`를 쓴다.

## 테스트

- 백엔드 (pytest): `cd backend && .venv/Scripts/python -m pytest` (macOS: `.venv/bin/python`)
  - LLM은 `tests/conftest.py`의 `fake_claude(turn(...), ...)` / `fake_openai(o_response(...), ...)`로 대체한다. 테스트에서 실제 API를 호출하지 않는다.
  - 새 도구나 엔드포인트를 만들면 `tests/`에 테스트를 추가한다.
- E2E (Playwright): `cd frontend && npm run test:e2e` (처음 한 번 `npx playwright install chromium`)
  - 백엔드를 `DEMO_MODE=replay` + `fixtures/e2e_cache`로 자동 실행한다 (API 키 불필요).
  - 시나리오 문구를 바꾸면 `backend/scripts/make_e2e_cache.py`를 고치고 다시 실행해 녹화본을 재생성한다.
- 합치기 전에 둘 다 통과시킨다.
- CI(`.github/workflows/ci.yml`)는 push와 PR마다 4개 작업(backend pytest / frontend 타입·린트 / frontend 빌드 / e2e)을 병렬로 돌리고, e2e는 테스트 파일 단위로 3대에 나눈다 (ADR 0035). 문서(`docs/`, `*.md`)만 바꾸면 돌지 않는다. 실패하면 작업 이름으로 어느 쪽 문제인지 바로 안다.

## 데모 모드 (`DEMO_MODE`)

- `off`: 실제 API만 호출
- `record`: 실제 API를 호출하면서 응답을 `fixtures/demo_cache/`에 녹화. 리허설할 때 사용하고, 녹화본은 커밋한다.
- `replay`: 녹화본만 재생 (네트워크나 API 키 없이 동작). 입력 문구가 녹화할 때와 정확히 같아야 한다.

## 결정 기록 (ADR)

- 기술·구조·외부 서비스·데이터 형태·팀 규칙에 관한 결정을 내리거나 바꾸면 `docs/adr/`에 ADR을 쓴다. 파일명, 번호, 템플릿은 `docs/adr/README.md`를 따른다.
- 결정을 뒤집을 때는 기존 ADR을 고치지 않는다. 새 ADR을 쓰고 기존 ADR의 상태를 `대체됨 (NNNN)`으로 바꾼다.
- ADR은 관련 코드 변경과 같은 브랜치에서 커밋한다. 결정 자체는 사용자에게 확인받은 뒤 `승인`으로 적는다. 확인 전이면 `제안`으로 적는다.

## Gotchas

**작업 중 예상과 다르게 동작한 것, 시간을 잡아먹은 함정을 발견하면 바로 아래에 추가한다.** 형식은 `증상 → 원인 → 해결` 한 줄이다. 이미 있는 항목이면 내용을 보강한다. 해결된 함정이라도 지우지 않는다.

### 환경 / 도구

- **Claude Code가 규칙을 모름** → 레포에 `CLAUDE.md`가 있으면 `AGENTS.md`를 읽지 않음 → `CLAUDE.md`를 만들지 않는다. `/memory`에서 `AGENTS.md`가 보이는지 확인.
- **Windows에서 Playwright `webServer`가 백엔드를 못 띄움** (`'.venv'은(는) 내부 또는 외부 명령...`) → cmd.exe는 `/` 경로의 실행 파일을 못 찾음 → `playwright.config.ts`에서 Windows는 `.venv\Scripts\python` 사용 (이미 처리됨).
- **Git Bash에서 `curl -d '{"message":"한글"}'` 하면 `There was an error parsing the body`** → 셸 인코딩 때문에 한글이 깨짐 → JSON을 파일로 저장하고 `--data-binary @body.json`으로 보낸다.
- **`backend/.env`에 `DEMO_CACHE_DIR=`를 빈 값으로 두면 녹화본이 현재 폴더에 쌓임** → 빈 문자열이 경로로 해석됨 → 쓰지 않을 때는 줄을 주석 처리한다.
- **`frontend/.env.example`이 커밋되지 않음** → create-next-app의 `.gitignore`가 `.env*`를 무시 → `!.env.example` 예외 추가 (이미 처리됨).
- **Vercel 무료(Hobby)에서 jem-temp를 가져와도 배포가 안 됨 / 팀원 커밋이 배포 안 됨** → Hobby는 GitHub 조직의 비공개 레포를 배포하지 못하고, 비공개 레포에선 Vercel 계정 주인이 커밋한 것만 배포함 → 레포를 공개로 바꿨다 (ADR 0012). 다시 비공개로 바꾸면 이 문제가 돌아온다.
- **Render 서비스의 연결 레포만 바꿨더니 환경 변수가 `render.yaml`과 다름** → `render.yaml`은 Blueprint로 만든 서비스에만 적용되고, 대시보드에서 만든 서비스는 읽지 않음 → 환경 변수는 Render 대시보드 Environment에서 `render.yaml` 목록과 대조해 직접 넣는다.
- **배포한 사이트에서 공고가 안 뜨거나(CORS) Google 로그인·캘린더 등록이 실패** → 새 배포 주소가 어디에도 등록되지 않음 → Vercel 주소를 Render `CORS_ORIGINS`(미리보기는 `CORS_ORIGIN_REGEX`), Supabase Authentication → URL Configuration(Site URL, Redirect URLs `https://<주소>/**`), Google OAuth 클라이언트의 승인된 JavaScript 출처에 모두 넣는다.

### 백엔드 / LLM API

- (Claude 사용 당시) **API 키가 없을 때 `AuthenticationError`가 아니라 `TypeError: Could not resolve authentication method`** → SDK가 요청을 만들 때 자격 증명을 못 찾음 → `loop.py`가 마지막 `except Exception`에서 에러 이벤트로 바꿔 보낸다. 로컬은 `backend/.env`의 `ANTHROPIC_API_KEY`를 확인.
- (Claude 사용 당시) **`claude-opus-5-5`에서 400 에러** → `thinking: {type: "disabled"}`, `budget_tokens`, `tool_choice` `any`/`tool`은 이 모델에서 거부됨 → 생각 깊이는 `output_config.effort`로만 조절하고, 도구 호출은 프롬프트로 유도한다. effort 기본값은 `medium`.
- **`DEMO_MODE=replay`에서 `녹화본 없음`** → 녹화 키가 입력 문구(승인/거절 순서 포함)의 해시라서 한 글자만 달라도 못 찾음 → 시연은 예시 질문 버튼으로 하고, 문구를 바꿨으면 `record`로 다시 녹화한다.
- **모의 심사에서 같은 준비의 순위가 요청마다 다름** → LLM 점수는 한 요청에 함께 넣은 지원서들에 따라 달라짐 → 견줄 조건은 한 번에 심사하고, 다른 요청의 점수와 비교하지 않는다. "거의 같은 지원서"라고 알려 주면 대조군 차이가 늘 0이 되니 쓰지 않는다 (ADR 0041).
- **환승 데모가 `replay`에서 `AI 분석에 실패했어요`** → 녹화 키에 완료한 카드 목록까지 들어감 → 예시 스펙, `예시 A사`, `예시 B사` 버튼을 그대로 쓰고, A사에서 `자소서 공통 문항 쓰기`, `면접 공통 답변 준비하기`, Docker 카드 3개를 끝낸 뒤 B사를 등록한다. 문구나 프롬프트를 바꾸면 `scripts/record_transfer_demo.py`(과금됨) → `scripts/make_e2e_cache.py` 순서로 다시 녹화한다.
- **E2E가 `녹화본 없음`으로 실패** → `e2e/agent.spec.ts`의 시나리오 문구와 `fixtures/e2e_cache` 녹화본이 안 맞음 → `backend/scripts/make_e2e_cache.py`를 같은 문구로 고치고 다시 실행.
- **`DEMO_MODE=replay`에서 두 번째 질문만 `녹화본 없음`** → 녹화 키는 대화 전체 순서(첫 질문 → 승인 → 후속 질문)의 해시라서, 녹화 때와 다른 순서로 묻거나 `session_id` 없이 보내면 못 찾음 → 리허설과 똑같은 순서로 시연한다.
- **OpenAI 두 번째 요청에서 `400 Unknown parameter: 'input[2].parsed_arguments'`** → `responses.stream()` 도우미가 응답 항목에 SDK 전용 필드를 붙여서, 그대로 기록에 넣어 다시 보내면 거부됨 → `responses.create(stream=True)` 원시 스트림을 쓴다 (`providers.py`에서 처리됨).
- **스크립트에서 `TestClient`로 두 번째 요청부터 `Event loop is closed`** → `with` 없이 쓰면 요청마다 이벤트 루프가 새로 생기는데, `lru_cache`된 API 클라이언트는 첫 루프에 묶여 있음 → `TestClient`를 `with`(또는 `__enter__`)로 열어 루프 하나를 유지하고, `asyncio.run` 전에는 `get_openai_client.cache_clear()`. uvicorn 서버에서는 루프가 하나라 문제없음.
- **`gpt-6-luna`가 제출 도구를 안 부르고 "휴학 기간, 사유를 알려주세요"라고 되물음** → 질문에 필요한 값이 빠지면 모델이 도구 호출 전에 확인부터 함 → 시연 질문과 녹화 질문에는 필요한 값을 모두 넣는다 (`smoke_live.py` 참고).
- **배포 후 대화 세션이 사라짐 / 첫 요청이 1분 걸림** → Render free는 15분 동안 트래픽이 없으면 잠들고 디스크와 메모리가 초기화됨 → 심사 전에 `/health`로 깨우고, 상태는 Supabase에 저장한다.

- **링커리어를 서버에서 불러오면 403** → curl로는 열려도 httpx 요청은 거절함 → 우회하지 않는다. 허용된 출처만 쓴다 (ADR 0009).
- **로그인해도 `서버에 로그인 설정이 없어요`(503)** → 백엔드에 `SUPABASE_URL`/`SUPABASE_SECRET_KEY`가 없음 → 로컬과 Render에 넣는다. 프론트의 `NEXT_PUBLIC_SUPABASE_URL`과 같은 프로젝트여야 한다.
- **백엔드 테스트의 `X-User-Id` 헤더** → 실제 서버는 받지 않고 `conftest.py`의 `login` 픽스처가 로그인한 사용자로 바꿔 줌 → 실제 토큰 확인은 `tests/test_auth.py`에서 한다.
- **서버는 살아 있는데 화면에 `서버에 연결하지 못했어요`** → 처리하지 못한 500 응답에는 CORS 헤더가 없어 브라우저가 막음 (예: 부트텐트가 준 마감일 `2026-12-98`을 계산하다 `ValueError`) → Render 로그에서 실제 오류를 본다. 공고 마감일로 날짜를 계산할 때는 `sources.py`의 `valid_day`로 먼저 거른다.
- **담은 공고와 스펙이 서버 재시작 후 사라짐** → `SUPABASE_URL`/`SUPABASE_SECRET_KEY`가 없으면 메모리에 저장함 → Supabase SQL Editor에서 `backend/sql/schema.sql`을 실행하고 환경 변수를 넣는다.

- **크루 화면에서 `데이터베이스에 필요한 테이블이 없어요`(503)** → Supabase에 `crews`, `crew_members` 표가 없음 → SQL Editor에서 `backend/sql/schema.sql`을 다시 실행한다.
- **포트폴리오를 올리면 503** → Supabase에 `portfolios` 버킷이 없음 → SQL Editor에서 `backend/sql/schema.sql`을 다시 실행한다 (여러 번 실행해도 안전하다).

### 프론트

- **`npm run lint`가 `public/mediapipe/wasm/*.js`에서 에러 수백 개** → `npm install` 때 `scripts/copy-mediapipe-wasm.mjs`가 복사한 MediaPipe 실행 파일까지 검사함 → `eslint.config.mjs`의 `globalIgnores`에 넣었다 (이미 처리됨). 이 폴더는 커밋하지 않는다.
- **면접 웹캠이 `웹캠 준비 중…`에서 안 넘어가거나 MediaPipe가 404** → `public/mediapipe/wasm/`이 없음 (`npm install`을 안 했거나 `--ignore-scripts`로 설치) → `cd frontend && npm install` 또는 `node scripts/copy-mediapipe-wasm.mjs`.
- **E2E에서 가짜 음성 인식을 넣었는데 `답변을 알아듣지 못했어요`** → 요즘 Chrome에는 접두사 없는 `SpeechRecognition`도 있어서 `webkitSpeechRecognition`만 바꾸면 진짜가 쓰임 → `e2e/board.spec.ts`의 `fakeSpeech`처럼 둘 다 바꾼다.
- **Playwright에서 `Cannot use({ launchOptions }) in a describe group`** → 브라우저 실행 옵션은 워커를 새로 띄워야 해서 describe 안에서 못 바꿈 → 가짜 카메라 옵션(`--use-fake-device-for-media-stream`)은 `playwright.config.ts`에 두고, 카메라 권한(`permissions`)만 테스트에서 준다.
- **다른 worktree가 3000/8000 포트를 쓰면 E2E가 `already used`로 실패** → 포트가 고정돼 있음 → 남의 서버를 끄지 말고, 설정과 `e2e/`를 임시로 복사해 포트를 바꿔 돌린다.
- **E2E를 여러 묶음으로 나눠 동시에 돌리면 `price`, `spec`, `transfer`, `committee`, `crew`가 실패** → 이 테스트들은 `request`로 백엔드에 직접 접속해 상태를 바꾸므로, 브라우저의 포트만 바꾸면 다른 백엔드를 고치게 됨 → 한 묶음에 넣고 테스트 파일의 주소도 그 백엔드로 맞춘다.
- **E2E에서 `getByText`가 이전 페이지 요소까지 잡음** → Cache Components가 켜져 있어 지나온 페이지가 숨겨진 채 DOM에 남음 → `getByRole`이나 `exact: true`로 좁힌다.
- **창(모달) 안의 링크로 이동했다가 돌아오면 창이 열린 채로 남음** → Cache Components가 지나온 페이지를 상태까지 보존함 → 창 안의 `Link`에 `onClick={onClose}`를 넣어 닫고 이동한다 (`plan/card-dialog.tsx` 참고).
- **SSE를 `EventSource`로 받으면 POST를 못 보냄** → `EventSource`는 GET 전용 → `src/lib/api.ts`의 `streamEvents()`(fetch + 스트림 파싱)를 쓴다.
- **shadcn 컴포넌트가 `import { cn } from "cn"`** → shadcn base-nova 스타일은 `cn` 패키지를 씀 (오타 아님) → 그대로 둔다.
- **CI에서만 `Cannot find name 'LayoutProps'`** → `LayoutProps`/`PageProps`는 Next.js가 생성하는 타입이라 `next dev`/`build`를 안 한 깨끗한 환경에선 없음 → `tsc` 대신 `npm run typecheck`(`next typegen && tsc --noEmit`)를 쓴다.
- **Next.js 16 API가 기억과 다름** → 버전이 새로워 학습 데이터와 다름 → `frontend/AGENTS.md`대로 `node_modules/next/dist/docs/`와 Context7을 먼저 확인.

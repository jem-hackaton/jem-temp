# 공통 작업 규칙

3명이 각자 Claude Code로 같은 레포에서 동시에 개발한다. 목표는 충돌 없이 자주 합치는 것이다.

## 언제 어떤 문서를 볼지

필요한 상황에 해당하는 문서만 읽는다.

| 상황 | 문서 |
|---|---|
| 개발 작업을 시작할 때 | `TASKS.md` (담당자, 담당 폴더, 완료 기준) |
| 주제, 제출 방법, 주최 측 안내를 확인할 때 | `docs/2026-15th-topic-and-briefing.md` |
| 일정, 제출물, 심사 기준을 확인할 때 | `docs/2026-15th-ai-sw-hackathon-info.md` |
| 기술이나 구조를 정하거나 바꿀 때 | `docs/adr/` |
| 아이디어 회의를 할 때 | `docs/2026-15th-topic-candidates.md`, `docs/past-hackathon-topics.md`, `docs/hackathon-references.md` |

`TASKS.md`는 뼈대를 만들 때 생성한다. 아직 없으면 사용자에게 담당 범위를 물어본다.

## 실행

- 설치: 백엔드 `cd backend && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt` (macOS: `.venv/bin/pip`), 프론트 `cd frontend && npm install`
- 실행: 백엔드 `cd backend && .venv/Scripts/python -m uvicorn app.main:app --reload --port 8000`, 프론트 `cd frontend && npm run dev`
- 빌드 확인: `cd frontend && npx tsc --noEmit && npm run lint && npm run build`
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
| 백엔드 | Python + FastAPI + Pydantic v2 + Anthropic SDK | Render (`render.yaml`, `backend/`) |
| DB | Supabase | 프론트는 publishable key, 백엔드는 secret key |
| LLM | `claude-opus-5-5` (env `CLAUDE_MODEL`) | |

## API 계약 (공통 데이터 타입)

- 원본: `backend/app/schemas.py` ↔ `frontend/src/lib/types.ts`. 바꾸면 양쪽을 같이 고친다.
- `POST /api/agent/run` `{message}` → SSE 이벤트 스트림
- `POST /api/agent/approve` `{session_id, approved, feedback?}` → SSE 이벤트 스트림
- `POST /api/reset`, `GET /health`
- SSE 이벤트 `type`: `session` | `step` | `text` | `approval_request` | `done` | `error`

## 구현 규칙

- 새 에이전트 도구는 `backend/app/agent/tools.py`의 `TOOLS`에 추가한다. 입력은 `ToolInput`을 상속한 Pydantic 모델로 만든다. 되돌리기 어려운 작업에는 `requires_approval=True`를 붙인다.
- 단발성 분류·요약·추출에는 `generate_structured(prompt, PydanticModel)`을 쓴다.
- 서버 디스크에 상태를 저장하지 않는다 (Render는 재시작하면 파일이 사라진다). Supabase나 커밋된 `fixtures/`를 쓴다.

## 테스트

- 백엔드 (pytest): `cd backend && .venv/Scripts/python -m pytest` (macOS: `.venv/bin/python`)
  - Claude는 `tests/conftest.py`의 `fake_claude(turn(...), ...)`로 대체한다. 테스트에서 실제 API를 호출하지 않는다.
  - 새 도구나 엔드포인트를 만들면 `tests/`에 테스트를 추가한다.
- E2E (Playwright): `cd frontend && npm run test:e2e` (처음 한 번 `npx playwright install chromium`)
  - 백엔드를 `DEMO_MODE=replay` + `fixtures/e2e_cache`로 자동 실행한다 (API 키 불필요).
  - 시나리오 문구를 바꾸면 `backend/scripts/make_e2e_cache.py`를 고치고 다시 실행해 녹화본을 재생성한다.
- 합치기 전에 둘 다 통과시킨다.

## 데모 모드 (`DEMO_MODE`)

- `off`: 실제 API만 호출
- `record`: 실제 API를 호출하면서 응답을 `fixtures/demo_cache/`에 녹화. 리허설할 때 사용하고, 녹화본은 커밋한다.
- `replay`: 녹화본만 재생 (네트워크나 API 키 없이 동작). 입력 문구가 녹화할 때와 정확히 같아야 한다.

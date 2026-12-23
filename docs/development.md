# 개발과 운영 안내

팀원이 실행, 데이터 수집, 배포, 시연 준비를 할 때 본다. 서비스 소개는 [README](../README.md), 팀 규칙은 [AGENTS.md](../AGENTS.md), 협업 순서는 [CONTRIBUTING.md](../CONTRIBUTING.md)에 있다.

## 로컬 실행

```bash
# 백엔드 (http://localhost:8000, API 문서는 /docs)
cd backend
python -m venv .venv
.venv/Scripts/activate        # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt   # 앱 + pytest
cp .env.example .env          # OPENAI_API_KEY 입력 (Claude를 쓰면 LLM_PROVIDER=anthropic + ANTHROPIC_API_KEY)
uvicorn app.main:app --reload --port 8000

# 프론트 (http://localhost:3000)
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

## 공고 수집

채용·인턴 공고의 지원 요건을 웹 검색으로 찾아 Supabase에 저장한다 (ADR 0029). 필요할 때 로컬에서 실행한다.

1. 처음 한 번 Supabase SQL Editor에서 `backend/sql/schema.sql`을 실행한다.
2. `backend/.env`에 `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`를 넣는다. Supabase는 배포 서버와 같은 프로젝트여야 한다.
3. `backend`에서 실행한다 (venv 활성화 상태).

```bash
python scripts/collect_postings.py --dry-run   # 대상 개수와 예상 비용만 보기
python scripts/collect_postings.py --limit 5   # 5개만 찾기
python scripts/collect_postings.py             # 전체 (공고당 약 $0.016)
```

이미 찾은 공고는 다시 찾지 않는다. 중간에 멈췄으면 같은 명령을 다시 실행한다. 서버 화면에는 최대 10분 뒤에 반영된다.

## AI 비용 보기

AI를 부를 때마다 기능, 모델, 토큰 수가 Supabase의 `llm_usage`에 쌓인다 (ADR 0042). `backend`에서 표로 본다. 과금되지 않는다.

```bash
python scripts/usage_report.py                            # 최근 7일
python scripts/usage_report.py --since 2026-12-24T14:00   # 이 시각부터 (한국 시간)
```

비용을 줄인 과정과 잰 결과는 [ai-cost.md](ai-cost.md)에 모은다.

## 테스트

```bash
cd backend && python -m pytest            # venv 활성화 상태에서
cd frontend && npx playwright install chromium   # 최초 1회
cd frontend && npm run test:e2e           # 백엔드/프론트 서버를 자동으로 띄움
```

## 배포

- **백엔드 (Render)**: New → Blueprint로 이 레포를 연결하면 `render.yaml`이 적용된다. `sync: false`로 표시된 환경변수는 대시보드에서 입력한다.
- **프론트 (Vercel)**: Root Directory를 `frontend`로 지정하고, 환경변수 `NEXT_PUBLIC_API_URL`에 Render URL을 넣는다.
- 배포가 끝나면 Render의 `CORS_ORIGINS`에 Vercel 도메인을 넣는다.

## 심사 직전 체크리스트

- [ ] Render 서비스를 깨워 두기 (`/health` 접속). free 플랜이면 15분 동안 트래픽이 없으면 sleep에 들어간다
- [ ] 데모 시나리오를 `DEMO_MODE=record`로 한 번 돌려서 녹화본을 커밋
- [ ] 네트워크가 불안하면 `DEMO_MODE=replay`로 전환
- [ ] 백업용 데모 영상 준비

# 0001. 프론트는 Next.js, 백엔드는 FastAPI로 나누고 DB는 Supabase를 쓴다

- 상태: 승인 (LLM 부분은 0008에서 변경)
- 날짜: 2026-12-23

## 배경

세 명이 AI 에이전트로 동시에 개발한다. AI·에이전트 로직은 Python으로 짜는 편이 편하고, 화면은 빠르게 다듬을 수 있어야 한다.

## 결정

- 프론트: Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 + shadcn/ui
- 백엔드: Python + FastAPI + Pydantic v2 + Anthropic SDK (`claude-opus-5-5`)
- DB: Supabase. 단순 조회·저장은 프론트에서 publishable key로 직접 하고, 백엔드는 LLM·에이전트 엔드포인트를 주로 맡는다.
- 프론트와 백엔드의 계약은 `backend/app/schemas.py` ↔ `frontend/src/lib/types.ts` 한 쌍으로 관리한다.

## 결과

- 얻는 것: 담당 폴더가 명확히 갈려 에이전트끼리 충돌이 적다. Python에서 Claude SDK와 Pydantic을 그대로 쓴다.
- 감수하는 것: 배포가 두 곳으로 나뉘고, CORS와 환경 변수를 두 군데에서 관리해야 한다. 계약을 바꾸면 양쪽을 같이 고쳐야 한다.

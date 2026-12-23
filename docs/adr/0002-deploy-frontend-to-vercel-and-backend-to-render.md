# 0002. 프론트는 Vercel, 백엔드는 Render에 배포한다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

무박 2일 동안만 쓰면 되고, 심사 때 시연이 끊기지 않아야 한다. 백엔드 후보로 Railway와 Render를 비교했다.

## 결정

- 프론트는 Vercel (Root Directory `frontend`).
- 백엔드는 Render. 팀원이 써 본 경험이 있어서 골랐다. 설정은 `render.yaml` (rootDir `backend`, healthCheck `/health`).
- Render free는 15분 동안 트래픽이 없으면 잠들고 다시 켜지는 데 약 1분 걸린다. 그래서 심사 기간에는 유료 인스턴스로 올리거나 주기적으로 핑을 보낸다. 심사 직전에는 `/health`로 직접 깨운다.

## 결과

- 얻는 것: 익숙한 도구라 배포에 드는 시간이 적다.
- 감수하는 것: free 플랜의 sleep과 디스크 초기화. 서버 메모리의 세션과 로컬 파일은 언제든 사라질 수 있으므로 상태는 Supabase에 저장한다.

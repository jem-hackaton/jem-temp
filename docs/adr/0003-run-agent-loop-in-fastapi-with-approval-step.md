# 0003. 에이전트 루프는 FastAPI 안에서 직접 돌리고, 되돌리기 어려운 작업은 사용자 승인을 받는다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

에이전트가 "실제로 일을 처리하는" 모습을 시연해야 한다. 제출처럼 되돌리기 어려운 작업은 사람이 확인하는 구조가 심사에서도 좋게 평가된다. Anthropic이 루프를 호스팅하는 Managed Agents도 후보였다.

## 결정

- Claude Messages API의 도구 호출 루프를 `backend/app/agent/loop.py`에서 직접 구현한다 (Managed Agents는 쓰지 않음). 승인 단계를 백엔드에서 직접 제어하기 위해서다.
- 진행 상황은 SSE(`POST /api/agent/run`, `/api/agent/approve`)로 보낸다. 이벤트는 `session`, `step`, `text`, `approval_request`, `done`, `error` 여섯 가지다.
- `requires_approval=True`인 도구를 만나면 `approval_request`를 보내고 멈춘다. 사용자가 승인하면 실행하고, 거절하면 거절 사유를 도구 결과로 Claude에게 돌려준다.
- 도구 입력은 Pydantic 모델로 정의하고 실행 전에 검증한다. 모델이 요청을 거절하면 서버 측 fallback(`fallbacks: "default"`)으로 다른 모델이 이어받는다.

## 결과

- 얻는 것: 타임라인과 승인 카드로 에이전트의 동작 과정을 화면에 보여줄 수 있다. 흐름을 테스트로 고정할 수 있다.
- 감수하는 것: 세션이 서버 메모리에만 있어서 재시작하면 사라진다. 루프 코드를 직접 유지해야 한다.

# 0005. 테스트는 pytest와 Playwright로 하고, CI는 작업을 나눠 병렬로 돌린다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

세 명이 자주 합치므로 깨진 코드가 `main`에 들어가면 바로 모두가 막힌다. 테스트가 비용(API 호출)이나 네트워크에 의존하면 안 되고, CI는 빨리 끝나야 한다.

## 결정

- 백엔드: pytest. Claude는 `tests/conftest.py`의 가짜 클라이언트(`fake_claude`)로 대체한다. 실제 API는 호출하지 않는다.
- E2E: Playwright (Chromium). 백엔드를 `DEMO_MODE=replay` + `fixtures/e2e_cache`로 자동 실행해서 화면부터 백엔드까지 확인한다.
- CI(GitHub Actions, `.github/workflows/ci.yml`)는 서로 독립된 작업 네 개를 동시에 돌린다: 백엔드 pytest / 프론트 타입·린트 / 프론트 빌드 / E2E. 가장 느린 작업이 끝나는 시간이 전체 시간이 된다.
- 의존성 캐시(pip, npm)를 쓰고, 같은 브랜치에 새로 push하면 이전 실행은 취소한다. 문서만 바꾼 push에는 CI를 돌리지 않는다.

## 결과

- 얻는 것: 키 없이 누구나 같은 테스트를 돌린다. CI 결과를 작업별로 바로 확인할 수 있다.
- 감수하는 것: 가짜 클라이언트와 녹화본은 실제 모델 동작을 보장하지 않는다. 실제 API 동작은 `DEMO_MODE=record`로 리허설할 때 따로 확인한다.

# 0012. 공개한 jem-temp 레포를 배포 기준으로 삼는다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

Render 백엔드가 개인 레포(jem-solo)에 연결돼 있어서, 팀이 함께 합치는 jem-temp의 변경이 배포되지 않았다. 프론트는 아직 Vercel에 배포하지 않았다. Vercel 무료(Hobby) 플랜은 GitHub 조직(jem-hackaton)의 비공개 레포를 배포하지 못하고, 비공개 레포에서는 Vercel 계정 주인이 커밋한 것만 배포한다.

## 결정

- 배포 기준 레포는 `jem-hackaton/jem-temp`의 `main`이다.
- 백엔드는 jem-temp의 `render.yaml`로 Render Blueprint를 새로 만들어 배포했다 (`https://hackathon-backend-dlkq.onrender.com`). 처음에는 기존 서비스의 연결 레포만 바꾸려 했지만, 대시보드에서 만든 서비스는 `render.yaml`을 읽지 않아 환경 변수를 손으로 맞춰야 해서 새로 만들었다. `sync: false` 값(키, `CORS_ORIGINS` 등)은 Blueprint를 처음 만들 때 입력했다. jem-solo에 연결된 이전 서비스는 정리한다.
- Vercel은 jem-temp를 Root Directory `frontend`로 가져와 처음 배포했다 (`https://jem-temp.vercel.app`).
- 무료 플랜으로 팀원 커밋까지 자동 배포하려고 jem-temp를 공개로 바꿨다. 바꾸기 전에 모든 브랜치의 git 기록에 `.env`와 실제 키 값이 없음을 확인했다. 팀원과 합의했다.

## 결과

- 얻는 것: 비용 없이 `main`에 합치면 Render와 Vercel이 함께 자동 배포된다.
- 감수하는 것: `docs/`의 대회 정리, 아이디어 후보, 팀 규칙을 다른 팀도 볼 수 있다. 키를 실수로 커밋하면 바로 공개되므로 `.env`를 커밋하지 않는 규칙을 더 엄격히 지킨다. jem-solo와 eunji에 push해도 배포되지 않는다. Blueprint는 `sync: false` 값을 처음 만들 때만 물으므로, 나중에 새 비밀 값이 생기면 Render 대시보드에서 직접 넣는다.

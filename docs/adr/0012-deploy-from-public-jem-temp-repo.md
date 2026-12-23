# 0012. 공개한 jem-temp 레포를 배포 기준으로 삼는다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

Render 백엔드가 개인 레포(jem-solo)에 연결돼 있어서, 팀이 함께 합치는 jem-temp의 변경이 배포되지 않았다. 프론트는 아직 Vercel에 배포하지 않았다. Vercel 무료(Hobby) 플랜은 GitHub 조직(jem-hackaton)의 비공개 레포를 배포하지 못하고, 비공개 레포에서는 Vercel 계정 주인이 커밋한 것만 배포한다.

## 결정

- 배포 기준 레포는 `jem-hackaton/jem-temp`의 `main`이다. 기존 Render 서비스는 새로 만들지 않고 연결 레포만 jem-temp로 바꾼다 (주소와 환경 변수 유지).
- Vercel은 jem-temp를 Root Directory `frontend`로 가져와 처음 배포한다.
- 무료 플랜으로 팀원 커밋까지 자동 배포하려고 jem-temp를 공개로 바꿨다. 바꾸기 전에 모든 브랜치의 git 기록에 `.env`와 실제 키 값이 없음을 확인했다. 팀원과 합의했다.

## 결과

- 얻는 것: 비용 없이 `main`에 합치면 Render와 Vercel이 함께 자동 배포된다.
- 감수하는 것: `docs/`의 대회 정리, 아이디어 후보, 팀 규칙을 다른 팀도 볼 수 있다. 키를 실수로 커밋하면 바로 공개되므로 `.env`를 커밋하지 않는 규칙을 더 엄격히 지킨다. jem-solo와 eunji에 push해도 배포되지 않는다.

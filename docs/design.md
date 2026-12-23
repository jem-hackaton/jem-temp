# 화면 디자인 기준

새 화면을 만들거나 고칠 때 이 문서를 따른다. 값의 원본은 `frontend/src/app/globals.css`다.

## 방향

**가볍고 친근한 앱**: 옅은 하늘색 바탕 위에 둥근 흰 카드를 놓는다. 제목과 숫자는 굵은 Pretendard로 크게 쓰고, 지금 할 일 하나를 진한 파란 카드로 강조한다 (2026-12-23 사용자 결정. 이전의 유리 방울과 명조 제목을 대체한다).

색은 **하양 + 하늘색**, 테마는 밝은 색 하나다. 사용자가 할 일이 첫 화면에 보여야 하므로 제목 영역을 크게 만들지 않는다.

## 화면 뼈대

- 새 화면은 `<Page title lead above action>`(`components/page.tsx`)으로 만든다. `<main>`과 여백이 들어 있으니 따로 만들지 않는다. 소개와 공고 목록만 직접 만든다.
- 소개 화면(`app/page.tsx`)만 여백 없이 화면을 채우는 진한 파란 첫 패널, 엇갈린 큰 제목, 화살표가 든 알약 버튼을 쓴다. 다른 화면은 할 일이 먼저 보여야 하므로 쓰지 않는다. 숫자는 실제 공고 수나 예시라고 밝힌 값만 넣는다.
- 바탕(`background`)에는 제목과 짧은 안내만 두고, 내용은 흰 카드(`panel`)에 담는다.
- 카드 사이 간격은 `gap-4`다.
- 점수는 `<ScoreMark score before>`로 보여 준다. 공고처럼 여러 개를 견주는 목록에서는 작은 `<ScoreRing score>`를 카드 오른쪽 위에 둔다.
- 목록 카드는 모바일에서 D-day와 버튼(또는 점수)을 윗줄에, 제목을 그 아래 전체 폭에 둔다 (`app/postings/page.tsx`의 `Row` 참고).

## 클래스

| 쓸 곳 | 클래스 |
|---|---|
| 본문 폭과 좌우 여백 | `wrap` |
| 화면에서 가장 중요한 것 하나 (한 화면에 하나) | `feature` + `feature-title` |
| 묶음, 폼, 서로 독립된 항목 | `panel p-5 sm:p-8` |
| 흰 카드 안의 옅은 면 | `rounded-xl bg-tint p-5` |
| 바탕에 바로 놓는 작은 카드 (일정 카드) | `rounded-xl bg-card p-4` |
| 순서나 이름과 값의 목록 | `panel` 안에서 `divide-y` |
| 짧은 꼬리표 | `rounded-md bg-tint px-2 py-1 text-xs text-brand` |
| 소제목 | `section-title` |

## 색과 글꼴

- `bg-primary`는 주요 버튼과 `feature`에, `bg-secondary text-brand`는 현재 메뉴와 고른 항목에 쓴다. `text-brand`는 강조 글자와 링크에 쓴다.
- `feature` 위의 글자는 흰색, 보조 글자는 `text-secondary`, 버튼은 `outline`으로 둔다.
- 급한 마감과 주의는 `text-urgent`, 보조 설명은 `text-muted-foreground`다.
- 글꼴은 Pretendard 하나다. 제목, D-day, 큰 숫자는 `font-bold` 이상으로 쓴다. 명령어와 코드는 `font-mono`다.
- 주요 동작은 기본 `Button` 하나, 나머지는 `outline`, 되돌리기나 취소는 `ghost`

## 확인

- 폭 375px과 1440px에서 가로 스크롤이 없는지 본다.
- 움직임은 `prefers-reduced-motion`에서 멈춰야 한다.

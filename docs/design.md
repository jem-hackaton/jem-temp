# 화면 디자인 기준

새 화면을 만들거나 고칠 때 이 문서를 따른다. 값의 원본은 `frontend/src/app/globals.css`다.

## 방향

**검정 위에 번지는 파란 빛**: 거의 순수한 검정 바탕에 파란 역광을 받은 그림과 반투명한 유리 카드를 놓는다. 제목과 숫자는 IBM Plex Sans KR로 크게 쓴다 (2026-12-23 사용자 결정. 이전의 하늘색 바탕과 흰 카드를 대체한다).

다크와 라이트 두 모드가 있다. 다크의 바탕을 남색이나 회색으로 밝히지 않는다. 파랑은 빛, 버튼, 고른 항목에만 쓴다.

## 다크와 라이트

- 처음에는 기기 설정을 따르고, 메뉴의 해/달 버튼으로 바꾸면 그 브라우저에 저장한다 (`components/theme-toggle.tsx`, 2026-12-23 사용자 결정).
- 색은 `globals.css`의 변수로만 쓴다. 라이트는 `:root`, 다크는 `.dark`에 있다. 새 변수는 양쪽에 넣는다.
- 옅은 면과 선은 `bg-white/5`가 아니라 `bg-foreground/5`, `border-foreground/8`처럼 쓴다. `white`는 `feature`와 그림 위에서만 쓴다.
- `src/art`의 그림은 검은 바탕에 렌더링했다. 그림을 깐 구역에는 `dark` 클래스를 붙여 라이트에서도 어둡게 둔다. `Page`의 `art`는 이미 처리돼 있다.

## 화면 뼈대

- 새 화면은 `<Page title lead above action art>`(`components/page.tsx`)로 만든다. `<main>`과 여백, 떠 있는 메뉴만큼의 위 여백이 들어 있다. `art`에는 `src/art`의 그림을 넣는다. 소개 화면만 직접 만든다.
- 소개 화면(`app/page.tsx`)은 `<section>` 하나가 화면 한 장이다. 바퀴를 한 번 굴리면 한 장씩 넘어간다 (`hooks/use-page-scroll.ts`). 장마다 내용이 화면 높이(1280x720)를 넘지 않게 한다. 넘으면 보통 스크롤로 바뀐다.
- 한 장씩 넘기는 스크롤은 소개 화면에만 쓴다. 목록과 폼이 긴 화면은 보통 스크롤로 둔다.
- 숫자는 실제 값이나 예시라고 밝힌 값만 넣는다.
- 카드 사이 간격은 `gap-4`다.
- 점수는 `<ScoreMark score before>`, 여러 개를 견주는 목록에서는 작은 `<ScoreRing score>`로 보여 준다.

## 그림

`src/art`의 그림은 이 서비스를 위해 직접 렌더링한 것이라 출처 표시가 필요 없다. `next/image`로 넣고, 꾸밈이므로 `alt=""`로 둔다.

| 파일 | 쓰는 곳 |
|---|---|
| `hourglass` | 소개, 로그인, 아낀 시간 |
| `papers` | 공고, 담은 공고, 스펙, 서류 |
| `cubes` | 일정, 공부 |
| `mic` | 면접 |
| `rings` | 친구, 준비 다시 쓰기 |

## 클래스

| 쓸 곳 | 클래스 |
|---|---|
| 본문 폭과 좌우 여백 | `wrap` |
| 화면에서 가장 중요한 것 하나 (한 화면에 하나) | `feature` + `feature-title` |
| 묶음, 폼, 서로 독립된 항목 | `panel p-5 sm:p-8` |
| 눈에 띄어야 하는 숫자 하나 | `paper p-6 sm:p-8` (밝은 카드) |
| 그림 위에 떠 있는 것 (메뉴, 꼬리표) | `glass` |
| 카드 안의 옅은 면 | `rounded-2xl bg-tint p-5` |
| 소제목 | `section-title` |

## 색과 글꼴

- `bg-primary`는 주요 버튼에, `bg-paper text-ink`는 현재 메뉴와 고른 항목에 쓴다. `text-brand`는 강조 글자와 링크에 쓴다.
- `paper` 위의 글자는 `text-ink`, 강조는 `text-primary`다. `text-brand`는 밝은 바탕에서 읽기 어려우니 쓰지 않는다.
- `feature`와 `paper` 위의 버튼은 `light`나 기본 `Button`을 쓴다.
- 급한 마감과 주의는 `text-urgent`, 보조 설명은 `text-muted-foreground`다.
- 주요 동작은 기본 `Button` 하나, 나머지는 `outline`, 되돌리기나 취소는 `ghost`

## 확인

- 다크와 라이트 모두에서 확인한다.
- 폭 375px과 1440px에서 가로 스크롤이 없는지 본다.
- 그림 위의 글자가 읽히는지 본다. 안 읽히면 그림 위에 검은 그라데이션을 깐다.
- 움직임은 `prefers-reduced-motion`에서 멈춰야 한다.

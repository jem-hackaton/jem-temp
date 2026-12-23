# 화면 디자인 기준

새 화면을 만들거나 고칠 때 이 문서를 따른다. 값의 원본은 `frontend/src/app/globals.css`다.

## 방향

- **Polpharma Biologics**(CSS Design Awards 50326): 위에서 아래로 옅어지는 배경, 서로 굴절시키며 겹치는 유리 방울, 크고 얇은 명조 제목, 알약이 이어진 메뉴, 흰 바탕의 가는 줄 목록
- **세종사이버대·대학원 홈페이지**: 히어로 아래쪽의 유리 카드, 이어 붙인 탭, 읽기 쉬운 Pretendard 본문

색은 **하양 + 하늘색**, 테마는 밝은 색 하나다 (2026-12-23 사용자 결정). 방울이 겹치는 모양은 "겹치는 준비는 한 번만"이라는 서비스 내용을 뜻하므로, 겹침을 보여 줄 때만 본문에서 다시 쓴다.

## 화면 뼈대

- 새 화면은 `<Page title lead above action>`(`components/page.tsx`)으로 만든다. 하늘색 제목 영역과 그 위로 올라오는 흰 종이가 함께 나온다. 제목 영역이 메뉴 뒤까지 올라가므로 `<main>`을 따로 만들지 않는다.
- 소개와 공고 목록만 `<Hero>`(`components/hero.tsx`)를 직접 쓴다.
- 점수는 `<ScoreMark score before>`로 보여 준다.

## 클래스

| 쓸 곳 | 클래스 |
|---|---|
| 본문 폭과 좌우 여백 | `wrap` |
| 화면에서 가장 중요한 수치 한 문장 (한 화면에 하나) | `feature` + `feature-title` |
| 묶음, 폼 | `rounded-[1.75rem] bg-tint p-5 sm:p-10` |
| 서로 독립된 항목 (담은 공고, 친구) | `panel p-5 sm:p-10` |
| 옅은 면 위의 카드 | `rounded-2xl bg-card p-5` |
| 순서나 이름과 값의 목록 | 카드 대신 `divide-y border-y` |
| 소제목 | `section-title` |

## 색과 글꼴

- `bg-primary`는 주요 버튼과 현재 메뉴의 면에, `text-brand`는 강조 글자와 링크에 쓴다. 밝은 하늘색은 흰 바탕에서 안 읽히니 글자에 쓰지 않는다.
- 급한 마감과 주의는 `text-urgent`, 보조 설명은 `text-muted-foreground`. 하늘색 제목 영역과 `feature` 위의 글자는 모두 `foreground`(남색)로 둔다.
- `font-display`(Hahmlet 명조)는 제목, D-day, 큰 숫자에만 쓴다. 본문, 버튼, 공고 제목, 14px 이하 글자는 Pretendard다.
- 명령어와 코드는 `font-mono`
- 주요 동작은 기본 `Button` 하나, 나머지는 `outline`, 되돌리기나 취소는 `ghost`

## 확인

- 폭 375px과 1440px에서 가로 스크롤이 없는지 본다.
- 움직임은 `prefers-reduced-motion`에서 멈춰야 한다.

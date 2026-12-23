# 화면 디자인 기준

새 화면을 만들거나 고칠 때 이 문서를 따른다. 값의 원본은 `frontend/src/app/globals.css`다.

## 방향

- **세종사이버대·대학원 홈페이지**: 어두운 버건디 배경을 가로지르는 빛, 유리 패널, 크림슨 띠배너와 버튼, 크고 굵은 Pretendard 제목
- **Ardor Retro Computer**: 앰버색 CRT 화면, 반전된 선택 줄, 점선 리더, 글자로 그린 그림, `검색 >` 프롬프트

바탕은 세종, 데이터가 주인공인 곳만 CRT다. 테마는 어두운 색 하나만 있다.

## 클래스

| 쓸 곳 | 클래스 |
|---|---|
| 페이지 `<main>` / 제목 `<h1>` | `page` / `page-title` |
| 내용을 담는 패널, 폼, 목록 | `glass` + `p-4 sm:p-8` |
| 핵심 숫자, 메뉴, 점수, AI 작업 과정 | `crt` (한 화면에 1~2개. 처음 나타날 때 `crt-on`) |
| CRT 안에서 선택된 줄, 경고 | `crt-inverse` (선택과 경고를 바로 붙여 두지 않는다) |
| 이름과 숫자 사이 점선 | `<span aria-hidden className="leader" />` |
| 패널 안의 카드 | `rounded-lg border bg-card p-4` |

## 색과 글꼴

- `bg-primary`(크림슨)는 버튼과 현재 메뉴의 **면**에만 쓴다. 어두운 배경에서 글자로 쓰면 안 읽힌다.
- 강조 글자와 링크는 `text-phosphor`, 급한 마감과 주의는 `text-urgent`, 보조 설명은 `text-muted-foreground`
- 본문은 Pretendard. `font-pixel`(Neo둥근모)은 D-day, 숫자, CRT 안의 글자에만 쓰고 크기는 16px의 배수(`text-base`, `text-[2rem]`, `text-5xl`)로 한다. 긴 글(자소서, 분석 설명)에는 쓰지 않는다.
- 배경의 빛 위에는 큰 제목만 바로 올린다. 작은 글자는 `glass` 안에 넣어야 읽힌다.
- 주요 동작은 기본 `Button` 하나, 나머지는 `outline`, 되돌리기나 취소는 `ghost`

## 확인

- 폭 375px과 1440px에서 가로 스크롤이 없는지 본다.
- 움직임은 `prefers-reduced-motion`에서 멈춰야 한다.

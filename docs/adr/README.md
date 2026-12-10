# ADR (Architecture Decision Records)

프로젝트의 주요 기술·설계 결정을 기록하는 폴더입니다.

## 규칙

- 파일명: `NNNN-제목-kebab-case.md` (예: `0001-use-react-for-frontend.md`)
- 번호는 0001부터 순서대로 붙이고, 한 번 정한 번호는 바꾸지 않습니다.
- 결정을 뒤집을 때는 기존 ADR을 수정하지 않고 새 ADR을 작성한 뒤, 기존 ADR의 상태를 `대체됨 (NNNN)`으로 바꿉니다.

## 템플릿

```markdown
# NNNN. 제목

- 상태: 제안 | 승인 | 폐기 | 대체됨 (NNNN)
- 날짜: YYYY-MM-DD

## 배경

어떤 문제나 상황 때문에 결정이 필요한가?

## 결정

무엇을 하기로 했는가?

## 결과

이 결정으로 얻는 것과 감수하는 것은 무엇인가?
```

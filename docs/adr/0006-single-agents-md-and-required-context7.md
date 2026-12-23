# 0006. 에이전트 규칙 파일은 AGENTS.md 하나로 두고, 라이브러리 작업에는 Context7을 반드시 쓴다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

규칙 파일이 `AGENT.md`, `CLAUDE.md`로 나뉘어 있었다. Claude Code(2.1.277 이상)는 `CLAUDE.md`가 없으면 `AGENTS.md`를 직접 읽고, `CLAUDE.md`가 있으면 `AGENTS.md`를 읽지 않는다. 또 Next.js 16처럼 새 버전 라이브러리는 에이전트의 학습 데이터와 API가 다르다.

## 결정

- 규칙 파일은 레포 루트의 `AGENTS.md` 하나만 둔다. `CLAUDE.md`는 만들지 않는다. (`frontend/AGENTS.md`는 Next.js가 생성한 하위 규칙으로 유지)
- 라이브러리 코드를 쓰거나 API에 대해 답하기 전에 Context7 MCP로 최신 문서를 확인한다. Context7은 레포의 `.mcp.json`에 등록한다 (API 키 없이 동작).
- 에이전트는 작업 전에 사용자에게 최대한 많이 질문하고, 함정을 발견하면 `AGENTS.md`의 Gotchas에, 결정은 `docs/adr/`에 기록한다.

## 결과

- 얻는 것: 세 사람의 에이전트가 같은 규칙과 같은 최신 문서를 본다. 한 번 겪은 함정을 다른 사람이 다시 겪지 않는다.
- 감수하는 것: 팀원 모두 Claude Code 2.1.281 이상이 필요하다. 질문이 많아져서 작업 시작이 느려질 수 있다.

# 협업 가이드

팀원 3명이 같은 레포에서 함께 개발하기 위한 안내서다. Claude Code가 따르는 규칙은 [`AGENTS.md`](AGENTS.md)에 있으며, 두 문서의 내용이 다르면 `AGENTS.md`를 따른다.

## 처음 한 번만

1. 레포를 clone한 뒤 폴더 안에서 아래 명령을 실행한다.

   ```bash
   git config pull.rebase false
   git config user.name
   ```

2. 출력된 이름이 `TASKS.md`의 담당자 표와 같은지 확인한다. (`TASKS.md`는 뼈대를 만들 때 생성)
3. `.env` 파일을 만들고 필요한 값을 채운다. 필요한 변수 이름은 `.env.example`에 적는다. 실제 키는 커밋하지 않는다.
4. 설치 및 실행 방법은 `AGENTS.md`의 "실행" 항목을 본다.
5. `claude --version`이 **2.1.281 이상**인지 확인한다 (그보다 낮으면 `AGENTS.md`를 못 읽는 경우가 있다). Claude Code를 열고 `/memory`에 `AGENTS.md`가 보이면 정상이다.
6. 레포 폴더에서 Claude Code를 열면 `.mcp.json`의 **Context7 MCP 서버 사용 여부를 묻는다. 승인한다.** `/mcp`에서 `context7`이 connected인지 확인한다. 라이브러리 코드를 짤 때는 항상 Context7로 최신 문서를 확인한다 (`AGENTS.md` "라이브러리 문서: Context7 필수").

## 기능 하나를 만드는 순서

### 1. 새 브랜치에서 시작

```bash
git switch main
git pull
git switch -c feat/기능이름
```

브랜치 하나에는 기능 하나만 담는다.

### 2. 작게 자주 커밋

```bash
git add 수정한파일
git commit -m "feat: 질문 화면 추가"
```

| 종류 | 언제 쓰는지 |
|---|---|
| `feat` | 기능 추가 |
| `fix` | 버그 수정 |
| `docs` | 문서 수정 |
| `chore` | 설정, 패키지 등 기타 작업 |

### 3. 합치기 전에 확인

```bash
git fetch
git merge origin/main
```

충돌이 있으면 해결하고, 앱이 정상적으로 실행되는지 확인한다.

### 4. main에 합치기

```bash
git switch main
git pull
git merge feat/기능이름
git push
```

push가 거절되면 `git pull` 후 앱 실행을 다시 확인하고 push한다.

### 5. 팀원에게 알리기

합쳤으니 pull 받으라고 알린다. 다음 기능은 새 브랜치에서 시작한다.

## 팀원과 먼저 이야기할 것

- **공통 파일을 수정할 때:** 공통 데이터 타입, 패키지 설정, 공통 레이아웃, `AGENTS.md`, `.mcp.json`, `TASKS.md`. 합의한 뒤 기능 작업과 따로 커밋해 바로 합친다.
- **다른 사람의 담당 폴더를 고쳐야 할 때:** 직접 고치지 말고 담당자에게 요청한다.
- **충돌에서 한쪽 코드를 버려야 할 때:** 기본은 양쪽 변경을 모두 살리는 것이다.

패키지 추가와 `TASKS.md`의 본인 항목 상태 변경은 합의 없이 해도 된다. 패키지를 추가했으면 팀원에게 알린다.

## 하지 않을 것

- `main`에 직접 커밋하지 않는다. (최초 뼈대만 예외)
- `rebase`와 `push --force`를 쓰지 않는다.
- `.env`와 API 키를 커밋하지 않는다.
- 패키지 잠금 파일의 충돌을 직접 편집하지 않는다. 패키지 매니저로 다시 생성한다.
- 기능과 관련 없는 리팩터링, 파일 이동, 전체 포맷팅을 하지 않는다.
- 기능 동결 시각(미정) 이후에는 새 기능을 추가하지 않는다. 버그만 고친다.

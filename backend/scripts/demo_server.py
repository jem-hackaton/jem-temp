"""시연 영상 촬영용 로컬 서버. 배포에는 쓰지 않는다.

실행: 레포 루트에서  .\\demo.ps1   (백엔드와 프론트를 함께 띄운다)
- 저장은 메모리에만 한다. 실제 Supabase DB와 Google 로그인은 쓰지 않는다.
- "로그인"을 누르면 시연용 계정을 고르고, 로그인할 때마다 그 계정이 처음 상태로 돌아간다.
- 같은 입력은 저장된 AI 응답(fixtures/demo_cache, ~/.chwippo-demo-cache)을 쓰고, 처음 보는 입력만 실제 API를 부른다 (과금됨).
"""

import asyncio
import json
import os
import sys
import time
from copy import deepcopy
from pathlib import Path
from urllib.parse import urlencode, urlsplit

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
os.environ.update(DEMO_MODE="off", SUPABASE_URL="", SUPABASE_SECRET_KEY="", CORS_ORIGINS="http://localhost:3000")
sys.path.insert(0, str(ROOT))

import httpx  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import HTTPException, Request  # noqa: E402
from fastapi.responses import HTMLResponse, RedirectResponse  # noqa: E402

from app.auth import Bearer, current_user  # noqa: E402
from app.config import FIXTURES_DIR  # noqa: E402
from app.jobs.store import get_store  # noqa: E402
from app.llm import client as llm  # noqa: E402
from app.main import app  # noqa: E402

CACHE = Path.home() / ".chwippo-demo-cache"
DELAY = 1.5  # 저장된 응답도 바로 뜨지 않고 생각하는 화면이 보이게 한다 (초)
FULL, EMPTY = "00000000-0000-4000-8000-00000000000f", "00000000-0000-4000-8000-00000000000e"
ACCOUNTS = {FULL: ("김세종 (목데이터 있음)", "스펙, 공고 2개, 준비 일정, 자소서가 들어 있어요"),
            EMPTY: ("김세종 (처음부터)", "빈 계정이에요. 스펙 등록부터 보여 줄 때 골라요")}
demo = json.loads((ROOT.parent / "frontend/src/lib/demo.json").read_text(encoding="utf-8"))
store = get_store()
assert store.kind == "memory"
store.kind = "supabase"  # 담은 공고 화면의 "데이터베이스가 연결되지 않아" 안내를 숨긴다
seeding, seeded = False, {}
original = llm.generate_structured


async def cached(prompt, schema, system=None):
    name = llm.cache_key("structured", schema.__name__, system, prompt) + ".json"
    for folder in (FIXTURES_DIR / "demo_cache", CACHE):
        if (folder / name).exists():
            await asyncio.sleep(0 if seeding else DELAY)
            return schema.model_validate_json((folder / name).read_text(encoding="utf-8"))
    print("실제 API 호출:", schema.__name__, flush=True)
    result = await original(prompt, schema, system)
    CACHE.mkdir(exist_ok=True)
    (CACHE / name).write_text(result.model_dump_json(indent=1), encoding="utf-8")
    return result


for module in list(sys.modules.values()):
    if getattr(module, "__name__", "").startswith("app.") and getattr(module, "generate_structured", None) is original:
        module.generate_structured = cached


def demo_user(credentials: Bearer) -> str:
    if credentials is None or credentials.credentials not in ACCOUNTS:
        raise HTTPException(401, "로그인이 필요해요. 다시 로그인해 주세요.")
    return credentials.credentials


app.dependency_overrides[current_user] = demo_user


# ---------- 목데이터 ----------

async def seed() -> None:
    """화면과 같은 API를 차례로 불러 목데이터를 만든다."""
    global seeding
    seeding = True
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://demo", timeout=300,
                                 headers={"Authorization": f"Bearer {FULL}"}) as http:
        async def call(method: str, path: str, body: dict | None = None):
            r = await http.request(method, "/api" + path, json=body)
            assert r.is_success, (path, r.status_code, r.text)
            return r.json()

        await call("PUT", "/spec", demo["spec"])
        ids = []
        for p in demo["postings"]:
            ids.append((await call("POST", "/saved/import", {"text": p["text"], "url": None}))["posting"]["id"])
            await call("POST", f"/saved/{ids[-1]}/analyze", {"text": None})
            plan = await call("POST", "/plan/sync")
        docker = next(c for c in plan["cards"] if "Docker" in c["title"])
        await call("POST", f"/plan/cards/{docker['id']}/study")
        await call("POST", f"/plan/cards/{docker['id']}/study/0")
        question = (await call("POST", f"/saved/{ids[0]}/questions",
                               {"text": "누리페이에 지원한 동기를 써 주세요.", "limit": 500}))["questions"][0]["text"]
        await call("POST", f"/saved/{ids[0]}/documents", {"question": question, "action": "draft", "text": "", "note": ""})
    seeding = False
    seeded.update(spec=store.specs[FULL], saved=store.saved[FULL], plan=store.plans[FULL],
                  documents={k: v for k, v in store.documents.items() if k[0] == FULL})
    print("목데이터 준비 끝", flush=True)


def restore(user: str) -> None:
    for table in (store.specs, store.saved, store.plans):
        table.pop(user, None)
    for key in [k for k in store.documents if k[0] == user]:
        del store.documents[key]
    if user == FULL:
        copy = deepcopy(seeded)
        store.specs[user], store.plans[user] = copy["spec"], copy["plan"]
        store.saved[user] = copy["saved"]
        store.documents.update(copy["documents"])


# ---------- 시연용 로그인 (Supabase Auth 흉내) ----------

@app.get("/auth/v1/authorize")
async def authorize(redirect_to: str) -> HTMLResponse:
    if urlsplit(redirect_to).netloc != "localhost:3000":
        raise HTTPException(400, "localhost:3000 에서만 쓸 수 있어요.")
    links = "".join(f'<a href="/demo/login?{urlencode({"user": u, "to": redirect_to})}"><b>{n}</b><span>{d}</span></a>'
                    for u, (n, d) in ACCOUNTS.items())
    return HTMLResponse(f"""<!doctype html><html lang="ko"><meta charset="utf-8"><title>시연용 로그인</title><style>
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#05070c;color:#fff;font-family:Pretendard,"Malgun Gothic",sans-serif}}
main{{width:26rem}}h1{{font-size:1.75rem}}a{{display:block;margin-top:.75rem;padding:1.25rem 1.5rem;border:1px solid #ffffff22;border-radius:1.25rem;
background:#ffffff0d;color:#fff;text-decoration:none}}a:hover{{background:#1f5bff}}b{{font-size:1.1rem}}span{{display:block;margin-top:.25rem;color:#ffffffb3;font-size:.9rem}}
</style><main><h1>시연용 계정 고르기</h1>{links}</main></html>""")


@app.get("/demo/login")
async def login(user: str, to: str) -> RedirectResponse:
    if user not in ACCOUNTS or urlsplit(to).netloc != "localhost:3000":
        raise HTTPException(400)
    if user == FULL and not seeded:
        raise HTTPException(503, "목데이터를 만드는 중이에요. 잠시 후 새로 고쳐 주세요.")
    restore(user)
    return RedirectResponse(f"{to}{'&' if '?' in to else '?'}code={user}")


@app.post("/auth/v1/token")
async def token(request: Request) -> dict:
    body = await request.json()
    user = body.get("auth_code") or body.get("refresh_token")
    if user not in ACCOUNTS:
        raise HTTPException(400, "잘못된 로그인이에요.")
    day = 86400
    return {"access_token": user, "refresh_token": user, "token_type": "bearer", "expires_in": day,
            "expires_at": int(time.time()) + day,
            "user": {"id": user, "aud": "authenticated", "email": "sejong.kim@example.com", "app_metadata": {},
                     "user_metadata": {}, "created_at": "2026-12-23T00:00:00Z"}}


@app.post("/auth/v1/logout", status_code=204)
async def logout() -> None:
    pass


async def main() -> None:
    await seed()
    await uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=8000, log_level="warning")).serve()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    asyncio.run(main())

"""개인 AI 에이전트(Pickle 등)가 취뽀챌린저를 읽을 수 있게 하는 Personal Agent Protocol(Poppy) 1.0 공개 문서.

로그인이 필요 없는 공고 조회만 공개한다. 스펙, 일정, 글처럼 사용자별 자료는 공개하지 않는다.
규격: https://personalagentprotocol.org/docs/1.0/spec
"""

from fastapi import APIRouter, Request
from fastapi.openapi.utils import get_openapi

from app.jobs.routes import router as jobs_router

PUBLIC_PATHS = {"/api/postings"}
router = APIRouter(include_in_schema=False)


def _base(request: Request) -> str:
    return f"https://{request.url.netloc}"  # 규격상 모든 주소는 HTTPS여야 한다


@router.get("/.well-known/poppy.json")
async def discovery(request: Request) -> dict:
    return {
        "protocol_version": "1.0",
        "organization": {"name": "취뽀챌린저", "domain": request.url.netloc},
        "apis": [{
            "type": "openapi",
            "url": f"{_base(request)}/.well-known/poppy-openapi.json",
            "description": "지금 지원할 수 있는 채용, 인턴, 부트캠프, 공모전, 동아리 공고 조회 (로그인 없음, 읽기 전용)",
        }],
    }


@router.get("/.well-known/poppy-openapi.json")
async def openapi(request: Request) -> dict:
    routes = [r for r in jobs_router.routes if r.path in PUBLIC_PATHS]
    return get_openapi(title="취뽀챌린저 공고", version="1.0.0", routes=routes, servers=[{"url": _base(request)}])

"""에이전트 도구 정의. 주제가 정해지면 이 파일의 예시 도구를 교체한다.

도구 하나 = 입력 Pydantic 모델 + 실행 함수.
requires_approval=True 인 도구는 실행 전에 프론트 승인 카드가 뜬다.
"""

import json
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.config import FIXTURES_DIR


class ToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")  # -> additionalProperties: false


@dataclass
class Tool:
    name: str
    description: str
    label: str  # 타임라인에 보일 한국어 문구
    input_model: type[ToolInput]
    run: Callable[[Any], Awaitable[str]]
    requires_approval: bool = False
    approval_title: Callable[[Any], str] | None = None

    def definition(self) -> dict:
        return {
            "name": self.name,
            "description": self.description,
            "input_schema": self.input_model.model_json_schema(),
            "eager_input_streaming": True,  # 입력은 아래 validate()에서 Pydantic으로 검증
        }


def _load(name: str) -> Any:
    return json.loads((FIXTURES_DIR / name).read_text(encoding="utf-8"))


# ---------- 예시 도구 (교체 대상) ----------

class GetProfileInput(ToolInput):
    pass


async def get_profile(_: GetProfileInput) -> str:
    return json.dumps(_load("persona.json"), ensure_ascii=False)


class SearchInput(ToolInput):
    query: str = Field(description="검색어 (한국어 키워드)")


async def search_knowledge(inp: SearchInput) -> str:
    words = inp.query.split()
    docs = [d for d in _load("knowledge.json")
            if any(w in d["title"] + d["body"] for w in words)]
    return json.dumps(docs[:5], ensure_ascii=False) if docs else "검색 결과 없음"


class SubmitInput(ToolInput):
    title: str = Field(description="제출할 문서 제목")
    content: str = Field(description="제출할 본문")


async def submit_document(inp: SubmitInput) -> str:
    # TODO: 실제 주제에 맞게 Supabase insert 등으로 교체
    return f"제출 완료 (접수번호 {uuid.uuid4().hex[:8].upper()})"


TOOLS: dict[str, Tool] = {t.name: t for t in [
    Tool("get_profile", "현재 사용자(학생)의 프로필을 조회한다.", "학생 정보 확인",
         GetProfileInput, get_profile),
    Tool("search_knowledge", "학교 공지·규정·안내 자료를 키워드로 검색한다.", "자료 검색",
         SearchInput, search_knowledge),
    Tool("submit_document", "작성한 문서를 학사 시스템(가상)에 제출한다. 사용자 승인 후 실행된다.",
         "문서 제출", SubmitInput, submit_document,
         requires_approval=True, approval_title=lambda i: f"'{i.title}' 제출"),
]}


def tool_definitions() -> list[dict]:
    return [t.definition() for t in TOOLS.values()]

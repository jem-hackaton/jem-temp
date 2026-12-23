"""수집해 저장한 공고. 모든 사용자가 함께 쓴다 (ADR 0029)."""

from pydantic import BaseModel

from app.schemas import Posting


class CollectedPosting(BaseModel):
    posting: Posting  # 출처에서 받은 그대로
    last_seen: str  # 출처 목록에서 마지막으로 본 수집 시각. 같은 수집에서 본 공고는 값이 같다
    closed: bool = False
    details: dict[str, str] = {}  # 웹 검색으로 찾은 상세 내용. 비어 있으면 아직 찾지 못함
    prompt_version: int = 0  # details를 찾을 때 쓴 프롬프트 버전과 모델
    model: str | None = None
    searched_at: str | None = None


def merge(posting: Posting, row: CollectedPosting | None) -> Posting:
    """출처의 공고에 수집한 상세 내용과 마감 표시를 합친 새 공고를 돌려준다."""
    if row is None:
        return posting
    return posting.model_copy(update={"details": {**posting.details, **row.details}, "closed": row.closed})


def last_collected(rows: dict[str, CollectedPosting], types: tuple[str, ...]) -> list[Posting]:
    """그 유형을 마지막으로 수집했을 때 출처에 있던 공고."""
    found = [r for r in rows.values() if r.posting.type in types]
    latest = max((r.last_seen for r in found), default=None)
    return [r.posting for r in found if r.last_seen == latest]

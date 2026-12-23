"""새 공고의 카드를 이미 완료한 카드와 비교해 재사용을 제안한다.

같은 준비인지는 LLM이 판단하고, 제안은 새 카드에 붙여만 둔다. 사용자가 적용해야 일정이 바뀐다 (apply_reuse).
"""

import json
import re
from typing import Literal

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED
from app.jobs.plan import MERGEABLE, tidy
from app.llm.client import generate_structured
from app.schemas import Card, Plan, Reuse, SavedPosting

# 회사마다 새로 준비해야 하는 것. LLM에 보내지 않아 재사용 제안이 나올 수 없다
COMPANY_ONLY = re.compile(r"지원\s*(동기|이유|한\s*이유|하게\s*된|하신)|입사|포부|회사|당사|귀사|자사")


def _company_only(card: Card, saved: list[SavedPosting]) -> bool:
    text = " ".join([card.title, *(x.text for x in card.sources)])
    ids = {x.posting_id for x in card.sources}
    return bool(COMPANY_ONLY.search(text)) or any(s.posting.org and s.posting.org in text for s in saved if s.posting.id in ids)


def comparable(cards: list[Card], saved: list[SavedPosting]) -> list[Card]:
    return [c for c in cards if c.sources and c.kind in MERGEABLE and not _company_only(c, saved)]


class DraftMatch(BaseModel):
    new_id: str
    done_id: str
    match: Literal["same", "partial"]
    reason: str
    missing_title: str
    missing_hours: int
    missing_steps: list[str]


class DraftMatches(BaseModel):
    matches: list[DraftMatch]


async def find_reuse(new: list[Card], plan: Plan, saved: list[SavedPosting]) -> dict[tuple[str, str], Reuse]:
    """새 카드마다 붙일 제안. 카드 id는 저장할 때 새로 정해지므로 첫 번째 요건을 키로 쓴다."""
    fresh = {f"N{n}": c for n, c in enumerate(comparable(new, saved))}
    done = {f"D{n}": c for n, c in enumerate(comparable([c for c in tidy(plan, saved).cards if c.status == "done"], saved))}
    if not fresh or not done:
        return {}

    def describe(cards: dict[str, Card]) -> str:
        return json.dumps([{"id": k, "title": c.title, "kind": c.kind, "hours": c.hours, "해결하는 항목": [x.text for x in c.sources]} for k, c in cards.items()], ensure_ascii=False)

    draft = await generate_structured(
        f"<자료>\n완료한 준비: {describe(done)}\n새 준비: {describe(fresh)}\n</자료>", DraftMatches,
        system="새 준비마다 이미 완료한 준비로 해결되는지 판단한다. 겹치는 것만 matches에 넣고, 겹치지 않으면 넣지 않는다. "
               "비교 기준은 '해결하는 항목'에 적힌 요건뿐이다. 제목이나 순서가 다른 것은 부족한 것이 아니고, 요건에 없는 내용을 부족하다고 지어내지 않는다. "
               "same: 완료한 준비의 항목이 새 항목의 요건을 포함한다(이미지를 만들어 컨테이너로 실행해 봤으면 컨테이너 실행 능력은 same). "
               "partial: 같은 기술이나 주제지만, 새 항목에 적힌 요건 중 완료한 항목에 없는 것이 분명히 있다"
               "(Docker 기초를 끝냈고 새 항목은 Docker Compose로 여러 컨테이너 운영). "
               "분야만 비슷하고 따로 공부해야 하면 겹치지 않는 것이다(운영체제와 네트워크, Java와 JavaScript). "
               "회사마다 달라지는 준비(지원 동기, 입사 후 포부, 그 회사의 서비스나 인재상)는 절대 넣지 않는다. "
               "reason은 무엇이 겹치고 무엇이 남는지 알려 주는 짧은 한 문장(해요체)이다. "
               "partial이면 missing_title에 부족한 부분만 채우는 '~하기'로 끝나는 짧은 할 일을, missing_hours에 거기에 드는 시간을, "
               "missing_steps에 구체적인 순서 1~3개를 쓴다. same이면 각각 빈 문자열, 0, 빈 목록이다. " + UNTRUSTED)
    found = {}
    for m in draft.matches:
        card, base = fresh.get(m.new_id), done.get(m.done_id)
        if card is None or base is None or (card.kind == "essay") != (base.kind == "essay"):
            continue
        # 같은 경험을 쓰는 문항이라도 답은 새 문항에 맞게 고쳐야 한다
        partial = m.match == "partial" or card.kind == "essay"
        first = card.sources[0]
        found.setdefault((first.posting_id, first.text), Reuse(
            card_id=base.id, match="partial" if partial else "same", reason=m.reason,
            title=(m.missing_title.strip() or card.title) if partial else base.title,
            hours=min(max(m.missing_hours, 1), card.hours) if partial else 0,
            steps=(m.missing_steps[:3] or card.steps) if partial else []))
    return found


def apply_reuse(plan: Plan, card: Card) -> None:
    """제안을 일정에 반영한다. 같은 준비면 완료 카드에 합치고, 일부만 겹치면 부족한 만큼만 남긴다."""
    reuse = card.reuse
    base = next(c for c in plan.cards if c.id == reuse.card_id)
    if reuse.match == "same":
        base.sources += card.sources
        plan.cards.remove(card)
        plan.studies.pop(card.id, None)
    else:
        card.title, card.hours, card.steps = reuse.title, reuse.hours, reuse.steps
        reuse.applied = True

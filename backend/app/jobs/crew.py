"""크루: 함께 준비하는 사람들의 열차, 소식, 공개한 내용 (ADR 0036). 공개 범위는 모두 여기서 거른다."""

import hashlib

from app.jobs.analysis import spec_items
from app.jobs.plan import build_view
from app.schemas import (CardView, Crew, CrewAnswer, CrewEssay, CrewMember, CrewMemberDetail, CrewNews, CrewPosting,
                         CrewProgress, CrewView, Documents, Membership, Plan, SavedPosting, Spec)

MAX_MEMBERS = 5
CODE_LENGTH = 6
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # 헷갈리는 0과 O, 1과 I와 L은 뺀다
WRONG_CODES = 10  # 이만큼 틀리면 잠시 초대 코드를 받지 않는다
WRONG_CODE_SECONDS = 600
STATION_HOURS = 10  # 역과 역 사이의 거리. 우리가 정한 값이다
MAX_NEWS = 10


def news_id(user: str, card_id: str) -> str:
    """카드 id에는 공고 id가 들어 있어 그대로 보내면 비공개 공고를 알 수 있다. 화면에 보내지 않는 user_id와 섞어 숨긴다."""
    return hashlib.sha256(f"{user}:{card_id}".encode()).hexdigest()[:16]


def _done(plan: Plan, saved: list[SavedPosting]) -> tuple[list[CardView], int]:
    cards = build_view(plan, saved).cards
    return [c for c in cards if c.status == "done"], len(cards)


def build(crew: Crew, me: Membership, crewmates: list[tuple[Membership, Plan, list[SavedPosting]]]) -> CrewView:
    members: list[CrewMember] = []
    news: list[tuple[str, CrewNews]] = []
    for m, plan, saved in crewmates:
        mine = m.user_id == me.user_id
        progress = None
        if m.share.progress:
            done, total = _done(plan, saved)
            progress = CrewProgress(done=len(done), total=total, hours=sum(c.hours for c in done))
            for c in done:
                key = news_id(m.user_id, c.id)
                if c.id in plan.done_at:
                    news.append((plan.done_at[c.id], CrewNews(
                        id=key, name=m.name, me=mine, kind=c.kind, title=c.title if m.share.postings else None, hours=c.hours,
                        cheers=[x.name for x, *_ in crewmates if key in x.cheers], cheered=key in me.cheers)))
        members.append(CrewMember(id=m.id, name=m.name, me=mine, progress=progress))
    news.sort(key=lambda x: x[0], reverse=True)
    mine_saved = next(saved for m, _, saved in crewmates if m.user_id == me.user_id)
    return CrewView(name=crew.name, code=crew.code, hours=sum(m.progress.hours for m in members if m.progress),
                    station_hours=STATION_HOURS, members=members, news=[n for _, n in news[:MAX_NEWS]],
                    share=me.share.model_copy(update={"essays": [s.posting.id for s in shared_essays(me, mine_saved)]}))


def shared_essays(m: Membership, saved: list[SavedPosting]) -> list[SavedPosting]:
    return [s for s in saved if m.essays_at.get(s.posting.id) == s.saved_at]


def detail(m: Membership, saved: list[SavedPosting], spec: Spec | None, docs: dict[str, Documents]) -> CrewMemberDetail:
    """불합격은 알리지 않는다. 링크와 포트폴리오에는 이름과 연락처가 있을 수 있어 스펙에서 뺀다."""
    postings = [CrewPosting(title=s.posting.title, org=s.posting.org, deadline=s.posting.deadline)
                for s in saved if not s.rejected] if m.share.postings else None
    items = None
    if m.share.spec:
        items = list(spec_items(spec.model_copy(update={"links": [], "portfolio": None})).values()) if spec else []
    essays = []
    for s in shared_essays(m, saved):
        answers = [CrewAnswer(question=q, text=w.text)
                   for q, w in docs.get(s.posting.id, Documents()).essays.items() if w.text.strip()]
        essays.append(CrewEssay(posting=" ".join(filter(None, [s.posting.org, s.posting.title])), answers=answers))
    return CrewMemberDetail(postings=postings, spec=items, essays=essays)

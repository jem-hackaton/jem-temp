"""면접과 코딩테스트에서 공부할 키워드 추천 (ADR 0039).

면접 키워드는 LLM이 자유롭게 고르고, 설명은 처음 열 때 만든다.
코딩테스트 문제와 학습 사이트는 확인한 목록(fixtures)에서만 고른다.
"""

import json
import uuid
from functools import lru_cache

from pydantic import BaseModel

from app.config import FIXTURES_DIR
from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.certs import active
from app.jobs.study import _clean, _known, _options, _site
from app.llm.client import generate_structured
from app.schemas import (CodingProblem, CodingTopic, Documents, Keyword, KeywordAdvice, KeywordDetail, KeywordQuestion,
                         SavedPosting, Spec)

MAX_KEYWORDS = 5
MAX_TOPICS = 3
WEAK = 65  # 면접 채점 기준에서 이보다 낮으면 핵심이 빠진 답이다


class DraftKeyword(BaseModel):
    title: str
    reason: str
    posting_ids: list[str]


class DraftTopic(BaseModel):
    topic_id: str
    reason: str


class DraftAdvice(BaseModel):
    developer: bool
    interview: list[DraftKeyword]
    coding: list[DraftTopic]


class DraftDetail(BaseModel):
    summary: str
    questions: list[KeywordQuestion]
    evidence_ids: list[str]
    mine: str
    site_id: str


@lru_cache
def topics() -> dict[str, dict]:
    data = json.loads((FIXTURES_DIR / "coding_problems.json").read_text(encoding="utf-8"))
    return {t["id"]: t for t in data["topics"]}


def pick(topic_id: str, shown: set[str]) -> list[CodingProblem]:
    """쉬운 문제 하나와 보통 문제 하나. 지난번에 보여 준 문제는 뒤로 미룬다."""
    problems = sorted((CodingProblem(**p) for p in topics()[topic_id]["problems"]), key=lambda p: p.url in shown)
    easy = min(problems, key=lambda p: p.level)
    return [easy, max((p for p in problems if p != easy), key=lambda p: p.level)]


def _posting(s: SavedPosting) -> dict:
    return {**s.posting.model_dump(include={"type", "org", "title", "tags"}),
            **({"상세": s.posting.details} if s.posting.details else {}),
            "요건": [r.text for r in s.analysis.requirements] if s.analysis else []}


async def suggest(saved: list[SavedPosting], spec: Spec | None, docs: dict[str, Documents],
                  last: KeywordAdvice | None) -> KeywordAdvice:
    targets = {f"P{n}": s.posting.id for n, s in enumerate(active(saved))}
    data = {
        "공고": [{"id": k, **_posting(s)} for k, s in zip(targets, active(saved))],
        "AI 면접에서 점수가 낮았던 기술 질문": [
            {"질문": t.question, "보완할 점": t.feedback.improve} for d in docs.values()
            for i in [*d.interviews, *([d.interview] if d.interview else [])] for t in i.turns
            if t.kind == "기술" and t.feedback and t.feedback.score < WEAK],
        "실제 면접에서 받은 질문": [q for s in saved if s.record for q in s.record.interview_questions],
    }
    listed = [{"topic_id": i, "이름": t["title"], "내용": t["about"]} for i, t in topics().items()]
    draft = await generate_structured(
        f"이미 아는 것:\n{_known(spec)}\n\n코딩테스트 유형 목록: {json.dumps(listed, ensure_ascii=False)}\n\n"
        f"<자료>\n{json.dumps(data, ensure_ascii=False)}\n</자료>",
        DraftAdvice,
        system="취업 준비생이 담은 공고 전체를 보고 면접과 코딩테스트에서 공부할 키워드를 고른다. "
               "developer는 소프트웨어 개발, 데이터, 인프라, 보안처럼 CS 지식을 묻는 직무의 공고가 하나라도 있으면 true다. "
               f"interview는 기술 면접에서 물어볼 만한 CS 개념을 정확히 {MAX_KEYWORDS}개, 여러 공고에 두루 도움이 되는 것부터 쓴다. "
               "developer가 false면 CS 대신 그 직무 면접에서 묻는 직무 지식(기획은 지표 설계, 디자인은 접근성 등)을 고른다. "
               "점수가 낮았던 질문과 실제로 받은 질문에 나온 개념을 먼저 넣는다. 내 스펙의 기술은 면접에서 깊게 물어볼 수 있으니 그 원리를 고른다. "
               "title은 '트랜잭션 격리 수준'처럼 한 번에 공부할 수 있는 크기의 짧은 명사구이고, '운영체제'처럼 과목 전체는 쓰지 않는다. 서로 겹치지 않게 한다. "
               "reason은 공고의 업무나 요건, 또는 위 질문과 어떻게 이어지는지 쓴 한 문장(해요체)이다. 출제된다고 단정하지 않고, 공고의 id는 쓰지 않는다. "
               "posting_ids에는 그 키워드가 도움이 되는 공고의 id만 넣는다. "
               f"coding은 유형 목록에서 직무에 맞는 것을 정확히 {MAX_TOPICS}개, 기초부터 고르고 reason을 한 문장(해요체)으로 쓴다. "
               "developer가 false면 coding은 비운다. " + UNTRUSTED)
    details = {k.title: k.detail for k in last.interview} if last else {}  # 이미 읽은 설명은 다시 만들지 않는다
    interview: dict[str, Keyword] = {}
    for d in draft.interview:
        title = _clean(d.title)
        ids = [v for k, v in targets.items() if k in d.posting_ids]
        if title and ids:
            interview.setdefault(title, Keyword(id=uuid.uuid4().hex[:12], title=title, reason=_clean(d.reason),
                                                posting_ids=ids, detail=details.get(title)))
    if not interview:
        raise ValueError("추천할 키워드가 없음")
    shown = {p.url for t in last.coding for p in t.problems} if last else set()
    coding: dict[str, CodingTopic] = {}
    for d in draft.coding if draft.developer else []:
        if t := topics().get(d.topic_id):
            coding.setdefault(d.topic_id, CodingTopic(title=t["title"], about=t["about"], reason=_clean(d.reason),
                                                      problems=pick(d.topic_id, shown)))
    return KeywordAdvice(developer=draft.developer, interview=list(interview.values())[:MAX_KEYWORDS],
                         coding=list(coding.values())[:MAX_TOPICS])


async def explain(keyword: Keyword, saved: list[SavedPosting], spec: Spec | None) -> KeywordDetail:
    items = spec_items(spec) if spec else {}
    data = {"키워드": keyword.title, "추천한 이유": keyword.reason,
            "공고": [_posting(s) for s in saved if s.posting.id in keyword.posting_ids]}
    draft = await generate_structured(
        "내 스펙:\n" + "\n".join(f"{i}: {t}" for i, t in items.items())
        + f"\n\n{_options()}\n\n<자료>\n{json.dumps(data, ensure_ascii=False)}\n</자료>",
        DraftDetail,
        system="면접을 준비하는 취업 준비생에게 키워드 하나를 설명한다. 모두 쉬운 해요체로 짧게 쓴다. "
               "summary는 무엇이고 왜 필요한지 3~5문장이다. 확실한 내용만 쓴다. "
               "questions는 면접에서 나올 만한 질문 2~3개이고, answer는 꼭 말해야 할 답변 요점 2~3문장이다. "
               "evidence_ids에는 이 키워드와 직접 이어지는 내 경험이나 프로젝트의 번호만 넣고, 없으면 비운다. "
               "mine은 그 경험을 이 키워드로 어떻게 말하면 좋은지 1~2문장이다. 스펙에 없는 사실을 지어내지 않고, 이어지는 경험이 없으면 빈 문자열이다. "
               "site_id는 이 키워드를 공부할 수 있는 사이트를 목록의 id로 하나 고른다. 맞는 것이 없으면 빈 문자열이다. "
               "번호와 링크는 글에 쓰지 않는다. " + UNTRUSTED)
    questions = [KeywordQuestion(question=_clean(q.question), answer=_clean(q.answer)) for q in draft.questions[:3]]
    if not draft.summary.strip() or not questions:
        raise ValueError("설명이나 질문이 비어 있음")
    grounded = any(i in items for i in draft.evidence_ids)  # 근거를 대지 못하면 내 경험과 연결하지 않는다
    return KeywordDetail(summary=_clean(draft.summary), questions=questions,
                         mine=_clean(draft.mine) or None if grounded else None, site=_site(draft.site_id))

"""담은 공고의 직무에 도움이 될 자격증 추천. 사용자가 고른 것만 일정에 넣는다.

어떤 자격증이 맞는지와 이유만 LLM이 고른다. 시험 일정은 fixtures, 시간과 순서는 아래 목록에서 가져온다.
"""

import json
import uuid
from dataclasses import dataclass

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.plan import next_exam
from app.jobs.sources import today, valid_day
from app.llm.client import generate_structured
from app.schemas import Card, CardSource, CertSuggestion, ExamId, Plan, SavedPosting, Spec


@dataclass(frozen=True)
class Cert:
    name: str
    about: str
    hours: int  # 가정
    steps: tuple[str, ...]
    words: tuple[str, ...]  # 스펙에 이 말이 있으면 이미 딴 것으로 본다
    note: str | None = None


CERTS: dict[ExamId, Cert] = {
    "ntq-engineer": Cert("정보처리기사", "소프트웨어 설계, 개발, 데이터베이스 등 개발 전반", 32,
                         ("필기 과목별 핵심 정리하기", "기출문제 풀고 틀린 과목 다시 보기", "시간을 재고 필기 모의시험 풀기"),
                         ("정보처리기사",), "4년제 대학은 보통 졸업 예정자(4학년)부터 볼 수 있어요. 큐넷에서 응시 자격을 확인하세요."),
    "sqld": Cert("SQLD", "데이터 모델링과 SQL 활용. 백엔드와 데이터 직무", 20,
                 ("데이터 모델링 개념 정리하기", "SQL 기본과 활용 문제 풀기", "기출 유형을 시간 재고 풀기"), ("sqld", "sql 개발자", "sql개발자")),
    "adsp": Cert("ADsP", "데이터 이해, 분석 기획, 통계 분석. 데이터 분석 직무", 24,
                 ("데이터 이해와 분석 기획 정리하기", "통계와 데이터 마이닝 문제 풀기", "기출 유형을 시간 재고 풀기"),
                 ("adsp", "데이터분석 준전문가", "데이터분석준전문가")),
    "toeic": Cert("토익", "영어 점수. 공고가 영어나 해외 업무, 어학 성적을 언급할 때", 24,
                  ("모의고사로 지금 점수 확인하기", "약한 파트 유형별로 풀기", "시간을 재고 모의고사 두 번 풀기"), ("토익", "toeic")),
}


def available(plan: Plan, spec: Spec | None) -> list[ExamId]:
    """이미 일정에 있거나 딴 것, 접수할 수 있는 회차가 없는 것은 뺀다."""
    planned = {c.exam_id for c in plan.cards}
    owned = " ".join(filter(None, [*(c.name for c in spec.certificates), *(x.test for x in spec.languages)])).lower() if spec else ""
    return [i for i, c in CERTS.items()
            if i not in planned and not any(w in owned for w in c.words) and next_exam(i, None, c.hours)]


def active(saved: list[SavedPosting]) -> list[SavedPosting]:
    return [s for s in saved if not s.rejected and not (s.posting.deadline and s.posting.deadline < today())]


class DraftCert(BaseModel):
    exam_id: ExamId
    posting_ids: list[str]
    reason: str


class DraftCerts(BaseModel):
    certs: list[DraftCert]


async def suggest(plan: Plan, saved: list[SavedPosting], spec: Spec | None) -> list[CertSuggestion]:
    options = available(plan, spec)
    targets = {f"P{n}": s for n, s in enumerate(active(saved))}
    if not options or not targets:
        return []
    postings = [{"id": k, **s.posting.model_dump(include={"type", "org", "title", "tags"}),
                 "요건": [r.text for r in s.analysis.requirements] if s.analysis else []} for k, s in targets.items()]
    listed = [{"exam_id": i, "이름": CERTS[i].name, "내용": CERTS[i].about, "참고": CERTS[i].note} for i in options]
    draft = await generate_structured(
        "내 스펙:\n" + "\n".join(spec_items(spec).values() if spec else [])
        + f"\n\n자격증 목록: {json.dumps(listed, ensure_ascii=False)}\n\n<자료>\n{json.dumps(postings, ensure_ascii=False)}\n</자료>",
        DraftCerts,
        system="담은 공고의 직무에 실제로 도움이 되는 자격증만 목록에서 고른다. 도움이 큰 것부터 쓰고, 맞는 것이 없으면 비운다. "
               "posting_ids에는 그 자격증이 도움이 되는 공고의 id만 넣는다. "
               "reason은 공고의 어떤 업무나 요건에 어떻게 도움이 되는지 쓴 한 문장(해요체)이다. "
               "공고에 적혀 있지 않은 자격증을 필수나 우대라고 쓰지 않고, 합격을 보장하는 말도 쓰지 않는다. " + UNTRUSTED)
    out = {}
    for d in draft.certs:
        ids = [targets[i].posting.id for i in dict.fromkeys(d.posting_ids) if i in targets]
        if d.exam_id not in options or d.exam_id in out or not ids:
            continue
        cert = CERTS[d.exam_id]
        deadlines = [s.posting.deadline for s in targets.values() if s.posting.id in ids and valid_day(s.posting.deadline)]
        out[d.exam_id] = CertSuggestion(
            exam_id=d.exam_id, name=cert.name, reason=d.reason, note=cert.note, hours=cert.hours, posting_ids=ids,
            exam=next_exam(d.exam_id, min(deadlines, default=None), cert.hours))
    return list(out.values())


def add(plan: Plan, exam_id: ExamId, posting_ids: list[str]) -> None:
    """추천한 자격증을 카드로 만든다. 같은 시험 카드가 이미 있으면 그대로 둔다."""
    if any(c.exam_id == exam_id for c in plan.cards):
        return
    cert = CERTS[exam_id]
    plan.cards.append(Card(id=uuid.uuid4().hex[:12], kind="cert", title=f"{cert.name} 준비하기", hours=cert.hours,
                           steps=list(cert.steps), exam_id=exam_id, recommended=True,
                           sources=[CardSource(posting_id=i, text=cert.name) for i in posting_ids]))

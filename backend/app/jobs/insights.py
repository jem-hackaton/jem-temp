"""공고 요건, 준비 카드, 내 경험, 자소서, 지원 결과를 이어서 한 화면에서는 안 보이는 것을 찾는다.

공고마다 다르게 쓴 요건("SQL", "데이터베이스 활용")은 준비 카드가 이미 하나로 묶고 있다 (plan.draft_tasks).
여기서는 그 연결을 따라가며 세기만 한다. LLM을 부르지 않고 저장하지도 않는다 (ADR 0017).
"""

from collections import Counter

from app.jobs.analysis import score_of
from app.jobs.plan import _name, build_view, tidy
from app.jobs.sources import today
from app.schemas import (Card, Documents, ExperienceFit, ExperienceUse, FailurePattern, Gain, Insights, Lever, Plan,
                         SavedPosting, Spec, StageCount)

RESULTS = 3
MIN_FAILED = 2  # 한 번 부족했던 것은 반복이라고 하지 않는다


def _gaps(card: Card, s: SavedPosting) -> set[str]:
    """이 카드로 채울 수 있는, 그 공고의 부족한 요건."""
    texts = {x.text for x in card.sources if x.posting_id == s.posting.id}
    return {r.text for r in s.analysis.requirements if r.status == "gap" and r.text in texts} if s.analysis else set()


def _open(plan: Plan, saved: list[SavedPosting]) -> list[SavedPosting]:
    """아직 지원서를 내지 않았고 낼 수 있는 공고."""
    sent = {c.id for c in plan.cards if c.kind == "submit" and c.status == "done"}
    return [s for s in saved if not s.rejected and not (s.record and s.record.result)
            and f"submit:{s.posting.id}" not in sent and not (s.posting.deadline and s.posting.deadline < today())]


def _levers(plan: Plan, saved: list[SavedPosting], targets: list[SavedPosting]) -> list[Lever]:
    out = []
    for c in build_view(plan, saved).cards:
        if c.status == "done" or c.kind not in ("study", "cert") or (c.exam and c.exam.in_time is False):
            continue
        gains = []
        for s in targets:
            if filled := _gaps(c, s):
                after = [r.model_copy(update={"status": "met"}) if r.text in filled else r for r in s.analysis.requirements]
                gains.append(Gain(posting=_name(s), before=score_of(s.analysis.requirements), after=score_of(after)))
        if gains:
            out.append(Lever(card_id=c.id, title=c.title, hours=c.hours, gains=gains))
    return sorted(out, key=lambda x: (-len(x.gains), -sum((g.after or 0) - (g.before or 0) for g in x.gains), x.hours))[:RESULTS]


def _about(source: str, name: str, label: str) -> bool:
    """analysis.spec_items가 만든 근거 문구가 이 경험을 가리키는지."""
    base = f"{label}: {name}"
    return source == base or label == "프로젝트" and source.startswith((f"{base} (", f"{base}, ", f"{name} 성과: "))


def _experiences(saved: list[SavedPosting], targets: list[SavedPosting], spec: Spec | None,
                 docs: dict[str, Documents]) -> list[ExperienceUse]:
    texts, cited = {}, {}
    for s in saved:
        essays = docs[s.posting.id].essays.values() if s.posting.id in docs else []
        texts[s.posting.id] = "\n".join([*(w.text for w in essays), s.record.essay if s.record else ""]).strip()
        # 근거를 단 뒤에 사용자가 지운 문장은 세지 않는다
        cited[s.posting.id] = [x for w in essays for e in w.evidence if e.sentence in w.text for x in e.sources]
    if spec is None or not any(texts.values()):
        return []
    names = [("프로젝트", p.name) for p in spec.projects] + [("활동", x) for x in spec.experiences] + [("수상", x) for x in spec.awards]
    out = []
    for label, name in dict.fromkeys(n for n in names if n[1].strip()):
        used = {i for i in texts if (len(name) > 1 and name in texts[i]) or any(_about(x, name, label) for x in cited[i])}
        fits = [ExperienceFit(posting_id=s.posting.id, posting=_name(s), requirement=r.text)
                for s in targets if s.posting.id not in used and s.analysis for r in s.analysis.requirements
                if r.status == "met" and any(_about(x, name, label) for x in r.evidence)]
        out.append(ExperienceUse(name=name, used_in=[_name(s) for s in saved if s.posting.id in used], fits=fits))
    return sorted(out, key=lambda e: (len(e.used_in), -len(e.fits)))  # 묻혀 있는 경험부터


def _patterns(plan: Plan, saved: list[SavedPosting], targets: list[SavedPosting]) -> list[FailurePattern]:
    out = []
    for c in tidy(plan, saved).cards:
        if c.kind not in ("study", "cert"):
            continue
        failed = [_name(s) for s in saved if s.rejected and _gaps(c, s)]
        if len(failed) >= MIN_FAILED:
            out.append(FailurePattern(title=c.title, done=c.status == "done", failed=failed,
                                      active=[_name(s) for s in targets if _gaps(c, s)]))
    return sorted(out, key=lambda p: (p.done, -len(p.failed), -len(p.active)))[:RESULTS]


def find(plan: Plan, saved: list[SavedPosting], spec: Spec | None, docs: dict[str, Documents]) -> Insights:
    targets = _open(plan, saved)
    stages = Counter(s.record.stage if s.record else None for s in saved if s.rejected)
    return Insights(levers=_levers(plan, saved, targets), experiences=_experiences(saved, targets, spec, docs),
                    failures=[StageCount(stage=k, count=n) for k, n in stages.most_common()],
                    patterns=_patterns(plan, saved, targets))

"""처음 잡은 예상 시간을 내 기록으로 보정한다 (ADR 0027). LLM과 모델 학습은 쓰지 않는다."""

import math

from app.schemas import Calibration, Card, CardKind, Plan

# 아래 값은 데이터로 구한 것이 아니라 우리가 정한 가정이다
K = 3  # 기록이 적을 때 1.0 쪽으로 당기는 세기
RATIO_LIMIT = (0.25, 4.0)  # 한 번의 특이한 기록이 전체를 흔들지 않게 자른다
SPREAD = 0.5  # 기록이 없을 때 범위의 폭 (±50%)
MIN_SPREAD = 0.1


def _ratios(plan: Plan) -> dict[CardKind, list[float]]:
    out: dict[CardKind, list[float]] = {}
    for r in plan.records.values():
        low, high = RATIO_LIMIT
        out.setdefault(r.kind, []).append(min(max(r.actual / r.estimate, low), high))
    return out


def calibrations(plan: Plan) -> dict[CardKind, Calibration]:
    return {kind: Calibration(kind=kind, count=len(x), ratio=round(sum(x) / len(x), 2),
                              factor=round((sum(x) + K) / (len(x) + K), 2))
            for kind, x in _ratios(plan).items()}


def apply(plan: Plan, cards: list[Card]) -> dict[str, dict]:
    """cards의 hours를 지금 쓸 값으로 바꾸고, 화면에 보일 정보를 카드 id별로 돌려준다. 저장하지 않는 사본에만 쓴다."""
    found = calibrations(plan)
    out = {}
    for c in cards:
        base, mine = c.hours, plan.overrides.get(c.id)
        done = c.status == "done"
        cal = found.get(c.kind)
        calibrated = False
        if mine is not None:
            c.hours = mine
        elif cal and not done:
            c.hours = max(1, math.floor(base * cal.factor + 0.5))
            calibrated = c.hours != base
        if mine is not None or done:  # 직접 정한 값과 끝낸 일에는 범위가 없다
            low = high = c.hours
        else:
            spread = max(MIN_SPREAD, SPREAD * K / (K + (cal.count if cal else 0)))
            low, high = max(1, math.floor(c.hours * (1 - spread))), math.ceil(c.hours * (1 + spread))
        record = plan.records.get(c.id)
        out[c.id] = {"base_hours": base, "edited": mine is not None, "calibrated": calibrated, "low": low, "high": high,
                     "actual_hours": record.actual if record else None}
    return out

"""LLM 사용량을 기능별 표로 본다. 읽기만 하고 과금되지 않는다 (ADR 0042).

실행: backend/ 에서  .venv/Scripts/python scripts/usage_report.py   (macOS: .venv/bin/python)
  --since 2026-12-24T14:00   이 시각부터 (한국 시간, 기본은 7일 전)
  --until 2026-12-24T15:00   이 시각 전까지 (기본은 지금)
개선 전과 후의 기간으로 두 번 실행하면 같은 표로 비교할 수 있다. 결과는 docs/ai-cost.md에 옮겨 적는다.
필요: backend/.env 의 SUPABASE_URL, SUPABASE_SECRET_KEY. 먼저 sql/schema.sql 을 실행해 둔다.
"""

import argparse
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

from postgrest import APIError  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.jobs.sources import KST  # noqa: E402
from app.llm.usage import load, summarize, to_markdown  # noqa: E402


def _time(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=KST)


def main() -> None:
    now = datetime.now(KST)
    parser = argparse.ArgumentParser(description="기능별 LLM 사용량")
    parser.add_argument("--since", type=_time, default=now - timedelta(days=7))
    parser.add_argument("--until", type=_time, default=now)
    args = parser.parse_args()

    s = get_settings()
    if not (s.supabase_url and s.supabase_secret_key):
        sys.exit("backend/.env에 SUPABASE_URL과 SUPABASE_SECRET_KEY가 없습니다.")
    try:
        usages = load(args.since.isoformat(), args.until.isoformat())
    except APIError as e:
        if e.code != "PGRST205":
            raise
        sys.exit("llm_usage 테이블이 없습니다. Supabase SQL Editor에서 sql/schema.sql을 실행하세요.")
    print(f"{args.since:%Y-%m-%d %H:%M} ~ {args.until:%Y-%m-%d %H:%M} (한국 시간)\n")
    print(to_markdown(summarize(usages)) if usages else "이 기간에 기록이 없습니다.")


if __name__ == "__main__":
    main()

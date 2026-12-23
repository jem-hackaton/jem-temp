"""공고를 수집해 Supabase에 저장하고, 채용·인턴의 지원 요건을 웹 검색으로 찾는다 (과금됨, 공고당 약 $0.016. ADR 0027).

실행: backend/ 에서  .venv/Scripts/python scripts/collect_postings.py   (macOS: .venv/bin/python)
  --dry-run   저장과 검색 없이 대상 개수와 예상 비용만 본다
  --limit 5   5개만 찾는다
필요: backend/.env 의 OPENAI_API_KEY, SUPABASE_URL, SUPABASE_SECRET_KEY. 먼저 sql/schema.sql 을 실행해 둔다.

이미 찾은 공고는 다시 찾지 않는다. 중간에 멈췄으면 같은 명령을 다시 실행하면 이어서 한다.
"""

import argparse
import asyncio
import logging
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)  # .env 를 읽기 위해
sys.path.insert(0, str(ROOT))
sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

from app.jobs.collect import COST_USD, collect  # noqa: E402
from app.jobs.store import get_store  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="공고 수집")
    parser.add_argument("--dry-run", action="store_true", help="저장과 검색 없이 대상 개수와 예상 비용만 보기")
    parser.add_argument("--limit", type=int, help="상세 내용을 찾을 공고 수")
    args = parser.parse_args()
    if args.limit is not None and args.limit < 0:
        parser.error("--limit은 0 이상이어야 합니다")

    logging.basicConfig(level=logging.WARNING, format="%(message)s")
    logging.getLogger("app.jobs.collect").setLevel(logging.INFO)
    store = get_store()
    if store.kind != "supabase":
        if not args.dry_run:
            sys.exit("backend/.env에 SUPABASE_URL과 SUPABASE_SECRET_KEY가 없어 저장할 수 없습니다.")
        print("Supabase 설정이 없어 모든 공고를 새 공고로 계산합니다.")

    r = asyncio.run(collect(store, limit=args.limit, dry_run=args.dry_run))
    print(f"공고 {r.collected}개 확인, 마감된 것으로 보이는 채용·인턴 {r.closed}개")
    if args.dry_run:
        print(f"상세 내용을 찾을 공고 {r.targets}개, 예상 비용 약 ${r.targets * COST_USD:.2f}")
    else:
        print(f"상세 내용 {r.found}/{r.targets}개 찾음")
        for name in r.missing or []:
            print(f"  못 찾음: {name}")
    if r.failed_sources:
        sys.exit(f"불러오지 못한 출처: {', '.join(r.failed_sources)}")


if __name__ == "__main__":
    main()

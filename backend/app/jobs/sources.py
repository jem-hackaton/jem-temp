"""모집 중인 공고를 외부 출처에서 불러온다.

출처별로 10분 동안 메모리에 캐시한다. 불러오지 못하면 직전 결과, 그것도 없으면
마지막으로 수집해 둔 공고(ADR 0029)나 fixtures/postings.json 을 쓰고 live=False 로 알린다.
수집해 둔 상세 내용과 마감 표시는 공고 번호로 합친다.
링커리어와 자소설닷컴은 서버 요청을 거절(403)하므로 직접 수집하지 않는다.
"""

import asyncio
import hashlib
import json
import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import httpx

from app.config import FIXTURES_DIR
from app.jobs.collected import CollectedPosting, last_collected, merge
from app.jobs.store import get_store
from app.schemas import Posting, PostingList, PostingSource

log = logging.getLogger(__name__)
KST = timezone(timedelta(hours=9))
TTL_SECONDS = 600

EMPLOYMENT_TYPES = {"신입": "job", "체험형 인턴": "intern_experience", "채용연계형 인턴": "intern_conversion"}
IT_INDUSTRIES = {"001", "002"}  # 부트텐트 분류: 소프트웨어·AI개발 / 데이터·인프라·보안


def today() -> str:
    return datetime.now(KST).date().isoformat()


def now() -> str:
    return datetime.now(KST).isoformat()


def valid_day(day: str | None) -> str | None:
    """달력에 있는 YYYY-MM-DD만 돌려준다. 출처가 2026-12-98 같은 마감일을 주기도 해서, 날짜를 계산하기 전에 거른다."""
    try:
        return day if day and date.fromisoformat(day).isoformat() == day else None
    except ValueError:
        return None


def _id(prefix: str, url: str) -> str:
    return f"{prefix}-{hashlib.sha1(url.encode()).hexdigest()[:8]}"


def _details(**items: str | None) -> dict[str, str]:
    return {k.replace("_", " "): v.strip() for k, v in items.items() if v and v.strip()}


def parse_recruit(body: str) -> list[Posting]:
    return [
        Posting(
            id=f"job-{p['id']}", type=EMPLOYMENT_TYPES.get(p["employment"], "intern"),
            org=p["company_name"], title=p["title"], deadline=p["deadline"], tags=p["job_tags"],
            url=p["sources"][0]["url"], apply_url=p["apply_url"], source="링커리어·자소설닷컴",
            details=_details(모집_분야=", ".join(d["name"] for d in p["divisions"] or [])),
        )
        for p in json.loads(body)["postings"] if p["status"] == "open"
    ]


def parse_contests(body: str) -> list[Posting]:
    found: dict[str, Posting] = {}
    for issue in json.loads(body):
        for block in re.split(r"\n(?=### \[)", (issue["body"] or "").replace("\r\n", "\n").replace("\\~", "~")):
            m = re.match(r"### \[(.+)\]\((\S+)\)\n\*\*마감\*\* (\d{4}-\d{2}-\d{2})([^\n]*)", block)
            if not m or m[2] in found:
                continue
            title, url, deadline, meta = m.groups()
            host = re.search(r"\*\*주최\*\* (.+?)(?: · \*\*|$)", meta)
            field = re.search(r"\*\*분야\*\* (.+)$", meta)
            summary = re.search(r"^> (.+)$", block, re.M)
            lines = dict(re.findall(r"^- ([^:\n]+): (.+)$", block, re.M))
            found[url] = Posting(
                id=_id("contest", url), type="contest", org=host[1] if host else None,
                title=re.sub(r"\\([\[\]_*])", r"\1", title), deadline=deadline,
                tags=[field[1].strip()] if field else [], url=url, apply_url=url, source="링커리어·위비티",
                details=_details(소개=summary[1] if summary else None, 지원_자격=lines.get("참가 자격"),
                                 팀_구성=lines.get("팀 구성"), 제출물=lines.get("제출물"),
                                 상금=lines.get("상금"), 일정=lines.get("기타 일정")),
            )
    return list(found.values())


def _embedded_objects(text: str, key: str) -> list[dict]:
    """페이지에 박힌 JSON에서 key를 직접 가진 객체를 모두 꺼낸다."""
    decoder, out = json.JSONDecoder(), []
    for m in re.finditer(f'"{key}":', text):
        depth, i = 0, m.start()
        while i > 0:
            i -= 1
            if text[i] == "}":
                depth += 1
            elif text[i] == "{":
                if depth == 0:
                    break
                depth -= 1
        try:
            out.append(decoder.raw_decode(text, i)[0])
        except json.JSONDecodeError:
            continue
    return out


def parse_bootcamps(body: str) -> list[Posting]:
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', body)
    found: dict[str, Posting] = {}
    for c in _embedded_objects("".join(json.loads(f'"{x}"') for x in chunks), "batchId"):
        if not (c.get("title") and c.get("regEndDate") and IT_INDUSTRIES & set(c.get("industries") or [])):
            continue
        url = f"https://boottent.com/camps/{c['campId']}_{c['batchId']}"
        tuition = c.get("tuition")
        found[url] = Posting(
            id=_id("bootcamp", url), type="bootcamp", org=c.get("brandName"),
            title=" ".join(filter(None, [c["title"], c.get("batchName")])), deadline=c["regEndDate"][:10],
            tags=(c.get("keywords") or [])[:12], url=url, apply_url=c.get("campUrl") or url, source="부트텐트",
            details=_details(
                지원_자격=c.get("qualification"), 필요한_사전_지식=c.get("requiredPreKnowledge"),
                교육_기간=f"{c.get('startDate')} ~ {c.get('endDate')}",
                비용="무료" if c.get("costOption") == "free" else f"{tuition}만원" if tuition else None,
                장소={"online": "온라인", "mix": "온·오프라인 혼합"}.get(c.get("onoff"), c.get("place")),
                취업_지원=c.get("jobOpportunityText")),
        )
    if not found:
        raise ValueError("부트캠프 데이터를 찾지 못함 (페이지 구조 변경)")
    return list(found.values())


def _snapshot(*types: str) -> list[Posting]:
    raw = json.loads((FIXTURES_DIR / "postings.json").read_text(encoding="utf-8"))["postings"]
    labels = {"eligibility": "지원 자격", "summary": "소개", "team": "팀 구성", "deliverables": "제출물",
              "prize": "상금", "other_schedule": "일정", "course_period": "교육 기간", "cost": "비용", "format": "장소"}
    return [
        Posting(**{k: p[k] for k in ("id", "type", "org", "title", "deadline", "tags", "url", "apply_url")},
                source=p["source"]["name"].split(" (")[0],
                details={labels[k]: v for k, v in p["details"].items() if k in labels and v})
        for p in raw if p["type"] in types
    ]


@dataclass
class Source:
    name: str
    url: str
    parse: Callable[[str], list[Posting]]
    snapshot_types: tuple[str, ...]
    cached: list[Posting] | None = None
    live: bool = False
    expires: float = 0


SOURCES = [
    Source("채용·인턴", "https://raw.githubusercontent.com/ysl-bots/Recruit-Subscribe-IT/main/data/postings.json",
           parse_recruit, ("job", "intern", "intern_experience", "intern_conversion")),
    Source("공모전", "https://api.github.com/repos/ysl-bots/Contest-Subscribe-IT/issues?state=open&per_page=20",
           parse_contests, ("contest",)),
    Source("부트캠프", "https://boottent.com/camps/category/001", parse_bootcamps, ("bootcamp",)),
]
_lock = asyncio.Lock()


@dataclass
class _Collected:
    rows: dict[str, CollectedPosting]
    expires: float = 0


_collected = _Collected({})


async def collected() -> dict[str, CollectedPosting]:
    """수집해 둔 공고. 읽지 못해도(테이블이 없는 경우 포함) 공고 목록은 보여 줘야 하므로 직전 값을 쓴다."""
    if time.monotonic() >= _collected.expires:
        try:
            _collected.rows = await asyncio.to_thread(get_store().list_postings)
            _collected.expires = time.monotonic() + TTL_SECONDS
        except Exception as e:
            log.warning("수집한 공고를 읽지 못함: %r", e)
            _collected.expires = time.monotonic() + 60
    return _collected.rows


async def fetch(client: httpx.AsyncClient, s: Source) -> list[Posting]:
    res = await client.get(s.url)
    res.raise_for_status()
    return await asyncio.to_thread(s.parse, res.text)


async def _refresh(client: httpx.AsyncClient, s: Source, rows: dict[str, CollectedPosting]) -> None:
    if time.monotonic() < s.expires:
        return
    try:
        s.cached, s.live = await fetch(client, s), True
        s.expires = time.monotonic() + TTL_SECONDS
    except Exception as e:  # 한 출처가 죽거나 형식이 바뀌어도 나머지 공고는 보여 준다
        log.warning("공고 출처 실패 %s: %r", s.name, e)
        if s.cached is None:
            s.cached = last_collected(rows, s.snapshot_types) or _snapshot(*s.snapshot_types)
        s.live = False
        s.expires = time.monotonic() + 60


async def load_postings() -> PostingList:
    rows = await collected()
    async with _lock:
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            await asyncio.gather(*(_refresh(client, s, rows) for s in SOURCES))
    groups = [(s.name, s.cached or [], s.live) for s in SOURCES]
    groups.append(("동아리", _snapshot("club"), False))  # 자동으로 불러올 수 있는 출처가 아직 없음

    postings, sources, now = [], [], today()
    for name, items, live in groups:
        still_open = [merge(p, rows.get(p.id)) for p in items if p.deadline is None or p.deadline >= now]
        postings += still_open
        sources.append(PostingSource(name=name, count=len(still_open), live=live))
    postings.sort(key=lambda p: (p.deadline or "9999", p.title))
    return PostingList(postings=postings, sources=sources)

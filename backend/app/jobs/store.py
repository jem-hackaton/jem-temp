"""사용자별 스펙과 담은 공고 저장소. Supabase가 설정돼 있으면 Supabase, 아니면 메모리(개발용)."""

from collections import defaultdict
from functools import lru_cache
from typing import Protocol

from app.config import get_settings
from app.db import get_db
from app.jobs.collected import CollectedPosting
from app.schemas import Crew, Documents, Membership, Plan, SavedPosting, Spec


class Store(Protocol):
    kind: str

    def get_spec(self, user: str) -> Spec | None: ...
    def put_spec(self, user: str, spec: Spec) -> None: ...
    def get_portfolio(self, user: str) -> bytes | None: ...
    def put_portfolio(self, user: str, pdf: bytes) -> None: ...
    def delete_portfolio(self, user: str) -> None: ...
    def list_saved(self, user: str) -> list[SavedPosting]: ...
    def get_saved(self, user: str, posting_id: str) -> SavedPosting | None: ...
    def put_saved(self, user: str, saved: SavedPosting) -> None: ...
    def delete_saved(self, user: str, posting_id: str) -> None: ...
    def get_plan(self, user: str) -> Plan: ...
    def put_plan(self, user: str, plan: Plan) -> None: ...
    def get_documents(self, user: str, posting_id: str) -> Documents: ...
    def list_documents(self, user: str) -> dict[str, Documents]: ...
    def put_documents(self, user: str, posting_id: str, docs: Documents) -> None: ...
    def get_crew(self, crew_id: str) -> Crew | None: ...
    def find_crew(self, code: str) -> Crew | None: ...
    def put_crew(self, crew: Crew) -> None: ...
    def delete_crew(self, crew_id: str) -> None: ...
    def get_member(self, user: str) -> Membership | None: ...
    def list_members(self, crew_id: str) -> list[Membership]: ...
    def put_member(self, member: Membership) -> None: ...
    def delete_member(self, user: str) -> None: ...
    def list_postings(self) -> dict[str, CollectedPosting]: ...
    def put_postings(self, rows: list[CollectedPosting]) -> None: ...


class MemoryStore:
    kind = "memory"

    def __init__(self):
        self.specs: dict[str, Spec] = {}
        self.portfolios: dict[str, bytes] = {}
        self.saved: dict[str, dict[str, SavedPosting]] = defaultdict(dict)
        self.plans: dict[str, Plan] = {}
        self.documents: dict[tuple[str, str], Documents] = {}
        self.postings: dict[str, CollectedPosting] = {}
        self.crews: dict[str, Crew] = {}
        self.members: dict[str, Membership] = {}

    def get_spec(self, user):
        return self.specs.get(user)

    def put_spec(self, user, spec):
        self.specs[user] = spec

    def get_portfolio(self, user):
        return self.portfolios.get(user)

    def put_portfolio(self, user, pdf):
        self.portfolios[user] = pdf

    def delete_portfolio(self, user):
        self.portfolios.pop(user, None)

    def list_saved(self, user):
        return sorted(self.saved[user].values(), key=lambda s: s.saved_at, reverse=True)

    def get_saved(self, user, posting_id):
        return self.saved[user].get(posting_id)

    def put_saved(self, user, saved):
        self.saved[user][saved.posting.id] = saved

    def delete_saved(self, user, posting_id):
        self.saved[user].pop(posting_id, None)
        self.documents.pop((user, posting_id), None)

    def get_plan(self, user):
        return self.plans.get(user, Plan()).model_copy(deep=True)

    def put_plan(self, user, plan):
        self.plans[user] = plan

    def get_documents(self, user, posting_id):
        return self.documents.get((user, posting_id), Documents()).model_copy(deep=True)

    def list_documents(self, user):
        return {pid: d.model_copy(deep=True) for (u, pid), d in self.documents.items() if u == user}

    def put_documents(self, user, posting_id, docs):
        self.documents[user, posting_id] = docs.model_copy(deep=True)

    def get_crew(self, crew_id):
        return self.crews.get(crew_id)

    def find_crew(self, code):
        return next((c for c in self.crews.values() if c.code == code), None)

    def put_crew(self, crew):
        self.crews[crew.id] = crew

    def delete_crew(self, crew_id):
        self.crews.pop(crew_id, None)

    def get_member(self, user):
        found = self.members.get(user)
        return found and found.model_copy(deep=True)

    def list_members(self, crew_id):
        return sorted((m.model_copy(deep=True) for m in self.members.values() if m.crew_id == crew_id), key=lambda m: m.joined_at)

    def put_member(self, member):
        self.members[member.user_id] = member

    def delete_member(self, user):
        self.members.pop(user, None)

    def list_postings(self):
        return {k: r.model_copy(deep=True) for k, r in self.postings.items()}

    def put_postings(self, rows):
        self.postings.update({r.posting.id: r.model_copy(deep=True) for r in rows})


class SupabaseStore:
    """테이블은 backend/sql/schema.sql 로 만든다."""
    kind = "supabase"

    def get_spec(self, user):
        rows = get_db().table("specs").select("data").eq("user_id", user).execute().data
        return Spec.model_validate(rows[0]["data"]) if rows else None

    def put_spec(self, user, spec):
        get_db().table("specs").upsert({"user_id": user, "data": spec.model_dump()}).execute()

    def _files(self):
        return get_db().storage.from_("portfolios")

    def get_portfolio(self, user):
        return self._files().download(f"{user}/portfolio.pdf")

    def put_portfolio(self, user, pdf):
        self._files().upload(f"{user}/portfolio.pdf", pdf, {"content-type": "application/pdf", "upsert": "true"})

    def delete_portfolio(self, user):
        self._files().remove([f"{user}/portfolio.pdf"])

    def _saved(self, user):
        return get_db().table("saved_postings").select("data").eq("user_id", user)

    def list_saved(self, user):
        rows = self._saved(user).execute().data
        return sorted((SavedPosting.model_validate(r["data"]) for r in rows), key=lambda s: s.saved_at, reverse=True)

    def get_saved(self, user, posting_id):
        rows = self._saved(user).eq("posting_id", posting_id).execute().data
        return SavedPosting.model_validate(rows[0]["data"]) if rows else None

    def put_saved(self, user, saved):
        get_db().table("saved_postings").upsert(
            {"user_id": user, "posting_id": saved.posting.id, "data": saved.model_dump()},
            on_conflict="user_id,posting_id").execute()

    def delete_saved(self, user, posting_id):
        for table in ("documents", "saved_postings"):
            get_db().table(table).delete().eq("user_id", user).eq("posting_id", posting_id).execute()

    def get_plan(self, user):
        rows = get_db().table("plans").select("data").eq("user_id", user).execute().data
        return Plan.model_validate(rows[0]["data"]) if rows else Plan()

    def put_plan(self, user, plan):
        get_db().table("plans").upsert({"user_id": user, "data": plan.model_dump()}).execute()

    def get_documents(self, user, posting_id):
        rows = (get_db().table("documents").select("data").eq("user_id", user).eq("posting_id", posting_id)
                .execute().data)
        return Documents.model_validate(rows[0]["data"]) if rows else Documents()

    def list_documents(self, user):
        rows = get_db().table("documents").select("posting_id,data").eq("user_id", user).execute().data
        return {r["posting_id"]: Documents.model_validate(r["data"]) for r in rows}

    def put_documents(self, user, posting_id, docs):
        get_db().table("documents").upsert(
            {"user_id": user, "posting_id": posting_id, "data": docs.model_dump()},
            on_conflict="user_id,posting_id").execute()

    def _crew(self, column, value):
        rows = get_db().table("crews").select("data").eq(column, value).execute().data
        return Crew.model_validate(rows[0]["data"]) if rows else None

    def get_crew(self, crew_id):
        return self._crew("id", crew_id)

    def find_crew(self, code):
        return self._crew("code", code)

    def put_crew(self, crew):
        get_db().table("crews").upsert({"id": crew.id, "code": crew.code, "data": crew.model_dump()}).execute()

    def delete_crew(self, crew_id):
        get_db().table("crews").delete().eq("id", crew_id).execute()

    def _members(self, column, value):
        rows = get_db().table("crew_members").select("data").eq(column, value).execute().data
        return sorted((Membership.model_validate(r["data"]) for r in rows), key=lambda m: m.joined_at)

    def get_member(self, user):
        return next(iter(self._members("user_id", user)), None)

    def list_members(self, crew_id):
        return self._members("crew_id", crew_id)

    def put_member(self, member):
        get_db().table("crew_members").upsert(
            {"user_id": member.user_id, "crew_id": member.crew_id, "data": member.model_dump()}).execute()

    def delete_member(self, user):
        get_db().table("crew_members").delete().eq("user_id", user).execute()

    def list_postings(self):
        out: dict[str, CollectedPosting] = {}
        while True:  # Supabase는 한 번에 1000개까지만 돌려준다
            rows = get_db().table("postings").select("id,data").order("id").range(len(out), len(out) + 999).execute().data
            out |= {r["id"]: CollectedPosting.model_validate(r["data"]) for r in rows}
            if len(rows) < 1000:
                return out

    def put_postings(self, rows):
        data = {r.posting.id: {"id": r.posting.id, "data": r.model_dump()} for r in rows}  # 같은 공고가 두 번 있으면 upsert가 실패한다
        if data:
            get_db().table("postings").upsert(list(data.values())).execute()


@lru_cache
def get_store() -> Store:
    s = get_settings()
    return SupabaseStore() if s.supabase_url and s.supabase_secret_key else MemoryStore()

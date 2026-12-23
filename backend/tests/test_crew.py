"""크루: 초대, 정원, 열차 거리, 응원, 공개 범위."""

import json

import pytest

import app.jobs.crew as crew
import app.jobs.crew_routes as crew_routes
import app.jobs.plan as plan
from app.jobs.store import get_store
from app.schemas import Documents, Plan, Portfolio, Spec, University, Writing
from tests.test_plan import card, saved

USERS = [f"00000000-0000-4000-8000-00000000000{c}" for c in "abcdef"]
A, B = USERS[:2]


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "")
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "")
    monkeypatch.setattr(plan, "today", lambda: "2027-01-01")
    get_store.cache_clear()
    crew_routes._wrong.clear()
    yield
    get_store.cache_clear()


@pytest.fixture
def call(client):
    def send(method, path="", user=A, **body):
        return client.request(method, f"/api/crew{path}", headers={"X-User-Id": user}, json=body or None)
    return send


def prepare(user, posting="a", hours=8, **kw):
    """공고 하나와 준비 카드 하나를 넣는다."""
    s = saved(posting, gaps=["Docker"], **kw)
    s.posting.org = f"{posting}회사"
    get_store().put_saved(user, s)
    get_store().put_plan(user, Plan(cards=[card(id=f"c-{posting}", ids=(posting,), hours=hours)]))


def finish(client, user, card_id="c-a", status="done"):
    res = client.patch(f"/api/plan/cards/{card_id}", headers={"X-User-Id": user}, json={"status": status})
    assert res.status_code == 200


@pytest.fixture
def pair(call):
    """A가 만든 크루에 B가 들어온 상태."""
    code = call("POST", name="새벽 열차", member_name="하린").json()["code"]
    assert call("POST", "/join", B, code=code, member_name="도윤").status_code == 200
    return code


def member_id(call, name):
    return next(m["id"] for m in call("GET").json()["members"] if m["name"] == name)


def test_create_invite_and_join(call):
    assert call("GET").json() is None
    made = call("POST", name=" 새벽 열차 ", member_name="하린").json()
    assert (made["name"], made["hours"], [m["name"] for m in made["members"]]) == ("새벽 열차", 0, ["하린"])
    assert call("GET", f"/invite/{made['code']}", B).json() == {"name": "새벽 열차", "members": ["하린"], "full": False}
    joined = call("POST", "/join", B, code=made["code"], member_name="도윤").json()
    assert [(m["name"], m["me"]) for m in joined["members"]] == [("하린", False), ("도윤", True)]
    assert call("GET", "/invite/wrong", B).status_code == 404
    assert call("POST", "/join", USERS[2], code="wrong", member_name="서우").status_code == 404


def test_code_is_short_and_ignores_case(call, pair):
    assert len(pair) == 6 and set(pair) <= set(crew.CODE_LETTERS)
    assert call("GET", f"/invite/{pair.lower()}", USERS[2]).status_code == 200
    assert call("GET").json()["code"] == pair  # 다시 열어도 그대로다


def test_old_long_code_becomes_short_when_opened(call, pair):
    store = get_store()
    old = store.find_crew(pair)
    store.put_crew(old.model_copy(update={"code": "aB3x_9Qz-Lm1"}))
    assert call("GET", "/invite/aB3x_9Qz-Lm1", USERS[2]).status_code == 200
    code = call("GET").json()["code"]
    assert len(code) == 6
    assert call("GET", user=B).json()["code"] == code
    assert call("GET", "/invite/aB3x_9Qz-Lm1", USERS[2]).status_code == 404


def test_too_many_wrong_codes_are_blocked_per_person(call, pair, monkeypatch):
    for _ in range(crew.WRONG_CODES):
        assert call("GET", "/invite/ZZZZZZ", USERS[2]).status_code == 404
    assert call("GET", f"/invite/{pair}", USERS[2]).status_code == 429
    assert call("POST", "/join", USERS[2], code=pair, member_name="서우").status_code == 429
    assert call("GET", f"/invite/{pair}", USERS[3]).status_code == 200
    monkeypatch.setattr(crew, "WRONG_CODE_SECONDS", 0)
    assert call("GET", f"/invite/{pair}", USERS[2]).status_code == 200


def test_one_crew_per_person_five_people_and_unique_names(call):
    code = call("POST", name="크루", member_name="0").json()["code"]
    assert call("POST", name="또", member_name="0").status_code == 409
    assert call("POST", "/join", B, code=code, member_name="0").status_code == 409  # 같은 이름
    for i, u in enumerate(USERS[1:5], 1):
        assert call("POST", "/join", u, code=code, member_name=str(i)).status_code == 200
    assert call("GET", f"/invite/{code}", USERS[5]).json()["full"]
    assert call("POST", "/join", USERS[5], code=code, member_name="6").status_code == 409


@pytest.mark.parametrize("body", [{"name": " ", "member_name": "하린"}, {"name": "크루", "member_name": ""}, {"name": "가" * 21, "member_name": "하린"}])
def test_rejects_bad_names(call, body):
    assert call("POST", **body).status_code == 422


def test_finished_cards_move_the_train_and_make_news(client, call, pair):
    prepare(A, "a", hours=8)
    prepare(B, "b", hours=5)
    assert call("GET").json()["hours"] == 0
    finish(client, A, "c-a")
    finish(client, B, "c-b")
    crew = call("GET").json()
    assert crew["hours"] == 13
    assert [(n["name"], n["hours"], n["me"]) for n in crew["news"]] == [("도윤", 5, False), ("하린", 8, True)]  # 최근 것부터
    finish(client, B, "c-b", "doing")
    crew = call("GET").json()
    assert (crew["hours"], len(crew["news"])) == (8, 1)


def test_train_does_not_go_back_after_rejection(client, call, pair):
    prepare(A)
    finish(client, A)
    client.patch("/api/saved/a", headers={"X-User-Id": A}, json={"rejected": True})
    assert call("GET").json()["hours"] == 8


def test_only_progress_is_shown_at_first(client, call, pair):
    prepare(B, "secret-posting")
    get_store().put_documents(B, "secret-posting", Documents(essays={"지원 동기": Writing(text="비밀 자소서")}))
    finish(client, B, "c-secret-posting")
    finish(client, B, "submit:secret-posting")
    crew = call("GET")
    assert crew.json()["members"][1]["progress"]["done"] == 2
    assert crew.json()["news"][0]["title"] is None
    detail = call("GET", f"/members/{member_id(call, '도윤')}")
    assert detail.json() == {"postings": None, "spec": None, "essays": []}
    for text in (crew.text, detail.text):
        assert "secret-posting" not in text and "비밀" not in text and B not in text


def test_shares_only_what_was_turned_on(client, call, pair):
    prepare(B, "b")
    get_store().put_saved(B, saved("other"))
    get_store().put_saved(B, saved("failed").model_copy(update={"rejected": True}))
    essay = Writing(text="배포를 해 봤습니다", note="비밀 메모")
    for posting in ("b", "other"):
        get_store().put_documents(B, posting, Documents(essays={f"문항 {posting}": essay}))
    get_store().put_spec(B, Spec.model_validate({}).model_copy(update={
        "name": "실명", "phone": "010-1234-5678", "skills": ["Python"], "links": ["https://github.com/real-name"],
        "universities": [University(name="세종대", major="컴퓨터공학과", start=None, end=None, status=None, gpa=None, gpa_max=None)],
        "portfolio": Portfolio(filename="p.pdf", size=1, uploaded_at="", text="포트폴리오 본문")}))
    finish(client, B, "c-b")
    crew = call("PUT", "/me/share", B, progress=True, postings=True, spec=True, essays=["b", "not-mine"]).json()
    assert crew["share"]["essays"] == ["b"]
    assert call("GET").json()["news"][0]["title"] == "c-b"
    detail = call("GET", f"/members/{member_id(call, '도윤')}").json()
    assert [p["title"] for p in detail["postings"]] == ["공고 b", "공고 other"]  # 불합격은 알리지 않는다
    assert detail["essays"] == [{"posting": "b회사 공고 b", "answers": [{"question": "문항 b", "text": "배포를 해 봤습니다"}]}]
    assert "기술: Python" in detail["spec"]
    text = json.dumps(detail, ensure_ascii=False)
    for private in ("실명", "010", "github", "포트폴리오", "비밀 메모"):
        assert private not in text


def test_essay_is_private_again_after_saving_the_posting_again(call, pair):
    prepare(B, "b")
    call("PUT", "/me/share", B, essays=["b"])
    get_store().put_saved(B, saved("b").model_copy(update={"saved_at": "2027-01-02"}))
    assert call("GET", user=B).json()["share"]["essays"] == []


def test_hidden_progress_is_not_added_to_the_train(client, call, pair):
    prepare(A)
    finish(client, A)
    call("PUT", "/me/share", progress=False)
    crew = call("GET", user=B).json()
    assert (crew["hours"], crew["news"], crew["members"][0]["progress"]) == (0, [], None)


def test_cheer(client, call, pair):
    prepare(B, "b")
    finish(client, B, "c-b")
    news = call("GET").json()["news"][0]["id"]
    for _ in range(2):  # 두 번 눌러도 한 번이다
        cheered = call("POST", "/cheer", news_id=news, on=True).json()["news"][0]
        assert (cheered["cheers"], cheered["cheered"]) == (["하린"], True)
    assert call("GET", user=B).json()["news"][0]["cheers"] == ["하린"]
    assert call("POST", "/cheer", B, news_id=news, on=True).status_code == 409  # 내 소식
    assert call("POST", "/cheer", news_id="nothing", on=True).status_code == 409
    assert call("POST", "/cheer", news_id=news, on=False).json()["news"][0]["cheers"] == []


def test_outsiders_cannot_see_members(call, pair):
    target = member_id(call, "하린")
    other = USERS[2]
    assert call("GET", f"/members/{target}", other).status_code == 404
    call("POST", user=other, name="다른 크루", member_name="서우")
    assert call("GET", f"/members/{target}", other).status_code == 404


def test_leaving_removes_me_and_the_empty_crew(call, pair):
    assert call("DELETE", "/me").status_code == 204
    assert call("GET").json() is None
    assert [m["name"] for m in call("GET", user=B).json()["members"]] == ["도윤"]
    assert call("DELETE", "/me", B).status_code == 204
    assert call("GET", f"/invite/{pair}").status_code == 404

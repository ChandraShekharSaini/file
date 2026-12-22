"""Role hierarchy: super_admin > admin (brands) > sub_brand_admin (owns sub-brands) > manager.

Runs against the isolated SQLite test database configured in conftest.py. Every run
creates its own uniquely named brands/users, so it is safe to re-run on the same database.
"""
import itertools as _it
import uuid

_n = _it.count(int(__import__("time").time()) % 1_000_000 * 10)


def _phone() -> str:
    """A different valid Indian mobile each call: the same phone or email within minutes is (rightly) treated as a duplicate check-in."""
    return f"+919{next(_n) % 1_000_000_000:09d}"


import pytest
from fastapi.testclient import TestClient

PASSWORD = "correct-horse-battery"


class Api:
    def __init__(self, app, email: str):
        self.c = TestClient(app)
        body = self.c.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD}).json()
        self.csrf = body["data"]["csrf_token"]

    def call(self, method: str, url: str, **kw):
        return self.c.request(method, f"/api/v1{url}", headers={"X-CSRF-Token": self.csrf}, **kw)

    def get(self, url, **kw): return self.call("GET", url, **kw)
    def post(self, url, **kw): return self.call("POST", url, **kw)
    def patch(self, url, **kw): return self.call("PATCH", url, **kw)

    def data(self, url, **kw):
        r = self.get(url, **kw)
        assert r.status_code == 200, (url, r.text)
        return r.json()["data"]


@pytest.fixture(scope="module")
def world():
    from app.core.database import SessionLocal
    from app.core.security import hash_password
    from app.main import app
    from app.modules.brands.models import Brand
    from app.modules.sub_brands.models import SubBrand, SubBrandLocation
    from app.modules.users.models import Role, User

    tag = uuid.uuid4().hex[:8]
    ids: dict[str, object] = {}
    with SessionLocal() as db:
        def user(key, role, **kw):
            u = User(full_name=f"{key} {tag}", email=f"{key}.{tag}@t.io".lower(), role=role,
                     password_hash=hash_password(PASSWORD), **kw)
            db.add(u); db.flush(); ids[key] = u.id
            return u

        user("sa", Role.super_admin)
        brands = {k: Brand(name=f"Brand{k} {tag}") for k in "AB"}
        db.add_all(brands.values()); db.flush()
        admin_a, admin_b = user("adminA", Role.admin), user("adminB", Role.admin)
        admin_a.admin_brands = [brands["A"]]; admin_b.admin_brands = [brands["B"]]
        mgr = {k: user(f"s{k}", Role.sub_brand_admin, brand_id=brands[k[0]].id) for k in ("A1", "A2", "B1")}
        for k, m in mgr.items():
            sb = SubBrand(brand_id=brands[k[0]].id, name=f"Sub{k} {tag}", assigned_user_id=m.id,
                          locations=[SubBrandLocation(name="Hyderabad")])
            db.add(sb); db.flush(); ids[f"sb{k}"] = sb.id
        # two managers on SubA1 take check-ins in rotation; SubA2 and SubB1 have none (owner fallback)
        for key in ("mgrA1a", "mgrA1b"):
            user(key, Role.manager, brand_id=brands["A"].id, sub_brand_id=ids["sbA1"])
        db.commit()
        ids.update(brandA=brands["A"].id, brandB=brands["B"].id)

    tc = TestClient(app)
    for k in ("A1", "A2", "B1"):
        r = tc.post("/api/v1/leads", headers={"Idempotency-Key": f"hier-{tag}-{k}"}, json={
            "full_name": f"Visitor {k}", "email": f"v{k}.{tag}@x.io", "phone": _phone(),
            "sub_brand_id": str(ids[f"sb{k}"]), "reason": "Hierarchy test"})
        assert r.status_code == 201, r.text
    return {"app": app, "tag": tag, "ids": ids,
            "as_": lambda key: Api(app, f"{key}.{tag}@t.io".lower())}


def names(rows, key="name"):
    return {r[key] for r in rows}


def test_brand_visibility_and_management(world):
    t, ids = world["tag"], world["ids"]
    sa, admin_a, mgr = world["as_"]("sa"), world["as_"]("adminA"), world["as_"]("sA1")
    assert names(admin_a.data("/brands")) == {f"BrandA {t}"}
    assert admin_a.get(f"/brands/{ids['brandB']}").status_code == 404
    assert admin_a.post("/brands", json={"name": f"Nope {t}"}).status_code == 403  # only super admin
    assert admin_a.patch(f"/brands/{ids['brandA']}", json={"description": "mine"}).status_code == 200
    assert admin_a.patch(f"/brands/{ids['brandB']}", json={"description": "x"}).status_code == 404
    assert admin_a.patch(f"/brands/{ids['brandA']}/status", json={"is_active": True}).status_code == 403
    assert names(mgr.data("/brands")) == {f"BrandA {t}"}
    assert mgr.patch(f"/brands/{ids['brandA']}", json={"description": "x"}).status_code == 403
    assert {f"BrandA {t}", f"BrandB {t}"} <= names(sa.data("/brands"))
    assert sa.post("/brands", json={"name": f"Created {t}"}).status_code == 201


def test_sub_brand_scope(world):
    t, ids = world["tag"], world["ids"]
    admin_a, mgr, rec = world["as_"]("adminA"), world["as_"]("sA1"), world["as_"]("mgrA1a")
    assert names(admin_a.data("/sub-brands")) == {f"SubA1 {t}", f"SubA2 {t}"}
    assert names(mgr.data("/sub-brands")) == {f"SubA1 {t}"}
    assert names(rec.data("/sub-brands")) == {f"SubA1 {t}"}
    assert admin_a.get(f"/sub-brands/{ids['sbB1']}").status_code == 404
    assert mgr.get(f"/sub-brands/{ids['sbA2']}").status_code == 404
    # sub brand admin may edit their own sub-brand's details, but not status or assignment
    assert mgr.patch(f"/sub-brands/{ids['sbA1']}", json={"description": "d"}).status_code == 200
    assert mgr.patch(f"/sub-brands/{ids['sbA1']}/status", json={"is_active": True}).status_code == 403
    assert rec.patch(f"/sub-brands/{ids['sbA1']}", json={"description": "d"}).status_code == 403
    # cannot hand a sub-brand to a sub brand admin from another brand
    r = admin_a.patch(f"/sub-brands/{ids['sbA1']}/assignment", json={"assigned_user_id": str(ids["sB1"])})
    assert r.status_code == 422
    assert admin_a.patch(f"/sub-brands/{ids['sbA1']}/assignment",
                         json={"assigned_user_id": str(ids["sA2"])}).status_code == 200
    # the old owner loses access immediately; restore so other tests keep their fixture
    assert mgr.get(f"/sub-brands/{ids['sbA1']}").status_code == 404
    assert admin_a.patch(f"/sub-brands/{ids['sbA1']}/assignment",
                         json={"assigned_user_id": str(ids["sA1"])}).status_code == 200
    # ... and a brand-B admin can't create under brand A
    r = world["as_"]("adminB").post("/sub-brands", json={
        "brand_id": str(ids["brandA"]), "name": "x", "assigned_user_id": str(ids["sB1"]), "location": {"name": "Pune"}})
    assert r.status_code == 422


def test_lead_scope_follows_the_hierarchy(world):
    t = world["tag"]
    def seen(key):
        rows = world["as_"](key).data("/leads", params={"q": t, "page_size": 100})["items"]
        return {r["sub_brand"]["name"] for r in rows}
    assert seen("sa") == {f"SubA1 {t}", f"SubA2 {t}", f"SubB1 {t}"}
    assert seen("adminA") == {f"SubA1 {t}", f"SubA2 {t}"}
    assert seen("adminB") == {f"SubB1 {t}"}
    assert seen("sA2") <= {f"SubA1 {t}", f"SubA2 {t}"} and f"SubB1 {t}" not in seen("sA2")
    assert seen("sB1") == {f"SubB1 {t}"}
    assert seen("mgrA1a") | seen("mgrA1b") <= {f"SubA1 {t}"}
    rows = world["as_"]("sa").data("/leads", params={"q": t})["items"]
    b1 = next(r for r in rows if r["sub_brand"]["name"] == f"SubB1 {t}")
    assert world["as_"]("adminA").get(f"/leads/{b1['id']}").status_code == 404
    assert world["as_"]("mgrA1a").get(f"/leads/{b1['id']}").status_code == 404
    assert world["as_"]("adminB").get(f"/leads/{b1['id']}").status_code == 200
    exp = world["as_"]("adminA").get("/reports/leads/export", params={"q": t})
    assert exp.status_code == 200 and "SubB1" not in exp.text and "SubA2" in exp.text


def test_dashboard_is_scoped(world):
    d = world["as_"]("sB1").data("/dashboard/summary")
    assert (d["total_brands"], d["total_sub_brands"], d["total_managers"]) == (1, 1, 0)
    assert {b["name"] for b in d["by_brand"]} == {f"BrandB {world['tag']}"}
    assert world["as_"]("adminA").data("/dashboard/summary")["total_sub_brands"] == 2


def test_user_management_follows_rank_and_tenancy(world):
    t, ids = world["tag"], world["ids"]
    sa, admin_a, mgr, rec = (world["as_"](k) for k in ("sa", "adminA", "sA1", "mgrA1a"))
    def new(role, email, **kw):
        kw = {"store": "Hyderabad", **kw} if role == "manager" else kw
        return dict(full_name="New Person", email=f"{email}.{t}@t.io", password=PASSWORD, role=role, **kw)

    assert rec.get("/users").status_code == 403
    # you can only create tiers strictly below you
    assert admin_a.post("/users", json=new("admin", "x1", brand_ids=[str(ids["brandA"])])).status_code == 403
    assert admin_a.post("/users", json=new("super_admin", "x2")).status_code == 403
    assert mgr.post("/users", json=new("sub_brand_admin", "x3", brand_id=str(ids["brandA"]))).status_code == 403
    # ... inside your own brand / sub-brand
    assert admin_a.post("/users", json=new("sub_brand_admin", "x4", brand_id=str(ids["brandB"]))).status_code == 422
    assert admin_a.post("/users", json=new("sub_brand_admin", "x5", brand_id=str(ids["brandA"]))).status_code == 201
    assert mgr.post("/users", json=new("manager", "m1", sub_brand_id=str(ids["sbA2"]))).status_code == 422
    r = mgr.post("/users", json=new("manager", "m2", sub_brand_id=str(ids["sbA1"])))
    assert r.status_code == 201 and r.json()["data"]["role"] == "manager"
    assert admin_a.post("/users", json=new("manager", "x6", sub_brand_id=str(ids["sbB1"]))).status_code == 422
    assert admin_a.post("/users", json=new("receptionist", "x7", sub_brand_id=str(ids["sbA1"]))).status_code == 422  # role removed
    r = mgr.post("/users", json=new("manager", "x8", sub_brand_id=str(ids["sbA1"])))
    assert r.status_code == 201 and r.json()["data"]["brand_id"] == str(ids["brandA"])
    # placement is required for the role
    assert sa.post("/users", json=new("admin", "x9")).status_code == 422
    assert sa.post("/users", json=new("sub_brand_admin", "y1")).status_code == 422
    assert sa.post("/users", json=new("manager", "y3")).status_code == 422
    r = sa.post("/users", json=new("admin", "y2", brand_ids=[str(ids["brandA"]), str(ids["brandB"])]))
    assert r.status_code == 201 and len(r.json()["data"]["brand_ids"]) == 2

    # visibility: strictly lower tiers inside your tenancy only
    emails = lambda api: {u["email"] for u in api.data("/users")}
    mine = emails(admin_a)
    assert f"sa1.{t}@t.io" in mine and f"mgra1a.{t}@t.io" in mine
    assert f"sb1.{t}@t.io" not in mine and f"adminb.{t}@t.io" not in mine
    assert {u["role"] for u in admin_a.data("/users")} <= {"admin", "sub_brand_admin", "manager"}  # includes themselves
    assert {u["role"] for u in mgr.data("/users")} <= {"sub_brand_admin", "manager"}
    assert world["as_"]("mgrA1a").get("/users").status_code == 403  # managers don't manage the team
    assert f"sb1.{t}@t.io" in emails(sa)
    assert admin_a.get(f"/users/{ids['sB1']}").status_code == 404
    assert admin_a.patch(f"/users/{ids['adminB']}", json={"full_name": "Hacked"}).status_code == 404
    assert mgr.patch(f"/users/{ids['sA2']}/status", json={"is_active": False}).status_code == 404
    assert admin_a.patch(f"/users/{ids['mgrA1a']}", json={"sub_brand_id": str(ids["sbB1"])}).status_code == 422


def test_audit_log_is_limited_to_the_admins_own_brands(world):
    t = world["tag"]
    assert world["as_"]("sA1").get("/audit-logs").status_code == 403
    assert world["as_"]("mgrA1a").get("/audit-logs").status_code == 403
    sa_actions = world["as_"]("sa").data("/audit-logs", params={"page_size": 100})["items"]
    assert any(a["user_name"] == f"sa {t}" or a["user_name"] for a in sa_actions)
    admin_logs = world["as_"]("adminA").data("/audit-logs", params={"page_size": 100})["items"]
    assert admin_logs and all(a["user_name"] and (t in a["user_name"]) for a in admin_logs)
    assert not any(a["user_name"] == f"adminB {t}" or a["user_name"] == f"mB1 {t}" for a in admin_logs)


def _post_lead(world, sub_brand_key: str, tag_suffix: str):
    r = TestClient(world["app"]).post(
        "/api/v1/leads", headers={"Idempotency-Key": f"rr-{world['tag']}-{tag_suffix}"}, json={
            "full_name": f"Rotation {tag_suffix}", "email": f"rr{tag_suffix}.{world['tag']}@x.io",
            "phone": _phone(), "sub_brand_id": str(world["ids"][sub_brand_key]), "reason": "Rotation test"})
    assert r.status_code == 201, r.text
    return r.json()["data"]["assigned_manager"]["id"]


def _active_managers(world, key="sA1"):
    rows = world["as_"](key).data("/users", params={"role": "manager", "page_size": 100})
    rows = rows["items"] if isinstance(rows, dict) else rows
    return {u["id"] for u in rows if u["is_active"]}


def _loads(world, key="sA1", sb="sbA1"):
    return {m["id"]: m["active_leads"] for m in world["as_"](key).data(f"/sub-brands/{world['ids'][sb]}/managers")}


def test_new_customers_go_to_the_least_loaded_manager(world):
    managers = _active_managers(world)
    assert len(managers) >= 2
    for i in range(3 * len(managers)):
        before = _loads(world)
        picked = _post_lead(world, "sbA1", f"a{i}")
        assert before[picked] == min(before.values())
    after = _loads(world)
    assert max(after.values()) - min(after.values()) <= 1


def test_rotation_skips_inactive_managers_and_falls_back_to_the_owner(world):
    ids = world["ids"]
    owner = world["as_"]("sA1")
    others = _active_managers(world) - {str(ids["mgrA1a"])}
    for uid in others:
        assert owner.patch(f"/users/{uid}/status", json={"is_active": False}).status_code == 200
    try:
        assert {_post_lead(world, "sbA1", f"s{i}") for i in range(3)} == {str(ids["mgrA1a"])}
    finally:
        for uid in others:
            assert owner.patch(f"/users/{uid}/status", json={"is_active": True}).status_code == 200
    # sub-brands without managers fall back to their sub brand admin
    assert _post_lead(world, "sbB1", "fb") == str(ids["sB1"])


def test_manager_sees_only_assigned_check_ins_while_the_owner_sees_all(world):
    t, ids = world["tag"], world["ids"]
    def mine(key):
        rows = world["as_"](key).data("/leads", params={"q": t, "page_size": 100})["items"]
        return {r["id"] for r in rows}
    a, b, owner = mine("mgrA1a"), mine("mgrA1b"), mine("sA1")
    assert a and b and not (a & b)  # disjoint, each non-empty after the rotation tests
    assert a | b <= owner
    for key, uid in (("mgrA1a", ids["mgrA1a"]), ("mgrA1b", ids["mgrA1b"])):
        rows = world["as_"](key).data("/leads", params={"q": t, "page_size": 100})["items"]
        assert all(r["assigned_manager"]["id"] == str(uid) for r in rows)


def test_global_search_returns_only_what_the_caller_can_open(world):
    t = world["tag"]

    def groups(key, q):
        data = world["as_"](key).data("/search", params={"q": q, "limit": 20})
        return {g["kind"]: g for g in data["groups"]}

    # Check-ins: scoped exactly like the list view.
    sa, admin_a, owner = groups("sa", "Visitor"), groups("adminA", "Visitor"), groups("sA1", "Visitor")
    titles = lambda g: {h["title"] for h in g["check_in"]["hits"]}
    assert "Visitor B1" in titles(sa)
    assert "Visitor B1" not in titles(admin_a) and {"Visitor A1", "Visitor A2"} <= titles(admin_a)
    assert titles(owner) == {"Visitor A1"}
    # A manager only finds check-ins assigned to them (the two managers' results never overlap).
    a, b = groups("mgrA1a", "Rotation"), groups("mgrA1b", "Rotation")
    ids_a = {h["id"] for h in a.get("check_in", {"hits": []})["hits"]}
    ids_b = {h["id"] for h in b.get("check_in", {"hits": []})["hits"]}
    assert not (ids_a & ids_b)
    # Which groups exist depends on the role: people and sub-brands need a page to open.
    assert "sub_brand" not in groups("mgrA1a", t)
    assert "person" not in groups("mgrA1a", t)
    assert "brand" not in groups("adminA", t) and "brand" in groups("sa", t)
    # People and sub-brands stay inside the caller's tenancy.
    emails = lambda g: {h["subtitle"] for h in g["person"]["hits"]}
    assert f"sb1.{t}@t.io" not in emails(groups("sA1", t))
    assert f"mgra1a.{t}@t.io" in emails(groups("sA1", t))
    assert f"sb1.{t}@t.io" in emails(groups("sa", t))
    assert {h["title"] for h in groups("sA1", "Sub")["sub_brand"]["hits"]} == {f"SubA1 {t}"}
    # Input handling: too short is rejected, LIKE wildcards are literal, nothing found is an empty list.
    assert world["as_"]("sa").get("/search", params={"q": "a"}).status_code == 422
    assert world["as_"]("sa").data("/search", params={"q": "%%"})["groups"] == []
    assert TestClient(world["app"]).get("/api/v1/search", params={"q": "Visitor"}).status_code == 401

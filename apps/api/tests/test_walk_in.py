"""Walk-in tool: assignment rules, staff registration, editing, reassignment, drawings and export.

Runs against the isolated SQLite test database configured in conftest.py. Each test builds its
own brand and team, so assignment results don't depend on what other tests left behind.
"""
import csv
import io
import itertools
import time
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from tests.test_hierarchy import PASSWORD, Api

_n = itertools.count(int(time.time()) % 1_000_000 * 10 + 5)


def _phone() -> str:
    return f"+918{next(_n) % 1_000_000_000:09d}"


class Shop:
    """One brand with two sub-brands (mb, tf), each with an owner and two managers."""

    def __init__(self):
        from app.core.database import SessionLocal
        from app.core.security import hash_password
        from app.main import app
        from app.modules.brands.models import Brand
        from app.modules.sub_brands.models import SubBrand, SubBrandLocation
        from app.modules.users.models import Role, User

        self.app, self.tag, self.ids = app, uuid.uuid4().hex[:8], {}
        with SessionLocal() as db:
            brand = Brand(name=f"Shop {self.tag}", max_stores=5)  # a test below adds a third store
            db.add(brand)
            db.flush()

            def user(key, role, **kw):
                u = User(full_name=f"{key} {self.tag}", email=f"{key}.{self.tag}@t.io", role=role,
                         password_hash=hash_password(PASSWORD), brand_id=brand.id, **kw)
                db.add(u)
                db.flush()
                self.ids[key] = str(u.id)
                return u

            for sub in ("mb", "tf"):
                owner = user(f"{sub}owner", Role.sub_brand_admin)
                sb = SubBrand(brand_id=brand.id, name=f"{sub} {self.tag}", assigned_user_id=owner.id,
                              locations=[SubBrandLocation(name=n) for n in ("Hyderabad", "Bangalore")])
                db.add(sb)
                db.flush()
                self.ids[sub] = str(sb.id)
                for key in (f"{sub}1", f"{sub}2"):
                    user(key, Role.manager, sub_brand_id=sb.id)
            db.commit()

    def as_(self, key):
        return Api(self.app, f"{key}.{self.tag}@t.io")

    def body(self, sub="mb", **kw):
        n = uuid.uuid4().hex[:8]
        return {"full_name": f"Cust {n}", "email": f"{n}@x.io", "phone": _phone(), "reason": "Windows",
                "sub_brand_id": self.ids[sub], **kw}

    def staff_body(self, sub="mb", **kw):
        return self.body(sub, location="Surat", lead_source="Referral", customer_type="new", **{"store": "Hyderabad", **kw})

    def public(self, body):
        return TestClient(self.app).post("/api/v1/leads", json=body, headers={"Idempotency-Key": str(uuid.uuid4())})

    def staff(self, key, body):
        api = self.as_(key)
        return api.c.post("/api/v1/leads/staff", json=body,
                          headers={"X-CSRF-Token": api.csrf, "Idempotency-Key": str(uuid.uuid4())})

    def lead(self, lead_id, as_="mbowner"):
        return self.as_(as_).data(f"/leads/{lead_id}")

    def who(self, response):
        assert response.status_code == 201, response.text
        mid = response.json()["data"]["assigned_manager"]["id"]
        return next(k for k, v in self.ids.items() if v == mid)

    def age(self, lead_id):
        """Move a lead out of the duplicate-submit window."""
        from sqlalchemy import update

        from app.core.database import engine
        from app.modules.leads.models import Lead

        with engine.begin() as c:
            c.execute(
                update(Lead)
                .where(Lead.id == uuid.UUID(lead_id))
                .values(created_at=datetime.now(UTC) - timedelta(days=2))
            )


@pytest.fixture
def shop():
    return Shop()


def test_walk_ins_balance_by_active_leads(shop):
    first = shop.public(shop.body())
    second = shop.public(shop.body())
    assert {shop.who(first), shop.who(second)} == {"mb1", "mb2"}
    # Closing a lead frees its manager, so they are next.
    winner = shop.who(first)
    lead_id = first.json()["data"]["id"]
    assert shop.as_(winner).patch(f"/leads/{lead_id}", json={"status": "won"}).status_code == 200
    assert shop.who(shop.public(shop.body())) == winner


def test_visit_after_a_sales_call_goes_to_the_same_manager(shop):
    call = shop.staff("mb2", shop.staff_body(channel="phone", assigned_user_id=shop.ids["mb2"]))
    assert shop.who(call) == "mb2"
    lead = shop.lead(call.json()["data"]["id"])
    assert (lead["channel"], lead["registered_by"]["id"], lead["status"]) == ("phone", shop.ids["mb2"], "new")
    # The same phone within minutes is not swallowed as a duplicate of the phone enquiry,
    # and a visit that follows the call is not counted as a repeat visit.
    phone = lead["phone"]
    visit = shop.public(shop.body(phone=phone))
    assert shop.who(visit) == "mb2"
    assert visit.json()["data"]["already_checked_in"] is False and visit.json()["data"]["repeat_count"] == 0
    # A phone call after the visit is not shown as a repeat visit.
    shop.age(visit.json()["data"]["id"])
    again = shop.staff("mb2", shop.staff_body(channel="phone", phone=phone))
    assert shop.lead(again.json()["data"]["id"])["repeat_count"] == 0
    # Same customer counted once towards workload.
    loads = {m["id"]: m["active_leads"] for m in shop.as_("mbowner").data(f"/sub-brands/{shop.ids['mb']}/managers")}
    assert loads[shop.ids["mb2"]] == 1


def test_email_also_identifies_a_returning_customer(shop):
    first = shop.staff("mbowner", shop.staff_body(assigned_user_id=shop.ids["mb2"]))
    email = shop.lead(first.json()["data"]["id"])["email"]
    shop.age(first.json()["data"]["id"])  # otherwise it is the same visit submitted twice
    assert shop.who(shop.public(shop.body(email=email, sub_brand_id=shop.ids["mb"]) | {"phone": _phone()})) == "mb2"


def test_unavailable_previous_manager(shop):
    first = shop.public(shop.body())
    gone = shop.who(first)
    phone = shop.lead(first.json()["data"]["id"])["phone"]
    shop.age(first.json()["data"]["id"])
    owner = shop.as_("mbowner")
    assert owner.patch(f"/users/{shop.ids[gone]}/status", json={"is_active": False}).status_code == 200

    preview = owner.post("/leads/assignment-preview", json={"sub_brand_id": shop.ids["mb"], "phone": phone}).json()["data"]
    assert preview["previous_unavailable"] and preview["suggested"] is None and preview["existing_customer"]
    # Staff must choose...
    r = shop.staff("mbowner", shop.staff_body(phone=phone))
    assert r.status_code == 422 and "unavailable" in r.text
    # ...while the public form still checks the visitor in and flags it.
    visit = shop.public(shop.body(phone=phone))
    other = shop.who(visit)
    assert other != gone
    assert shop.lead(visit.json()["data"]["id"])["assignment_method"] == "previous_unavailable"
    titles = [n["title"] for n in owner.data("/notifications")["items"]]
    assert any(t.startswith("Choose a manager") for t in titles)


def test_public_responses_never_expose_staff_data(shop):
    body = shop.body()
    first = shop.public(body)
    lead_id = first.json()["data"]["id"]
    shop.as_("mbowner").patch(f"/leads/{lead_id}", json={"quotation_value": "125000.50"})
    again = shop.public(body | {"reason": "Something else"})  # duplicate guard returns the earlier lead
    assert again.json()["data"]["already_checked_in"] is True
    for response in (first, again):
        assert not {"email", "phone", "status", "quotation_value", "order_value", "registered_by"} & set(response.json()["data"])
        assert response.json()["data"]["can_open"] is False
    # Visitors cannot pick a manager or log a phone enquiry.
    assert shop.public(shop.body(assigned_user_id=shop.ids["mb1"])).status_code == 422
    assert shop.public(shop.body(channel="phone")).status_code == 422
    assert shop.public(shop.body(drawing_link="javascript:alert(1)")).status_code == 422


def test_staff_registration_rules(shop):
    # Required for staff.
    assert shop.staff("mb1", shop.body()).status_code == 422
    assert shop.staff("mb1", shop.staff_body() | {"location": "   "}).status_code == 422
    # A manager of the other sub-brand cannot be chosen.
    assert shop.staff("mbowner", shop.staff_body(assigned_user_id=shop.ids["tf1"])).status_code == 422
    # A manager may register interest in the sibling sub-brand, without choosing who gets it.
    r = shop.staff("mb1", shop.staff_body("tf"))
    assert shop.who(r) in {"tf1", "tf2"} and r.json()["data"]["can_open"] is False
    assert shop.staff("mb1", shop.staff_body("tf", assigned_user_id=shop.ids["tf1"])).status_code == 403
    assert shop.staff("mb1", shop.staff_body()).json()["data"]["can_open"] in (True, False)
    # ... and cannot see into it.
    assert shop.as_("mb1").get(f"/sub-brands/{shop.ids['tf']}/managers").status_code == 404
    assert shop.as_("mb1").post("/leads/assignment-preview",
                                json={"sub_brand_id": shop.ids["tf"], "phone": _phone()}).status_code == 404
    assert TestClient(shop.app).post("/api/v1/leads/staff", json=shop.staff_body(),
                                     headers={"Idempotency-Key": str(uuid.uuid4())}).status_code == 401


def test_edit_and_reassign_follow_scope(shop):
    r = shop.staff("mbowner", shop.staff_body(assigned_user_id=shop.ids["mb1"]))
    lead_id = r.json()["data"]["id"]
    mine, colleague = shop.as_("mb1"), shop.as_("mb2")
    assert colleague.patch(f"/leads/{lead_id}", json={"status": "won"}).status_code == 404
    assert colleague.patch(f"/leads/{lead_id}/assignee", json={"assigned_user_id": shop.ids["mb2"]}).status_code == 404

    ok = mine.patch(f"/leads/{lead_id}", json={"status": "in_progress", "order_value": 5000, "location": "Pune"})
    assert ok.status_code == 200, ok.text
    assert (ok.json()["data"]["status"], ok.json()["data"]["order_value"], ok.json()["data"]["location"]) == (
        "in_progress", "5000.00", "Pune")
    for bad in ({"order_value": -1}, {"status": None}, {"sub_brand_id": shop.ids["tf"]}, {"full_name": ""}):
        assert mine.patch(f"/leads/{lead_id}", json=bad).status_code == 422, bad

    assert mine.patch(f"/leads/{lead_id}/assignee", json={"assigned_user_id": shop.ids["tf1"]}).status_code == 422
    handed = mine.patch(f"/leads/{lead_id}/assignee", json={"assigned_user_id": shop.ids["mb2"]})
    assert handed.status_code == 200 and handed.json()["data"]["assignment_method"] == "manual"
    assert mine.get(f"/leads/{lead_id}").status_code == 404
    assert any("assigned to you" in n["title"] for n in colleague.data("/notifications")["items"])

    log = shop.as_("mbowner")
    assert log.get("/audit-logs").status_code == 403
    from sqlalchemy import select

    from app.core.database import SessionLocal
    from app.modules.audit.models import AuditLog
    with SessionLocal() as db:
        rows = db.scalars(select(AuditLog).where(AuditLog.entity_id == uuid.UUID(lead_id))).all()
    assert {"lead.create", "lead.update", "lead.assign"} <= {a.action for a in rows}
    assert "Pune" not in str([a.meta for a in rows])  # field names only


def test_drawings(shop):
    r = shop.staff("mbowner", shop.staff_body(assigned_user_id=shop.ids["mb1"]))
    lead_id = r.json()["data"]["id"]
    api = shop.as_("mb1")

    def upload(who, data, name="plan.pdf"):
        return who.post(f"/leads/{lead_id}/files", params={"filename": name}, content=data)

    assert upload(api, b"not a drawing").status_code == 422
    assert upload(api, b"%PDF-" + b"0" * (4 * 1024 * 1024)).status_code == 422
    assert upload(shop.as_("mb2"), b"%PDF-1.7").status_code == 404
    first = upload(api, b"%PDF-1.7 hello", '../../etc/"plan".pdf')
    assert first.status_code == 201, first.text
    assert first.json()["data"]["filename"] == '"plan".pdf'
    file_id = first.json()["data"]["id"]
    got = api.get(f"/leads/{lead_id}/files/{file_id}")
    assert got.content == b"%PDF-1.7 hello" and got.headers["content-disposition"].startswith("attachment;")
    assert shop.as_("tfowner").get(f"/leads/{lead_id}/files/{file_id}").status_code == 404
    for _ in range(4):
        assert upload(api, b"\x89PNG\r\n\x1a\nxx", "a.png").status_code == 201
    assert upload(api, b"%PDF-1.7").status_code == 422  # five is the limit
    assert api.call("DELETE", f"/leads/{lead_id}/files/{file_id}").status_code == 200
    assert len(api.data(f"/leads/{lead_id}/files")) == 4


def test_registrar_can_attach_drawings_after_handing_the_lead_to_a_colleague(shop):
    r = shop.staff("mb1", shop.staff_body(assigned_user_id=shop.ids["mb2"]))
    lead_id = r.json()["data"]["id"]
    api = shop.as_("mb1")
    up = api.post(f"/leads/{lead_id}/files", params={"filename": "a.pdf"}, content=b"%PDF-1.7")
    assert up.status_code == 201, up.text
    assert api.get(f"/leads/{lead_id}/files").status_code == 404  # upload only
    assert api.get(f"/leads/{lead_id}/files/{up.json()['data']['id']}").status_code == 404


def _set_stores(shop):
    owner = shop.as_("mbowner")
    for key, store in (("mb1", "Hyderabad"), ("mb2", "Bangalore")):
        assert owner.patch(f"/users/{shop.ids[key]}", json={"store": store}).status_code == 200


def test_visitors_get_a_manager_at_their_store(shop):
    _set_stores(shop)
    for _ in range(3):
        assert shop.who(shop.public(shop.body(store="Bangalore"))) == "mb2"
    first = shop.public(shop.body(store="Hyderabad"))
    assert shop.who(first) == "mb1" and first.json()["data"]["store"] == "Hyderabad"
    # The same customer in the other city is looked after there, not by the first manager.
    phone = shop.lead(first.json()["data"]["id"])["phone"]
    shop.age(first.json()["data"]["id"])
    preview = shop.as_("mbowner").post("/leads/assignment-preview", json={
        "sub_brand_id": shop.ids["mb"], "phone": phone, "store": "Bangalore"}).json()["data"]
    assert (preview["previous"]["store"], preview["previous_unavailable"], preview["suggested"]["store"]) == (
        "Hyderabad", False, "Bangalore")
    assert shop.who(shop.public(shop.body(phone=phone, store="Bangalore"))) == "mb2"


def test_staff_may_choose_a_manager_from_either_store(shop):
    _set_stores(shop)
    r = shop.staff("mb1", shop.staff_body(store="Hyderabad", assigned_user_id=shop.ids["mb2"]))
    assert shop.who(r) == "mb2" and r.json()["data"]["store"] == "Hyderabad"
    assert shop.staff("mb1", {k: v for k, v in shop.staff_body().items() if k != "store"}).status_code == 422
    options = shop.as_("mb1").data(f"/sub-brands/{shop.ids['mb']}/managers")
    assert {m["store"] for m in options} == {"Hyderabad", "Bangalore"}


def test_dashboard_list_and_export_filter_by_store(shop):
    _set_stores(shop)
    shop.public(shop.body(store="Hyderabad"))
    shop.public(shop.body(store="Bangalore"))
    shop.public(shop.body(store="Bangalore"))
    owner = shop.as_("mbowner")
    for store, total in (("Hyderabad", 1), ("Bangalore", 2)):
        summary = owner.data("/dashboard/summary", params={"store": store})
        assert (summary["total_leads"], summary["total_managers"], len(summary["recent"])) == (total, 1, total)
        assert owner.data("/leads", params={"store": store})["total"] == total
        rows = csv.DictReader(io.StringIO(owner.get("/reports/leads/export", params={"store": store}).text))
        assert {x["Store"] for x in rows} == {store}
    assert owner.data("/dashboard/summary")["total_leads"] == 3
    assert owner.data("/dashboard/summary", params={"store": "Delhi"})["total_leads"] == 0
    # A new manager must be given a store.
    new = {"full_name": "No Store", "email": f"ns.{shop.tag}@t.io", "password": PASSWORD, "role": "manager",
           "sub_brand_id": shop.ids["mb"]}
    assert owner.post("/users", json=new).status_code == 422
    assert owner.post("/users", json=new | {"store": "Bangalore"}).status_code == 201


def test_filters_and_export(shop):
    shop.staff("mbowner", shop.staff_body(assigned_user_id=shop.ids["mb1"], reason="=1+1", channel="phone"))
    shop.public(shop.body("tf", location="Rajkot", lead_source="Website", customer_type="existing"))
    admin = shop.as_("mbowner")
    assert admin.data("/leads", params={"channel": "phone"})["total"] == 1
    assert admin.data("/leads", params={"channel": "walk_in"})["total"] == 0
    assert admin.get("/leads", params={"status": "bogus"}).status_code == 422

    from app.core.database import SessionLocal
    from app.core.security import hash_password
    from app.modules.brands.models import Brand
    from app.modules.users.models import Role, User
    with SessionLocal() as db:
        brand = db.query(Brand).filter(Brand.name == f"Shop {shop.tag}").one()
        boss = User(full_name="Boss", email=f"boss.{shop.tag}@t.io", role=Role.admin, password_hash=hash_password(PASSWORD))
        boss.admin_brands = [brand]
        db.add(boss)
        db.commit()
    rows = list(csv.DictReader(io.StringIO(shop.as_("boss").get("/reports/leads/export").text)))
    assert {r["Sub-brand"] for r in rows} == {f"mb {shop.tag}", f"tf {shop.tag}"}  # combined
    call = next(r for r in rows if r["Channel"] == "Phone enquiry")
    assert (call["Reason"], call["Status"], call["Quotation Value"]) == ("'=1+1", "New", "")
    web = shop.as_("boss").get("/reports/leads/export", params={"lead_source": "Website"}).text
    assert "Rajkot" in web and "Surat" not in web


def test_sub_brand_admin_manages_store_locations(shop):
    owner, base = shop.as_("mbowner"), f"/sub-brands/{shop.ids['mb']}/locations"
    new = {"name": "Pune", "address": "FC Road"}
    assert shop.as_("mb1").post(base, json=new).status_code == 403
    assert shop.as_("tfowner").post(base, json=new).status_code == 404  # not their sub-brand
    assert shop.public(shop.body(store="Pune")).status_code == 422
    r = owner.post(base, json=new)
    assert r.status_code == 201, r.text
    assert owner.post(base, json={"name": "pune"}).status_code == 409
    ids = {x["name"]: x["id"] for x in r.json()["data"]["locations"]}
    assert shop.public(shop.body(store="Pune")).status_code == 201

    # A rename carries managers and past check-ins with it.
    assert owner.patch(f"/users/{shop.ids['mb1']}", json={"store": "Pune"}).status_code == 200
    assert owner.patch(f"{base}/{ids['Pune']}", json={"name": "Pune West"}).status_code == 200
    assert owner.data(f"/users/{shop.ids['mb1']}")["store"] == "Pune West"
    assert owner.data("/leads", params={"store": "Pune West"})["total"] == 1

    # A location with managers, or the last active one, stays on.
    off = {"is_active": False}
    assert owner.patch(f"{base}/{ids['Pune']}", json=off).status_code == 422
    assert owner.patch(f"/users/{shop.ids['mb1']}", json={"store": "Hyderabad"}).status_code == 200
    assert owner.patch(f"{base}/{ids['Pune']}", json=off).status_code == 200
    assert shop.public(shop.body(store="Pune West")).status_code == 422
    assert owner.patch(f"/users/{shop.ids['mb1']}", json={"store": "Pune West"}).status_code == 422
    assert owner.patch(f"/users/{shop.ids['mb1']}", json={"store": "Bangalore"}).status_code == 200
    assert owner.patch(f"/users/{shop.ids['mb2']}", json={"store": "Bangalore"}).status_code == 200
    assert owner.patch(f"{base}/{ids['Hyderabad']}", json=off).status_code == 200
    assert owner.patch(f"{base}/{ids['Bangalore']}", json=off).status_code == 422

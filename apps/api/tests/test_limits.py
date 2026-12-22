"""Plan limits: 2 sub-brands and 2 stores per brand, 5 managers per store, unless a super admin raises them."""
import uuid

import pytest

PASSWORD = "Password123!"


class Api:
    def __init__(self, email):
        from fastapi.testclient import TestClient

        from app.main import app

        self.c = TestClient(app)
        r = self.c.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
        assert r.status_code == 200, r.text
        self.headers = {"X-CSRF-Token": r.json()["data"]["csrf_token"]}

    def get(self, url):
        return self.c.get(f"/api/v1{url}")

    def post(self, url, body):
        return self.c.post(f"/api/v1{url}", json=body, headers=self.headers)

    def patch(self, url, body):
        return self.c.patch(f"/api/v1{url}", json=body, headers=self.headers)


@pytest.fixture
def world():
    from app.core.database import SessionLocal
    from app.core.security import hash_password
    from app.modules.brands.models import Brand
    from app.modules.users.models import Role, User

    tag = uuid.uuid4().hex[:8]
    with SessionLocal() as db:
        brand = Brand(name=f"Plan {tag}")
        db.add(brand)
        db.flush()

        def user(key, role, **kw):
            u = User(full_name=f"{key} {tag}", email=f"{key}.{tag}@t.io", role=role,
                     password_hash=hash_password(PASSWORD), **kw)
            db.add(u)
            db.flush()
            return u

        user("sa", Role.super_admin)
        user("boss", Role.admin).admin_brands = [brand]
        owner = user("owner", Role.sub_brand_admin, brand_id=brand.id)
        ids = {"brand": str(brand.id), "owner": str(owner.id)}
        db.commit()

    class World:
        sa, boss = Api(f"sa.{tag}@t.io"), Api(f"boss.{tag}@t.io")

        def sub_brand(self, name, store="Hyderabad", api=None):
            return (api or self.boss).post("/sub-brands", {
                "brand_id": ids["brand"], "name": f"{name} {tag}", "assigned_user_id": ids["owner"],
                "location": {"name": store}})

        def manager(self, sub_brand, store="Hyderabad"):
            return self.boss.post("/users", {
                "full_name": "A Manager", "email": f"{uuid.uuid4().hex[:10]}@t.io", "password": PASSWORD,
                "role": "manager", "sub_brand_id": sub_brand, "store": store})

        def owner(self):
            return Api(f"owner.{tag}@t.io")

    w = World()
    w.brand = ids["brand"]
    return w


def ok(response):
    assert response.status_code in (200, 201), response.text
    return response.json()["data"]


def full(response, resource):
    assert response.status_code == 409, response.text
    error = response.json()["error"]
    assert error["code"] == "plan_limit" and error["details"]["resource"] == resource
    assert "sales team" in error["message"]


def test_two_sub_brands_and_switching_one_off_frees_a_place(world):
    first, _ = ok(world.sub_brand("One")), ok(world.sub_brand("Two"))
    full(world.sub_brand("Three"), "sub_brands")
    ok(world.boss.patch(f"/sub-brands/{first['id']}/status", {"is_active": False}))
    ok(world.sub_brand("Three"))
    full(world.boss.patch(f"/sub-brands/{first['id']}/status", {"is_active": True}), "sub_brands")


def test_two_stores_shared_across_sub_brands(world):
    one, two = ok(world.sub_brand("One")), ok(world.sub_brand("Two", "hyderabad"))  # same store
    ok(world.boss.post(f"/sub-brands/{one['id']}/locations", {"name": "Bangalore"}))
    ok(world.boss.post(f"/sub-brands/{two['id']}/locations", {"name": "Bangalore"}))
    full(world.boss.post(f"/sub-brands/{two['id']}/locations", {"name": "Pune"}), "stores")
    assert [s["name"].lower() for s in ok(world.boss.get(f"/brands/{world.brand}/plan"))["stores"]] == ["bangalore", "hyderabad"]


def test_renaming_a_shared_store_renames_it_everywhere(world):
    one, two = ok(world.sub_brand("One")), ok(world.sub_brand("Two"))
    ok(world.manager(two["id"]))
    url = f"/sub-brands/{one['id']}/locations/{one['locations'][0]['id']}"
    assert world.owner().patch(url, {"name": "Secunderabad"}).status_code == 422  # not for one sub-brand's owner
    ok(world.boss.patch(url, {"name": "Secunderabad"}))
    assert ok(world.boss.get(f"/brands/{world.brand}/plan"))["stores"] == [{"name": "Secunderabad", "people": 1}]


def test_five_managers_per_store_across_the_brand(world):
    one, two = ok(world.sub_brand("One")), ok(world.sub_brand("Two"))
    for sub in (one, two):
        ok(world.boss.post(f"/sub-brands/{sub['id']}/locations", {"name": "Bangalore"}))
    people = [ok(world.manager(sub["id"])) for sub in (one, one, one, two, two)]
    full(world.manager(two["id"]), "people")
    other = ok(world.manager(two["id"], "Bangalore"))
    full(world.boss.patch(f"/users/{other['id']}", {"store": "Hyderabad"}), "people")  # moving in
    ok(world.boss.patch(f"/users/{people[0]['id']}", {"full_name": "Renamed"}))  # editing is still fine
    ok(world.boss.patch(f"/users/{people[0]['id']}/status", {"is_active": False}))
    ok(world.boss.patch(f"/users/{other['id']}", {"store": "Hyderabad"}))
    full(world.boss.patch(f"/users/{people[0]['id']}/status", {"is_active": True}), "people")


def test_only_a_super_admin_raises_limits_and_lowering_keeps_what_exists(world):
    ok(world.sub_brand("One"))
    ok(world.sub_brand("Two"))
    url, more = f"/brands/{world.brand}/limits", {"sub_brands": 3, "stores": 2, "people_per_store": 5}
    assert world.boss.patch(url, more).status_code == 403
    ok(world.sa.patch(url, more))
    three = ok(world.sub_brand("Three"))
    ok(world.sa.patch(url, more | {"sub_brands": 1}))
    ok(world.boss.patch(f"/sub-brands/{three['id']}", {"description": "still editable"}))
    full(world.sub_brand("Four"), "sub_brands")

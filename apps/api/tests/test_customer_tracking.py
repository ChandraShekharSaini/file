"""Optional email, extra phone numbers, notes, visits (attended by), file import and events."""
import io
import uuid
import zipfile
from xml.sax.saxutils import escape

import pytest

from tests.test_walk_in import Shop, _phone


@pytest.fixture
def shop():
    return Shop()


def _staff_lead(shop, key="mbowner", **kw):
    body = shop.staff_body()
    body.update(kw)  # staff_body() fixes a few fields, so overrides go on top
    r = shop.staff(key, body)
    assert r.status_code == 201, r.text
    return r.json()["data"]["id"]


def _event(shop, key="mbowner", sub="mb", **kw):
    r = shop.as_(key).post("/events", json={"sub_brand_id": shop.ids[sub], "name": f"Expo {uuid.uuid4().hex[:6]}", **kw})
    assert r.status_code == 201, r.text
    return r.json()["data"]


# ---- optional email -------------------------------------------------------------------------------------------

def test_email_is_optional_and_blank_emails_never_match_each_other(shop):
    a = shop.public({k: v for k, v in shop.body().items() if k != "email"})
    b = shop.public(shop.body(email=""))  # a blank box on the form
    assert a.status_code == 201 and b.status_code == 201, (a.text, b.text)
    assert a.json()["data"]["already_checked_in"] is False and b.json()["data"]["already_checked_in"] is False
    for r in (a, b):
        lead = shop.lead(r.json()["data"]["id"])
        assert lead["email"] is None and lead["repeat_count"] == 0
    # An invalid address is still refused.
    assert shop.public(shop.body(email="not-an-email")).status_code == 422


def test_email_can_be_cleared_and_set_again(shop):
    lead_id = _staff_lead(shop)
    owner = shop.as_("mbowner")
    assert owner.patch(f"/leads/{lead_id}", json={"email": None}).json()["data"]["email"] is None
    assert owner.patch(f"/leads/{lead_id}", json={"email": " New@X.io "}).json()["data"]["email"] == "new@x.io"
    assert owner.patch(f"/leads/{lead_id}", json={"email": ""}).json()["data"]["email"] is None


def test_export_handles_missing_email(shop):
    _staff_lead(shop, email="")
    r = shop.as_("mbowner").get("/reports/leads/export", params={"sub_brand_id": shop.ids["mb"]})
    assert r.status_code == 200 and "Other Phones" in r.text.splitlines()[0]


# ---- several contact numbers ------------------------------------------------------------------------------------

def test_extra_phone_numbers(shop):
    main, other, third = _phone(), _phone(), _phone()
    lead_id = _staff_lead(shop, phone=main, extra_phones=[other, main, other, third])  # a repeat and the primary are dropped
    lead = shop.lead(lead_id)
    assert lead["phone"] == main and lead["extra_phones"] == [other, third]  # no repeats, primary not repeated
    # Found by any of the numbers.
    owner = shop.as_("mbowner")
    hit = owner.data("/leads", params={"q": other[-9:], "sub_brand_id": shop.ids["mb"]})
    assert [x["id"] for x in hit["items"]] == [lead_id]
    # Replace, then promote an extra number to primary.
    assert owner.patch(f"/leads/{lead_id}", json={"extra_phones": [third]}).json()["data"]["extra_phones"] == [third]
    r = owner.patch(f"/leads/{lead_id}", json={"phone": third}).json()["data"]
    assert (r["phone"], r["extra_phones"]) == (third, [])
    assert owner.patch(f"/leads/{lead_id}", json={"extra_phones": []}).json()["data"]["extra_phones"] == []


def test_extra_phone_limits(shop):
    assert shop.staff("mbowner", shop.staff_body(extra_phones=["12345"])).status_code == 422
    assert shop.staff("mbowner", shop.staff_body(extra_phones=[_phone() for _ in range(5)])).status_code == 422
    # Blank boxes on the form are simply ignored.
    assert shop.staff("mbowner", shop.staff_body(extra_phones=["", "  "])).status_code == 201
    lead_id = _staff_lead(shop)
    assert shop.as_("mbowner").patch(f"/leads/{lead_id}", json={"extra_phones": None}).status_code == 422


# ---- notes ----------------------------------------------------------------------------------------------------

def test_notes_reach_the_assigned_salesperson_only(shop):
    lead_id = _staff_lead(shop, assigned_user_id=shop.ids["mb1"],
                          notes="Wants sliding windows.\nSite visit: first Saturday of next month.")
    assert "sliding windows" in shop.as_("mb1").data(f"/leads/{lead_id}")["notes"]
    assert shop.as_("mb2").get(f"/leads/{lead_id}").status_code == 404
    assert shop.as_("mb1").patch(f"/leads/{lead_id}", json={"notes": "Moved to Sunday"}).json()["data"]["notes"] == "Moved to Sunday"
    assert shop.as_("mb1").patch(f"/leads/{lead_id}", json={"notes": "  "}).json()["data"]["notes"] is None
    assert shop.staff("mbowner", shop.staff_body(notes="x" * 2001)).status_code == 422


# ---- attended by / visits ---------------------------------------------------------------------------------------

def test_visits_record_who_attended(shop):
    lead_id = _staff_lead(shop, assigned_user_id=shop.ids["mb1"])
    assert shop.lead(lead_id)["attended_by"] is None
    mgr = shop.as_("mb1")
    v = mgr.post(f"/leads/{lead_id}/visits", json={"note": "  Came to see samples "})
    assert v.status_code == 201, v.text
    assert v.json()["data"]["attended_by"]["id"] == shop.ids["mb1"] and v.json()["data"]["note"] == "Came to see samples"
    # A colleague of the same sub-brand can be named; the lead then shows them as the latest.
    assert mgr.post(f"/leads/{lead_id}/visits", json={"attended_by_id": shop.ids["mb2"]}).status_code == 201
    assert shop.lead(lead_id)["attended_by"]["id"] == shop.ids["mb2"]
    rows = mgr.data(f"/leads/{lead_id}/visits")
    assert [r["attended_by"]["id"] for r in rows] == [shop.ids["mb2"], shop.ids["mb1"]]
    assert all(r["recorded_by"]["id"] == shop.ids["mb1"] for r in rows)


def test_visits_are_scoped_and_validated(shop):
    lead_id = _staff_lead(shop, assigned_user_id=shop.ids["mb1"])
    # Someone from another sub-brand cannot be recorded, and a colleague who can't see the lead can't log on it.
    assert shop.as_("mb1").post(f"/leads/{lead_id}/visits", json={"attended_by_id": shop.ids["tf1"]}).status_code == 422
    assert shop.as_("mb2").post(f"/leads/{lead_id}/visits", json={}).status_code == 404
    assert shop.as_("mb2").get(f"/leads/{lead_id}/visits").status_code == 404
    assert shop.as_("tfowner").get(f"/leads/{lead_id}/visits").status_code == 404
    # The owner (not a manager) recording a visit is the attendant by default.
    assert shop.as_("mbowner").post(f"/leads/{lead_id}/visits", json={}).json()["data"]["attended_by"]["id"] == shop.ids["mbowner"]


def test_attended_by_can_be_set_when_registering(shop):
    lead_id = _staff_lead(shop, attended_by_id=shop.ids["mb2"])
    assert shop.lead(lead_id)["attended_by"]["id"] == shop.ids["mb2"]
    assert len(shop.as_("mbowner").data(f"/leads/{lead_id}/visits")) == 1
    assert shop.staff("mbowner", shop.staff_body(attended_by_id=shop.ids["tf1"])).status_code == 422


# ---- events ---------------------------------------------------------------------------------------------------

def test_event_permissions_and_scope(shop):
    ev = _event(shop)
    assert shop.as_("mb1").post("/events", json={"sub_brand_id": shop.ids["mb"], "name": "Nope"}).status_code == 403
    assert shop.as_("tfowner").post("/events", json={"sub_brand_id": shop.ids["mb"], "name": "Nope"}).status_code == 404
    assert shop.as_("tfowner").get(f"/events/{ev['id']}").status_code == 404
    assert shop.as_("tfowner").patch(f"/events/{ev['id']}", json={"name": "Hijack"}).status_code == 404
    assert ev["id"] in {e["id"] for e in shop.as_("mb1").data("/events")}  # managers can see their sub-brand's events
    assert ev["id"] not in {e["id"] for e in shop.as_("tfowner").data("/events")}
    dup = shop.as_("mbowner").post("/events", json={"sub_brand_id": shop.ids["mb"], "name": ev["name"].upper()})
    assert dup.status_code == 409
    bad = shop.as_("mbowner").post("/events", json={"sub_brand_id": shop.ids["mb"], "name": "Backwards",
                                                    "starts_on": "2026-05-02", "ends_on": "2026-05-01"})
    assert bad.status_code == 422


def test_event_wise_lead_tracking(shop):
    ev, other = _event(shop), _event(shop)
    a = _staff_lead(shop, event_id=ev["id"], assigned_user_id=shop.ids["mb1"])
    _staff_lead(shop, event_id=ev["id"], assigned_user_id=shop.ids["mb2"], lead_source="Website")
    _staff_lead(shop, event_id=other["id"])
    _staff_lead(shop)  # no event
    owner = shop.as_("mbowner")
    assert owner.patch(f"/leads/{a}", json={"status": "won", "order_value": "5000", "quotation_value": "6000"}).status_code == 200

    d = owner.data(f"/events/{ev['id']}")
    assert (d["lead_count"], d["won_count"]) == (2, 1)
    assert {b["key"]: b["count"] for b in d["by_status"]} == {"new": 1, "in_progress": 0, "won": 1, "lost": 0}
    assert {b["key"]: b["count"] for b in d["by_source"]} == {"Referral": 1, "Website": 1}
    assert sorted(b["count"] for b in d["by_manager"]) == [1, 1]
    assert (float(d["order_total"]), float(d["quotation_total"])) == (5000, 6000)
    assert sum(x["count"] for x in d["daily"]) == 2

    listed = {e["id"]: e for e in owner.data("/events", params={"sub_brand_id": shop.ids["mb"]})}
    assert listed[ev["id"]]["lead_count"] == 2 and listed[other["id"]]["lead_count"] == 1
    # The check-ins list filters by event, and shows it on each lead.
    page = owner.data("/leads", params={"event_id": ev["id"]})
    assert page["total"] == 2 and all(x["event"]["id"] == ev["id"] for x in page["items"])
    # A manager only counts and sees their own leads of the event.
    assert shop.as_("mb1").data(f"/events/{ev['id']}")["lead_count"] == 1
    assert shop.as_("mb1").data("/leads", params={"event_id": ev["id"]})["total"] == 1


def test_event_must_belong_to_the_leads_sub_brand_and_be_open(shop):
    ev = _event(shop)
    # Another sub-brand's event, and an unknown one, are refused with the same message.
    wrong = shop.staff("tfowner", shop.staff_body("tf", event_id=ev["id"]))
    unknown = shop.staff("tfowner", shop.staff_body("tf", event_id=str(uuid.uuid4())))
    assert wrong.status_code == unknown.status_code == 422
    assert wrong.json()["error"]["message"] == unknown.json()["error"]["message"]
    # The public form can tag an open event (a QR code at a stand) ...
    open_ = shop.public(shop.body(event_id=ev["id"]))
    assert open_.status_code == 201, open_.text
    assert shop.as_("mbowner").data(f"/events/{ev['id']}")["lead_count"] == 1
    # ... but not a closed one; leads already on it keep it.
    owner = shop.as_("mbowner")
    assert owner.patch(f"/events/{ev['id']}", json={"is_active": False}).status_code == 200
    assert shop.public(shop.body(event_id=ev["id"])).status_code == 422
    assert owner.data(f"/events/{ev['id']}")["lead_count"] == 1
    # Existing leads can be moved to another open event of the sub-brand, or detached.
    lead_id = _staff_lead(shop)
    new = _event(shop)
    assert owner.patch(f"/leads/{lead_id}", json={"event_id": new["id"]}).json()["data"]["event"]["id"] == new["id"]
    assert owner.patch(f"/leads/{lead_id}", json={"event_id": ev["id"]}).status_code == 422
    assert owner.patch(f"/leads/{lead_id}", json={"event_id": None}).json()["data"]["event"] is None


# ---- file import ----------------------------------------------------------------------------------------------

def _csv(*rows: str) -> bytes:
    return ("\n".join(rows) + "\n").encode()


def _xlsx(table: list[list]) -> bytes:
    """A minimal .xlsx: strings are shared, numbers are plain (as Excel stores phone numbers typed in as numbers)."""
    strings: list[str] = []
    rows = []
    for r, row in enumerate(table, start=1):
        cells = []
        for c, v in enumerate(row):
            ref = f"{chr(65 + c)}{r}"
            if isinstance(v, (int, float)):
                cells.append(f'<c r="{ref}"><v>{v}</v></c>')
            else:
                strings.append(v)
                cells.append(f'<c r="{ref}" t="s"><v>{len(strings) - 1}</v></c>')
        rows.append(f'<row r="{r}">{"".join(cells)}</row>')
    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    parts = {
        "xl/workbook.xml": f'<workbook xmlns="{main}" xmlns:r="{rel}"><sheets><sheet name="Leads" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": f'<worksheet xmlns="{main}"><sheetData>{"".join(rows)}</sheetData></worksheet>',
        "xl/sharedStrings.xml": f'<sst xmlns="{main}">{"".join(f"<si><t>{escape(s)}</t></si>" for s in strings)}</sst>',
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name, xml in parts.items():
            z.writestr(name, xml)
    return buf.getvalue()


def _import(shop, body, key="mbowner", sub="mb", **params):
    api = shop.as_(key)
    return api.c.post("/api/v1/leads/import", content=body, params={"sub_brand_id": shop.ids[sub], **params},
                      headers={"X-CSRF-Token": api.csrf})


def test_import_csv_previews_then_saves_and_skips_repeats(shop):
    p1, p2, p3 = _phone(), _phone(), _phone()
    ev = _event(shop)
    body = _csv("Name,Mobile,Email,Alternate Phone,Lead Source,Customer Type,Remarks",
                f"Asha Rao,{p1},asha@x.io,{p2};{p3},referral,New,Wants 3 windows",
                "Bad Phone,12345,,,,,",
                f"Bad Source,{_phone()},,,Radio,,",
                f"Dup In File,{p1},,,,,",
                ",,,,,,",  # blank row is ignored
                f"No Email,{_phone()},,,,Existing,")
    preview = _import(shop, body, event_id=ev["id"])  # dry run is the default
    assert preview.status_code == 200, preview.text
    d = preview.json()["data"]
    assert (d["dry_run"], d["created"], d["skipped"], d["failed"], d["total"]) == (True, 2, 1, 2, 5)
    assert {p["row"]: p["outcome"] for p in d["problems"]} == {3: "error", 4: "error", 5: "skipped"}
    assert shop.as_("mbowner").data("/leads", params={"event_id": ev["id"]})["total"] == 0  # nothing written

    done = _import(shop, body, event_id=ev["id"], dry_run="false").json()["data"]
    assert (done["created"], done["skipped"], done["failed"]) == (2, 1, 2)
    owner = shop.as_("mbowner")
    page = owner.data("/leads", params={"event_id": ev["id"]})
    assert page["total"] == 2
    asha = next(x for x in page["items"] if x["full_name"] == "Asha Rao")
    assert (asha["phone"], asha["extra_phones"], asha["channel"], asha["lead_source"], asha["notes"], asha["event"]["id"]) == \
           (p1, [p2, p3], "import", "Referral", "Wants 3 windows", ev["id"])
    assert asha["assigned_manager"]["id"] in (shop.ids["mb1"], shop.ids["mb2"]) and asha["repeat_count"] == 0
    # Uploading the same file again adds nothing.
    again = _import(shop, body, event_id=ev["id"], dry_run="false").json()["data"]
    assert (again["created"], again["skipped"]) == (0, 3)  # all three valid rows now exist (one was a repeat inside the file)
    assert owner.data("/leads", params={"event_id": ev["id"]})["total"] == 2


def test_import_matches_existing_customers_by_phone_or_email(shop):
    lead_id = _staff_lead(shop)
    existing = shop.lead(lead_id)
    new_phone = _phone()
    body = _csv("Name,Phone,Email", f"Same Phone,{existing['phone']},", f"Same Email,{new_phone},{existing['email']}")
    d = _import(shop, body, dry_run="false").json()["data"]
    assert (d["created"], d["skipped"]) == (0, 2)


def test_import_xlsx_with_numeric_phone_cells(shop):
    n = int(_phone().lstrip("+"))
    d = _import(shop, _xlsx([["Customer Name", "Contact Number", "Notes"], ["Vikram", n, "Site visit on 5th"]]),
                dry_run="false")
    assert d.status_code == 200, d.text
    assert d.json()["data"]["created"] == 1
    hit = shop.as_("mbowner").data("/leads", params={"q": "Vikram"})["items"][0]
    assert hit["phone"] == f"+{n}" and hit["notes"] == "Site visit on 5th"


def test_import_is_limited_to_the_sub_brands_own_admins(shop):
    body = _csv("Name,Phone", f"X Person,{_phone()}")
    assert _import(shop, body, key="mb1").status_code == 403  # managers cannot bulk import
    assert _import(shop, body, key="tfowner").status_code == 404  # another sub-brand
    ev = _event(shop)
    assert _import(shop, body, key="tfowner", sub="tf", event_id=ev["id"]).status_code == 422  # another sub-brand's event
    assert shop.as_("mb1").c.post("/api/v1/leads/import", content=body, params={"sub_brand_id": shop.ids["mb"]}).status_code in (401, 403)


def test_import_rejects_bad_files(shop):
    assert _import(shop, b"").status_code == 422
    assert _import(shop, _csv("Foo,Bar", "1,2")).status_code == 422  # no Name / Phone columns
    assert _import(shop, b"\xd0\xcf\x11\xe0" + b"0" * 50).status_code == 422  # legacy .xls
    assert _import(shop, b"PK\x03\x04 not really a zip").status_code == 422
    too_many = _csv("Name,Phone", *[f"P {i},{_phone()}" for i in range(501)])
    r = _import(shop, too_many)
    assert r.status_code == 422 and "500" in r.json()["error"]["message"]
    # A file that declares entities is refused, not expanded.
    evil = _xlsx([["Name", "Phone"], ["A", "1"]])
    z_in = zipfile.ZipFile(io.BytesIO(evil))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for info in z_in.infolist():
            data = z_in.read(info.filename)
            if info.filename.endswith("sharedStrings.xml"):
                data = b'<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]>' + data
            z.writestr(info.filename, data)
    assert _import(shop, out.getvalue()).status_code == 422


def test_import_text_is_not_executed_in_the_export(shop):
    d = _import(shop, _csv("Name,Phone,Notes", f"=HYPERLINK(1),{_phone()},=1+1"), dry_run="false").json()["data"]
    assert d["created"] == 1
    r = shop.as_("mbowner").get("/reports/leads/export", params={"sub_brand_id": shop.ids["mb"]})
    assert "'=HYPERLINK(1)" in r.text and "'=1+1" in r.text


def test_import_guards(shop):
    # A number kept only as a second number still identifies the customer.
    spare = _phone()
    _staff_lead(shop, extra_phones=[spare])
    d = _import(shop, _csv("Name,Phone", f"Known By Second Number,{spare}"), dry_run="false").json()["data"]
    assert (d["created"], d["skipped"]) == (0, 1)
    # UTF-16 XML (which would hide a DOCTYPE from a byte check) is refused.
    z_in = zipfile.ZipFile(io.BytesIO(_xlsx([["Name", "Phone"], ["A", "1"]])))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for info in z_in.infolist():
            data = z_in.read(info.filename)
            z.writestr(info.filename, data.decode().encode("utf-16") if info.filename.endswith("sheet1.xml") else data)
    assert _import(shop, out.getvalue()).status_code == 422
    # A malformed cell reference is a bad file, not a server error.
    bad = _xlsx([["Name", "Phone"], ["A", "1"]])
    z_in = zipfile.ZipFile(io.BytesIO(bad))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for info in z_in.infolist():
            data = z_in.read(info.filename)
            z.writestr(info.filename, data.replace(b'r="A1"', b'r="1"') if info.filename.endswith("sheet1.xml") else data)
    assert _import(shop, out.getvalue()).status_code == 422


def test_import_body_is_capped_while_streaming(shop):
    api = shop.as_("mbowner")
    r = api.c.post("/api/v1/leads/import", params={"sub_brand_id": shop.ids["mb"]}, headers={"X-CSRF-Token": api.csrf},
                   content=(b"x" * 1024 for _ in range(2100)))  # chunked: no Content-Length
    assert r.status_code == 422 and "2 MB" in r.json()["error"]["message"]

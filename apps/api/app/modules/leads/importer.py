"""Reads an uploaded customer list (CSV or .xlsx) into lead rows.

.xlsx is read with the standard library (it is a zip of XML) rather than a spreadsheet package, which would be a
new dependency. Untrusted input, so: the upload, the unpacked XML, the row count and the column count are all
capped, and XML that declares a DTD or entities is refused (the usual way to make a small file expand hugely).
Formulas are never evaluated; a cell is read as the text or number stored in it.
"""
import csv
import io
import re
import zipfile
from decimal import Decimal, InvalidOperation
from xml.etree import ElementTree as ET

from pydantic import ValidationError

from app.core.exceptions import BusinessRuleError
from app.modules.leads.schemas import MAX_EXTRA_PHONES, ImportLeadCreate, normalise_phone

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 500
MAX_COLS = 40
MAX_CELL = 1000  # characters; a name, address or note is never longer
_MAX_XML = 12 * 1024 * 1024
DEFAULT_REASON = "Imported lead"

# Normalised header (lower case, letters and digits only) -> field. The first column found for a field wins,
# except phone numbers, which are all collected.
_HEADERS = {
    "full_name": {"name", "fullname", "customername", "customer", "leadname", "clientname"},
    "phone": {"phone", "phonenumber", "mobile", "mobilenumber", "mobileno", "contact", "contactnumber", "contactno",
              "contactnumbers", "phoneno", "phones", "mobiles"},
    "more_phones": {"phone2", "phone3", "phone4", "alternatephone", "alternatenumber", "alternatecontact", "altphone",
                    "alternatemobile", "otherphone", "otherphones", "othernumber", "secondaryphone", "secondphone",
                    "mobile2", "contact2", "alternatephones", "extraphones"},
    "email": {"email", "emailid", "emailaddress", "mail"},
    "location": {"location", "area", "city", "address", "place"},
    "lead_source": {"leadsource", "source"},
    "customer_type": {"customertype", "type"},
    "project_stage": {"projectstage", "stage"},
    "product_category": {"product", "productcategory", "category", "interestedin"},
    "store": {"store", "showroom", "branch"},
    "reason": {"reason", "enquiry", "inquiry", "purpose", "reasonforvisit"},
    "notes": {"notes", "note", "remarks", "remark", "requirements", "requirement", "comments", "comment", "instructions"},
}
_FIELD_OF = {h: f for f, hs in _HEADERS.items() for h in hs}
# Mirrors the choices in schemas.py
_CHOICES = {
    "lead_source": ("Referral", "Website", "Social media", "Advertisement", "Architect/Designer", "Other"),
    "project_stage": ("Planning", "Construction", "Renovation", "Ready to install"),
    "product_category": ("Windows", "Doors", "Security doors", "Other"),
}
_CUSTOMER_TYPES = {"new": "new", "new customer": "new", "existing": "existing", "existing customer": "existing"}


class ImportFileError(BusinessRuleError):
    """The file as a whole cannot be used (as opposed to one bad row)."""


def read_table(data: bytes) -> list[list[str]]:
    """Every row of the first sheet (or the CSV), as text, header included."""
    if not data:
        raise ImportFileError("No file received")
    if len(data) > MAX_BYTES:
        raise ImportFileError(f"File is too large (max {MAX_BYTES // (1024 * 1024)} MB)")
    # Decided from the bytes, never from the file name.
    if data.startswith(b"PK\x03\x04"):
        return _xlsx(data)
    if data.startswith(b"\xd0\xcf\x11\xe0"):
        raise ImportFileError("Old .xls files are not supported. Save the sheet as .xlsx or CSV and upload that")
    return _csv(data)


def _csv(data: bytes) -> list[list[str]]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")  # Excel's "CSV" on Windows
    head = text.split("\n", 1)[0]
    delimiter = max(",;\t", key=head.count)
    rows: list[list[str]] = []
    try:
        for row in csv.reader(io.StringIO(text), delimiter=delimiter):
            if len(row) > MAX_COLS:
                raise ImportFileError(f"Too many columns (max {MAX_COLS})")
            rows.append([c.strip()[:MAX_CELL] for c in row])
            if len(rows) > MAX_ROWS + 1:
                raise ImportFileError(f"Too many rows (max {MAX_ROWS} per file). Split it into smaller files")
    except csv.Error:
        raise ImportFileError("This file could not be read as CSV") from None
    return rows


_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
       "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
       "p": "http://schemas.openxmlformats.org/package/2006/relationships"}


def _xml(zf: zipfile.ZipFile, name: str) -> ET.Element | None:
    try:
        info = zf.getinfo(name)
    except KeyError:
        return None
    if info.file_size > _MAX_XML:
        raise ImportFileError("This spreadsheet is too large to read")
    with zf.open(info) as f:
        raw = f.read(_MAX_XML + 1)  # the header can lie about the size
    if len(raw) > _MAX_XML:
        raise ImportFileError("This spreadsheet is too large to read")
    # Only UTF-8 is accepted: other encodings (UTF-16) would hide the markers checked for below.
    if not raw.lstrip(b"\xef\xbb\xbf").lstrip().startswith(b"<") or b"\x00" in raw or b"<!DOCTYPE" in raw or b"<!ENTITY" in raw:
        raise ImportFileError("This spreadsheet could not be read")
    try:
        return ET.fromstring(raw)
    except ET.ParseError:
        raise ImportFileError("This spreadsheet could not be read") from None


def _col(ref: str) -> int:
    m = re.match(r"[A-Z]{1,3}", ref)
    if m is None:
        raise ImportFileError("This spreadsheet could not be read")
    n = 0
    for ch in m.group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def _number(text: str) -> str:
    """9.19876543210E11 -> 919876543210: phone numbers are usually stored as numbers."""
    try:
        d = Decimal(text)
    except InvalidOperation:
        return text
    out = format(d, "f")
    return out.rstrip("0").rstrip(".") if "." in out else out


def _xlsx(data: bytes) -> list[list[str]]:
    try:
        return _read_xlsx(data)
    except (AttributeError, ValueError, IndexError, KeyError, TypeError):
        raise ImportFileError("This spreadsheet could not be read") from None


def _read_xlsx(data: bytes) -> list[list[str]]:
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ImportFileError("This spreadsheet could not be read") from None
    with zf:
        book, rels = _xml(zf, "xl/workbook.xml"), _xml(zf, "xl/_rels/workbook.xml.rels")
        if book is None or rels is None:
            raise ImportFileError("This does not look like an Excel (.xlsx) file")
        sheet = book.find("m:sheets/m:sheet", _NS)
        rid = sheet.get(f"{{{_NS['r']}}}id") if sheet is not None else None
        target = next((r.get("Target") for r in rels.findall("p:Relationship", _NS) if r.get("Id") == rid), None)
        if not target:
            raise ImportFileError("This spreadsheet has no sheets")
        path = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
        root = _xml(zf, path)
        if root is None:
            raise ImportFileError("This spreadsheet could not be read")
        shared: list[str] = []
        strings = _xml(zf, "xl/sharedStrings.xml")
        if strings is not None:
            shared = ["".join(t.text or "" for t in si.iter(f"{{{_NS['m']}}}t")) for si in strings.findall("m:si", _NS)]

        rows: list[list[str]] = []
        for seen, row in enumerate(root.iterfind("m:sheetData/m:row", _NS)):
            if seen > MAX_ROWS * 20:  # a sheet of empty rows costs memory too
                raise ImportFileError(f"Too many rows (max {MAX_ROWS} per file). Split it into smaller files")
            # Rows are positional: blank rows in between are kept so reported row numbers match the sheet.
            at = int(row.get("r", len(rows) + 1))
            if at > 10_000:
                raise ImportFileError(f"Too many rows (max {MAX_ROWS} per file). Split it into smaller files")
            cells: dict[int, str] = {}
            for c in row.findall("m:c", _NS):
                i = _col(c.get("r", "A1"))
                if i >= MAX_COLS:
                    continue
                kind, v = c.get("t"), c.find("m:v", _NS)
                if kind == "inlineStr":
                    text = "".join(t.text or "" for t in c.iter(f"{{{_NS['m']}}}t"))
                elif v is None or v.text is None:
                    continue
                elif kind == "s":
                    text = shared[int(v.text)] if v.text.isdigit() and int(v.text) < len(shared) else ""
                elif kind in ("str", "e", "b"):
                    text = v.text
                else:
                    text = _number(v.text)
                cells[i] = text.strip()[:MAX_CELL]
            while len(rows) < at - 1:
                rows.append([])
            rows.append([cells.get(i, "") for i in range(max(cells, default=-1) + 1)])
        if len([r for r in rows if any(r)]) > MAX_ROWS + 1:
            raise ImportFileError(f"Too many rows (max {MAX_ROWS} per file). Split it into smaller files")
        return rows


def read_leads(data: bytes) -> list[tuple[int, dict[str, str | list[str]]]]:
    """(row number in the sheet, fields) for every non-blank row below the header."""
    table = read_table(data)
    header = next(((i, r) for i, r in enumerate(table) if any(r)), None)
    if header is None:
        raise ImportFileError("The file is empty")
    at, cols = header
    fields: list[str | None] = [_FIELD_OF.get(re.sub(r"[^a-z0-9]", "", c.lower())) for c in cols]
    if "full_name" not in fields or "phone" not in fields:
        raise ImportFileError("The first row must have column headings including Name and Phone")
    out = []
    for n, row in enumerate(table[at + 1:], start=at + 2):
        if not any(row):
            continue
        item: dict[str, str | list[str]] = {"phones": []}
        for f, cell in zip(fields, row):
            if f is None or not cell:
                continue
            if f in ("phone", "more_phones"):
                item["phones"] += [p for p in re.split(r"[,;/\n]+", cell) if p.strip()]  # type: ignore[operator]
            elif f not in item:
                item[f] = cell
        out.append((n, item))
    if len(out) > MAX_ROWS:
        raise ImportFileError(f"Too many rows (max {MAX_ROWS} per file). Split it into smaller files")
    return out


def _choice(field: str, value: str) -> str:
    options = _CHOICES[field]
    hit = next((o for o in options if o.lower() == value.strip().lower()), None)
    if hit is None:
        raise ValueError(f"{field.replace('_', ' ')} must be one of: {', '.join(options)}")
    return hit


def build(item: dict, sub_brand_id, event_id) -> ImportLeadCreate:
    """One row to a lead. ValueError carries a message a person can act on."""
    phones: list[str] = item["phones"]
    if not phones:
        raise ValueError("phone number is missing")
    try:
        numbers = [normalise_phone(p) for p in phones]
    except ValueError:
        raise ValueError("phone number is not valid") from None
    if len(set(numbers)) > MAX_EXTRA_PHONES + 1:
        raise ValueError(f"at most {MAX_EXTRA_PHONES + 1} phone numbers per customer")
    kind = item.get("customer_type")
    if kind is not None and kind.lower() not in _CUSTOMER_TYPES:
        raise ValueError("customer type must be New or Existing")
    body = {k: item[k] for k in ("full_name", "email", "location", "store", "notes") if k in item}
    for k in ("lead_source", "project_stage", "product_category"):
        if k in item:
            body[k] = _choice(k, item[k])
    try:
        return ImportLeadCreate(
            **body, phone=numbers[0], extra_phones=numbers[1:], reason=item.get("reason", DEFAULT_REASON),
            customer_type=_CUSTOMER_TYPES[kind.lower()] if kind else None, event_id=event_id,
            sub_brand_id=sub_brand_id)
    except ValidationError as e:
        first = e.errors()[0]
        field = str(first["loc"][0]).replace("_", " ") if first["loc"] else "row"
        raise ValueError(f"{field} {first['msg'].removeprefix('Value error, ')}") from None

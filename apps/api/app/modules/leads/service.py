import hashlib
import logging
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, lazyload

from app.core.access import sub_brand_scope
from app.core.config import get_settings
from app.core.exceptions import AppError, BusinessRuleError, NotFoundError, PermissionDeniedError
from app.modules.audit import service as audit
from app.modules.brands.models import Brand
from app.modules.events.models import Event
from app.modules.leads import assignment, importer, repository
from app.modules.leads.models import IdempotencyKey, Lead, LeadFile, LeadPhone, LeadPhoto, LeadVisit
from app.modules.leads.repository import repeat_info
from app.modules.leads.schemas import (
    AssignmentPreview,
    CreatedLeadOut,
    ImportResult,
    ImportRow,
    LeadCreate,
    LeadOut,
    LeadUpdate,
    ManagerOption,
    PreviewRequest,
    VisitCreate,
)
from app.modules.notifications import service as notifications
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import Role, User


def to_out(lead: Lead, repeat: tuple[int, datetime | None] = (0, None)) -> LeadOut:
    return LeadOut(
        id=lead.id, full_name=lead.full_name, email=lead.email, phone=lead.phone, extra_phones=lead.extra_phones,
        reason=lead.reason, has_photo=lead.photo_id is not None,
        brand={"id": lead.brand.id, "name": lead.brand.name},
        sub_brand={"id": lead.sub_brand.id, "name": lead.sub_brand.name},
        assigned_manager={"id": lead.assignee.id, "full_name": lead.assignee.full_name},
        registered_by=({"id": lead.creator.id, "full_name": lead.creator.full_name} if lead.creator else None),
        created_at=lead.created_at, repeat_count=repeat[0], last_visit_at=repeat[1],
        channel=lead.channel, store=lead.store, location=lead.location, lead_source=lead.lead_source, customer_type=lead.customer_type,
        project_stage=lead.project_stage, product_category=lead.product_category, status=lead.status,
        assignment_method=lead.assignment_method, quotation_value=lead.quotation_value,
        order_value=lead.order_value, drawing_link=lead.drawing_link, notes=lead.notes,
        event=({"id": lead.event.id, "name": lead.event.name} if lead.event else None),
        attended_by=({"id": lead.attendant.id, "full_name": lead.attendant.full_name} if lead.attendant else None),
    )


def to_created(lead: Lead, repeat_count: int, already: bool, can_open: bool) -> CreatedLeadOut:
    return CreatedLeadOut(
        id=lead.id, full_name=lead.full_name, reason=lead.reason, has_photo=lead.photo_id is not None,
        brand={"id": lead.brand.id, "name": lead.brand.name},
        sub_brand={"id": lead.sub_brand.id, "name": lead.sub_brand.name}, store=lead.store,
        assigned_manager={"id": lead.assignee.id, "full_name": lead.assignee.full_name},
        repeat_count=repeat_count, already_checked_in=already, can_open=can_open,
    )


def _request_hash(data: LeadCreate) -> str:
    return hashlib.sha256(data.model_dump_json().encode()).hexdigest()


def _lock(db: Session, model, pk: uuid.UUID, *, write: bool = False):
    # FOR SHARE: a concurrent reassignment/deactivation (UPDATE) waits for us, and
    # we wait for it, so the lead is always built from a consistent snapshot.
    # write=True is FOR UPDATE, used when we will change the row (the round-robin cursor).
    return db.scalar(
        select(model).options(lazyload("*")).where(model.id == pk)
        .with_for_update(read=not write).execution_options(populate_existing=True)
    )


def create(db: Session, actor: User | None, data: LeadCreate, idempotency_key: str, *, notify: bool = True) -> tuple[Lead, bool]:
    """Returns (lead, created). created=False means an earlier identical request was replayed."""
    lead, created, _ = create_checkin(db, actor, data, idempotency_key, notify=notify)
    return lead, created


def _can_manage(db: Session, actor: User, sub_brand_id: uuid.UUID) -> bool:
    """The sub-brand is the actor's own (not merely a sibling they may register a visitor for)."""
    return db.scalar(select(SubBrand.id).where(
        SubBrand.id == sub_brand_id, *sub_brand_scope(actor, SubBrand.id, SubBrand.brand_id))) is not None


def _managed_sub_brand(db: Session, actor: User, sub_brand_id: uuid.UUID) -> SubBrand:
    sb = db.get(SubBrand, sub_brand_id) if _can_manage(db, actor, sub_brand_id) else None
    if sb is None:
        raise NotFoundError("Sub-brand not found")
    return sb


def create_checkin(db: Session, actor: User | None, data: LeadCreate, idempotency_key: str,
                   *, dedupe: bool = True, notify: bool = True) -> tuple[Lead, bool, bool]:
    """Returns (lead, created, duplicate). `notify=False` is for seed/import scripts: demo data must never alert
    real people or push to real devices. duplicate=True: the same person checked in to this sub-brand
    moments ago, so that earlier check-in is returned and nobody is notified a second time.

    actor=None is the public form. Staff (StaffLeadCreate) may also log a phone enquiry and choose the manager."""
    req_hash = _request_hash(data)

    existing = _replay(db, idempotency_key, req_hash)
    if existing:
        return existing, False, False

    channel = getattr(data, "channel", "walk_in")  # the public form has none
    chosen_id = getattr(data, "assigned_user_id", None)
    attended_id = getattr(data, "attended_by_id", None)

    sb = _lock(db, SubBrand, data.sub_brand_id, write=True)
    if sb is None:
        raise NotFoundError("Sub-brand not found")
    manages = actor is not None and _can_manage(db, actor, sb.id)
    if actor is not None and not manages:
        # A customer interested in the other sub-brand of the same brand: allowed, assigned automatically.
        if sb.brand_id != actor.brand_id:
            raise NotFoundError("Sub-brand not found")
        if chosen_id:
            raise PermissionDeniedError("You can only choose a manager in your own sub-brand")
    if dedupe:
        # Email is optional: `== None` would match every lead that has none, so it only joins in when given.
        same_person = [Lead.phone == data.phone, *([Lead.email == data.email] if data.email else [])]
        recent = db.scalars(
            select(Lead).where(
                Lead.sub_brand_id == sb.id, Lead.channel == channel,
                or_(*same_person),
                Lead.created_at >= datetime.now(UTC) - timedelta(minutes=get_settings().duplicate_checkin_window_minutes))
            .order_by(Lead.created_at.desc()).limit(1)).unique().first()
        if recent is not None:
            db.rollback()  # release the sub-brand lock; nothing was changed
            return recent, False, True
    brand = _lock(db, Brand, sb.brand_id)
    if not sb.is_active:
        raise BusinessRuleError("This sub-brand is inactive")
    if not brand.is_active:
        raise BusinessRuleError("The parent brand is inactive")
    if data.store:
        _check_store(sb, data.store)
    if data.event_id:
        _check_event(db, sb.id, data.event_id)
    attendant = _attendant(db, sb, attended_id) if attended_id else None

    if chosen_id:
        picked, method = _eligible_user(db, sb, chosen_id), "manual"
    else:
        pick = assignment.suggest(db, sb, data.phone, data.email, data.store)
        if pick.previous_unavailable and manages:
            raise BusinessRuleError("The manager this customer dealt with before is unavailable. Choose a manager")
        picked, method = pick.user, pick.method
    assignee = _lock(db, User, picked.id) if picked is not None else None
    if assignee is None or not assignee.is_active:
        raise BusinessRuleError("This sub-brand has no active manager to take check-ins")
    if method in ("load", "previous_unavailable"):
        sb.last_assigned_user_id = assignee.id

    lead = Lead(
        full_name=data.full_name, email=data.email, phone=data.phone, reason=data.reason, channel=channel,
        store=data.store or assignee.store, location=data.location, lead_source=data.lead_source, customer_type=data.customer_type,
        project_stage=data.project_stage, product_category=data.product_category, drawing_link=data.drawing_link,
        notes=data.notes, event_id=data.event_id, attended_by_id=attendant.id if attendant else None,
        phones=[LeadPhone(phone=p, position=i) for i, p in enumerate(_others(data.phone, data.extra_phones))],
        assignment_method=method, status="new",
        brand_id=brand.id, sub_brand_id=sb.id, assigned_user_id=assignee.id, created_by=actor.id if actor else None,
    )
    db.add(lead)
    db.flush()
    db.add(IdempotencyKey(key=idempotency_key, request_hash=req_hash, lead_id=lead.id))
    if attendant is not None:
        db.add(LeadVisit(lead_id=lead.id, attended_by_id=attendant.id, recorded_by_id=actor.id))
    try:
        db.flush()
    except IntegrityError:
        # Concurrent request with the same key won the race.
        db.rollback()
        existing = _replay(db, idempotency_key, req_hash)
        if existing:
            return existing, False, False
        raise
    audit.record(db, actor.id if actor else None, "lead.create", "lead", lead.id, sub_brand_id=str(sb.id))
    db.commit()
    db.refresh(lead)
    if notify:
        _best_effort(db, lambda: notifications.notify_check_in(
            db, lead, repeat_count=repeat_info(db, [lead]).get(lead.id, (0, None))[0]))
    return lead, True, False


def _others(primary: str, numbers: list[str]) -> list[str]:
    """Further numbers, without repeats and without the primary one."""
    return [p for p in dict.fromkeys(numbers) if p != primary]


def _check_event(db: Session, sub_brand_id: uuid.UUID, event_id: uuid.UUID) -> None:
    """One message for every failure: the public form must not learn which event ids exist."""
    ev = db.get(Event, event_id)
    if ev is None or ev.sub_brand_id != sub_brand_id or not ev.is_active:
        raise BusinessRuleError("That event is not open for this sub-brand")


def attendants(db: Session, sb: SubBrand) -> list[User]:
    """Who can be recorded as having attended a customer: the sub-brand's active managers and its owner."""
    people = list(db.scalars(select(User).where(
        User.is_active.is_(True),
        or_(and_(User.role == Role.manager, User.sub_brand_id == sb.id), User.id == sb.assigned_user_id))))
    return people


def _attendant(db: Session, sb: SubBrand, user_id: uuid.UUID) -> User:
    user = next((u for u in attendants(db, sb) if u.id == user_id), None)
    if user is None:
        raise BusinessRuleError("That person is not an active member of this sub-brand's team")
    return user


def _best_effort(db: Session, tell) -> None:
    """Telling the team must never fail the request that already saved the lead."""
    try:
        tell()
    except Exception:
        db.rollback()
        logging.getLogger(__name__).exception("Lead notifications failed")


def _eligible_user(db: Session, sb: SubBrand, user_id: uuid.UUID) -> User:
    user = next((u for u in assignment.eligible(db, sb) if u.id == user_id), None)
    if user is None:
        raise BusinessRuleError("That person is not an active manager of this sub-brand")
    return user


def preview(db: Session, actor: User, data: PreviewRequest) -> AssignmentPreview:
    sb = _managed_sub_brand(db, actor, data.sub_brand_id)
    pick = assignment.suggest(db, sb, data.phone, (data.email or "").strip().lower(), data.store)
    ref = lambda u: {"id": u.id, "full_name": u.full_name, "store": u.store} if u else None
    return AssignmentPreview(
        # An unavailable previous manager means a person has to decide, so nothing is suggested.
        suggested=None if pick.previous_unavailable else ref(pick.user), method=pick.method,
        previous=ref(pick.previous), previous_unavailable=pick.previous_unavailable,
        existing_customer=pick.existing_customer)


def manager_options(db: Session, actor: User, sub_brand_id: uuid.UUID) -> list[ManagerOption]:
    people = assignment.eligible(db, _managed_sub_brand(db, actor, sub_brand_id))
    load = assignment.workload(db, [p.id for p in people])
    return [ManagerOption(id=p.id, full_name=p.full_name, store=p.store, active_leads=load.get(p.id, 0)) for p in people]


def _get_for_update(db: Session, actor: User, lead_id: uuid.UUID) -> Lead:
    get(db, actor, lead_id)  # scope check first, so locking never reveals anything
    _lock(db, Lead, lead_id, write=True)
    return get(db, actor, lead_id)


def update(db: Session, actor: User, lead_id: uuid.UUID, data: LeadUpdate) -> Lead:
    lead = _get_for_update(db, actor, lead_id)
    fields = data.model_dump(exclude_unset=True)
    extra = fields.pop("extra_phones", None)
    changed = {k: v for k, v in fields.items() if getattr(lead, k) != v}
    if changed.get("store"):
        _check_store(db.get(SubBrand, lead.sub_brand_id), changed["store"])
    if changed.get("event_id"):  # an event closed since the lead was tagged stays on it
        _check_event(db, lead.sub_brand_id, changed["event_id"])
    for k, v in changed.items():
        setattr(lead, k, v)
    if extra is not None or "phone" in changed:
        wanted = _others(lead.phone, extra if extra is not None else lead.extra_phones)
        if wanted != lead.extra_phones:
            # Rows for numbers that stay are kept: replacing them would insert before deleting and trip the unique index.
            have = {p.phone: p for p in lead.phones}
            lead.phones = [have.get(ph) or LeadPhone(phone=ph) for ph in wanted]
            for i, row in enumerate(lead.phones):
                row.position = i
            changed["extra_phones"] = wanted
    if changed:
        # Field names only: the audit log never holds visitor details.
        audit.record(db, actor.id, "lead.update", "lead", lead.id, fields=sorted(changed),
                     sub_brand_id=str(lead.sub_brand_id))
    db.commit()
    db.refresh(lead)  # so values read back as stored (5000 -> 5000.00)
    return lead


def reassign(db: Session, actor: User, lead_id: uuid.UUID, user_id: uuid.UUID) -> Lead:
    """Returns the lead even if the actor (a manager handing it off) can no longer see it afterwards."""
    lead = _get_for_update(db, actor, lead_id)
    target = _eligible_user(db, db.get(SubBrand, lead.sub_brand_id), user_id)
    old = lead.assigned_user_id
    if target.id == old and lead.assignment_method != "previous_unavailable":
        db.rollback()
        return get(db, actor, lead_id)
    lead.assignee, lead.assignment_method = target, "manual"
    audit.record(db, actor.id, "lead.assign", "lead", lead.id, from_user_id=str(old), to_user_id=str(target.id),
                 sub_brand_id=str(lead.sub_brand_id))
    db.commit()
    if target.id not in (old, actor.id):
        _best_effort(db, lambda: notifications.notify_reassigned(db, lead))
    return lead


def record_visit(db: Session, actor: User, lead_id: uuid.UUID, data: VisitCreate) -> LeadVisit:
    """The customer visited or was attended to. Logged against the lead and the team member handling them."""
    lead = _get_for_update(db, actor, lead_id)
    sb = db.get(SubBrand, lead.sub_brand_id)
    team = {u.id for u in attendants(db, sb)}
    who = data.attended_by_id or (actor.id if actor.id in team else lead.assigned_user_id)
    attendant = _attendant(db, sb, who)
    visit = LeadVisit(lead_id=lead.id, attended_by_id=attendant.id, recorded_by_id=actor.id, note=data.note)
    db.add(visit)
    lead.attended_by_id = attendant.id
    audit.record(db, actor.id, "lead.visit", "lead", lead.id, sub_brand_id=str(lead.sub_brand_id))
    db.commit()
    db.refresh(visit)
    return visit


def list_visits(db: Session, actor: User, lead_id: uuid.UUID) -> list[LeadVisit]:
    get(db, actor, lead_id)
    return list(db.scalars(select(LeadVisit).where(LeadVisit.lead_id == lead_id)
                           .order_by(LeadVisit.visited_at.desc(), LeadVisit.id)).unique())


MAX_PROBLEMS_SHOWN = 100


def import_leads(db: Session, actor: User, sub_brand_id: uuid.UUID, event_id: uuid.UUID | None, data: bytes,
                 *, dry_run: bool) -> ImportResult:
    """Bulk-add customers from a file into one sub-brand, optionally tagged to an event. Rows are assigned
    like any other check-in. A customer already in the sub-brand (same phone or email) is skipped, so
    uploading the same file twice adds nothing. dry_run reports what would happen and writes nothing."""
    sb = _managed_sub_brand(db, actor, sub_brand_id)
    if not sb.is_active or not sb.brand.is_active:
        raise BusinessRuleError("This sub-brand is inactive")
    if event_id:
        _check_event(db, sb.id, event_id)
    if not assignment.eligible(db, sb):
        raise BusinessRuleError("This sub-brand has no active manager to take the leads")
    open_stores = {x.name for x in sb.locations if x.is_active}

    results: list[ImportRow] = []
    parsed = []
    for n, item in importer.read_leads(data):
        name = str(item.get("full_name", ""))
        try:
            lead = importer.build(item, sb.id, event_id)
            if lead.store and lead.store not in open_stores:
                raise ValueError(f"{sb.name} has no location called {lead.store}")
            parsed.append((n, lead))
        except ValueError as e:
            results.append(ImportRow(row=n, name=name, outcome="error", message=str(e)))

    phones = [x.phone for _, x in parsed]
    emails = [x.email for _, x in parsed if x.email]
    rows = db.execute(select(Lead.phone, Lead.email).where(
        Lead.sub_brand_id == sb.id, or_(Lead.phone.in_(phones), Lead.email.in_(emails)))).all()
    # A number kept only as someone's second number is still that customer.
    spare = db.scalars(select(LeadPhone.phone).join(Lead, Lead.id == LeadPhone.lead_id).where(
        Lead.sub_brand_id == sb.id, LeadPhone.phone.in_(phones))).all()
    have_phone = {r.phone for r in rows} | set(spare)
    have_email = {r.email for r in rows if r.email}

    ok = 0
    for n, lead in parsed:
        dup = lead.phone in have_phone or (lead.email is not None and lead.email in have_email)
        if dup:
            results.append(ImportRow(row=n, name=lead.full_name, outcome="skipped",
                                     message="Already a customer of this sub-brand (same phone or email)"))
            continue
        try:
            if not dry_run:
                create_checkin(db, actor, lead, f"import-{uuid.uuid4()}", dedupe=False, notify=False)
        except AppError as e:
            db.rollback()
            results.append(ImportRow(row=n, name=lead.full_name, outcome="error", message=e.message))
            continue
        except Exception:
            # Rows saved so far stay saved; the rest of the file and the audit entry must still happen.
            db.rollback()
            logging.getLogger(__name__).exception("Import row %s failed", n)
            results.append(ImportRow(row=n, name=lead.full_name, outcome="error", message="Could not be saved"))
            continue
        ok += 1
        have_phone.add(lead.phone)  # the same person twice in one file
        if lead.email:
            have_email.add(lead.email)

    skipped = sum(r.outcome == "skipped" for r in results)
    failed = len(results) - skipped
    if not dry_run:
        audit.record(db, actor.id, "lead.import", "sub_brand", sb.id, created=ok, skipped=skipped, failed=failed,
                     event_id=str(event_id) if event_id else None)
        db.commit()
    results.sort(key=lambda r: r.row)
    return ImportResult(dry_run=dry_run, total=ok + len(results), created=ok, skipped=skipped, failed=failed,
                        problems=results[:MAX_PROBLEMS_SHOWN])


def _check_store(sb: SubBrand, store: str) -> None:
    if not sb.has_store(store):
        raise BusinessRuleError(f"{sb.name} has no location called {store}")


def _replay(db: Session, key: str, req_hash: str) -> Lead | None:
    row = db.scalar(
        select(IdempotencyKey).where(IdempotencyKey.key == key)
    )
    if row is None:
        return None
    if row.request_hash != req_hash:
        raise BusinessRuleError("This Idempotency-Key was already used with a different request")
    return db.get(Lead, row.lead_id)


def purge_expired_keys(db: Session) -> int:
    cutoff = datetime.now(UTC) - timedelta(hours=get_settings().idempotency_retention_hours)
    n = db.execute(delete(IdempotencyKey).where(IdempotencyKey.created_at < cutoff)).rowcount
    # Photos uploaded but never attached to a check-in.
    db.execute(delete(LeadPhoto).where(
        LeadPhoto.created_at < cutoff, LeadPhoto.id.not_in(select(Lead.photo_id).where(Lead.photo_id.is_not(None)))))
    db.commit()
    return n


MAX_FILE_BYTES = 4 * 1024 * 1024  # under the serverless request body limit
MAX_FILES_PER_LEAD = 5
_MAGIC = ((b"%PDF-", "application/pdf"), (b"\xff\xd8\xff", "image/jpeg"), (b"\x89PNG\r\n\x1a\n", "image/png"))


def _clean_name(name: str) -> str:
    name = "".join(c for c in name.replace("\\", "/").rsplit("/", 1)[-1] if c.isprintable()).strip()
    return name[-200:] or "drawing"


def list_files(db: Session, actor: User, lead_id: uuid.UUID) -> list[LeadFile]:
    get(db, actor, lead_id)
    return list(db.scalars(select(LeadFile).where(LeadFile.lead_id == lead_id).order_by(LeadFile.created_at)))


def add_file(db: Session, actor: User, lead_id: uuid.UUID, filename: str, data: bytes) -> LeadFile:
    """Type is decided from the bytes, never from the client-supplied header or file name."""
    if not data:
        raise BusinessRuleError("No file received")
    if len(data) > MAX_FILE_BYTES:
        raise BusinessRuleError("File is too large (max 4 MB). Share a link instead")
    ctype = next((c for sig, c in _MAGIC if data.startswith(sig)), None)
    if ctype is None:
        raise BusinessRuleError("Only PDF, JPG or PNG files can be uploaded. Share a link for other formats")
    # Whoever just registered a visitor may attach drawings even if the lead went to a colleague (upload only).
    mine = db.scalar(select(Lead.id).where(Lead.id == lead_id, Lead.created_by == actor.id,
                                           Lead.created_at >= datetime.now(UTC) - timedelta(hours=1)))
    if mine is None:
        get(db, actor, lead_id)
    lead = _lock(db, Lead, lead_id, write=True)  # the lock makes the count below reliable
    count = db.scalar(select(func.count()).select_from(LeadFile).where(LeadFile.lead_id == lead.id))
    if count >= MAX_FILES_PER_LEAD:
        raise BusinessRuleError(f"A check-in can hold {MAX_FILES_PER_LEAD} files. Remove one first")
    row = LeadFile(lead_id=lead.id, filename=_clean_name(filename), content_type=ctype, size=len(data),
                   data=data, uploaded_by=actor.id)
    db.add(row)
    audit.record(db, actor.id, "lead.file_add", "lead", lead.id, sub_brand_id=str(lead.sub_brand_id))
    db.commit()
    return row


def get_file(db: Session, actor: User, lead_id: uuid.UUID, file_id: uuid.UUID) -> LeadFile:
    get(db, actor, lead_id)
    row = db.scalar(select(LeadFile).where(LeadFile.id == file_id, LeadFile.lead_id == lead_id))
    if row is None:
        raise NotFoundError("File not found")
    return row


def delete_file(db: Session, actor: User, lead_id: uuid.UUID, file_id: uuid.UUID) -> None:
    row = get_file(db, actor, lead_id, file_id)
    lead = get(db, actor, lead_id)
    db.delete(row)
    audit.record(db, actor.id, "lead.file_remove", "lead", lead.id, sub_brand_id=str(lead.sub_brand_id))
    db.commit()


def get_photo(db: Session, actor: User, lead_id: uuid.UUID) -> LeadPhoto:
    lead = get(db, actor, lead_id)
    photo = db.get(LeadPhoto, lead.photo_id) if lead.photo_id else None
    if photo is None:
        raise NotFoundError("No photo for this check-in")
    return photo


def get(db: Session, actor: User, lead_id: uuid.UUID) -> Lead:
    lead = repository.get_scoped(db, actor, lead_id)
    if lead is None:  # same response whether it doesn't exist or isn't yours
        raise NotFoundError("Check-in not found")
    return lead

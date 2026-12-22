"""Check-in notifications.

Who is told when a visitor checks in: the manager the check-in was assigned to, the sub-brand's owner
(sub brand admin) and the admins of the brand. The person who registered the visitor
is never notified of their own action. Every recipient gets an in-app notification (the bell); devices
that opted in to web push also get a push. Push is best effort: a failure never fails the check-in.
"""
import json
import logging
import uuid
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import UTC, datetime
from urllib.parse import urlsplit

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.modules.leads.models import Lead
from app.modules.notifications.models import Notification, PushSubscription
from app.modules.notifications.schemas import PushSubscribe
from app.modules.sub_brands.models import SubBrand
from app.modules.users.models import User

log = logging.getLogger(__name__)
LIST_LIMIT = 30


def push_enabled() -> bool:
    s = get_settings()
    return bool(s.vapid_public_key and s.vapid_private_key)


def recipients(db: Session, lead: Lead, sb: SubBrand) -> dict[uuid.UUID, str]:
    """user id -> role of involvement ('assignee' | 'owner' | 'brand_admin'); an earlier role wins."""
    out: dict[uuid.UUID, str] = {}
    out[lead.assigned_user_id] = "assignee"
    out.setdefault(sb.assigned_user_id, "owner")
    for admin in sb.brand.admins:
        out.setdefault(admin.id, "brand_admin")
    out.pop(lead.created_by, None) if lead.created_by else None
    active = set(db.scalars(select(User.id).where(User.id.in_(out), User.is_active.is_(True))))
    return {uid: why for uid, why in out.items() if uid in active}


def notify_check_in(db: Session, lead: Lead, repeat_count: int = 0) -> int:
    """Create the notifications for a new check-in and push them. Returns how many people were notified."""
    sb = db.get(SubBrand, lead.sub_brand_id)
    if sb is None:
        return 0
    who = recipients(db, lead, sb)
    if not who:
        return 0
    manager = lead.assignee.full_name
    place = f"{sb.name}, {lead.store}" if lead.store else sb.name
    rows: list[Notification] = []
    for uid, why in who.items():
        again = f" (visit {repeat_count + 1})" if repeat_count else ""
        if lead.channel == "phone":
            title = f"Phone enquiry from {lead.full_name}" if why == "assignee" else f"Phone enquiry at {place}"
            body = f"{lead.full_name} for {manager}: {lead.reason}"
        elif why == "assignee":
            title = f"{lead.full_name} is back to see you{again}" if repeat_count else f"{lead.full_name} is here to see you"
            body = f"{sb.name}: {lead.reason}"
        else:
            title = f"Returning visitor at {place}{again}" if repeat_count else f"New check-in at {place}"
            body = f"{lead.full_name} for {manager}: {lead.reason}"
        if lead.assignment_method == "previous_unavailable" and why != "assignee":
            title = f"Choose a manager: returning customer at {place}"
        rows.append(Notification(user_id=uid, kind="check_in", title=title[:200], body=body[:500], url="/check-ins", lead_id=lead.id))
    return _deliver(db, rows)


def notify_reassigned(db: Session, lead: Lead) -> int:
    title = f"{lead.full_name} was assigned to you"
    return _deliver(db, [Notification(user_id=lead.assigned_user_id, kind="check_in", title=title[:200],
                                      body=f"{lead.sub_brand.name}: {lead.reason}"[:500], url="/check-ins", lead_id=lead.id)])


def _deliver(db: Session, rows: list[Notification]) -> int:
    db.add_all(rows)
    db.commit()
    if push_enabled():
        _push_all(db, rows)
    return len(rows)


def _push_all(db: Session, rows: list[Notification]) -> None:
    subs = list(db.scalars(select(PushSubscription).where(PushSubscription.user_id.in_([r.user_id for r in rows]))))
    if not subs:
        return
    by_user = {r.user_id: r for r in rows}
    gone: list[uuid.UUID] = []
    # Bounded: a slow push service must not hold the visitor's check-in response (serverless time limit).
    pool = ThreadPoolExecutor(max_workers=min(8, len(subs)))
    try:
        futures = {pool.submit(_send, s, by_user[s.user_id]): s for s in subs}
        done, late = wait(futures, timeout=6)
        for f in done:
            if f.result():
                gone.append(futures[f].id)
        if late:
            log.warning("%d push deliveries still pending after 6s; not waiting", len(late))
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    if gone:
        db.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
        db.commit()


def _send(sub: PushSubscription, n: Notification) -> bool:
    """Returns True when the browser says the subscription no longer exists."""
    from pywebpush import (  # imported lazily: only needed when push is configured
        WebPushException,
        webpush,
    )

    s = get_settings()
    payload = json.dumps({"title": n.title, "body": n.body, "url": n.url, "tag": f"check-in-{n.lead_id}"})
    try:
        webpush(
            subscription_info={"endpoint": sub.endpoint, "keys": {"p256dh": sub.p256dh, "auth": sub.auth}},
            data=payload, vapid_private_key=s.vapid_private_key.get_secret_value(),
            vapid_claims={"sub": s.vapid_subject}, ttl=3600, timeout=4,
        )
    except WebPushException as exc:
        status = getattr(exc.response, "status_code", None)
        if status in (404, 410):
            return True
        log.warning("Web push failed (%s) for subscription %s", status, sub.id)
    except Exception:
        log.warning("Web push error for subscription %s", sub.id, exc_info=True)
    return False


# ---- in-app feed ---------------------------------------------------------------------------

def list_for(db: Session, user: User) -> tuple[list[Notification], int]:
    items = list(db.scalars(
        select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(LIST_LIMIT)))
    unread = db.scalar(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, Notification.read_at.is_(None))) or 0
    return items, unread


def mark_read(db: Session, user: User, ids: list[uuid.UUID], all_: bool) -> None:
    q = update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
    if not all_:
        q = q.where(Notification.id.in_(ids))
    db.execute(q.values(read_at=datetime.now(UTC)))
    db.commit()


# ---- push subscriptions --------------------------------------------------------------------

def _https(endpoint: str) -> bool:
    p = urlsplit(endpoint)
    return p.scheme == "https" and bool(p.hostname)


def subscribe(db: Session, user: User, data: PushSubscribe, user_agent: str | None) -> None:
    if not _https(data.endpoint):
        from app.core.exceptions import BusinessRuleError
        raise BusinessRuleError("Invalid push endpoint")
    row = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == data.endpoint))
    if row is None:
        row = PushSubscription(endpoint=data.endpoint, user_id=user.id, p256dh=data.keys.p256dh, auth=data.keys.auth)
        db.add(row)
    # The same browser can be signed in as someone else later: the endpoint follows the current user.
    row.user_id, row.p256dh, row.auth = user.id, data.keys.p256dh, data.keys.auth
    row.user_agent = (user_agent or "")[:300] or None
    db.commit()


def unsubscribe(db: Session, user: User, endpoint: str) -> None:
    db.execute(delete(PushSubscription).where(PushSubscription.endpoint == endpoint, PushSubscription.user_id == user.id))
    db.commit()

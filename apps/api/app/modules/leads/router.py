import uuid
from datetime import datetime
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response as RawResponse

from app.common.pagination import Page
from app.common.responses import ApiResponse
from app.core.config import get_settings
from app.core.exceptions import BusinessRuleError
from app.core.permissions import CurrentUser, Db, SubBrandAdminUser
from app.core.rate_limit import SlidingWindow, client_ip
from app.modules.leads import importer, repository, service
from app.modules.leads.repository import LeadFilters
from app.modules.leads.schemas import (
    AssignmentPreview,
    Channel,
    CreatedLeadOut,
    CustomerType,
    FileOut,
    ImportResult,
    LeadCreate,
    LeadOut,
    LeadSource,
    LeadUpdate,
    PreviewRequest,
    ProductCategory,
    ProjectStage,
    Reassign,
    StaffLeadCreate,
    Status,
    VisitCreate,
    VisitOut,
)
from app.modules.users.models import Store

router = APIRouter(prefix="/leads", tags=["leads"])

IdemKey = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128)]


def filters(
    q: str | None = Query(None, max_length=100), brand_id: uuid.UUID | None = None,
    sub_brand_id: uuid.UUID | None = None, assigned_user_id: uuid.UUID | None = None,
    created_by: uuid.UUID | None = None, date_from: datetime | None = None,
    date_to: datetime | None = None, sort: str = Query("desc", pattern="^(asc|desc)$"),
    repeat: bool | None = None, status: Status | None = None, channel: Channel | None = None,
    lead_source: LeadSource | None = None, customer_type: CustomerType | None = None,
    project_stage: ProjectStage | None = None, product_category: ProductCategory | None = None,
    store: Store | None = None, event_id: uuid.UUID | None = None,
) -> LeadFilters:
    return LeadFilters(q, brand_id, sub_brand_id, assigned_user_id, created_by,
                       date_from, date_to, sort == "desc", repeat, status, channel, lead_source, customer_type,
                       project_stage, product_category, store, event_id)


_create_limiter = SlidingWindow(get_settings().public_lead_rate_limit_per_minute, 60)
_import_limiter = SlidingWindow(10, 60)


def _created(db: Db, response: Response, actor, lead, created: bool, duplicate: bool):
    if not created:
        response.status_code = 200  # replay of an earlier identical request, or the same visit submitted twice
    repeat = repository.repeat_info(db, [lead]).get(lead.id, (0, None))[0]
    can_open = actor is not None and repository.get_scoped(db, actor, lead.id) is not None
    return ApiResponse(message="You're already checked in" if duplicate else "Checked in successfully",
                       data=service.to_created(lead, repeat, duplicate, can_open))


@router.post("", response_model=ApiResponse[CreatedLeadOut], status_code=201)
def create_lead(body: LeadCreate, request: Request, db: Db, response: Response,
                idempotency_key: IdemKey):
    """Public: the reception form needs no login. Protected by rate limiting + idempotency."""
    _create_limiter.check(client_ip(request))
    return _created(db, response, None, *service.create_checkin(db, None, body, idempotency_key))


@router.post("/staff", response_model=ApiResponse[CreatedLeadOut], status_code=201)
def create_staff_lead(body: StaffLeadCreate, user: CurrentUser, db: Db, response: Response,
                      idempotency_key: IdemKey):
    """Signed-in registration: records who did it, may log a phone enquiry and choose the manager."""
    return _created(db, response, user, *service.create_checkin(db, user, body, idempotency_key))


@router.post("/assignment-preview", response_model=ApiResponse[AssignmentPreview])
def assignment_preview(body: PreviewRequest, user: CurrentUser, db: Db):
    """POST so the visitor's phone and email never end up in URLs or access logs."""
    return ApiResponse(data=service.preview(db, user, body))


@router.post("/import", response_model=ApiResponse[ImportResult])
async def import_leads(request: Request, user: SubBrandAdminUser, db: Db, sub_brand_id: uuid.UUID,
                       event_id: uuid.UUID | None = None, dry_run: bool = True):
    """The raw CSV or .xlsx bytes are the request body. Defaults to a dry run, so a file is never saved by accident."""
    _import_limiter.check(str(user.id))
    # Counted as it arrives: a chunked upload has no Content-Length, and the header can lie.
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > importer.MAX_BYTES:
            raise BusinessRuleError("File is too large (max 2 MB)")
    # Parsing and up to 500 saves are blocking work: off the event loop, so other requests keep being served.
    result = await run_in_threadpool(service.import_leads, db, user, sub_brand_id, event_id, bytes(body), dry_run=dry_run)
    return ApiResponse(data=result, message="Preview ready" if dry_run else f"{result.created} added")


Filters = Annotated[LeadFilters, Depends(filters)]


@router.get("", response_model=ApiResponse[Page[LeadOut]])
def list_leads(user: CurrentUser, db: Db, f: Filters, page: int = Query(1, ge=1),
               page_size: int = Query(20, ge=1, le=100)):
    rows, total = repository.search(db, user, f, page, page_size)
    info = repository.repeat_info(db, rows)
    return ApiResponse(data=Page(items=[service.to_out(r, info.get(r.id, (0, None))) for r in rows], total=total,
                                 page=page, page_size=page_size))


def _one(db: Db, lead) -> ApiResponse[LeadOut]:
    return ApiResponse(data=service.to_out(lead, repository.repeat_info(db, [lead]).get(lead.id, (0, None))))


@router.get("/{lead_id}/photo", response_class=RawResponse)
def get_lead_photo(lead_id: uuid.UUID, user: CurrentUser, db: Db):
    photo = service.get_photo(db, user, lead_id)
    return RawResponse(photo.data, media_type=photo.content_type,
                       headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})


@router.get("/{lead_id}", response_model=ApiResponse[LeadOut])
def get_lead(lead_id: uuid.UUID, user: CurrentUser, db: Db):
    return _one(db, service.get(db, user, lead_id))


@router.patch("/{lead_id}", response_model=ApiResponse[LeadOut])
def update_lead(lead_id: uuid.UUID, body: LeadUpdate, user: CurrentUser, db: Db):
    return _one(db, service.update(db, user, lead_id, body))


@router.patch("/{lead_id}/assignee", response_model=ApiResponse[LeadOut])
def reassign_lead(lead_id: uuid.UUID, body: Reassign, user: CurrentUser, db: Db):
    return _one(db, service.reassign(db, user, lead_id, body.assigned_user_id))


def _visit(v) -> VisitOut:
    return VisitOut(id=v.id, attended_by={"id": v.attended_by.id, "full_name": v.attended_by.full_name},
                    recorded_by={"id": v.recorded_by.id, "full_name": v.recorded_by.full_name},
                    note=v.note, visited_at=v.visited_at)


@router.get("/{lead_id}/visits", response_model=ApiResponse[list[VisitOut]])
def list_visits(lead_id: uuid.UUID, user: CurrentUser, db: Db):
    return ApiResponse(data=[_visit(v) for v in service.list_visits(db, user, lead_id)])


@router.post("/{lead_id}/visits", response_model=ApiResponse[VisitOut], status_code=201)
def record_visit(lead_id: uuid.UUID, body: VisitCreate, user: CurrentUser, db: Db):
    return ApiResponse(message="Visit recorded", data=_visit(service.record_visit(db, user, lead_id, body)))


def _file(row) -> FileOut:
    return FileOut(id=row.id, filename=row.filename, content_type=row.content_type, size=row.size,
                   created_at=row.created_at)


@router.get("/{lead_id}/files", response_model=ApiResponse[list[FileOut]])
def list_files(lead_id: uuid.UUID, user: CurrentUser, db: Db):
    return ApiResponse(data=[_file(r) for r in service.list_files(db, user, lead_id)])


@router.post("/{lead_id}/files", response_model=ApiResponse[FileOut], status_code=201)
async def upload_file(lead_id: uuid.UUID, request: Request, user: CurrentUser, db: Db,
                      filename: str = Query(max_length=255)):
    """The raw file bytes are the request body."""
    if int(request.headers.get("content-length") or 0) > service.MAX_FILE_BYTES:
        raise BusinessRuleError("File is too large (max 4 MB). Share a link instead")
    return ApiResponse(data=_file(service.add_file(db, user, lead_id, filename, await request.body())))


@router.get("/{lead_id}/files/{file_id}", response_class=RawResponse)
def download_file(lead_id: uuid.UUID, file_id: uuid.UUID, user: CurrentUser, db: Db):
    row = service.get_file(db, user, lead_id, file_id)
    return RawResponse(row.data, media_type=row.content_type, headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(row.filename, safe='')}",
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})


@router.delete("/{lead_id}/files/{file_id}", response_model=ApiResponse[None])
def delete_file(lead_id: uuid.UUID, file_id: uuid.UUID, user: CurrentUser, db: Db):
    service.delete_file(db, user, lead_id, file_id)
    return ApiResponse(data=None, message="File removed")

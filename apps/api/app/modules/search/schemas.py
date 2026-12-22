import uuid
from typing import Literal

from pydantic import BaseModel

Kind = Literal["check_in", "sub_brand", "brand", "person"]


class SearchHit(BaseModel):
    id: uuid.UUID
    title: str
    subtitle: str | None = None
    # Extra context for the row: a role, a status, or a date, depending on the kind.
    meta: str | None = None
    # What the destination page should filter by (a check-in's email), when the id alone won't do.
    ref: str | None = None


class SearchGroup(BaseModel):
    kind: Kind
    label: str
    total: int  # all matches inside the caller's scope, not just the hits returned
    hits: list[SearchHit]


class SearchResults(BaseModel):
    query: str
    groups: list[SearchGroup]

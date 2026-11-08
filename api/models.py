from datetime import datetime
from typing import Any, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field


class IngestMeta(BaseModel):
    """Post metadata the extension reads from Instagram's saved feed."""
    shortcode: str
    media_type: Literal["reel", "photo", "carousel"]
    author: Optional[str] = None
    caption: Optional[str] = None
    taken_at: Optional[int] = None  # unix seconds
    note: Optional[str] = Field(None, max_length=5000)  # typed by the user in the save card


class PageIngest(BaseModel):
    """A web page (or a passage of one) the user saved from the extension's highlight card."""
    kind: Literal["article", "quote"]  # article = the page's main content; quote = a selected passage
    url: str = Field(..., max_length=2048)
    title: Optional[str] = Field(None, max_length=500)
    text: str = Field(..., min_length=1, max_length=100_000)
    note: Optional[str] = Field(None, max_length=5000)


class IngestResponse(BaseModel):
    job_id: UUID
    reel_id: UUID


class KnownRequest(BaseModel):
    shortcodes: List[str]


class KnownResponse(BaseModel):
    known: List[str]


class JobResponse(BaseModel):
    id: UUID
    reel_id: Optional[UUID] = None
    status: str
    error: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ReelResponse(BaseModel):
    id: UUID
    shortcode: str
    url: str
    media_type: str
    author: Optional[str] = None
    caption: Optional[str] = None
    taken_at: Optional[datetime] = None
    title: Optional[str] = None
    summary: Optional[str] = None
    transcript: Optional[str] = None
    ocr_text: Optional[str] = None
    category_id: Optional[int] = None
    language: Optional[str] = None
    duration_seconds: Optional[int] = None
    thumbnail_path: Optional[str] = None
    created_at: datetime
    processed_at: Optional[datetime] = None
    tags: List[str] = []
    entities: List[Any] = []
    recipe: Optional[Any] = None
    guide: Optional[Any] = None
    notes: Optional[str] = None


class ReelUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    category_id: Optional[int] = None
    notes: Optional[str] = None


class KnowledgePageSummary(BaseModel):
    id: UUID
    topic: str
    category_id: Optional[int] = None
    generated_at: datetime
    updated_at: datetime
    reel_count: int


class KnowledgePageDetail(BaseModel):
    id: UUID
    topic: str
    category_id: Optional[int] = None
    content: str
    reel_ids: List[UUID]
    generated_at: datetime
    updated_at: datetime


class AskRequest(BaseModel):
    question: str
    category: Optional[int] = None


class AskResponse(BaseModel):
    answer: str
    sources: List[Any]
    chunks_used: int


class GeneratePageRequest(BaseModel):
    topic: str
    category_id: Optional[int] = None

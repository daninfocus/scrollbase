from datetime import datetime
from typing import Any, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel


class IngestMeta(BaseModel):
    """Post metadata the extension reads from Instagram's saved feed."""
    shortcode: str
    media_type: Literal["reel", "photo", "carousel"]
    author: Optional[str] = None
    caption: Optional[str] = None
    taken_at: Optional[int] = None  # unix seconds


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

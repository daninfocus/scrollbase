from datetime import datetime
from typing import Any, List, Optional
from uuid import UUID

from pydantic import BaseModel


class IngestRequest(BaseModel):
    url: str
    transcription_mode: Optional[str] = None  # youtube: "auto" | "whisper" | "captions"


class DirectIngestRequest(BaseModel):
    url: str
    title: str
    body_text: str
    author: str = ""
    source_type: str = "article"


class IngestResponse(BaseModel):
    job_id: UUID


class BatchIngestRequest(BaseModel):
    urls: List[str]


class BatchIngestResponse(BaseModel):
    queued: int
    skipped: int
    job_ids: List[UUID]


class JobResponse(BaseModel):
    id: UUID
    reel_id: Optional[UUID] = None
    status: str
    error: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class ReelResponse(BaseModel):
    id: UUID
    url: Optional[str] = None
    title: Optional[str] = None
    summary: Optional[str] = None
    transcript: Optional[str] = None
    ocr_text: Optional[str] = None
    category_id: Optional[int] = None
    language: Optional[str] = None
    duration_seconds: Optional[int] = None
    thumbnail_path: Optional[str] = None
    video_path: Optional[str] = None
    created_at: datetime
    processed_at: Optional[datetime] = None
    tags: List[str] = []
    entities: List[Any] = []
    recipe: Optional[Any] = None
    notes: Optional[str] = None
    # Phase 2
    source_type: str = "reel"
    metadata: Optional[Any] = None
    author: Optional[str] = None
    published_at: Optional[datetime] = None
    word_count: Optional[int] = None


class ReelUpdate(BaseModel):
    title: Optional[str] = None
    summary: Optional[str] = None
    category_id: Optional[int] = None
    notes: Optional[str] = None
    url: Optional[str] = None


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


class ContentIngestRequest(BaseModel):
    url: str
    source_type: str = "article"
    title: Optional[str] = None
    body_text: Optional[str] = None
    author: Optional[str] = None
    thumbnail_url: Optional[str] = None
    audio_base64: Optional[str] = None
    audio_format: str = "webm"
    metadata: dict = {}

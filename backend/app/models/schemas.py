from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field


class PreviewRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1, max_length=200_000)


class EntityIn(BaseModel):
    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    label: str
    criticality: Optional[int] = Field(default=None, ge=1, le=5)


class RelationshipIn(BaseModel):
    source_id: str = Field(min_length=1, max_length=120)
    source_label: str
    type: str
    target_id: str = Field(min_length=1, max_length=120)
    target_label: str
    evidence: str = Field(default="", max_length=500)


class ConfirmRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=200)
    entities: list[EntityIn] = Field(default_factory=list, max_length=1000)
    relationships: list[RelationshipIn] = Field(min_length=1, max_length=500)


class SimulateRequest(BaseModel):
    person_id: str = Field(min_length=1, max_length=120)


class AssistantRequest(BaseModel):
    question: str = Field(max_length=500)


class Message(BaseModel):
    detail: Any

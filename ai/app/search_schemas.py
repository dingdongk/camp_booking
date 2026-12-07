from typing import Literal, Union
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

NumericField = Literal["base_price_vnd", "max_capacity", "area_ha", "avg_rating", "review_count"]
Category = Literal["forest_mountain", "beachfront", "lakeside", "glamping", "family_friendly"]


class NumericCondition(BaseModel):
    field: NumericField
    op: Literal["eq", "lt", "lte", "gt", "gte"]
    value: float


class NumericBetweenCondition(BaseModel):
    field: NumericField
    op: Literal["between"]
    min: float
    max: float

    @model_validator(mode="after")
    def check_range(self) -> "NumericBetweenCondition":
        if self.min > self.max:
            raise ValueError("min must be <= max")
        return self


class PlaceEqCondition(BaseModel):
    field: Literal["province", "district"]
    op: Literal["eq"]
    value: str = Field(min_length=1)


class PlaceInCondition(BaseModel):
    field: Literal["province", "district"]
    op: Literal["in"]
    values: list[str] = Field(min_length=1, max_length=20)


class CategoryEqCondition(BaseModel):
    field: Literal["category"]
    op: Literal["eq"]
    value: Category


class CategoryInCondition(BaseModel):
    field: Literal["category"]
    op: Literal["in"]
    values: list[Category] = Field(min_length=1, max_length=20)


class ArrayCondition(BaseModel):
    field: Literal["facilities", "accessibility"]
    op: Literal["contains_all", "contains_any", "contains_none"]
    values: list[str] = Field(min_length=1, max_length=20)


class BooleanCondition(BaseModel):
    field: Literal["is_verified"]
    op: Literal["eq"]
    value: bool


Condition = Union[
    NumericBetweenCondition, NumericCondition,
    PlaceInCondition, PlaceEqCondition,
    CategoryInCondition, CategoryEqCondition,
    ArrayCondition, BooleanCondition,
]


class SortSpec(BaseModel):
    field: Literal["relevance", "base_price_vnd", "max_capacity", "avg_rating", "review_count"] = "relevance"
    direction: Literal["asc", "desc"] = "desc"


class SearchCampsitesInput(BaseModel):
    q: str = Field(min_length=1, max_length=1000)
    semantic_query: str | None = None
    lexical_terms: list[str] | None = Field(default=None, max_length=12)
    conditions: list[Condition] = Field(default_factory=list, max_length=20)
    preferences: list[str] = Field(default_factory=list)
    sort: SortSpec | None = None
    limit: int = Field(default=10, ge=1, le=20)


class MatchedEvidence(BaseModel):
    chunk_id: UUID
    segment_type: str | None = None
    section_key: str
    content: str
    chunk_index: int


class ConditionCheck(BaseModel):
    field: str
    op: str
    passed: bool
    actual: float | str | bool | list[str] | None = None


class CurrentFacts(BaseModel):
    base_price_vnd: int
    price_basis: Literal["per_night"] = "per_night"
    max_capacity: int
    facilities: list[str]
    checked_at: str


class CampsiteResult(BaseModel):
    campsite_id: UUID
    name: str
    current: CurrentFacts
    matched_evidence: list[MatchedEvidence]
    condition_checks: list[ConditionCheck]
    rerank_score: float


class SearchCampsitesOutput(BaseModel):
    status: Literal["ok", "no_matches", "unavailable"]
    applied_conditions: list[Condition] = Field(default_factory=list)
    results: list[CampsiteResult] = Field(default_factory=list)
    unresolved_requirements: list[str] = Field(default_factory=list)
    request_id: str

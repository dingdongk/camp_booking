import re
from uuid import UUID

from app.logging_config import log, request_id_context

_search_calls_by_request: dict[str, list] = {}


def start_search_calls(request_id: str) -> None:
    _search_calls_by_request[request_id] = []


def pop_search_calls(request_id: str) -> list:
    return _search_calls_by_request.pop(request_id, [])
from app.search_schemas import CampsiteResult, ConditionCheck, CurrentFacts, MatchedEvidence, SearchCampsitesInput, SearchCampsitesOutput
from app.tools import _get_client
from app.vertex_search import VertexSearch

SEMANTIC_TOP_K = 50
RRF_K = 60
CANDIDATE_LIMIT = 30
RERANK_MIN_SCORE = 0.3
MAX_EVIDENCE_PER_CAMPSITE = 5

SORT_FIELD_TO_CURRENT_KEY = {
    "base_price_vnd": "basePriceVnd", "max_capacity": "maxCapacity",
    "avg_rating": "avgRating", "review_count": "reviewCount",
}

STOPWORDS = {
    "the", "a", "an", "of", "in", "on", "at", "for", "to", "and", "or", "is", "are",
}


async def _post(path: str, body: dict) -> object:
    client = _get_client()
    request_id = request_id_context.get() or ""
    try:
        response = await client.post(path, json=body, headers={"X-Request-ID": request_id})
        response.raise_for_status()
    except Exception as error:
        status = getattr(getattr(error, "response", None), "status_code", None)
        log("error", "backend.request_failed", requestId=request_id, path=path, status=status, errorType=type(error).__name__)
        raise
    log("info", "backend.request_completed", requestId=request_id, path=path, status=response.status_code)
    return response.json()


def _fallback_lexical_terms(q: str) -> list[str]:
    words = re.findall(r"[^\s,.;:!?()\[\]\"']+", q.lower())
    terms = []
    for word in words:
        if word in STOPWORDS or not (1 <= len(word) <= 80):
            continue
        if word not in terms:
            terms.append(word)
        if len(terms) == 12:
            break
    return terms


def _condition_dicts(search_input: SearchCampsitesInput) -> list[dict]:
    return [condition.model_dump(exclude_none=True) for condition in search_input.conditions]


_NUMERIC_OP_SYMBOL = {"eq": "$eq", "lt": "$lt", "lte": "$lte", "gt": "$gt", "gte": "$gte"}


def _condition_filter(condition: dict) -> dict:
    field, op = condition["field"], condition["op"]
    if op == "between":
        return {"$and": [{field: {"$gte": condition["min"]}}, {field: {"$lte": condition["max"]}}]}
    if op in _NUMERIC_OP_SYMBOL:
        return {field: {_NUMERIC_OP_SYMBOL[op]: condition["value"]}}
    if op == "in":
        return {field: {"$in": condition["values"]}}
    if op == "contains_all":
        return {field: {"$all": condition["values"]}}
    if op == "contains_any":
        return {field: {"$in": condition["values"]}}
    if op == "contains_none":
        return {"$not": {field: {"$in": condition["values"]}}}
    raise ValueError(f"Unsupported condition operator: {op}")


def _build_gcp_filter(conditions: list[dict]) -> dict | None:
    filters = [_condition_filter(c) for c in conditions]
    if not filters:
        return None
    if len(filters) == 1:
        return filters[0]
    return {"$and": filters}


def _rrf_combine(lexical_ids: list[str], semantic_ids: list[str]) -> list[str]:
    scores: dict[str, float] = {}
    for rank, campsite_id in enumerate(lexical_ids):
        scores[campsite_id] = scores.get(campsite_id, 0.0) + 1.0 / (RRF_K + rank)
    for rank, campsite_id in enumerate(semantic_ids):
        scores[campsite_id] = scores.get(campsite_id, 0.0) + 1.0 / (RRF_K + rank)
    return sorted(scores, key=lambda campsite_id: scores[campsite_id], reverse=True)[:CANDIDATE_LIMIT]


async def _semantic_candidates(vertex: VertexSearch, description_query: str, conditions: list[dict]) -> tuple[list[str], dict[str, list[dict]], list[dict], dict]:
    vector, embedding_info = await vertex.embed_query(description_query)
    chunk_hits = await vertex.search_chunks(vector, top_k=SEMANTIC_TOP_K, filter=_build_gcp_filter(conditions))
    if not chunk_hits:
        return [], {}, [], embedding_info
    distance_by_chunk_id = dict(chunk_hits)
    chunk_ids = [chunk_id for chunk_id, _distance in chunk_hits]
    resolved = await _post("/internal/tools/campsite-chunks/resolve", {"ids": chunk_ids})
    resolved_chunks = [
        {"chunkId": c["id"], "distance": distance_by_chunk_id.get(c["id"]), "campsiteId": c["campsiteId"],
         "campsiteName": c["campsiteName"], "embeddingText": c["embeddingText"]}
        for c in resolved["chunks"]
    ]
    log("info", "search.chunks_resolved", requestId=request_id_context.get(), chunks=resolved_chunks)
    chunks_by_id = {chunk["id"]: chunk for chunk in resolved["chunks"]}

    campsite_order: list[str] = []
    evidence_by_campsite: dict[str, list[dict]] = {}
    seen_content: dict[str, set[str]] = {}
    for chunk_id, _distance in chunk_hits:
        chunk = chunks_by_id.get(chunk_id)
        if not chunk:
            continue
        campsite_id = chunk["campsiteId"]
        if campsite_id not in evidence_by_campsite:
            campsite_order.append(campsite_id)
            evidence_by_campsite[campsite_id] = []
            seen_content[campsite_id] = set()
        if chunk["content"] not in seen_content[campsite_id] and len(evidence_by_campsite[campsite_id]) < MAX_EVIDENCE_PER_CAMPSITE:
            seen_content[campsite_id].add(chunk["content"])
            evidence_by_campsite[campsite_id].append(chunk)
    log("info", "search.semantic_completed", requestId=request_id_context.get(), campsiteIds=campsite_order, count=len(campsite_order))
    return campsite_order, evidence_by_campsite, resolved_chunks, embedding_info


async def hybrid_search(search_input: SearchCampsitesInput, vertex: VertexSearch) -> SearchCampsitesOutput:
    request_id = request_id_context.get() or ""
    conditions = _condition_dicts(search_input)

    if not search_input.description_query.strip():
        return await _structured_only_search(search_input, conditions, request_id)

    lexical_terms = search_input.lexical_terms if search_input.lexical_terms else _fallback_lexical_terms(search_input.description_query)
    log("info", "search.started", requestId=request_id, descriptionQuery=search_input.description_query, conditions=conditions)

    candidates_response = await _post("/internal/tools/search-candidates", {"lexicalTerms": lexical_terms, "conditions": conditions})
    lexical_ids = [c["campsiteId"] for c in candidates_response["candidates"]]
    log("info", "search.lexical_completed", requestId=request_id, terms=lexical_terms, campsiteIds=lexical_ids, count=len(lexical_ids), ranks=candidates_response["candidates"])

    semantic_ids, evidence_by_campsite, resolved_chunks, embedding_info = await _semantic_candidates(vertex, search_input.description_query, conditions)
    search_call_record = {
        "descriptionQuery": search_input.description_query,
        "lexicalTerms": lexical_terms, "conditions": conditions,
        "embeddingInfo": embedding_info,
        "chunks": resolved_chunks, "lexicalCandidates": candidates_response["candidates"],
    }
    _search_calls_by_request.setdefault(request_id, []).append(search_call_record)

    candidate_ids = _rrf_combine(lexical_ids, semantic_ids)
    if not candidate_ids:
        log("info", "search.no_candidates", requestId=request_id, descriptionQuery=search_input.description_query)
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": candidate_ids, "conditions": conditions})
    passing = [r for r in hydrated["results"] if r["current"] is not None and all(c["passed"] for c in r["conditionChecks"])]
    if not passing:
        log("info", "search.no_passing_candidates", requestId=request_id, descriptionQuery=search_input.description_query, candidateCount=len(candidate_ids))
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    records = [(r["campsiteId"], r["current"]["name"], _evidence_text(evidence_by_campsite.get(r["campsiteId"], []))) for r in passing]
    log("info", "search.evidence_prepared", requestId=request_id, records=records)
    search_call_record["evidenceBeforeRerank"] = [{"campsiteId": cid, "name": name, "evidenceText": text} for cid, name, text in records]
    reranked = await vertex.rerank_documents(search_input.description_query, records)
    scores = {id_: score for id_, _name, score in reranked}
    search_call_record["rerankResults"] = [{"campsiteId": id_, "name": name_, "rerankScore": score} for id_, name_, score in reranked]
    accepted = [r for r in passing if scores.get(r["campsiteId"], 0.0) >= RERANK_MIN_SCORE]
    if not accepted:
        log("info", "search.below_rerank_threshold", requestId=request_id, descriptionQuery=search_input.description_query, candidateCount=len(passing))
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    accepted.sort(key=lambda r: r["campsiteId"])
    if search_input.sort and search_input.sort.field != "relevance":
        accepted = _sort_by_field(accepted, search_input.sort)
    else:
        accepted.sort(key=lambda r: scores.get(r["campsiteId"], 0.0), reverse=True)
    final_ids = [r["campsiteId"] for r in accepted[: search_input.limit]]

    final_hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": final_ids, "conditions": conditions})
    results = _build_results(final_ids, final_hydrated["results"], evidence_by_campsite, scores)
    if not results:
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    log("info", "search.completed", requestId=request_id, descriptionQuery=search_input.description_query, resultCount=len(results))
    return SearchCampsitesOutput(status="ok", applied_conditions=search_input.conditions, results=results, request_id=request_id)


async def _structured_only_search(search_input: SearchCampsitesInput, conditions: list[dict], request_id: str) -> SearchCampsitesOutput:
    log("info", "search.started", requestId=request_id, descriptionQuery="", conditions=conditions)

    candidates_response = await _post("/internal/tools/search-candidates", {"conditions": conditions})
    candidate_ids = [c["campsiteId"] for c in candidates_response["candidates"]]
    if not candidate_ids:
        log("info", "search.no_candidates", requestId=request_id, descriptionQuery="")
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": candidate_ids, "conditions": conditions})
    passing = [r for r in hydrated["results"] if r["current"] is not None and all(c["passed"] for c in r["conditionChecks"])]
    if not passing:
        log("info", "search.no_passing_candidates", requestId=request_id, descriptionQuery="", candidateCount=len(candidate_ids))
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    if search_input.sort and search_input.sort.field != "relevance":
        passing = _sort_by_field(passing, search_input.sort)
    final_ids = [r["campsiteId"] for r in passing[: search_input.limit]]

    final_hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": final_ids, "conditions": conditions})
    results = _build_results(final_ids, final_hydrated["results"], {}, {})
    if not results:
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    log("info", "search.completed", requestId=request_id, descriptionQuery="", resultCount=len(results))
    return SearchCampsitesOutput(status="ok", applied_conditions=search_input.conditions, results=results, request_id=request_id)


def _sort_by_field(rows: list[dict], sort) -> list[dict]:
    key_name = SORT_FIELD_TO_CURRENT_KEY[sort.field]
    with_value = [r for r in rows if r["current"].get(key_name) is not None]
    without_value = [r for r in rows if r["current"].get(key_name) is None]
    with_value.sort(key=lambda r: r["current"][key_name], reverse=sort.direction == "desc")
    return with_value + without_value


def _build_results(ids: list[str], hydrated_rows: list[dict], evidence_by_campsite: dict[str, list[dict]], scores: dict[str, float]) -> list[CampsiteResult]:
    by_id = {r["campsiteId"]: r for r in hydrated_rows}
    results = []
    for campsite_id in ids:
        row = by_id.get(campsite_id)
        if row is None or row["current"] is None or not all(c["passed"] for c in row["conditionChecks"]):
            continue
        current = row["current"]
        results.append(CampsiteResult(
            campsite_id=UUID(campsite_id),
            name=current["name"],
            current=CurrentFacts(
                base_price_vnd=current["basePriceVnd"], max_capacity=current["maxCapacity"],
                facilities=current["facilities"], checked_at=current["checkedAt"],
            ),
            matched_evidence=[
                MatchedEvidence(
                    chunk_id=UUID(chunk["id"]), segment_type=chunk.get("segmentType"),
                    section_key=chunk["sectionKey"], content=chunk["content"], chunk_index=chunk["chunkIndex"],
                )
                for chunk in evidence_by_campsite.get(campsite_id, [])
            ],
            condition_checks=[ConditionCheck(**c) for c in row["conditionChecks"]],
            rerank_score=scores.get(campsite_id, 0.0),
        ))
    return results


def _evidence_text(chunks: list[dict]) -> str:
    return " ".join(chunk["content"] for chunk in chunks)

import re
from uuid import UUID

from app.logging_config import log, request_id_context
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


def _rrf_combine(lexical_ids: list[str], semantic_ids: list[str]) -> list[str]:
    scores: dict[str, float] = {}
    for rank, campsite_id in enumerate(lexical_ids):
        scores[campsite_id] = scores.get(campsite_id, 0.0) + 1.0 / (RRF_K + rank)
    for rank, campsite_id in enumerate(semantic_ids):
        scores[campsite_id] = scores.get(campsite_id, 0.0) + 1.0 / (RRF_K + rank)
    return sorted(scores, key=lambda campsite_id: scores[campsite_id], reverse=True)[:CANDIDATE_LIMIT]


async def _semantic_candidates(vertex: VertexSearch, semantic_query: str) -> tuple[list[str], dict[str, list[dict]]]:
    vector = await vertex.embed_query(semantic_query)
    chunk_hits = await vertex.search_chunks(vector, top_k=SEMANTIC_TOP_K)
    if not chunk_hits:
        return [], {}
    chunk_ids = [chunk_id for chunk_id, _distance in chunk_hits]
    resolved = await _post("/internal/tools/campsite-chunks/resolve", {"ids": chunk_ids})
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
    return campsite_order, evidence_by_campsite


async def hybrid_search(search_input: SearchCampsitesInput, vertex: VertexSearch) -> SearchCampsitesOutput:
    request_id = request_id_context.get() or ""
    lexical_terms = search_input.lexical_terms if search_input.lexical_terms else _fallback_lexical_terms(search_input.q)
    conditions = _condition_dicts(search_input)
    log("info", "search.started", requestId=request_id, query=search_input.q,
        semanticQuery=search_input.semantic_query, conditions=conditions)

    candidates_response = await _post("/internal/tools/search-candidates", {"lexicalTerms": lexical_terms, "conditions": conditions})
    lexical_ids = [c["campsiteId"] for c in candidates_response["candidates"]]
    log("info", "search.lexical_completed", requestId=request_id, terms=lexical_terms, campsiteIds=lexical_ids, count=len(lexical_ids))

    semantic_ids, evidence_by_campsite = await _semantic_candidates(vertex, search_input.semantic_query or search_input.q)

    candidate_ids = _rrf_combine(lexical_ids, semantic_ids)
    if not candidate_ids:
        log("info", "search.no_candidates", requestId=request_id, query=search_input.q)
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": candidate_ids, "conditions": conditions})
    passing = [r for r in hydrated["results"] if r["current"] is not None and all(c["passed"] for c in r["conditionChecks"])]
    if not passing:
        log("info", "search.no_passing_candidates", requestId=request_id, query=search_input.q, candidateCount=len(candidate_ids))
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    records = [(r["campsiteId"], r["current"]["name"], _evidence_text(evidence_by_campsite.get(r["campsiteId"], []))) for r in passing]
    reranked = await vertex.rerank_documents(search_input.q, records)
    scores = dict(reranked)
    accepted = [r for r in passing if scores.get(r["campsiteId"], 0.0) >= RERANK_MIN_SCORE]
    if not accepted:
        log("info", "search.below_rerank_threshold", requestId=request_id, query=search_input.q, candidateCount=len(passing))
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    accepted.sort(key=lambda r: r["campsiteId"])
    if search_input.sort and search_input.sort.field != "relevance":
        key_name = SORT_FIELD_TO_CURRENT_KEY[search_input.sort.field]
        with_value = [r for r in accepted if r["current"].get(key_name) is not None]
        without_value = [r for r in accepted if r["current"].get(key_name) is None]
        with_value.sort(key=lambda r: r["current"][key_name], reverse=search_input.sort.direction == "desc")
        accepted = with_value + without_value
    else:
        accepted.sort(key=lambda r: scores.get(r["campsiteId"], 0.0), reverse=True)
    final_ids = [r["campsiteId"] for r in accepted[: search_input.limit]]

    final_hydrated = await _post("/internal/tools/campsites/hydrate", {"campsiteIds": final_ids, "conditions": conditions})
    final_by_id = {r["campsiteId"]: r for r in final_hydrated["results"]}

    results = []
    for campsite_id in final_ids:
        row = final_by_id.get(campsite_id)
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

    if not results:
        return SearchCampsitesOutput(status="no_matches", applied_conditions=search_input.conditions, request_id=request_id)

    log("info", "search.completed", requestId=request_id, query=search_input.q, resultCount=len(results))
    return SearchCampsitesOutput(status="ok", applied_conditions=search_input.conditions, results=results, request_id=request_id)


def _evidence_text(chunks: list[dict]) -> str:
    return " ".join(chunk["content"] for chunk in chunks)

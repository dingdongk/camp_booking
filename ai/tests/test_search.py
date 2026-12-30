import asyncio
import logging
from unittest.mock import AsyncMock

import httpx
import pytest

from app import search as search_module
from app import tools as tools_module
from app.logging_config import logger
from app.search import hybrid_search
from app.search_schemas import SearchCampsitesInput


@pytest.fixture
def records():
    captured = []

    class Capture(logging.Handler):
        def emit(self, record):
            captured.append(record)

    handler = Capture()
    logger.addHandler(handler)
    yield captured
    logger.removeHandler(handler)


class FakeVertex:
    def __init__(self, query_vector=None, chunk_hits=None, rerank_scores=None):
        self.query_vector = query_vector or [0.1] * 768
        self.chunk_hits = chunk_hits or []
        self.rerank_scores = rerank_scores if rerank_scores is not None else {}
        self.rerank_calls = []
        self.filter_calls = []

    async def embed_query(self, text):
        return self.query_vector, {}

    async def search_chunks(self, vector, top_k, filter=None):
        self.filter_calls.append(filter)
        return self.chunk_hits

    async def rerank_documents(self, query, records):
        self.rerank_calls.append(records)
        return [(id_, title, self.rerank_scores.get(id_, 0.9)) for id_, title, _content in records]


def uid(n: int) -> str:
    return f"{n:08x}-0000-4000-8000-000000000000"


def chunk(id_, campsite_id, content, section_key="description", chunk_index=0, campsite_name="Site"):
    return {
        "id": id_, "campsiteId": campsite_id, "campsiteName": campsite_name, "segmentType": None,
        "sectionKey": section_key, "content": content, "chunkIndex": chunk_index, "embeddingText": content,
    }


def current_facts(name="Site", base_price_vnd=500000, max_capacity=10, facilities=None):
    return {"name": name, "basePriceVnd": base_price_vnd, "maxCapacity": max_capacity, "facilities": facilities or [], "checkedAt": "2026-01-01T00:00:00Z"}


def install_post(monkeypatch, by_path):
    async def fake_post(path, body):
        return by_path[path](body)
    monkeypatch.setattr(search_module, "_post", fake_post)


def test_twenty_duplicate_chunks_for_one_campsite_do_not_become_twenty_rrf_votes(monkeypatch):
    site_1 = uid(1)
    chunks = [chunk(uid(100 + i), site_1, f"content {i}") for i in range(20)]
    vertex = FakeVertex(chunk_hits=[(c["id"], 0.9) for c in chunks])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": chunks},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": site_1, "current": current_facts(), "conditionChecks": []}]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="waterfall"), vertex))
    assert result.status == "ok"
    assert len(result.results) == 1
    assert len(vertex.rerank_calls[0]) == 1


def test_multiple_distinct_sections_are_kept_as_separate_evidence(monkeypatch):
    site_1 = uid(1)
    chunks = [
        chunk(uid(101), site_1, "near a waterfall", section_key="description"),
        chunk(uid(102), site_1, "has toilets", section_key="facilities"),
        chunk(uid(103), site_1, "500000 VND per night", section_key="pricing"),
    ]
    vertex = FakeVertex(chunk_hits=[(c["id"], 0.9) for c in chunks])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": chunks},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": site_1, "current": current_facts(), "conditionChecks": []}]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="waterfall toilets price"), vertex))
    assert {e.section_key for e in result.results[0].matched_evidence} == {"description", "facilities", "pricing"}


def test_evidence_is_never_mixed_across_campsites(monkeypatch):
    site_1, site_2 = uid(1), uid(2)
    chunks = [chunk(uid(101), site_1, "A"), chunk(uid(102), site_2, "B")]
    vertex = FakeVertex(chunk_hits=[(c["id"], 0.9) for c in chunks])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": chunks},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [
            {"campsiteId": site_1, "current": current_facts(name="One"), "conditionChecks": []},
            {"campsiteId": site_2, "current": current_facts(name="Two"), "conditionChecks": []},
        ]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="A B"), vertex))
    by_id = {str(r.campsite_id): r for r in result.results}
    assert [e.content for e in by_id[site_1].matched_evidence] == ["A"]
    assert [e.content for e in by_id[site_2].matched_evidence] == ["B"]


def test_unresolved_or_unindexed_chunk_ids_are_dropped_not_errored(monkeypatch):
    site_1 = uid(1)
    vertex = FakeVertex(chunk_hits=[(uid(999), 0.9), (uid(101), 0.8)])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": [chunk(uid(101), site_1, "ok")]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": site_1, "current": current_facts(), "conditionChecks": []}]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x"), vertex))
    assert result.status == "ok"
    assert len(result.results) == 1


def test_no_candidates_skips_hydrate_and_rerank(monkeypatch):
    vertex = FakeVertex(chunk_hits=[])
    calls = []
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: calls.append("candidates") or {"candidates": []},
        "/internal/tools/campsites/hydrate": lambda body: calls.append("hydrate") or {"results": []},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x"), vertex))
    assert result.status == "no_matches"
    assert "hydrate" not in calls
    assert vertex.rerank_calls == []


def test_candidates_failing_hard_conditions_are_excluded_before_rerank(monkeypatch):
    vertex = FakeVertex(chunk_hits=[("c1", 0.9)])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": [chunk("c1", "site-1", "x")]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [
            {"campsiteId": "site-1", "current": current_facts(), "conditionChecks": [{"field": "base_price_vnd", "op": "lte", "passed": False, "actual": 900000}]},
        ]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x", conditions=[{"field": "base_price_vnd", "op": "lte", "value": 600000}]), vertex))
    assert result.status == "no_matches"
    assert vertex.rerank_calls == []


def test_results_below_rerank_threshold_are_excluded(monkeypatch):
    vertex = FakeVertex(chunk_hits=[("c1", 0.9)], rerank_scores={"site-1": 0.1})
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": [chunk("c1", "site-1", "x")]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": "site-1", "current": current_facts(), "conditionChecks": []}]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x"), vertex))
    assert result.status == "no_matches"


def test_successful_result_assembles_the_full_contract(monkeypatch):
    chunk_id = "11111111-1111-4111-8111-111111111111"
    campsite_id = "22222222-2222-4222-8222-222222222222"
    vertex = FakeVertex(chunk_hits=[(chunk_id, 0.9)], rerank_scores={campsite_id: 0.8})
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": [{"campsiteId": campsite_id, "lexicalRank": 0.5}]},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": [chunk(chunk_id, campsite_id, "near a waterfall")]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [
            {"campsiteId": campsite_id, "current": current_facts(name="K50", facilities=["Toilets"]), "conditionChecks": [{"field": "base_price_vnd", "op": "lte", "passed": True, "actual": 500000}]},
        ]},
    })
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="waterfall", conditions=[{"field": "base_price_vnd", "op": "lte", "value": 600000}]), vertex))
    assert result.status == "ok"
    assert len(result.results) == 1
    found = result.results[0]
    assert str(found.campsite_id) == campsite_id
    assert found.name == "K50"
    assert found.current.base_price_vnd == 500000
    assert found.current.facilities == ["Toilets"]
    assert found.rerank_score == pytest.approx(0.8)
    assert found.condition_checks[0].field == "base_price_vnd"
    assert found.matched_evidence[0].content == "near a waterfall"
    assert result.applied_conditions[0].field == "base_price_vnd"
    assert result.request_id == ""


def test_fallback_lexical_terms_are_english_stopword_filtered():
    assert search_module._fallback_lexical_terms("a camping site near the waterfall") == ["camping", "site", "near", "waterfall"]


def test_build_gcp_filter_maps_each_condition_operator():
    assert search_module._build_gcp_filter([]) is None
    assert search_module._build_gcp_filter([{"field": "province", "op": "eq", "value": "Lam Dong"}]) == {"province": {"$eq": "Lam Dong"}}
    assert search_module._build_gcp_filter([{"field": "province", "op": "in", "values": ["Lam Dong", "Da Lat"]}]) == {"province": {"$in": ["Lam Dong", "Da Lat"]}}
    assert search_module._build_gcp_filter([{"field": "max_capacity", "op": "gte", "value": 4}]) == {"max_capacity": {"$gte": 4}}
    assert search_module._build_gcp_filter([{"field": "base_price_vnd", "op": "between", "min": 100000, "max": 600000}]) == {
        "$and": [{"base_price_vnd": {"$gte": 100000}}, {"base_price_vnd": {"$lte": 600000}}]
    }
    assert search_module._build_gcp_filter([{"field": "facilities", "op": "contains_all", "values": ["Toilets"]}]) == {"facilities": {"$all": ["Toilets"]}}
    assert search_module._build_gcp_filter([{"field": "facilities", "op": "contains_any", "values": ["Wifi"]}]) == {"facilities": {"$in": ["Wifi"]}}
    assert search_module._build_gcp_filter([{"field": "facilities", "op": "contains_none", "values": ["Pets"]}]) == {"$not": {"facilities": {"$in": ["Pets"]}}}
    assert search_module._build_gcp_filter([{"field": "is_verified", "op": "eq", "value": True}]) == {"is_verified": {"$eq": True}}
    assert search_module._build_gcp_filter([
        {"field": "province", "op": "eq", "value": "Lam Dong"},
        {"field": "is_verified", "op": "eq", "value": True},
    ]) == {"$and": [{"province": {"$eq": "Lam Dong"}}, {"is_verified": {"$eq": True}}]}


def test_hybrid_search_passes_built_filter_into_search_chunks(monkeypatch):
    vertex = FakeVertex(chunk_hits=[])
    install_post(monkeypatch, {"/internal/tools/search-candidates": lambda body: {"candidates": []}})
    conditions = [{"field": "base_price_vnd", "op": "lte", "value": 600000}]
    asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x", conditions=conditions), vertex))
    assert vertex.filter_calls == [{"base_price_vnd": {"$lte": 600000}}]


def test_hybrid_search_passes_no_filter_when_there_are_no_conditions(monkeypatch):
    vertex = FakeVertex(chunk_hits=[])
    install_post(monkeypatch, {"/internal/tools/search-candidates": lambda body: {"candidates": []}})
    asyncio.run(hybrid_search(SearchCampsitesInput(description_query="x"), vertex))
    assert vertex.filter_calls == [None]


def test_lexical_step_is_logged_with_terms_and_count(monkeypatch, records):
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": [{"campsiteId": uid(1), "lexicalRank": 0.5}]},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": []},
        "/internal/tools/campsites/hydrate": lambda body: {"results": []},
    })
    vertex = FakeVertex(chunk_hits=[])
    asyncio.run(hybrid_search(SearchCampsitesInput(description_query="camping near a waterfall"), vertex))
    lexical_logs = [r for r in records if r.getMessage() == "search.lexical_completed"]
    assert len(lexical_logs) == 1
    assert lexical_logs[0].fields["terms"] == ["camping", "near", "waterfall"]
    assert lexical_logs[0].fields["campsiteIds"] == [uid(1)]
    assert lexical_logs[0].fields["count"] == 1


def test_post_logs_request_completed_with_path_and_status(monkeypatch, records):
    def handler(request):
        return httpx.Response(200, json={"ok": True})
    monkeypatch.setattr(tools_module, "_client", httpx.AsyncClient(base_url="https://backend.example", transport=httpx.MockTransport(handler)))
    result = asyncio.run(search_module._post("/internal/tools/search-candidates", {"a": 1}))
    assert result == {"ok": True}
    completed = [r for r in records if r.getMessage() == "backend.request_completed"]
    assert len(completed) == 1
    assert completed[0].fields["path"] == "/internal/tools/search-candidates"
    assert completed[0].fields["status"] == 200


def test_post_logs_request_failed_with_path_and_status(monkeypatch, records):
    def handler(request):
        return httpx.Response(503, json={"error": "down"})
    monkeypatch.setattr(tools_module, "_client", httpx.AsyncClient(base_url="https://backend.example", transport=httpx.MockTransport(handler)))
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(search_module._post("/internal/tools/campsites/hydrate", {}))
    failed = [r for r in records if r.getMessage() == "backend.request_failed"]
    assert len(failed) == 1
    assert failed[0].fields["path"] == "/internal/tools/campsites/hydrate"
    assert failed[0].fields["status"] == 503


def test_search_started_is_logged_with_conditions(monkeypatch, records):
    site_1 = uid(1)
    vertex = FakeVertex(chunk_hits=[])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
    })
    conditions = [{"field": "base_price_vnd", "op": "lte", "value": 600000}]
    asyncio.run(hybrid_search(SearchCampsitesInput(description_query="camping near a waterfall", conditions=conditions), vertex))
    started = [r for r in records if r.getMessage() == "search.started"]
    assert len(started) == 1
    assert started[0].fields["descriptionQuery"] == "camping near a waterfall"
    assert started[0].fields["conditions"] == conditions


def test_semantic_step_is_logged_with_campsite_ids(monkeypatch, records):
    site_1 = uid(1)
    chunks = [chunk(uid(101), site_1, "near a waterfall")]
    vertex = FakeVertex(chunk_hits=[(c["id"], 0.9) for c in chunks])
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": chunks},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": site_1, "current": current_facts(), "conditionChecks": []}]},
    })
    asyncio.run(hybrid_search(SearchCampsitesInput(description_query="waterfall"), vertex))
    semantic_logs = [r for r in records if r.getMessage() == "search.semantic_completed"]
    assert len(semantic_logs) == 1
    assert semantic_logs[0].fields["campsiteIds"] == [site_1]
    assert semantic_logs[0].fields["count"] == 1


def test_sort_by_price_overrides_rerank_order_but_relevance_gate_still_applies(monkeypatch):
    cheap_irrelevant = uid(1)
    expensive_relevant = uid(2)
    mid_relevant = uid(3)
    chunk_cheap = uid(101)
    chunk_expensive = uid(102)
    chunk_mid = uid(103)
    vertex = FakeVertex(
        chunk_hits=[(chunk_cheap, 0.9), (chunk_expensive, 0.8), (chunk_mid, 0.7)],
        rerank_scores={cheap_irrelevant: 0.1, expensive_relevant: 0.9, mid_relevant: 0.6},
    )
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": []},
        "/internal/tools/campsite-chunks/resolve": lambda body: {"chunks": [
            chunk(chunk_cheap, cheap_irrelevant, "x"), chunk(chunk_expensive, expensive_relevant, "waterfall"), chunk(chunk_mid, mid_relevant, "waterfall"),
        ]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [
            {"campsiteId": cheap_irrelevant, "current": current_facts(name="Cheap", base_price_vnd=100000), "conditionChecks": []},
            {"campsiteId": expensive_relevant, "current": current_facts(name="Expensive", base_price_vnd=900000), "conditionChecks": []},
            {"campsiteId": mid_relevant, "current": current_facts(name="Mid", base_price_vnd=500000), "conditionChecks": []},
        ]},
    })
    search_input = SearchCampsitesInput(description_query="waterfall", sort={"field": "base_price_vnd", "direction": "asc"})
    result = asyncio.run(hybrid_search(search_input, vertex))
    ids = [str(r.campsite_id) for r in result.results]
    assert cheap_irrelevant not in ids
    assert ids == [mid_relevant, expensive_relevant]


def test_empty_description_query_skips_lexical_fallback_and_semantic_rerank(monkeypatch):
    site_1 = uid(1)
    vertex = FakeVertex()
    captured_bodies = []
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: captured_bodies.append(body) or {"candidates": [{"campsiteId": site_1, "lexicalRank": None}]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [{"campsiteId": site_1, "current": current_facts(), "conditionChecks": []}]},
    })
    conditions = [{"field": "province", "op": "eq", "value": "Ninh Binh"}]
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="", conditions=conditions), vertex))
    assert result.status == "ok"
    assert len(result.results) == 1
    assert "lexicalTerms" not in captured_bodies[0]
    assert vertex.filter_calls == []
    assert vertex.rerank_calls == []


def test_empty_description_query_still_orders_by_sort(monkeypatch):
    cheap, expensive = uid(1), uid(2)
    vertex = FakeVertex()
    install_post(monkeypatch, {
        "/internal/tools/search-candidates": lambda body: {"candidates": [
            {"campsiteId": expensive, "lexicalRank": None}, {"campsiteId": cheap, "lexicalRank": None},
        ]},
        "/internal/tools/campsites/hydrate": lambda body: {"results": [
            {"campsiteId": expensive, "current": current_facts(name="Expensive", base_price_vnd=900000), "conditionChecks": []},
            {"campsiteId": cheap, "current": current_facts(name="Cheap", base_price_vnd=100000), "conditionChecks": []},
        ]},
    })
    search_input = SearchCampsitesInput(description_query="", sort={"field": "base_price_vnd", "direction": "asc"})
    result = asyncio.run(hybrid_search(search_input, vertex))
    ids = [str(r.campsite_id) for r in result.results]
    assert ids == [cheap, expensive]


def test_description_query_whitespace_only_is_treated_as_empty(monkeypatch):
    vertex = FakeVertex()
    install_post(monkeypatch, {"/internal/tools/search-candidates": lambda body: {"candidates": []}})
    result = asyncio.run(hybrid_search(SearchCampsitesInput(description_query="   "), vertex))
    assert result.status == "no_matches"
    assert vertex.filter_calls == []

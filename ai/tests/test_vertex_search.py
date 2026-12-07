"""Unit tests for the Vertex AI SDK adapter: WP22 embedding/vector writes and WP23 chunk
search + reranking."""

import asyncio
import logging
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from google.api_core.exceptions import AlreadyExists, NotFound
from google.cloud import aiplatform_v1, discoveryengine_v1, vectorsearch_v1
from google.protobuf.json_format import ParseDict

from app.config import RankingConfig, VertexConfig
from app.logging_config import logger
from app.vertex_search import VertexSearch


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


def prediction_response(vector, token_count=12, truncated=False):
    return aiplatform_v1.PredictResponse.wrap(ParseDict({
        "predictions": [{"embeddings": {"values": vector, "statistics": {"token_count": token_count, "truncated": truncated}}}],
    }, aiplatform_v1.PredictResponse.pb()()))


def service(*, vector=None, token_count=12, truncated=False, search=None, rank=None):
    vector = vector if vector is not None else [0.25] * 768
    prediction = SimpleNamespace(predict=AsyncMock(return_value=prediction_response(vector, token_count, truncated)))
    objects = SimpleNamespace(
        update_data_object=AsyncMock(),
        create_data_object=AsyncMock(),
        delete_data_object=AsyncMock(),
        get_data_object=AsyncMock(),
    )
    config = VertexConfig(project="project", location="us-central1", collection_id="campsites")
    ranking_config = RankingConfig(project="project")
    search = search or SimpleNamespace(search_data_objects=AsyncMock())
    rank = rank or SimpleNamespace(rank=AsyncMock())
    return VertexSearch(config, ranking_config, prediction=prediction, objects=objects, search=search, rank=rank)


def test_embed_returns_vector_and_statistics_from_api():
    search = service(token_count=42, truncated=True)
    vector, token_count, truncated = asyncio.run(search.embed_text_with_meta("Pine Hill overview"))
    assert len(vector) == 768
    assert token_count == 42
    assert truncated is True


def test_embed_uses_retrieval_document_task_and_requested_dimensions():
    search = service()
    asyncio.run(search.embed_text_with_meta("text"))
    request = search.prediction.predict.call_args.kwargs["request"]
    assert request.instances[0]["task_type"] == "RETRIEVAL_DOCUMENT"
    assert request.parameters["outputDimensionality"] == 768


def test_embed_auto_truncate_flag_is_forwarded():
    search = service()
    asyncio.run(search.embed_text_with_meta("text", auto_truncate=False))
    request = search.prediction.predict.call_args.kwargs["request"]
    assert request.parameters["autoTruncate"] is False


def test_embed_rejects_wrong_dimension_count():
    search = service(vector=[0.1] * 10)
    with pytest.raises(ValueError, match="invalid dimensions"):
        asyncio.run(search.embed_text_with_meta("text"))


def test_embed_rejects_non_finite_values():
    search = service()
    with patch("app.vertex_search.MessageToDict", return_value={"predictions": [{"embeddings": {"values": [float("nan")] * 768}}]}):
        with pytest.raises(ValueError, match="invalid dimensions"):
            asyncio.run(search.embed_text_with_meta("text"))


def test_embed_missing_statistics_are_null_not_estimated():
    search = service()
    search.prediction.predict = AsyncMock(return_value=aiplatform_v1.PredictResponse.wrap(ParseDict({
        "predictions": [{"embeddings": {"values": [0.1] * 768}}],
    }, aiplatform_v1.PredictResponse.pb()())))
    _, token_count, truncated = asyncio.run(search.embed_text_with_meta("text"))
    assert token_count is None
    assert truncated is None


def test_upsert_vector_only_writes_no_data_payload():
    search = service()
    asyncio.run(search.upsert_vector_only("chunk-id", [0.5] * 768))
    updated = search.objects.update_data_object.call_args.kwargs["request"]
    assert updated.data_object.name.endswith("/dataObjects/chunk-id")
    assert not updated.data_object.data
    assert list(updated.data_object.vectors["embedding"].dense.values) == [0.5] * 768
    assert list(updated.update_mask.paths) == ["vectors"]


def test_upsert_vector_only_creates_when_update_reports_not_found():
    search = service()
    search.objects.update_data_object.side_effect = NotFound("missing")
    asyncio.run(search.upsert_vector_only("chunk-id", [0.5] * 768))
    created = search.objects.create_data_object.call_args.kwargs["request"]
    assert created.data_object_id == "chunk-id"
    assert not created.data_object.data


def test_upsert_vector_only_falls_back_to_update_on_create_race():
    search = service()
    search.objects.update_data_object.side_effect = [NotFound("missing"), None]
    search.objects.create_data_object.side_effect = AlreadyExists("race")
    asyncio.run(search.upsert_vector_only("chunk-id", [0.5] * 768))
    assert search.objects.update_data_object.call_count == 2


def test_delete_vector_is_idempotent_on_not_found():
    search = service()
    search.objects.delete_data_object.side_effect = NotFound("missing")
    asyncio.run(search.delete_vector("chunk-id"))


class FakePager:
    def __init__(self, results):
        self._results = results

    def __aiter__(self):
        return self._gen()

    async def _gen(self):
        for result in self._results:
            yield result


def test_embed_query_uses_retrieval_query_task_and_auto_truncate_true():
    search = service()
    vector = asyncio.run(search.embed_query("waterfall camping"))
    assert len(vector) == 768
    request = search.prediction.predict.call_args.kwargs["request"]
    assert request.instances[0]["task_type"] == "RETRIEVAL_QUERY"
    assert request.parameters["autoTruncate"] is True


def test_embed_query_logs_completion(records):
    search = service(token_count=7, truncated=False)
    asyncio.run(search.embed_query("waterfall camping"))
    completed = [r for r in records if r.getMessage() == "embedding.query_completed"]
    assert len(completed) == 1
    assert completed[0].fields["inputTokenCount"] == 7
    assert completed[0].fields["truncated"] is False


def test_search_chunks_returns_chunk_id_and_distance_best_first():
    results = [
        vectorsearch_v1.SearchResult(data_object=vectorsearch_v1.DataObject(name="projects/p/locations/l/collections/c/dataObjects/chunk-1"), distance=0.9),
        vectorsearch_v1.SearchResult(data_object=vectorsearch_v1.DataObject(name="projects/p/locations/l/collections/c/dataObjects/chunk-2"), distance=0.4),
    ]
    search_client = SimpleNamespace(search_data_objects=AsyncMock(return_value=FakePager(results)))
    search = service(search=search_client)
    found = asyncio.run(search.search_chunks([0.1] * 768, top_k=5))
    assert found == [("chunk-1", 0.9), ("chunk-2", 0.4)]
    request = search.search.search_data_objects.call_args.kwargs["request"]
    assert request.vector_search.search_field == "embedding"
    assert request.vector_search.top_k == 5
    assert list(request.vector_search.vector.values) == pytest.approx([0.1] * 768)


def test_rerank_documents_returns_id_and_score_sorted_by_the_api():
    rank_client = SimpleNamespace(rank=AsyncMock(return_value=discoveryengine_v1.RankResponse(records=[
        discoveryengine_v1.RankingRecord(id="c1", score=0.9),
        discoveryengine_v1.RankingRecord(id="c2", score=0.5),
    ])))
    search = service(rank=rank_client)
    found = asyncio.run(search.rerank_documents("waterfall", [("c1", "Site A", "near a waterfall"), ("c2", "Site B", "lakeside")]))
    assert [id_ for id_, _ in found] == ["c1", "c2"]
    assert [score for _, score in found] == pytest.approx([0.9, 0.5])
    request = search.rank.rank.call_args.kwargs["request"]
    assert request.query == "waterfall"
    assert request.ranking_config == "projects/project/locations/global/rankingConfigs/default_ranking_config"
    assert [r.id for r in request.records] == ["c1", "c2"]
    assert [r.content for r in request.records] == ["near a waterfall", "lakeside"]

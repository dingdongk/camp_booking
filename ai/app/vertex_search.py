"""Official Google SDK adapter: embeddings, vector-only writes (WP22), and chunk
vector search + Vertex AI Ranking API reranking (WP23).

The collection must already exist with a 768-dimensional dense field named `embedding`. This
module never provisions resources and never writes a `data` payload (the chunk's content/mapping
live in PostgreSQL - see wp22-ai-segmented-campsite-indexing.md).
"""

import math

from google.api_core.exceptions import AlreadyExists, NotFound
from google.cloud import aiplatform_v1, discoveryengine_v1, vectorsearch_v1
from google.protobuf.json_format import MessageToDict, ParseDict

from app.config import RankingConfig, VertexConfig, get_ranking_config, get_vertex_config
from app.logging_config import log, request_id_context


class VertexSearch:
    def __init__(self, config: VertexConfig, ranking_config: RankingConfig, *, prediction=None, objects=None, search=None, rank=None):
        self.config = config
        self.ranking_config = ranking_config
        self.prediction = prediction or aiplatform_v1.PredictionServiceAsyncClient(
            client_options={"api_endpoint": f"{config.location}-aiplatform.googleapis.com"})
        self.objects = objects or vectorsearch_v1.DataObjectServiceAsyncClient()
        self.search = search or vectorsearch_v1.DataObjectSearchServiceAsyncClient()
        self.rank = rank or discoveryengine_v1.RankServiceAsyncClient()

    async def embed_text_with_meta(self, text: str, *, auto_truncate: bool = True) -> tuple[list[float], int | None, bool | None]:
        """Embeds one document chunk; returns (vector, input token count, truncated) from the API."""
        request = aiplatform_v1.PredictRequest.wrap(ParseDict({
            "endpoint": f"projects/{self.config.project}/locations/{self.config.location}/publishers/google/models/{self.config.embedding_model}",
            "instances": [{"content": text, "task_type": "RETRIEVAL_DOCUMENT"}],
            "parameters": {"autoTruncate": auto_truncate, "outputDimensionality": self.config.dimensions},
        }, aiplatform_v1.PredictRequest.pb()()))
        response = await self.prediction.predict(request=request, retry=None, timeout=10)
        embedding = MessageToDict(aiplatform_v1.PredictResponse.pb(response))["predictions"][0]["embeddings"]
        values = embedding["values"]
        if len(values) != self.config.dimensions or any(not math.isfinite(v) for v in values):
            raise ValueError("Embedding response has invalid dimensions or values.")
        statistics = embedding.get("statistics", {})
        token_count = statistics.get("token_count")
        truncated = statistics.get("truncated")
        log("info", "embedding.completed", requestId=request_id_context.get(),
            model=self.config.embedding_model, taskType="RETRIEVAL_DOCUMENT",
            inputTokenCount=token_count, truncated=truncated, dimensions=len(values))
        return values, token_count, truncated

    async def embed_texts_with_meta(self, texts: list[str], *, auto_truncate: bool = True) -> list[tuple[list[float], int | None, bool | None]]:
        """Embeds multiple chunks in one Prediction API call; returns per-text results in the same order."""
        request = aiplatform_v1.PredictRequest.wrap(ParseDict({
            "endpoint": f"projects/{self.config.project}/locations/{self.config.location}/publishers/google/models/{self.config.embedding_model}",
            "instances": [{"content": text, "task_type": "RETRIEVAL_DOCUMENT"} for text in texts],
            "parameters": {"autoTruncate": auto_truncate, "outputDimensionality": self.config.dimensions},
        }, aiplatform_v1.PredictRequest.pb()()))
        response = await self.prediction.predict(request=request, retry=None, timeout=10)
        predictions = MessageToDict(aiplatform_v1.PredictResponse.pb(response))["predictions"]
        results = []
        for embedding in (p["embeddings"] for p in predictions):
            values = embedding["values"]
            if len(values) != self.config.dimensions or any(not math.isfinite(v) for v in values):
                raise ValueError("Embedding response has invalid dimensions or values.")
            statistics = embedding.get("statistics", {})
            results.append((values, statistics.get("token_count"), statistics.get("truncated")))
        log("info", "embedding.batch_completed", requestId=request_id_context.get(),
            model=self.config.embedding_model, taskType="RETRIEVAL_DOCUMENT", count=len(results))
        return results

    async def embed_query(self, text: str) -> list[float]:
        """Embeds one user query for retrieval; RETRIEVAL_QUERY task type, auto_truncate=True
        (queries are short, unlike the long document chunks embedded with auto_truncate=False)."""
        results = await self._embed([text], task_type="RETRIEVAL_QUERY", auto_truncate=True)
        values, token_count, truncated = results[0]
        log("info", "embedding.query_completed", requestId=request_id_context.get(),
            model=self.config.embedding_model, inputTokenCount=token_count, truncated=truncated)
        return values

    async def _embed(self, texts: list[str], *, task_type: str, auto_truncate: bool) -> list[tuple[list[float], int | None, bool | None]]:
        request = aiplatform_v1.PredictRequest.wrap(ParseDict({
            "endpoint": f"projects/{self.config.project}/locations/{self.config.location}/publishers/google/models/{self.config.embedding_model}",
            "instances": [{"content": text, "task_type": task_type} for text in texts],
            "parameters": {"autoTruncate": auto_truncate, "outputDimensionality": self.config.dimensions},
        }, aiplatform_v1.PredictRequest.pb()()))
        response = await self.prediction.predict(request=request, retry=None, timeout=10)
        predictions = MessageToDict(aiplatform_v1.PredictResponse.pb(response))["predictions"]
        results = []
        for embedding in (p["embeddings"] for p in predictions):
            values = embedding["values"]
            if len(values) != self.config.dimensions or any(not math.isfinite(v) for v in values):
                raise ValueError("Embedding response has invalid dimensions or values.")
            statistics = embedding.get("statistics", {})
            results.append((values, statistics.get("token_count"), statistics.get("truncated")))
        return results

    async def search_chunks(self, vector: list[float], top_k: int) -> list[tuple[str, float]]:
        """Nearest-neighbor search over chunk vectors; returns (chunk_id, distance) best-first, in
        the order the API already ranks them. `distance` is whatever metric the index uses (not
        necessarily "higher is better"), so callers needing a direction-agnostic score should use
        rank position (as WP23's RRF step does), not the raw value."""
        response = await self.search.search_data_objects(request=vectorsearch_v1.SearchDataObjectsRequest(
            parent=self.config.collection,
            vector_search=vectorsearch_v1.VectorSearch(
                vector={"values": vector}, search_field=self.config.vector_field, top_k=top_k,
            ),
        ), retry=None, timeout=10)
        results = [
            (result.data_object.name.rsplit("/dataObjects/", 1)[-1], result.distance)
            async for result in response
        ]
        log("info", "search.chunks_completed", requestId=request_id_context.get(), count=len(results), topK=top_k)
        return results

    async def rerank_documents(self, query: str, records: list[tuple[str, str, str]]) -> list[tuple[str, float]]:
        """Reranks (id, title, content) records against `query` via the Vertex AI Ranking API.
        Returns (id, score) sorted by descending score, per the API's documented response order."""
        response = await self.rank.rank(request=discoveryengine_v1.RankRequest(
            ranking_config=self.ranking_config.ranking_config,
            model=self.ranking_config.model,
            query=query,
            records=[discoveryengine_v1.RankingRecord(id=id_, title=title, content=content) for id_, title, content in records],
        ), retry=None, timeout=10)
        log("info", "rerank.completed", requestId=request_id_context.get(), model=self.ranking_config.model, count=len(response.records))
        return [(record.id, record.score) for record in response.records]

    async def check_vector_exists(self, chunk_id: str) -> bool:
        try:
            await self.objects.get_data_object(name=f"{self.config.collection}/dataObjects/{chunk_id}")
            return True
        except NotFound:
            return False

    async def upsert_vector_only(self, chunk_id: str, vector: list[float]) -> None:
        """Writes a chunk's vector with no `data` payload - the collection only ever stores id+vector."""
        obj = vectorsearch_v1.DataObject(
            name=f"{self.config.collection}/dataObjects/{chunk_id}",
            vectors={self.config.vector_field: {"dense": {"values": vector}}},
        )
        try:
            await self.objects.update_data_object(request=vectorsearch_v1.UpdateDataObjectRequest(
                data_object=obj, update_mask={"paths": ["vectors"]}), retry=None, timeout=10)
        except NotFound:
            try:
                await self.objects.create_data_object(request=vectorsearch_v1.CreateDataObjectRequest(
                    parent=self.config.collection, data_object_id=chunk_id,
                    data_object=vectorsearch_v1.DataObject(vectors=obj.vectors)), retry=None, timeout=10)
            except AlreadyExists:
                await self.objects.update_data_object(request=vectorsearch_v1.UpdateDataObjectRequest(
                    data_object=obj, update_mask={"paths": ["vectors"]}), retry=None, timeout=10)

    async def delete_vector(self, chunk_id: str) -> None:
        try:
            await self.objects.delete_data_object(request=vectorsearch_v1.DeleteDataObjectRequest(
                name=f"{self.config.collection}/dataObjects/{chunk_id}"), retry=None, timeout=10)
        except NotFound:
            pass

    async def close(self) -> None:
        for client in (self.prediction, self.objects, self.search, self.rank):
            await client.transport.close()


_service: VertexSearch | None = None


async def get_vertex_search() -> VertexSearch:
    global _service
    if _service is None:
        _service = VertexSearch(get_vertex_config(), get_ranking_config())
    return _service


async def close_vertex_search() -> None:
    global _service
    if _service is not None:
        service, _service = _service, None
        await service.close()

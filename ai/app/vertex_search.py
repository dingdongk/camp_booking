import math

from google.api_core.exceptions import AlreadyExists, NotFound
from google.cloud import aiplatform_v1, discoveryengine_v1, vectorsearch_v1
from google.protobuf.json_format import MessageToDict, ParseDict
from google.protobuf.struct_pb2 import Struct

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
        total_tokens = sum(token_count or 0 for _, token_count, _ in results)
        truncated_count = sum(1 for _, _, truncated in results if truncated)
        log("info", "embedding.batch_completed", requestId=request_id_context.get(),
            model=self.config.embedding_model, taskType="RETRIEVAL_DOCUMENT", count=len(results),
            totalTokens=total_tokens, truncatedCount=truncated_count)
        return results

    async def embed_query(self, text: str) -> tuple[list[float], dict]:
        results = await self._embed([text], task_type="RETRIEVAL_QUERY", auto_truncate=True)
        values, token_count, truncated = results[0]
        log("info", "embedding.query_completed", requestId=request_id_context.get(),
            model=self.config.embedding_model, inputTokenCount=token_count, truncated=truncated)
        return values, {"model": self.config.embedding_model, "inputTokenCount": token_count, "truncated": truncated}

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

    async def search_chunks(self, vector: list[float], top_k: int, *, filter: dict | None = None) -> list[tuple[str, float]]:
        vector_search_kwargs = {
            "vector": {"values": vector}, "search_field": self.config.vector_field, "top_k": top_k,
            "distance_metric": vectorsearch_v1.DistanceMetric.COSINE_DISTANCE,
        }
        if filter:
            vector_search_kwargs["filter"] = filter
        response = await self.search.search_data_objects(request=vectorsearch_v1.SearchDataObjectsRequest(
            parent=self.config.collection,
            vector_search=vectorsearch_v1.VectorSearch(**vector_search_kwargs),
        ), retry=None, timeout=10)
        results = [
            (result.data_object.name.rsplit("/dataObjects/", 1)[-1], result.distance)
            async for result in response
        ]
        log("info", "search.chunks_completed", requestId=request_id_context.get(), count=len(results), topK=top_k, chunks=results)
        return results

    async def rerank_documents(self, query: str, records: list[tuple[str, str, str]]) -> list[tuple[str, str, float]]:
        response = await self.rank.rank(request=discoveryengine_v1.RankRequest(
            ranking_config=self.ranking_config.ranking_config,
            model=self.ranking_config.model,
            query=query,
            records=[discoveryengine_v1.RankingRecord(id=id_, title=title, content=content) for id_, title, content in records],
        ), retry=None, timeout=10)
        title_by_id = {id_: title for id_, title, _ in records}
        log("info", "rerank.completed", requestId=request_id_context.get(), model=self.ranking_config.model, count=len(response.records),
            scores=[(r.id, title_by_id.get(r.id, ""), r.score) for r in response.records])
        return [(record.id, title_by_id.get(record.id, ""), record.score) for record in response.records]

    async def check_vector_exists(self, chunk_id: str) -> bool:
        try:
            await self.objects.get_data_object(name=f"{self.config.collection}/dataObjects/{chunk_id}")
            return True
        except NotFound:
            return False

    async def upsert_vector_only(self, chunk_id: str, vector: list[float]) -> None:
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

    async def upsert_metadata(self, chunk_id: str, data: dict) -> None:
        struct = Struct()
        struct.update(data)
        obj = vectorsearch_v1.DataObject(name=f"{self.config.collection}/dataObjects/{chunk_id}", data=struct)
        await self.objects.update_data_object(request=vectorsearch_v1.UpdateDataObjectRequest(
            data_object=obj, update_mask={"paths": ["data"]}), retry=None, timeout=10)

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

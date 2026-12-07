import hmac
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, StringConstraints

from app.config import get_ai_service_token
from app.logging_config import RequestLoggingMiddleware, log, request_id_context
from app.runner import run_chat
from app.schemas import ChatRequest, ChatResponse
from app.search import hybrid_search
from app.search_schemas import SearchCampsitesInput, SearchCampsitesOutput
from app.vertex_search import close_vertex_search, get_vertex_search


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_vertex_search()


app = FastAPI(title="VietCamp AI service", lifespan=lifespan)
app.add_middleware(RequestLoggingMiddleware)

bearer = HTTPBearer(auto_error=False)


def require_backend_token(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    expected = get_ai_service_token()
    if not expected or credentials is None or not hmac.compare_digest(
        credentials.credentials.encode(), expected.encode(),
    ):
        raise HTTPException(status_code=401, detail="Backend authentication failed.")


HashStr = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


class ChunkItem(BaseModel):
    id: UUID
    segment_type: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)] | None = None
    section_key: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    chunk_index: int = Field(ge=0)
    content: Annotated[str, StringConstraints(min_length=1)]
    embedding_text: Annotated[str, StringConstraints(min_length=1)]
    embedding_input_hash: HashStr


class IndexCampsiteChunks(BaseModel):
    campsite_id: UUID
    chunks: list[ChunkItem]


class CheckChunksStatus(BaseModel):
    ids: list[UUID]


@app.post(
    "/internal/index/campsite-chunks",
    dependencies=[Depends(require_backend_token)],
    tags=["Chunk indexing"],
    summary="Embed and vector-index the given campsite chunks",
    description="WP22: embeds `embedding_text` per chunk (RETRIEVAL_DOCUMENT, autoTruncate=false) "
                "and writes a vector-only data object (no `data` payload - content/mapping stay in "
                "PostgreSQL). Per-chunk failures do not fail the whole batch; check `indexed` on "
                "each result.",
    responses={401: {"description": "Missing or incorrect AI_SERVICE_TOKEN"},
               503: {"description": "Vertex configuration/service unavailable"}},
)
async def index_campsite_chunks(body: IndexCampsiteChunks):
    try:
        service = await get_vertex_search()
    except Exception as error:
        log("error", "index.unavailable", requestId=request_id_context.get(),
            campsiteId=str(body.campsite_id), errorCode="vertex_config_invalid", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite chunk indexing is unavailable.") from None

    try:
        embeddings = await service.embed_texts_with_meta([chunk.embedding_text for chunk in body.chunks], auto_truncate=False)
    except Exception as error:
        log("error", "index.batch_embed.failed", requestId=request_id_context.get(),
            campsiteId=str(body.campsite_id), errorCode="vertex_index_unavailable", errorType=type(error).__name__)
        return {"results": [
            {"id": str(chunk.id), "hash": chunk.embedding_input_hash, "indexed": False, "error": "embedding_failed"}
            for chunk in body.chunks
        ]}

    results = []
    for chunk, (vector, token_count, truncated) in zip(body.chunks, embeddings):
        try:
            await service.upsert_vector_only(str(chunk.id), vector)
            results.append({
                "id": str(chunk.id), "hash": chunk.embedding_input_hash, "indexed": True,
                "tokenCount": token_count, "truncated": truncated,
            })
        except Exception as error:
            log("error", "index.chunk.failed", requestId=request_id_context.get(),
                campsiteId=str(body.campsite_id), chunkId=str(chunk.id),
                errorCode="vertex_index_unavailable", errorType=type(error).__name__)
            results.append({"id": str(chunk.id), "hash": chunk.embedding_input_hash, "indexed": False, "error": "embedding_failed"})
    return {"results": results}


@app.post(
    "/internal/index/campsite-chunks/status",
    dependencies=[Depends(require_backend_token)],
    tags=["Chunk indexing"],
    summary="Check which chunk vectors actually exist on Vector Search",
)
async def check_campsite_chunks_status(body: CheckChunksStatus):
    try:
        service = await get_vertex_search()
    except Exception as error:
        log("error", "index.unavailable", requestId=request_id_context.get(),
            errorCode="vertex_config_invalid", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite chunk indexing is unavailable.") from None
    results = [{"id": str(chunk_id), "exists": await service.check_vector_exists(str(chunk_id))} for chunk_id in body.ids]
    return {"results": results}


@app.delete(
    "/internal/index/campsite-chunks/{chunk_id}",
    dependencies=[Depends(require_backend_token)],
    tags=["Chunk indexing"],
    summary="Delete one chunk's vector (idempotent)",
)
async def delete_campsite_chunk(chunk_id: UUID):
    try:
        service = await get_vertex_search()
        await service.delete_vector(str(chunk_id))
    except Exception as error:
        log("error", "index.delete.failed", requestId=request_id_context.get(),
            chunkId=str(chunk_id), errorCode="vertex_index_unavailable", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite chunk indexing is unavailable.") from None
    return {"ok": True}


@app.post(
    "/internal/search/campsites",
    dependencies=[Depends(require_backend_token)],
    tags=["Hybrid search"],
    summary="WP23: structured hybrid campsite search, no LLM involved",
    response_model=SearchCampsitesOutput,
    responses={401: {"description": "Missing or incorrect AI_SERVICE_TOKEN"},
               503: {"description": "Dependency (backend or Vertex AI) unavailable"}},
)
async def search_campsites_endpoint(body: SearchCampsitesInput):
    try:
        vertex = await get_vertex_search()
        return await hybrid_search(body, vertex)
    except Exception as error:
        log("error", "search.unavailable", requestId=request_id_context.get(),
            errorCode="search_unavailable", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite search is unavailable.") from None


@app.post(
    "/internal/chat",
    dependencies=[Depends(require_backend_token)],
    tags=["Hybrid search"],
    summary="WP23: ADK agent chat turn backed by hybrid campsite search",
    response_model=ChatResponse,
    responses={401: {"description": "Missing or incorrect AI_SERVICE_TOKEN"},
               503: {"description": "The ADK agent or a dependency is unavailable"}},
)
async def chat_endpoint(body: ChatRequest):
    try:
        result = await run_chat(body.user_id, [turn.model_dump() for turn in body.history], body.message)
    except Exception as error:
        log("error", "chat.unavailable", requestId=request_id_context.get(),
            errorCode="chat_unavailable", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="The chat agent is unavailable.") from None
    return ChatResponse(**result)


@app.get("/health")
def health() -> dict:
    return {"ok": True}

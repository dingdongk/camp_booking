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
from app.vertex_search import close_vertex_search, get_vertex_search


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_vertex_search()


app = FastAPI(title="VietCamp AI service", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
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


class CampsiteMetadata(BaseModel):
    campsite_id: UUID
    chunk_ids: list[UUID]
    metadata: dict


@app.post("/internal/index/campsite-chunks", dependencies=[Depends(require_backend_token)])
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
        if truncated:
            log("warn", "index.chunk.truncated", requestId=request_id_context.get(),
                campsiteId=str(body.campsite_id), chunkId=str(chunk.id), tokenCount=token_count)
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

    indexed = sum(1 for r in results if r["indexed"])
    total_tokens = sum(r.get("tokenCount") or 0 for r in results)
    truncated_ids = [r["id"] for r in results if r.get("truncated")]
    log("info", "index.batch.completed", requestId=request_id_context.get(),
        campsiteId=str(body.campsite_id), chunkCount=len(results), indexed=indexed,
        failed=len(results) - indexed, totalTokens=total_tokens, truncatedChunkIds=truncated_ids)
    return {"results": results}


@app.post("/internal/index/campsite-chunks/status", dependencies=[Depends(require_backend_token)])
async def check_campsite_chunks_status(body: CheckChunksStatus):
    try:
        service = await get_vertex_search()
    except Exception as error:
        log("error", "index.unavailable", requestId=request_id_context.get(),
            errorCode="vertex_config_invalid", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite chunk indexing is unavailable.") from None
    results = [{"id": str(chunk_id), "exists": await service.check_vector_exists(str(chunk_id))} for chunk_id in body.ids]
    return {"results": results}


@app.delete("/internal/index/campsite-chunks/{chunk_id}", dependencies=[Depends(require_backend_token)])
async def delete_campsite_chunk(chunk_id: UUID):
    try:
        service = await get_vertex_search()
        await service.delete_vector(str(chunk_id))
    except Exception as error:
        log("error", "index.delete.failed", requestId=request_id_context.get(),
            chunkId=str(chunk_id), errorCode="vertex_index_unavailable", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite chunk indexing is unavailable.") from None
    return {"ok": True}


@app.post("/internal/index/campsite-metadata", dependencies=[Depends(require_backend_token)])
async def index_campsite_metadata(body: CampsiteMetadata):
    try:
        service = await get_vertex_search()
    except Exception as error:
        log("error", "index.unavailable", requestId=request_id_context.get(),
            campsiteId=str(body.campsite_id), errorCode="vertex_config_invalid", errorType=type(error).__name__)
        raise HTTPException(status_code=503, detail="Campsite metadata indexing is unavailable.") from None

    results = []
    for chunk_id in body.chunk_ids:
        try:
            await service.upsert_metadata(str(chunk_id), body.metadata)
            results.append({"id": str(chunk_id), "indexed": True})
        except Exception as error:
            log("error", "index.metadata.failed", requestId=request_id_context.get(),
                campsiteId=str(body.campsite_id), chunkId=str(chunk_id),
                errorCode="vertex_index_unavailable", errorType=type(error).__name__)
            results.append({"id": str(chunk_id), "indexed": False, "error": "metadata_write_failed"})

    indexed = sum(1 for r in results if r["indexed"])
    log("info", "index.metadata.completed", requestId=request_id_context.get(),
        campsiteId=str(body.campsite_id), chunkCount=len(results), indexed=indexed, failed=len(results) - indexed)
    return {"results": results}


@app.post("/internal/chat", dependencies=[Depends(require_backend_token)], response_model=ChatResponse)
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

from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from app import main

CAMPSITE_ID = "11111111-1111-1111-1111-111111111111"
CHUNK_ID = "22222222-2222-2222-2222-222222222222"
HASH_A = "a" * 64


def body(chunks):
    return {"campsite_id": CAMPSITE_ID, "chunks": chunks}


def chunk(**overrides):
    base = {
        "id": CHUNK_ID, "section_key": "overview", "chunk_index": 0,
        "content": "Pine Hill", "embedding_text": "Pine Hill (forest_mountain): Pine Hill",
        "embedding_input_hash": HASH_A,
    }
    base.update(overrides)
    return base


def fake_service(*, embed_result=([0.1] * 768, 12, False), embed_batch_results=None, embed_error=None):
    service = AsyncMock()
    if embed_error:
        service.embed_texts_with_meta.side_effect = embed_error
    else:
        service.embed_texts_with_meta.return_value = embed_batch_results if embed_batch_results is not None else [embed_result]
    service.upsert_vector_only.return_value = None
    service.upsert_metadata.return_value = None
    service.delete_vector.return_value = None
    service.check_vector_exists.return_value = False
    return service


def test_post_requires_auth(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks", json=body([chunk()]), headers={"Authorization": "Bearer wrong"})
    assert res.status_code == 401


def test_post_fails_closed_when_token_unset(monkeypatch):
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks", json=body([chunk()]), headers={"Authorization": "Bearer anything"})
    assert res.status_code == 401


def test_post_validates_bad_hash_and_negative_index(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    with TestClient(main.app) as client:
        bad_hash = client.post("/internal/index/campsite-chunks", json=body([chunk(embedding_input_hash="not-a-hash")]),
                                headers={"Authorization": "Bearer secret"})
        bad_index = client.post("/internal/index/campsite-chunks", json=body([chunk(chunk_index=-1)]),
                                 headers={"Authorization": "Bearer secret"})
        bad_content = client.post("/internal/index/campsite-chunks", json=body([chunk(content="")]),
                                   headers={"Authorization": "Bearer secret"})
    assert bad_hash.status_code == 422
    assert bad_index.status_code == 422
    assert bad_content.status_code == 422


def test_post_empty_chunks_is_valid(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=fake_service()))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks", json=body([]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 200
    assert res.json() == {"results": []}


def test_post_reports_success_with_hash_and_statistics(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=fake_service(embed_result=([0.1] * 768, 7, True))))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks", json=body([chunk()]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 200
    [result] = res.json()["results"]
    assert result == {"id": CHUNK_ID, "hash": HASH_A, "indexed": True, "tokenCount": 7, "truncated": True}


def test_post_embeds_all_chunks_in_one_batch_call(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    good_id = "33333333-3333-3333-3333-333333333333"
    service = fake_service(embed_batch_results=[([0.1] * 768, 3, False), ([0.2] * 768, 5, False)])
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.post(
            "/internal/index/campsite-chunks",
            json=body([chunk(), chunk(id=good_id, section_key="pricing")]),
            headers={"Authorization": "Bearer secret"},
        )
    assert res.status_code == 200
    service.embed_texts_with_meta.assert_awaited_once()
    (texts,), _ = service.embed_texts_with_meta.call_args
    assert len(texts) == 2
    results = {r["id"]: r for r in res.json()["results"]}
    assert results[CHUNK_ID]["indexed"] is True
    assert results[good_id]["indexed"] is True


def test_post_one_failed_vector_write_does_not_fail_the_batch(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    good_id = "33333333-3333-3333-3333-333333333333"
    service = fake_service(embed_batch_results=[([0.1] * 768, 3, False), ([0.1] * 768, 3, False)])
    service.upsert_vector_only.side_effect = [RuntimeError("boom"), None]
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.post(
            "/internal/index/campsite-chunks",
            json=body([chunk(), chunk(id=good_id, section_key="pricing")]),
            headers={"Authorization": "Bearer secret"},
        )
    assert res.status_code == 200
    results = {r["id"]: r for r in res.json()["results"]}
    assert results[CHUNK_ID] == {"id": CHUNK_ID, "hash": HASH_A, "indexed": False, "error": "embedding_failed"}
    assert results[good_id]["indexed"] is True
    assert "boom" not in res.text


def test_post_batch_embed_failure_marks_all_chunks_unindexed(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    good_id = "33333333-3333-3333-3333-333333333333"
    service = fake_service(embed_error=RuntimeError("quota exceeded"))
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.post(
            "/internal/index/campsite-chunks",
            json=body([chunk(), chunk(id=good_id, section_key="pricing")]),
            headers={"Authorization": "Bearer secret"},
        )
    assert res.status_code == 200
    results = {r["id"]: r for r in res.json()["results"]}
    assert results[CHUNK_ID] == {"id": CHUNK_ID, "hash": HASH_A, "indexed": False, "error": "embedding_failed"}
    assert results[good_id]["indexed"] is False
    assert "quota exceeded" not in res.text


def test_status_reports_exists_per_id(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    service = fake_service()
    service.check_vector_exists.side_effect = [True, False]
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    missing_id = "44444444-4444-4444-4444-444444444444"
    with TestClient(main.app) as client:
        res = client.post(
            "/internal/index/campsite-chunks/status",
            json={"ids": [CHUNK_ID, missing_id]},
            headers={"Authorization": "Bearer secret"},
        )
    assert res.status_code == 200
    assert res.json() == {"results": [{"id": CHUNK_ID, "exists": True}, {"id": missing_id, "exists": False}]}


def test_status_requires_auth(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks/status", json={"ids": [CHUNK_ID]})
    assert res.status_code == 401


def test_post_503_when_vertex_config_invalid(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(side_effect=ValueError("Missing Vertex search configuration.")))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-chunks", json=body([chunk()]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 503
    assert "Vertex search configuration" not in res.text


def test_delete_is_ok_and_idempotent(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=fake_service()))
    with TestClient(main.app) as client:
        res = client.delete(f"/internal/index/campsite-chunks/{CHUNK_ID}", headers={"Authorization": "Bearer secret"})
    assert res.status_code == 200
    assert res.json() == {"ok": True}


def test_delete_requires_auth(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    with TestClient(main.app) as client:
        res = client.delete(f"/internal/index/campsite-chunks/{CHUNK_ID}")
    assert res.status_code == 401


def test_delete_503_on_failure(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    service = fake_service()
    service.delete_vector.side_effect = RuntimeError("boom")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.delete(f"/internal/index/campsite-chunks/{CHUNK_ID}", headers={"Authorization": "Bearer secret"})
    assert res.status_code == 503
    assert "boom" not in res.text


def metadata_body(chunk_ids, metadata=None):
    return {"campsite_id": CAMPSITE_ID, "chunk_ids": chunk_ids, "metadata": metadata or {"province": "Lam Dong"}}


def test_metadata_requires_auth(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-metadata", json=metadata_body([CHUNK_ID]), headers={"Authorization": "Bearer wrong"})
    assert res.status_code == 401


def test_metadata_writes_data_for_every_chunk_id_without_embedding(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    other_id = "33333333-3333-3333-3333-333333333333"
    service = fake_service()
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-metadata", json=metadata_body([CHUNK_ID, other_id]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 200
    assert res.json() == {"results": [{"id": CHUNK_ID, "indexed": True}, {"id": other_id, "indexed": True}]}
    service.embed_texts_with_meta.assert_not_awaited()
    assert service.upsert_metadata.await_args_list == [
        ((CHUNK_ID, {"province": "Lam Dong"}),), ((other_id, {"province": "Lam Dong"}),),
    ]


def test_metadata_one_failed_write_does_not_fail_the_batch(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    other_id = "33333333-3333-3333-3333-333333333333"
    service = fake_service()
    service.upsert_metadata.side_effect = [RuntimeError("boom"), None]
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(return_value=service))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-metadata", json=metadata_body([CHUNK_ID, other_id]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 200
    results = {r["id"]: r for r in res.json()["results"]}
    assert results[CHUNK_ID] == {"id": CHUNK_ID, "indexed": False, "error": "metadata_write_failed"}
    assert results[other_id]["indexed"] is True
    assert "boom" not in res.text


def test_metadata_503_when_vertex_config_invalid(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "secret")
    monkeypatch.setattr(main, "get_vertex_search", AsyncMock(side_effect=ValueError("Missing Vertex search configuration.")))
    with TestClient(main.app) as client:
        res = client.post("/internal/index/campsite-metadata", json=metadata_body([CHUNK_ID]), headers={"Authorization": "Bearer secret"})
    assert res.status_code == 503
    assert "Vertex search configuration" not in res.text

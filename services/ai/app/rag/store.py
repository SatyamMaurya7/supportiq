import os
import uuid

from qdrant_client import QdrantClient, models

from .embed import dimension

client = QdrantClient(url=os.getenv("QDRANT_URL", "http://localhost:6333"))


def collection_name() -> str:
    # Dimension naam mein hai: model badalne par purane vectors se mix nahi honge
    return f"knowledge_{dimension()}"


def ensure_collection() -> str:
    name = collection_name()
    if not client.collection_exists(name):
        client.create_collection(
            collection_name=name,
            vectors_config=models.VectorParams(size=dimension(), distance=models.Distance.COSINE),
        )
        client.create_payload_index(name, "org_id", models.PayloadSchemaType.KEYWORD)
        client.create_payload_index(name, "document_id", models.PayloadSchemaType.KEYWORD)
    return name


def _eq(key: str, value: str) -> models.FieldCondition:
    return models.FieldCondition(key=key, match=models.MatchValue(value=value))


def replace_document(org_id: str, document_id: str, title: str, chunks: list[str], vectors: list[list[float]]):
    """Naye vectors pehle ban chuke hain. Ab purane hatao aur naye daalo (stale chunks nahi bachte)."""
    name = ensure_collection()
    delete_document(org_id, document_id)
    points = [
        models.PointStruct(
            id=str(uuid.uuid4()),
            vector=vec,
            payload={
                "org_id": org_id,
                "document_id": document_id,
                "title": title,
                "chunk_index": i,
                "text": chunk,
            },
        )
        for i, (chunk, vec) in enumerate(zip(chunks, vectors))
    ]
    for start in range(0, len(points), 64):
        client.upsert(collection_name=name, points=points[start : start + 64], wait=True)


def delete_document(org_id: str, document_id: str):
    name = collection_name()
    if not client.collection_exists(name):
        return
    client.delete(
        collection_name=name,
        points_selector=models.FilterSelector(
            filter=models.Filter(must=[_eq("org_id", org_id), _eq("document_id", document_id)])
        ),
        wait=True,
    )


def search(org_id: str, vector: list[float], top_k: int) -> list[dict]:
    name = collection_name()
    if not client.collection_exists(name):
        return []
    # org_id filter HAMESHA lagta hai: ek company ke search mein doosri company ke chunks nahi aate
    res = client.query_points(
        collection_name=name,
        query=vector,
        query_filter=models.Filter(must=[_eq("org_id", org_id)]),
        limit=top_k,
        with_payload=True,
    )
    return [
        {
            "text": p.payload["text"],
            "title": p.payload["title"],
            "document_id": p.payload["document_id"],
            "chunk_index": p.payload["chunk_index"],
            "score": p.score,
        }
        for p in res.points
    ]
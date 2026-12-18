from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from ..rag import store
from ..rag.chunk import make_chunks
from ..rag.embed import embed_passages, embed_query
from ..rag.extract import ExtractError, extract_text
from ..security import require_internal_key

MAX_BYTES = 10 * 1024 * 1024

router = APIRouter(prefix="/knowledge", dependencies=[Depends(require_internal_key)])


# Sync endpoint: FastAPI isse threadpool mein chalata hai, to heavy embedding event loop ko block nahi karti
@router.post("/ingest")
def ingest(
    org_id: str = Form(..., min_length=1, max_length=64),
    document_id: str = Form(..., min_length=1, max_length=64),
    title: str = Form(..., min_length=1, max_length=200),
    file: UploadFile = File(...),
):
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File is too large (max 10 MB)")

    try:
        text = extract_text(file.filename or "", data)
        chunks = make_chunks(text)
    except ExtractError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    if not chunks:
        raise HTTPException(status_code=422, detail="No readable text found")

    vectors = embed_passages(chunks)  # fail hua to purane vectors safe rehte hain
    store.replace_document(org_id, document_id, title, chunks, vectors)
    return {"chunk_count": len(chunks)}


@router.delete("/documents/{document_id}")
def delete_document(document_id: str, org_id: str = Query(..., min_length=1, max_length=64)):
    store.delete_document(org_id, document_id)
    return {"ok": True}


class SearchBody(BaseModel):
    org_id: str = Field(min_length=1, max_length=64)
    query: str = Field(min_length=1, max_length=1000)
    top_k: int = Field(default=5, ge=1, le=20)


@router.post("/search")
def search(body: SearchBody):
    hits = store.search(body.org_id, embed_query(body.query), body.top_k)
    return {"results": hits}
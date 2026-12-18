import os

from dotenv import load_dotenv
from fastapi import FastAPI
from qdrant_client import QdrantClient

load_dotenv()

from .routers.knowledge import router as knowledge_router  # noqa: E402
from .routers.chat import router as chat_router  # noqa: E402

app = FastAPI(title="SupportIQ AI Service")
app.include_router(knowledge_router)
app.include_router(chat_router)


@app.get("/")
def root():
    return {"service": "SupportIQ AI Service", "status": "running", "docs": "/docs"}


@app.get("/health")
def health():
    qdrant_ok = True
    try:
        QdrantClient(url=os.getenv("QDRANT_URL", "http://localhost:6333")).get_collections()
    except Exception:
        qdrant_ok = False
    return {"status": "ok", "qdrant": "up" if qdrant_ok else "down"}
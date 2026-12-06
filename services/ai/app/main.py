import os
from fastapi import FastAPI
from dotenv import load_dotenv
from qdrant_client import QdrantClient

load_dotenv()

app = FastAPI(title="SupportIQ AI Service")


@app.get("/health")
def health():
    qdrant_ok = True
    try:
        QdrantClient(url=os.getenv("QDRANT_URL", "http://localhost:6333")).get_collections()
    except Exception:
        qdrant_ok = False
    return {"status": "ok", "qdrant": "up" if qdrant_ok else "down"}
import os
from functools import lru_cache

from fastembed import TextEmbedding

# Multilingual (Hindi + English). Upgrade ke liye .env mein EMBED_MODEL badal sakte ho,
# jaise "intfloat/multilingual-e5-large" (zyada accurate, par ~2 GB aur slow).
MODEL = os.getenv("EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
CACHE_DIR = os.getenv("EMBED_CACHE", ".cache/fastembed")


@lru_cache(maxsize=1)
def _model() -> TextEmbedding:
    return TextEmbedding(model_name=MODEL, cache_dir=CACHE_DIR)


def embed_passages(texts: list[str]) -> list[list[float]]:
    return [v.tolist() for v in _model().passage_embed(texts)]


def embed_query(query: str) -> list[float]:
    return next(iter(_model().query_embed(query))).tolist()


@lru_cache(maxsize=1)
def dimension() -> int:
    return len(embed_query("dimension probe"))
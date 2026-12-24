import os

from langchain_text_splitters import RecursiveCharacterTextSplitter

MAX_CHUNKS = 2000

# Devanagari danda (।) bhi sentence separator hai, taaki Hindi text sahi jagah se tute.
_splitter = RecursiveCharacterTextSplitter(
    chunk_size=int(os.getenv("CHUNK_SIZE", "500")),
    chunk_overlap=int(os.getenv("CHUNK_OVERLAP", "80")),
    separators=["\n\n", "\n", "।", ". ", "? ", "! ", "; ", ", ", " ", ""],
)


def make_chunks(text: str) -> list[str]:
    chunks = [c.strip() for c in _splitter.split_text(text)]
    chunks = [c for c in chunks if len(c) >= 20]
    if len(chunks) > MAX_CHUNKS:
        raise ValueError(f"Document is too large ({len(chunks)} chunks, max {MAX_CHUNKS})")
    return chunks
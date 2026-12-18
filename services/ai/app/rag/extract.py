import io
import re

from docx import Document
from pypdf import PdfReader


class ExtractError(Exception):
    pass


def _clean(text: str) -> str:
    text = text.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _decode(data: bytes) -> str:
    for enc in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="ignore")


def extract_text(filename: str, data: bytes) -> str:
    name = filename.lower()
    try:
        if name.endswith(".pdf"):
            reader = PdfReader(io.BytesIO(data))
            if reader.is_encrypted:
                raise ExtractError("This PDF is password protected")
            text = "\n\n".join((page.extract_text() or "") for page in reader.pages)
        elif name.endswith(".docx"):
            doc = Document(io.BytesIO(data))
            parts = [p.text for p in doc.paragraphs]
            for table in doc.tables:
                for row in table.rows:
                    parts.append(" | ".join(cell.text.strip() for cell in row.cells))
            text = "\n".join(parts)
        elif name.endswith((".txt", ".md")):
            text = _decode(data)
        else:
            raise ExtractError("Unsupported file type. Use PDF, DOCX, TXT or MD")
    except ExtractError:
        raise
    except Exception:
        raise ExtractError("Could not read this file. It may be corrupted")

    text = _clean(text)
    if len(text) < 20:
        raise ExtractError(
            "No readable text found. Scanned PDFs need OCR, which is not supported yet"
        )
    return text
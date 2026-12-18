import hmac
import os

from fastapi import Header, HTTPException


def require_internal_key(x_internal_key: str = Header(default="")):
    """Sirf hamari Express API is service ko call kar sakti hai."""
    expected = os.getenv("AI_INTERNAL_KEY", "")
    if not expected or not hmac.compare_digest(x_internal_key.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")
import os

from .base import LLMError, LLMProvider

__all__ = ["LLMError", "get_provider"]


def get_provider() -> LLMProvider:
    name = os.getenv("LLM_PROVIDER", "gemini").lower()
    if name == "gemini":
        from .gemini import GeminiProvider

        return GeminiProvider()
    raise LLMError(f"Unknown LLM_PROVIDER: {name}")
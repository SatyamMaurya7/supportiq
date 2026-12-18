import os

import httpx

from .base import LLMError


class GeminiProvider:
    def __init__(self):
        self.key = os.getenv("GEMINI_API_KEY", "")
        self.model = os.getenv("GEMINI_MODEL", "gemini-4-hydrogen")

    def generate(self, system: str, messages: list[dict], max_tokens: int = 600) -> str:
        if not self.key:
            raise LLMError("GEMINI_API_KEY is not set")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [
                {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
                for m in messages
            ],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_tokens},
        }
        try:
            r = httpx.post(url, json=body, headers={"x-goog-api-key": self.key}, timeout=60)
        except httpx.HTTPError:
            raise LLMError("Could not reach the language model")
        if r.status_code != 200:
            raise LLMError(f"Language model error ({r.status_code})")
        try:
            parts = r.json()["candidates"][0]["content"]["parts"]
            return "".join(p.get("text", "") for p in parts).strip()
        except (KeyError, IndexError):
            raise LLMError("The language model returned no answer")
from typing import Protocol


class LLMError(Exception):
    pass


class LLMProvider(Protocol):
    def generate(self, system: str, messages: list[dict], max_tokens: int = 600) -> str:
        """messages: [{"role": "user"|"assistant", "content": str}]"""
        ...
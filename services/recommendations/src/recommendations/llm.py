"""The language model behind one small interface, so it can be swapped.

The model is a hosted one reached through the OpenAI-compatible chat API that most providers
offer (Groq's free tier by default), so changing provider is a matter of `LLM_URL`,
`LLM_MODEL` and `LLM_API_KEY`. Only the student's plan and the catalog text are sent, never
their name or ID.
"""

from __future__ import annotations

from typing import Protocol

import httpx


class LLMUnavailable(Exception):
    """The model could not be reached or did not answer; the advisor falls back to retrieval."""


class LLM(Protocol):
    def complete(self, system: str, prompt: str) -> str:
        """The model's reply, expected to be a JSON object."""
        ...

    def chat(self, system: str, messages: list[dict]) -> str:
        """A plain-text reply to a conversation ({"role": "user"|"assistant", "content"})."""
        ...


class HostedLLM:
    def __init__(self, base_url: str, model: str, api_key: str | None, timeout: float = 60.0):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.api_key = api_key
        self.timeout = timeout

    def complete(self, system: str, prompt: str) -> str:
        return self._send(system, [{"role": "user", "content": prompt}], json_reply=True)

    def chat(self, system: str, messages: list[dict]) -> str:
        return self._send(system, messages, json_reply=False)

    def _send(self, system: str, messages: list[dict], json_reply: bool) -> str:
        if not self.api_key:
            raise LLMUnavailable("No LLM_API_KEY is set")
        body = {
            "model": self.model,
            "temperature": 0.2,
            "messages": [{"role": "system", "content": system}, *messages],
        }
        if json_reply:
            body["response_format"] = {"type": "json_object"}
        try:
            res = httpx.post(
                f"{self.base_url}/chat/completions",
                json=body,
                headers={"Authorization": f"Bearer {self.api_key}"},
                timeout=self.timeout,
            )
            res.raise_for_status()  # 429 when the free tier's limit is reached
            return res.json()["choices"][0]["message"]["content"]
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as e:
            raise LLMUnavailable(str(e)) from e

    def available(self) -> bool:
        """Is a key configured? (Asking the provider would spend the free quota.)"""
        return bool(self.api_key)

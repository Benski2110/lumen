"""The language model behind one small interface, so it can be swapped (Ollama today)."""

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


class OllamaLLM:
    def __init__(
        self, base_url: str, model: str, timeout: float = 120.0, keep_alive: str | None = None
    ):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self.keep_alive = keep_alive  # how long Ollama keeps the model loaded afterwards

    def complete(self, system: str, prompt: str) -> str:
        return self._send(system, [{"role": "user", "content": prompt}], json_reply=True)

    def chat(self, system: str, messages: list[dict]) -> str:
        return self._send(system, messages, json_reply=False)

    def _send(self, system: str, messages: list[dict], json_reply: bool) -> str:
        body = {
            "model": self.model,
            "stream": False,
            "options": {"temperature": 0.2},
            "messages": [{"role": "system", "content": system}, *messages],
        }
        if json_reply:
            body["format"] = "json"
        if self.keep_alive is not None:
            body["keep_alive"] = self.keep_alive
        try:
            res = httpx.post(f"{self.base_url}/api/chat", json=body, timeout=self.timeout)
            res.raise_for_status()
            return res.json()["message"]["content"]
        except (httpx.HTTPError, KeyError, ValueError) as e:
            raise LLMUnavailable(str(e)) from e

    def available(self) -> bool:
        """Is Ollama running with the configured model pulled?"""
        try:
            res = httpx.get(f"{self.base_url}/api/tags", timeout=3.0)
            res.raise_for_status()
            names = {m["name"] for m in res.json().get("models", [])}
        except (httpx.HTTPError, ValueError, KeyError):
            return False
        return self.model in names or f"{self.model}:latest" in names

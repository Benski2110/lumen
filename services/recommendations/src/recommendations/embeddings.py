"""Turning text into vectors. A local model, so there is no per-call cost and it works offline."""

from __future__ import annotations

import hashlib
import math
import re
from typing import Protocol

DIM = 384  # bge-small-en-v1.5; the vector column is sized to match


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Vectors for passages (course texts)."""
        ...

    def embed_query(self, text: str) -> list[float]:
        """The vector for a search question; retrieval models treat it differently from passages."""
        ...


class FastEmbedder:
    """ONNX sentence embeddings (fastembed): the same kind of model as sentence-transformers
    without installing PyTorch. The model downloads once on first use."""

    def __init__(self, model: str):
        from fastembed import TextEmbedding

        self._model = TextEmbedding(model_name=model)

    def embed(self, texts: list[str]) -> list[list[float]]:
        # Small batches keep memory low: the corpus is hundreds of long course descriptions.
        return [v.tolist() for v in self._model.embed(texts, batch_size=16)]

    def embed_query(self, text: str) -> list[float]:
        # bge models are trained to see questions with an instruction prefix (query_embed adds it).
        return next(iter(self._model.query_embed(text))).tolist()


class HashEmbedder:
    """Word-hashing vectors: similar wording gives similar vectors. For tests and as a
    stand-in; far weaker than a real model."""

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._one(t) for t in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._one(text)

    def _one(self, text: str) -> list[float]:
        vec = [0.0] * DIM
        for word in re.findall(r"[a-z]{3,}", text.lower()):
            vec[int(hashlib.md5(word.encode()).hexdigest(), 16) % DIM] += 1.0
        norm = math.sqrt(sum(x * x for x in vec)) or 1.0
        return [x / norm for x in vec]

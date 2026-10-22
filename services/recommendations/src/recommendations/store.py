"""Vector storage and search: pgvector in Postgres (own `recommendations` schema), plus an
in-memory twin for tests."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Protocol

from pgvector.sqlalchemy import Vector
from sqlalchemy import MetaData, String, Text, create_engine, delete, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from recommendations.corpus import Chunk
from recommendations.embeddings import DIM, Embedder

SCHEMA = "recommendations"


@dataclass(frozen=True)
class Hit:
    chunk: Chunk
    score: float  # cosine similarity, higher is closer


class VectorStore(Protocol):
    def sync(self, chunks: list[Chunk], embedder: Embedder) -> int:
        """Make the store match `chunks`, embedding only new or changed ones. Returns how many."""
        ...

    def count(self) -> int: ...

    def search(
        self,
        vector: list[float],
        k: int,
        *,
        kind: str = "course",
        edition: str | None = None,
        codes: set[str] | None = None,
    ) -> list[Hit]:
        """The `k` passages of `kind` nearest to `vector`, from `edition` (None: any) and among
        `codes` (None: all)."""
        ...


class Base(DeclarativeBase):
    metadata = MetaData(schema=SCHEMA)


class PassageRow(Base):
    __tablename__ = "passage"

    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    kind: Mapped[str] = mapped_column(String(16), index=True)
    edition: Mapped[str] = mapped_column(String(32))
    code: Mapped[str] = mapped_column(String(16))
    title: Mapped[str] = mapped_column(String(200))
    credits: Mapped[int]
    page: Mapped[int | None]
    source: Mapped[str] = mapped_column(String(200))
    text: Mapped[str] = mapped_column(Text)
    digest: Mapped[str] = mapped_column(String(64))
    embedding: Mapped[list[float]] = mapped_column(Vector(DIM))


def make_engine(url: str) -> Engine:
    return create_engine(url, pool_pre_ping=True)


def create_tables(engine: Engine) -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        conn.execute(text(f"CREATE SCHEMA IF NOT EXISTS {SCHEMA}"))
        # Course descriptions only, one edition (before 2026-10-22); `passage` replaces it.
        conn.execute(text(f"DROP TABLE IF EXISTS {SCHEMA}.chunk"))
    Base.metadata.create_all(engine)


def _to_chunk(row: PassageRow) -> Chunk:
    return Chunk(
        row.code,
        row.title,
        row.credits,
        row.page,
        row.text,
        row.kind,
        row.edition,
        row.source,
        row.key,
    )


class PgVectorStore:
    def __init__(self, engine: Engine):
        self.engine = engine
        create_tables(engine)

    def sync(self, chunks: list[Chunk], embedder: Embedder) -> int:
        with Session(self.engine) as db:
            have = {r.key: r.digest for r in db.execute(select(PassageRow.key, PassageRow.digest))}
            stale = [c for c in chunks if have.get(c.id) != c.digest]
            vectors = embedder.embed([c.text for c in stale]) if stale else []
            for c, vec in zip(stale, vectors, strict=True):
                db.merge(
                    PassageRow(
                        key=c.id,
                        kind=c.kind,
                        edition=c.edition,
                        code=c.code,
                        title=c.title,
                        credits=c.credits,
                        page=c.page,
                        source=c.source,
                        text=c.text,
                        digest=c.digest,
                        embedding=vec,
                    )
                )
            keep = {c.id for c in chunks}
            db.execute(delete(PassageRow).where(PassageRow.key.not_in(keep)))
            db.commit()
        return len(stale)

    def count(self) -> int:
        with Session(self.engine) as db:
            return len(db.scalars(select(PassageRow.key)).all())

    def search(
        self,
        vector: list[float],
        k: int,
        *,
        kind: str = "course",
        edition: str | None = None,
        codes: set[str] | None = None,
    ) -> list[Hit]:
        distance = PassageRow.embedding.cosine_distance(vector)
        stmt = select(PassageRow, distance.label("distance")).where(PassageRow.kind == kind)
        if edition is not None:
            stmt = stmt.where(PassageRow.edition == edition)
        if codes is not None:
            stmt = stmt.where(PassageRow.code.in_(codes))
        stmt = stmt.order_by(distance, PassageRow.key).limit(k)
        with Session(self.engine) as db:
            return [Hit(_to_chunk(row), 1.0 - float(d)) for row, d in db.execute(stmt)]


class MemoryStore:
    def __init__(self) -> None:
        self._rows: dict[str, tuple[Chunk, list[float]]] = {}

    def sync(self, chunks: list[Chunk], embedder: Embedder) -> int:
        stale = [c for c in chunks if c.id not in self._rows or self._rows[c.id][0] != c]
        for c, vec in zip(stale, embedder.embed([c.text for c in stale]), strict=True):
            self._rows[c.id] = (c, vec)
        for key in set(self._rows) - {c.id for c in chunks}:
            del self._rows[key]
        return len(stale)

    def count(self) -> int:
        return len(self._rows)

    def search(
        self,
        vector: list[float],
        k: int,
        *,
        kind: str = "course",
        edition: str | None = None,
        codes: set[str] | None = None,
    ) -> list[Hit]:
        def cosine(a: list[float], b: list[float]) -> float:
            dot = sum(x * y for x, y in zip(a, b, strict=True))
            na = math.sqrt(sum(x * x for x in a)) or 1.0
            nb = math.sqrt(sum(y * y for y in b)) or 1.0
            return dot / (na * nb)

        hits = [
            Hit(c, cosine(vector, v))
            for c, v in self._rows.values()
            if c.kind == kind
            and (edition is None or c.edition == edition)
            and (codes is None or c.code in codes)
        ]
        return sorted(hits, key=lambda h: (-h.score, h.chunk.id))[:k]

import os
from dataclasses import replace

import pytest
from sqlalchemy import create_engine, text

from recommendations.embeddings import HashEmbedder
from recommendations.store import MemoryStore, PgVectorStore


def test_corpus_has_real_courses_with_catalog_pages(corpus):
    by_code = {c.code: c for c in corpus}
    assert len(corpus) >= 80 and all(c.page for c in corpus)
    assert by_code["CSC2302"].title == "Data Structures"
    assert by_code["CSC2302"].page and by_code["CSC2302"].page >= 222
    assert "data structures" in by_code["CSC2302"].text.lower()


def test_placeholder_slots_are_not_courses(corpus):
    assert not [c for c in corpus if c.code.startswith(("MINOR", "FREE"))]


def test_courses_without_catalog_text_are_left_out(corpus):
    # They cannot be searched or cited (the catalog has no description for them).
    assert "FYE1101" not in {c.code for c in corpus}


def test_search_only_considers_the_allowed_courses(corpus):
    store, emb = MemoryStore(), HashEmbedder()
    store.sync(corpus, emb)
    query = emb.embed(["relational databases and SQL"])[0]
    best = store.search(query, {"CSC3326", "CSC2302", "CSC3371"}, 3)
    assert best[0].chunk.code == "CSC3326"
    assert {h.chunk.code for h in best} <= {"CSC3326", "CSC2302", "CSC3371"}
    assert store.search(query, {"NOPE0000"}, 3) == []


def test_sync_embeds_only_what_changed(corpus):
    store, emb = MemoryStore(), HashEmbedder()
    assert store.sync(corpus, emb) == len(corpus)
    assert store.sync(corpus, emb) == 0
    edited = [replace(corpus[0], text="New text.")] + corpus[1:]
    assert store.sync(edited, emb) == 1
    assert store.count() == len(edited)


def _pg_url():
    return os.environ.get("DATABASE_URL", "postgresql://lumen:lumen@localhost:5432/lumen").replace(
        "postgresql://", "postgresql+psycopg://", 1
    )


@pytest.fixture
def pg_engine():
    """A real Postgres with pgvector, in a throwaway schema; skipped when none is running."""
    url = _pg_url()
    try:
        probe = create_engine(url, connect_args={"connect_timeout": 2})
        with probe.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.execute(text("DROP SCHEMA IF EXISTS test_recs CASCADE"))
            conn.execute(text("CREATE SCHEMA test_recs"))
    except Exception:
        pytest.skip("Postgres is not running")
    engine = create_engine(
        url, execution_options={"schema_translate_map": {"recommendations": "test_recs"}}
    )
    yield engine
    with probe.begin() as conn:
        conn.execute(text("DROP SCHEMA test_recs CASCADE"))


def test_pgvector_store_matches_the_memory_store(corpus, pg_engine):
    emb = HashEmbedder()
    pg = PgVectorStore(pg_engine)
    assert pg.sync(corpus, emb) == len(corpus)
    assert pg.sync(corpus, emb) == 0
    assert pg.count() == len(corpus)

    mem = MemoryStore()
    mem.sync(corpus, emb)
    query = emb.embed(["neural networks and machine learning"])[0]
    allowed = {c.code for c in corpus if c.code.startswith("CSC")}
    from_pg = [h.chunk.code for h in pg.search(query, allowed, 5)]
    assert from_pg == [h.chunk.code for h in mem.search(query, allowed, 5)]
    assert from_pg and set(from_pg) <= allowed

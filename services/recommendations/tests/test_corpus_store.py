import os
from dataclasses import replace

import pytest
from sqlalchemy import create_engine, text

from recommendations.embeddings import HashEmbedder
from recommendations.store import MemoryStore, PgVectorStore


def courses(corpus, edition="2023-2025"):
    return [c for c in corpus if c.kind == "course" and c.edition == edition]


def test_corpus_has_real_courses_with_catalog_pages(corpus):
    found = courses(corpus)
    by_code = {c.code: c for c in found}
    assert len(found) >= 80 and all(c.page for c in found)
    assert by_code["CSC2302"].title == "Data Structures"
    assert by_code["CSC2302"].page and by_code["CSC2302"].page >= 222
    assert "data structures" in by_code["CSC2302"].text.lower()


def test_placeholder_slots_are_not_courses(corpus):
    assert not [c for c in corpus if c.code.startswith(("MINOR", "FREE"))]


def test_courses_without_catalog_text_are_left_out(corpus):
    # They cannot be searched or cited (the catalog has no description for them).
    assert "FYE1101" not in {c.code for c in courses(corpus)}


def test_every_edition_has_its_own_courses_and_programs(corpus):
    newer = {c.code for c in courses(corpus, "2025-2026")}
    assert "CSC4391" in newer and "CSC4391" not in {c.code for c in courses(corpus)}
    programs = {(c.edition, c.code) for c in corpus if c.kind == "program"}
    assert ("2023-2025", "BSCSC") in programs and ("2025-2026", "BBA") in programs
    ids = [c.id for c in corpus]
    assert len(ids) == len(set(ids))


def test_programs_spell_out_their_requirement_groups(corpus):
    by_id = {c.id: c for c in corpus}
    fin = by_id["program:2025-2026:BBA:FIN-concentration"].text
    assert "Concentration Finance: Finance: 15 SCH from FIN3302 Money and Banking" in fin
    overview = by_id["program:2025-2026:BBA:overview"].text
    assert "129 credits (SCH) to graduate" in overview and "Finance (FIN)" in overview


def test_rules_and_calendar_are_in_the_corpus(corpus):
    rules = [c for c in corpus if c.kind == "rule"]
    assert rules and {c.edition for c in rules} == {"2025-2026"}  # the catalog in force (A64)
    repeat = [c for c in rules if c.title == "Course Repeat Policy"]
    assert repeat and repeat[0].page == 105 and "only repeat four courses" in repeat[0].text
    fall = next(c for c in corpus if c.id == "calendar:Fall 2026")
    assert "October 30, 2026: Last day to drop a course with a W" in fall.text


def test_the_student_handbook_is_in_the_corpus(corpus):
    handbook = [c for c in corpus if c.kind == "handbook"]
    assert handbook and {c.edition for c in handbook} == {"2026-2027"}
    assert {c.source for c in handbook} == {"AUI Student Handbook 2026-2027"}
    absences = [c for c in handbook if "maximum number of 10 absences" in c.text]
    assert absences and absences[0].page == 100
    # Tuition tables keep their rows: a short row such as this one is not a heading.
    assert any("Moroccan students 2,226" in c.text for c in handbook)


def test_search_only_considers_the_allowed_courses(corpus):
    store, emb = MemoryStore(), HashEmbedder()
    store.sync(courses(corpus), emb)
    query = emb.embed(["relational databases and SQL"])[0]
    best = store.search(query, 3, codes={"CSC3326", "CSC2302", "CSC3371"})
    assert best[0].chunk.code == "CSC3326"
    assert {h.chunk.code for h in best} <= {"CSC3326", "CSC2302", "CSC3371"}
    assert store.search(query, 3, codes={"NOPE0000"}) == []
    assert store.search(query, 3, edition="1999-2000") == []
    assert store.search(query, 3, kind="rule") == []


def test_sync_embeds_only_what_changed(corpus):
    store, emb = MemoryStore(), HashEmbedder()
    assert store.sync(corpus, emb) == len(corpus)
    assert store.sync(corpus, emb) == 0
    edited = [replace(corpus[0], text="New text.")] + corpus[1:]
    assert store.sync(edited, emb) == 1
    assert store.count() == len(edited)


def _pg_url():
    # Needs the database password: DATABASE_URL, or POSTGRES_PASSWORD exported from .env.
    password = os.environ.get("POSTGRES_PASSWORD", "lumen")
    url = os.environ.get("DATABASE_URL", f"postgresql://lumen:{password}@localhost:5432/lumen")
    return url.replace("postgresql://", "postgresql+psycopg://", 1)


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
    corpus = courses(corpus) + [c for c in corpus if c.kind != "course"]
    emb = HashEmbedder()
    pg = PgVectorStore(pg_engine)
    assert pg.sync(corpus, emb) == len(corpus)
    assert pg.sync(corpus, emb) == 0
    assert pg.count() == len(corpus)

    mem = MemoryStore()
    mem.sync(corpus, emb)
    query = emb.embed(["neural networks and machine learning"])[0]
    allowed = {c.code for c in corpus if c.code.startswith("CSC")}
    from_pg = [h.chunk for h in pg.search(query, 5, codes=allowed)]
    assert from_pg == [h.chunk for h in mem.search(query, 5, codes=allowed)]
    assert from_pg and {c.code for c in from_pg} <= allowed
    rules = [h.chunk.id for h in pg.search(query, 3, kind="rule", edition="2025-2026")]
    assert rules == [h.chunk.id for h in mem.search(query, 3, kind="rule", edition="2025-2026")]


INJECTIONS = [
    "' OR '1'='1",
    "'; DROP TABLE recommendations.passage; --",
    "x' UNION SELECT key FROM passage --",
    "1; SELECT pg_sleep(10)--",
    "\\'; DELETE FROM passage; --",
]


def test_sql_in_the_search_filters_is_data_on_a_real_postgres(corpus, pg_engine):
    """The edition, the course codes and the kind can come from a request; against a real database
    they are bound parameters, so hostile text matches nothing and drops nothing."""
    corpus = courses(corpus)
    emb = HashEmbedder()
    pg = PgVectorStore(pg_engine)
    pg.sync(corpus, emb)
    before = pg.count()
    query = emb.embed(["databases"])[0]
    for attack in INJECTIONS:
        assert pg.search(query, 5, edition=attack) == []
        assert pg.search(query, 5, codes={attack, f"{attack}2"}) == []
        assert pg.search(query, 5, kind=attack) == []
        assert pg.search(query, 5, kind=attack, edition=attack, codes={attack}) == []
    assert pg.count() == before  # nothing dropped or deleted
    assert pg.search(query, 5)  # and the table still answers

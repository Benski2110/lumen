"""Curriculum knowledge graph built on NetworkX.

Edges point from a required course to the course that needs it. Prerequisite
edges must form a DAG; corequisite edges may form cycles and are excluded from
that check.
"""

from __future__ import annotations

import networkx as nx

from audit import requirements
from audit.catalog import Catalog, CatalogError

PREREQ = "prereq"
COREQ = "coreq"


def build_graph(catalog: Catalog) -> nx.MultiDiGraph:
    g = nx.MultiDiGraph()
    for course in catalog.courses.values():
        g.add_node(course.code, title=course.title, credits=course.credits)
    for course in catalog.courses.values():
        if course.prereq:
            for ref in requirements.course_refs(course.prereq):
                g.add_edge(ref.code, course.code, kind=PREREQ, concurrent=ref.concurrent)
        for coreq in course.coreqs:
            g.add_edge(coreq, course.code, kind=COREQ)
    return g


def prereq_subgraph(g: nx.MultiDiGraph) -> nx.DiGraph:
    sub = nx.DiGraph()
    sub.add_nodes_from(g.nodes)
    sub.add_edges_from((u, v) for u, v, kind in g.edges(data="kind") if kind == PREREQ)
    return sub


def check_acyclic(catalog: Catalog) -> None:
    sub = prereq_subgraph(build_graph(catalog))
    try:
        cycle = nx.find_cycle(sub)
    except nx.NetworkXNoCycle:
        return
    path = " -> ".join([u for u, _ in cycle] + [cycle[-1][1]])
    raise CatalogError(f"prerequisite cycle: {path}")


def prerequisite_closure(g: nx.MultiDiGraph, code: str) -> set[str]:
    """Every course that can appear anywhere in `code`'s prerequisite chain.

    OR branches are included, so this is an upper bound on what is required.
    """
    return nx.ancestors(prereq_subgraph(g), code)


def unlocks(g: nx.MultiDiGraph, code: str) -> set[str]:
    """Every course whose prerequisite chain includes `code`."""
    return nx.descendants(prereq_subgraph(g), code)

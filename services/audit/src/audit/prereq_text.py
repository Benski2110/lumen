"""Read the catalog's prerequisite wording ("Prerequisite: CSC 2302, MTH 1304 or MTH 1305")
into the requirement expressions of the catalog YAML.

This is a build-time helper for scripts/build_catalog.py; the engine never parses text.
It is deliberately cautious: wording it cannot read with confidence is reported in
`unrecognized`, and a reading chosen where the wording is ambiguous is reported in
`ambiguities`, so nothing is guessed silently (the reports become ASSUMPTIONS entries).

Reading rules (ASSUMPTIONS A31):
- Commas, "and" and "&" mean all of. "or" means any of.
- A list with a comma before its "or" ("A, B, or C") is a list of alternatives.
- Otherwise "or" joins the two items next to it ("A, B or C" is A and (B or C)); this is
  ambiguous and always reported.
- Alternatives that need someone's say-so (instructor's consent, SSE approval, a placement
  test) cannot be checked, so they are left out and noted: "X or instructor's consent"
  requires X. "X or equivalent" drops X itself, because an equivalent course (transfer,
  placement) is not on the AUI record and would make valid students fail the check.
- Parentheses group: "A (or B or C) and D" is any of A, B, C, and D.
- Phrases the catalog uses for a known bundle ("completion of all FAS courses") are given
  by the caller as `macros` (phrase -> expression), so the modelling stays in the data.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

Expr = dict

_KEYWORD = re.compile(r"(?i)\b(Pre-?requisites?|Co-?requisites?)\s*:")
_TOKEN = re.compile(
    r"""
    (?P<macro>@@\d+@@)
  | (?P<school>\((?:SSE|SSAH|SBA)\))
  | (?P<cobracket>\(\s*co-?requisite\s*\))
  | (?P<klass>(?:freshman|sophomore|junior|senior)\s+(?:classification|standing)(?:\s*\([^)]*\))?)
  | (?P<code>\b[A-Z]{2,4}\s?\d{4}\b)
  | (?P<equiv>or\s+equivalent[^,;.)]*)
  | (?P<approval>
        (?:instructor|department|dean|program|school|SSE|SSAH|SBA|CS\ lead)[a-z'\s]*?
        (?:consent|approval|permission)
      | registration\s+by\s+placement\s+test\s+only
      | (?:placement|entrance)\s+test(?:\s+results?)?
      | permission\s+of[^,;.]*
      | strong\s+[a-z]+\s+skills(?:\s*\([^)]*\))?
      | one\s+year\s+of[^,;.]*
    )
  | (?P<lpar>\()
  | (?P<rpar>\))
  | (?P<semi>;)
  | (?P<comma>,)
  | (?P<and>&|\band\b)
  | (?P<or>\bor\b)
  | (?P<dot>\.)
    """,
    re.X | re.I,
)


@dataclass
class ParsedPrereq:
    expr: Expr | None = None
    coreqs: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)  # left out on purpose (approvals)
    ambiguities: list[str] = field(default_factory=list)  # reading chosen
    unrecognized: list[str] = field(default_factory=list)  # text that was not understood
    _macros: list[Expr] = field(default_factory=list, repr=False)


def _code(raw: str) -> str:
    return re.sub(r"\s", "", raw).upper()


def parse_prereq_text(text: str, macros: dict[str, Expr] | None = None) -> ParsedPrereq:
    out = ParsedPrereq()
    text = re.sub(r"\s+", " ", text.replace("’", "'")).strip()
    if not text:
        return out
    for phrase, expr in (macros or {}).items():
        text, hits = re.subn(re.escape(phrase), f"@@{len(out._macros)}@@", text, flags=re.I)
        if hits:
            out._macros.append(expr)

    parts = _KEYWORD.split(text)  # [before, keyword, body, keyword, body, ...]
    if parts[0].strip(" .,"):
        out.unrecognized.append(parts[0].strip())
    segments = [(parts[i].lower(), parts[i + 1].strip()) for i in range(1, len(parts) - 1, 2)]

    prereq_bodies: list[str] = []
    for kind, body in segments:
        if kind.startswith(("pre-", "prereq")):
            key = body.strip(" .,").lower()
            if key and key not in {b.strip(" .,").lower() for b in prereq_bodies}:
                prereq_bodies.append(body)
        else:
            _read_corequisite(body, out)

    exprs = []
    for body in prereq_bodies:
        expr = _read_body(body, out)
        if expr is not None:
            exprs.append(expr)
    if len(prereq_bodies) > 1:
        out.ambiguities.append(
            "several prerequisite lines, all required: " + " | ".join(prereq_bodies)
        )
    # A classification named by a corequisite line joins the prerequisites.
    extra = out.expr
    if extra is not None:
        exprs.append(extra)
    out.expr = _combine("all", exprs)
    return out


def _tokens(body: str, out: ParsedPrereq):
    """Items and separators of `body`: [("code", "CSC2302"), ("sep", "and"), ...]."""
    items: list[tuple[str, str]] = []
    pos = 0
    for m in _TOKEN.finditer(body):
        gap = body[pos : m.start()].strip(" .:")
        if gap:
            out.unrecognized.append(gap)
        pos = m.end()
        kind = m.lastgroup
        if kind == "code":
            items.append(("code", _code(m.group())))
        elif kind == "cobracket":
            # "PHY 1402 (corequisite)": the item before the bracket is a corequisite.
            for i in range(len(items) - 1, -1, -1):
                if items[i][0] == "code":
                    items[i] = ("coreq", items[i][1])
                    break
        elif kind == "klass":
            level = m.group().split()[0].lower()
            if level == "freshman":  # everyone is a freshman at some point: nothing to check
                out.notes.append("freshman classification")
                items.append(("approval", "freshman classification"))
            else:
                items.append(("class", level))
        elif kind == "macro":
            items.append(("expr", out._macros[int(m.group().strip("@"))]))
        elif kind in {"approval", "equiv"}:
            items.append((kind, re.sub(r"\s+", " ", m.group()).strip()))
        elif kind == "school":
            items.append(("school", m.group()))
        elif kind in {"semi", "comma", "and", "or", "lpar", "rpar"}:
            items.append(("sep", kind))
    tail = body[pos:].strip(" .:")
    if tail:
        out.unrecognized.append(tail)
    return items


def _read_corequisite(body: str, out: ParsedPrereq) -> None:
    items = _tokens(body, out)
    classes = [i for k, i in items if k == "class"]
    out.coreqs.extend(i for k, i in items if k == "code" and i not in out.coreqs)
    if any(k == "sep" and v == "or" for k, v in items) and len(out.coreqs) > 1:
        out.ambiguities.append(f"corequisite with alternatives, all required: {body}")
    for k, v in items:
        if k == "approval":
            out.notes.append(v)
    if classes:
        out.expr = _combine(
            "all", [*([out.expr] if out.expr else []), *[{"classification": c} for c in classes]]
        )


def _read_body(body: str, out: ParsedPrereq) -> Expr | None:
    items = _tokens(body, out)

    # Merge "," + "or"/"and" into one separator, remembering the serial comma.
    merged: list[tuple[str, object]] = []
    for kind, value in items:
        if kind == "sep" and value in {"or", "and"} and merged and merged[-1] == ("sep", "comma"):
            merged[-1] = ("sep", value + "!")  # "or!" = comma-or
        else:
            merged.append((kind, value))

    for k, v in merged:
        if k == "coreq" and v not in out.coreqs:
            out.coreqs.append(str(v))
    merged = [(k, v) for k, v in merged if k != "coreq"]
    if any(k == "school" for k, _ in merged):
        out.ambiguities.append(f"school-specific alternatives, any one accepted: {body}")
    merged = [(k, v) for k, v in merged if k != "school"]
    merged = _resolve_parentheses(merged, body, out)

    groups: list[list[tuple[str, object]]] = [[]]
    for kind, value in merged:
        if kind == "sep" and value == "semi":
            groups.append([])
        else:
            groups[-1].append((kind, value))
    exprs = [e for g in groups if (e := _read_group(g, body, out)) is not None]
    return _combine("any", exprs)


def _resolve_parentheses(items: list[tuple[str, object]], body: str, out: ParsedPrereq):
    """Replace each innermost "( ... )" by the one expression it reads as."""
    while True:
        close = next((i for i, (k, v) in enumerate(items) if (k, v) == ("sep", "rpar")), None)
        if close is None:
            break
        open_ = max((i for i in range(close) if items[i] == ("sep", "lpar")), default=None)
        if open_ is None:
            out.unrecognized.append(")")
            items = [it for i, it in enumerate(items) if i != close]
            continue
        inside = list(items[open_ + 1 : close])
        before = items[:open_]
        # "A (or B or C)": the alternatives belong with the item in front of the bracket.
        if inside and inside[0][0] == "sep" and str(inside[0][1]).startswith("or") and before:
            if before[-1][0] != "sep":
                inside = [before.pop(), *inside]
        inner = _read_group(inside, body, out)
        items = [*before, *([("expr", inner)] if inner else []), *items[close + 1 :]]
    if any(k == "sep" and v == "lpar" for k, v in items):
        out.unrecognized.append("(")
        items = [it for it in items if it != ("sep", "lpar")]
    return items


def _read_group(group: list[tuple[str, object]], body: str, out: ParsedPrereq) -> Expr | None:
    # Approvals leave with the separator that attached them; "or equivalent" also takes the
    # item before it (an equivalent course is not on the AUI record).
    cleaned: list[tuple[str, object]] = []
    skip_next_sep = False
    for kind, value in group:
        if kind in {"approval", "equiv"}:
            out.notes.append(str(value))
            if cleaned and cleaned[-1][0] == "sep":
                cleaned.pop()
            if kind == "equiv" and cleaned:
                cleaned.pop()  # the item that had an equivalent
                if cleaned and cleaned[-1][0] == "sep":
                    cleaned.pop()
            else:
                skip_next_sep = not cleaned
            continue
        if kind == "sep" and skip_next_sep:
            skip_next_sep = False
            continue
        skip_next_sep = False
        cleaned.append((kind, value))
    while cleaned and cleaned[0][0] == "sep":
        cleaned.pop(0)
    while cleaned and cleaned[-1][0] == "sep":
        cleaned.pop()
    # A separator may now sit next to another one; keep the first.
    tidy: list[tuple[str, object]] = []
    for kind, value in cleaned:
        if kind == "sep" and tidy and tidy[-1][0] == "sep":
            continue
        tidy.append((kind, value))
    operands = [_operand(v, k) for k, v in tidy if k != "sep"]
    seps = [str(v) for k, v in tidy if k == "sep"]
    if not operands:
        return None

    def op_or(v: str) -> bool:
        return v.startswith("or")

    if not any(op_or(s) for s in seps):
        return _combine("all", operands)
    if all(op_or(s) for s in seps):
        return _combine("any", operands)
    serial = any(s == "or!" for s in seps) and all(s in {"comma", "or", "or!"} for s in seps)
    if serial:
        return _combine("any", operands)

    # Mixed, no serial comma: "or" joins its two neighbours; the rest are all required.
    chunks: list[list[Expr]] = [[operands[0]]]
    for sep, operand in zip(seps, operands[1:], strict=True):
        if op_or(sep):
            chunks[-1].append(operand)
        else:
            chunks.append([operand])
    expr = _combine("all", [_combine("any", c) for c in chunks])
    out.ambiguities.append(f'"{body.strip(" .")}" read as {_show(expr)}')
    return expr


def _operand(value: object, kind: str) -> Expr:
    if kind == "code":
        return {"course": value}
    if kind == "expr":
        return value  # type: ignore[return-value]
    return {"classification": value}


def _combine(op: str, exprs: list[Expr | None]) -> Expr | None:
    flat: list[Expr] = []
    for e in exprs:
        if e is None:
            continue
        for item in e[op] if op in e and len(e) == 1 else [e]:
            if item not in flat:
                flat.append(item)
    if not flat:
        return None
    return flat[0] if len(flat) == 1 else {op: flat}


def _show(expr: Expr) -> str:
    if "course" in expr:
        return expr["course"]
    if "classification" in expr:
        return f"{expr['classification']} classification"
    op, items = next(iter(expr.items()))
    return "(" + f" {op.upper()} ".join(_show(i) for i in items) + ")"


def course_refs(expr: Expr | None) -> list[str]:
    if expr is None:
        return []
    if "course" in expr:
        return [expr["course"]]
    for key in ("all", "any"):
        if key in expr:
            return [c for e in expr[key] for c in course_refs(e)]
    return []


def with_equivalents(expr: Expr | None, equivalents: dict[str, list[str]]) -> Expr | None:
    """Let every course named in `expr` be met by its equivalents too: {course: X} becomes
    {any: [X, equivalents...]} (overrides.yaml `equivalents`, e.g. MTH 2303 for MTH 2320)."""
    if expr is None:
        return None
    if "course" in expr:
        alts = equivalents.get(expr["course"])
        return {"any": [expr, *({"course": a} for a in alts)]} if alts else expr
    for key in ("all", "any"):
        if key in expr:
            return {key: [with_equivalents(e, equivalents) for e in expr[key]]}
    return expr

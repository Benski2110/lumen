"""Stage 2 of the audit engine: plan generation and repair with OR-Tools CP-SAT.

The model places every course a student still needs into a horizon of terms:

- x[c, t] is true when course c is taken in term t (at most once, only in terms
  where it is offered).
- Prerequisite trees (AND/OR, concurrent, placement, classification) must hold in
  the term a course is taken; corequisites in the same or an earlier term (A3).
- y[c, g] assigns a taken course to a requirement group; each course counts toward
  one group only (A15). Open groups (minor, free electives) are filled with
  placeholder slots or already-passed courses.
- Term load stays within the normal maximum (or the overload ceiling if allowed).

Objective, most important first: keep the student's existing plan (repair only),
finish as early as possible, avoid underloaded terms, avoid unneeded courses and
more than two minor/free-elective slots in one term, avoid summer terms, prefer
three core courses and two of the major's own (e.g. CSC) in each fall/spring term
(A42, A43), and spread the load evenly. A separate internship course goes in fall,
never in summer; a combined one shares the capstone's semester (A44). The capstone is
never in a summer and comes last (A14).

Simplifications: a passed course is never retaken to raise its grade; the total
credit rule is left to the validator (groups already sum to the degree total).
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field, replace

from ortools.sat.python import cp_model

from audit.catalog import (
    INTERSESSIONS,
    TERM_ORDER,
    TERMS,
    Catalog,
    Course,
    Degree,
    Group,
    degree_groups,
)
from audit.requirements import (
    PASSING_GRADE,
    AllOf,
    AnyOf,
    CourseReq,
    MinCreditsReq,
    PlacementReq,
    Requirement,
    course_refs,
    earns_credit,
    meets_grade,
)
from audit.schemas import CompletedCourse, Plan, PlanChange, PlannedTerm, PlanResult
from audit.validator import core_courses, validate_plan

# The grade an intersession course counts as while the solver plans around it (a planned course is
# assumed passed, as in the validator).
STAND_IN_GRADE = "A"

# Objective weights. Each tier should outweigh any realistic sum of the tiers below.
# Repair tier: a change to the student's plan outweighs every quality concern below,
# so repair fixes errors without rebalancing light terms or shortening the plan.
W_DROP = 10_000_000  # per course removed from the student's plan
W_MOVE = 2_000_000  # per course moved to another term or added (twice if not needed)
W_LAST = 100_000  # per term until the last used one
W_SHORT = 30_000  # per credit below the term minimum (except the final term)
W_EXTRA = 15_000  # per course taken that counts toward no requirement
W_SUMMER = 4_000  # per summer term used
W_PEAK = 1_000  # per credit of the heaviest fall/spring term
W_SLOTS = 15_000  # per minor/free-elective slot beyond MAX_SLOTS in one term (A22)
W_CORE = 3_000  # per core course below the degree's core_per_term in a fall/spring term (A42)
W_INTERN = 5_000  # separate internship course in spring rather than the fall after a summer (A44)
W_CAP_LAST = 20_000  # per used fall/spring semester after the capstone's (A14)
W_MAJOR = 3_000  # per major-prefix course (e.g. CSC) below MAJOR_PER_TERM, same terms (A43)
W_EARLY = 1  # tie-break: per term of delay, times (5 - course level), so 1000-level
#              courses come first. Without it nothing stops FYE 1101 landing last.

DEFAULT_CAP = 18  # term load cap when the degree gives no bounds for a term
MAX_SLOTS = 2  # placeholder slots per term before W_SLOTS applies
MAJOR_PER_TERM = 2  # preferred courses of the major's own prefix per fall/spring term (A43)
SPEC_SLOT = "SPEC"  # prefix of the placeholder courses that stand in for a specialization (A40)

Slot = tuple[int, str]  # (year, term)
Lit = bool | cp_model.IntVar


class PlannerError(ValueError):
    """The request cannot be planned as given (bad input, not an infeasible plan)."""


@dataclass
class PlanOptions:
    start: Slot | None = None  # first plannable term; defaults to the plan's first term
    max_terms: int = 15
    allow_summer: bool = True
    overload: bool = False
    time_limit: float = 10.0
    forbid: frozenset[str] = frozenset()  # courses that must not be planned
    require: frozenset[str] = frozenset()  # courses that must be planned
    pin: dict[str, Slot] = field(default_factory=dict)  # course -> exact term
    after: dict[str, Slot] = field(default_factory=dict)  # course -> strictly later than
    before: dict[str, Slot] = field(default_factory=dict)  # course -> this term or earlier
    # Planned courses the repair may drop at no cost (e.g. ones only the old
    # specialization needed); kept ones still cost a move if they change term.
    release: frozenset[str] = frozenset()
    # False: only fix errors in the planned terms (moves, missing prerequisites) and
    # leave unmet degree requirements for the student to plan.
    complete: bool = True
    # Terms that are under way: they keep exactly the courses the plan has in them (each pinned
    # where it is) and the solver adds nothing to them, e.g. a semester read from a transcript.
    freeze: frozenset[Slot] = frozenset()


def label(slot: Slot) -> str:
    return f"{slot[1].capitalize()} {slot[0]}"


def term_sequence(start: Slot, count: int, allow_summer: bool) -> list[Slot]:
    year, i = start[0], TERMS.index(start[1])
    slots: list[Slot] = []
    while len(slots) < count:
        if allow_summer or TERMS[i] != "summer":
            slots.append((year, TERMS[i]))
        i += 1
        if i == len(TERMS):
            i, year = 0, year + 1
    return slots


def _urgency(course: Course) -> int:
    """5 for 0000-level courses down to 1 for 4000-level.

    Placeholder slots (minor, free electives) count as 3000-level, so they spread
    through the middle and later years instead of all landing at the end (A22).
    """
    if course.placeholder:
        return 2
    digits = re.search(r"\d", course.code)
    if digits is None:
        return 0
    return max(1, 5 - int(digits.group()))


def solve_plan(catalog: Catalog, plan: Plan, options: PlanOptions | None = None) -> PlanResult:
    """Return a complete plan that keeps as much of `plan.terms` as possible.

    With no terms this generates a plan from scratch; with terms it repairs them.

    The solver plans fall, spring and summer only. A course the student put in an intersession
    stays exactly there: while solving it counts as already taken (for prerequisites,
    requirements and credits), and it is put back in its intersession in the answer.
    """
    options = options or PlanOptions()
    kept = [t for t in plan.terms if t.term in INTERSESSIONS and t.courses]
    if not kept:
        return _Planner(catalog, plan, options).solve()
    standins = [
        CompletedCourse(course=c, grade=STAND_IN_GRADE)
        for t in kept
        for c in t.courses
        if c in catalog.courses
    ]
    regular = plan.model_copy(
        update={
            "terms": [t for t in plan.terms if t.term not in INTERSESSIONS],
            "completed": [*plan.completed, *standins],
        }
    )
    options = _around_intersessions(catalog, plan, kept, options)
    result = _Planner(catalog, regular, options).solve()
    if result.plan is None:
        return result
    answer = result.plan.model_copy(
        update={
            "terms": sorted(
                [*result.plan.terms, *kept], key=lambda t: (t.year, TERM_ORDER.index(t.term))
            ),
            "completed": [c for c in result.plan.completed if c not in standins],
        }
    )
    return result.model_copy(update={"plan": answer, "validation": validate_plan(catalog, answer)})


def _around_intersessions(
    catalog: Catalog, plan: Plan, kept: list[PlannedTerm], options: PlanOptions
) -> PlanOptions:
    """Keep the planning order around intersession courses: what needs one comes after the last
    regular semester before it, and what it needs comes by then."""
    done = {c.course for c in plan.completed}
    after, before = dict(options.after), dict(options.before)
    for t in kept:
        mark = (t.year, TERM_ORDER.index(t.term))
        anchor = max(
            (
                (t.year - (1 if i > mark[1] else 0), r)
                for r in TERMS
                for i in [TERM_ORDER.index(r)]
                if (t.year - (1 if i > mark[1] else 0), i) <= mark
            ),
            key=lambda s: (s[0], TERM_ORDER.index(s[1])),
        )
        slot = (anchor[0], anchor[1])
        for c in t.courses:
            if c not in catalog.courses:
                continue
            for code, course in catalog.courses.items():
                if course.prereq and c in {r.code for r in course_refs(course.prereq)}:
                    old = after.get(code)
                    if old is None or (old[0], TERMS.index(old[1])) < (
                        slot[0],
                        TERMS.index(slot[1]),
                    ):
                        after[code] = slot
            prereq = catalog.courses[c].prereq
            for p in {r.code for r in course_refs(prereq)} if prereq else ():
                if p in done or p not in catalog.courses:
                    continue
                old = before.get(p)
                if old is None or (old[0], TERMS.index(old[1])) > (slot[0], TERMS.index(slot[1])):
                    before[p] = slot
    return replace(options, after=after, before=before)


class _Planner:
    def __init__(self, catalog: Catalog, plan: Plan, options: PlanOptions) -> None:
        self.catalog, self.plan, self.opt = catalog, plan, options
        if options.freeze:
            pins = dict(options.pin)
            for t in plan.terms:
                slot = (t.year, t.term)
                for code in t.courses if slot in options.freeze else ():
                    course = catalog.courses.get(code)
                    if course is not None and t.term in course.offered:
                        pins.setdefault(code, slot)
            self.opt = options = replace(options, pin=pins)

        degree = catalog.degrees.get(plan.program)
        if degree is None:
            raise PlannerError(f"Program {plan.program} is not in the catalog.")
        self.degree = degree
        groups = degree_groups(catalog, degree, plan.minor)
        if plan.specialization:
            spec = degree.specializations.get(plan.specialization)
            if spec is None:
                raise PlannerError(
                    f"{plan.specialization} is not a specialization of {degree.code}."
                )
            groups += spec.groups
        elif degree.specializations:
            groups.append(self._specialization_stand_in(degree))
        self.placements = frozenset(plan.placements)
        self.groups = [g for g in groups if not (g.waived_by and g.waived_by in self.placements)]
        self.core = core_courses(catalog, self.groups)
        # Full courses (3+ SCH, so not labs) of the major's own prefix, and specialization slots.
        self.major = frozenset(
            c
            for c, k in catalog.courses.items()
            if degree.major_prefixes
            and k.credits >= 3
            and (c.startswith(degree.major_prefixes) or (k.placeholder and c.startswith(SPEC_SLOT)))
        )

        for code in [
            *options.forbid,
            *options.require,
            *options.pin,
            *options.after,
            *options.before,
        ]:
            if code not in catalog.courses:
                raise PlannerError(f"{code} is not in the catalog.")

        self._read_history()
        self._read_horizon()
        self._pick_candidates()

    def _specialization_stand_in(self, degree: Degree) -> Group:
        """Placeholder slots for the specialization that is not chosen yet (A40).

        Sized to the smallest specialization, so choosing any of them later only adds
        courses. Without such slots in the catalog the plan cannot be completed.
        """
        courses = self.catalog.courses
        slots = sorted(c for c, k in courses.items() if k.placeholder and c.startswith(SPEC_SLOT))
        smallest = min(sum(g.credits for g in s.groups) for s in degree.specializations.values())
        chosen: list[str] = []
        for code in slots:
            if sum(courses[c].credits for c in chosen) + courses[code].credits <= smallest:
                chosen.append(code)
        if not chosen:
            raise PlannerError(
                f"Choose a specialization to plan: {', '.join(degree.specializations)}."
            )
        return Group(
            id="spec-stand-in",
            name="Specialization (not chosen yet)",
            area="Specialization",
            kind="choose",
            credits=sum(courses[c].credits for c in chosen),
            courses=tuple(chosen),
        )

    # ---------- input ----------

    def _read_history(self) -> None:
        self.history: dict[str, str] = {}
        self.passed: set[str] = set()  # satisfy requirements (C- or better)
        self.credited: set[str] = set()  # already earned their credits; a D or D+ is one (A24)
        for done in self.plan.completed:
            if done.course not in self.catalog.courses:
                raise PlannerError(f"{done.course} is not in the catalog.")
            try:
                ok = meets_grade(done.grade, PASSING_GRADE)
                earned = earns_credit(done.grade)
            except ValueError as e:
                raise PlannerError(f"{done.course}: {e}.") from None
            if ok or done.course not in self.passed:
                self.history[done.course] = done.grade
            if ok:
                self.passed.add(done.course)
            if earned:
                self.credited.add(done.course)
        self.base_credits = sum(
            self.catalog.courses[c].credits
            for c in self.credited
            if self.catalog.courses[c].degree_credit
        )

    def _read_horizon(self) -> None:
        planned = sorted(
            ((t.year, t.term) for t in self.plan.terms if t.courses),
            key=lambda s: (s[0], TERMS.index(s[1])),
        )
        # An empty semester still marks where the student's plan begins.
        every = sorted(
            ((t.year, t.term) for t in self.plan.terms), key=lambda s: (s[0], TERMS.index(s[1]))
        )
        start = self.opt.start or (every[0] if every else None)
        if start is None:
            raise PlannerError("A first semester is needed when the plan has no semesters.")
        # Long enough to reach any term the plan or the options mention.
        reach = term_sequence(start, self.opt.max_terms + 60, self.opt.allow_summer)
        index = {s: i for i, s in enumerate(reach)}
        mentioned = [*planned, *self.opt.pin.values()]
        for slot in mentioned:
            if slot not in index:
                raise PlannerError(f"{label(slot)} is outside the planning horizon.")
        count = max([self.opt.max_terms, *(index[s] + 1 for s in mentioned)])
        self.slots = reach[:count]
        self.index = {s: i for i, s in enumerate(self.slots)}

        # Where each course sits in the student's current plan (first occurrence wins).
        self.prev: dict[str, int] = {}
        for term in self.plan.terms:
            for code in term.courses:
                self.prev.setdefault(code, self.index[(term.year, term.term)])

    def _eligible(self, group) -> list[str]:
        courses = self.catalog.courses
        if group.kind == "all":
            return list(group.courses)
        if group.kind == "open":
            # The language slot (LANG1, A45) only ever stands in for French.
            codes = [
                c
                for c, k in courses.items()
                if (k.placeholder and not c.startswith("LANG")) or c in self.passed
            ]
            # Specialization slots fill only a specialization's own open group (A34, A40).
            if not group.id.startswith("spec"):
                codes = [c for c in codes if not c.startswith(SPEC_SLOT)]
        else:
            codes = list(group.courses)
            if group.pattern:
                codes += [c for c in courses if group.pattern.match(c)]
        return [
            c
            for c in dict.fromkeys(codes)
            if courses[c].degree_credit
            and courses[c].credits > 0
            # A record-only course (an SL component) is never planned, but a completed one counts.
            and (not courses[c].record_only or c in self.passed)
        ]

    def _pick_candidates(self) -> None:
        catalog, forbid = self.catalog, self.opt.forbid
        roots = [c for g in self.groups for c in self._eligible(g)]
        roots += [c for c in self.prev if c in catalog.courses]
        roots += [*self.opt.require, *self.opt.pin]
        seen: set[str] = set()
        stack = [c for c in roots if c not in forbid]
        while stack:
            code = stack.pop()
            if code in seen:
                continue
            seen.add(code)
            course = catalog.courses[code]
            refs = [r.code for r in course_refs(course.prereq)] if course.prereq else []
            stack += [r for r in [*refs, *course.coreqs] if r not in forbid and r not in seen]
        # A record-only course is never planned by the planner itself (a stand-in the student took,
        # like FRN 1208 for FRN 1308, A72): it is a candidate only where the plan already has it.
        keep = {*self.prev, *self.opt.require, *self.opt.pin}
        self.candidates = sorted(
            c
            for c in seen
            if c not in self.passed and not (catalog.courses[c].record_only and c not in keep)
        )

    # ---------- model ----------

    def solve(self) -> PlanResult:
        m = self.m = cp_model.CpModel()
        self.x: dict[tuple[str, int], cp_model.IntVar] = {}
        self.by_course: dict[str, list[cp_model.IntVar]] = {}
        self._lits: dict[tuple, Lit] = {}
        self._build_placement_vars()
        for (code, t), v in self.x.items():
            course = self.catalog.courses[code]
            if course.prereq:
                self._require(v, self._lit(course.prereq, t))
            for coreq in course.coreqs:
                self._require(v, self._coreq_lit(coreq, t))
        objective = self._build_groups() + self._build_terms() + self._build_keep()
        objective += self._build_internship()
        m.Minimize(objective)

        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = self.opt.time_limit
        solver.parameters.num_workers = 8
        solver.parameters.random_seed = 1
        # Stop once only the ordering tie-break could still improve; proving that
        # last tier optimal can take seconds and does not change the plan materially.
        solver.parameters.absolute_gap_limit = W_PEAK - 1
        status = solver.Solve(m)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            start, end = label(self.slots[0]), label(self.slots[-1])
            reason = (
                "No plan meets every rule"
                if status == cp_model.INFEASIBLE
                else ("No plan was found in the time limit")
            )
            return PlanResult(
                status="infeasible" if status == cp_model.INFEASIBLE else "unknown",
                message=f"{reason} between {start} and {end}. Try more semesters, summer "
                "semesters, or an overload.",
            )
        return self._result(solver, "optimal" if status == cp_model.OPTIMAL else "feasible")

    def _build_placement_vars(self) -> None:
        for code in self.candidates:
            course = self.catalog.courses[code]
            pin = self.index[self.opt.pin[code]] if code in self.opt.pin else None
            after = self.opt.after.get(code)
            before = self.opt.before.get(code)
            vs = []
            for t, (year, term) in enumerate(self.slots):
                if term not in course.offered or (pin is not None and t != pin):
                    continue
                if (year, term) in self.opt.freeze and self.opt.pin.get(code) != (year, term):
                    continue  # a term under way takes nothing new
                if code == self.degree.capstone and term == "summer":
                    continue  # the capstone needs a full semester (A14)
                if after and (year, TERMS.index(term)) <= (after[0], TERMS.index(after[1])):
                    continue
                if before and (year, TERMS.index(term)) > (before[0], TERMS.index(before[1])):
                    continue
                v = self.m.NewBoolVar(f"x[{code},{t}]")
                self.x[code, t] = v
                vs.append(v)
            self.m.AddAtMostOne(vs)
            self.by_course[code] = vs
            if code in self.opt.require or code in self.opt.pin:
                self.m.AddBoolOr(vs)
        self._break_placeholder_symmetry()

    def _break_placeholder_symmetry(self) -> None:
        """Equal-credit placeholder slots are interchangeable; use them in code order."""
        by_credits: dict[int, list[str]] = defaultdict(list)
        for code in self.candidates:
            course = self.catalog.courses[code]
            if (
                course.placeholder
                and not code.startswith("LANG")  # not interchangeable with the others (A45)
                and code not in self.prev
                and code not in self.opt.pin
            ):
                by_credits[course.credits].append(code)
        horizon = len(self.slots)
        for codes in by_credits.values():
            for a, b in zip(codes, codes[1:], strict=False):
                # b only if a; and if b is taken, a is no later than b.
                self.m.Add(self._taken(b) <= self._taken(a))
                self.m.Add(self._when(a) <= self._when(b) + horizon * (1 - self._taken(b)))

    def _when(self, code: str):
        """Index of the term `code` is taken in (0 if it is not taken)."""
        return sum(t * self.x[code, t] for t in range(len(self.slots)) if (code, t) in self.x)

    def _taken(self, code: str):
        return 1 if code in self.passed else sum(self.by_course.get(code, []))

    def _require(self, v: cp_model.IntVar, lit: Lit) -> None:
        if lit is False:
            self.m.Add(v == 0)
        elif lit is not True:
            self.m.AddImplication(v, lit)

    def _at_least_one(self, vs: list) -> Lit:
        """A literal that, when true, forces at least one of `vs` (False if empty)."""
        if not vs:
            return False
        b = self.m.NewBoolVar("")
        self.m.AddBoolOr(vs).OnlyEnforceIf(b)
        return b

    def _lit(self, req: Requirement, t: int) -> Lit:
        """A literal that implies `req` holds at the start of term t.

        Only the forward direction is encoded; literals appear solely as consequences
        of placement variables, so the solver never benefits from setting one falsely.
        """
        key = (req, t)
        if key in self._lits:
            return self._lits[key]
        match req:
            case CourseReq(code, min_grade, concurrent):
                if code in self.history and meets_grade(
                    self.history[code], min_grade or PASSING_GRADE
                ):
                    lit = True
                else:
                    last = t if concurrent else t - 1
                    lit = self._at_least_one(
                        [self.x[code, s] for s in range(last + 1) if (code, s) in self.x]
                    )
            case PlacementReq(name):
                lit = name in self.placements
            case MinCreditsReq(credits):
                lit = self._credits_lit(credits, t)
            case AllOf(items):
                lits = [self._lit(i, t) for i in items]
                lits = [lit for lit in lits if lit is not True]
                if any(lit is False for lit in lits):
                    lit = False
                elif not lits:
                    lit = True
                else:
                    lit = self.m.NewBoolVar("")
                    for item in lits:
                        self.m.AddImplication(lit, item)
            case AnyOf(items):
                lits = [self._lit(i, t) for i in items]
                lit = (
                    True
                    if any(x is True for x in lits)
                    else self._at_least_one([x for x in lits if x is not False])
                )
        self._lits[key] = lit
        return lit

    def _credits_lit(self, credits: int, t: int) -> Lit:
        if self.base_credits >= credits:
            return True
        terms = [
            (self.catalog.courses[c].credits, self.x[c, s])
            for c in self.candidates
            if self.catalog.courses[c].degree_credit and c not in self.credited
            for s in range(t)
            if (c, s) in self.x
        ]
        if self.base_credits + sum(cr for cr, _ in terms) < credits:
            return False
        b = self.m.NewBoolVar("")
        self.m.Add(self.base_credits + sum(cr * v for cr, v in terms) >= credits).OnlyEnforceIf(b)
        return b

    def _coreq_lit(self, code: str, t: int) -> Lit:
        if code in self.history:
            return True
        return self._at_least_one([self.x[code, s] for s in range(t + 1) if (code, s) in self.x])

    def _build_groups(self):
        """Assign courses to requirement groups; return the cost of unneeded courses."""
        m, courses = self.m, self.catalog.courses
        assigned: dict[str, list[cp_model.IntVar]] = defaultdict(list)
        for group in self.groups:
            ys = []
            for code in self._eligible(group):
                y = m.NewBoolVar(f"y[{code},{group.id}]")
                m.Add(y <= self._taken(code))
                assigned[code].append(y)
                ys.append((courses[code].credits if courses[code].degree_credit else 0, y))
            if group.kind != "all":
                # A course counts toward a choice only if the group would fall short without
                # it; anything beyond is an unneeded course (and costs as one), so preferences
                # such as A43 cannot pile extra electives into a group for free.
                for cr, y in ys:
                    if cr:
                        m.Add(sum(c * v for c, v in ys) - cr <= group.credits - 1).OnlyEnforceIf(y)
            if not self.opt.complete:
                continue
            if group.kind == "all":
                for _, y in ys:
                    m.Add(y == 1)
            else:
                m.Add(sum(cr * y for cr, y in ys) >= group.credits)
        for ys in assigned.values():
            m.AddAtMostOne(ys)

        cost = 0
        wanted = (set(self.prev) - self.opt.release) | self.opt.require | set(self.opt.pin)
        # Repairing: an unneeded course is an unrequested change to the student's plan.
        weight = W_MOVE if self.prev else W_EXTRA
        for code in self.candidates:
            if code in wanted or not self.by_course[code]:
                continue
            extra = m.NewBoolVar(f"extra[{code}]")
            m.Add(self._taken(code) - sum(assigned.get(code, [])) <= extra)
            cost += weight * extra
        return cost

    def _build_terms(self):
        m = self.m
        last = m.NewIntVar(0, len(self.slots) - 1, "last")
        peak = m.NewIntVar(0, 40, "peak")
        used, loads, cost = [], [], 0
        self.used = used
        for t, (_, term) in enumerate(self.slots):
            here = [(c, v) for (c, s), v in self.x.items() if s == t]
            load = sum(self.catalog.courses[c].credits * v for c, v in here)
            bounds = self.degree.term_credits.get(term)
            cap = (
                DEFAULT_CAP
                if bounds is None
                else (bounds.overload_max if self.opt.overload else bounds.max)
            )
            m.Add(load <= cap)
            u = m.NewBoolVar(f"used[{t}]")
            for _, v in here:
                m.AddImplication(v, u)
            m.Add(last >= t).OnlyEnforceIf(u)
            if term == "summer":
                cost += W_SUMMER * u
            else:
                m.Add(peak >= load)
                # Preferences for every used fall/spring term, the last one too: three core
                # courses (A42) and two of the major's own prefix (A43).
                if self.degree.core_per_term:
                    cost += self._few(
                        u, here, self.core, self.degree.core_per_term, W_CORE, f"core[{t}]"
                    )
                if self.major:
                    cost += self._few(u, here, self.major, MAJOR_PER_TERM, W_MAJOR, f"major[{t}]")
            used.append(u)
            loads.append((load, bounds.min if bounds else 0))
            cost += sum(W_EARLY * t * _urgency(self.catalog.courses[c]) * v for c, v in here)
            slots = [v for c, v in here if self.catalog.courses[c].placeholder]
            if len(slots) > MAX_SLOTS:
                over = m.NewIntVar(0, len(slots), f"slots_over[{t}]")
                m.Add(over >= sum(slots) - MAX_SLOTS)
                cost += W_SLOTS * over

        # Shortfall below the minimum load counts for every used term but the last.
        for t, (load, minimum) in enumerate(loads):
            if minimum <= 0 or t == len(self.slots) - 1:
                continue
            later = m.NewBoolVar(f"later[{t}]")
            for u in used[t + 1 :]:
                m.AddImplication(u, later)
            gate = m.NewBoolVar(f"gate[{t}]")
            m.AddBoolOr([used[t].Not(), later.Not(), gate])
            short = m.NewIntVar(0, minimum, f"short[{t}]")
            m.Add(short >= minimum - load).OnlyEnforceIf(gate)
            cost += W_SHORT * short
        return cost + W_LAST * last + W_PEAK * peak + self._capstone_last()

    def after_capstone(self) -> list[int]:
        """The semesters that count against a capstone placed before them: fall and spring
        only, since a summer after the capstone is allowed (Mentor Admins, 2026-10-18; A14)."""
        return [t for t in range(1, len(self.slots)) if self.slots[t][1] != "summer"]

    def _capstone_last(self):
        """Cost of semesters after the capstone: it belongs in the student's last regular
        semester."""
        cap = self.degree.capstone
        if cap not in self.by_course:
            return 0
        m, cost = self.m, 0
        for t in self.after_capstone():
            before = sum(self.x[cap, s] for s in range(t) if (cap, s) in self.x)
            after = m.NewBoolVar(f"after_cap[{t}]")
            m.Add(after >= self.used[t] + before - 1)
            cost += W_CAP_LAST * after
        return cost

    def _few(self, used, here, codes, want: int, weight: int, name: str):
        """Cost of a used term holding fewer than `want` of `codes`."""
        few = self.m.NewIntVar(0, want, f"few_{name}")
        self.m.Add(few >= want * used - sum(v for c, v in here if c in codes))
        return weight * few

    def _build_internship(self):
        """Internship and capstone (A44); return the cost of a separate internship off-fall.

        The internship course is never registered in a summer: separate, the summer is the
        internship itself and the course follows (preferably in fall); combined, it is
        taken with the capstone in the same fall or spring semester.
        """
        m, intern, cap = self.m, self.degree.internship, self.degree.capstone
        if intern not in self.by_course:  # no internship in this program, or already passed
            return 0
        for (code, t), v in self.x.items():
            if code == intern and self.slots[t][1] == "summer":
                m.Add(v == 0)
        if self.plan.internship == "combined" and cap in self.by_course:
            for t in range(len(self.slots)):
                a, b = self.x.get((intern, t)), self.x.get((cap, t))
                if a is not None and b is not None:
                    m.Add(a == b)
                elif a is not None or b is not None:
                    m.Add((a if a is not None else b) == 0)
            return 0
        return sum(
            W_INTERN * v
            for (code, t), v in self.x.items()
            if code == intern and self.slots[t][1] == "spring"
        )

    def _build_keep(self):
        cost = 0
        for code, t in self.prev.items():
            if code not in self.catalog.courses or code in self.passed:
                continue
            taken = self._taken(code)
            if code in self.opt.release:
                # Free to drop; keeping one costs a little, so it stays only when it
                # still does a job no kept course could.
                cost += W_EXTRA * taken
            else:
                cost += W_DROP * (1 - taken)
            cost += W_MOVE * (taken - self.x.get((code, t), 0))
        if self.prev:
            # Every course added to the student's plan is a change too. Without this an
            # added course costs nothing once it counts toward an open group (minor, free
            # electives), so repairs could pile in courses that push out kept placeholders.
            for code in self.candidates:
                if code not in self.prev and code not in self.passed:
                    cost += W_MOVE * self._taken(code)
        return cost

    # ---------- output ----------

    def _result(self, solver: cp_model.CpSolver, status: str) -> PlanResult:
        placed: dict[int, list[str]] = defaultdict(list)
        for (code, t), v in self.x.items():
            if solver.Value(v):
                placed[t].append(code)
        terms = [
            PlannedTerm(term=self.slots[t][1], year=self.slots[t][0], courses=sorted(placed[t]))
            for t in sorted(placed)
        ]
        plan = self.plan.model_copy(update={"terms": terms})

        before = {code: label(self.slots[t]) for code, t in self.prev.items()}
        after = {code: term.label for term in terms for code in term.courses}
        changes = [
            PlanChange(course=c, kind="removed", before=before[c]) for c in before if c not in after
        ]
        changes += [
            PlanChange(course=c, kind="moved", before=before[c], after=after[c])
            for c in before
            if c in after and before[c] != after[c]
        ]
        changes += [
            PlanChange(course=c, kind="added", after=after[c]) for c in after if c not in before
        ]
        return PlanResult(
            status=status,
            plan=plan,
            validation=validate_plan(self.catalog, plan),
            changes=changes,
        )

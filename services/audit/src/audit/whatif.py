"""What-If scenarios: apply hypothetical changes to a plan, then repair it."""

from __future__ import annotations

from dataclasses import replace

from audit.catalog import Catalog
from audit.planner import PlannerError, PlanOptions, solve_plan
from audit.schemas import (
    AddCourse,
    DropCourse,
    FailCourse,
    Plan,
    SwitchSpecialization,
    WhatIfChange,
    WhatIfResult,
)
from audit.validator import validate_plan


def run_whatif(
    catalog: Catalog,
    plan: Plan,
    changes: list[WhatIfChange],
    options: PlanOptions | None = None,
) -> WhatIfResult:
    """Validate `plan` as it stands, then repair it under `changes`.

    The planned terms stay as the starting point, so the repair keeps everything the
    changes do not force to move, and the reported diff is against the original plan.
    """
    options = options or PlanOptions()
    scenario = plan.model_copy(deep=True)
    forbid, require = set(options.forbid), set(options.require)
    pin, after = dict(options.pin), dict(options.after)
    release = set(options.release)

    for change in changes:
        match change:
            case SwitchSpecialization(specialization=spec):
                # Courses only the old specialization asked for may be dropped. # A21
                release |= _spec_courses(catalog, plan.program, scenario.specialization)
                release -= _spec_courses(catalog, plan.program, spec)
                scenario.specialization = spec
            case DropCourse(course=code):
                forbid.add(code)
                require.discard(code)
                pin.pop(code, None)
            case AddCourse(course=code, term=term):
                forbid.discard(code)
                if term:
                    pin[code] = (term.year, term.term)
                else:
                    require.add(code)
            case FailCourse(course=code):
                where = next((t for t in plan.terms if code in t.courses), None)
                if where is None:
                    raise PlannerError(f"{code} is not in the plan, so it cannot be failed.")
                after[code] = (where.year, where.term)

    options = replace(
        options,
        forbid=frozenset(forbid),
        require=frozenset(require),
        pin=pin,
        after=after,
        release=frozenset(release - require - set(pin)),
    )
    return WhatIfResult(
        baseline=validate_plan(catalog, plan),
        scenario=solve_plan(catalog, scenario, options),
    )


def _spec_courses(catalog: Catalog, program: str, spec: str | None) -> set[str]:
    degree = catalog.degrees.get(program)
    if degree is None or spec not in degree.specializations:
        return set()
    return {c for g in degree.specializations[spec].groups for c in g.courses}

# Load tests

Locust scenario for the audit service: mentors editing plans (`/validate`, `/plan/needed`)
and the occasional What-If. Target: `/validate` p95 at most 200 ms. Run `make loadtest`; the
method and the results are in docs/LOADTEST.md.

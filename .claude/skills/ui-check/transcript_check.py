"""Transcript import smoke test. Needs the audit service (8001) and `next dev`.

    uv run --with playwright python transcript_check.py <scratch-dir> <transcript.pdf>

Pass a real AUI unofficial transcript PDF. Screenshots show its contents, so they go in the
scratch directory, never the repo."""

import sys

from playwright.sync_api import sync_playwright
from session import launch, reload_when_saved, sign_in_fresh

out, pdf = sys.argv[1], sys.argv[2]
errors = []

with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={"width": 1500, "height": 1000})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))
    requests = []
    pg.on("request", lambda r: requests.append((r.method, r.url)))

    sign_in_fresh(pg)
    pg.goto("http://localhost:3000/planner?testing=1")  # shows Plan settings
    pg.get_by_label("Transcript PDF").set_input_files(pdf)
    dialog = pg.locator("dialog[open]")
    dialog.wait_for(timeout=30000)
    print("ok  dialog opened:", dialog.locator("section[aria-label='Completed courses'] h3").inner_text())
    pg.screenshot(path=f"{out}/transcript_dialog.png")

    # Nothing about the file may have been sent anywhere (the planner's autosave of the plan to
    # the users service is not the file).
    uploads = [r for r in requests if r[0] == "POST" and "localhost:3000" not in r[1] and "8001" not in r[1]
               and not r[1].startswith("http://localhost:8002/plans")]
    assert not uploads, uploads
    print("ok  no upload requests")

    selects = dialog.locator("select[aria-label^='What ']")
    n = selects.count()
    for i in range(n):
        selects.nth(i).select_option("minor" if i < 3 else "free")
    print(f"ok  chose slots for {n} outside-catalog courses")
    dialog.get_by_role("button", name="Add to plan").click()
    pg.locator("dialog[open]").wait_for(state="detached", timeout=5000)
    note = pg.locator("p[role=status]").first.inner_text()
    print("ok  imported:", note)
    pg.wait_for_timeout(1200)
    pg.screenshot(path=f"{out}/transcript_planner.png", full_page=False)

    reload_when_saved(pg)
    pg.wait_for_selector("text=Completed")
    print("ok  completed courses persist after reload")
    gpa = pg.get_by_label("Plan summary").locator("div", has=pg.locator("dt", has_text="GPA")).last
    pg.wait_for_timeout(1500)  # the number counts up
    print("    header GPA after import:", " ".join(gpa.inner_text().split()), "(compare with the transcript's Career Totals)")

    # Clear lives in the folded Plan settings (layout B): declining the confirmation changes
    # nothing; accepting empties everything.
    semesters = "section[aria-label='Planned semesters'] article h3"
    pg.locator("p", has_text="Plan settings").locator("..").get_by_role("button", name="Edit").click()
    clear = pg.get_by_role("button", name="Clear the whole plan")
    # The confirmation is Lumen's own dialog (components/ui/ConfirmDialog.tsx), not the browser's.
    clear.click()
    sure = pg.get_by_role("dialog", name="Clear the whole plan?")
    sure.wait_for()
    sure.get_by_role("button", name="Cancel").click()
    sure.wait_for(state="hidden")
    assert pg.locator(semesters).count() > 1
    print("ok  Clear, declined: nothing changed")
    clear.click()
    sure.wait_for()
    sure.get_by_role("button", name="Clear plan").click()
    pg.wait_for_timeout(600)
    headings = pg.locator(semesters).all_inner_texts()
    assert all(h == "Completed" for h in headings), headings
    assert pg.get_by_label("Specialization").first.input_value() == ""
    reload_when_saved(pg)
    pg.wait_for_selector("text=Completed")
    assert pg.locator(semesters).all_inner_texts() == ["Completed"]
    print("ok  Clear, accepted: no semesters, no completed courses, no specialization; stays cleared after reload")
    b.close()

print("console problems:", errors or "none")

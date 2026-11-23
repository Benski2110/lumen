"""Catalog edition and program selection smoke test. Needs the audit service (8001) and
`next dev`. Run: uv run --with playwright python editions_check.py <scratch-dir>"""

import sys

from playwright.sync_api import sync_playwright
from session import launch, reload_when_saved, sign_in_fresh

out = sys.argv[1]
errors = []

with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(viewport={"width": 1500, "height": 1000})
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errors.append(str(e)))

    sign_in_fresh(pg)
    pg.goto("http://localhost:3000/planner?testing=1")  # shows Plan settings
    catalog = pg.get_by_label("Catalog", exact=True)
    catalog.wait_for()
    options = catalog.locator("option").all_inner_texts()
    assert len(options) >= 2, options
    print("ok  catalog editions:", options)

    # The newest published edition: a provisional one (A75) is chosen by hand and has only BSCSC.
    published = [i for i, t in enumerate(options) if "provisional" not in t]
    catalog.select_option(index=published[-1])  # the newest published
    program = pg.get_by_label("Program")
    programs = program.locator("option").all_inner_texts()
    assert any("General Engineering" in t for t in programs), programs
    print("ok  newest edition offers:", programs)

    program.select_option(label=[t for t in programs if "General Engineering" in t][0])
    area = pg.get_by_label("Thematic area").first
    area.wait_for()
    print("ok  engineering programs say 'Thematic area':", area.locator("option").all_inner_texts())
    area.select_option(label="Mechatronics")
    pg.get_by_role("tab", name="Requirements").click()
    pg.wait_for_selector("text=Mechatronics (required)")
    print("ok  Requirements tab shows the thematic area's groups")
    pg.screenshot(path=f"{out}/editions.png")

    reload_when_saved(pg)
    pg.get_by_label("Program").wait_for()
    assert "General Engineering" in pg.get_by_label("Program").locator("option:checked").inner_text()
    print("ok  program and edition persist after reload")

    # SSAH programs (2025-2026): concentrations, and the SSAH Core in the Requirements tab.
    program = pg.get_by_label("Program")
    tpm = [t for t in program.locator("option").all_inner_texts() if "Territorial Planning" in t]
    assert tpm, "BSTPM missing from the newest edition"
    program.select_option(label=tpm[0])
    conc = pg.get_by_label("Concentration").first
    conc.wait_for()
    conc.select_option(label="Applied Geographic Information Systems")
    pg.get_by_role("tab", name="Requirements").click()
    pg.wait_for_selector("text=SSAH Core")
    pg.wait_for_selector("text=Applied GIS (required)")
    print("ok  SSAH program: concentration select and SSAH Core requirement")
    pg.screenshot(path=f"{out}/editions-ssah.png")

    # BBA (2025-2026): a concentration new in Fall 2025, and the Business Core requirement.
    bba = [t for t in program.locator("option").all_inner_texts() if "Business Administration" in t]
    assert bba, "BBA missing from the newest edition"
    program.select_option(label=bba[0])
    conc = pg.get_by_label("Concentration").first
    conc.wait_for()
    conc.select_option(label="Technology and Innovation Management")
    pg.wait_for_selector("text=Business Major Common Core")
    pg.wait_for_selector("text=Technology and Innovation Management (required)")
    print("ok  BBA: concentration select and Business Core requirement")
    pg.screenshot(path=f"{out}/editions-bba.png", full_page=True)
    b.close()

print("console problems:", errors or "none")

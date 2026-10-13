"""Write an INVENTED AUI-style unofficial transcript PDF from text pieces (page, x, y, text).

    uv run --with reportlab python make_transcript.py pieces.json out.pdf

The pieces come from frontend/src/lib/transcript/fixture.ts (buildTranscript), so the PDF has
the geometry the parser expects. For driving the import dialog with a student at a chosen
point in the degree, without a real record."""

import json
import sys

from reportlab.pdfgen import canvas

pieces = json.load(open(sys.argv[1]))
pdf = canvas.Canvas(sys.argv[2], pagesize=(852, 1800))
pdf.setFont("Helvetica", 9)
page = 1
for piece in sorted(pieces, key=lambda p: p["page"]):
    while piece["page"] > page:
        pdf.showPage()
        pdf.setFont("Helvetica", 9)
        page += 1
    pdf.drawString(piece["x"], piece["y"], piece["text"])
pdf.save()

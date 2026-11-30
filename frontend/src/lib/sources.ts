// Where an Ask Lumen source can be read. The link comes from this fixed table, keyed by the
// document's name; nothing the model or the server writes is ever used as an address.
// Page numbers in the library are PDF page numbers, so "#page=N" opens the right page.

const DOCUMENTS: { match: (document: string) => boolean; url: string; paged: boolean }[] = [
  {
    // The 2026 catalog (cover 2025-2026). The file AUI first published under another name is
    // gone from aui.ma; this is the same catalog, and the pages line up (checked p. 105, p. 236).
    match: (d) => d === "AUI Academic Catalog 2026",
    url: "https://aui.ma/hubfs/Academic%20Catalog-2026-Nov04.pdf",
    paged: true,
  },
  {
    match: (d) => d === "AUI Academic Catalog 2024-2025",
    url: "https://aui.ma/hubfs/Academic%20Catalog%202024-2025%20V2.pdf",
    paged: true,
  },
  {
    match: (d) => d === "AUI Student Handbook 2026-2027",
    url: "https://aui.ma/hubfs/2026-2027_Student_Handbook_Updated.pdf",
    paged: true,
  },
  {
    // A page or two, so no page number is needed.
    match: (d) => d.startsWith("AUI Academic Calendar 2026-2027"),
    url: "https://aui.ma/hubfs/Academic_Calendar_2026-2027_Revised%20Nov%2027.pdf",
    paged: false,
  },
];

/** The address of the document page a source comes from, or null when there is none to open
 * (an unknown document, or a source that names no page, such as a program's rules). */
export function sourceUrl(s: { page: number | null; document: string }): string | null {
  const doc = DOCUMENTS.find((d) => d.match(s.document));
  if (!doc) return null;
  if (!doc.paged) return doc.url;
  return s.page && s.page > 0 ? `${doc.url}#page=${s.page}` : null;
}

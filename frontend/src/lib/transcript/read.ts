// Reads a transcript PDF in the browser with pdf.js. The file never leaves the device: it is
// turned into positioned text pieces here and only those go to the parser.

import type { TextPiece } from "./parse";

export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 30;

export class TranscriptFileError extends Error {}

// A scanned or photographed transcript (the official copy, for instance) holds pictures of the
// pages and no text; the import then reads it with OCR (ocr.ts, scan.ts) and asks the mentor to
// check every row.
export const SCANNED_PDF = "This PDF is a scan (a picture of the pages).";
export class ScannedPdfError extends TranscriptFileError {}

export function requireText(pieces: TextPiece[]): TextPiece[] {
  if (pieces.length === 0) throw new ScannedPdfError(SCANNED_PDF);
  return pieces;
}

export async function readPdfPieces(file: File): Promise<TextPiece[]> {
  if (file.size > MAX_BYTES) throw new TranscriptFileError("That file is too large for a transcript.");
  if (file.type && file.type !== "application/pdf") {
    throw new TranscriptFileError("Choose the transcript as a PDF file.");
  }

  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    await task.destroy();
    const locked = (e as { name?: string }).name === "PasswordException";
    throw new TranscriptFileError(
      locked ? "That PDF is password protected." : "That file could not be opened as a PDF.",
    );
  }
  if (doc.numPages > MAX_PAGES) {
    await task.destroy();
    throw new TranscriptFileError("That PDF has too many pages for a transcript.");
  }

  const pieces: TextPiece[] = [];
  try {
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent();
      for (const item of content.items) {
        if ("str" in item && item.str.trim()) {
          pieces.push({ page, x: item.transform[4], y: item.transform[5], text: item.str });
        }
      }
    }
  } finally {
    await task.destroy();
  }
  return requireText(pieces);
}

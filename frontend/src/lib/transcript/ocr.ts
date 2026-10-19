// OCR for scanned transcripts, in the browser: pdf.js draws each page, tesseract.js reads the
// words. The file stays on the device; tesseract.js only downloads its own program and English
// model (from the jsDelivr CDN) the first time. scan.ts turns the words into rows.

import type { OcrPage } from "./scan";

const SCALE = 2; // about 150 dpi on a letter page: the scan's own resolution

export async function ocrPdf(file: File, progress: (done: number, total: number) => void): Promise<OcrPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const { createWorker } = await import("tesseract.js");

  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const worker = await createWorker("eng");
  const pages: OcrPage[] = [];
  try {
    const doc = await task.promise;
    progress(0, doc.numPages);
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: SCALE });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser cannot draw the PDF pages.");
      await page.render({ canvas, canvasContext: context, viewport }).promise;

      const { data } = await worker.recognize(canvas, {}, { blocks: true });
      // Tesseract's own lines (it follows the baseline); scan.ts splits them into the two columns.
      const lines = (data.blocks ?? []).flatMap((b) =>
        b.paragraphs.flatMap((p) =>
          p.lines.map((l) => l.words.map((w) => ({ text: w.text, confidence: w.confidence, ...w.bbox }))),
        ),
      );
      pages.push({ page: n, width: canvas.width, lines });
      canvas.width = canvas.height = 0; // free the pixels
      progress(n, doc.numPages);
    }
  } finally {
    await worker.terminate();
    await task.destroy();
  }
  return pages;
}

/* Gets the text out of a PDF, with Mozilla's PDF.js. Built as a file of its own, which the app loads when
   someone picks a PDF. */
import { PDFWorker, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { Piece } from '../model/statementLines.ts';

const MAX_PAGES = 100;

export async function readPieces(data: ArrayBuffer, port: Worker): Promise<Piece[]> {
  const worker = PDFWorker.create({ port });
  const pdf = await getDocument({
    data,
    worker,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    useWasm: false,
    verbosity: 0,
  }).promise;
  if (pdf.numPages > MAX_PAGES) {
    throw Object.assign(new Error('Too many pages'), { name: 'TooLong' });
  }
  const pieces: Piece[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { transform } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    for (const item of items) {
      if (!('str' in item) || !item.str.trim()) {
        continue;
      }
      const [a, b, c, d, e, f] = multiply(transform, item.transform);
      const height = Math.hypot(c, d);
      const isUpright = a > 0 && Math.abs(b) < 0.1 * a;
      if (isUpright && height) {
        pieces.push({ text: item.str, page: n, x: e, right: e + item.width, y: f, height });
      }
    }
  }
  return pieces;
}

type Matrix = [number, number, number, number, number, number];
/** The place of an item on the page as shown, which may be turned. */
function multiply(outer: number[], inner: number[]): Matrix {
  const [a, b, c, d, e, f] = outer as Matrix;
  const [p, q, r, s, t, u] = inner as Matrix;
  return [a * p + c * q, b * p + d * q, a * r + c * s, b * r + d * s, a * t + c * u + e, b * t + d * u + f];
}

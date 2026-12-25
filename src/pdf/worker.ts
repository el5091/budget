/* Takes PDF files apart, away from the page. The page's load rules do not reach a worker, so what could
   send or store anything is switched off first. */
import './noNetwork.ts';
import 'pdfjs-dist/legacy/build/pdf.worker.min.mjs';

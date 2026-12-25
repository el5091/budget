/* Reading a PDF statement on this device. The reader is large, so it loads only when it is needed. */
import { withTimeout } from '../lib/async.ts';
import { linesOf } from '../model/statementLines.ts';
import { readStatement } from '../model/statement.ts';
import type { Statement } from '../model/statement.ts';

/** Filled in by the build: the files' names change with their contents. */
declare const PDF_READER: string;
declare const PDF_WORKER: string;

const LONGEST_WAIT = 60_000;
/** Fewer pieces of text than this on a statement means that its pages are pictures. */
const FEWEST_PIECES = 5;

export const isPdf = async (file: File) => (await file.slice(0, 1024).text()).includes('%PDF-');

export type PdfProblem = 'no-reader' | 'locked' | 'too-long' | 'damaged' | 'picture' | 'nothing-found';

let running: Worker | null = null;
/** Stops reading, and forgets the file. */
export function stopReading() {
  running?.terminate();
  running = null;
}

export async function readPdfStatement(file: File): Promise<Statement | PdfProblem> {
  stopReading();
  let reader: typeof import('../pdf/reader.ts');
  try {
    reader = await import(PDF_READER);
  } catch {
    return 'no-reader';
  }
  const worker = new Worker(PDF_WORKER, { type: 'module' });
  running = worker;
  let hasNoWorker = false;
  try {
    const failed = new Promise<never>((_, reject) => {
      worker.addEventListener('error', () => {
        hasNoWorker = true;
        reject(new Error('worker'));
      });
    });
    const reading = reader.readPieces(await file.arrayBuffer(), worker);
    const pieces = await withTimeout(Promise.race([reading, failed]), LONGEST_WAIT);
    return pieces.length < FEWEST_PIECES ? 'picture' : (readStatement(linesOf(pieces)) ?? 'nothing-found');
  } catch (e) {
    if (hasNoWorker) {
      return 'no-reader';
    }
    const { name } = e as Error;
    return name === 'PasswordException' ? 'locked' : name === 'TooLong' ? 'too-long' : 'damaged';
  } finally {
    worker.terminate();
    if (running === worker) {
      running = null;
    }
  }
}

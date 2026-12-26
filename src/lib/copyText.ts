import { withTimeout } from './async.ts';

const LONGEST_WAIT = 1500;

/** Puts text on the clipboard; false when the browser does not allow it. */
export async function copyText(text: string) {
  try {
    await withTimeout(navigator.clipboard.writeText(text), LONGEST_WAIT);
    return true;
  } catch {
    return false;
  }
}

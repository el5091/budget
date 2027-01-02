/* Runs in the page's head, before anything is drawn, so a dark page never flashes white. Becomes look.js. */
import { applyQuickLook, readLookCopy } from './app/look.ts';
import { readLocalJson } from './lib/deviceStorage.ts';

applyQuickLook(readLookCopy(readLocalJson<{ uid?: string }>('bt-last-user')?.uid));

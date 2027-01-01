/* Puts the chosen look on the page. The budget is encrypted, so until it is open only a small copy on this device
   can tell: the theme, the main color and the start page, nothing else. Also runs before the page is drawn (look.js). */
import { readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { cssOf, inkOn, toneOf } from '../model/palette.ts';
import type { Tone } from '../model/palette.ts';
import type { LookSettings } from '../model/types.ts';

export type QuickLook = Pick<LookSettings, 'theme' | 'start' | 'main'>;

const copyName = (uid: string) => `bt-look:${uid}`;
export const readLookCopy = (uid: string | undefined) =>
  (uid && readLocalJson<QuickLook>(copyName(uid))) || {};
export function keepLookCopy(uid: string, { theme, start, main }: QuickLook) {
  const text = JSON.stringify({ theme, start, main });
  if (text === '{}') {
    removeLocal(copyName(uid));
  } else {
    writeLocal(copyName(uid), text);
  }
}
export const forgetLookCopy = (uid: string) => removeLocal(copyName(uid));

/** Sets a color everywhere, or with null goes back to the one in base.css. */
export function setColor(name: string, tone: Tone | null) {
  const { style } = document.documentElement;
  if (tone) {
    style.setProperty(`--${name}`, cssOf(tone));
  } else {
    style.removeProperty(`--${name}`);
  }
}

export function applyQuickLook({ theme, main }: QuickLook) {
  const { dataset } = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    dataset.theme = theme;
  } else {
    delete dataset.theme;
  }
  const tone = main === 'vermilion' ? null : toneOf(main);
  const ink = tone && { light: inkOn(tone.light), dark: inkOn(tone.dark) };
  setColor('main', tone);
  setColor('on-main', ink);
  setColor('on-main-soft', ink);
}

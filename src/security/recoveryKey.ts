/* The recovery key: 27 random letters and digits (135 bits, beyond guessing) and one that catches typing mistakes.
   It opens the budget when the passphrase is forgotten. No 0/O or 1/I/L to mix up: they are read as the same. */
import { randomBytes } from './crypto.ts';
import type { Bytes } from './crypto.ts';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RANDOM_LENGTH = 27;
const GROUP = 4;

/** Luhn's check, for 32 characters instead of 10 digits. */
function checkCharacter(text: string) {
  let sum = 0;
  [...text].reverse().forEach((character, i) => {
    const value = ALPHABET.indexOf(character) * (i % 2 ? 1 : 2);
    sum += Math.floor(value / 32) + (value % 32);
  });
  return ALPHABET[(32 - (sum % 32)) % 32]!;
}

export function newRecoveryKey() {
  const text = [...randomBytes(RANDOM_LENGTH)].map((byte) => ALPHABET[byte % 32]).join('');
  return text + checkCharacter(text);
}
export const inGroups = (key: string) => key.match(new RegExp(`.{1,${GROUP}}`, 'g'))!.join('-');
export const lastGroup = (key: string) => key.slice(-GROUP);

/** What was typed, without spaces, dashes and look-alikes. */
export const tidyKey = (typed: string) =>
  typed
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replaceAll('O', '0')
    .replace(/[IL]/g, '1');
/** What is wrong with a typed key; empty when it could be one. */
export function recoveryKeyProblem(typed: string) {
  const key = tidyKey(typed);
  if (key.length !== RANDOM_LENGTH + 1) {
    return `A recovery key has ${RANDOM_LENGTH + 1} letters and digits. This has ${key.length}.`;
  }
  return checkCharacter(key.slice(0, -1)) === key.slice(-1)
    ? ''
    : 'One of the characters is not right. Check it against your copy.';
}
export const secretOfKey = (key: string): Bytes => new TextEncoder().encode(key);

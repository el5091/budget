/* How hard a password is to guess. Everything here runs on the device. */
import { COMMON_PASSWORDS, WORDS, WORD_SET } from './wordList.ts';

export const MIN_LENGTH = 12;
const SUGGESTED_WORDS = 6;

const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'poiuytrewq', 'lkjhgfdsa', 'mnbvcxz'];
const KEYBOARD_PATTERNS = [...KEYBOARD_ROWS, 'qazwsxedc', 'qwertzuiop', 'azertyuiop'];
const KEYBOARD_RUNS = [
  ...KEYBOARD_PATTERNS.flatMap((row) => [
    row.slice(0, 4),
    ...[...row].map((_, i) => row.slice(i, i + 5)).filter((run) => run.length === 5),
  ]),
  '1qaz',
  '2wsx',
  '3edc',
  '1q2w',
  'q1w2',
];
const BANNED_WORDS = [
  'password',
  'passphrase',
  'passwort',
  'passcode',
  'letmein',
  'iloveyou',
  'trustno',
  'changeme',
  'welcome',
  'qazwsx',
  'correcthorsebattery',
];

const LOOKALIKES: Record<string, string> = {
  '@': 'a',
  '4': 'a',
  '8': 'b',
  '3': 'e',
  '1': 'i',
  '!': 'i',
  '0': 'o',
  $: 's',
  '5': 's',
  '7': 't',
};
const undoLookalikes = (text: string) => text.replace(/[@48310!$57]/g, (c) => LOOKALIKES[c]!);

/** Length of the run (abcd, 4321, aaaa, qwer) starting here, or 0. */
function runLength(text: string, start: number) {
  const step = text.charCodeAt(start + 1) - text.charCodeAt(start);
  let length = 1;
  if (Math.abs(step) <= 1) {
    while (
      start + length < text.length &&
      text.charCodeAt(start + length) - text.charCodeAt(start + length - 1) === step
    ) {
      length++;
    }
  }
  for (const row of KEYBOARD_ROWS) {
    let end = 3;
    while (start + end <= text.length && row.includes(text.slice(start, start + end))) {
      end++;
    }
    length = Math.max(length, end - 1);
  }
  return length > 2 ? length : 0;
}

/** Rough guessing difficulty in bits, on the low side: known words, your email, runs, years and repeats count
    for little. */
export function estimateBits(password: string, personal: string[] = []) {
  const text = password.toLowerCase();
  const plain = undoLookalikes(text);
  const known = [
    ...COMMON_PASSWORDS,
    ...personal.filter((p) => p.length > 1).map((p) => p.toLowerCase()),
  ].sort((a, b) => b.length - a.length);

  /** The next recognisable piece: its length and what it is worth. */
  function pieceAt(i: number): [length: number, bits: number] {
    const letters = /^[a-z]+/.exec(text.slice(i))?.[0] ?? '';
    const isWord = WORD_SET.has(letters);
    const guess =
      isWord && !COMMON_PASSWORDS.includes(letters)
        ? undefined
        : known.find((w) => text.startsWith(w, i) || plain.startsWith(w, i));
    if (guess) {
      return [guess.length, 5];
    }
    if (isWord) {
      return [letters.length, Math.log2(WORDS.length)];
    }
    const run = runLength(text, i);
    if (run) {
      return [run, 4 + Math.log2(run)];
    }
    if (/^(19|20)\d\d/.test(text.slice(i))) {
      return [4, 5];
    }
    if (letters) {
      const { length } = letters;
      const looksRandom = /[^aeiouy]{5}/.test(letters);
      return [length, looksRandom ? length * 4 : Math.min(length * 4.7, 12 + length * 0.7)];
    }
    const character = text[i]!;
    return [1, /\d/.test(character) ? 3.3 : /[\s.,_-]/.test(character) ? 2 : 5];
  }

  const seen = new Set<string>();
  let total = 0;
  for (let i = 0; i < text.length;) {
    const [length, worth] = pieceAt(i);
    const bits = worth + (/[A-Z]/.test(password.slice(i, i + length)) ? 1 : 0);
    const piece = text.slice(i, i + length);
    total += seen.has(piece) ? Math.min(bits, 0.5) : bits;
    seen.add(piece);
    i += length;
  }
  return total;
}

/** 1 weak, 2 fair, 3 good, 4 strong. */
export const strengthLevel = (bits: number) => (bits < 28 ? 1 : bits < 42 ? 2 : bits < 55 ? 3 : 4);
const GOOD = 3;

/** abcd, 1234, 4321: four digits, or five letters unless it is abcd itself. */
function hasSequence(text: string) {
  const sameKind = (a: string, b: string) => [/[a-z]/, /\d/].some((kind) => kind.test(a) && kind.test(b));
  let length = 1;
  let lastStep = 0;
  for (let i = 0; i < text.length - 1; i++) {
    const step = text.charCodeAt(i + 1) - text.charCodeAt(i);
    const continues = Math.abs(step) === 1 && sameKind(text[i]!, text[i + 1]!);
    length = continues ? (step === lastStep ? length + 1 : 2) : 1;
    lastStep = step;
    const limit = /\d/.test(text[i]!) || text.slice(i - 2, i + 2) === 'abcd' ? 4 : 5;
    if (length >= limit) {
      return true;
    }
  }
  return false;
}

/** What is wrong with a new password or passphrase, or '' if it may be used. Judged by length and guessability,
    not forced symbols: those only produce Password1! */
export function passwordProblem(password: string, personal: string[] = []) {
  const text = password.toLowerCase();
  const lettersAndDigits = text.replace(/[^a-z0-9]/g, '');
  const letters = text.replace(/[^a-z]/g, '');
  const plainLetters = undoLookalikes(text).replace(/[^a-z]/g, '');
  if (password.length < MIN_LENGTH) {
    return `Use at least ${MIN_LENGTH} characters.`;
  }
  if (
    BANNED_WORDS.some((w) => letters.includes(w) || plainLetters.includes(w)) ||
    COMMON_PASSWORDS.includes(letters) ||
    COMMON_PASSWORDS.includes(lettersAndDigits)
  ) {
    return 'That is based on a common password, which is guessed first.';
  }
  if (personal.some((p) => p.length > 3 && text.includes(p.toLowerCase()))) {
    return 'Leave your email or name out of it.';
  }
  if (KEYBOARD_RUNS.some((run) => text.includes(run))) {
    return 'Avoid keyboard runs like qwer or asdf.';
  }
  if (hasSequence(text)) {
    return 'Avoid sequences like 1234 or abcd.';
  }
  if (/(.)\1{3}/.test(text)) {
    return 'Avoid repeating the same character.';
  }
  return strengthLevel(estimateBits(password, personal)) < GOOD
    ? 'Still easy to guess. Add another random word or two.'
    : '';
}

export function suggestPassphrase() {
  const picked = new Set<string>();
  const random = new Uint16Array(1);
  const fairLimit = 65536 - (65536 % WORDS.length); // above it, early words would come up more often
  while (picked.size < SUGGESTED_WORDS) {
    crypto.getRandomValues(random);
    if (random[0]! < fairLimit) {
      picked.add(WORDS[random[0]! % WORDS.length]!);
    }
  }
  return [...picked].join('-');
}

import { COMMON_PASSWORDS, WORDS, WORD_SET } from './wordList.ts';

export const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'poiuytrewq', 'lkjhgfdsa', 'mnbvcxz'];

export const LOOKALIKES = {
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

/* Rough guessing difficulty in bits, on the low side: known words, your email, runs, years and repeats count for little. */
export function estimateBits(s, mine = []) {
  const t = s.toLowerCase(),
    n = t.replace(/[@48310!$57]/g, (c) => LOOKALIKES[c]),
    known = [...COMMON_PASSWORDS, ...mine.filter((m) => m.length > 1).map((m) => m.toLowerCase())].sort(
      (a, b) => b.length - a.length,
    ),
    seen = new Set();
  let b = 0,
    i = 0;
  const run = (i) => {
    let k = 1;
    const d = t.charCodeAt(i + 1) - t.charCodeAt(i);
    if (Math.abs(d) <= 1) while (i + k < t.length && t.charCodeAt(i + k) - t.charCodeAt(i + k - 1) === d) k++;
    for (const r of KEYBOARD_ROWS) {
      let j = 3;
      while (i + j <= t.length && r.includes(t.slice(i, i + j))) j++;
      k = Math.max(k, j - 1);
    }
    return k > 2 ? k : 0;
  };
  while (i < t.length) {
    let len = 1,
      bits;
    const c = t[i],
      x = (t.slice(i).match(/^[a-z]+/) || [''])[0],
      r = run(i),
      w =
        WORD_SET.has(x) && !COMMON_PASSWORDS.includes(x)
          ? null
          : known.find((w) => t.startsWith(w, i) || n.startsWith(w, i));
    if (w) {
      len = w.length;
      bits = 5;
    } else if (WORD_SET.has(x)) {
      len = x.length;
      bits = Math.log2(WORDS.length);
    } else if (r) {
      len = r;
      bits = 4 + Math.log2(r);
    } else if (/^(19|20)\d\d/.test(t.slice(i))) {
      len = 4;
      bits = 5;
    } else if (x) {
      len = x.length;
      bits = /[^aeiouy]{5}/.test(x) ? len * 4 : Math.min(len * 4.7, 12 + len * 0.7);
    } else bits = /\d/.test(c) ? 3.3 : /[\s.,_-]/.test(c) ? 2 : 5;
    if (/[A-Z]/.test(s.slice(i, i + len))) bits += 1;
    const k = t.slice(i, i + len);
    b += seen.has(k) ? Math.min(bits, 0.5) : bits;
    seen.add(k);
    i += len;
  }
  return b;
}

export const BANNED_WORDS =
  'password passphrase passwort passcode letmein iloveyou trustno changeme welcome qazwsx correcthorsebattery'.split(
    ' ',
  );

export const KEY_PATTERNS = [...KEYBOARD_ROWS, 'qazwsxedc', 'qwertzuiop', 'azertyuiop'];

export const KEYBOARD_RUNS = new Set(
  KEY_PATTERNS.flatMap((r) => [
    r.slice(0, 4),
    ...[...r].map((_, i) => r.slice(i, i + 5)).filter((x) => x.length === 5),
  ]).concat('1qaz', '2wsx', '3edc', '1q2w', 'q1w2'),
);

/* what is wrong with a new password or passphrase, or '' if it may be used. Length and guessability, not forced symbols: those only produce Password1! */
export function passwordProblem(v, mine = []) {
  const t = v.toLowerCase(),
    flat = t.replace(/[^a-z0-9]/g, ''),
    az = t.replace(/[^a-z]/g, ''),
    un = t.replace(/[@48310!$57]/g, (c) => LOOKALIKES[c]).replace(/[^a-z]/g, '');
  if (v.length < 12) return 'Use at least 12 characters.';
  if (
    BANNED_WORDS.some((w) => az.includes(w) || un.includes(w)) ||
    COMMON_PASSWORDS.includes(az) ||
    COMMON_PASSWORDS.includes(flat)
  )
    return 'That is based on a common password, which is guessed first.';
  if (mine.some((m) => m.length > 3 && t.includes(m.toLowerCase())))
    return 'Leave your email or name out of it.';
  if ([...KEYBOARD_RUNS].some((r) => t.includes(r))) return 'Avoid keyboard runs like qwer or asdf.';
  for (let i = 0, k = 1, d = 0; i < t.length - 1; i++) {
    const s = t.charCodeAt(i + 1) - t.charCodeAt(i),
      same = /[a-z]/.test(t[i]) ? /[a-z]/.test(t[i + 1]) : /\d/.test(t[i]) && /\d/.test(t[i + 1]);
    k = Math.abs(s) === 1 && same ? (s === d ? k + 1 : 2) : 1;
    d = s;
    if (k >= (/\d/.test(t[i]) || t.slice(i - 2, i + 2) === 'abcd' ? 4 : 5))
      return 'Avoid sequences like 1234 or abcd.';
  }
  if (/(.)\1{3}/.test(t)) return 'Avoid repeating the same character.';
  return strengthLevel(estimateBits(v, mine)) < 3
    ? 'Still easy to guess. Add another random word or two.'
    : '';
}

export const strengthLevel = (b) => (b < 28 ? 1 : b < 42 ? 2 : b < 55 ? 3 : 4);

export function suggestPassphrase() {
  const lim = 65536 - (65536 % WORDS.length),
    a = new Uint16Array(1),
    o = [];
  while (o.length < 6) {
    crypto.getRandomValues(a);
    const w = WORDS[a[0] % WORDS.length];
    if (a[0] < lim && !o.includes(w)) o.push(w);
  }
  return o.join('-');
}

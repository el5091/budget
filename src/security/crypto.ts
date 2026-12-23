import { session } from '../state/session.ts';

export const textEncoder = new TextEncoder();

export const textDecoder = new TextDecoder();

export const toBase64 = (u) => {
  u = new Uint8Array(u);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s);
};

export const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function importPassphrase(pass) {
  return crypto.subtle.importKey('raw', textEncoder.encode(pass), 'PBKDF2', false, [
    'deriveKey',
    'deriveBits',
  ]);
}

export async function deriveWrappingKey(pass, salt, it) {
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(salt), iterations: it, hash: 'SHA-256' },
    await importPassphrase(pass),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function deriveLegacyKeyBytes(pass, salt, it) {
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: fromBase64(salt), iterations: it, hash: 'SHA-256' },
      await importPassphrase(pass),
      256,
    ),
  );
}

export const importDataKey = (r) =>
  crypto.subtle.importKey('raw', r, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);

export async function seal(o, ad, k = session.key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: textEncoder.encode(ad) },
    k,
    textEncoder.encode(JSON.stringify(o)),
  );
  return { v: 1, iv: toBase64(iv), ct: toBase64(ct) };
}

export async function unseal(d, ad, k = session.key) {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(d.iv), additionalData: textEncoder.encode(ad) },
    k,
    fromBase64(d.ct),
  );
  return JSON.parse(textDecoder.decode(pt));
}

export async function unwrapDataKey(pass, m) {
  if (m.v === 2) {
    const o = await unseal(m.wk, 'dek', await deriveWrappingKey(pass, m.salt, m.it));
    return fromBase64(o.k);
  }
  return deriveLegacyKeyBytes(pass, m.salt, m.it);
}

export async function wrapDataKey(pass, r, extra) {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16))),
    it = 600000;
  return {
    ...extra,
    v: 2,
    salt,
    it,
    wk: await seal({ k: toBase64(r) }, 'dek', await deriveWrappingKey(pass, salt, it)),
  };
}

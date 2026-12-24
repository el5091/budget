/* Entries are sealed with AES-GCM on this device. A random data key encrypts everything; the passphrase only
   wraps that key, so changing it does not re-encrypt the entries. */

export interface Sealed {
  v: 1;
  iv: string;
  ct: string;
}
/** The data key, wrapped by the passphrase, and what is needed to unwrap it. */
export interface KeyRecord {
  v: number;
  salt: string;
  /** PBKDF2 iterations. */
  it: number;
  wk?: Sealed;
  /** Opens only with the right key. */
  check: Sealed;
  kid?: string;
}

const PBKDF2_ITERATIONS = 600_000;
const AES = 'AES-GCM';
const CHECK_LABEL = 'check';
const KEY_LABEL = 'dek';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
export type Bytes = Uint8Array<ArrayBuffer>;

export function toBase64(data: ArrayBuffer | Bytes) {
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}
export const fromBase64 = (text: string): Bytes => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const randomBytes = (length: number): Bytes => crypto.getRandomValues(new Uint8Array(length));

const importPassphrase = (passphrase: string) =>
  crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
const pbkdf2 = (salt: string, iterations: number): Pbkdf2Params => ({
  name: 'PBKDF2',
  salt: fromBase64(salt),
  iterations,
  hash: 'SHA-256',
});
const deriveWrappingKey = async (passphrase: string, salt: string, iterations: number) =>
  crypto.subtle.deriveKey(
    pbkdf2(salt, iterations),
    await importPassphrase(passphrase),
    { name: AES, length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

export const newDataKey = () => randomBytes(32);
export const importDataKey = (bytes: Bytes) =>
  crypto.subtle.importKey('raw', bytes, { name: AES }, false, ['encrypt', 'decrypt']);

/** `label` is bound to the sealed text, so one entry cannot be passed off as another. */
export async function seal(value: unknown, label: string, key: CryptoKey): Promise<Sealed> {
  const iv = randomBytes(12);
  const sealed = await crypto.subtle.encrypt(
    { name: AES, iv, additionalData: encoder.encode(label) },
    key,
    encoder.encode(JSON.stringify(value)),
  );
  return { v: 1, iv: toBase64(iv), ct: toBase64(sealed) };
}
export async function unseal(sealed: Sealed, label: string, key: CryptoKey): Promise<unknown> {
  const plain = await crypto.subtle.decrypt(
    { name: AES, iv: fromBase64(sealed.iv), additionalData: encoder.encode(label) },
    key,
    fromBase64(sealed.ct),
  );
  return JSON.parse(decoder.decode(plain));
}

export const sealCheck = (key: CryptoKey) => seal({ ok: 1 }, CHECK_LABEL, key);
/** Throws if this is not the key the record belongs to. */
export const verifyKey = (record: KeyRecord, key: CryptoKey) => unseal(record.check, CHECK_LABEL, key);

export async function unwrapDataKey(passphrase: string, record: KeyRecord): Promise<Bytes> {
  if (record.v === 2 && record.wk) {
    const wrappingKey = await deriveWrappingKey(passphrase, record.salt, record.it);
    const { k } = (await unseal(record.wk, KEY_LABEL, wrappingKey)) as { k: string };
    return fromBase64(k);
  }
  // Version 1 used the passphrase itself as the key; unlocking upgrades it.
  const bits = await crypto.subtle.deriveBits(
    pbkdf2(record.salt, record.it),
    await importPassphrase(passphrase),
    256,
  );
  return new Uint8Array(bits);
}
export async function wrapDataKey(
  passphrase: string,
  dataKey: Bytes,
  extra: Pick<KeyRecord, 'kid' | 'check'>,
): Promise<KeyRecord> {
  const salt = toBase64(randomBytes(16));
  const wrappingKey = await deriveWrappingKey(passphrase, salt, PBKDF2_ITERATIONS);
  const wk = await seal({ k: toBase64(dataKey) }, KEY_LABEL, wrappingKey);
  return { ...extra, v: 2, salt, it: PBKDF2_ITERATIONS, wk };
}
/* The same data key, wrapped by a secret from this device's passkey. `owner` ties it to one account. */
const DEVICE_LABEL = 'dek-device';
const deriveDeviceKey = async (secret: Bytes, salt: string, owner: string) =>
  crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: fromBase64(salt),
      info: encoder.encode(`${DEVICE_LABEL}/${owner}`),
    },
    await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']),
    { name: AES, length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
export const wrapWithSecret = async (secret: Bytes, dataKey: Bytes, salt: string, owner: string) =>
  seal({ k: toBase64(dataKey) }, DEVICE_LABEL, await deriveDeviceKey(secret, salt, owner));
export async function unwrapWithSecret(secret: Bytes, wrapped: { salt: string; wk: Sealed }, owner: string) {
  const key = await deriveDeviceKey(secret, wrapped.salt, owner);
  return fromBase64(((await unseal(wrapped.wk, DEVICE_LABEL, key)) as { k: string }).k);
}

export const keyIdOf = (record: KeyRecord | null | undefined) => record && (record.kid || record.salt);

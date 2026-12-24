/* Face ID, Touch ID, Windows Hello or a fingerprint, through a passkey. The passkey hands out a secret (the
   WebAuthn "prf" extension) only after it has checked the person, and that secret opens the data key kept on
   this device. Nothing here talks to a server: the challenge is random because no server checks the answer. */
import { fromBase64, randomBytes, toBase64 } from './crypto.ts';
import type { Bytes } from './crypto.ts';

const TIMEOUT_MS = 60_000;

/** What this device calls it. */
export function deviceUnlockName() {
  const { userAgent } = navigator;
  if (/iPhone/.test(userAgent)) {
    return screen.height === 667 ? 'Touch ID' : 'Face ID'; // only the models with a home button are this tall
  }
  if (/Macintosh/.test(userAgent)) {
    return navigator.maxTouchPoints > 1 ? 'Face ID or Touch ID' : 'Touch ID'; // an iPad says it is a Mac
  }
  return /Windows/.test(userAgent) ? 'Windows Hello' : 'fingerprint or face';
}

/** False when this device certainly cannot; some only find out while setting up. */
export async function canUsePasskey() {
  try {
    if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) {
      return false;
    }
    const known = await PublicKeyCredential.getClientCapabilities?.();
    return known?.['extension:prf'] !== false;
  } catch {
    return false;
  }
}

function secretIn(credential: PublicKeyCredential): Bytes | null {
  const secret = credential.getClientExtensionResults().prf?.results?.first;
  return secret ? new Uint8Array(secret as ArrayBuffer) : null;
}

export interface Passkey {
  id: string;
  /** Goes in to get the secret out. */
  salt: string;
}
/** Null when this device cannot give a secret. The secret is null when it takes one more tap (`askPasskey`). */
export async function createPasskey(
  signal: AbortSignal,
): Promise<(Passkey & { secret: Bytes | null }) | null> {
  const salt = randomBytes(32);
  const credential = (await navigator.credentials.create({
    signal,
    publicKey: {
      challenge: randomBytes(32),
      rp: { name: 'Budget tracker' },
      // A new id each time: with a fixed one, setting up a second iPhone would replace the first one's passkey.
      user: { id: randomBytes(16), name: 'Budget tracker', displayName: 'Budget tracker' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
      timeout: TIMEOUT_MS,
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  if (!credential) {
    return null;
  }
  const passkey = { id: toBase64(credential.rawId), salt: toBase64(salt) };
  const secret = secretIn(credential);
  if (!secret && !credential.getClientExtensionResults().prf?.enabled) {
    void forgetPasskey(passkey.id);
    return null;
  }
  return { ...passkey, secret };
}
/** Checks the person and returns the passkey's secret. Throws if they cancel. */
export async function askPasskey({ id, salt }: Passkey, signal?: AbortSignal): Promise<Bytes | null> {
  const credential = (await navigator.credentials.get({
    ...(signal ? { signal } : {}),
    publicKey: {
      challenge: randomBytes(32),
      allowCredentials: [{ type: 'public-key', id: fromBase64(id), transports: ['internal'] }],
      userVerification: 'required',
      timeout: TIMEOUT_MS,
      extensions: { prf: { eval: { first: fromBase64(salt) } } },
    },
  })) as PublicKeyCredential | null;
  return credential && secretIn(credential);
}
/** Newer than TypeScript's own list. */
interface SignalsUnknown {
  signalUnknownCredential?(options: { rpId: string; credentialId: string }): Promise<void>;
}
/** Asks the device to drop a passkey that opens nothing any more. Not every browser can. */
export async function forgetPasskey(id: string) {
  const credentialId = id.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  try {
    await (PublicKeyCredential as SignalsUnknown).signalUnknownCredential?.({
      rpId: location.hostname,
      credentialId,
    });
  } catch {
    // it stays in the device's password list, where it opens nothing
  }
}
export const wasCancelled = (error: unknown) =>
  error instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(error.name);

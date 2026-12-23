import { writeLocal } from '../lib/deviceStorage.ts';
import { session } from '../state/session.ts';

// the wrapped key is also kept on this device, in case the server's copy goes missing
export const keyIdOf = (m) => m && (m.kid || m.salt);

export const keyRecordCopyName = () => 'bt-vault:' + session.userId;

export async function saveKeyRecord(m) {
  session.keyRecord = m;
  session.unlockedKeyId = keyIdOf(m);
  writeLocal(keyRecordCopyName(), JSON.stringify(m));
  await session.db.doc(`${session.base}/vault/meta`).set(m);
}

export const openKeyDatabase = () =>
  new Promise((res, rej) => {
    const r = indexedDB.open('bt-keys', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

export async function readDeviceKey(n) {
  try {
    const d = await openKeyDatabase();
    return await new Promise((r) => {
      const q = d.transaction('k').objectStore('k').get(n);
      q.onsuccess = () => r(q.result || null);
      q.onerror = () => r(null);
    });
  } catch (e) {
    return null;
  }
}

export async function saveDeviceKey(n, v) {
  try {
    const d = await openKeyDatabase();
    d.transaction('k', 'readwrite').objectStore('k').put(v, n);
  } catch (e) {}
}

export async function deleteDeviceKey(n) {
  try {
    const d = await openKeyDatabase();
    d.transaction('k', 'readwrite').objectStore('k').delete(n);
  } catch (e) {}
}

export async function wipeDeviceKeys() {
  try {
    const d = await openKeyDatabase();
    await new Promise((r) => {
      const t = d.transaction('k', 'readwrite'),
        s = t.objectStore('k'),
        q = s.getAllKeys();
      q.onsuccess = () => {
        for (const n of q.result) if (String(n).startsWith(`bt:${session.userId}:`)) s.delete(n);
      };
      t.oncomplete = t.onerror = t.onabort = () => r();
    });
  } catch (e) {}
}

export const rememberedKeyName = () => `bt:${session.userId}:${keyIdOf(session.keyRecord)}`;

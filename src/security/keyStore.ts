/* Keys kept on this device: a copy of the wrapped key, in case the server's goes missing, and, if the person
   chose to stay unlocked, the data key in a form the browser will use but never reveal. */
import { openDatabase, requestResult } from '../lib/indexedDb.ts';
import { readLocalJson, removeLocal, writeLocal } from '../lib/deviceStorage.ts';
import { session, userId } from '../state/session.ts';
import { keyIdOf } from './crypto.ts';
import type { KeyRecord } from './crypto.ts';

const DATABASE = 'bt-keys';
const STORE = 'k';

const copyName = () => `bt-vault:${userId()}`;
export const keepKeyRecordCopy = (record: KeyRecord) => writeLocal(copyName(), JSON.stringify(record));
export const readKeyRecordCopy = () => readLocalJson<KeyRecord>(copyName());
export const removeKeyRecordCopy = () => removeLocal(copyName());

export const KEY_RECORD = { collection: 'vault', id: 'meta' } as const;
export function saveKeyRecord(record: KeyRecord) {
  session.keyRecord = record;
  keepKeyRecordCopy(record);
  session.store?.save([{ coll: KEY_RECORD.collection, id: KEY_RECORD.id, data: record }]);
}

const devicePrefix = () => `bt:${userId()}:`;
const rememberedName = () => devicePrefix() + keyIdOf(session.keyRecord);

async function withKeys<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>) {
  try {
    const db = await openDatabase(DATABASE, [STORE]);
    return await requestResult(use(db.transaction(STORE, mode).objectStore(STORE)));
  } catch {
    return null; // storage refused: the app simply asks for the passphrase next time
  }
}
export const readDeviceKey = () =>
  withKeys<CryptoKey | undefined>('readonly', (s) => s.get(rememberedName()));
export const saveDeviceKey = (key: CryptoKey) => withKeys('readwrite', (s) => s.put(key, rememberedName()));
/** Every key of this account, whichever passphrase it came from. */
export const wipeDeviceKeys = () =>
  withKeys('readwrite', (s) => s.delete(IDBKeyRange.bound(devicePrefix(), `${devicePrefix()}\uffff`)));

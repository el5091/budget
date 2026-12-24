/* An encrypted copy lives on this device (IndexedDB) with an outbox of unsent changes. The server only ever
   receives sealed rows; it sorts them by its own clock, and the newest write wins. */
import { withTimeout } from '../lib/async.ts';
import { deleteDatabase, openDatabase, readAll, requestResult } from '../lib/indexedDb.ts';
import { plural } from '../lib/format.ts';
import { PAGE_SIZE } from './remote.ts';
import type { Remote, SealedRow, StoredRow } from './remote.ts';

const databaseFor = (uid: string) => `bt-sync-${uid}`;
/** Removes an account's copy from this device while it is not open. */
export const deleteLocalCopy = (uid: string) => deleteDatabase(databaseFor(uid));

const STORES = { rows: 'rec', outbox: 'out', settings: 'kv' } as const;
const LAST_PULL = 'lastPull';
const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_MS = 15_000;
const POLL_MS = 30_000;
const BATCH_SIZE = 200;
const MAX_PAGES = 50;

export interface SyncStatus {
  text: string;
  tone: '' | 'on' | 'err';
}
type RowData = SealedRow['data'];
type CollectionListener = (rows: { id: string; data: RowData }[]) => void;
/** `settled` is false until the server or an earlier visit has said what exists. */
type RowListener = (data: RowData, settled: boolean) => void;

export type SyncStore = Awaited<ReturnType<typeof openSyncStore>>;

export async function openSyncStore(remote: Remote, uid: string, showStatus: (status: SyncStatus) => void) {
  const databaseName = databaseFor(uid);
  const db = await openDatabase(databaseName, Object.values(STORES));
  const rows = new Map(await readAll<StoredRow>(db, STORES.rows));
  const outbox = new Map(await readAll<SealedRow>(db, STORES.outbox));
  let lastPull =
    (await requestResult<string | undefined>(
      db.transaction(STORES.settings).objectStore(STORES.settings).get(LAST_PULL),
    )) ?? '';
  let settled = !!lastPull;

  const collectionListeners = new Map<string, CollectionListener>();
  const rowListeners = new Map<string, RowListener>();
  let failed = false;
  let isFull = false;
  /** Entries the server finds too long. They wait here until they are changed, without holding up the others. */
  const tooLong = new Map<string, SealedRow>();
  const toSend = () => [...outbox].filter(([key, change]) => tooLong.get(key) !== change);
  let retry: ReturnType<typeof setTimeout> | undefined;
  let flushing = false;
  let flushAgain = false;
  let pulling = false;
  let pullAgain = false;
  let unsubscribe = () => {};
  let poll: ReturnType<typeof setInterval> | undefined;

  const keyOf = (coll: string, id: string) => `${coll}/${id}`;
  /** Memory is the truth while the app is open, so a failed device write only costs a re-download. */
  function onDevice(store: string, change: (s: IDBObjectStore) => void) {
    try {
      change(db.transaction(store, 'readwrite').objectStore(store));
    } catch {
      // storage full, or closing down
    }
  }

  function updateStatus() {
    const waiting = toSend().length;
    const stuck = outbox.size - waiting;
    if (!navigator.onLine) {
      const text = waiting
        ? `Offline · ${waiting} ${plural(waiting, 'change')} waiting`
        : 'Offline · saved on this device';
      return showStatus({ text, tone: 'err' });
    }
    if (isFull) {
      return showStatus({ text: 'Not synced — your online storage is full', tone: 'err' });
    }
    if (settled && failed) {
      return showStatus({ text: 'Sync paused — retrying', tone: 'err' });
    }
    if (!settled || waiting) {
      return showStatus({ text: 'Syncing…', tone: failed ? 'err' : waiting ? '' : 'on' });
    }
    if (stuck) {
      const text = `${stuck} ${plural(stuck, 'entry is', 'entries are')} too long to sync. Shorten the text.`;
      return showStatus({ text, tone: 'err' });
    }
    showStatus({ text: 'Encrypted · synced', tone: 'on' });
  }

  function announce(coll: string) {
    const listener = collectionListeners.get(coll);
    if (listener) {
      const list = [...rows.values()].filter((r) => r.coll === coll && !r.deleted);
      listener(list.map(({ id, data }) => ({ id, data })));
    }
    for (const [key, onRow] of rowListeners) {
      if (key.startsWith(`${coll}/`)) {
        announceRow(key, onRow);
      }
    }
  }
  function announceRow(key: string, listener: RowListener) {
    const row = rows.get(key);
    listener(row && !row.deleted ? row.data : null, settled);
  }
  function announceAll() {
    const names = [...collectionListeners.keys(), ...[...rowListeners.keys()].map((k) => k.split('/')[0]!)];
    for (const coll of new Set(names)) {
      announce(coll);
    }
  }

  /** Takes several changes together, so the app hears about them once. */
  function write(changes: SealedRow[]) {
    const stored: [string, StoredRow][] = [];
    for (const change of changes) {
      const key = keyOf(change.coll, change.id);
      const row: StoredRow = { ...change, updated_at: rows.get(key)?.updated_at ?? '' };
      rows.set(key, row);
      outbox.set(key, change);
      stored.push([key, row]);
    }
    new Set(changes.map((change) => change.coll)).forEach(announce);
    updateStatus();
    onDevice(STORES.rows, (s) => stored.forEach(([key, row]) => s.put(row, key)));
    onDevice(STORES.outbox, (s) => changes.forEach((change) => s.put(change, keyOf(change.coll, change.id))));
    void flush();
  }

  /** Sends the outbox. */
  async function flush() {
    if (flushing) {
      flushAgain = true;
      return;
    }
    if (!toSend().length || !navigator.onLine) {
      return updateStatus();
    }
    flushing = true;
    clearTimeout(retry);
    let size = BATCH_SIZE;
    try {
      for (let batch = toSend(); batch.length && navigator.onLine; batch = toSend()) {
        batch = batch.slice(0, size);
        try {
          await withTimeout(
            remote.upsert(
              uid,
              batch.map(([, change]) => change),
            ),
            REQUEST_TIMEOUT_MS,
          );
        } catch (e) {
          if (!/records_size/.test((e as Error).message)) {
            throw e;
          }
          if (batch.length === 1) {
            tooLong.set(...batch[0]!);
          }
          size = 1; // one by one, to find it
          continue;
        }
        for (const [key, sent] of batch) {
          // changed again while it was being sent: keep it for the next round
          if (outbox.get(key) === sent) {
            outbox.delete(key);
            onDevice(STORES.outbox, (s) => s.delete(key));
          }
        }
        failed = isFull = false;
      }
      await pull();
    } catch (e) {
      failed = true;
      isFull = /storage_full/.test((e as Error).message);
      retry = setTimeout(() => void flush(), RETRY_MS);
    } finally {
      flushing = false;
      updateStatus();
      if (flushAgain) {
        flushAgain = false;
        void flush();
      }
    }
  }

  /** Takes in one page of server rows and returns the collections that changed. */
  function receive(page: StoredRow[]) {
    const changed = new Set<string>();
    for (const row of page) {
      const key = keyOf(row.coll, row.id);
      if (row.updated_at > lastPull) {
        lastPull = row.updated_at;
      }
      // an unsent change of ours is newer, and a row we already have is not news
      if (outbox.has(key) || rows.get(key)?.updated_at === row.updated_at) {
        continue;
      }
      const { coll, id, data, updated_at } = row;
      const stored: StoredRow = { coll, id, data, deleted: !!row.deleted, updated_at };
      rows.set(key, stored);
      changed.add(coll);
      onDevice(STORES.rows, (s) => s.put(stored, key));
    }
    onDevice(STORES.settings, (s) => s.put(lastPull, LAST_PULL));
    return changed;
  }

  /** Fetches what changed on the server. */
  async function pull() {
    if (pulling) {
      pullAgain = true;
      return;
    }
    if (!navigator.onLine) {
      return announceAll();
    }
    pulling = true;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const received = await withTimeout(remote.pull(uid, lastPull), REQUEST_TIMEOUT_MS);
        const changed = receive(received);
        const isLast = received.length < PAGE_SIZE || page === MAX_PAGES - 1;
        failed = false;
        if (settled) {
          changed.forEach(announce);
        } else if (isLast) {
          settled = true; // judge what is there only once everything has arrived
          announceAll();
        }
        if (isLast) {
          break;
        }
      }
    } catch {
      failed = true;
    } finally {
      pulling = false;
      updateStatus();
      if (pullAgain) {
        pullAgain = false;
        void pull();
      }
    }
  }

  function syncNow() {
    void flush();
    void pull();
  }
  function syncIfVisible() {
    if (document.visibilityState === 'visible') {
      syncNow();
    }
  }

  return {
    save: (changes: { coll: string; id: string; data: RowData }[]) =>
      write(changes.map((change) => ({ ...change, deleted: false }))),
    remove: (coll: string, ids: string[]) =>
      write(ids.map((id) => ({ coll, id, data: null, deleted: true }))),
    onCollection(coll: string, listener: CollectionListener) {
      collectionListeners.set(coll, listener);
      announce(coll);
    },
    onRow(coll: string, id: string, listener: RowListener) {
      rowListeners.set(keyOf(coll, id), listener);
      announceRow(keyOf(coll, id), listener);
    },
    start() {
      updateStatus();
      syncNow();
      try {
        unsubscribe = remote.subscribe(uid, () => void pull());
      } catch {
        // no live updates: polling still catches everything
      }
      poll = setInterval(syncIfVisible, POLL_MS);
      addEventListener('online', () => {
        updateStatus();
        syncNow();
      });
      addEventListener('offline', updateStatus);
      document.addEventListener('visibilitychange', syncIfVisible);
    },
    /** Removes this account's copy from the device. */
    async wipe() {
      clearInterval(poll);
      clearTimeout(retry);
      try {
        unsubscribe();
      } catch {
        // already disconnected
      }
      db.close();
      await deleteDatabase(databaseName);
    },
    get pending() {
      return outbox.size;
    },
  };
}

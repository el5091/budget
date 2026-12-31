/* The open budget: every entry in plain form, only in memory and only while unlocked. */
import type { Sealed } from '../security/crypto.ts';
import { seal, unseal } from '../security/crypto.ts';
import type { Collection, RecordOf, Records } from '../model/types.ts';
import { COLLECTIONS, readRecord, toStored } from '../model/validate.ts';
import { session } from './session.ts';

export const records: Records = {
  acct: [],
  pay: [],
  exp: [],
  owed: [],
  cfg: [],
  rec: [],
  hold: [],
  mkt: [],
  trade: [],
  hist: [],
  goal: [],
};

export interface SealedRecord {
  id: string;
  data: Sealed | null;
}
const sealedRecords = new Map<Collection, SealedRecord[]>();
/** Entries already opened, by their sealed text, so a change only opens what is new. */
const opened = new Map<string, { sealed: string; record: RecordOf<Collection> | null }>();
const loaded = new Set<Collection>();
const loadCount = new Map<Collection, number>();
const unreadable = new Map<Collection, number>();

let onChange = () => {};
/** The one listener that redraws the screen after any change. */
export const onRecordsChange = (listener: () => void) => {
  onChange = listener;
};

const listOf = <C extends Collection>(collection: C) => records[collection] as RecordOf<C>[];
const setList = <C extends Collection>(collection: C, list: RecordOf<C>[]) => {
  (records as Record<Collection, RecordOf<C>[]>)[collection] = list;
};
const nameOf = (collection: Collection, id: string) => `${collection}/${id}`;

export const isLoaded = () => loaded.size >= COLLECTIONS.length;
export const unreadableCount = () => [...unreadable.values()].reduce((a, b) => a + b, 0);
export const hasSealedRecords = () =>
  [...sealedRecords.values()].some((list) => list.some((r) => r.data?.ct));
export const findRecord = <C extends Collection>(collection: C, id: string | undefined) =>
  listOf(collection).find((r) => r.id === id);

function putInList<C extends Collection>(collection: C, record: RecordOf<C>) {
  const list = listOf(collection);
  const index = list.findIndex((r) => r.id === record.id);
  if (index < 0) {
    list.push(record);
  } else {
    list[index] = record;
  }
}

export interface Entry {
  collection: Collection;
  record: RecordOf<Collection>;
}
async function store(entries: Entry[]) {
  const { key, store: syncStore } = session;
  if (!key || !syncStore) {
    return;
  }
  const changes = await Promise.all(
    entries.map(async ({ collection, record }) => {
      const name = nameOf(collection, record.id);
      const data = await seal(toStored(record), name, key);
      if (session.key === key) {
        opened.set(name, { sealed: data.iv + data.ct, record });
      }
      return { coll: collection, id: record.id, data };
    }),
  );
  syncStore.save(changes);
}

/** Adds entries, or replaces the ones with the same id, redrawing once. */
export async function saveRecords(entries: Entry[]) {
  if (!entries.length) {
    return;
  }
  for (const { collection, record } of entries) {
    putInList(collection, record);
  }
  const stored = store(entries); // first, so a problem on screen cannot lose it
  onChange();
  await stored;
}
export const saveRecord = <C extends Collection>(collection: C, record: RecordOf<C>) =>
  saveRecords([{ collection, record }]);

export function deleteRecords(collection: Collection, ids: string[]) {
  const gone = new Set(ids);
  setList(
    collection,
    listOf(collection).filter((r) => !gone.has(r.id)),
  );
  session.store?.remove(collection, ids);
  onChange();
}
/** Removes an entry and returns it, so it can be put back. */
export function deleteRecord<C extends Collection>(collection: C, id: string): RecordOf<C> | undefined {
  const old = findRecord(collection, id);
  deleteRecords(collection, [id]);
  return old;
}

/** Takes what the device or server holds for a collection and opens it. */
export function receiveSealed(collection: Collection, list: SealedRecord[]) {
  sealedRecords.set(collection, list);
  return openCollection(collection);
}

async function openRecord(collection: Collection, { id, data }: SealedRecord, key: CryptoKey) {
  if (!data?.ct) {
    return null;
  }
  const name = nameOf(collection, id);
  const known = opened.get(name);
  if (known?.sealed === data.iv + data.ct) {
    return known.record;
  }
  let record: RecordOf<Collection> | null = null;
  try {
    const fields = readRecord(collection, await unseal(data, name, key));
    record = fields && ({ ...fields, id } as RecordOf<Collection>);
  } catch {
    // damaged, or sealed with another key: counted as unreadable
  }
  if (session.key === key) {
    opened.set(name, { sealed: data.iv + data.ct, record });
  }
  return record;
}

async function openCollection(collection: Collection) {
  const { key } = session;
  const list = sealedRecords.get(collection);
  if (!key || !list) {
    return;
  }
  const count = (loadCount.get(collection) ?? 0) + 1;
  loadCount.set(collection, count);
  const result: RecordOf<Collection>[] = [];
  let bad = 0;
  for (const sealed of list) {
    if (!sealed.data) {
      continue;
    }
    const record = await openRecord(collection, sealed, key);
    if (record) {
      result.push(record);
      continue;
    }
    bad++;
    const before = findRecord(collection, sealed.id);
    if (before) {
      result.push(before);
    }
  }
  if (loadCount.get(collection) !== count || session.key !== key) {
    return; // newer entries arrived, or the app was locked, while these were opened
  }
  setList(collection, result);
  unreadable.set(collection, bad);
  loaded.add(collection);
  onChange();
}
export const openAllCollections = () => Promise.all(COLLECTIONS.map(openCollection));

/** Forgets everything in plain form. */
export function clearRecords() {
  for (const collection of COLLECTIONS) {
    setList(collection, []);
  }
  opened.clear();
  loaded.clear();
  unreadable.clear();
  onChange();
}

/** Every entry on the server and this device, readable or not. */
export function deleteAllSealed() {
  for (const [collection, list] of sealedRecords) {
    session.store?.remove(
      collection,
      list.map(({ id }) => id),
    );
  }
}

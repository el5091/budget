export function openSyncDatabase(name) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['rec', 'out', 'kv']) d.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const requestResult = (q) =>
  new Promise((res, rej) => {
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });

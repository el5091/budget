import { withTimeout } from '../lib/async.ts';
import { openSyncDatabase, requestResult } from '../lib/indexedDb.ts';
import { showSyncStatus } from '../ui/syncStatus.ts';

export function createSyncStore(remote, uid) {
  let L,
    ever = false,
    lastPull = '',
    flushing = false,
    again = false,
    pulling = false,
    pullAgain = false,
    unsub = null,
    timer = null,
    pending = 0,
    state = '';
  const mem = new Map(),
    out = new Map(),
    subs = {},
    dsubs = {},
    K = (c, i) => c + '/' + i;
  const st = (s) => L.transaction(s, 'readwrite').objectStore(s);
  const parse = (p) => {
    const a = p.split('/');
    return a;
  };
  function status() {
    const on = navigator.onLine;
    pending = out.size;
    const t =
      on && !ever
        ? 'Syncing…'
        : !on
          ? pending
            ? `Offline · ${pending} change${pending > 1 ? 's' : ''} waiting`
            : 'Offline · saved on this device'
          : state === 'err'
            ? 'Sync paused — retrying'
            : pending
              ? 'Syncing…'
              : 'Encrypted · synced';
    showSyncStatus(t, !on || state === 'err' ? 'err' : pending ? '' : 'on');
  }
  function emit(c) {
    const docs = [];
    for (const r of mem.values()) if (r.coll === c && !r.deleted) docs.push({ id: r.id, data: () => r.data });
    for (const cb of subs[c] || []) cb({ docs });
    for (const [key, cbs] of Object.entries(dsubs))
      if (key.startsWith(c + '/')) {
        const r = mem.get(key);
        for (const cb of cbs)
          cb({ exists: !!(r && !r.deleted), data: () => r && r.data, metadata: { fromCache: !ever } });
      }
  }
  async function write(c, i, data, deleted) {
    const k = K(c, i),
      r = {
        coll: c,
        id: i,
        data: deleted ? null : data,
        deleted,
        updated_at: (mem.get(k) || {}).updated_at || '',
      };
    mem.set(k, r);
    out.set(k, { coll: c, id: i, data: r.data, deleted });
    emit(c);
    status();
    try {
      st('rec').put(r, k);
      st('out').put(out.get(k), k);
    } catch (e) {}
    flush();
  }
  async function flush() {
    if (flushing) {
      again = true;
      return;
    }
    if (!out.size || !navigator.onLine) return status();
    flushing = true;
    try {
      while (out.size && navigator.onLine) {
        const items = [...out.entries()].slice(0, 200),
          snap = items.map(([k, v]) => [k, JSON.stringify(v)]);
        await withTimeout(remote.upsert(items.map(([, v]) => v)), 20000);
        for (const [k, s] of snap)
          if (out.has(k) && JSON.stringify(out.get(k)) === s) {
            out.delete(k);
            try {
              st('out').delete(k);
            } catch (e) {}
          }
        state = '';
      }
      await pull();
    } catch (e) {
      state = 'err';
      setTimeout(flush, 15000);
    } finally {
      flushing = false;
      status();
      if (again) {
        again = false;
        flush();
      }
    }
  }
  async function pull() {
    if (pulling) {
      pullAgain = true;
      return;
    }
    if (!navigator.onLine) {
      emitAll();
      return;
    }
    pulling = true;
    try {
      for (let page = 0; page < 50; page++) {
        const rows = await withTimeout(remote.pull(lastPull), 20000),
          ch = new Set();
        for (const r of rows) {
          const k = K(r.coll, r.id);
          if (r.updated_at > lastPull) lastPull = r.updated_at;
          if (out.has(k)) continue;
          const cur = mem.get(k);
          if (cur && cur.updated_at === r.updated_at) continue;
          const v = { coll: r.coll, id: r.id, data: r.data, deleted: !!r.deleted, updated_at: r.updated_at };
          mem.set(k, v);
          ch.add(r.coll);
          try {
            st('rec').put(v, k);
          } catch (e) {}
        }
        try {
          st('kv').put(lastPull, 'lastPull');
        } catch (e) {}
        const done = rows.length < 1000 || page === 49;
        state = '';
        if (ever) for (const c of ch) emit(c);
        else if (done) {
          ever = true;
          emitAll();
        } // judge what is there only once everything has arrived
        if (done) break;
      }
    } catch (e) {
      state = 'err';
    } finally {
      pulling = false;
      status();
      if (pullAgain) {
        pullAgain = false;
        pull();
      }
    }
  }
  function emitAll() {
    const cs = new Set([...Object.keys(subs), ...Object.keys(dsubs).map((k) => k.split('/')[0])]);
    for (const c of cs) emit(c);
  }
  return {
    async init() {
      L = await openSyncDatabase('bt-sync-' + uid);
      for (const [k, v] of await Promise.all([
        requestResult(L.transaction('rec').objectStore('rec').getAllKeys()),
        requestResult(L.transaction('rec').objectStore('rec').getAll()),
      ]).then(([ks, vs]) => ks.map((k, i) => [k, vs[i]])))
        mem.set(k, v);
      for (const [k, v] of await Promise.all([
        requestResult(L.transaction('out').objectStore('out').getAllKeys()),
        requestResult(L.transaction('out').objectStore('out').getAll()),
      ]).then(([ks, vs]) => ks.map((k, i) => [k, vs[i]])))
        out.set(k, v);
      lastPull = (await requestResult(L.transaction('kv').objectStore('kv').get('lastPull'))) || '';
      ever = !!lastPull;
    },
    start() {
      status();
      flush();
      pull();
      try {
        unsub = remote.subscribe(() => pull());
      } catch (e) {}
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          flush();
          pull();
        }
      }, 30000);
      addEventListener('online', () => {
        status();
        flush();
        pull();
      });
      addEventListener('offline', status);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          flush();
          pull();
        }
      });
    },
    async wipe() {
      clearInterval(timer);
      if (unsub)
        try {
          unsub();
        } catch (e) {}
      try {
        L.close();
      } catch (e) {}
      await new Promise((r) => {
        const q = indexedDB.deleteDatabase('bt-sync-' + uid);
        q.onsuccess = q.onerror = q.onblocked = () => r();
      });
    },
    doc(p) {
      const a = parse(p),
        c = a[a.length - 2],
        i = a[a.length - 1];
      return {
        set: (d) => write(c, i, d, false),
        delete: () => write(c, i, null, true),
        onSnapshot(cb) {
          (dsubs[K(c, i)] = dsubs[K(c, i)] || []).push(cb);
          const r = mem.get(K(c, i));
          cb({ exists: !!(r && !r.deleted), data: () => r && r.data, metadata: { fromCache: !ever } });
        },
      };
    },
    collection(p) {
      const a = parse(p),
        c = a[a.length - 1];
      return {
        onSnapshot(cb) {
          (subs[c] = subs[c] || []).push(cb);
          emit(c);
        },
      };
    },
    get pending() {
      return out.size;
    },
  };
}

import { withTimeout } from '../lib/async.ts';
import { $ } from '../lib/dom.ts';
import { openSealedRecords, sealedRecords } from '../state/loadRecords.ts';
import { records } from '../state/records.ts';
import { session } from '../state/session.ts';
import { createSupabaseRemote } from '../sync/supabaseRemote.ts';
import { createSyncStore } from '../sync/syncStore.ts';
import { onKeyRecordChange, showLockScreen } from '../ui/lockScreen.ts';
import { render } from '../ui/render.ts';
import { showCurrentView } from '../ui/router.ts';

export async function startApp() {
  showCurrentView();
  render();
  if (self !== top) return showLockScreen('wait', 'For your safety, open this app in its own tab.');
  showLockScreen('wait');
  const cfg = window.BT_CONFIG || {};
  const ck = cfg.supabaseKey || cfg.supabaseAnonKey || '';
  if (!window.BT_REMOTE && !(cfg.supabaseUrl && ck && !/YOUR-/.test(cfg.supabaseUrl + ck)))
    return showLockScreen('config');
  try {
    session.remote = window.BT_REMOTE || createSupabaseRemote(cfg);
  } catch (e) {
    return showLockScreen('config', 'Could not start the sync library — check config.js.');
  }
  let s = null;
  try {
    s = await withTimeout(session.remote.session(), 6000);
  } catch (e) {}
  if (!s) {
    let last = null;
    try {
      last = JSON.parse(localStorage.getItem('bt-last-user') || 'null');
    } catch (e) {}
    if (last && !navigator.onLine) s = last;
    else return showLockScreen('auth');
  }
  openAccount(s);
}

export async function openAccount(s) {
  session.account = s;
  session.userId = s.uid;
  try {
    localStorage.setItem('bt-last-user', JSON.stringify(s));
  } catch (e) {}
  $('#who').textContent = $('#me-em').textContent = s.email || '';
  showLockScreen('wait', 'Opening your budget…');
  session.store = createSyncStore(session.remote, s.uid);
  await session.store.init();
  session.db = session.store;
  session.base = 'u';
  session.mode = 'db';
  for (const k in records) records[k] = [];
  for (const k in records)
    session.db.collection(`${session.base}/${k}`).onSnapshot((x) => {
      sealedRecords[k] = x.docs.map((d) => ({ id: d.id, d: d.data() }));
      openSealedRecords(k);
    });
  session.db.doc(`${session.base}/vault/meta`).onSnapshot((x) => {
    if (!x.exists && x.metadata && x.metadata.fromCache) {
      if (!navigator.onLine)
        showLockScreen('wait', 'You are offline. Connect once on this device to download your budget.');
      return;
    }
    const m = x.exists ? x.data() : null;
    if (session.keyRecord !== undefined && JSON.stringify(m) === JSON.stringify(session.keyRecord)) return;
    session.keyRecord = m;
    onKeyRecordChange();
  });
  session.store.start();
  $('#store').textContent =
    `Everything is encrypted on this device with your passphrase before it syncs — your sync server only ever holds scrambled data. Works offline; changes upload when you are back online.`;
}

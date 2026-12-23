import { sleep } from '../lib/async.ts';
import { $ } from '../lib/dom.ts';
import { saveFile } from '../lib/saveFile.ts';
import { isValidRecord } from '../model/validate.ts';
import { importDataKey, seal, unseal, unwrapDataKey } from '../security/crypto.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { toast } from './toast.ts';

/* backup */
export const buildBackup = async () =>
  JSON.stringify({
    app: 'budget-tracker-backup',
    v: 1,
    created: new Date().toISOString(),
    vault: {
      v: session.keyRecord.v,
      salt: session.keyRecord.salt,
      it: session.keyRecord.it,
      wk: session.keyRecord.wk,
      check: session.keyRecord.check,
      kid: session.keyRecord.kid,
    },
    data: await seal(records, 'backup'),
  });

export function initBackup() {
  $('#bkb').onclick = () => {
    $('#bk-x').hidden = true;
    $('#bk-x').value = '';
    $('#bk-e').textContent = '';
    $('#bk-t').value = '';
    $('#bk-p').value = '';
    $('#bk-f').value = '';
    $('#bk-fn').textContent = 'No file chosen';
    $('#bk').showModal();
  };
  $('#bk-f').onchange = (e) => {
    $('#bk-fn').textContent = e.target.files[0] ? e.target.files[0].name : 'No file chosen';
  };
  $('#bk-c').onclick = () => $('#bk').close();
  $('#bk-dl').onclick = async () => {
    try {
      await saveFile(`budget-backup-${clock.today}.json`, await buildBackup());
      saveSetupProgress({ backup: clock.today });
      toast('Backup ready — keep the file somewhere safe');
    } catch (x) {
      $('#bk-e').textContent = 'The download was cancelled or blocked — try Copy backup text instead.';
    }
  };
  $('#bk-cp').onclick = async () => {
    const t = await buildBackup(),
      x = $('#bk-x');
    x.value = t;
    x.hidden = false;
    x.focus();
    x.select();
    saveSetupProgress({ backup: clock.today });
    try {
      await Promise.race([
        navigator.clipboard.writeText(t),
        sleep(1500).then(() => {
          throw 0;
        }),
      ]);
      toast('Backup copied — paste it into a note or file you keep');
    } catch (e) {
      toast('Select the text in the box and copy it');
    }
  };
  $('#bk-r').onclick = async () => {
    const e = $('#bk-e'),
      b = $('#bk-r');
    e.textContent = '';
    let txt = $('#bk-t').value.trim();
    const f = $('#bk-f').files[0];
    if (f) txt = await f.text();
    if (!txt) return (e.textContent = 'Choose a backup file or paste the backup text.');
    let o;
    try {
      o = JSON.parse(txt);
      if (o.app !== 'budget-tracker-backup') throw 0;
    } catch (x) {
      return (e.textContent = 'That is not a backup from this tracker.');
    }
    b.disabled = true;
    b.textContent = 'Restoring…';
    try {
      let d;
      try {
        const k = await importDataKey(await unwrapDataKey($('#bk-p').value, o.vault));
        d = await unseal(o.data, 'backup', k);
      } catch (x) {
        return (e.textContent = 'That passphrase does not open this backup.');
      }
      let n = 0,
        skip = 0;
      for (const k in records)
        for (const it of Array.isArray(d[k]) ? d[k] : []) {
          if (!isValidRecord(k, it) || typeof it.id !== 'string' || !it.id) {
            skip++;
            continue;
          }
          if (k === 'cfg' && it.id === 'setup') {
            await saveSetupProgress({ ...it, ...setupProgress() });
            continue;
          } // keep this budget's own progress and last-backup date
          await saveRecord(k, it);
          n++;
        }
      $('#bk').close();
      toast(`Restored ${n} entries${skip ? ` · skipped ${skip} damaged` : ''}`);
    } finally {
      b.disabled = false;
      b.textContent = 'Restore';
    }
  };
}

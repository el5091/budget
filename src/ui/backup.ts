/* One encrypted file with everything in it. It opens with the passphrase used when it was made. */
import { openWithRecoveryKey, recoveryKeyDate } from '../app/recovery.ts';
import { openWith } from '../app/vault.ts';
import { withTimeout } from '../lib/async.ts';
import { $, $button, $dialog, $input } from '../lib/dom.ts';
import { shortDate, yearOf } from '../lib/dates.ts';
import { clearInputs, whileBusy } from '../lib/forms.ts';
import { saveFile } from '../lib/saveFile.ts';
import type { Collection, RecordOf } from '../model/types.ts';
import { COLLECTIONS, readRecord, toStored } from '../model/validate.ts';
import { seal, unseal } from '../security/crypto.ts';
import type { KeyRecord, RecoveryRecord, Sealed } from '../security/crypto.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';
import { SETUP_ID, saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const APP_ID = 'budget-tracker-backup';
const LABEL = 'backup';

interface Backup {
  app: typeof APP_ID;
  v: 1;
  created: string;
  vault: KeyRecord;
  /** Opens it with the recovery key of that day. */
  recovery?: RecoveryRecord;
  data: Sealed;
}

async function buildBackup() {
  const { v, salt, it, wk, check, kid } = session.keyRecord!;
  const everything = Object.fromEntries(
    COLLECTIONS.map((c) => [c, records[c].map((r) => ({ ...toStored(r), id: r.id }))]),
  );
  const backup: Backup = {
    app: APP_ID,
    v: 1,
    created: new Date().toISOString(),
    vault: { v, salt, it, wk, check, kid },
    ...(session.recovery && recoveryKeyDate() ? { recovery: session.recovery } : {}),
    data: await seal(everything, LABEL, session.key!),
  };
  return JSON.stringify(backup);
}

function parseBackup(text: string): Backup | null {
  try {
    const backup = JSON.parse(text) as Backup;
    return backup.app === APP_ID ? backup : null;
  } catch {
    return null;
  }
}

/** Puts the backup's entries into the open budget. Returns null if the passphrase does not open it. */
async function restore(backup: Backup, passphrase: string) {
  let contents: Record<string, unknown>;
  try {
    const opened =
      (await openWith(passphrase, backup.vault)) ??
      (backup.recovery && (await openWithRecoveryKey(passphrase, backup.recovery)));
    contents = (await unseal(backup.data, LABEL, opened!.key)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const entries: { collection: Collection; record: RecordOf<Collection> }[] = [];
  let skipped = 0;
  for (const collection of COLLECTIONS) {
    const list = Array.isArray(contents[collection]) ? (contents[collection] as { id?: unknown }[]) : [];
    for (const item of list) {
      const fields = readRecord(collection, item);
      const id = item?.id;
      if (!fields || typeof id !== 'string' || !id) {
        skipped++;
      } else if (collection === 'cfg' && id === SETUP_ID) {
        // keep this budget's own progress and last-backup date
        await saveSetupProgress({ ...fields, ...setupProgress() });
      } else {
        entries.push({ collection, record: { ...fields, id } as RecordOf<Collection> });
      }
    }
  }
  await saveRecords(entries);
  return { restored: entries.length, skipped };
}

function open() {
  clearInputs('#bk-x', '#bk-t', '#bk-p', '#bk-f');
  $('#bk-x').hidden = true;
  $('#bk-e').textContent = '';
  showFileName();
  $dialog('#bk').showModal();
}
function showFileName() {
  $('#bk-fn').textContent = $input('#bk-f').files?.[0]?.name ?? 'No file chosen';
}

async function download() {
  try {
    await saveFile(`budget-backup-${clock.today}.json`, await buildBackup(), {
      type: 'application/json',
      title: 'Budget backup',
    });
    void saveSetupProgress({ backup: clock.today });
    toast('Backup ready — keep the file somewhere safe');
  } catch {
    $('#bk-e').textContent = 'The download was cancelled or blocked — try Copy backup text instead.';
  }
}
async function copy() {
  const text = await buildBackup();
  const box = $input('#bk-x');
  box.value = text;
  box.hidden = false;
  box.focus();
  box.select();
  void saveSetupProgress({ backup: clock.today });
  try {
    await withTimeout(navigator.clipboard.writeText(text), 1500);
    toast('Backup copied — paste it into a note or file you keep');
  } catch {
    toast('Select the text in the box and copy it');
  }
}
async function submitRestore() {
  const error = $('#bk-e');
  error.textContent = '';
  const file = $input('#bk-f').files?.[0];
  const text = file ? await file.text() : $input('#bk-t').value.trim();
  if (!text) {
    error.textContent = 'Choose a backup file or paste the backup text.';
    return;
  }
  const backup = parseBackup(text);
  if (!backup) {
    error.textContent = 'That is not a backup from this tracker.';
    return;
  }
  await whileBusy($button('#bk-r'), 'Restoring…', async () => {
    const result = await restore(backup, $input('#bk-p').value);
    if (!result) {
      error.textContent = 'That passphrase does not open this backup.';
      return;
    }
    $dialog('#bk').close();
    toast(
      `Restored ${result.restored} entries${result.skipped ? ` · skipped ${result.skipped} damaged` : ''}`,
    );
  });
}

export function drawBackupStatus() {
  const { backup } = setupProgress();
  const last = backup
    ? `Last backup: ${shortDate(backup)}, ${yearOf(backup)}.`
    : 'You have not made one yet.';
  $('#me-bk').textContent = `One encrypted file with everything in it. ${last}`;
}
export const openBackup = open;

export function initBackup() {
  $('#bkb').addEventListener('click', open);
  $('#bk-f').addEventListener('change', showFileName);
  $('#bk-c').addEventListener('click', () => $dialog('#bk').close());
  $('#bk-dl').addEventListener('click', download);
  $('#bk-cp').addEventListener('click', copy);
  $('#bk-r').addEventListener('click', submitRestore);
  onLockScreen(() => clearInputs('#bk-x'));
}

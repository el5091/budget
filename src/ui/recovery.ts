/* The recovery key in My account: making one, checking it was really saved, and removing it. */
import { checkRecoveryKey, makeRecoveryKey, recoveryKeyDate, removeRecoveryKey } from '../app/recovery.ts';
import type { NewRecoveryKey } from '../app/recovery.ts';
import { withTimeout } from '../lib/async.ts';
import { shortDate, yearOf } from '../lib/dates.ts';
import { $, $button, $dialog, $input, confirmTwice } from '../lib/dom.ts';
import { clearInputs, onSubmit, whileBusy } from '../lib/forms.ts';
import { saveFile } from '../lib/saveFile.ts';
import { inGroups, lastGroup, tidyKey } from '../security/recoveryKey.ts';
import type { IsoDate } from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { drawChecklist } from './checklist.ts';
import { drawRecoverButton, onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const dayText = (date: IsoDate) => `${shortDate(date)}, ${yearOf(date)}`;
let made: NewRecoveryKey | null = null;

/** After it was made, removed, or changed on another device. */
export function drawRecovery() {
  void checkRecoveryKey().then((isNews) => {
    if (isNews) {
      drawRecovery();
      drawChecklist();
    }
  });
  const made = recoveryKeyDate();
  $('#rk-m').textContent = made
    ? `Made ${dayText(made)}. It opens your budget if you forget your passphrase.`
    : 'You have none. If you forget your passphrase, your budget is lost for good.';
  $('#rk-on').textContent = made ? 'Make a new one' : 'Make a recovery key';
  $('#rk-off').hidden = !made;
  drawRecoverButton();
}

function reset() {
  made = null;
  clearInputs('#rk-p', '#rk-c');
  $('#rk-k').textContent = $('#rk-e').textContent = '';
  $('#rk-1').hidden = false;
  $('#rk-2').hidden = true;
  $('#rk-go').textContent = 'Continue';
}
/** What happens once the dialog closes, when it opened as the last step of the setup. */
let next: (() => void) | null = null;
export function offerRecovery(then: () => void) {
  openRecovery();
  next = then;
  $('#rk-t').textContent =
    `One last thing. Nobody can reset your passphrase for you. ${$('#rk-t').textContent}`;
  $('#rk-x').textContent = 'Not now';
}
export function openRecovery() {
  reset();
  $('#rk-x').textContent = 'Cancel';
  $('#rk-t').textContent = recoveryKeyDate()
    ? 'Your passphrase first. The key you have now stops working once the new one is saved, except on backup files you already made.'
    : 'A code to keep on paper or in a password manager. If you forget your passphrase, it lets you set a new one. Your passphrase first.';
  $dialog('#rk').showModal();
}

async function make() {
  const result = await makeRecoveryKey($input('#rk-p').value);
  if (!$dialog('#rk').open) {
    return;
  }
  if (!result) {
    $('#rk-e').textContent = 'That passphrase did not work.';
    return;
  }
  made = result;
  clearInputs('#rk-p');
  $('#rk-k').textContent = inGroups(made.key);
  $('#rk-1').hidden = true;
  $('#rk-2').hidden = false;
  $('#rk-t').textContent =
    'This is shown only once. Anyone who has it and can sign in to your account can open your budget, so keep it somewhere safe.';
  $('#rk-go').textContent = 'Turn it on';
}
async function turnOn() {
  if (tidyKey($input('#rk-c').value) !== lastGroup(made!.key)) {
    $('#rk-e').textContent = 'That does not match the end of the key above.';
    return;
  }
  if (!(await made!.turnOn())) {
    $('#rk-e').textContent = 'Your budget changed in the meantime. Close this and try again.';
    return;
  }
  $dialog('#rk').close();
  drawRecovery();
  drawChecklist();
  toast('Your recovery key is on');
}

const asText = () =>
  `Budget tracker recovery key\n\n${inGroups(made!.key)}\n\nIf you forget your passphrase, open the app, sign in, tap “Use your recovery key” and type this.\nAnyone who has it and can sign in to your account can open your budget.\nMade ${dayText(clock.today)}\n`;

async function save() {
  try {
    await saveFile('budget-recovery-key.txt', asText(), { type: 'text/plain', title: 'Recovery key' });
  } catch {
    $('#rk-e').textContent = 'The file was cancelled or blocked. Copy the key or write it down instead.';
  }
}
async function copy() {
  try {
    await withTimeout(navigator.clipboard.writeText(inGroups(made!.key)), 1500);
    toast('Copied. Paste it into your password manager');
  } catch {
    getSelection()?.selectAllChildren($('#rk-k'));
    toast('Copy the selected key');
  }
}

export function initRecovery() {
  $('#rk-on').addEventListener('click', openRecovery);
  onSubmit('#rk-f', async () => {
    $('#rk-e').textContent = '';
    const wasMade = !!made;
    await whileBusy($button('#rk-go'), made ? 'Saving…' : 'Checking…', made ? turnOn : make);
    if (made && !wasMade) {
      $('#rk-cp').focus(); // the box it was in is gone
    }
  });
  $('#rk-sv').addEventListener('click', save);
  $('#rk-cp').addEventListener('click', copy);
  $('#rk-x').addEventListener('click', () => $dialog('#rk').close());
  $dialog('#rk').addEventListener('close', () => {
    reset();
    const then = next;
    next = null;
    then?.();
  });
  onLockScreen(() => {
    next = null;
    reset();
  });
  confirmTwice($button('#rk-off'), { ask: () => 'Tap again to remove' }, () => {
    removeRecoveryKey();
    drawRecovery();
    drawChecklist();
    toast('Recovery key removed. Backup files made while it was on still open with it');
  });
}

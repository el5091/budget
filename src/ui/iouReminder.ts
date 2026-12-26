/* A message to send to someone who owes you. The app only writes it; you send it. */
import { shortDate } from '../lib/dates.ts';
import { $, $dialog, $input } from '../lib/dom.ts';
import { copyText } from '../lib/copyText.ts';
import { clearInputs } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import type { Iou } from '../model/types.ts';
import { daysSince } from '../state/clock.ts';
import { findRecord } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

export function reminderText({ who, amt, note, date }: Iou) {
  const what = note.trim().replace(/^for\s+/i, '');
  const when = date && daysSince(date) > 0 ? ` (${shortDate(date)})` : '';
  const amount = money(amt).replace(/\.00$/, '');
  return `Hey ${who}, just a reminder that you still owe me ${amount}${what ? ` for ${what}` : ''}${when}. Thanks!`;
}

export function openReminder(id: string) {
  const iou = findRecord('owed', id);
  if (!iou) {
    return;
  }
  $input('#rm-m').value = reminderText(iou);
  $('#rm-t').textContent = `Remind ${iou.who}`;
  $dialog('#rm').showModal();
}
async function copy() {
  if (await copyText($input('#rm-m').value)) {
    $dialog('#rm').close();
    toast('Copied. Paste it into a message');
  } else {
    $input('#rm-m').select();
    toast('Copy the selected text');
  }
}
async function share() {
  try {
    await navigator.share({ text: $input('#rm-m').value });
    $dialog('#rm').close();
  } catch {
    // closed without sending: the message stays
  }
}
function clear() {
  clearInputs('#rm-m');
  $('#rm-t').textContent = '';
}

export function initIouReminder() {
  $('#rm-sh').hidden = !('share' in navigator);
  $('#rm-sh').addEventListener('click', share);
  $('#rm-cp').addEventListener('click', copy);
  $('#rm-x').addEventListener('click', () => $dialog('#rm').close());
  $dialog('#rm').addEventListener('close', clear);
  onLockScreen(clear);
}

/* The window that chooses an icon, and My account → Look → Icons, which gives everything one at once. */
import { $, $dialog, $input, closest, esc } from '../lib/dom.ts';
import { onSubmit, textOf } from '../lib/forms.ts';
import { ICON_GROUPS, readIcon, suggestedAccountIcon } from '../model/icons.ts';
import { SUBCATEGORIES_ID, hasCategoryIcons, suggestIcons, withoutIcons } from '../model/subcategories.ts';
import { deleteRecord, findRecord, records, saveRecords } from '../state/records.ts';
import type { Entry } from '../state/records.ts';
import { iconHtml } from './icons.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const NO_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.5M15 9.5v.5"/></svg>';
/** What is on a button that opens the window: the icon, or a faint face while there is none. */
export const pickerFace = (icon: string | undefined) => iconHtml(icon) || NO_ICON;

let onChoose: (icon: string) => void = () => {};

/** Asks for an icon; an empty one means none. */
export function pickIcon(name: string, current: string | undefined, choose: (icon: string) => void) {
  onChoose = choose;
  $('#ic-t').textContent = name ? `Icon for ${name}` : 'Icon';
  $('#ic-l').innerHTML = ICON_GROUPS.map((group) => {
    const buttons = group.icons.map(
      (icon) =>
        `<button type="button" data-icon="${esc(icon)}" aria-pressed="${icon === current}">${esc(icon)}</button>`,
    );
    return `<div role="group" aria-label="${group.name}"><p class="mute">${group.name}</p><div class="ics">${buttons.join('')}</div></div>`;
  }).join('');
  $input('#ic-o').value = '';
  $('#ic-e').textContent = '';
  $('#ic-n').hidden = !current;
  $dialog('#ic').showModal();
}
function finish(icon: string) {
  $dialog('#ic').close();
  onChoose(icon);
}

/* Everything at once */

const hasIcons = () => hasCategoryIcons() || records.acct.some((a) => a.icon);
export function drawIconSettings() {
  $('#ic-all').hidden = !withSuggestions().length;
  $('#ic-none').hidden = !hasIcons();
}
/** The records that change when everything without an icon gets the suggested one. */
function withSuggestions(): Entry[] {
  const list = suggestIcons();
  const accounts = records.acct.flatMap((account): Entry[] => {
    const icon = account.icon ? undefined : suggestedAccountIcon(account.type);
    return icon ? [{ collection: 'acct', record: { ...account, icon } }] : [];
  });
  return [...(list ? [{ collection: 'cfg' as const, record: list }] : []), ...accounts];
}
function withNone(): Entry[] {
  const list = withoutIcons();
  const accounts = records.acct
    .filter((a) => a.icon)
    .map(({ icon: _icon, ...record }): Entry => ({ collection: 'acct', record }));
  return [...(list ? [{ collection: 'cfg' as const, record: list }] : []), ...accounts];
}
function change(entries: Entry[], message: string) {
  const before = entries.flatMap(({ collection, record }): Entry[] => {
    const old = findRecord(collection, record.id);
    return old ? [{ collection, record: old }] : [];
  });
  const hadList = !!findRecord('cfg', SUBCATEGORIES_ID);
  void saveRecords(entries);
  toast(message, async () => {
    await saveRecords(before);
    if (!hadList) {
      deleteRecord('cfg', SUBCATEGORIES_ID);
    }
  });
}

export function initIconPicker() {
  $('#ic-all').addEventListener('click', () => change(withSuggestions(), 'Icons added'));
  $('#ic-none').addEventListener('click', () => change(withNone(), 'Icons removed'));
  $('#ic-l').addEventListener('click', (event) => {
    const icon = closest(event, '[data-icon]')?.dataset.icon;
    if (icon) {
      finish(icon);
    }
  });
  $('#ic-n').addEventListener('click', () => finish(''));
  $('#ic-x').addEventListener('click', () => $dialog('#ic').close());
  onSubmit('#ic-f', () => {
    const icon = readIcon(textOf('#ic-o'));
    if (icon) {
      finish(icon);
    } else {
      $('#ic-e').textContent = 'That is not one emoji. Flags do not work on every device.';
    }
  });
  onLockScreen(() => {
    $('#ic-t').textContent = $input('#ic-o').value = '';
    $('#ic-l').innerHTML = '';
    onChoose = () => {};
  });
}

/* The Add window and its tabs. */
import { $, $$, $dialog, $input, $select, closest } from '../lib/dom.ts';
import type { Frequency } from '../model/types.ts';
import { onLockScreen } from './lockScreen.ts';

/** The first box of each tab. */
const FIRST_FIELD = {
  exp: '#e-quick',
  pay: '#p-src',
  in: '#i-src',
  owed: '#o-who',
  acct: '#a-name',
  hold: '#h-sym',
} as const;
export type AddTab = keyof typeof FIRST_FIELD;

export const isAddOpen = () => $dialog('#add').open;
export const closeAddDialog = () => $dialog('#add').close();
export const showAddError = (message: string) => {
  $('#add-e').textContent = message;
};

function showTab(tab: string) {
  for (const button of $$('.tabs button')) {
    const isChosen = button.dataset.t === tab;
    button.setAttribute('aria-selected', String(isChosen));
    if (isChosen) {
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  for (const form of $$('.frm')) {
    form.classList.toggle('on', form.id === `f-${tab}`);
  }
  showAddError('');
}
let isRepeatPreset = false;
/** "Add a bill" starts on every month. Any other way in must not keep that. */
function presetRepeat(freq: Frequency | undefined) {
  if (freq || isRepeatPreset) {
    $select('#e-rep').value = freq ?? '';
    $('#e-rep').dispatchEvent(new Event('change'));
    if ($input('#e-back').checked) {
      $input('#e-back').click(); // a refund cannot repeat
    }
  }
  isRepeatPreset = !!freq;
}

export function openAddDialog(tab: AddTab, repeat?: Frequency) {
  presetRepeat(repeat);
  if (!isAddOpen()) {
    $dialog('#add').showModal();
  }
  showTab(tab);
  if (matchMedia('(pointer:fine)').matches) {
    $(FIRST_FIELD[tab]).focus();
  }
}

export function initAddDialog() {
  const dialog = $dialog('#add');
  for (const button of $$('.tabs button')) {
    button.addEventListener('click', () => showTab(button.dataset.t!));
  }
  document.addEventListener('click', (event) => {
    const button = closest(event, '[data-add]');
    if (button) {
      openAddDialog(button.dataset.add as AddTab, button.dataset.repeat as Frequency | undefined);
    }
  });
  $('#add-x').addEventListener('click', closeAddDialog);
  dialog.addEventListener('mousedown', (event) => {
    const box = dialog.getBoundingClientRect();
    const isInside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (event.target === dialog && !isInside) {
      closeAddDialog();
    }
  });
  onLockScreen(() => {
    for (const input of $$<HTMLInputElement>('#add input:not([type=date], [type=checkbox])')) {
      input.value = '';
    }
    $('#e-hint').textContent = $('#e-qs').textContent = '';
  });
}

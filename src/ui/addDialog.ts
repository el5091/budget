/* The Add window and its tabs. */
import { $, $$, $dialog, closest } from '../lib/dom.ts';
import { onLockScreen } from './lockScreen.ts';

/** The first box of each tab. */
const FIRST_FIELD = {
  exp: '#e-desc',
  pay: '#p-src',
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
    button.setAttribute('aria-selected', String(button.dataset.t === tab));
  }
  for (const form of $$('.frm')) {
    form.classList.toggle('on', form.id === `f-${tab}`);
  }
  showAddError('');
}
export function openAddDialog(tab: AddTab) {
  showTab(tab);
  if (!isAddOpen()) {
    $dialog('#add').showModal();
  }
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
      openAddDialog(button.dataset.add as AddTab);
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
    $('#e-hint').textContent = '';
  });
}

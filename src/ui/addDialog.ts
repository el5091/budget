/* The Add window and its tabs. */
import { $, $$, $dialog, $input, $select, closest } from '../lib/dom.ts';
import type { Frequency } from '../model/types.ts';
import { onLockScreen } from './lockScreen.ts';
import {
  clearSummaries,
  hasOptionsOpen,
  initMoreOptions,
  restoreOptions,
  showOptions,
} from './moreOptions.ts';

/** The first box of each tab. */
const FIRST_FIELD = {
  exp: '#e-desc',
  pay: '#p-src',
  in: '#i-src',
  move: '#t-from',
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

const isIncome = (tab: string) => tab === 'pay' || tab === 'in';
/** The less common kinds, behind More. */
function showMoreTabs(isOpen: boolean) {
  $('#add-ms').hidden = !isOpen;
  $('#add-mt').setAttribute('aria-expanded', String(isOpen));
}
function showTab(tab: string) {
  const shown = isIncome(tab) ? 'pay' : tab; // one tab for both
  for (const button of $$('#add [role=tab]')) {
    button.setAttribute('aria-selected', String(button.dataset.t === shown));
  }
  showMoreTabs(!!$(`#add [data-t=${shown}]`).closest('#add-ms'));
  $('#add-in').hidden = !isIncome(tab);
  for (const button of $$('#add-in button')) {
    button.setAttribute('aria-pressed', String(button.dataset.in === tab));
  }
  for (const form of $$('.frm')) {
    form.classList.toggle('on', form.id === `f-${tab}`);
  }
  showAddError('');
}
/** Changing your mind about the kind of income keeps what was typed. */
const INCOME_BOXES = { pay: ['#p-src', '#p-net'], in: ['#i-src', '#i-amt'] } as const;
function switchIncome(to: 'pay' | 'in') {
  const [fromName, fromAmount] = INCOME_BOXES[to === 'pay' ? 'in' : 'pay'];
  const [toName, toAmount] = INCOME_BOXES[to];
  if ($input(fromAmount).value && !$input(toAmount).value) {
    for (const [source, target] of [
      [fromName, toName],
      [fromAmount, toAmount],
    ] as const) {
      $input(target).value = $input(source).value;
      $input(source).value = '';
      for (const selector of [source, target]) {
        $(selector).dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }
  showTab(to);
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

interface OpenWith {
  /** How often an expense repeats: a bill. */
  repeat?: Frequency | undefined;
  /** Shows the options, when what is needed is among them. */
  withOptions?: boolean;
}
export function openAddDialog(tab: AddTab, { repeat, withOptions = !!repeat }: OpenWith = {}) {
  presetRepeat(repeat);
  if (!isAddOpen()) {
    restoreOptions();
    $dialog('#add').showModal();
  }
  showTab(tab);
  if (withOptions && (tab === 'exp' || tab === 'pay') && !hasOptionsOpen(tab)) {
    showOptions(tab, true);
  }
  if (matchMedia('(pointer:fine)').matches) {
    $(FIRST_FIELD[tab]).focus();
  }
}

export function initAddDialog() {
  const dialog = $dialog('#add');
  initMoreOptions();
  for (const button of $$('#add [role=tab]')) {
    button.addEventListener('click', () => showTab(button.dataset.t!));
  }
  $('#add-mt').addEventListener('click', () => showMoreTabs($('#add-ms').hidden));
  for (const button of $$('#add-in button')) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'false') {
        switchIncome(button.dataset.in as 'pay' | 'in');
      }
    });
  }
  document.addEventListener('click', (event) => {
    const button = closest(event, '[data-add]');
    if (button) {
      openAddDialog(button.dataset.add as AddTab, {
        repeat: button.dataset.repeat as Frequency | undefined,
      });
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
    clearSummaries();
  });
}

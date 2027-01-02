/* My account: your categories, and what each is tied to. Each change saves at once and can be undone. */
import { $, $input, accountOptions, closest, esc, setHtml } from '../lib/dom.ts';
import {
  MAX_NAME_LENGTH,
  SUBCATEGORIES_ID,
  addCategory,
  findSubcategory,
  removeCategory,
  renameCategory,
  subcategories,
  tieCategory,
} from '../model/subcategories.ts';
import type { ListChange, SplitBucket } from '../model/subcategories.ts';
import type { Subcategory } from '../model/types.ts';
import { deleteRecord, findRecord, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { pickIcon, pickerFace } from './iconPicker.ts';
import { onLockScreen } from './lockScreen.ts';
import { tieOptions } from './subcategorySelect.ts';
import { toast } from './toast.ts';

function rowHtml({ name, only, from, icon }: Subcategory, index: number) {
  const named = `data-name="${esc(name)}"`;
  const accounts = records.acct.length
    ? `<select id="ctf-${index}" data-ctf ${named} aria-label="${esc(name)}: usually paid from"><option value="">Any account</option>${accountOptions(records.acct, from)}</select>`
    : '';
  return `<div class="ctr cat"><button type="button" class="icb" id="cti-${index}" data-cti ${named} aria-label="Icon for ${esc(name)}">${pickerFace(icon)}</button><input id="ctn-${index}" data-ctn ${named} value="${esc(name)}" maxlength="${MAX_NAME_LENGTH}" aria-label="Rename ${esc(name)}" autocomplete="off"><select id="cto-${index}" data-cto ${named} aria-label="${esc(name)}: counts as">${tieOptions(only)}</select>${accounts}<button type="button" class="x" id="ctd-${index}" data-ctd ${named} aria-label="Remove ${esc(name)}">×</button></div>`;
}

export function drawSubcategorySettings() {
  const rows = subcategories().map(rowHtml).join('');
  setHtml(
    $('#ct-l'),
    `${rows}<form class="ctr" data-cta><input id="ct-new" maxlength="${MAX_NAME_LENGTH}" placeholder="New category" aria-label="New category" autocomplete="off"><button>Add</button></form>`,
  );
}
/** A change redraws the list, which takes away the box the cursor was in or on its way to. */
const keepFocusNear = (id: string) =>
  setTimeout(() => {
    if (document.activeElement === document.body) {
      document.getElementById(id)?.focus();
    }
  });

function apply({ list, done, problem }: ListChange) {
  if (!list) {
    if (problem) {
      toast(problem);
    }
    return;
  }
  const before = findRecord('cfg', SUBCATEGORIES_ID);
  void saveRecord('cfg', list);
  toast(done!, () => {
    if (before) {
      return saveRecord('cfg', before);
    }
    deleteRecord('cfg', SUBCATEGORIES_ID);
    return Promise.resolve();
  });
}

function tie(name: string, { dataset, value, selectedOptions }: HTMLSelectElement) {
  const label = selectedOptions[0]!.text;
  if (dataset.cto !== undefined) {
    const done = value
      ? `${name}: ${label.replace('Always', 'always')} from now on. Past expenses stay`
      : `${name} can be in Needs or Wants`;
    apply({ ...tieCategory(name, { only: value as SplitBucket | '' }), done });
  } else {
    apply({
      ...tieCategory(name, { from: value }),
      done: `${name}: ${value ? `paid from ${label}` : 'any account'}`,
    });
  }
}

export function initSubcategorySettings() {
  const area = $('#ct-l');
  onLockScreen(() => setHtml(area, ''));
  area.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $input('#ct-new').value.trim();
    if (name) {
      apply(addCategory(name));
      keepFocusNear('ct-new');
    }
  });
  area.addEventListener('change', (event) => {
    const input = closest<HTMLInputElement | HTMLSelectElement>(event, '[data-name]');
    if (!input || !session.key) {
      return; // locking takes the cursor away from a half-typed name
    }
    const name = input.dataset.name!;
    if (input instanceof HTMLSelectElement) {
      tie(name, input);
      keepFocusNear(input.id);
      return;
    }
    const change = renameCategory(name, input.value.trim());
    if (!change.list) {
      input.value = name;
    }
    apply(change);
    keepFocusNear(input.id);
  });
  area.addEventListener('click', (event) => {
    const face = closest(event, '[data-cti]');
    if (face) {
      const name = face.dataset.name!;
      const current = findSubcategory(name)?.icon;
      pickIcon(name, current, (icon) => {
        if (icon !== (current ?? '')) {
          apply({
            ...tieCategory(name, { icon }),
            done: icon ? `${name} has a new icon` : `${name} has no icon`,
          });
        }
        keepFocusNear(face.id);
      });
      return;
    }
    const button = closest(event, '[data-ctd]');
    if (button) {
      apply(removeCategory(button.dataset.name!));
      keepFocusNear(button.id);
    }
  });
}

/* "+ New category" at the end of every category list: asks for a name, saves the category and chooses it. */
import { $, $dialog, $input, $select, setHtml } from '../lib/dom.ts';
import { clearInputs, onSubmit, textOf } from '../lib/forms.ts';
import { MAX_NAME_LENGTH, addCategory, subcategories } from '../model/subcategories.ts';
import type { SplitBucket } from '../model/subcategories.ts';
import { saveRecord } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { subcategoryOptions, tieOptions } from './subcategorySelect.ts';

/** The list to choose the new one in; by id, as the import draws its lists again. */
let targetId = '';

const findExisting = (name: string) =>
  subcategories().find((s) => s.name.toLowerCase() === name.toLowerCase())?.name;

function chooseIn(id: string, name: string) {
  const select = document.getElementById(id) as HTMLSelectElement | null;
  if (!select) {
    return;
  }
  setHtml(select, subcategoryOptions('needs', name));
  select.value = name;
  for (const type of ['input', 'change']) {
    select.dispatchEvent(new Event(type, { bubbles: true }));
  }
  document.getElementById(id)?.focus();
}

async function create() {
  const name = textOf('#nc-n');
  if (!name) {
    $('#nc-e').textContent = 'Give it a name.';
    return;
  }
  if (!findExisting(name)) {
    const { list, problem } = addCategory(name, ($select('#nc-b').value as SplitBucket) || undefined);
    if (!list) {
      $('#nc-e').textContent = `${problem}.`;
      return;
    }
    await saveRecord('cfg', list);
  }
  if ($dialog('#nc').open) {
    $dialog('#nc').close();
    chooseIn(targetId, findExisting(name) ?? name);
  }
}

/** Runs before the forms hear of it: to them, "new" is never a choice. */
function onListChange(event: Event) {
  const select = event.target;
  if (!(select instanceof HTMLSelectElement)) {
    return;
  }
  if (select.selectedOptions[0]?.dataset.new === undefined) {
    if (select.querySelector('[data-new]')) {
      select.dataset.was = select.value;
    }
    return;
  }
  event.stopImmediatePropagation();
  if (event.type === 'input') {
    return; // "change" comes right after
  }
  select.value =
    select.dataset.was ?? [...select.options].find((option) => option.defaultSelected)?.value ?? '';
  targetId = select.id;
  clear();
  $dialog('#nc').showModal();
}
function clear() {
  clearInputs('#nc-n', '#nc-b');
  $('#nc-e').textContent = '';
}

export function initNewCategory() {
  setHtml($('#nc-b'), tieOptions());
  $input('#nc-n').maxLength = MAX_NAME_LENGTH;
  for (const type of ['input', 'change']) {
    document.addEventListener(type, onListChange, true);
  }
  onSubmit('#nc-f', create);
  $('#nc-x').addEventListener('click', () => $dialog('#nc').close());
  onLockScreen(clear);
}

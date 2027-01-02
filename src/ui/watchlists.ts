/* The window that makes, renames and deletes a watchlist. */
import { $, $button, $dialog, $input, confirmTwice } from '../lib/dom.ts';
import { onSubmit, textOf } from '../lib/forms.ts';
import { newId } from '../lib/numbers.ts';
import { MAIN_LIST, MAX_LISTS, nameProblem, newListId, watchedIn, watchlists } from '../model/watchlists.ts';
import { deleteRecord, deleteRecords, saveRecord, saveRecords } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

const MAX_NAME = 40;
/** The list being renamed; empty for a new one. */
let editingId = '';
let onMade: (id: string) => void = () => {};
let resetDelete = () => {};

export function openWatchlist(id = '', whenMade: (id: string) => void = () => {}) {
  editingId = id;
  onMade = whenMade;
  $('#wl-t').textContent = id ? 'Edit watchlist' : 'New watchlist';
  $('#wl-s').textContent = id ? 'Save' : 'Add watchlist';
  $('#wl-d').hidden = !id || id === MAIN_LIST;
  $('#wl-e').textContent = '';
  $input('#wl-n').value = watchlists().find((l) => l.id === id)?.name ?? '';
  resetDelete();
  $dialog('#wl').showModal();
}

async function save() {
  const name = textOf('#wl-n');
  const problem =
    nameProblem(name, editingId) ||
    (!editingId && watchlists().length >= MAX_LISTS ? `You can have up to ${MAX_LISTS} watchlists.` : '');
  $('#wl-e').textContent = problem;
  if (problem) {
    return;
  }
  const id = editingId || newListId(newId());
  const made = onMade;
  await saveRecord('cfg', { id, name });
  if ($dialog('#wl').open) {
    $dialog('#wl').close();
    made(id);
  }
}
function remove() {
  const watched = watchedIn(editingId);
  deleteRecords(
    'hold',
    watched.map((h) => h.id),
  );
  const old = deleteRecord('cfg', editingId);
  $dialog('#wl').close();
  if (old && 'name' in old) {
    toast(`${old.name} deleted`, () =>
      saveRecords([
        { collection: 'cfg', record: old },
        ...watched.map((record) => ({ collection: 'hold' as const, record })),
      ]),
    );
  }
}

export function initWatchlists() {
  $input('#wl-n').maxLength = MAX_NAME;
  onSubmit('#wl-f', save);
  $('#wl-x').addEventListener('click', () => $dialog('#wl').close());
  const ask = () => {
    const count = watchedIn(editingId).length;
    return count ? `Tap again: ${count} on it go too` : 'Tap again to delete';
  };
  resetDelete = confirmTwice($button('#wl-d'), { ask }, remove);
  onLockScreen(() => {
    $input('#wl-n').value = '';
  });
}

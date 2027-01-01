/* The window that splits an expense already logged, such as one from a bank file. */
import { $, $dialog } from '../lib/dom.ts';
import { onSubmit } from '../lib/forms.ts';
import { money } from '../lib/format.ts';
import { newId } from '../lib/numbers.ts';
import { iousFor, shareOut } from '../model/sharedCosts.ts';
import type { Expense } from '../model/types.ts';
import { deleteRecords, saveRecords } from '../state/records.ts';
import { onLockScreen } from './lockScreen.ts';
import { PeopleSplit } from './peopleSplit.ts';
import { toast } from './toast.ts';

let expense: Expense | null = null;
const people = new PeopleSplit('#sx-p', () => expense?.amt ?? 0);

export function openSplit(entry: Expense) {
  expense = entry;
  $('#sx-n').textContent = `${entry.desc} · ${money(entry.amt)}`;
  $('#sx-e').textContent = '';
  people.reset();
  $dialog('#sx').showModal();
}
function save() {
  const problem = people.problem();
  $('#sx-e').textContent = problem;
  if (problem || !expense) {
    return;
  }
  const parts = people.read();
  const ious = iousFor(expense, parts, newId);
  const { own } = shareOut(expense.amt, parts);
  void saveRecords(ious.map((record) => ({ collection: 'owed', record })));
  $dialog('#sx').close();
  toast(`Split · your share is ${money(own)}`, () =>
    deleteRecords(
      'owed',
      ious.map((o) => o.id),
    ),
  );
}
export function initSplitExpense() {
  people.init();
  onSubmit('#sx-f', save, (problem) => {
    $('#sx-e').textContent = problem;
  });
  $('#sx-x').addEventListener('click', () => $dialog('#sx').close());
  onLockScreen(() => {
    expense = null;
    people.reset(0);
    $('#sx-n').textContent = '';
  });
}

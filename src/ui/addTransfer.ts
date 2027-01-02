/* Moving money between accounts: from, to and how much. */
import { addRepeating } from '../app/repeating.ts';
import { $, $input, $select } from '../lib/dom.ts';
import { clearInputs, numberOf, onSubmit, textOf } from '../lib/forms.ts';
import { money, nextDateNote } from '../lib/format.ts';
import { newId } from '../lib/numbers.ts';
import { isLiability } from '../model/accountTypes.ts';
import { assetAccounts, defaultAccountId, findAccount } from '../model/balances.ts';
import { FREQUENCIES } from '../model/schedule.ts';
import { savingBucket, savingName, transfer } from '../model/transfers.ts';
import type { Frequency } from '../model/types.ts';
import { periodWord } from '../model/period.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { fillAccountSelect, keepChoice } from './accounts.ts';
import { closeAddDialog, showAddError } from './addDialog.ts';
import { onLockScreen } from './lockScreen.ts';
import { dayName, drawSummary, onOptionsToggle } from './moreOptions.ts';
import { toast } from './toast.ts';

/** Where the money came from before the last change, for swapping. */
let fromBefore = '';

const isAskedEachTime = () => !!$select('#t-rep').value && $input('#t-vary').checked;
const fromAccount = () => findAccount($select('#t-from').value);
const toAccount = () => findAccount($select('#t-to').value);

export function drawAddTransfer() {
  fillAccountSelect($select('#t-from'), assetAccounts(), {
    empty: 'Choose an account',
    suggested: defaultAccountId(),
  });
  drawTo();
}
/** Every account but the one the money leaves. */
function drawTo() {
  fromBefore = $select('#t-from').value;
  fillAccountSelect(
    $select('#t-to'),
    records.acct.filter((a) => a.id !== fromBefore),
    { empty: 'Choose an account' },
  );
  drawHint();
  drawLine();
}
function onFrom() {
  const to = toAccount();
  const isSwap = to?.id === $select('#t-from').value;
  const before = findAccount(fromBefore);
  drawTo();
  if (isSwap && before) {
    $select('#t-to').value = before.id;
    drawHint();
  }
}

function drawHint() {
  const [from, to] = [fromAccount(), toAccount()];
  const bucket = savingBucket(from, to);
  $('#t-sw').hidden = !bucket;
  $('#t-svl').textContent = bucket ? `Count it toward ${savingName(bucket)} in my plan` : '';
  $('#t-hint').textContent =
    records.acct.length < 2
      ? 'Add a second account first, under More.'
      : !to
        ? ''
        : isLiability(to)
          ? `It pays down ${to.name}. What you bought was already counted, so this is not spending.`
          : bucket && $input('#t-save').checked
            ? `It counts as money you set aside this ${periodWord()}.`
            : 'It only moves. Nothing is counted as spent or saved.';
}
function drawRepeat() {
  $('#t-rx').hidden = !$select('#t-rep').value;
  $('#t-aml').textContent = isAskedEachTime() ? 'Amount (optional)' : 'Amount';
}

/** Says what will be saved while the options are closed. */
function drawLine() {
  const repeats = $select('#t-rep').value as Frequency | '';
  drawSummary('move', '', [
    dayName($input('#t-date').value || clock.today),
    repeats && FREQUENCIES[repeats].name.toLowerCase(),
    isAskedEachTime() && 'amount asked each time',
    textOf('#t-note') && `note: ${textOf('#t-note')}`,
  ]);
}

/** The accounts stay, for logging several. */
function reset() {
  clearInputs('#t-amt', '#t-note', '#t-rep');
  $input('#t-date').value = clock.today;
  $input('#t-vary').checked = false;
  $input('#t-save').checked = true;
  drawRepeat();
  drawHint();
  drawLine();
}

async function add() {
  const [from, to] = [fromAccount(), toAccount()];
  if (!from || !to) {
    return showAddError('Choose where the money leaves and where it goes');
  }
  const amount = numberOf('#t-amt');
  const vary = isAskedEachTime();
  if (!(amount > 0 || (vary && amount === 0))) {
    return showAddError('Add an amount');
  }
  const date = $input('#t-date').value || clock.today;
  const repeats = $select('#t-rep').value as Frequency | '';
  const template = transfer(from, to, amount, {
    note: textOf('#t-note'),
    countsAsSaving: $input('#t-save').checked,
  });
  showAddError('');
  closeAddDialog();
  reset();
  if (repeats) {
    const next = await addRepeating(repeats, date, { kind: 'exp', t: template, ...(vary ? { vary } : {}) });
    toast(`${template.desc} repeats ${FREQUENCIES[repeats].name.toLowerCase()}${nextDateNote(next)}`);
  } else {
    void saveRecord('exp', { id: newId(), date, ...template });
    toast(`Moved ${money(amount)} to ${to.name}`);
  }
}

export function initAddTransfer() {
  $('#t-from').addEventListener('change', () => {
    keepChoice($select('#t-from'));
    onFrom();
  });
  $('#t-to').addEventListener('change', drawHint);
  $('#t-save').addEventListener('change', drawHint);
  $('#t-rep').addEventListener('change', drawRepeat);
  $('#t-vary').addEventListener('change', drawRepeat);
  $('#f-move').addEventListener('change', drawLine);
  onOptionsToggle('move', drawLine);
  onLockScreen(() => {
    reset();
    $('#t-hint').textContent = '';
  });
  onSubmit('#f-move', add, showAddError);
}

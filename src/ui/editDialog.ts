/* The window that edits any entry. FIELDS says how each field looks; the editors below say which fields each
   kind of entry has, and how what was typed turns back into an entry. */
import { saveQuotes, typedQuote } from '../app/prices.ts';
import { bucketFor, guessSubcategory } from '../app/sortWords.ts';
import { addDays, dayOf, shortDate } from '../lib/dates.ts';
import {
  $,
  $button,
  $dialog,
  $input,
  $select,
  accountOptions,
  confirmTwice,
  esc,
  setHtml,
} from '../lib/dom.ts';
import { numberOf } from '../lib/forms.ts';
import { formatShares, money } from '../lib/format.ts';
import { PRECISE_DIGITS, numberBox, settleAll, withCents } from '../lib/numberBox.ts';
import { newId, roundCents, roundShares } from '../lib/numbers.ts';
import {
  detailedType,
  detailedTypeOptions,
  isLiability,
  isOwedType,
  readDetailedType,
} from '../model/accountTypes.ts';
import {
  accountName,
  assetAccounts,
  balanceOf,
  balanceToday,
  findAccount,
  isRefund,
} from '../model/balances.ts';
import { bucketInfo, categoryOptions, notARefund } from '../model/buckets.ts';
import { goalProgress, lastRank } from '../model/goals.ts';
import { costPerShare, editHolding, quoteFor } from '../model/holdings.ts';
import { isExtra, isPlanned, moneyIn, startsPlanned } from '../model/moneyIn.ts';
import { planFor, sharesOf, withPlan } from '../model/plans.ts';
import { fillPaycheck, splitAmounts, withSplit } from '../model/paychecks.ts';
import { subcategoriesIn, subcategoryName, withSubcategory } from '../model/subcategories.ts';
import { frequencyOptions, nextDate } from '../model/schedule.ts';
import { canShare, othersShare, shareText } from '../model/sharedCosts.ts';
import type {
  Account,
  Category,
  Collection,
  Expense,
  Frequency,
  Goal,
  Holding,
  Iou,
  Paycheck,
  PaycheckTemplate,
  Person,
  RecordOf,
  Repeating,
  SplitPart,
} from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, findRecord, records, saveRecord, saveRecords } from '../state/records.ts';
import type { Entry } from '../state/records.ts';
import { deleteWithUndo } from './entryRow.ts';
import { pickIcon, pickerFace } from './iconPicker.ts';
import { onLockScreen } from './lockScreen.ts';
import { PeopleSplit } from './peopleSplit.ts';
import { SplitEditor } from './splitEditor.ts';
import { fillSubcategorySelect } from './subcategorySelect.ts';
import { openSplit } from './splitExpense.ts';
import { toast } from './toast.ts';

type Control =
  | 'date'
  | 'optionalDate'
  | 'text'
  | 'money'
  | 'precise' // more than two decimals, like a share count
  | 'check'
  | 'category'
  | 'subcategory'
  | 'account'
  | 'asset' // an account that is not a debt
  | 'accountType'
  | 'icon'
  | 'frequency'
  | 'split'
  | 'people';
const FIELDS = {
  date: { label: 'Date', control: 'date' },
  goal: { label: 'Goal amount', control: 'money' },
  acct: { label: 'Kept in', control: 'asset' },
  keep: { label: 'Money there for other things', control: 'money', wide: true },
  by: { label: 'By (optional)', control: 'optionalDate' },
  desc: { label: 'Description', control: 'text', wide: true },
  amt: { label: 'Amount', control: 'money' },
  back: { label: 'This is a refund: the money came back', control: 'check' },
  cat: { label: 'Kind', control: 'category' },
  sub: { label: 'Category', control: 'subcategory' },
  from: { label: 'Paid from', control: 'account', wide: true },
  to: { label: 'Goes into or pays off', control: 'account', wide: true },
  src: { label: 'Source', control: 'text', wide: true },
  what: { label: 'What is it?', control: 'text', wide: true },
  into: { label: 'Goes into', control: 'account', wide: true },
  inplan: { label: 'Count it in my plan', control: 'check' },
  gross: { label: 'Pay before taxes', control: 'money' },
  tax: { label: 'Taxes', control: 'money' },
  ded: { label: 'Other amounts taken out', control: 'money' },
  net: { label: 'Take-home', control: 'money' },
  split: { label: '', control: 'split' },
  who: { label: 'Who', control: 'text' },
  note: { label: 'For', control: 'text' },
  paid: { label: 'Repaid', control: 'check' },
  paidDate: { label: 'Repaid on', control: 'date' },
  name: { label: 'Name', control: 'text', wide: true },
  type: { label: 'Type', control: 'accountType' },
  icon: { label: 'Icon', control: 'icon' },
  bal: { label: 'Balance right now', control: 'money' },
  freq: { label: 'Repeats', control: 'frequency' },
  next: { label: 'Next date', control: 'date' },
  vary: { label: 'The amount varies — ask me each time', control: 'check' },
  adj: { label: 'Paid a day early before weekends and bank holidays', control: 'check' },
  share: { label: 'Split each one: others owe me their part', control: 'people' },
  active: { label: 'Active — keep logging this', control: 'check' },
  sh: { label: 'Shares', control: 'precise' },
  cps: { label: 'Paid per share', control: 'precise' },
  pnow: { label: 'Price now', control: 'precise', wide: true },
  sell: { label: 'Sell this many', control: 'precise' },
  sellp: { label: 'Sale price', control: 'precise' },
} satisfies Record<string, { label: string; control: Control; wide?: boolean }>;
type FieldName = keyof typeof FIELDS;

type Values = Partial<Record<FieldName, unknown>>;
type Result<T> = T | { error: string };
interface Editor<T> {
  title: (entry: T) => string;
  fields: FieldName[];
  values: (entry: T) => Values;
  note?: (entry: T) => string;
  /** Extra behaviour once the fields are on screen. */
  setUp?: (values: Values) => void;
  /** Another entry the same window changes. */
  also?: (entry: T) => Entry[];
  /** The changed entry, or what is wrong. */
  read: (entry: T) => Result<T>;
}

const split = new SplitEditor('ed');
const idOf = (field: FieldName) => `#ed-${field}`;
const amount = (field: FieldName) => roundCents(numberOf(idOf(field)));
const precise = (field: FieldName) => roundShares(numberOf(idOf(field)));
const text = (field: FieldName) => $input(idOf(field)).value.trim();
const checked = (field: FieldName) => $input(idOf(field)).checked;

const NEEDS_AMOUNT = { error: 'Add a description and an amount.' };
const NEEDS_NET = { error: 'Take-home must be more than zero.' };

const readExpenseFields = () => ({
  desc: text('desc'),
  amt: amount('amt'),
  cat: text('cat') as Category,
  from: text('from'),
  to: text('to'),
});
/** The category follows the bucket when it cannot be in it, and the bucket a category tied to one. */
function followBucket(values: Values) {
  const fill = (current: string) =>
    fillSubcategorySelect($select(idOf('sub')), $select(idOf('cat')).value, current);
  fill(subcategoryName({ sub: String(values.sub ?? '') }));
  $(idOf('cat')).addEventListener('change', () => {
    const isAllowed = subcategoriesIn(text('cat')).some((s) => s.name === text('sub'));
    fill(isAllowed ? text('sub') : guessSubcategory(text('desc'), text('cat')));
  });
  $(idOf('sub')).addEventListener('change', () => {
    $select(idOf('cat')).value = bucketFor(text('sub'), text('cat') as Category);
  });
}
const people = new PeopleSplit('#ed-people', () => amount('amt'));
/** Who shares a repeating bill, for the buckets where that makes sense. */
function followSharing(share: Person[] = []) {
  const box = $input(idOf('share'));
  const update = () => {
    const isPossible = canShare({ cat: text('cat') as Category, amt: 1 });
    box.closest('label')!.hidden = !isPossible;
    $('#ed-people').hidden = !isPossible || !box.checked;
    people.drawNote();
  };
  people.init();
  people.load(share.length ? share : [{ who: '', amount: 0 }]);
  for (const field of ['share', 'cat', 'sub'] as const) {
    $(idOf(field)).addEventListener('change', update);
  }
  $(idOf('amt')).addEventListener('input', () => people.drawNote());
  update();
}
/** A refund goes back to where it was paid from, and nowhere else. */
function followRefund() {
  const update = () => {
    const isBack = checked('back');
    $(idOf('from')).closest('label')!.firstChild!.textContent = isBack ? 'Paid back to' : FIELDS.from.label;
    $(idOf('to')).closest('label')!.hidden = isBack;
  };
  $(idOf('back')).addEventListener('change', update);
  update();
}
function replaceSubcategory<T extends { sub?: string }>(entry: T) {
  const { sub: _old, ...rest } = entry;
  return { ...rest, ...withSubcategory(text('sub')) } as T;
}
const readPaycheckFields = () => ({
  src: text('src'),
  gross: amount('gross'),
  tax: amount('tax'),
  ded: amount('ded') || undefined,
  net: amount('net'),
  to: text('to'),
});
/** Replaces the split of a paycheck, or removes it. */
function replaceSplit<T extends { split?: SplitPart[] }>(entry: T, parts: SplitPart[]) {
  const { split: _old, ...rest } = entry;
  return { ...rest, ...withSplit(parts) } as T;
}
/** Take-home follows gross and taxes. Deductions come out of the taxes, which used to include them. */
function followGross() {
  for (const field of ['gross', 'tax', 'ded'] as const) {
    $(idOf(field)).addEventListener('input', () => {
      const amounts = { gross: amount('gross'), tax: amount('tax'), ded: amount('ded'), net: amount('net') };
      const filled = fillPaycheck(field, amounts, field === 'ded' ? 'net' : 'tax');
      for (const [name, value] of Object.entries(filled ?? {})) {
        $input(idOf(name as FieldName)).value = String(value);
      }
      split.drawNote();
    });
  }
}
const loggedByRule = (entry: { rec?: string }) =>
  entry.rec ? 'This was logged by a repeating entry — edits change only this one.' : '';

const expense: Editor<Expense> = {
  title: (e) => (isRefund(e) ? 'Edit refund' : e.cat === 'xfer' ? 'Edit transfer' : 'Edit expense'),
  fields: ['date', 'desc', 'amt', 'cat', 'sub', 'from', 'to', 'back'],
  setUp(values) {
    followBucket(values);
    followRefund();
  },
  values: (e) => ({ ...e, amt: Math.abs(e.amt), back: isRefund(e) }),
  note: (e) =>
    isRefund(e) && bucketInfo(e.cat)?.accountType
      ? notARefund('untick it and pick Transfer as its kind')
      : othersShare(e)
        ? `${shareText(e)} To change it, edit it under Money owed to me.`
        : loggedByRule(e),
  read(old) {
    const fields = readExpenseFields();
    const others = othersShare(old);
    if (others && (checked('back') || fields.amt < others)) {
      return { error: `Others owe you ${money(others)} of this. Change that under Money owed to me first.` };
    }
    const refund = checked('back') ? { amt: -fields.amt, to: '' } : {};
    return fields.desc && fields.amt > 0
      ? replaceSubcategory({ ...old, date: text('date'), ...fields, ...refund })
      : NEEDS_AMOUNT;
  },
};

const paycheck: Editor<Paycheck> = {
  title: () => 'Edit paycheck',
  fields: ['date', 'src', 'gross', 'tax', 'ded', 'net', 'split'],
  values: (p) => ({ ...p }),
  note: loggedByRule,
  setUp: followGross,
  read(old) {
    const fields = readPaycheckFields();
    const error = split.problem(fields.net) || (fields.net > 0 ? '' : NEEDS_NET.error);
    return error
      ? { error }
      : replaceSplit({ ...old, date: text('date'), ...fields }, splitAmounts(split.read(), fields.net));
  },
};

const extraValues = (t: PaycheckTemplate) => ({
  what: t.src,
  amt: t.net || '',
  into: t.to,
  inplan: isPlanned(t),
});
const readExtraFields = () => moneyIn(text('what'), amount('amt'), text('into'), checked('inplan'));
const NEEDS_NAME = { error: 'Say what it is and add an amount.' };
const extraMoney: Editor<Paycheck> = {
  title: () => 'Edit money in',
  fields: ['date', 'what', 'amt', 'into', 'inplan'],
  values: (p) => ({ date: p.date, ...extraValues(p) }),
  note: loggedByRule,
  read(old) {
    const fields = readExtraFields();
    return fields.src && fields.net > 0 ? { ...old, date: text('date'), ...fields } : NEEDS_NAME;
  },
};

const iou: Editor<Iou> = {
  title: () => 'Edit money owed',
  note(o) {
    const whole = findRecord('exp', o.exp);
    return whole ? `Part of ${whole.desc}, ${money(whole.amt)} on ${shortDate(whole.date)}.` : '';
  },
  fields: ['who', 'amt', 'date', 'note', 'paid', 'paidDate', 'to'],
  values: (o) => ({ ...o }),
  read({ paidDate: _old, ...old }) {
    const [who, amt] = [text('who'), amount('amt')];
    if (!who || !(amt > 0)) {
      return { error: 'Add a name and an amount.' };
    }
    const paid = checked('paid');
    const repaid = paid ? { paidDate: text('paidDate') || clock.today } : {};
    return { ...old, who, amt, date: text('date'), note: text('note'), paid, to: text('to'), ...repaid };
  },
};

const account: Editor<Account> = {
  title: () => 'Edit account',
  fields: ['name', 'type', 'bal', 'icon'],
  values: (a) => ({ ...a, type: detailedType(a), bal: roundCents(balanceToday(a)) }),
  note(a) {
    const withAhead = roundCents(balanceOf(a));
    const ahead =
      withAhead === roundCents(balanceToday(a))
        ? ''
        : ` Accounts shows ${money(withAhead)} because it counts entries dated ahead too.`;
    return `${
      isLiability(a)
        ? 'Set what you owe right now; past entries stay as they are.'
        : 'Set the actual balance right now, for interest, market moves or anything you did not log. Past entries stay as they are.'
    }${ahead}`;
  },
  setUp() {
    const type = $select(idOf('type'));
    const label = $(idOf('bal')).closest('label')!.firstChild!;
    const update = () => {
      label.textContent = isOwedType(type.value) ? 'Amount owed right now' : 'Balance right now';
    };
    type.addEventListener('change', update);
    update();
    const face = $button(idOf('icon'));
    face.addEventListener('click', () =>
      pickIcon(text('name'), face.value, (icon) => {
        face.value = icon;
        setHtml(face, pickerFace(icon));
      }),
    );
  },
  read(old) {
    const { plan: _plan, icon: _icon, ...rest } = old;
    const icon = text('icon');
    const changed = {
      ...rest,
      ...(icon ? { icon } : {}),
      name: text('name') || old.name,
      ...readDetailedType(text('type')),
    };
    // the opening balance that makes today's balance come out as typed
    return { ...changed, open: roundCents(amount('bal') - balanceToday({ ...changed, open: 0 })) };
  },
};

const holding: Editor<Holding> = {
  title: (h) => h.sym,
  fields: ['sh', 'cps', 'pnow', 'sell', 'sellp'],
  values(h) {
    const price = quoteFor(h.sym)?.p ?? '';
    return { sh: formatShares(h.sh), cps: costPerShare(h) ?? '', pnow: price, sell: '', sellp: price };
  },
  note(h) {
    const name = accountName(h.acct);
    const cash = name ? `Money from a sale stays in ${name} as cash. ` : '';
    return `${cash}Bought more? Use Add stock with the same symbol. Change the share count here for reinvested dividends or a split.`;
  },
  read(old) {
    const result = editHolding(old, {
      shares: precise('sh'),
      costPerShare: precise('cps'),
      sellShares: precise('sell'),
      sellPrice: precise('sellp'),
    });
    if ('error' in result) {
      return result;
    }
    const price = precise('pnow');
    if (price > 0 && price !== quoteFor(old.sym)?.p) {
      void saveQuotes({ [old.sym]: typedQuote(price) });
    }
    return result.holding;
  },
};

const readGoal = (old: Goal): Goal => {
  const { by: _by, ...rest } = old;
  const acct = text('acct');
  const rank = acct === old.acct ? old.rank : lastRank(acct) + 1;
  const by = text('by');
  return { ...rest, name: text('name'), amt: amount('goal'), acct, rank, ...(by ? { by } : {}) };
};
const amountKept = () => Math.max(0, amount('keep') || 0);
const savingGoal: Editor<Goal> = {
  title: (g) => (findRecord('goal', g.id) ? 'Edit goal' : 'New goal'),
  fields: ['name', 'goal', 'acct', 'keep', 'by'],
  values: (g) => ({ ...g, goal: g.amt || '', keep: findAccount(g.acct)?.keep ?? '' }),
  setUp() {
    const explain = () => {
      const goal = readGoal(editing!.entry as Goal);
      const account = findAccount(goal.acct);
      const { saved } = goalProgress(goal, amountKept());
      $('#ed-n').textContent = account
        ? `${account.name} holds ${money(balanceToday(account))}${goal.amt > 0 ? `, and ${money(saved)} of it counts toward this goal` : ''}. Goals in one account fill one after another, never with money there for other things.`
        : '';
    };
    $(idOf('acct')).addEventListener('change', () => {
      $input(idOf('keep')).value = String(findAccount(text('acct'))?.keep ?? '');
    });
    for (const field of ['goal', 'acct', 'keep'] as const) {
      $(idOf(field)).addEventListener('change', explain);
    }
    explain();
  },
  read(old) {
    const goal = readGoal(old);
    return goal.name && goal.amt > 0 ? goal : { error: 'Add a name and an amount.' };
  },
  also({ acct }) {
    const account = findAccount(acct);
    if (!account || (account.keep ?? 0) === amountKept()) {
      return [];
    }
    return [{ collection: 'acct', record: { ...account, keep: amountKept() } }];
  },
};

const RULE_NOTE =
  'Changes apply from the next date on; entries already logged stay as they are. A next date in the past logs the missed ones.';
/** The rule with its schedule fields as typed; a new date or rhythm restarts it from there. */
function readSchedule<T extends Repeating>(old: T): T {
  const freq = text('freq') as Frequency;
  const next = text('next') || nextDate(old) || clock.today;
  const changed = { ...old, freq, active: checked('active') };
  return freq === old.freq && next === nextDate(old)
    ? changed
    : { ...changed, start: next, day: dayOf(next), last: addDays(next, -1) };
}
const scheduleValues = (rule: Repeating) => ({ freq: rule.freq, active: rule.active, next: nextDate(rule) });

const repeatingExpense: Editor<Repeating> = {
  title: () => 'Edit repeating entry',
  fields: ['desc', 'amt', 'cat', 'sub', 'from', 'to', 'freq', 'next', 'vary', 'share', 'active'],
  setUp(values) {
    followBucket(values);
    followSharing(values.share as Person[] | undefined);
  },
  values: (r) => ({
    ...r.t,
    ...(r.kind === 'exp' ? { amt: r.t.amt || '' } : {}),
    ...scheduleValues(r),
    vary: r.vary,
    share: r.kind === 'exp' ? r.share : undefined,
  }),
  note: () => RULE_NOTE,
  read(old) {
    const fields = readExpenseFields();
    const vary = checked('vary');
    if (old.kind !== 'exp' || !fields.desc || !(fields.amt > 0 || (vary && fields.amt === 0))) {
      return NEEDS_AMOUNT;
    }
    const isShared = checked('share') && canShare({ cat: fields.cat, amt: 1 });
    const error = isShared ? people.problem() : '';
    if (error) {
      return { error };
    }
    const { share: _old, ...rule } = readSchedule(old);
    const share = isShared ? { share: people.read() } : {};
    return { ...rule, vary, ...share, t: replaceSubcategory({ ...old.t, ...fields }) };
  },
};
const repeatingPaycheck: Editor<Repeating> = {
  title: () => 'Edit repeating entry',
  fields: ['src', 'gross', 'tax', 'ded', 'net', 'split', 'freq', 'next', 'vary', 'adj', 'active'],
  values: (r) => ({
    ...r.t,
    ...scheduleValues(r),
    ...(r.kind === 'pay' ? { vary: r.vary, adj: r.adj } : {}),
  }),
  note: () => RULE_NOTE,
  setUp: followGross,
  read(old) {
    const fields = readPaycheckFields();
    const vary = checked('vary');
    const error = split.problem(fields.net) || (vary || fields.net > 0 ? '' : NEEDS_NET.error);
    if (error || old.kind !== 'pay') {
      return { error };
    }
    // its plan keeps its shares when the amount changes
    const hasShares = old.t.net > 0 && fields.net > 0;
    const plan = old.t.plan && hasShares ? planFor(sharesOf(old.t.plan, old.t.net), fields.net) : undefined;
    const t = withPlan(replaceSplit({ ...old.t, ...fields }, split.read()), plan);
    return { ...readSchedule(old), t, vary, adj: checked('adj') };
  },
};

const repeatingExtra: Editor<Repeating> = {
  title: () => 'Edit repeating entry',
  fields: ['what', 'amt', 'into', 'freq', 'next', 'inplan', 'vary', 'active'],
  values: (r) => ({ ...(r.kind === 'pay' ? extraValues(r.t) : {}), ...scheduleValues(r), vary: r.vary }),
  note: () => RULE_NOTE,
  read(old) {
    const fields = readExtraFields();
    const vary = checked('vary');
    if (old.kind !== 'pay' || !fields.src || !(fields.net > 0 || (vary && fields.net === 0))) {
      return NEEDS_NAME;
    }
    return { ...readSchedule(old), vary, t: { ...old.t, ...fields } };
  },
};

/** The editor for an entry, or undefined for what is not edited here. */
const ruleEditor = (rule: Repeating) =>
  rule.kind === 'exp' ? repeatingExpense : isExtra(rule.t) ? repeatingExtra : repeatingPaycheck;
function editorFor(collection: Collection, entry: RecordOf<Collection>) {
  const editors: Partial<Record<Collection, unknown>> = {
    exp: expense,
    pay: isExtra(entry as Paycheck) ? extraMoney : paycheck,
    owed: iou,
    acct: account,
    hold: holding,
    goal: savingGoal,
    rec: collection === 'rec' ? ruleEditor(entry as Repeating) : undefined,
  };
  return editors[collection] as Editor<RecordOf<Collection>> | undefined;
}

function controlHtml(id: string, control: Control, value: string) {
  const select = (options: string) => `<select id="${id}">${options}</select>`;
  const input = (type: string) => `<input id="${id}" type="${type}" value="${esc(value)}">`;
  switch (control) {
    case 'category':
      return select(categoryOptions(value));
    case 'subcategory':
      return select('');
    case 'account':
      return select(`<option value="">Not tracked</option>${accountOptions(records.acct, value)}`);
    case 'asset':
      return select(accountOptions(assetAccounts(), value));
    case 'optionalDate':
      return `<input id="${id}" type="date" value="${esc(value)}" data-optional>`;
    case 'accountType':
      return select(detailedTypeOptions(value));
    case 'icon':
      return `<button type="button" class="icb" id="${id}" value="${esc(value)}" aria-label="Choose an icon">${pickerFace(value)}</button>`;
    case 'frequency':
      return select(frequencyOptions(value));
    case 'money':
      return numberBox(id, { value: withCents(value) });
    case 'precise':
      return numberBox(id, { value, digits: PRECISE_DIGITS });
    default:
      return input(control);
  }
}
function fieldHtml(name: FieldName, values: Values) {
  const value = values[name];
  const { label, control, wide }: { label: string; control: Control; wide?: boolean } = FIELDS[name];
  const id = `ed-${name}`;
  if (control === 'split') {
    return split.html(String(values.to ?? ''));
  }
  if (control === 'people') {
    return `<label class="ck" hidden><input type="checkbox" id="${id}"${value ? ' checked' : ''}>${label}</label><div class="full" id="ed-people" hidden></div>`;
  }
  if (control === 'check') {
    return `<label class="ck"><input type="checkbox" id="${id}"${value ? ' checked' : ''}>${label}</label>`;
  }
  return `<label${wide ? ' class="full"' : ''}>${label}${controlHtml(id, control, String(value ?? ''))}</label>`;
}

let editing: { collection: Collection; entry: RecordOf<Collection>; isNew: boolean } | null = null;
let resetDelete = () => {};

export function openEditDialog(collection: Collection, id: string) {
  const entry = findRecord(collection, id);
  if (entry) {
    show(collection, entry, false);
  }
}
/** The same window, for something that is not saved yet. */
export const openNewEntry = <C extends Collection>(collection: C, entry: RecordOf<C>) =>
  show(collection, entry, true);

function show(collection: Collection, entry: RecordOf<Collection>, isNew: boolean) {
  const editor = editorFor(collection, entry);
  if (!editor) {
    return;
  }
  editing = { collection, entry, isNew };
  $('#ed-d').hidden = isNew;
  $('#ed-mv').hidden = !(collection === 'exp' && canBeMoneyIn(entry as Expense));
  const isShareable = collection === 'exp' && !isNew && canShare(entry as Expense);
  $('#ed-sp').hidden = !isShareable || othersShare(entry as Expense) > 0;
  const values = editor.values(entry);
  resetDelete();
  $('#ed-t').textContent = editor.title(entry);
  $('#ed-e').textContent = '';
  $('#ed-n').textContent = editor.note?.(entry) ?? '';
  $('#ed-f').innerHTML = editor.fields.map((name) => fieldHtml(name, values)).join('');
  if (editor.fields.includes('split')) {
    split.load(values.split as SplitPart[] | undefined);
  }
  editor.setUp?.(values);
  $dialog('#ed').showModal();
}
const close = () => $dialog('#ed').close();

/** Returns what was saved. */
function save() {
  if (!editing) {
    return;
  }
  const { collection, entry, isNew } = editing;
  const error = settleAll($('#ed-f'));
  const result = error ? { error } : editorFor(collection, entry)!.read(entry);
  if ('error' in result) {
    $('#ed-e').textContent = result.error;
    return;
  }
  const others = editorFor(collection, entry)!.also?.(result) ?? [];
  const before = others.map((o): Entry => ({ ...o, record: findRecord(o.collection, o.record.id)! }));
  void saveRecords([{ collection, record: result }, ...others]);
  close();
  toast(isNew ? 'Added' : 'Saved', async () => {
    if (isNew) {
      deleteRecord(collection, entry.id);
      await saveRecords(before);
    } else {
      await saveRecords([{ collection, record: entry }, ...before]);
    }
  });
  return result;
}
/** Saves what was changed first, so the split is of the amount on screen. */
function splitWithOthers() {
  const saved = save();
  if (saved) {
    openSplit(saved as Expense);
  }
}

/** Before there was "Money in", a refund was the only way to log interest or a gift. */
const canBeMoneyIn = (entry: Expense) => {
  const account = findAccount(entry.from);
  return isRefund(entry) && !(account && isLiability(account));
};
/** Turns a refund into money in, on the same day and account. */
function makeMoneyIn() {
  const old = editing?.collection === 'exp' ? (editing.entry as Expense) : null;
  if (!old) {
    return;
  }
  const planned = startsPlanned(findAccount(old.from));
  const entry = { id: newId(), date: old.date, ...moneyIn(old.desc, -old.amt, old.from, planned) };
  void saveRecord('pay', entry);
  deleteRecord('exp', old.id);
  close();
  toast(`${old.desc} is now money in`, async () => {
    await saveRecord('exp', old);
    deleteRecord('pay', entry.id);
  });
}

export function initEditDialog() {
  $('#ed-mv').addEventListener('click', makeMoneyIn);
  $('#ed-sp').addEventListener('click', splitWithOthers);
  $('#ed-c').addEventListener('click', close);
  $('#ed-s').addEventListener('click', save);
  const ask = () =>
    editing?.collection === 'acct' ? 'Tap again — entries keep their history' : 'Tap again to delete';
  resetDelete = confirmTwice($button('#ed-d'), { ask }, () => {
    if (editing) {
      deleteWithUndo(editing.collection, editing.entry.id);
      close();
    }
  });
  onLockScreen(() => {
    for (const selector of ['#ed-f', '#ed-n', '#ed-t', '#ed-e']) {
      $(selector).textContent = '';
    }
    editing = null;
    people.forget();
  });
}

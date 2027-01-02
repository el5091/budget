/* Bills and paychecks that repeat. Entries are logged once their date comes, with an id made from the rule and
   the date, so two devices logging the same one cannot count it twice. */
import { sleep } from '../lib/async.ts';
import { dayOf } from '../lib/dates.ts';
import { newId } from '../lib/numbers.ts';
import { splitAmounts, withSplit } from '../model/paychecks.ts';
import { entryIdFor, nextDate, nextDateAfter, paydayFor } from '../model/schedule.ts';
import { iousOfBill } from '../model/sharedCosts.ts';
import type {
  Expense,
  ExpenseTemplate,
  Frequency,
  IsoDate,
  Paycheck,
  PaycheckTemplate,
  Person,
  Repeating,
  RepeatingExpense,
} from '../model/types.ts';
import { clock } from '../state/clock.ts';
import { findRecord, isLoaded, records, saveRecord, saveRecords } from '../state/records.ts';
import { session } from '../state/session.ts';

const MAX_CATCH_UP = 400;
const MAX_COUNTED = 60;

const isAskedFor = (rule: Repeating) => rule.vary === true && rule.active;
type RuleOf<K extends Repeating['kind']> = Extract<Repeating, { kind: K }>;
const askedFor = <K extends Repeating['kind']>(kind: K) =>
  records.rec.filter((rule): rule is RuleOf<K> => rule.kind === kind && isAskedFor(rule));

/** Dates that have come but are not handled yet, oldest first. One already logged under its own id was answered
    on another device. */
function* dueDates(rule: Repeating) {
  let date = nextDate(rule);
  while (date && paydayFor(rule, date) <= clock.today) {
    if (!isAskedFor(rule) || !findRecord(rule.kind, entryIdFor(rule, date))) {
      yield date;
    }
    date = nextDateAfter(rule, date);
  }
}
function countUpTo(dates: Iterable<IsoDate>, limit: number) {
  let count = 0;
  for (const _date of dates) {
    if (++count >= limit) {
      break;
    }
  }
  return count;
}

/** What varies is never logged alone: Overview asks once the day comes, oldest first. */
export const waitingFor = <K extends Repeating['kind']>(kind: K) =>
  askedFor(kind)
    .flatMap((rule) => {
      const [scheduled] = dueDates(rule);
      return scheduled ? [{ rule, scheduled }] : [];
    })
    .sort((a, b) => a.scheduled.localeCompare(b.scheduled));
/** Every date that waits for its amount, oldest first within each rule. */
export const allWaiting = <K extends Repeating['kind']>(kind: K) =>
  askedFor(kind).flatMap((rule) =>
    [...dueDates(rule)].slice(0, MAX_COUNTED).map((scheduled) => ({ rule, scheduled })),
  );
export const countWaiting = (kind: Repeating['kind']) =>
  askedFor(kind).reduce((n, rule) => n + countUpTo(dueDates(rule), MAX_COUNTED), 0);

/** Everything Overview has to ask. */
export const countQuestions = () => countWaiting('pay') + countWaiting('exp');

const paycheckFrom = (template: PaycheckTemplate): PaycheckTemplate => ({
  ...template,
  ...withSplit(splitAmounts(template.split, template.net)),
});

/** Saves a bill together with what others owe for it. */
const saveBill = (rule: RepeatingExpense, bill: Expense) =>
  saveRecords([
    { collection: 'exp', record: bill },
    ...iousOfBill(rule, bill).map((record) => ({ collection: 'owed' as const, record })),
  ]);

async function logEntry(rule: Repeating, scheduled: IsoDate) {
  const entry = { id: entryIdFor(rule, scheduled), date: paydayFor(rule, scheduled), rec: rule.id };
  if (rule.kind === 'pay') {
    if (!findRecord('pay', entry.id)) {
      await saveRecord('pay', { ...paycheckFrom(rule.t), ...entry } as Paycheck);
    }
  } else if (!findRecord('exp', entry.id)) {
    await saveBill(rule, { ...rule.t, ...entry });
  }
}

let running = false;
/** Logs every repeating entry whose date has come. */
export async function logRepeating() {
  if (running || !session.key || !isLoaded()) {
    return;
  }
  running = true;
  try {
    for (const rule of [...records.rec]) {
      if (!rule.active || isAskedFor(rule)) {
        continue;
      }
      let last: IsoDate | null = null;
      let count = 0;
      for (const scheduled of dueDates(rule)) {
        await logEntry(rule, scheduled);
        last = scheduled;
        if (++count >= MAX_CATCH_UP) {
          break;
        }
      }
      if (last) {
        await saveRecord('rec', { ...rule, last });
      }
    }
  } finally {
    running = false;
  }
}

type NewRule =
  | { kind: 'exp'; t: ExpenseTemplate; vary?: boolean; share?: Person[] }
  | { kind: 'pay'; t: PaycheckTemplate; vary?: boolean; adj?: boolean };

/** Starts a repeating entry and returns when it comes next. */
export async function addRepeating(freq: Frequency, start: IsoDate, details: NewRule) {
  const rule: Repeating = { id: newId(), freq, start, day: dayOf(start), active: true, ...details };
  const isUnknown = rule.vary && rule.kind === 'pay' && !rule.t.net;
  if (rule.kind === 'pay' && !isUnknown && start <= clock.today) {
    // the check just entered counts as typed; the rule covers the ones after it
    const paycheck = { ...paycheckFrom(rule.t), id: entryIdFor(rule, start), date: start, rec: rule.id };
    await saveRecord('pay', paycheck);
    rule.last = start;
  } else if (rule.kind === 'exp' && rule.vary && rule.t.amt > 0 && start <= clock.today) {
    await saveBill(rule, { ...rule.t, id: entryIdFor(rule, start), date: start, rec: rule.id });
    rule.last = start;
  }
  await saveRecord('rec', rule);
  for (let i = 0; i < 50 && running; i++) {
    await sleep(100);
  }
  await logRepeating();
  const current = findRecord('rec', rule.id) ?? rule;
  const next = nextDate(current);
  return next && paydayFor(current, next);
}

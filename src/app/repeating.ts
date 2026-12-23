import { sleep } from '../lib/async.ts';
import { addDays } from '../lib/dates.ts';
import { newId } from '../lib/numbers.ts';
import { splitAmounts } from '../model/paychecks.ts';
import { nextDate, nextDateAfter, paydayFor } from '../model/schedule.ts';
import { clock } from '../state/clock.ts';
import { isLoaded } from '../state/loadRecords.ts';
import { records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';

export const repeating = { busy: false };

/* paychecks that vary are never logged alone: Overview asks once the day comes, oldest first */
export const duePaychecks = () =>
  records.rec
    .filter((r) => r.kind === 'pay' && r.vary && r.active !== false && r.start)
    .map((r) => ({ r, x: nextDate(r) }))
    .filter((q) => q.x && paydayFor(q.r, q.x) <= clock.today)
    .sort((a, b) => a.x.localeCompare(b.x));

export function countDuePaychecks() {
  let n = 0;
  for (const { r } of duePaychecks()) {
    let d = r.last || addDays(r.start, -1);
    for (let i = 0; i < 60; i++) {
      d = nextDateAfter(r, d);
      if (!d || paydayFor(r, d) > clock.today) break;
      n++;
    }
  }
  return n;
}

export async function logRepeating() {
  if (repeating.busy || !session.key || !isLoaded()) return;
  repeating.busy = true;
  try {
    for (const r of [...records.rec]) {
      if (r.active === false || !r.start || r.vary) continue;
      let d = r.last || addDays(r.start, -1),
        n = 0;
      while (n < 400) {
        const x = nextDateAfter(r, d),
          when = paydayFor(r, x);
        if (!x || when > clock.today) break;
        const k = r.kind === 'pay' ? 'pay' : 'exp',
          id = `r${r.id}_${x.replace(/-/g, '')}`;
        if (!records[k].some((o) => o.id === id))
          await saveRecord(k, {
            ...r.t,
            ...(r.t.split ? { split: splitAmounts(r.t.split, +r.t.net || 0) } : {}),
            id,
            date: when,
            rec: r.id,
          });
        d = x;
        n++;
      }
      if (n) await saveRecord('rec', { ...r, last: d });
    }
  } finally {
    repeating.busy = false;
  }
}

export async function addRepeating(kind, freq, start, t, more) {
  const r = { id: newId(), kind, freq, start, day: +start.slice(8), t, active: true, ...more };
  if (more && start <= clock.today) {
    await saveRecord('pay', {
      ...t,
      ...(t.split ? { split: splitAmounts(t.split, t.net) } : {}),
      id: `r${r.id}_${start.replace(/-/g, '')}`,
      date: start,
      rec: r.id,
    });
    r.last = start;
  } // the check just entered counts as typed; the rule covers the ones after it
  await saveRecord('rec', r);
  for (let i = 0; i < 50 && repeating.busy; i++) await sleep(100);
  await logRepeating();
  const nx = paydayFor(r, nextDate(records.rec.find((x) => x.id === r.id) || r));
  return nx;
}

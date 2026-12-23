import { logRepeating } from '../app/repeating.ts';
import { addMonths, padTwo } from '../lib/dates.ts';
import { $ } from '../lib/dom.ts';
import { newId } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { saveRecord } from '../state/records.ts';
import { toast } from './toast.ts';

export function initSampleData() {
  /* sample */
  $('#sample').onclick = async () => {
    $('#sample').disabled = true;
    const pm = addMonths(clock.month, -1),
      td = clock.month === clock.today.slice(0, 7) ? clock.now.getDate() : 28,
      D = (mo, n) => `${mo}-${padTwo(Math.min(n, mo === clock.month ? td : 28))}`;
    const A = [
      ['Everyday checking', 'checking', 2400],
      ['Bills checking', 'checking', 2200],
      ['High-yield savings', 'savings', 8200],
      ['Brokerage', 'invest', 14500],
      ['Roth IRA', 'invest', 6100],
      ['Rewards card', 'credit', 0],
      ['Car loan', 'loan', 9800],
    ].map(([name, type, open]) => ({ id: newId(), name, type, open }));
    for (const a of A) await saveRecord('acct', a);
    for (const mo of [pm, clock.month])
      for (const d of [1, 15]) {
        if (mo === clock.month && td < d) continue;
        await saveRecord('pay', {
          id: newId(),
          date: `${mo}-${padTwo(d)}`,
          src: 'Employer payroll',
          gross: 3100,
          tax: 742.6,
          net: 2357.4,
          to: A[d === 1 ? 0 : 1].id,
        });
      }
    const X = [
      ['Rent', 1350, 'needs', 1, -1, 1],
      ['Wegmans groceries', 164.2, 'needs', 5, -1, 4],
      ['RG&E electric', 96.4, 'needs', 1, -1, 6],
      ['Phone bill', 65, 'needs', 1, -1, 8],
      ['Car loan payment', 310, 'needs', 1, 6, 10],
      ['Gas', 48, 'needs', 5, -1, 12],
      ['Dinner out', 72.8, 'wants', 5, -1, 7],
      ['Concert tickets', 120, 'wants', 5, -1, 9],
      ['Coffee', 23.5, 'wants', 0, -1, 11],
      ['Credit card payment', 380, 'xfer', 0, 5, 14],
      ['Transfer to HYSA', 400, 'savings', 0, 2, 2],
      ['Roth IRA contribution', 300, 'invest', 0, 4, 2],
      ['Brokerage auto-invest', 200, 'invest', 0, 3, 16],
    ];
    for (const mo of [pm, clock.month])
      for (const [desc, amt, cat, f, t, d] of X)
        await saveRecord('exp', {
          id: newId(),
          date: D(mo, d),
          desc,
          amt,
          cat,
          from: A[f].id,
          to: t < 0 ? '' : A[t].id,
        });
    await saveRecord('rec', {
      id: newId(),
      kind: 'exp',
      freq: 'monthly',
      start: `${pm}-03`,
      day: 3,
      t: { desc: 'Netflix', amt: 15.49, cat: 'wants', from: A[5].id, to: '' },
      active: true,
    });
    for (const o of [
      { who: 'Marcus', amt: 60, date: D(clock.month, 5), note: 'Concert ticket', paid: false },
      { who: 'Jess', amt: 35, date: D(pm, 20), note: 'Dinner split', paid: false },
      {
        who: 'Sam',
        amt: 200,
        date: D(pm, 2),
        note: 'Moving truck',
        paid: true,
        paidDate: D(pm, 18),
        to: A[0].id,
      },
    ])
      await saveRecord('owed', { id: newId(), ...o });
    await logRepeating();
    $('#sample').disabled = false;
    toast('Sample data loaded — clear it any time in My account');
  };
}

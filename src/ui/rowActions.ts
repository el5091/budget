import { addDays, shortDate } from '../lib/dates.ts';
import { money } from '../lib/format.ts';
import { nextDate } from '../model/schedule.ts';
import { clock } from '../state/clock.ts';
import { deleteRecord, records, saveRecord } from '../state/records.ts';
import { openEditDialog } from './editDialog.ts';
import { setTargetUnits } from './plan.ts';
import { toast } from './toast.ts';

export function initRowActions() {
  /* row actions */
  document.addEventListener('click', (e) => {
    const sg = e.target.closest('.seg button');
    if (sg) return setTargetUnits(sg.dataset.m === 'amt');
    const t = e.target.closest('[data-del],[data-rep],[data-tog]');
    if (t) {
      if (t.dataset.del) {
        const [k, id] = t.dataset.del.split(':');
        deleteRecord(k, id);
      } else if (t.dataset.tog) {
        const r = records.rec.find((x) => x.id === t.dataset.tog);
        if (r) {
          const on = r.active === false,
            n = { ...r, active: on };
          if (on) {
            const L = r.last || addDays(r.start, -1);
            if (L < clock.today) n.last = clock.today;
          }
          saveRecord('rec', n);
          toast(
            on
              ? `Resumed — next ${shortDate(nextDate(n)) || 'soon'}`
              : 'Paused — nothing will be logged until you resume',
          );
        }
      } else {
        const o = records.owed.find((x) => x.id === t.dataset.rep);
        if (!o) return;
        const s = document.getElementById('rto-' + o.id);
        saveRecord('owed', { ...o, paid: true, paidDate: clock.today, to: s ? s.value : '' });
        toast(`${o.who} paid you back ${money(o.amt)}`, () => saveRecord('owed', { ...o }));
      }
      return;
    }
    const r = e.target.closest('[data-ed]');
    if (r && (r.tagName === 'BUTTON' || !e.target.closest('button,select,input,a'))) {
      const [k, id] = r.dataset.ed.split(':');
      openEditDialog(k, id);
    }
  });
}

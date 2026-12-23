import { $, setHtml } from '../lib/dom.ts';
import { isLoaded } from '../state/loadRecords.ts';
import { records } from '../state/records.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { hasNoData, saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { openAddDialog } from './addDialog.ts';
import { closeSetup, openSetup } from './setup.ts';
import { toast } from './toast.ts';
import { startTour } from './tour.ts';

/* starter checklist */
export function drawChecklist() {
  const st = setupProgress(),
    on = session.key && isLoaded(),
    empty = hasNoData();
  const I = [
      ['acct', 'Add your accounts', records.acct.length],
      ['pay', 'Set up your paycheck', records.pay.length || records.rec.some((r) => r.kind === 'pay')],
      ['plan', 'Choose your targets', records.cfg.some((x) => x.id === 'targets')],
      ['exp', 'Log your first expense', records.exp.length],
      ['bk', 'Save a backup', st.backup],
    ],
    n = I.filter((x) => x[2]).length;
  $('#chk').hidden = !(on && (empty || (!st.hide && n < I.length)));
  $('#chk-n').textContent = `${n} of ${I.length} done`;
  $('#chk-hide').hidden = empty;
  $('#empty').classList.toggle('show', !!on && empty);
  setHtml(
    $('#chk-l'),
    I.map(
      ([k, t, d]) =>
        `<button data-chk="${k}"${d ? ' disabled' : ''}><i aria-hidden="true">${d ? '✓' : ''}</i><span>${t}${d ? '<span class="vh"> — done</span>' : ''}</span></button>`,
    ).join(''),
  );
  if (on && empty && !st.done && !screen.setupOffered) {
    screen.setupOffered = true;
    setTimeout(() => {
      if (session.key && hasNoData() && !setupProgress().done) openSetup();
    }, 0);
  } else if (screen.setup && (!empty || st.done)) closeSetup();
}

export function initChecklist() {
  $('#chk-l').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const k = b.dataset.chk;
    if (k === 'acct') hasNoData() ? openSetup() : openAddDialog('acct');
    else if (k === 'plan') location.hash = '#/plan';
    else if (k === 'bk') $('#bkb').click();
    else openAddDialog(k);
  };
  $('#chk-hide').onclick = () => {
    saveSetupProgress({ hide: true });
    toast('Checklist hidden', () => saveSetupProgress({ hide: false }));
  };
  $('#chk-tour').onclick = $('#me-tour').onclick = () => startTour();
}

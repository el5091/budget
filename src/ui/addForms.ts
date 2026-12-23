import { addRepeating } from '../app/repeating.ts';
import { shortDate } from '../lib/dates.ts';
import { $, esc, setSelectOptions } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { newId, roundCents } from '../lib/numbers.ts';
import { LIABILITY_TYPES, isLiability } from '../model/accountTypes.ts';
import { BUCKETS, CATEGORY_BY_KEY, SORT_RULES } from '../model/buckets.ts';
import { splitAmounts } from '../model/paychecks.ts';
import { FREQUENCIES } from '../model/schedule.ts';
import { getTargets } from '../model/targets.ts';
import { clock } from '../state/clock.ts';
import { records, saveRecord } from '../state/records.ts';
import { showAddError } from './addDialog.ts';
import { drawSplitNote, readSplit, setSplitRows, splitProblem, splitToRows } from './splitEditor.ts';
import { toast } from './toast.ts';

export function updateToAccount() {
  const c = $('#e-cat').value,
    L = records.acct.filter(isLiability),
    w = $('#e-tow'),
    s = $('#e-to');
  const md = !records.acct.length
    ? null
    : c === 'savings' || c === 'invest'
      ? 'into'
      : c === 'xfer'
        ? 'xfer'
        : L.length
          ? 'pay'
          : null;
  w.hidden = !md;
  if (!md) {
    s.value = '';
    return;
  }
  $('#e-tol').textContent =
    md === 'into' ? 'Moves into' : md === 'xfer' ? 'To account' : 'Pays down (optional)';
  const list = md === 'pay' ? L : records.acct,
    def =
      md === 'into'
        ? (records.acct.find((a) => a.type === (c === 'savings' ? 'savings' : 'invest')) || {}).id
        : '',
    v = s.value;
  setSelectOptions(
    s,
    `<option value="">${md === 'pay' ? 'Nothing' : 'Not tracked'}</option>` +
      list.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''),
  );
  const same = s.dataset.c === c;
  s.dataset.c = c;
  const want = same && v && list.some((a) => a.id === v) ? v : def || '';
  if (s.value !== want) s.value = want;
}

export let categoryChosen = false;

export let lastEdited = 'net';

export const numberIn = (id) => +$(id).value || 0;

export function payHint() {
  drawSplitNote('p');
  const g = numberIn('#p-gross'),
    t = numberIn('#p-tax'),
    n = numberIn('#p-net'),
    T = getTargets();
  if (!g && !n) {
    $('#p-hint').textContent = 'Enter gross plus either taxes or take-home — the other fills itself.';
    return;
  }
  $('#p-hint').innerHTML =
    `${g ? `Effective rate <b>${((t / g) * 100).toFixed(1)}%</b> · ` : ''}Targets from this check: ` +
    BUCKETS.map((c) =>
      T['m_' + c.k] === 'amt'
        ? `${c.n} ${moneyWhole(T[c.k])}/mo flat`
        : `${c.n} ${moneyWhole((n * (+T[c.k] || 0)) / 100)}`,
    ).join(' · ');
}

export function initAddForms() {
  /* forms */
  for (const id of ['#e-date', '#p-date', '#o-date']) $(id).value = clock.today;
  document.querySelectorAll('.tabs button').forEach(
    (b) =>
      (b.onclick = () => {
        document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', x === b));
        showAddError('');
        document
          .querySelectorAll('.frm')
          .forEach((f) => f.classList.toggle('on', f.id === 'f-' + b.dataset.t));
      }),
  );
  for (const id of ['#e-from', '#e-to', '#p-to'])
    $(id).addEventListener('change', (e) => (e.target.dataset.t = 1));
  $('#e-cat').onchange = () => {
    categoryChosen = true;
    updateToAccount();
  };
  $('#a-type').onchange = () => {
    $('#a-bl').textContent = LIABILITY_TYPES.has($('#a-type').value) ? 'Amount owed now' : 'Current balance';
  };
  $('#e-desc').oninput = () => {
    const d = $('#e-desc').value.trim(),
      h = $('#e-hint');
    if (!d) {
      h.textContent = '';
      return;
    }
    const past = [...records.exp].reverse().find((e) => String(e.desc).toLowerCase() === d.toLowerCase());
    let cat, why;
    if (past) {
      cat = past.cat;
      why = 'matched your past entry';
      if (!$('#e-amt').value) $('#e-amt').value = past.amt;
      if (past.from) $('#e-from').value = past.from;
    } else
      for (const [re, c] of SORT_RULES) {
        const m = d.match(re);
        if (m) {
          cat = c;
          why = `keyword “${m[0]}”`;
          break;
        }
      }
    if (cat && !categoryChosen) {
      $('#e-cat').value = cat;
      updateToAccount();
      if (past && past.to) $('#e-to').value = past.to;
      h.innerHTML = `Auto-sorted into <b>${CATEGORY_BY_KEY[cat].n}</b> — ${esc(why)}`;
    } else if (!cat) h.textContent = '';
  };
  $('#f-exp').onsubmit = async (e) => {
    e.preventDefault();
    const amt = +$('#e-amt').value,
      desc = $('#e-desc').value.trim();
    if (!desc || !(amt > 0)) return showAddError('Add a description and an amount');
    const cat = $('#e-cat').value,
      date = $('#e-date').value || clock.today,
      t = { desc, amt, cat, from: $('#e-from').value, to: $('#e-tow').hidden ? '' : $('#e-to').value },
      rep = $('#e-rep').value;
    showAddError('');
    $('#add').close();
    $('#e-desc').value = '';
    $('#e-amt').value = '';
    $('#e-hint').textContent = '';
    categoryChosen = false;
    $('#e-rep').value = '';
    $('#e-to').dataset.c = '';
    if (rep) {
      const nx = await addRepeating('exp', rep, date, t);
      toast(`${desc} repeats ${FREQUENCIES[rep].toLowerCase()}${nx ? ' — next ' + shortDate(nx) : ''}`);
    } else {
      saveRecord('exp', { id: newId(), date, ...t });
      toast(`Added ${money(amt)} to ${CATEGORY_BY_KEY[cat].n}`);
    }
  };
  $('#p-rep').addEventListener('change', () => {
    $('#p-rx').hidden = !$('#p-rep').value;
  });
  $('#p-gross').oninput = () => {
    const g = numberIn('#p-gross');
    if (lastEdited === 'net' && $('#p-net').value) $('#p-tax').value = roundCents(g - numberIn('#p-net'));
    else if ($('#p-tax').value) $('#p-net').value = roundCents(g - numberIn('#p-tax'));
    payHint();
  };
  $('#p-tax').oninput = () => {
    lastEdited = 'tax';
    $('#p-net').value = roundCents(numberIn('#p-gross') - numberIn('#p-tax'));
    payHint();
  };
  $('#p-net').oninput = () => {
    lastEdited = 'net';
    if ($('#p-gross').value) $('#p-tax').value = roundCents(numberIn('#p-gross') - numberIn('#p-net'));
    payHint();
  };
  $('#p-last').onclick = () => {
    const p = [...records.pay].sort((a, b) => a.date.localeCompare(b.date)).pop();
    if (!p) return showAddError('No paycheck logged yet');
    $('#p-src').value = p.src || '';
    $('#p-gross').value = p.gross;
    $('#p-tax').value = p.tax;
    $('#p-net').value = p.net;
    if (p.to) $('#p-to').value = p.to;
    setSplitRows('p', splitToRows(p.split));
    payHint();
  };
  $('#f-pay').onsubmit = async (e) => {
    e.preventDefault();
    const g = numberIn('#p-gross'),
      t = numberIn('#p-tax'),
      n = numberIn('#p-net');
    if (!(n > 0)) return showAddError('Add at least a take-home amount');
    const no = splitProblem('p', n);
    if (no) return showAddError(no);
    const date = $('#p-date').value || clock.today,
      sp = readSplit('p'),
      rep = $('#p-rep').value,
      tm = {
        src: $('#p-src').value.trim(),
        gross: g || n,
        tax: g ? t : 0,
        net: n,
        to: $('#p-to').value,
        ...(sp.length ? { split: rep ? sp : splitAmounts(sp, n) } : {}),
      },
      more = { adj: $('#p-adj').checked, ...($('#p-vary').checked ? { vary: true } : {}) };
    showAddError('');
    $('#add').close();
    for (const i of ['#p-gross', '#p-tax', '#p-net']) $(i).value = '';
    $('#p-rep').value = '';
    $('#p-rx').hidden = true;
    $('#p-vary').checked = false;
    setSplitRows('p', []);
    payHint();
    if (rep) {
      const nx = await addRepeating('pay', rep, date, tm, more);
      toast(`Paycheck repeats ${FREQUENCIES[rep].toLowerCase()}${nx ? ' — next ' + shortDate(nx) : ''}`);
    } else {
      saveRecord('pay', { id: newId(), date, ...tm });
      toast(`Paycheck added · ${money(n)} take-home`);
    }
  };
  $('#f-owed').onsubmit = (e) => {
    e.preventDefault();
    const who = $('#o-who').value.trim(),
      amt = +$('#o-amt').value;
    if (!who || !(amt > 0)) return showAddError('Add a name and an amount');
    saveRecord('owed', {
      id: newId(),
      who,
      amt,
      date: $('#o-date').value || clock.today,
      note: $('#o-note').value.trim(),
      paid: false,
    });
    showAddError('');
    $('#add').close();
    $('#o-who').value = $('#o-amt').value = $('#o-note').value = '';
    toast(`${who} owes you ${money(amt)}`);
  };
  $('#f-acct').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#a-name').value.trim();
    if (!name) return showAddError('Name the account');
    saveRecord('acct', { id: newId(), name, type: $('#a-type').value, open: +$('#a-bal').value || 0 });
    showAddError('');
    $('#add').close();
    $('#a-name').value = $('#a-bal').value = '';
    toast(`${name} added`);
  };
}

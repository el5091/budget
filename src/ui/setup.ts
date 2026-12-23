import { addDays, parseDate, toIsoDate } from '../lib/dates.ts';
import { $, esc } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { newId, roundCents } from '../lib/numbers.ts';
import { ACCOUNT_TYPES, LIABILITY_TYPES } from '../model/accountTypes.ts';
import { BUCKETS } from '../model/buckets.ts';
import { CHECKS_PER_MONTH, FREQUENCIES } from '../model/schedule.ts';
import { getTargets } from '../model/targets.ts';
import { clock } from '../state/clock.ts';
import { saveRecord } from '../state/records.ts';
import { screen } from '../state/screen.ts';
import { session } from '../state/session.ts';
import { saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { readSplit, setSplitRows, splitBox, splitEditors, splitProblem } from './splitEditor.ts';
import { stepper } from './stepper.ts';
import { toast } from './toast.ts';
import { startTour } from './tour.ts';

export const accountTypeOptions = (t) =>
  Object.entries(ACCOUNT_TYPES)
    .map(([k, x]) => `<option value="${k}"${k === t ? ' selected' : ''}>${x[0]}</option>`)
    .join('');

export const newSetupAccount = (name, type) => ({ id: newId(), name, type, bal: '' });

export function openSetup() {
  screen.setupOffered = true;
  const d = parseDate(clock.today);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7));
  const T = getTargets();
  screen.setup = {
    step: 1,
    ok: {},
    rows: [
      newSetupAccount('Checking', 'checking'),
      newSetupAccount('Savings', 'savings'),
      newSetupAccount('Credit card', 'credit'),
    ],
    pay: { vary: '1', adj: true, net: '', gross: '', freq: 'biweekly', next: toIsoDate(d), to: '', rows: [] },
    t: Object.fromEntries(BUCKETS.map((c) => [c.k, T['m_' + c.k] === 'amt' ? 0 : +T[c.k]])),
  };
  drawSetup();
  if (!$('#su').open) $('#su').showModal();
}

export const filledAccounts = () => screen.setup.rows.filter((r) => String(r.bal).trim() !== '');

export function readSetup() {
  if (!screen.setup) return;
  if (screen.setup.step === 1)
    for (const r of screen.setup.rows)
      for (const f of ['name', 'type', 'bal']) {
        const e = document.getElementById(`su-${f}-${r.id}`);
        if (e) r[f] = e.value;
      }
  if (screen.setup.step === 2) {
    for (const f of ['vary', 'net', 'gross', 'freq', 'next', 'to']) {
      const e = $('#su-' + f);
      if (e) screen.setup.pay[f] = e.value;
    }
    screen.setup.pay.adj = $('#su-adj').checked;
    screen.setup.pay.rows = splitEditors.su.rows;
  }
  if (screen.setup.step === 3)
    for (const c of BUCKETS) screen.setup.t[c.k] = Math.max(0, +$('#su-t-' + c.k).value || 0);
}

export function drawSetup() {
  const n = screen.setup.step,
    p = screen.setup.pay;
  $('#su-n').textContent = `Step ${n} of 3`;
  $('#su-st').dataset.l = n;
  $('#su-e').textContent = '';
  $('#su-h').textContent = [
    '',
    'What do you have right now?',
    'When do you get paid?',
    'How do you want to split it?',
  ][n];
  $('#su-p').textContent = [
    '',
    'Enter today’s balances, so your budget starts from real numbers. Leave any you don’t have blank. For cards and loans, enter what you owe.',
    p.vary
      ? 'On payday, the app asks how much came in. Nothing is logged until you answer.'
      : 'The same paycheck is added on its own every payday.',
    'Pick a share of your take-home for each bucket. You can change these any time in Plan.',
  ][n];
  $('#su-x').textContent = n === 1 ? 'Skip setup' : 'Finish now';
  $('#su-bk').hidden = n === 1;
  $('#su-sk').hidden = n === 1;
  $('#su-go').textContent = n === 3 ? 'Finish' : 'Continue';
  $('#su-b').innerHTML =
    n === 1
      ? screen.setup.rows
          .map(
            (r) =>
              `<div class="sur"><label>Account<input id="su-name-${r.id}" value="${esc(r.name)}" autocomplete="off"></label><label>Type<select id="su-type-${r.id}" data-su="type">${accountTypeOptions(r.type)}</select></label><label><span>${LIABILITY_TYPES.has(r.type) ? 'You owe now' : 'Balance now'}</span><input id="su-bal-${r.id}" type="number" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(r.bal)}"></label><button type="button" class="x" data-su="rm" data-id="${r.id}" aria-label="Remove ${esc(r.name || 'account')}">×</button></div>`,
          )
          .join('') +
        '<div class="row"><button type="button" data-su="add">Add another account</button><button type="button" class="sg" data-su="restore">I have a backup to restore</button></div>'
      : n === 2
        ? `<div class="edf"><label class="full">Amount<select id="su-vary"><option value="1"${p.vary ? ' selected' : ''}>It varies</option><option value=""${p.vary ? '' : ' selected'}>Same every time</option></select></label><label${p.vary ? ' class="full"' : ''}>${p.vary ? 'Typical take-home (optional, a guess is fine)' : 'Take-home per check'}<input id="su-net" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00" value="${esc(p.net)}"></label>${p.vary ? '' : `<label>Before taxes (optional)<input id="su-gross" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0.00" value="${esc(p.gross)}"></label>`}<label>How often<select id="su-freq">${Object.entries(
            FREQUENCIES,
          )
            .map(([k, x]) => `<option value="${k}"${k === p.freq ? ' selected' : ''}>${x}</option>`)
            .join(
              '',
            )}</select></label><label>Next payday<input id="su-next" type="date" min="${addDays(clock.today, 1)}" value="${esc(p.next)}"></label><label class="full">Goes into<select id="su-to"><option value="">Not tracked</option>${
            (p.to && filledAccounts().some((r) => r.id === p.to)
              ? 0
              : (p.to =
                  (
                    filledAccounts().find((r) => r.type === 'checking') ||
                    filledAccounts().find((r) => !LIABILITY_TYPES.has(r.type)) ||
                    {}
                  ).id || ''),
            filledAccounts()
              .filter((r) => !LIABILITY_TYPES.has(r.type))
              .map(
                (r) =>
                  `<option value="${r.id}"${r.id === p.to ? ' selected' : ''}>${esc(r.name || ACCOUNT_TYPES[r.type][0])}</option>`,
              )
              .join(''))
          }</select></label>${splitBox('su')}<label class="ck"><input type="checkbox" id="su-adj"${p.adj ? ' checked' : ''}>Paid a day early when payday is a weekend or bank holiday</label></div>`
        : BUCKETS.map(
            (c) =>
              `<div class="sut"><span class="chip"><i style="background:${c.c}"></i>${c.n}</span><span class="mute" id="su-a-${c.k}"></span><span class="pc">${stepper(`id="su-t-${c.k}" max="100" aria-label="${c.n}, percent of take-home" value="${screen.setup.t[c.k]}"`, c.n)}%</span></div>`,
          ).join('') + '<p id="su-sum" class="mute"></p>';
  if (n === 2) setSplitRows('su', p.rows);
  if (n === 3) drawSetupTotal();
  $('#su').scrollTop = 0;
}

export function drawSetupTotal() {
  readSetup();
  const t = BUCKETS.reduce((s, c) => s + screen.setup.t[c.k], 0),
    m = screen.setup.ok[2] ? (+screen.setup.pay.net || 0) * CHECKS_PER_MONTH[screen.setup.pay.freq] : 0;
  for (const c of BUCKETS)
    $('#su-a-' + c.k).textContent = m ? `about ${moneyWhole((m * screen.setup.t[c.k]) / 100)} a month` : '';
  const e = $('#su-sum');
  e.textContent =
    t === 100
      ? 'Adds up to 100%.'
      : `Adds up to ${t}% — ${t < 100 ? `${roundCents(100 - t)}% left to place` : `${roundCents(t - 100)}% too much`}.`;
  e.className = t === 100 ? 'mute' : 'neg';
}

export function setupProblem() {
  readSetup();
  const p = screen.setup.pay;
  if (screen.setup.step === 1)
    return filledAccounts().length ? '' : 'Enter at least one balance, or skip setup for now.';
  if (screen.setup.step === 2)
    return !p.vary && !(+p.net > 0)
      ? 'Enter your take-home amount, or skip this step.'
      : !p.vary && +p.gross && +p.gross < +p.net
        ? 'Before taxes should be more than take-home.'
        : !p.next || p.next <= clock.today
          ? 'Pick a date after today — today’s balances already include past paychecks.'
          : splitProblem('su', +p.net || 0);
  return BUCKETS.reduce((s, c) => s + screen.setup.t[c.k], 0) === 100
    ? ''
    : 'The four shares need to add up to 100%.';
}

export function closeSetup() {
  screen.setup = null;
  $('#su-b').innerHTML = '';
  if ($('#su').open) $('#su').close();
}

export async function finishSetup() {
  if (!screen.setup) return;
  const d = screen.setup,
    split = d.ok[2] ? readSplit('su') : [];
  if (d.step === 1) d.ok = {};
  closeSetup();
  if (d.ok[1])
    for (const r of d.rows)
      if (String(r.bal).trim() !== '')
        await saveRecord('acct', {
          id: r.id,
          name: r.name.trim() || ACCOUNT_TYPES[r.type][0],
          type: r.type,
          open: roundCents(+r.bal || 0),
        });
  if (d.ok[2]) {
    const p = d.pay,
      net = roundCents(+p.net || 0),
      g = p.vary ? 0 : roundCents(+p.gross || 0);
    await saveRecord('rec', {
      id: newId(),
      kind: 'pay',
      freq: p.freq,
      start: p.next,
      day: +p.next.slice(8),
      t: {
        src: 'Paycheck',
        gross: g || net,
        tax: g ? roundCents(g - net) : 0,
        net,
        to: p.to,
        ...(split.length ? { split } : {}),
      },
      ...(p.vary ? { vary: true } : {}),
      adj: p.adj,
      active: true,
    });
  }
  if (d.ok[3]) {
    const T = { ...getTargets(), ...d.t, id: 'targets' };
    for (const c of BUCKETS) T['m_' + c.k] = 'pct';
    await saveRecord('cfg', T);
  }
  await saveSetupProgress({ done: clock.today });
  if (!session.key) return;
  location.hash = '#/overview';
  if (d.ok[1]) {
    toast('Your budget is ready');
    if (!setupProgress().tour)
      setTimeout(() => {
        if (session.key) startTour();
      }, 500);
  }
}

export function initSetup() {
  $('#su-b').addEventListener('input', () => {
    if (screen.setup && screen.setup.step === 3) drawSetupTotal();
  });
  $('#su-b').addEventListener('change', (e) => {
    if (screen.setup && e.target.id === 'su-vary') {
      readSetup();
      drawSetup();
      return;
    }
    if (screen.setup && e.target.dataset.su === 'type')
      e.target.closest('.sur').querySelectorAll('label span')[0].textContent = LIABILITY_TYPES.has(
        e.target.value,
      )
        ? 'You owe now'
        : 'Balance now';
  });
  $('#su-b').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-su]');
    if (!b) return;
    readSetup();
    if (b.dataset.su === 'add') {
      screen.setup.rows.push(newSetupAccount('', 'checking'));
      drawSetup();
      $(`#su-name-${screen.setup.rows[screen.setup.rows.length - 1].id}`).focus();
    } else if (b.dataset.su === 'rm') {
      screen.setup.rows = screen.setup.rows.filter((r) => r.id !== b.dataset.id);
      drawSetup();
    } else {
      closeSetup();
      $('#bkb').click();
    }
  });
  $('#su-go').onclick = () => {
    const m = setupProblem();
    if (m) return ($('#su-e').textContent = m);
    screen.setup.ok[screen.setup.step] = true;
    if (screen.setup.step === 3) return finishSetup();
    screen.setup.step++;
    drawSetup();
  };
  $('#su-bk').onclick = () => {
    readSetup();
    screen.setup.step--;
    drawSetup();
  };
  $('#su-sk').onclick = () => {
    screen.setup.ok[screen.setup.step] = false;
    if (screen.setup.step === 3) return finishSetup();
    screen.setup.step++;
    drawSetup();
  };
  $('#su-x').onclick = () => finishSetup();
  $('#su').addEventListener('cancel', (e) => e.preventDefault());
}

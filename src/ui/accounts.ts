import { $, esc, setHtml, setSelectOptions } from '../lib/dom.ts';
import { money, moneyWhole } from '../lib/format.ts';
import { sumBy, wholePercents } from '../lib/numbers.ts';
import { ACCOUNT_ORDER, ACCOUNT_TYPES, accountSwatch, isLiability } from '../model/accountTypes.ts';
import { assetAccounts, balanceOf, defaultAccountId } from '../model/balances.ts';
import { sharesValue } from '../model/holdings.ts';
import { amountPaidTo } from '../model/paychecks.ts';
import { inViewedMonth } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { updateToAccount } from './addForms.ts';
import { updateStockForm } from './addStock.ts';
import { drawSplit } from './splitEditor.ts';

/* accounts */
export let splitAccountsKey = '';

export function fillAccountSelect(s, list, none, def) {
  const v = s.value;
  setSelectOptions(
    s,
    `<option value="">${none}</option>` +
      list.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''),
  );
  const want = v && list.some((a) => a.id === v) ? v : (!s.dataset.t && def) || '';
  if (s.value !== want) s.value = want;
}

export function drawAccounts() {
  const A = records.acct
      .map((a) => ({ ...a, b: balanceOf(a) }))
      .sort(
        (x, y) =>
          (ACCOUNT_ORDER[x.type] ?? 5) - (ACCOUNT_ORDER[y.type] ?? 5) ||
          String(x.name).localeCompare(String(y.name)),
      ),
    as = A.filter((a) => !isLiability(a)),
    li = A.filter(isLiability),
    pos = as.filter((a) => a.b > 0),
    tp = sumBy(pos, 'b'),
    debt = sumBy(li, 'b');
  $('#k-nw').textContent =
    (sumBy(as, 'b') - debt < 0 ? '−' : '') + moneyWhole(Math.abs(sumBy(as, 'b') - debt));
  // what you have and what you owe: two bars on one scale, so their lengths can be compared
  const bad = li.filter((a) => a.b > 0),
    td = sumBy(bad, 'b'),
    top = Math.max(tp, td) || 1,
    seg = (L, bg) =>
      L.map(
        (a) =>
          `<div data-tip="${esc(a.name)} · ${moneyWhole(a.b)}" style="width:${(a.b / top) * 100}%;${bg(a)}"></div>`,
      ).join('');
  $('#alloc').innerHTML = seg(pos, (a) => `background:${(ACCOUNT_TYPES[a.type] || ACCOUNT_TYPES.other)[1]}`);
  $('#debt').innerHTML = seg(bad, () => '');
  $('#debt').hidden = $('#owe').hidden = !bad.length;
  $('#have').innerHTML = pos.length ? `What you have <b>${moneyWhole(tp)}</b>` : '';
  $('#owe').innerHTML = bad.length ? `What you owe <b>${moneyWhole(td)}</b>` : '';
  const bt = {};
  for (const a of pos) bt[a.type] = (bt[a.type] || 0) + a.b;
  const ts = Object.entries(bt),
    pc = wholePercents(ts.map((x) => x[1]));
  $('#alab').innerHTML = ts
    .map(
      ([t, v], i) =>
        `<span class="chip">${accountSwatch(t)}${(ACCOUNT_TYPES[t] || ACCOUNT_TYPES.other)[0]} ${moneyWhole(v)} · ${pc[i]}%</span>`,
    )
    .join('');
  setHtml(
    $('#cards'),
    A.length
      ? A.map((a) => {
          const l = isLiability(a),
            inM2 = (d) => inViewedMonth(d);
          const add =
              records.pay.reduce((s, p) => s + (inM2(p.date) ? amountPaidTo(p, a.id) : 0), 0) +
              sumBy(
                records.exp.filter((e) => e.to === a.id && inM2(e.date)),
                'amt',
              ) +
              sumBy(
                records.owed.filter((o) => o.paid && o.to === a.id && inM2(o.paidDate)),
                'amt',
              ),
            out = sumBy(
              records.exp.filter((e) => e.from === a.id && inM2(e.date)),
              'amt',
            );
          return `<div class="card"><div class="row"><span class="chip">${accountSwatch(a.type)}${esc((ACCOUNT_TYPES[a.type] || ACCOUNT_TYPES.other)[0])}</span><button data-ed="acct:${esc(a.id)}">Edit</button></div><b>${esc(a.name)}</b>${l ? '<span class="mute" style="font-size:13px;margin-bottom:-6px">Owed</span>' : ''}<p class="num${(l && a.b > 0) || (!l && a.b < 0) ? ' neg' : ''}">${money(a.b)}</p><p class="mute" style="font-size:14px">This month: ${l ? `+${moneyWhole(out)} charged · −${moneyWhole(add)} paid` : `+${moneyWhole(add)} in · −${moneyWhole(out)} out`}</p>${sharesValue(a.id) > 0 ? `<p class="mute" style="font-size:14px">Shares ${moneyWhole(sharesValue(a.id))} · Cash ${moneyWhole(a.b - sharesValue(a.id))}</p>` : ''}</div>`;
        }).join('')
      : `<p class="mute">No accounts yet. Add checking, savings, investment, credit card and loan accounts with the Add account button.</p>`,
  );
  fillAccountSelect($('#e-from'), records.acct, 'Not tracked', defaultAccountId());
  fillAccountSelect($('#p-to'), assetAccounts(), 'Not tracked', defaultAccountId());
  const ak = assetAccounts()
    .map((a) => a.id + a.name)
    .join('|');
  if (ak !== splitAccountsKey) {
    splitAccountsKey = ak;
    drawSplit('p');
  }
  fillAccountSelect(
    $('#h-acct'),
    assetAccounts(),
    'Not tracked',
    (records.acct.find((a) => a.type === 'invest') || {}).id,
  );
  updateStockForm();
  updateToAccount();
}

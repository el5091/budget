/* Owed to me. */
import { shortDate } from '../lib/dates.ts';
import { $, $$, accountOptions, esc, find, setHtml } from '../lib/dom.ts';
import { money, plural } from '../lib/format.ts';
import { sumBy } from '../lib/numbers.ts';
import { accountName, assetAccounts, defaultAccountId } from '../model/balances.ts';
import type { Iou } from '../model/types.ts';
import { clock, daysSince } from '../state/clock.ts';
import { findRecord, records, saveRecord } from '../state/records.ts';
import { deleteCell, emptyRow, refTo } from './entryRow.ts';
import { toast } from './toast.ts';

const OLD_AFTER_DAYS = 30;
const depositSelectId = (iou: Iou) => `rto-${iou.id}`;

function ageText(iou: Iou) {
  const days = iou.date ? daysSince(iou.date) : 0;
  return days <= 0 ? 'Today' : `${days} ${plural(days, 'day')}`;
}
function rowHtml(iou: Iou, accounts: string) {
  const ref = refTo('owed', iou);
  const deposit = accounts
    ? `<select id="${esc(depositSelectId(iou))}" aria-label="Goes into">${accounts}</select>`
    : '';
  const action = iou.paid
    ? `Repaid ${shortDate(iou.paidDate)}${iou.to ? ` → ${esc(accountName(iou.to))}` : ''}`
    : `<span style="display:inline-flex;gap:6px;flex-wrap:wrap">${deposit}<button data-rep="${esc(iou.id)}">Mark repaid</button><button data-rem="${esc(iou.id)}">Remind</button></span>`;
  return `<tr class="${iou.paid ? 'paid' : ''}" data-ed="${ref}"><td class="a"><b>${esc(iou.who)}</b></td><td class="m">${esc(iou.note)}</td><td class="r b"><b>${money(iou.amt)}</b></td><td class="m">${iou.paid ? '' : ageText(iou)}</td><td class="w">${action}</td>${deleteCell(ref)}</tr>`;
}

export function drawIous() {
  const sorted = [...records.owed].sort(
    (a, b) => Number(a.paid) - Number(b.paid) || a.date.localeCompare(b.date),
  );
  const open = sorted.filter((o) => !o.paid);
  const old = open.filter((o) => o.date && daysSince(o.date) > OLD_AFTER_DAYS);
  $('#o-tot').textContent = money(sumBy(open, (o) => o.amt));
  $('#o-sub').textContent = open.length
    ? `${open.length} open${old.length ? ` · ${old.length} older than ${OLD_AFTER_DAYS} days` : ''} · tap one to edit`
    : 'Nobody owes you anything.';

  const names = [...new Set(records.owed.map((o) => o.who))];
  $('#o-hist').innerHTML = names.map((name) => `<option value="${esc(name)}">`).join('');

  // redrawing must not undo an account someone just picked
  const picked = $$<HTMLSelectElement>('#ot select')
    .filter((s) => !s.selectedOptions[0]?.defaultSelected)
    .map((s) => [s.id, s.value] as const);
  const accounts = accountOptions(assetAccounts(), defaultAccountId());
  setHtml(
    $('#ot'),
    sorted.map((o) => rowHtml(o, accounts)).join('') ||
      emptyRow(6, 'Lent someone money? Tap Add money owed to track it.'),
  );
  for (const [id, value] of picked) {
    const select = document.getElementById(id) as HTMLSelectElement | null;
    if (select && [...select.options].some((o) => o.value === value)) {
      select.value = value;
    }
  }
}

export function markRepaid(id: string) {
  const iou = findRecord('owed', id);
  if (!iou) {
    return;
  }
  const to = find<HTMLSelectElement>(`#${CSS.escape(depositSelectId(iou))}`)?.value ?? '';
  void saveRecord('owed', { ...iou, paid: true, paidDate: clock.today, to });
  toast(`${iou.who} paid you back ${money(iou.amt)}`, () => saveRecord('owed', iou));
}

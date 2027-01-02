/* A broker's file, read on this device: shows what each stock would become, saves only what is ticked. */
import { MAX_SYMBOLS, fetchQuotes, saveQuotes } from '../app/prices.ts';
import { $, $button, $dialog, $input, $select, closest, esc, setHtml } from '../lib/dom.ts';
import { shortDate, yearOf } from '../lib/dates.ts';
import { clearInputs, whileBusy } from '../lib/forms.ts';
import { formatShares, money, plural } from '../lib/format.ts';
import { groupBy, newId, sumBy } from '../lib/numbers.ts';
import { assetAccounts, balanceOf, findAccount } from '../model/balances.ts';
import { readBrokerFile } from '../model/brokerFile.ts';
import type { BrokerFile, FileTrade } from '../model/brokerFile.ts';
import { withoutAddedByHand } from '../model/dividends.ts';
import { listedSymbols, ownedHoldings, quoteFor, sharesValue } from '../model/holdings.ts';
import { changeBetween, fitPosition, positionFrom, positionOf } from '../model/positions.ts';
import type { Change, Position } from '../model/positions.ts';
import { readableName } from '../model/stockNames.ts';
import type { Holding, IsoDate, Quotes, Trade } from '../model/types.ts';
import { MAIN_LIST, watchedIn } from '../model/watchlists.ts';
import { clock } from '../state/clock.ts';
import { deleteRecords, records, saveRecords } from '../state/records.ts';
import type { Entry } from '../state/records.ts';
import { session } from '../state/session.ts';
import { fillAccountSelect } from './accounts.ts';
import { onLockScreen } from './lockScreen.ts';
import { showPart } from './parts.ts';
import { toast } from './toast.ts';

const MAX_BYTES = 10_000_000;

interface Row {
  sym: string;
  name?: string | undefined;
  old: Holding | undefined;
  position: Position;
  change: Change;
  isChosen: boolean;
}
let file: BrokerFile | null = null;
let rows: Row[] = [];
/** The file's lines that were not here yet. */
let fresh: FileTrade[] = [];

const accountId = () => $select('#bi-a').value;
const showError = (text: string) => {
  $('#bi-e').textContent = text;
};
const dayText = (day: IsoDate) => `${shortDate(day)}, ${yearOf(day)}`;

function buildRows() {
  rows = [];
  fresh = [];
  if (!file) {
    return;
  }
  const acct = accountId();
  const oldOf = (sym: string) => {
    const same = ownedHoldings().filter((h) => h.sym === sym && h.sh > 0);
    return same.find((h) => (h.acct ?? '') === acct) ?? same.find((h) => !findAccount(h.acct));
  };
  const addRow = (sym: string, name: string | undefined, position: Position, old = oldOf(sym)) => {
    const change = changeBetween(old, position);
    if (change === 'new' && !position.sh) {
      return; // bought and sold again before this app knew it
    }
    rows.push({ sym, name, old, position, change, isChosen: change !== 'same' && change !== 'incomplete' });
  };
  if (file.positions.length) {
    for (const found of file.positions) {
      const old = oldOf(found.sym);
      addRow(found.sym, found.name, positionOf(found, old), old);
    }
  } else {
    const known = records.trade.filter((t) => t.acct === acct);
    const keys = new Set(known.map((t) => t.key));
    fresh = withoutAddedByHand(
      file.trades.filter((t) => !keys.has(t.key)),
      acct,
    );
    const all = [...known, ...fresh].sort((a, b) => a.d.localeCompare(b.d));
    const inFile = new Set(file.trades.map((t) => t.sym));
    for (const [sym, lines] of groupBy(all, (t) => t.sym)) {
      if (inFile.has(sym) && lines.some((line) => line.k !== 'div')) {
        const name = file.trades.findLast((t) => t.sym === sym && t.name)?.name;
        addRow(sym, name, positionFrom(lines));
      }
    }
  }
  const order: Change[] = ['new', 'count', 'sold', 'details', 'incomplete', 'same'];
  rows.sort((a, b) => order.indexOf(a.change) - order.indexOf(b.change) || (a.sym < b.sym ? -1 : 1));
}

const shares = (n: number) => `${formatShares(n)} ${plural(n, 'share')}`;
function noteFor({ change, old, position }: Row) {
  const { sh, lots } = position;
  const days = [...new Set(lots.map((lot) => lot.d))];
  const bought = days.length
    ? `, bought ${dayText(days[0]!)}${days.length > 1 ? ` to ${dayText(days.at(-1)!)}` : ''}`
    : '';
  switch (change) {
    case 'new':
      return `New: ${shares(sh)}${bought}`;
    case 'count':
      return `You have ${formatShares(old!.sh)} here. The file says ${shares(sh)}${bought}`;
    case 'sold':
      return `You have ${formatShares(old!.sh)} here. The file says you sold them`;
    case 'details':
      return `${shares(sh)}, as you have here. Adds what you paid${days.length ? ' and when you bought' : ''}`;
    case 'same':
      return `${shares(sh)}, nothing new`;
    case 'incomplete':
      return 'The file starts after you first bought this. Download one that goes further back';
  }
}
function rowHtml(row: Row, index: number) {
  const { sym, change, position, isChosen } = row;
  const id = `bi-${index}`;
  const isFixed = change === 'same' || change === 'incomplete';
  const name = row.name ? ` <span class="mute">${esc(readableName(row.name))}</span>` : '';
  const paid = position.cost != null && position.sh && change !== 'incomplete' ? money(position.cost) : '';
  return `<div class="imr bir"><input type="checkbox" id="${id}" data-bi="${index}"${isChosen ? ' checked' : ''}${isFixed ? ' disabled' : ''}><label for="${id}"><b>${esc(sym)}</b>${name}<small>${noteFor(row)}</small></label><span>${paid}${paid ? '<small>paid</small>' : ''}</span></div>`;
}

function draw() {
  $('#bi-r').hidden = !file;
  setHtml($('#bi-l'), rows.map(rowHtml).join('') || '<p class="mute">No stocks were found in this file.</p>');
  const dividends = fresh.filter((t) => t.k === 'div');
  const leftOut = [
    file?.options && `${file.options} option ${plural(file.options, 'trade')}`,
    file?.others && `${file.others} other ${plural(file.others, 'line')}, such as deposits and fees`,
  ].filter(Boolean);
  $('#bi-s').textContent = [
    dividends.length && `Also ${money(sumBy(dividends, (t) => t.amt ?? 0))} in dividends.`,
    leftOut.length && `Left out: ${leftOut.join(' and ')}.`,
  ]
    .filter(Boolean)
    .join(' ');
  drawTotals();
}
function drawTotals() {
  const count = rows.filter((row) => row.isChosen).length;
  const button = $button('#bi-go');
  const hasDividends = fresh.some((t) => t.k === 'div');
  button.disabled = !count && !hasDividends;
  button.textContent = count
    ? `Import ${count} ${plural(count, 'stock')}`
    : hasDividends
      ? 'Import dividends'
      : 'Nothing to import';
  button.hidden = !file;
  const account = findAccount(accountId());
  $('#bi-cw').hidden = !account || !rows.some((row) => row.isChosen);
  $('#bi-ct').textContent = account
    ? `${account.name}’s balance of ${money(balanceOf(account))} already includes these shares`
    : '';
}

async function readFile() {
  const chosen = $input('#bi-f').files?.[0];
  file = null;
  showError('');
  buildRows();
  $('#bi-fn').textContent = chosen?.name ?? 'No file chosen';
  if (chosen) {
    const found = chosen.size <= MAX_BYTES ? readBrokerFile(await chosen.text()) : null;
    if ($input('#bi-f').files?.[0] !== chosen || !$dialog('#bi').open) {
      return; // another file was chosen, or the app was locked, while this one was read
    }
    if (found) {
      file = found;
      buildRows();
    } else {
      showError('No list of trades or positions was found in this file. Use the CSV your broker offers.');
    }
  }
  draw();
}

/** Prices for stocks seen for the first time. Without them, what was paid stands in until the next refresh. */
async function missingPrices(symbols: string[]): Promise<Quotes> {
  const missing = symbols.filter((s) => !quoteFor(s));
  if (!missing.length || !session.remote?.prices || !navigator.onLine) {
    return {};
  }
  try {
    return await fetchQuotes(missing);
  } catch {
    return {};
  }
}

async function importChosen() {
  const chosen = rows.filter((row) => row.isChosen);
  const acct = accountId();
  const symbols = chosen.filter((row) => row.position.sh > 0).map((row) => row.sym);
  if (new Set([...listedSymbols(), ...symbols]).size > MAX_SYMBOLS) {
    return showError(`The app follows up to ${MAX_SYMBOLS} different stocks. Untick some.`);
  }
  const isCovered = $input('#bi-c').checked && !!findAccount(acct);
  let saved: Entry[] = [];
  let before: Entry[] = [];
  await whileBusy($button('#bi-go'), 'Importing…', async () => {
    const quotes = await missingPrices(symbols);
    if (!session.key || !$dialog('#bi').open) {
      return; // locked or closed meanwhile
    }
    if (Object.keys(quotes).length) {
      await saveQuotes(quotes);
    }
    const account = findAccount(acct);
    let cash = account ? balanceOf(account) - sharesValue(acct) : 0;
    const holdings = chosen.map(({ sym, name, old, position }) => {
      const current = old && records.hold.find((h) => h.id === old.id);
      const price = quoteFor(sym)?.p ?? 0;
      const readable = name && readableName(name);
      const fit = { id: newId(), sym, name: readable, acct, price, today: clock.today, isCovered, cash };
      const { holding, used } = fitPosition(current, position, fit);
      cash -= used;
      return holding;
    });
    const refused = new Set(
      rows.filter((r) => !r.isChosen && r.change !== 'same' && r.change !== 'incomplete').map((r) => r.sym),
    );
    const trades = fresh
      .filter((t) => t.k === 'div' || !refused.has(t.sym))
      .map(({ name: _name, ...trade }): Trade => ({ ...trade, id: newId(), acct }));
    const added = new Set(holdings.map((h) => h.sym));
    const watched = watchedIn(MAIN_LIST).filter((h) => added.has(h.sym));
    const changed = holdings
      .map((h) => records.hold.find((o) => o.id === h.id))
      .filter((h) => h !== undefined);
    before = [...changed, ...watched].map((record) => ({ collection: 'hold' as const, record }));
    saved = [
      ...holdings.map((record) => ({ collection: 'hold' as const, record })),
      ...trades.map((record) => ({ collection: 'trade' as const, record })),
    ];
    showPart('iv-own');
    await saveRecords(saved);
    if (watched.length) {
      deleteRecords(
        'hold',
        watched.map((h) => h.id),
      );
    }
  });
  if (!saved.length || !$dialog('#bi').open) {
    return;
  }
  $dialog('#bi').close();
  const done = chosen.length
    ? `Imported ${chosen.length} ${plural(chosen.length, 'stock')}`
    : 'Imported your dividends';
  toast(done, async () => {
    const kept = new Set(before.map((entry) => entry.record.id));
    for (const collection of ['hold', 'trade'] as const) {
      const ids = saved.filter((e) => e.collection === collection && !kept.has(e.record.id));
      deleteRecords(
        collection,
        ids.map((e) => e.record.id),
      );
    }
    await saveRecords(before);
  });
}

function clear() {
  file = null;
  rows = [];
  fresh = [];
  clearInputs('#bi-f');
  showError('');
  setHtml($('#bi-l'), '');
  for (const selector of ['#bi-s', '#bi-ct', '#bi-go']) {
    $(selector).textContent = '';
  }
}
function open() {
  clear();
  const suggested = records.acct.find((a) => a.type === 'invest')?.id;
  fillAccountSelect($select('#bi-a'), assetAccounts(), { empty: 'Not tracked', suggested });
  $input('#bi-c').checked = true;
  $('#bi-fn').textContent = 'No file chosen';
  draw();
  $dialog('#bi').showModal();
}

export function initImportBroker() {
  $('#iv-im').addEventListener('click', open);
  $('#bi-f').addEventListener('change', () => void readFile());
  $('#bi-a').addEventListener('change', () => {
    buildRows();
    draw();
  });
  $('#bi-l').addEventListener('change', (event) => {
    const box = closest<HTMLInputElement>(event, '[data-bi]');
    const row = rows[Number(box?.dataset.bi ?? -1)];
    if (row && box) {
      row.isChosen = box.checked;
      drawTotals();
    }
  });
  $('#bi-go').addEventListener('click', () => void importChosen());
  $('#bi-x').addEventListener('click', () => $dialog('#bi').close());
  $dialog('#bi').addEventListener('close', clear);
  onLockScreen(clear);
}

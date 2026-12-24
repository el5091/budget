/* Where a paycheck goes: one account, or several. Used in setup, the paycheck form, the edit window and the
   payday card. Each part has an amount or a percentage; the last account, #<key>-to, gets the rest. */
import { $select, accountOptions, closest, find } from '../lib/dom.ts';
import type { Named } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { numberBox } from '../lib/numberBox.ts';
import { roundCents, sumBy, toNumber } from '../lib/numbers.ts';
import { assetAccounts, findAccount } from '../model/balances.ts';
import { splitAmounts } from '../model/paychecks.ts';
import type { SplitPart, TargetUnit } from '../model/types.ts';
import { onLockScreen } from './lockScreen.ts';

export interface SplitRow {
  to: string;
  value: string;
  unit: TargetUnit;
}

export class SplitEditor {
  static readonly all = new Map<string, SplitEditor>();
  rows: SplitRow[] = [];
  /** The main account before the latest change, for trading places. */
  private lastMain = '';

  readonly key: string;
  private readonly accounts: () => Named[];

  constructor(key: string, accounts: () => Named[] = assetAccounts) {
    this.key = key;
    this.accounts = accounts;
    SplitEditor.all.set(key, this);
  }

  /** The whole editor, for the form it goes in. Call draw() or load() once it is on the page. */
  html(selectedId?: string) {
    const { key } = this;
    const accounts = this.accounts();
    // an entry may point at an account that is not offered for new ones
    const other = accounts.some((a) => a.id === selectedId) ? undefined : findAccount(selectedId);
    const offered = other ? [...accounts, other] : accounts;
    return `<div class="spl full" id="${key}-spl"><p class="spt">Deposit to</p><div class="spp" id="${key}-parts"></div><div class="spr spm"><select id="${key}-to" data-sp="main"><option value="">Not tracked</option>${accountOptions(offered, selectedId)}</select><p id="${key}-snote"></p><button type="button" class="x" data-spx aria-label="Remove this account">×</button></div><button type="button" class="sg" id="${key}-sadd" data-spa></button></div>`;
  }
  private get used() {
    return this.rows.filter((r) => r.to || toNumber(r.value) > 0);
  }
  private get main() {
    return $select(`#${this.key}-to`);
  }
  private get freeAccounts() {
    const taken = new Set([this.main.value, ...this.rows.map((r) => r.to)]);
    return this.accounts().filter((a) => !taken.has(a.id));
  }

  setRows(rows: SplitRow[]) {
    this.rows = rows;
    this.draw();
  }
  load(split: SplitPart[] | undefined) {
    this.setRows(
      (split ?? []).map(({ to, amt, pct }) =>
        pct != null ? { to, value: String(pct), unit: 'pct' } : { to, value: String(amt ?? ''), unit: 'amt' },
      ),
    );
  }

  /** The split as entered, keeping percentages. */
  read(): SplitPart[] {
    return this.used.map(({ to, value, unit }) =>
      unit === 'pct' ? { to, pct: toNumber(value) } : { to, amt: roundCents(toNumber(value)) },
    );
  }
  private total(net: number) {
    return sumBy(splitAmounts(this.read(), net), (part) => part.amt);
  }

  /** What is wrong with the split for a check of this size, or ''. */
  problem(net: number) {
    const { used } = this;
    const accounts = [this.main.value, ...used.map((r) => r.to)].filter(Boolean);
    if (used.some((r) => !r.to)) {
      return 'Choose an account for each part of the split.';
    }
    if (used.some((r) => !(toNumber(r.value) > 0))) {
      return 'Enter how much goes to each part of the split.';
    }
    if (new Set(accounts).size < accounts.length) {
      return 'Each account can only be in the split once.';
    }
    const percent = sumBy(used, (r) => (r.unit === 'pct' ? toNumber(r.value) : 0));
    const isTooMuch = percent > 100 || (net > 0 && this.total(net) > net + 0.005);
    return isTooMuch ? 'The split adds up to more than the take-home.' : '';
  }

  draw() {
    const box = find(`#${this.key}-spl`);
    if (!box) {
      return;
    }
    const accounts = this.accounts();
    for (const row of this.rows) {
      if (!accounts.some((a) => a.id === row.to)) {
        row.to = '';
      }
    }
    const isSplit = this.rows.length > 0;
    box.classList.toggle('split', isSplit);
    find(`#${this.key}-parts`)!.innerHTML = this.rows
      .map((row, i) => this.rowHtml(row, i, accounts))
      .join('');
    this.main.setAttribute('aria-label', isSplit ? 'The rest goes to' : 'Deposit to');
    const add = find(`#${this.key}-sadd`)!;
    add.textContent = isSplit ? 'Add another account' : 'Split across accounts';
    add.hidden = accounts.length < 2 || !this.freeAccounts.length;
    this.drawNote();
  }
  private rowHtml(row: SplitRow, index: number, accounts: Named[]) {
    const id = `${this.key}-s${index}`;
    const unit = (value: TargetUnit, label: string, sign: string) =>
      `<button type="button" data-spu="${value}" aria-label="${label}" aria-pressed="${row.unit === value}">${sign}</button>`;
    const more = 'data-sp="value" aria-label="How much"';
    return `<div class="spr" data-row="${index}"><select id="${id}-to" data-sp="to" aria-label="Part of it goes to"><option value="">Choose account</option>${accountOptions(accounts, row.to)}</select>${numberBox(`${id}-v`, { value: row.value, placeholder: '0', more })}<span class="sgu">${unit('amt', 'Dollars', '$')}${unit('pct', 'Percent of the check', '%')}</span><button type="button" class="x" data-spx aria-label="Remove this account">×</button></div>`;
  }

  /** What the last account gets. */
  drawNote() {
    const note = find(`#${this.key}-snote`);
    if (!note) {
      return;
    }
    this.lastMain = this.main.value;
    const net = toNumber(find<HTMLInputElement>(`#${this.key}-net`)?.value);
    const rest = roundCents(net - this.total(net));
    note.className = rest < 0 ? 'neg' : '';
    note.innerHTML = !net
      ? 'gets the rest'
      : rest < 0
        ? `<b>${money(-rest)}</b> too much`
        : `<b>${money(rest)}</b> the rest`;
  }

  /** An account picked twice trades places with the other one. */
  choose(id: string, index: number | 'main') {
    const before = index === 'main' ? this.lastMain : this.rows[index]!.to;
    if (index !== 'main') {
      this.rows[index]!.to = id;
    }
    const twin = this.rows.findIndex((row, i) => i !== index && row.to === id);
    if (id && twin >= 0) {
      this.rows[twin]!.to = before;
    } else if (id && index !== 'main' && this.main.value === id) {
      this.main.value = before || (this.freeAccounts[0]?.id ?? '');
    }
    const focused = document.activeElement?.id;
    this.draw();
    if (focused) {
      document.getElementById(focused)?.focus();
    }
  }
  add() {
    this.rows.push({ to: this.freeAccounts[0]?.id ?? '', value: '', unit: 'amt' });
    this.draw();
    find(`#${this.key}-s${this.rows.length - 1}-v`)?.focus();
  }
  /** Removing the account that gets the rest leaves the rest to the one above it. */
  remove(index: number) {
    const [gone] = this.rows.splice(index, 1);
    if (index < 0 && gone) {
      this.main.value = gone.to;
    }
    this.draw();
  }
}

/** The editor and row an event happened in; the row is -1 for the account that gets the rest. */
function eventRow(event: Event) {
  const box = closest(event, '.spl');
  const editor = box && SplitEditor.all.get(box.id.replace(/-spl$/, ''));
  const index = Number(closest(event, '[data-row]')?.dataset.row ?? -1);
  return editor ? { editor, index } : null;
}

function onEdit(event: Event) {
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  const row = eventRow(event);
  const field = target.dataset?.sp;
  if (row && field === 'value') {
    row.editor.rows[row.index]!.value = target.value;
  } else if (row && field === 'to' && row.editor.rows[row.index]!.to !== target.value) {
    row.editor.choose(target.value, row.index);
  } else if (row && field === 'main') {
    row.editor.choose(target.value, 'main');
  }
  SplitEditor.all.get(target.id.split('-')[0]!)?.drawNote();
}
function onClick(event: Event) {
  const row = eventRow(event);
  const button = closest(event, 'button');
  if (!row || !button) {
    return;
  }
  const { editor, index } = row;
  if (button.dataset.spu) {
    editor.rows[index]!.unit = button.dataset.spu as TargetUnit;
    editor.draw();
  } else if ('spx' in button.dataset) {
    editor.remove(index);
  } else if ('spa' in button.dataset) {
    editor.add();
  }
}

export function initSplitEditor() {
  document.addEventListener('input', onEdit);
  document.addEventListener('change', onEdit);
  document.addEventListener('click', onClick);
  onLockScreen(() => {
    for (const editor of SplitEditor.all.values()) {
      editor.rows = [];
      editor.draw();
    }
  });
}

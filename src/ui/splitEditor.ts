/* The rows that split a paycheck across accounts, used in setup, the paycheck form, the edit window and the
   payday card. The main account select is #<key>-to and gets whatever the rows leave over. */
import { accountOptions, closest, esc, find } from '../lib/dom.ts';
import type { Named } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { roundCents, sumBy, toNumber } from '../lib/numbers.ts';
import { assetAccounts } from '../model/balances.ts';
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

  readonly key: string;
  private readonly accounts: () => Named[];

  constructor(key: string, accounts: () => Named[] = assetAccounts) {
    this.key = key;
    this.accounts = accounts;
    SplitEditor.all.set(key, this);
  }

  /** Where the editor goes, for forms built in code. */
  get html() {
    return `<div class="spl full" id="${this.key}-spl"></div>`;
  }
  private get mainAccount() {
    return find<HTMLSelectElement>(`#${this.key}-to`);
  }
  private get used() {
    return this.rows.filter((r) => r.to || toNumber(r.value) > 0);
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
    const accounts = [this.mainAccount?.value, ...used.map((r) => r.to)].filter(Boolean);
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
    box.hidden = accounts.length < 2 && !this.rows.length;
    const add = this.rows.length ? 'Split with another account' : 'Split across accounts';
    box.innerHTML = `${this.rows.map((row, i) => this.rowHtml(row, i, accounts)).join('')}<button type="button" class="sg" id="${this.key}-sadd" data-spa>${add}</button><p class="mute" id="${this.key}-snote"></p>`;
    this.drawNote();
  }
  private rowHtml(row: SplitRow, index: number, accounts: Named[]) {
    const id = `${this.key}-s${index}`;
    const unit = (value: TargetUnit, label: string, sign: string) =>
      `<button type="button" data-spu="${value}" aria-label="${label}" aria-pressed="${row.unit === value}">${sign}</button>`;
    return `<div class="spr" data-row="${index}"><select id="${id}-to" data-sp="to" aria-label="Part of it goes to"><option value="">Choose account</option>${accountOptions(accounts, row.to)}</select><input id="${id}-v" data-sp="value" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" aria-label="How much" value="${esc(row.value)}"><span class="sgu">${unit('amt', 'Dollars', '$')}${unit('pct', 'Percent of the check', '%')}</span><button type="button" class="x" data-spx aria-label="Remove this part">×</button></div>`;
  }

  drawNote() {
    const note = find(`#${this.key}-snote`);
    if (!note) {
      return;
    }
    const main = this.mainAccount;
    const net = toNumber(find<HTMLInputElement>(`#${this.key}-net`)?.value);
    const name = main?.value ? main.selectedOptions[0]!.textContent : 'The part that is not tracked';
    const rest = net ? `: ${money(net - this.total(net))}` : '';
    note.textContent = this.rows.length ? `${name} gets the rest${rest}` : '';
  }
}

/** The editor and row an event happened in. */
function eventRow(event: Event) {
  const box = closest(event, '.spl');
  const editor = box && SplitEditor.all.get(box.id.replace(/-spl$/, ''));
  const index = Number(closest(event, '[data-row]')?.dataset.row ?? -1);
  return editor ? { editor, index } : null;
}

function onEdit(event: Event) {
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  const row = eventRow(event);
  const field = target.dataset?.sp as 'to' | 'value' | undefined;
  if (row && field) {
    row.editor.rows[row.index]![field] = target.value;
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
  } else if ('spx' in button.dataset) {
    editor.rows.splice(index, 1);
  } else {
    editor.rows.push({ to: '', value: '', unit: 'amt' });
  }
  editor.draw();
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

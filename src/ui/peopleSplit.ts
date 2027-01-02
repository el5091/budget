/* Who shares an expense: a row with a name and an amount for each, and what is left for you. Used in the expense form
   and in the window that splits one already logged. */
import { $, closest, esc } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { numberBox } from '../lib/numberBox.ts';
import { roundCents, toNumber } from '../lib/numbers.ts';
import { shareOut, shareProblem } from '../model/sharedCosts.ts';
import type { Person } from '../model/types.ts';

const MOST_PEOPLE = 20;

export class PeopleSplit {
  private rows: { who: string; value: string }[] = [];
  private readonly selector: string;
  private readonly total: () => number;

  /** `selector` is an empty element; `total` tells what is being split. */
  constructor(selector: string, total: () => number) {
    this.selector = selector;
    this.total = total;
  }

  init() {
    const area = $(this.selector);
    area.classList.add('shp');
    area.innerHTML =
      '<div data-rows></div><button type="button" class="sg" data-more>Add person</button><p role="status"></p>';
    area.addEventListener('input', () => {
      this.keep();
      this.drawNote();
    });
    area.addEventListener('click', (event) => {
      const remove = closest(event, '[data-gone]');
      if (remove) {
        this.keep();
        this.rows.splice(Number(remove.dataset.gone), 1);
        this.draw();
      } else if (closest(event, '[data-more]')) {
        this.keep();
        this.rows.push({ who: '', value: '' });
        this.draw();
        this.inputs('[data-who]').at(-1)?.focus();
      }
    });
  }
  /** Starts again with one empty row, or none. */
  reset(count = 1) {
    this.rows = Array.from({ length: count }, () => ({ who: '', value: '' }));
    this.draw();
  }
  load(people: Person[]) {
    this.rows = people.map(({ who, amount }) => ({ who, value: amount ? String(amount) : '' }));
    this.draw();
  }
  /** For when the element is gone. */
  forget() {
    this.rows = [];
  }
  read(): Person[] {
    this.keep();
    return this.rows.map(({ who, value }) => ({ who: who.trim(), amount: roundCents(toNumber(value)) }));
  }
  problem() {
    return shareProblem(this.total(), this.read());
  }
  /** Call when the amount being split changes. */
  drawNote() {
    const total = this.total();
    const { part, own } = shareOut(total, this.read());
    for (const box of this.inputs('[data-num]')) {
      box.placeholder = total > 0 ? part.toFixed(2) : '0.00';
    }
    const note =
      total > 0 && this.rows.length ? (own < 0 ? this.problem() : `Your share: ${money(own)}`) : '';
    $(`${this.selector} [role=status]`).textContent = note;
  }

  private inputs(selector: string) {
    return [...$(this.selector).querySelectorAll<HTMLInputElement>(`[data-rows] ${selector}`)];
  }
  private keep() {
    const amounts = this.inputs('[data-num]');
    this.rows = this.inputs('[data-who]').map((box, i) => ({ who: box.value, value: amounts[i]!.value }));
  }
  private draw() {
    const id = this.selector.slice(1);
    $(`${this.selector} [data-rows]`).innerHTML = this.rows
      .map(
        ({ who, value }, i) =>
          `<div class="ppr"><input id="${id}-w${i}" data-who data-list="o-hist" role="combobox" aria-autocomplete="list" aria-label="Name" placeholder="Name" value="${esc(who)}">${numberBox(`${id}-a${i}`, { value, more: 'aria-label="Their part"' })}<button type="button" class="x" data-gone="${i}" aria-label="Remove ${esc(who) || 'this person'}"${this.rows.length > 1 ? '' : ' hidden'}>×</button></div>`,
      )
      .join('');
    $(`${this.selector} [data-more]`).hidden = this.rows.length >= MOST_PEOPLE;
    this.drawNote();
  }
}

/* The card that explains a bar of the flow chart. Pointing at a bar or moving to it by keyboard shows it for as long as
   you are there; a click or tap keeps it until you close it. */
import { $, closest, esc, setHtml } from '../lib/dom.ts';
import { moneyWhole } from '../lib/format.ts';
import { clamp } from '../lib/numbers.ts';
import type { Explanation } from '../model/flowExplain.ts';
import { showExpenses } from './activity.ts';
import { iconHtml } from './icons.ts';
import { onLockScreen } from './lockScreen.ts';

const GAP = 10;
const LEAVE_MS = 200; // enough to move the mouse from the bar into the card

export interface FlowBar {
  id: string;
  name: string;
  icon?: string;
  amount: number;
  x: number;
  /** Where its label ends and starts: the card goes below it, or above it. */
  bottom: number;
  top: number;
  /** Everything on the way to and from it: the ids of bars, and of the bands between them. */
  path: Set<string>;
  explain: () => Explanation;
}

let bars = new Map<string, FlowBar>();
let shown: { bar: FlowBar; isKept: boolean } | null = null;
let leaving: ReturnType<typeof setTimeout> | undefined;

const barButton = (id: string) => $('#sk').querySelector<SVGElement>(`[data-bar="${id}"]`);

function hide() {
  clearTimeout(leaving);
  shown = null;
  setHtml($('#skc'), '');
  $('#skc').hidden = true;
  $('#sk').classList.remove('dim');
}
const hideSoon = () => {
  clearTimeout(leaving);
  leaving = setTimeout(hide, LEAVE_MS);
};

/** The bars now in the chart; what was open explained the ones before. */
export function setFlowBars(list: FlowBar[]) {
  hide();
  bars = new Map(list.map((bar) => [bar.id, bar]));
}

function cardHtml({ name, icon, amount, explain }: FlowBar) {
  const { lines, rows, more, link } = explain();
  const items = rows.map(
    (row) => `<li><span>${esc(row.name)}</span><b class="num">${moneyWhole(row.amount)}</b></li>`,
  );
  return [
    `<h3><span>${iconHtml(icon)}${esc(name)}</span><span class="num">${moneyWhole(amount)}</span></h3>`,
    ...lines.map((line) => `<p>${esc(line)}</p>`),
    items.length ? `<ul>${items.join('')}</ul>` : '',
    more ? `<p>${more}</p>` : '',
    link
      ? `<button type="button" class="sg" data-bucket="${link.bucket}"${link.sub === null ? '' : ` data-sub="${esc(link.sub)}"`}>${link.label}</button>`
      : '',
  ].join('');
}

function place(card: HTMLElement, { x, top, bottom }: FlowBar) {
  const chart = $('#sk').getBoundingClientRect();
  const below = bottom + GAP;
  const above = top - GAP - card.offsetHeight;
  const fitsBelow = chart.top + below + card.offsetHeight < innerHeight;
  card.style.left = `${clamp(x, 0, Math.max(0, chart.width - card.offsetWidth))}px`;
  card.style.top = `${!fitsBelow && chart.top + above > 0 ? above : below}px`;
}

function show(id: string, isKept: boolean) {
  const bar = bars.get(id);
  if (!bar) {
    return;
  }
  clearTimeout(leaving);
  const card = $('#skc');
  const isNew = shown?.bar !== bar;
  shown = { bar, isKept };
  if (isNew) {
    setHtml(card, cardHtml(bar));
    card.hidden = false;
    place(card, bar);
    for (const part of $('#sk').querySelectorAll<SVGElement>('[data-part]')) {
      part.classList.toggle('on', bar.path.has(part.dataset.part!));
    }
    $('#sk').classList.add('dim');
  }
  if (isKept) {
    card.scrollIntoView({ block: 'nearest' });
  }
}

const barOf = (event: Event) => closest<SVGElement>(event, '[data-bar]')?.dataset.bar;

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && shown) {
    const { id } = shown.bar;
    const wasInCard = $('#skc').contains(document.activeElement);
    hide();
    if (wasInCard) {
      barButton(id)?.focus();
      hide(); // coming back is not asking for it again
    }
    return;
  }
  const id = barOf(event);
  if (id && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    show(id, true);
    $('#skc').querySelector('button')?.focus();
  }
}

export function initFlowCard() {
  const chart = $('#sk');
  const card = $('#skc');
  // not pointerover: that also fires when the card closes above a mouse that lies still
  chart.addEventListener('pointermove', (event) => {
    const id = barOf(event);
    if (id && event.pointerType === 'mouse' && !shown?.isKept) {
      show(id, false);
    }
  });
  // a click should not leave a focus ring behind
  chart.addEventListener('mousedown', (event) => {
    if (barOf(event)) {
      event.preventDefault();
    }
  });
  for (const area of [chart, card]) {
    area.addEventListener('pointerout', (event) => {
      if (event.pointerType === 'mouse' && shown && !shown.isKept) {
        hideSoon();
      }
    });
  }
  card.addEventListener('pointerover', () => clearTimeout(leaving));
  chart.addEventListener('click', (event) => {
    const id = barOf(event);
    if (id && shown?.isKept && shown.bar.id === id) {
      hide();
    } else if (id) {
      show(id, true);
    }
  });
  chart.addEventListener('focusin', (event) => {
    const id = barOf(event);
    if (id && barButton(id)?.matches(':focus-visible')) {
      show(id, false);
    }
  });
  chart.addEventListener('focusout', () => {
    if (shown && !shown.isKept) {
      hide();
    }
  });
  card.addEventListener('click', (event) => {
    const button = closest(event, '[data-bucket]');
    if (button) {
      const { bucket, sub } = button.dataset;
      hide();
      showExpenses(bucket!, sub ?? null);
    }
  });
  document.addEventListener('pointerdown', (event) => {
    if (shown && !barOf(event) && !closest(event, '#skc')) {
      hide();
    }
  });
  document.addEventListener('keydown', onKey);
  onLockScreen(hide);
}

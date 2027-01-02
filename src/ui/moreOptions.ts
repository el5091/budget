/* What a form in the Add window keeps out of the way: closed, one line says what will be saved; "More options" and
   "Change" show the boxes. Closing them never hides a value: the line names everything that is not as usual. */
import { FORMS_WITH_OPTIONS, keepOptionsOpen, keepsOptionsOpen } from '../app/deviceSettings.ts';
import type { FormWithOptions } from '../app/deviceSettings.ts';
import { $, $$, closest, esc } from '../lib/dom.ts';
import { addDays, longDate } from '../lib/dates.ts';
import { settleAll } from '../lib/numberBox.ts';
import type { IsoDate } from '../model/types.ts';
import { clock } from '../state/clock.ts';

const area = (form: FormWithOptions) => $(`#f-${form} .opts`);

export const hasOptionsOpen = (form: FormWithOptions) => !area(form).hidden;
/** Shows or hides them. They stay open over a sum that cannot be worked out; returns what is wrong then. */
export function showOptions(form: FormWithOptions, isOpen: boolean): string {
  const options = area(form);
  const problem = isOpen || options.hidden ? '' : settleAll(options);
  options.hidden = !isOpen && !problem;
  $(`#f-${form} .smy`).hidden = !options.hidden;
  const button = $(`#f-${form} [data-opt]`);
  button.setAttribute('aria-expanded', String(!options.hidden));
  button.textContent = options.hidden ? 'More options' : 'Fewer options';
  $(`#f-${form} .optl p`).hidden = !options.hidden;
  options.dispatchEvent(new Event('toggle'));
  return problem;
}
/** As the person left them the last time they chose. */
export function restoreOptions() {
  for (const form of FORMS_WITH_OPTIONS) {
    showOptions(form, keepsOptionsOpen(form));
  }
}
export const onOptionsToggle = (form: FormWithOptions, draw: () => void) =>
  area(form).addEventListener('toggle', draw);

export const dayName = (date: IsoDate) =>
  date === clock.today ? 'Today' : date === addDays(clock.today, -1) ? 'Yesterday' : longDate(date);

/** The line: what it counts as, then the rest. */
export function drawSummary(form: FormWithOptions, main: string, rest: (string | false | undefined)[]) {
  $(`#f-${form} .smy b`).innerHTML = esc(main);
  $(`#f-${form} .smy span`).textContent = rest.filter(Boolean).join(' · ');
}
export function clearSummaries() {
  for (const form of FORMS_WITH_OPTIONS) {
    drawSummary(form, '', []);
  }
}

export function initMoreOptions() {
  $('#add').addEventListener('click', (event) => {
    const change = closest(event, '[data-chg]');
    const button = change ?? closest(event, '[data-opt]');
    if (!button) {
      return;
    }
    const form = (button.dataset.chg ?? button.dataset.opt) as FormWithOptions;
    const isOpening = !hasOptionsOpen(form);
    $('#add-e').textContent = showOptions(form, isOpening);
    if (!change) {
      keepOptionsOpen(form, hasOptionsOpen(form));
    }
    if (isOpening) {
      const first = $$(`#f-${form} .opts :is(select, input)`).find((box) => box.getClientRects().length);
      first?.focus();
    }
  });
}

/** The element, or null if the page does not have it right now. */
export const find = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector);

/** An element that must be there. */
export function $<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`Missing element: ${selector}`);
  }
  return element;
}
export const $input = (selector: string) => $<HTMLInputElement>(selector);
export const $select = (selector: string) => $<HTMLSelectElement>(selector);
export const $button = (selector: string) => $<HTMLButtonElement>(selector);
export const $dialog = (selector: string) => $<HTMLDialogElement>(selector);
export const $$ = <T extends Element = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
];

/** The closest matching ancestor of whatever an event hit. */
export const closest = <T extends Element = HTMLElement>(event: Event, selector: string) =>
  event.target instanceof Element ? event.target.closest<T>(selector) : null;

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
/** Makes text safe inside HTML. Everything a person typed must go through this. */
export const esc = (text: unknown) => String(text ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]!);

const lastHtml = new WeakMap<Element, string>();
/** Sets the HTML only if it changed, so redrawing does not disturb focus or open lists. Tells whether it did. */
export function setHtml(element: Element, html: string): boolean {
  if (lastHtml.get(element) === html) {
    return false;
  }
  lastHtml.set(element, html);
  element.innerHTML = html;
  return true;
}

const PAUSE_MS = 400;
/** Keeps the second tap of a double tap from answering what just took the place of the first. */
export function pauseButtons(area: Element) {
  const buttons = [...area.querySelectorAll('button')].filter((b) => !b.disabled);
  const set = (disabled: boolean) => buttons.forEach((b) => (b.disabled = disabled));
  set(true);
  setTimeout(set, PAUSE_MS, false);
}

export interface Named {
  id: string;
  name: string;
  icon?: string;
}
/** The icon is drawn by our own list (`picker.ts`); the option's text stays the name alone. */
export const optionHtml = (value: string, label: string, selected = false, icon?: string) =>
  `<option value="${esc(value)}"${selected ? ' selected' : ''}${icon ? ` data-icon="${esc(icon)}"` : ''}>${esc(label)}</option>`;
export const accountOptions = (accounts: Named[], selectedId?: string) =>
  accounts.map((a) => optionHtml(a.id, a.name, a.id === selectedId, a.icon)).join('');

/* Older browsers have no popovers: the element then simply shows in the page. */
const hasPopover = () => 'showPopover' in HTMLElement.prototype;
export function showPopover(element: HTMLElement) {
  if (hasPopover() && !element.matches(':popover-open')) {
    element.showPopover();
  }
}
export function hidePopover(element: HTMLElement) {
  if (hasPopover() && element.matches(':popover-open')) {
    element.hidePopover();
  }
}

/** Marks one button of a group as the chosen one. */
export function pressOnly(buttons: Element[], chosen: Element) {
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button === chosen));
  }
}

/** A button that needs a second tap: the first one changes its text for a few seconds. */
export function confirmTwice(
  button: HTMLButtonElement,
  { ask, ms = 4000 }: { ask: () => string; ms?: number },
  action: () => void | Promise<void>,
) {
  const label = button.textContent;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reset = () => {
    clearTimeout(timer);
    timer = undefined;
    button.textContent = label;
  };
  button.addEventListener('click', () => {
    if (timer === undefined) {
      button.textContent = ask();
      timer = setTimeout(reset, ms);
      return;
    }
    reset();
    void action();
  });
  return reset;
}

/* Number boxes are <input data-num="2">: text boxes that also take a sum, rounded to that many decimals. */
import { calculate } from './arithmetic.ts';
import { esc } from './dom.ts';

export const NUMBER_BOX = 'input[data-num]';
export const MONEY_DIGITS = 2;
export const PRECISE_DIGITS = 6;

export const numberAttributes = (digits = MONEY_DIGITS) =>
  `data-num="${digits}" inputmode="decimal" autocomplete="off"`;
export const numberBox = (
  id: string,
  { value = '', placeholder = '', digits = MONEY_DIGITS, more = '' } = {},
) =>
  `<input id="${id}" ${numberAttributes(digits)} placeholder="${esc(placeholder)}" value="${esc(value)}" ${more}>`;

/** 522.6 dollars is written 522.60; whole dollars stay short. */
export const withCents = (value: string) => (/^-?\d+\.\d$/.test(value) ? `${value}0` : value);

export const roundedAnswer = (box: HTMLInputElement) => {
  const answer = calculate(box.value);
  return answer === null ? null : Number(answer.toFixed(Number(box.dataset.num)));
};

/** Replaces a sum with its answer. False if there is something in the box that is not a sum. */
export function settle(box: HTMLInputElement) {
  const isEmpty = !box.value.trim();
  const answer = roundedAnswer(box);
  const isFine = isEmpty || answer !== null;
  box.toggleAttribute('aria-invalid', !isFine);
  if (answer !== null && Number(box.value) !== answer) {
    box.value = String(answer);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return isFine;
}

/** Works out every box in a form. Returns what to tell the person if one cannot be read, or ''. */
export function settleAll(form: ParentNode) {
  for (const box of form.querySelectorAll<HTMLInputElement>(NUMBER_BOX)) {
    if (!box.closest('[hidden]') && !settle(box)) {
      box.focus();
      return `Can’t work out “${box.value.trim()}”. Use numbers with + − × ÷.`;
    }
  }
  return '';
}

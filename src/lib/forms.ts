import { $, $input } from './dom.ts';
import { settleAll } from './numberBox.ts';
import { toNumber } from './numbers.ts';

export const textOf = (selector: string) => $input(selector).value.trim();
export const numberOf = (selector: string) => toNumber($input(selector).value);
export function clearInputs(...selectors: string[]) {
  for (const selector of selectors) {
    $input(selector).value = '';
  }
}

const LONGEST_TEXT = 2000;
/** Far more than a name or note needs, and little enough that every entry fits what the server takes. */
export function limitTextLength() {
  document.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLInputElement && target.maxLength < 0) {
      target.maxLength = LONGEST_TEXT;
    }
  });
}

/** Runs `action` instead of sending the form anywhere. Our own messages replace the browser's. */
export function onSubmit(
  selector: string,
  action: () => unknown,
  showProblem: (text: string) => void = () => {},
) {
  const form = $<HTMLFormElement>(selector);
  form.noValidate = true;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const problem = settleAll(form);
    showProblem(problem);
    if (!problem) {
      void action();
    }
  });
}

/** Disables a button and shows progress on it while something runs. */
export async function whileBusy(button: HTMLButtonElement, progress: string, action: () => Promise<void>) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = progress;
  try {
    await action();
  } finally {
    button.disabled = false;
    if (button.textContent === progress) {
      button.textContent = label;
    }
  }
}

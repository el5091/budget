/* Report a problem. The app sends nothing: it puts a text together that the person reads, then copies or posts. The only
   thing added to what they type is about the app and the browser, never about their budget. */
import { copyText } from '../lib/copyText.ts';
import { $, $dialog, $input } from '../lib/dom.ts';
import { clearInputs } from '../lib/forms.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';

/** Filled in by the build. */
declare const APP_VERSION: string;

const NEW_ISSUE = 'https://github.com/el5091/budget/issues/new';
const TITLE_LENGTH = 70;

/** The one on screen: what was chosen in My account, else the device's. */
const theme = () =>
  document.documentElement.dataset.theme ??
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const aboutApp = () =>
  [
    `Version: ${APP_VERSION}`,
    `Browser: ${navigator.userAgent}`,
    `Screen: ${innerWidth} × ${innerHeight}, ${theme()}`,
    `Online: ${navigator.onLine ? 'yes' : 'no'}`,
  ].join('\n');

/** What was typed with the facts below it, or nothing when it is still empty. */
function report() {
  const typed = $input('#rp-m').value.trim();
  $('#rp-e').textContent = typed ? '' : 'Say what went wrong first.';
  return typed && { title: typed.split('\n')[0]!.slice(0, TITLE_LENGTH), body: `${typed}\n\n${aboutApp()}` };
}
async function copy() {
  const text = report();
  if (!text) {
    return;
  }
  const isCopied = await copyText(text.body);
  if (isCopied) {
    $dialog('#rp').close();
  }
  toast(isCopied ? 'Copied. Paste it into a message' : 'This browser did not allow copying');
}
function post() {
  const text = report();
  if (text) {
    window.open(`${NEW_ISSUE}?${new URLSearchParams(text).toString()}`, '_blank', 'noopener,noreferrer');
  }
}
function clear() {
  clearInputs('#rp-m');
  $('#rp-e').textContent = '';
}

export function initReport() {
  $('#me-rp').addEventListener('click', () => {
    $('#rp-i').textContent = aboutApp();
    $dialog('#rp').showModal();
  });
  $('#me-gd').addEventListener('click', () => window.open('guide.html', '_blank', 'noopener'));
  $('#rp-cp').addEventListener('click', copy);
  $('#rp-gh').addEventListener('click', post);
  $('#rp-x').addEventListener('click', () => $dialog('#rp').close());
  $dialog('#rp').addEventListener('close', clear);
  onLockScreen(clear);
}

import { $ } from '../lib/dom.ts';
import { clock } from '../state/clock.ts';
import { session } from '../state/session.ts';
import { saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { showCurrentView } from './router.ts';

/* tour — points at the real buttons, one at a time */
export const TOUR_STEPS = [
  [
    '#k-nw',
    'Your whole picture',
    'Everything you own minus what you owe. It moves on its own as you log things.',
  ],
  [
    '#nv-add',
    'Log it here',
    'Expenses, paychecks, money you lent and new accounts. Bills can repeat, so you only enter them once.',
  ],
  ['[data-go=activity]', 'See and fix entries', 'Every expense and paycheck. Tap one to edit it.'],
  ['[data-go=plan]', 'Stay on target', 'How much is left in each bucket this month, and your trends.'],
  ['#meb', 'Your account', 'Backups, auto-lock and your passphrase. Save a backup once a month.'],
];

export let tourStep = 0;

export function startTour() {
  location.hash = '#/overview';
  showCurrentView();
  tourStep = 0;
  if (!$('#tour').open) $('#tour').showModal();
  drawTour();
}

export function drawTour() {
  const [s, h, t] = TOUR_STEPS[tourStep];
  if (tourStep === 0) $(s).scrollIntoView({ block: 'center' });
  const r = $(s).getBoundingClientRect(),
    c = $('#tour-c'),
    sp = $('#tour-s'),
    g = 6,
    W = innerWidth,
    H = innerHeight;
  $('#tour-h').textContent = h;
  $('#tour-t').textContent = t;
  $('#tour-n').textContent = `${tourStep + 1} of ${TOUR_STEPS.length}`;
  $('#tour-go').textContent = tourStep === TOUR_STEPS.length - 1 ? 'Done' : 'Next';
  $('#tour-bk').hidden = !tourStep;
  Object.assign(sp.style, {
    left: r.left - g + 'px',
    top: r.top - g + 'px',
    width: r.width + 2 * g + 'px',
    height: r.height + 2 * g + 'px',
  });
  const cw = c.offsetWidth,
    ch = c.offsetHeight,
    below = r.top + r.height / 2 < H / 2;
  c.style.left = Math.max(12, Math.min(W - cw - 12, r.left + r.width / 2 - cw / 2)) + 'px';
  c.style.top = Math.max(12, Math.min(H - ch - 12, below ? r.bottom + 18 : r.top - ch - 18)) + 'px';
}

export function initTour() {
  $('#tour-go').onclick = () => {
    if (tourStep === TOUR_STEPS.length - 1) return $('#tour').close();
    tourStep++;
    drawTour();
  };
  $('#tour-bk').onclick = () => {
    tourStep--;
    drawTour();
  };
  $('#tour-x').onclick = () => $('#tour').close();
  $('#tour').addEventListener('close', () => {
    if (session.key && !setupProgress().tour) saveSetupProgress({ tour: clock.today });
  });
  addEventListener('resize', () => {
    if ($('#tour').open) drawTour();
  });
}

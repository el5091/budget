/* The quick tour: points at the real buttons, one at a time. */
import { $, $dialog } from '../lib/dom.ts';
import { clamp } from '../lib/numbers.ts';
import { clock } from '../state/clock.ts';
import { session } from '../state/session.ts';
import { saveSetupProgress, setupProgress } from '../state/setupProgress.ts';
import { goTo, showCurrentView } from './router.ts';

interface Step {
  target: string;
  title: string;
  text: string;
}
const STEPS: Step[] = [
  {
    target: '#k-nw',
    title: 'Your whole picture',
    text: 'Everything you own minus what you owe. It moves on its own as you log things.',
  },
  {
    target: '#nv-add',
    title: 'Log it here',
    text: 'Expenses, paychecks, other money in, transfers, money you lent and new accounts. Bills can repeat, so you only enter them once.',
  },
  {
    target: '[data-go=activity]',
    title: 'See and fix entries',
    text: 'Every expense and paycheck. Tap one to edit it.',
  },
  {
    target: '[data-go=plan]',
    title: 'Stay on target',
    text: 'How much is left in each bucket this month, and your trends.',
  },
  {
    target: '#meb',
    title: 'Your account',
    text: 'Backups, auto-lock and your passphrase. Save a backup once a month.',
  },
];
/** Instead of the first step, for someone who took net worth off their dashboard. */
const OWN_DASHBOARD: Step = {
  target: '#dash > .dc:not([hidden]),#de-go',
  title: 'Your dashboard',
  text: 'The cards you chose. They move on their own as you log things. Edit them at the end of this page.',
};
const HALO = 6;
const EDGE = 12;
const GAP = 18;

let current = 0;

export function startTour() {
  goTo('overview');
  showCurrentView();
  current = 0;
  if (!$dialog('#tour').open) {
    $dialog('#tour').showModal();
  }
  draw();
}

function draw() {
  const step = STEPS[current]!;
  const isThere = $(step.target).getClientRects().length > 0;
  const { target, title, text } = isThere || current > 0 ? step : OWN_DASHBOARD;
  const element = $(target);
  if (current === 0) {
    element.scrollIntoView({ block: 'center' });
  }
  $('#tour-h').textContent = title;
  $('#tour-t').textContent = text;
  $('#tour-n').textContent = `${current + 1} of ${STEPS.length}`;
  $('#tour-go').textContent = current === STEPS.length - 1 ? 'Done' : 'Next';
  $('#tour-bk').hidden = current === 0;

  const box = element.getBoundingClientRect();
  Object.assign($('#tour-s').style, {
    left: `${box.left - HALO}px`,
    top: `${box.top - HALO}px`,
    width: `${box.width + 2 * HALO}px`,
    height: `${box.height + 2 * HALO}px`,
  });
  const card = $('#tour-c');
  const { offsetWidth: width, offsetHeight: height } = card;
  const fits = (position: number, size: number, room: number) =>
    `${clamp(position, EDGE, Math.max(EDGE, room - size - EDGE))}px`;
  const isUpperHalf = box.top + box.height / 2 < innerHeight / 2;
  card.style.left = fits(box.left + box.width / 2 - width / 2, width, innerWidth);
  card.style.top = fits(isUpperHalf ? box.bottom + GAP : box.top - height - GAP, height, innerHeight);
}

function move(step: number) {
  if (current + step >= STEPS.length) {
    $dialog('#tour').close();
    return;
  }
  current += step;
  draw();
}

export function initTour() {
  $('#tour-go').addEventListener('click', () => move(1));
  $('#tour-bk').addEventListener('click', () => move(-1));
  $('#tour-x').addEventListener('click', () => $dialog('#tour').close());
  $('#tour').addEventListener('close', () => {
    if (session.key && !setupProgress().tour) {
      void saveSetupProgress({ tour: clock.today });
    }
  });
  addEventListener('resize', () => {
    if ($dialog('#tour').open) {
      draw();
    }
  });
}

/* The weekly check-in: how last week went, what needs an answer, and whether the balances are still right. */
import { countWaiting } from '../app/repeating.ts';
import { shortDate } from '../lib/dates.ts';
import { $, $$, $dialog, closest, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, plural } from '../lib/format.ts';
import { isLiability } from '../model/accountTypes.ts';
import { alerts } from '../model/alerts.ts';
import { balanceToday } from '../model/balances.ts';
import type { CheckIn } from '../model/types.ts';
import { lastWeek, reviewWeek } from '../model/week.ts';
import type { Week, WeekReview } from '../model/week.ts';
import { isLoaded, records, saveRecord } from '../state/records.ts';
import { session } from '../state/session.ts';
import { alertText } from './alerts.ts';
import { refTo } from './entryRow.ts';
import { onLockScreen } from './lockScreen.ts';
import { toast } from './toast.ts';
import { totalText } from './upcoming.ts';

const CHECK_IN_ID = 'checkin';
const checkIn = () => (records.cfg.find((c) => c.id === CHECK_IN_ID) ?? { id: CHECK_IN_ID }) as CheckIn;
const saveCheckIn = (change: Partial<CheckIn>) => saveRecord('cfg', { ...checkIn(), ...change });

const nameOf = ({ from, to }: Week) => `${shortDate(from)} – ${shortDate(to)}`;

/** Once a week is over and something was logged by then, until it is looked at or skipped. */
function isWaiting() {
  const { off, done = '' } = checkIn();
  const { to } = lastWeek();
  return !!session.key && isLoaded() && !off && done < to && records.exp.some((e) => e.date <= to);
}

function comparedText({ everyday, usual }: WeekReview) {
  if (usual === null) {
    return 'on everyday spending. In a few weeks this will compare with your usual week.';
  }
  const difference = Math.round(everyday - usual);
  const compared = difference
    ? `${moneyWhole(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than your usual week`
    : 'the same as your usual week';
  return `on everyday spending, ${compared}.`;
}
function alsoText({ bills, saved }: WeekReview) {
  const parts = [
    bills && `${money(bills)} in repeating bills`,
    saved > 0 && `${money(saved)} saved or invested`,
  ];
  const text = parts.filter(Boolean).join(' and ');
  return text && `Plus ${text}.`;
}
function noticesOf({ higher }: WeekReview) {
  const waiting = countWaiting('exp') + countWaiting('pay');
  return [
    ...(waiting
      ? [`${waiting} ${plural(waiting, 'amount')} to enter on Overview: bills or money in that varies.`]
      : []),
    ...alerts().map(alertText),
    ...higher.map((b) => `${b.name} was ${money(b.amount)}. It is usually about ${moneyWhole(b.usual)}.`),
  ];
}
const nextText = ({ next }: WeekReview) =>
  next.count ? `${next.count} ${plural(next.count, 'bill')}, ${totalText(next)}.` : 'No bills.';

function reviewHtml(week: Week) {
  const review = reviewWeek(week);
  const notices = noticesOf(review);
  const also = alsoText(review);
  const top = review.top.map(
    ({ name, amount }) => `<div><dt>${esc(name)}</dt><dd class="num">${money(amount)}</dd></div>`,
  );
  // an investment account follows the market, so there is nothing to compare each week
  const accounts = records.acct.filter((a) => a.type !== 'invest');
  const balances = accounts.map(
    (a) =>
      `<button type="button" data-ed="${refTo('acct', a)}"><span>${esc(a.name)}${isLiability(a) ? ' <small>owed</small>' : ''}</span><span class="num">${money(balanceToday(a))}</span></button>`,
  );
  return `<p><span class="num big">${moneyWhole(review.everyday)}</span> ${comparedText(review)}${also ? ` ${also}` : ''}</p>
    ${top.length ? `<h3>Most went to</h3><dl>${top.join('')}</dl>` : ''}
    <h3>Worth a look</h3>${notices.length ? `<ul>${notices.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="mute">Nothing needs your attention.</p>'}
    <h3>The next 7 days</h3><p>${nextText(review)}</p>
    ${balances.length ? `<h3>Do these match your bank?</h3><p class="mute">Tap one to correct it.</p><div class="wkb">${balances.join('')}</div>` : ''}`;
}

export function drawWeekly() {
  const week = lastWeek();
  const isShown = isWaiting();
  $('#wkc').hidden = !isShown;
  $('#wkc-n').textContent = isShown
    ? `${nameOf(week)}: what you spent, what is next, and whether your balances are right.`
    : '';
  const { off } = checkIn();
  $('#me-wk').textContent = off
    ? 'Off. You can still look at last week here.'
    : 'Every Sunday, Overview offers a short look at the week before.';
  $('#me-wkt').textContent = off ? 'Turn on' : 'Turn off';
  if ($dialog('#wk').open) {
    drawReview();
  }
}
function drawReview() {
  const week = lastWeek();
  $('#wk-t').textContent = `Your week, ${nameOf(week)}`;
  setHtml($('#wk-l'), reviewHtml(week));
}
function clear() {
  setHtml($('#wk-l'), '');
  $('#wk-t').textContent = $('#wkc-n').textContent = '';
}

/** Saves that this week was dealt with, unless a later one already was. */
function finish() {
  const { to } = lastWeek();
  if ((checkIn().done ?? '') < to) {
    void saveCheckIn({ done: to });
  }
}

export function initWeekly() {
  document.addEventListener('click', (event) => {
    if (closest(event, '[data-week]')) {
      drawReview();
      $dialog('#wk').showModal();
      $dialog('#wk').scrollTop = 0;
    }
  });
  $('#wk-ok').addEventListener('click', () => {
    $dialog('#wk').close();
    finish();
  });
  $('#wkc-x').addEventListener('click', () => {
    const { done = '' } = checkIn();
    finish();
    toast('Skipped until next Sunday', () => saveCheckIn({ done }));
  });
  $('#me-wkt').addEventListener('click', () => {
    const off = !checkIn().off;
    void saveCheckIn({ off });
    toast(off ? 'Weekly check-in is off' : 'Weekly check-in is on');
  });
  // the list is drawn again after a correction, so put the keyboard back where it was
  let corrected: string | undefined;
  $('#wk-l').addEventListener('click', (event) => {
    corrected = closest(event, '[data-ed]')?.dataset.ed;
  });
  $dialog('#ed').addEventListener('close', () => {
    if ($dialog('#wk').open) {
      [...$$('#wk-l [data-ed]')].find((b) => b.dataset.ed === corrected)?.focus();
    }
  });
  $dialog('#wk').addEventListener('close', () => setHtml($('#wk-l'), ''));
  onLockScreen(clear);
}

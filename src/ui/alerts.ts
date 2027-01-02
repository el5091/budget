/* Warnings on Overview, each a tap away from where to do something about it. */
import { shortDate } from '../lib/dates.ts';
import { $, closest, esc, setHtml } from '../lib/dom.ts';
import { money, moneyWhole, plural } from '../lib/format.ts';
import { alerts } from '../model/alerts.ts';
import type { Alert } from '../model/alerts.ts';
import { categoryInfo } from '../model/buckets.ts';
import { isCurrentViewed, periodWord } from '../model/period.ts';
import { showPart } from './parts.ts';
import { goTo } from './router.ts';
import { showUpcoming } from './upcoming.ts';

export function alertText(alert: Alert) {
  const about = alert.isGuess ? 'about ' : '';
  if (alert.kind === 'short') {
    return `${alert.account} runs short on ${shortDate(alert.on)}. It needs ${about}${money(alert.needs)} more.`;
  }
  const { name } = categoryInfo(alert.bucket);
  if (alert.kind === 'over') {
    const by = moneyWhole(alert.by);
    return alert.later
      ? `${name} will go ${about}${by} over plan once this ${periodWord()}’s bills are paid.`
      : `${name} is ${by} over plan this ${periodWord()}.`;
  }
  const left = moneyWhole(Math.floor(alert.left));
  return `${about ? `About ${left}` : left} left in ${name} for ${alert.days} more ${plural(alert.days, 'day')}.`;
}

export function drawAlerts() {
  const list = isCurrentViewed() ? alerts() : [];
  $('#al-l').hidden = !list.length;
  setHtml(
    $('#al-l'),
    list
      .map(
        (alert) =>
          `<button type="button" data-al="${alert.kind}"><span>${esc(alertText(alert))}</span><span class="lk">${alert.kind === 'short' ? 'See bills' : 'See plan'}</span></button>`,
      )
      .join(''),
  );
}

export function initAlerts() {
  $('#al-l').addEventListener('click', (event) => {
    const button = closest(event, '[data-al]');
    if (button?.dataset.al === 'short') {
      showUpcoming();
    } else if (button) {
      showPart('month');
      goTo('plan');
    }
  });
}

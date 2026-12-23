import { shortDate } from '../lib/dates.ts';
import { $, esc, setHtml } from '../lib/dom.ts';
import { money } from '../lib/format.ts';
import { accountName } from '../model/balances.ts';
import { BUCKETS, CATEGORY_BY_KEY } from '../model/buckets.ts';
import { paycheckAccountNames } from '../model/paychecks.ts';
import { FREQUENCIES, nextDate, paydayFor } from '../model/schedule.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';

export function drawRepeating() {
  setHtml(
    $('#recl'),
    !records.rec.length
      ? '<p class="mute">Nothing repeats yet. When you add an expense or paycheck, choose how often under Repeats.</p>'
      : [...records.rec]
          .sort((a, b) => String(nextDate(a)).localeCompare(String(nextDate(b))))
          .map((r) => {
            const t = r.t || {},
              nx = paydayFor(r, nextDate(r)),
              amt = r.kind === 'pay' ? t.net : t.amt;
            return `<div class="rrow${r.active === false ? ' off' : ''}" data-ed="rec:${esc(r.id)}"><b>${esc(r.kind === 'pay' ? t.src || 'Paycheck' : t.desc)}</b><span class="num" style="font-size:22px">${r.vary ? 'Varies' : (r.kind === 'pay' ? '+' : '') + money(amt)}</span><button data-tog="${esc(r.id)}">${r.active === false ? 'Resume' : 'Pause'}</button>
  <span class="m mute">${esc(FREQUENCIES[r.freq] || '')} · ${r.active === false ? 'paused' : nx ? (r.vary && nx <= clock.today ? 'waiting on Overview' : 'next ' + shortDate(nx)) : ''} · ${r.kind === 'pay' ? 'paycheck' : esc((CATEGORY_BY_KEY[t.cat] || BUCKETS[0]).n)}${t.from ? ' · from ' + esc(accountName(t.from)) : ''}${paycheckAccountNames(t) ? ' · to ' + esc(paycheckAccountNames(t)) : ''}</span></div>`;
          })
          .join(''),
  );
}

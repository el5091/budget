/* What Overview offers, one at a time and under the numbers: nothing here has to be answered. Putting one away or
   finishing it brings up the next on another day. */
import { readLocalJson, writeLocal } from '../lib/deviceStorage.ts';
import { $ } from '../lib/dom.ts';
import { clock } from '../state/clock.ts';
import type { IsoDate } from '../model/types.ts';
import { isLoaded } from '../state/records.ts';
import { session, userId } from '../state/session.ts';
import { hasNoData } from '../state/setupProgress.ts';
import { drawChecklist, isStarting } from './checklist.ts';
import { drawPeriodOffer } from './period.ts';
import { drawWeekly } from './weekly.ts';
import { drawYearReview } from './yearReview.ts';

/** The offer dealt with today; until tomorrow nothing else is offered. */
interface Rest {
  day: IsoDate;
  offer: string;
}
const restName = () => `bt-offer:${userId()}`;
/** The one on screen, to notice when it is gone. */
let shown: string | undefined;

/** Each says itself whether it has something to offer; here all but one are hidden again. What gets a budget going
    comes first. A recovery key and a backup come last, or someone who leaves those for later never saw the rest. */
export function drawOffers() {
  drawWeekly();
  drawYearReview();
  drawPeriodOffer();
  drawChecklist();
  if (!session.key || !isLoaded()) {
    shown = undefined;
    return;
  }
  const others = ['#yrc', '#wkc', '#prc'];
  const order = isStarting() ? ['#chk', ...others] : [...others, '#chk'];
  const waiting = order.filter((id) => !$(id).hidden);
  if (shown && !waiting.includes(shown)) {
    writeLocal(restName(), JSON.stringify({ day: clock.today, offer: shown } satisfies Rest));
  }
  const rest = readLocalJson<Rest>(restName());
  const isResting = rest?.day === clock.today && !hasNoData();
  // what was put away comes back when that is undone
  shown = waiting.find((id) => !isResting || id === rest.offer);
  for (const id of waiting) {
    $(id).hidden = id !== shown;
  }
}

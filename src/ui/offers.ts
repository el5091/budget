/* What Overview offers, one at a time and under the numbers: nothing here has to be answered. Putting one away or
   finishing it brings up the next on another day. */
import { isRecoveryKeyDue } from '../app/recoveryDue.ts';
import { offerRest, saveOfferRest } from '../app/deviceSettings.ts';
import { $ } from '../lib/dom.ts';
import { clock } from '../state/clock.ts';
import { isLoaded } from '../state/records.ts';
import { session } from '../state/session.ts';
import { hasNoData } from '../state/setupProgress.ts';
import { drawChecklist, isStarting } from './checklist.ts';
import { drawPeriodOffer } from './period.ts';
import { drawWeekly } from './weekly.ts';
import { drawYearReview } from './yearReview.ts';

/** The one on screen, to notice when it is gone. */
let shown: string | undefined;

/** Each says itself whether it has something to offer; here all but one are hidden again. What gets a budget going
    comes first. A backup comes last, or someone who leaves it for later never saw the rest. A recovery key that is due
    goes before everything, and stays until there is one. */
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
  const isKeyDue = isRecoveryKeyDue();
  const order = isKeyDue || isStarting() ? ['#chk', ...others] : [...others, '#chk'];
  const waiting = order.filter((id) => !$(id).hidden);
  if (shown && !waiting.includes(shown)) {
    saveOfferRest({ day: clock.today, offer: shown });
  }
  const rest = offerRest();
  const isResting = rest?.day === clock.today && !hasNoData();
  // what was put away comes back when that is undone
  shown = isKeyDue ? '#chk' : waiting.find((id) => !isResting || id === rest.offer);
  for (const id of waiting) {
    $(id).hidden = id !== shown;
  }
}

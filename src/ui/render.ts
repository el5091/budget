import { logRepeating } from '../app/repeating.ts';
import { refreshPrices, saveDailySnapshot } from '../app/prices.ts';
import { $ } from '../lib/dom.ts';
import { plural } from '../lib/format.ts';
import { viewedStats } from '../model/balances.ts';
import { refreshClock } from '../state/clock.ts';
import { isLoaded, records, unreadableCount } from '../state/records.ts';
import { session } from '../state/session.ts';
import { drawAccounts } from './accounts.ts';
import { drawExpenses, drawPaychecks } from './activity.ts';
import { drawAddForms, followNewDay } from './addForms.ts';
import { drawAddMoneyIn } from './addMoneyIn.ts';
import { drawAddTransfer } from './addTransfer.ts';
import { drawStockForm } from './addStock.ts';
import { drawAlerts } from './alerts.ts';
import { drawBackupStatus } from './backup.ts';
import { drawBillCard } from './billCard.ts';
import { drawBreakdown } from './breakdown.ts';
import { drawChecklist } from './checklist.ts';
import { drawDashSettings, drawOverviewCards } from './editDashboard.ts';
import { drawDeviceUnlock } from './deviceUnlock.ts';
import { drawGoals } from './goals.ts';
import { drawInvestments } from './investments.ts';
import { drawIous } from './iouList.ts';
import { drawIconSettings } from './iconPicker.ts';
import { drawLook } from './look.ts';
import { drawMoneyFlow } from './moneyFlow.ts';
import { drawOverview, drawSummary } from './overview.ts';
import { drawPaydayCard } from './paydayCard.ts';
import { drawPeriod } from './period.ts';
import { drawPlan } from './plan.ts';
import { drawRepeating } from './repeatingList.ts';
import { drawSortWords } from './sortWordSettings.ts';
import { drawRecovery } from './recovery.ts';
import { drawSafeToSpend } from './safeToSpend.ts';
import { drawSetAside } from './setAside.ts';
import { drawStock } from './stockPage.ts';
import { drawSubcategorySettings } from './subcategorySettings.ts';
import { drawTrends } from './trends.ts';
import { drawUpcoming } from './upcoming.ts';
import { drawWeekly } from './weekly.ts';
import { drawYearReview } from './yearReview.ts';

function drawUnreadableNotice() {
  const count = session.key ? unreadableCount() : 0;
  const [they, are] = [plural(count, 'It', 'They'), plural(count, 'is', 'are')];
  $('#bad').hidden = !count;
  $('#bad').textContent = count
    ? `${count} ${plural(count, 'entry', 'entries')} could not be read, so ${they.toLowerCase()} ${are} not counted. ${they} may be damaged, not saved by this app, or saved by a newer version of it: reload to update. Nothing was deleted. If something of yours is missing, restore a backup from My account.`
    : '';
}

/** Redraws everything from the current records. */
export function render() {
  if (refreshClock()) {
    followNewDay();
  }
  const stats = viewedStats();
  drawLook();
  drawIconSettings();
  drawUnreadableNotice();
  drawPeriod();
  drawSummary(stats);
  drawAccounts();
  drawAddForms();
  drawAddMoneyIn();
  drawAddTransfer();
  drawStockForm();
  drawMoneyFlow();
  drawPlan(stats);
  drawBreakdown();
  drawSetAside();
  drawGoals();
  drawTrends();
  drawExpenses();
  drawPaychecks(stats);
  drawIous();
  drawRepeating();
  drawPaydayCard();
  drawBillCard();
  drawInvestments();
  drawStock();
  drawOverview(stats);
  drawUpcoming();
  drawSafeToSpend();
  drawAlerts();
  drawWeekly();
  drawYearReview();
  drawChecklist();
  drawOverviewCards();
  drawDashSettings();
  drawBackupStatus();
  drawSortWords();
  drawSubcategorySettings();
  drawDeviceUnlock();
  drawRecovery();
  if (session.key && isLoaded()) {
    setTimeout(catchUp, 0);
  }
}

/** What the passing of time calls for: bills that came due, the day's closing value, new prices. */
function catchUp() {
  void logRepeating();
  if (records.hold.length) {
    saveDailySnapshot();
    void refreshPrices();
  }
}

/* Starts the app: connects each part to the page, then signs in or asks to. */
import { refreshPrices } from './app/prices.ts';
import { startApp } from './app/start.ts';
import { toIsoDate } from './lib/dates.ts';
import { $ } from './lib/dom.ts';
import { limitTextLength } from './lib/forms.ts';
import { clock } from './state/clock.ts';
import { onRecordsChange } from './state/records.ts';
import { initAccountSettings } from './ui/accountSettings.ts';
import { initActivity } from './ui/activity.ts';
import { initAddDialog } from './ui/addDialog.ts';
import { initAddForms } from './ui/addForms.ts';
import { initAddMoneyIn } from './ui/addMoneyIn.ts';
import { initAddTransfer } from './ui/addTransfer.ts';
import { initAddStock } from './ui/addStock.ts';
import { initAlerts } from './ui/alerts.ts';
import { initAutoLock } from './ui/autoLock.ts';
import { initBackup } from './ui/backup.ts';
import { initExportCsv } from './ui/exportCsv.ts';
import { initIouReminder } from './ui/iouReminder.ts';
import { initNewCategory } from './ui/newCategory.ts';
import { initBillCard } from './ui/billCard.ts';
import { initBreakdown } from './ui/breakdown.ts';
import { initCalculator } from './ui/calculator.ts';
import { initChangePassphrase } from './ui/changePassphrase.ts';
import { initChecklist } from './ui/checklist.ts';
import { initClearData } from './ui/clearData.ts';
import { initDashboard } from './ui/dashboard.ts';
import { initEditDashboard } from './ui/editDashboard.ts';
import { initDeviceUnlock } from './ui/deviceUnlock.ts';
import { initEditDialog } from './ui/editDialog.ts';
import { initGoals } from './ui/goals.ts';
import { initImportBank } from './ui/importBank.ts';
import { initImportBroker } from './ui/importBroker.ts';
import { drawInvestments, initInvestments } from './ui/investments.ts';
import { initLockScreen } from './ui/lockScreen.ts';
import { initIconPicker } from './ui/iconPicker.ts';
import { initLook } from './ui/look.ts';
import { initFlowCard } from './ui/flowCard.ts';
import { drawMoneyFlow } from './ui/moneyFlow.ts';
import { initPasswordStrength } from './ui/passwordStrength.ts';
import { initPasswordToggle } from './ui/passwordToggle.ts';
import { initPaycheckPlans } from './ui/paycheckPlans.ts';
import { initPaydayCard } from './ui/paydayCard.ts';
import { initQuestions } from './ui/questions.ts';
import { initPeriod } from './ui/period.ts';
import { initPicker } from './ui/picker.ts';
import { initPlan } from './ui/plan.ts';
import { initRecovery } from './ui/recovery.ts';
import { render } from './ui/render.ts';
import { initRouter, showCurrentView } from './ui/router.ts';
import { initRowActions } from './ui/rowActions.ts';
import { initSafeToSpend } from './ui/safeToSpend.ts';
import { initSampleData } from './ui/sampleData.ts';
import { initDividends } from './ui/dividends.ts';
import { initReport } from './ui/report.ts';
import { initSetAside } from './ui/setAside.ts';
import { initSetup } from './ui/setup.ts';
import { initSignIn } from './ui/signIn.ts';
import { initSortWords } from './ui/sortWordSettings.ts';
import { initSplitExpense } from './ui/splitExpense.ts';
import { initSplitEditor } from './ui/splitEditor.ts';
import { drawStock, initStockPage } from './ui/stockPage.ts';
import { initSubcategorySettings } from './ui/subcategorySettings.ts';
import { initStepper } from './ui/stepper.ts';
import { initToast } from './ui/toast.ts';
import { initTooltip } from './ui/tooltip.ts';
import { drawTrends, initTrends } from './ui/trends.ts';
import { initUpcoming } from './ui/upcoming.ts';
import { initWatchlists } from './ui/watchlists.ts';
import { initWeekly } from './ui/weekly.ts';
import { initWindows } from './ui/windows.ts';
import { initYearReview } from './ui/yearReview.ts';

const MINUTE_MS = 60_000;

// Order matters twice: auto-lock must see every tap first, and the picker and calculator come before the forms.
limitTextLength();
initPasswordToggle();
initPasswordStrength();
initAutoLock();
initLockScreen();
initSignIn();
initChangePassphrase();
initAccountSettings();
initDeviceUnlock();
initRecovery();
initBackup();
initExportCsv();
initNewCategory();
initIouReminder();
initWindows();
initPicker();
initCalculator();
initTooltip();
initToast();
initStepper();
initSplitEditor();
initSplitExpense();
initPaydayCard();
initBillCard();
initQuestions();
initPlan();
initPeriod(render);
initPaycheckPlans();
initBreakdown();
initSetAside();
initDividends();
initReport();
initGoals();
initTrends();
initUpcoming();
initAlerts();
initWeekly();
initYearReview();
initSafeToSpend();
initDashboard();
initEditDashboard();
initInvestments();
initStockPage();
initWatchlists();
initAddForms();
initAddMoneyIn();
initAddTransfer();
initAddStock();
initSetup();
initChecklist();
initRouter();
initAddDialog();
initEditDialog();
initImportBank();
initImportBroker();
initRowActions();
initActivity();
initFlowCard();
initSortWords();
initSubcategorySettings();
initLook();
initIconPicker();
initClearData();
initSampleData();

const redrawCharts = new ResizeObserver(() => {
  drawMoneyFlow();
  drawTrends();
  drawInvestments();
  drawStock();
});
for (const chart of ['#sk', '#tr-nw', '#iv-cw', '#st-cw']) {
  redrawCharts.observe($(chart));
}

onRecordsChange(render);
showCurrentView();
render();
void startApp();

setInterval(() => {
  if (toIsoDate(new Date()) === clock.today) {
    void refreshPrices();
  } else {
    render();
  }
}, MINUTE_MS);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // works without it, just not offline
  });
}

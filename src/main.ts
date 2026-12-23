import { refreshPrices } from './app/prices.ts';
import { startApp } from './app/start.ts';
import { $ } from './lib/dom.ts';
import { initValidate } from './model/validate.ts';
import { initAutoLock } from './security/autoLock.ts';
import { clock } from './state/clock.ts';
import { initActivity } from './ui/activity.ts';
import { initAddDialog } from './ui/addDialog.ts';
import { initAddForms } from './ui/addForms.ts';
import { initAddStock } from './ui/addStock.ts';
import { initBackup } from './ui/backup.ts';
import { initChangePassphrase } from './ui/changePassphrase.ts';
import { initChecklist } from './ui/checklist.ts';
import { initClearData } from './ui/clearData.ts';
import { initEditDialog } from './ui/editDialog.ts';
import { drawInvestments, initInvestments } from './ui/investments.ts';
import { initLockScreen } from './ui/lockScreen.ts';
import { drawMoneyFlow } from './ui/moneyFlow.ts';
import { initPasswordStrength } from './ui/passwordStrength.ts';
import { initPasswordToggle } from './ui/passwordToggle.ts';
import { initPicker } from './ui/picker.ts';
import { initPlan } from './ui/plan.ts';
import { refreshClock, render } from './ui/render.ts';
import { initRouter } from './ui/router.ts';
import { initRowActions } from './ui/rowActions.ts';
import { initSampleData } from './ui/sampleData.ts';
import { initSetup } from './ui/setup.ts';
import { initSignIn } from './ui/signIn.ts';
import { initSplitEditor } from './ui/splitEditor.ts';
import { initStepper } from './ui/stepper.ts';
import { initTooltip } from './ui/tooltip.ts';
import { initTour } from './ui/tour.ts';
import { drawTrends, initTrends } from './ui/trends.ts';

export const resizeObserver = new ResizeObserver(() => {
  drawMoneyFlow();
  drawTrends();
  drawInvestments();
});

initValidate();
initPasswordToggle();
initPasswordStrength();
initAutoLock();
initLockScreen();
initSignIn();
initChangePassphrase();
initBackup();
initPicker();
initTooltip();
initStepper();
initSplitEditor();
initPlan();
initTrends();
initInvestments();
initAddStock();
initSetup();
initChecklist();
initTour();
initRouter();
initAddDialog();
initAddForms();
initEditDialog();
initRowActions();
initActivity();
initClearData();
initSampleData();
for (const f of document.querySelectorAll('form.frm,#lk-f,#au-f')) {
  const h = f.onsubmit;
  if (!h) continue;
  const run = () => h({ preventDefault() {} });
  f.onsubmit = (e) => e.preventDefault();
  const b = f.querySelector('button[type=submit],button:not([type])');
  if (b) {
    b.type = 'button';
    b.addEventListener('click', run);
  }
  f.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
      e.preventDefault();
      run();
    }
  });
}
resizeObserver.observe($('#sk'));
resizeObserver.observe($('#tr-nw'));
resizeObserver.observe($('#iv-cw'));
if ('serviceWorker' in navigator && location.protocol !== 'file:')
  navigator.serviceWorker.register('sw.js').catch(() => {});
startApp();
setInterval(() => {
  const t = clock.today;
  refreshClock();
  if (t !== clock.today) render();
  else refreshPrices();
}, 60000);

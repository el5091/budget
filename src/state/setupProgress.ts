import { records, saveRecord } from './records.ts';

export const saveSetupProgress = (p) =>
  saveRecord('cfg', { ...(records.cfg.find((x) => x.id === 'setup') || {}), ...p, id: 'setup' });

/* first-time setup — balances, paycheck, targets. Nothing is saved until the end; locking discards the draft. */
export const setupProgress = () => records.cfg.find((x) => x.id === 'setup') || {};

export const hasNoData = () =>
  !records.acct.length &&
  !records.pay.length &&
  !records.exp.length &&
  !records.rec.length &&
  !records.owed.length;

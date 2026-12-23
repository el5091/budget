import type { SetupProgress } from '../model/types.ts';
import { records, saveRecord } from './records.ts';

export const SETUP_ID = 'setup';

export const setupProgress = () => (records.cfg.find((c) => c.id === SETUP_ID) ?? {}) as SetupProgress;
export const saveSetupProgress = (progress: SetupProgress) =>
  saveRecord('cfg', { ...setupProgress(), ...progress, id: SETUP_ID });

export const hasNoData = () =>
  !records.acct.length &&
  !records.pay.length &&
  !records.exp.length &&
  !records.rec.length &&
  !records.owed.length;

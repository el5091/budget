/* When to ask a new person for a recovery key: once there is something to lose. It is worked out from the entries each
   time, so no reload, "not now" or other device can lose the question. */
import { addDays } from '../lib/dates.ts';
import { clock } from '../state/clock.ts';
import { records } from '../state/records.ts';
import { hasNoData, setupProgress } from '../state/setupProgress.ts';
import { isRecoveryKeyKnown, recoveryKeyDate } from './recovery.ts';

const ENTRIES = 5;
const DAYS = 3;

export const entryCount = () => records.exp.length + records.pay.length + records.owed.length;

/** From then on, until there is a key. Never for accounts from before the two questions. */
export function isRecoveryKeyDue() {
  const { since, sample = 0 } = setupProgress();
  if (!since || hasNoData() || !isRecoveryKeyKnown() || recoveryKeyDate()) {
    return false;
  }
  return entryCount() - sample >= ENTRIES || clock.today >= addDays(since, DAYS);
}

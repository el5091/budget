/* Money that comes in without being pay: interest, dividends, gifts, something sold. It is saved as a paycheck
   without taxes, so balances, repeats and trends count it without knowing about it. */
import type { Account, Paycheck, PaycheckTemplate } from './types.ts';

export const isExtra = (paycheck: { extra?: Paycheck['extra'] }) => !!paycheck.extra;
/** Whether the month's plan and take-home include it. */
export const isPlanned = (paycheck: { extra?: Paycheck['extra'] }) => paycheck.extra !== 'kept';

/** Interest in a savings or investment account usually stays there, so it starts out of the plan. */
export const startsPlanned = (account: Account | undefined) =>
  account?.type !== 'savings' && account?.type !== 'invest';

export const moneyIn = (src: string, amount: number, to: string, planned: boolean): PaycheckTemplate => ({
  src,
  gross: amount,
  tax: 0,
  net: amount,
  to,
  extra: planned ? 'plan' : 'kept',
});

export const nameOfPay = ({ src, extra }: { src: string; extra?: Paycheck['extra'] }) =>
  src || (extra ? 'Money in' : 'Paycheck');

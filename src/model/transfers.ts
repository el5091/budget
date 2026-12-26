/* Moving money between two of your own accounts. It is saved as an expense with both accounts, in the bucket
   Transfer, or in Savings or Investments when it is money newly set aside. */
import { isLiability } from './accountTypes.ts';
import { bucketInfo } from './buckets.ts';
import type { Account, Bucket, ExpenseTemplate } from './types.ts';

const setAsideBucket = ({ type }: Account): Bucket | null =>
  type === 'savings' || type === 'invest' ? type : null;

/** The bucket a move adds to when it counts as saving; null when it only shifts what was set aside already. */
export const savingBucket = (from: Account | undefined, to: Account | undefined) =>
  from && to && !setAsideBucket(from) ? setAsideBucket(to) : null;
export const savingName = (bucket: Bucket) => bucketInfo(bucket)!.name;

const nameOf = (from: Account, to: Account) =>
  isLiability(to) ? `${to.name} payment` : `${from.name} to ${to.name}`;

export function transfer(
  from: Account,
  to: Account,
  amt: number,
  { note, countsAsSaving }: { note: string; countsAsSaving: boolean },
): ExpenseTemplate {
  const cat = (countsAsSaving && savingBucket(from, to)) || 'xfer';
  return { desc: note || nameOf(from, to), amt, cat, from: from.id, to: to.id };
}

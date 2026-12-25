/* The order entries are listed in: newest day first, and on the same day the one added last. */

/** newId starts with the time in this many characters; what a rule logged carries the rule's own after an "r". */
const TIME_LENGTH = 8;
function addedAt(id: string) {
  const start = id.includes('_') && id.startsWith('r') ? 1 : 0;
  return parseInt(id.slice(start, start + TIME_LENGTH), 36) || 0;
}

/** Entries added in the same instant are taken to be in the order they were added. */
export const newestFirst = <T extends { id: string; date: string }>(entries: readonly T[]) =>
  [...entries].reverse().sort((a, b) => b.date.localeCompare(a.date) || addedAt(b.id) - addedAt(a.id));

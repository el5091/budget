/* sync — an encrypted copy lives on this device (IndexedDB) with an outbox of unsent changes.
   The server only ever receives sealed records; it sorts them by its own clock, and the newest write wins. */
export const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

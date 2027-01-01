// The free service answers 8 questions a minute. With a pretend clock and a strict stand-in: nothing is lost, and nothing is asked too fast.
let now = Date.UTC(2026, 11, 30, 18);
const timers = [];
Date.now = () => now;
globalThis.setTimeout = (run, ms = 0, ...args) => {
  const timer = { at: now + ms, run: () => run(...args) };
  timers.push(timer);
  return timer;
};
globalThis.clearTimeout = (timer) => timers.splice(timers.indexOf(timer) >>> 0, 1);
const settle = async () => {
  for (let i = 0; i < 60; i++) await new Promise((done) => setImmediate(done));
};
/** Lets this much pretend time pass. */
async function pass(ms) {
  const end = now + ms;
  await settle();
  for (;;) {
    const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    now = Math.max(now, next.at);
    timers.splice(timers.indexOf(next), 1);
    next.run();
    await settle();
  }
  now = end;
}

const { clock } = await import('../src/state/clock.ts');
const { session } = await import('../src/state/session.ts');
const { records, receiveSealed } = await import('../src/state/records.ts');
const market = await import('../src/app/market.ts');
const { COLLECTIONS } = await import('../src/model/types.ts').then((m) => (m.COLLECTIONS ? m : import('../src/state/records.ts')));

let passed = 0;
const failed = [];
const check = (name, got, want = true) =>
  JSON.stringify(got) === JSON.stringify(want) ? passed++ : failed.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

clock.today = '2026-12-30';
session.key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
session.store = null; // nothing is encrypted or sent, which would take real time
for (const collection of COLLECTIONS ?? Object.keys(records)) await receiveSealed(collection, []);
const asked = [];
let refused = 0;
let isDown = false;
session.remote = {
  history(symbol, span) {
    if (isDown) return Promise.reject(Object.assign(new Error('down'), { code: 'down' }));
    if (asked.filter((a) => now - a.at < 60_000).length >= 8) {
      refused++;
      return Promise.reject(Object.assign(new Error('busy'), { code: 'busy' }));
    }
    asked.push({ at: now, symbol, span });
    return Promise.resolve({ points: span === 'years' ? [['2026-12-28', 10], ['2026-12-29', 11]] : [[now / 1000 - 600, 10], [now / 1000 - 300, 11]] });
  },
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const symbols = Array.from({ length: 20 }, (_, i) => `S${String.fromCharCode(65 + i)}`);
let today = null;
let isLooking = false;
market.onMarket(() => {
  if (isLooking) today = market.recentForAll(symbols);
});

// twenty stocks at once, both kinds of chart
void market.fillHistories(symbols);
isLooking = true;
today = market.recentForAll(symbols);
await pass(8 * 60_000);
check('all past prices came', symbols.filter((s) => market.dailyPrices(s).length === 2).length, 20);
check('and the day of all of them', [today.prices.size, today.waiting, today.problem], [20, 0, '']);
check('hardly ever refused', refused <= 1);

// looking again much later: old lines stay up while new ones come
await pass(30 * 60_000);
today = market.recentForAll(symbols);
check('the old line stays meanwhile', [today.prices.size, today.waiting], [20, 0]);
const before = asked.length;
await pass(5 * 60_000);
check('all asked again', asked.length - before >= 20);
check('still never too fast', refused <= 1);
check('still whole', [today.prices.size, today.waiting, today.problem], [20, 0, '']);
isDown = true;
await pass(30 * 60_000);
today = market.recentForAll(symbols);
await pass(5 * 60_000);
check('a failure later keeps the last line', [today.prices.size, today.problem], [20, '']);

// locking stops it
isDown = false;
isLooking = false;
records.hist = [];
void market.fillHistories(symbols);
await settle();
session.key = null;
market.forgetMarket();
const atLock = asked.length;
await pass(10 * 60_000);
check('nothing is asked once locked', asked.length, atLock);

console.log(`${passed}/${passed + failed.length} market queue checks passed`);
failed.forEach((f) => console.log(' FAIL', f));
process.exit(failed.length ? 1 : 0);

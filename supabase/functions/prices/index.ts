// Prices, past prices, company facts and news for the budget tracker. Paste this into Supabase: Edge Functions > Deploy a new function > Via Editor,
// name it exactly "prices", then add the secrets FINNHUB_KEY and, for past prices, TWELVEDATA_KEY. It stores and logs nothing.
// Finnhub (prices, news, facts), Twelve Data (past prices) and Coinbase (crypto) see ticker symbols, what is typed to find a stock, and
// Supabase's address. They never see you, your shares or your balances.
const SITE = 'https://el5091.github.io';
const CORS = {
  'access-control-allow-origin': SITE,
  'access-control-allow-headers':
    'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage',
  'access-control-allow-methods': 'POST, OPTIONS',
  vary: 'origin',
};
const reply = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
const SYMBOL = /^[A-Z][A-Z0-9.\-]{0,11}$/;
const MAX = 30;
const SEARCH = /^[\p{L}\p{N} .,&'’+\-]{1,40}$/u;
const MAX_FOUND = 8;

const ask = (path, key) =>
  fetch('https://finnhub.io/api/v1/' + path, { headers: { 'X-Finnhub-Token': key } });
/** What went wrong with the key or the limit, if anything did. */
function refusal(answers) {
  if (answers.some((r) => r.status === 401)) return reply({ error: 'key' }, 500);
  if (answers.some((r) => r.status === 429)) return reply({ error: 'busy' }, 429);
  return null;
}

const good = (x) => typeof x === 'number' && isFinite(x) && x > 0;
const words = (x, most) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, most) : '');
const DAY = 86400;
const seconds = () => Math.floor(Date.now() / 1000);

// Crypto is written like BTC-USD. Coinbase gives its prices to anyone, without a key.
const isCrypto = (symbol) => symbol.endsWith('-USD');
const askCoinbase = (path) =>
  fetch('https://api.exchange.coinbase.com/products/' + path, {
    headers: { 'User-Agent': 'budget-tracker' },
  });
async function cryptoQuote(symbol) {
  const answer = await askCoinbase(symbol + '/stats');
  if (!answer.ok) return null;
  const { last, open } = await answer.json();
  return { c: Number(last), pc: Number(open), t: seconds() };
}
/** A call returns 300 candles at most, so years take several. */
const CRYPTO_SPANS = { day: [300, 1], week: [3600, 1], years: [DAY, 5] };
async function cryptoHistory(symbol, span) {
  const [size, calls] = CRYPTO_SPANS[span];
  const now = seconds();
  const answers = await Promise.all(
    Array.from({ length: calls }, (_, i) => {
      const end = now - i * 300 * size;
      const iso = (at) => new Date(at * 1000).toISOString();
      return askCoinbase(
        `${symbol}/candles?granularity=${size}&start=${iso(end - 299 * size)}&end=${iso(end)}`,
      );
    }),
  );
  if (!answers[0].ok) return reply({ error: answers[0].status === 429 ? 'busy' : 'down' }, 502);
  const from = span === 'day' ? now - DAY : span === 'week' ? now - 7 * DAY : 0;
  const found = new Map();
  for (const answer of answers) {
    // [time, low, high, open, close, volume]
    const candles = answer.ok ? await answer.json() : [];
    for (const [time, , , , close] of Array.isArray(candles) ? candles : [])
      if (good(time) && good(close) && time >= from) found.set(time, close);
  }
  const points = [...found].sort((a, b) => a[0] - b[0]);
  return reply({
    points:
      span === 'years' ? points.map(([t, p]) => [new Date(t * 1000).toISOString().slice(0, 10), p]) : points,
  });
}

/** Five-minute steps for a day, half hours for a week, days for ten years. */
const SPANS = { day: ['5min', 78], week: ['30min', 65], years: ['1day', 2530] };
async function history(symbol, span) {
  if (isCrypto(symbol)) return cryptoHistory(symbol, span);
  const key = Deno.env.get('TWELVEDATA_KEY');
  if (!key) return reply({ error: 'history' }, 500);
  const [interval, size] = SPANS[span];
  const query = new URLSearchParams({
    symbol,
    interval,
    outputsize: String(size),
    order: 'asc',
    timezone: 'UTC',
  });
  const answer = await fetch('https://api.twelvedata.com/time_series?' + query, {
    headers: { Authorization: 'apikey ' + key },
  });
  const body = await answer.json();
  const code = body.status === 'error' ? body.code : answer.status;
  if (code === 401) return reply({ error: 'history' }, 500);
  if (code === 429) return reply({ error: 'busy' }, 429);
  if (code === 400 || code === 403 || code === 404) return reply({ points: [] });
  if (code !== 200 || !Array.isArray(body.values)) return reply({ error: 'down' }, 502);
  const points = [];
  for (const { datetime, close } of body.values) {
    const time =
      span === 'years' ? String(datetime).slice(0, 10) : Date.parse(datetime.replace(' ', 'T') + 'Z') / 1000;
    if ((span === 'years' ? /^\d{4}-\d\d-\d\d$/.test(time) : good(time)) && good(Number(close)))
      points.push([time, Number(close)]);
  }
  return reply({ points });
}

const MAX_NEWS = 12;
async function news(symbol, key) {
  const day = (ago) => new Date(Date.now() - ago * DAY * 1000).toISOString().slice(0, 10);
  const path = !symbol
    ? 'news?category=general'
    : isCrypto(symbol)
      ? 'news?category=crypto'
      : `company-news?symbol=${encodeURIComponent(symbol)}&from=${day(14)}&to=${day(0)}`;
  const answer = await ask(path, key);
  const problem = refusal([answer]);
  if (problem) return problem;
  if (!answer.ok) return reply({ error: 'down' }, 502);
  const list = await answer.json();
  const items = (Array.isArray(list) ? list : [])
    .filter((n) => n && words(n.headline, 200) && /^https:\/\//.test(n.url) && good(n.datetime))
    .sort((a, b) => b.datetime - a.datetime)
    .slice(0, MAX_NEWS)
    .map((n) => ({
      h: words(n.headline, 200),
      s: words(n.source, 40),
      u: n.url.slice(0, 1000),
      t: n.datetime,
      d: words(n.summary, 260),
    }));
  return reply({ news: items });
}

async function about(symbol, key) {
  const s = encodeURIComponent(symbol);
  const answers = await Promise.all([
    ask('stock/profile2?symbol=' + s, key),
    ask(`stock/metric?symbol=${s}&metric=all`, key),
  ]);
  const problem = refusal(answers);
  if (problem) return problem;
  const [profile, facts] = await Promise.all(answers.map((a) => (a.ok ? a.json() : {})));
  const m = (facts && facts.metric) || {};
  const number = (x) => (typeof x === 'number' && isFinite(x) ? x : undefined);
  return reply({
    about: {
      industry: words(profile && profile.finnhubIndustry, 60) || undefined,
      ipo: words(profile && profile.ipo, 10) || undefined,
      cap: number(profile && profile.marketCapitalization),
      pe: number(m.peTTM ?? m.peBasicExclExtraTTM),
      high: number(m['52WeekHigh']),
      low: number(m['52WeekLow']),
      beta: number(m.beta),
      yield: number(m.currentDividendYieldTTM ?? m.dividendYieldIndicatedAnnual),
    },
  });
}

async function search(text, key) {
  const answer = await ask('search?exchange=US&q=' + encodeURIComponent(text), key);
  const problem = refusal([answer]);
  if (problem) return problem;
  if (!answer.ok) return reply({ error: 'down' }, 502);
  const { result } = await answer.json();
  const found = (Array.isArray(result) ? result : [])
    .filter((r) => SYMBOL.test(r.symbol) && typeof r.description === 'string' && r.description)
    .slice(0, MAX_FOUND)
    .map((r) => ({ s: r.symbol, n: r.description.slice(0, 60) }));
  return reply({ found });
}

// Supabase's own check also lets the app's public key through, so confirm a real signed-in user here.
async function signedIn(req) {
  const authorization = req.headers.get('authorization') || '',
    apikey = req.headers.get('apikey') || '';
  if (!authorization || !apikey) return false;
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/user', {
    headers: { authorization, apikey },
  });
  return r.ok;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  try {
    if (!(await signedIn(req))) return reply({ error: 'signin' }, 401);
    let body;
    try {
      body = await req.json();
    } catch {
      return reply({ error: 'symbols' }, 400);
    }
    const key = Deno.env.get('FINNHUB_KEY');
    if (body.search !== undefined) {
      const text = typeof body.search === 'string' ? body.search.trim() : '';
      if (!SEARCH.test(text)) return reply({ error: 'search' }, 400);
      return key ? await search(text, key) : reply({ error: 'key' }, 500);
    }
    for (const what of ['news', 'about', 'history']) {
      const symbol = body[what];
      if (symbol === undefined) continue;
      const isGeneral = what === 'news' && symbol === '';
      if (!isGeneral && !(typeof symbol === 'string' && SYMBOL.test(symbol)))
        return reply({ error: 'symbols' }, 400);
      if (what === 'history') {
        if (!Object.hasOwn(SPANS, body.span)) return reply({ error: 'symbols' }, 400);
        return await history(symbol, body.span);
      }
      if (!key) return reply({ error: 'key' }, 500);
      return await (what === 'news' ? news(symbol, key) : about(symbol, key));
    }
    const asked = body.symbols;
    if (
      !Array.isArray(asked) ||
      !asked.length ||
      asked.length > MAX ||
      !asked.every((s) => typeof s === 'string' && SYMBOL.test(s))
    )
      return reply({ error: 'symbols' }, 400);
    if (!key) return reply({ error: 'key' }, 500);

    const symbols = [...new Set(asked)];
    const answers = await Promise.all(
      symbols.map((s) =>
        isCrypto(s) ? cryptoQuote(s).catch(() => null) : ask('quote?symbol=' + encodeURIComponent(s), key),
      ),
    );
    const problem = refusal(answers.filter((a) => a instanceof Response));
    if (problem) return problem;
    const q = {},
      bad = [];
    for (let i = 0; i < symbols.length; i++) {
      const answer = answers[i];
      const d = answer instanceof Response ? (answer.ok ? await answer.json() : null) : answer;
      if (d && good(d.c)) q[symbols[i]] = { p: d.c, pc: good(d.pc) ? d.pc : d.c, t: good(d.t) ? d.t : 0 };
      else bad.push(symbols[i]);
    }
    return reply({ q, bad });
  } catch {
    return reply({ error: 'down' }, 502);
  }
});

// Share prices and stock search for the budget tracker. Paste this into Supabase: Edge Functions > Deploy a new function > Via Editor,
// name it exactly "prices", then add the secret FINNHUB_KEY. It stores and logs nothing.
// The price service sees ticker symbols, what is typed to find a stock, and Supabase's address. It never sees you, your shares or your balances.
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
    const answers = await Promise.all(symbols.map((s) => ask('quote?symbol=' + encodeURIComponent(s), key)));
    const problem = refusal(answers);
    if (problem) return problem;
    const q = {},
      bad = [];
    for (let i = 0; i < symbols.length; i++) {
      const d = answers[i].ok ? await answers[i].json() : null;
      const good = (x) => typeof x === 'number' && isFinite(x) && x > 0;
      if (d && good(d.c)) q[symbols[i]] = { p: d.c, pc: good(d.pc) ? d.pc : d.c, t: good(d.t) ? d.t : 0 };
      else bad.push(symbols[i]);
    }
    return reply({ q, bad });
  } catch {
    return reply({ error: 'down' }, 502);
  }
});

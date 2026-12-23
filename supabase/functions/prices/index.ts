// Share prices for the budget tracker. Paste this into Supabase: Edge Functions > Deploy a new function > Via Editor,
// name it exactly "prices", then add the secret FINNHUB_KEY. It stores and logs nothing.
// The price service sees ticker symbols and Supabase's address. It never sees you, your shares or your balances.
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
    let asked;
    try {
      asked = (await req.json()).symbols;
    } catch {
      return reply({ error: 'symbols' }, 400);
    }
    if (
      !Array.isArray(asked) ||
      !asked.length ||
      asked.length > MAX ||
      !asked.every((s) => typeof s === 'string' && SYMBOL.test(s))
    )
      return reply({ error: 'symbols' }, 400);
    const key = Deno.env.get('FINNHUB_KEY');
    if (!key) return reply({ error: 'key' }, 500);

    const symbols = [...new Set(asked)];
    const answers = await Promise.all(
      symbols.map((s) =>
        fetch('https://finnhub.io/api/v1/quote?symbol=' + encodeURIComponent(s), {
          headers: { 'X-Finnhub-Token': key },
        }),
      ),
    );
    if (answers.some((r) => r.status === 401)) return reply({ error: 'key' }, 500);
    if (answers.some((r) => r.status === 429)) return reply({ error: 'busy' }, 429);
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

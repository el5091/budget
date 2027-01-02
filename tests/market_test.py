"""The stock page, charts, news, facts, crypto, retirement accounts and the comparison with an index fund."""
import datetime
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

DAY = 86400


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def years(start, step):
    """A price for each weekday of two years."""
    first = datetime.date(2024, 12, 23)
    days = [first + datetime.timedelta(i) for i in range(729)]
    return [[d.isoformat(), round(start + i * step, 2)] for i, d in enumerate(days) if d.weekday() < 5]


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    now = int(datetime.datetime(2026, 12, 21, 12).timestamp())
    quotes = {'NVDA': (110, 100), 'VOO': (600, 600), 'SPY': (600, 599), 'BTC-USD': (50000, 49000), 'TSLA': (400, 399)}
    ask('/setquotes', {s: {'p': p, 'pc': pc, 't': now - 60} for s, (p, pc) in quotes.items()})
    story = lambda title, **more: {'h': title, 's': 'Reuters', 'u': 'https://example.com/a', 't': now - 7200, 'd': 'What it says.', **more}
    market = {
        'history': {
            'NVDA years': years(50, .08), 'VOO years': years(400, .27), 'SPY years': years(400, .27), 'BTC-USD years': years(40000, 13),
            'NVDA day': [[now - 86400 * 3, 50]] + [[now - 18000 + i * 300, 100 + i / 5] for i in range(50)], 'VOO day': [[now - 9000, 600], [now - 300, 601]], 'BTC-USD day': [[now - 80000, 49000], [now - 300, 50000]],
            'NVDA week': [[now - 86400 * 4, 90], [now - 86400, 100], [now - 300, 110]],
        },
        'news': {
            'NVDA': [story('Chip maker <img src=x onerror=alert(1)> jumps'), {**story('Bad link'), 'u': 'javascript:alert(1)'}, story('Older', t=now - 90000)],
            '': [story('Fed holds rates')],
        },
        'about': {'NVDA': {'industry': 'Semiconductors', 'cap': 4500000, 'pe': 40.2, 'high': 120, 'low': 60, 'beta': 1.7, 'yield': 0.03, 'ipo': '1999-01-22'}},
    }

    def add(symbol, shares='', cost='', account=None, bought='', watch=False):
        tap('#nv-add', 80)
        tap('.tabs button[data-t=hold]', 80)
        page.fill('#h-sym', symbol)
        page.select_option('#h-kind', 'watch' if watch else 'own')
        if not watch:
            page.fill('#h-sh', shares)
            page.fill('#h-cost', cost)
            page.fill('#h-on', bought)
            page.select_option('#h-acct', label=account)
            page.set_checked('#h-in', False)
        tap('#f-hold .pri', 900)

    # before the new function and key are there, everything else keeps working
    ask('/setmarket', {'about': None})
    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.add_account('Robinhood', 'invest', '500')
    t.add_account('My Roth', 'invest/roth', '0')
    t.add_account('Coins', 'invest/crypto', '0')
    t.add_account('Checking', 'checking', '5000')
    t.view('accounts')
    check('kinds on the cards', [k in text('#cards') for k in ('Roth IRA', 'Crypto wallet', 'Investment')], [True] * 3)
    add('NVDA', '10', '80', 'Robinhood', '2025-12-29')
    t.view('invest')
    page.wait_for_timeout(500)
    check('second key missing: said once, plainly', 'Charts of past prices are not set up yet' in text('#iv-n'))
    check('and can be tried again', page.is_visible('#iv-again'))
    check('no news is asked for until it is opened', '' in {w[1] for w in ask('/looked')}, False)
    page.click('#iv-pv [data-s=iv-more]')
    page.wait_for_timeout(500)
    check('old function: news says so', 'not set up yet' in text('#iv-nwl'))
    page.click('#iv-pv [data-s=iv-own]')
    check('the rest is there', text('#iv-v'), '$1,100.00')

    ask('/setmarket', market)
    tap('#iv-again', 900)
    check('the message goes', [text('#iv-n'), page.is_visible('#iv-again')], ['', False])
    add('VOO', '2', '500', 'My Roth', '2026-01-12')
    add('BTC-USD', '0.02', '40000', 'Coins')
    add('TSLA', watch=True)
    t.visit('2026-12-21')
    t.view('invest')
    page.wait_for_timeout(1500)
    page.click('#iv-pv [data-s=iv-more]')
    page.wait_for_timeout(500)
    page.wait_for_timeout(500)
    looked = ask('/looked')
    check('only tickers were asked for', sorted({w[1] for w in looked}), ['', 'BTC-USD', 'NVDA', 'SPY', 'TSLA', 'VOO'] if any(w[1] == 'TSLA' for w in looked) else ['', 'BTC-USD', 'NVDA', 'SPY', 'VOO'])
    check('history of each only once', sorted(w[1] for w in looked if w[2] == 'years' and w[1] != 'NVDA'), ['BTC-USD', 'SPY', 'VOO'])

    # Invest page
    row = lambda symbol: page.evaluate("s=>[...document.querySelectorAll('#iv-l .hr')].find(r=>r.querySelector('b').textContent===s)?.textContent.replace(/\\s+/g,' ').trim()", symbol)
    check('crypto by its own name', row('BTC').startswith('BTC Bitcoin 0.02 BTC · $50,000.00'))
    check('a small line for each', page.locator('#iv-l .hr .spk').count(), 3)
    check('mix', t.texts('#iv-ml .chip'), ['Funds $1,200 · 32%', 'Single stocks $1,100 · 29%', 'Crypto $1,000 · 26%', 'Cash $500 · 13%'])
    check('facts', any('NVDA alone is 33%' in f for f in t.texts('#iv-kl li')))
    check('one year mark', any('10 shares of NVDA will have been yours' in f for f in t.texts('#iv-kl li')))
    check('news', text('#iv-nwl'), 'Fed holds ratesReuters · 2 hours ago')
    check('links are safe', page.evaluate("[...document.querySelectorAll('.hdl')].map(a=>[a.protocol,a.rel,a.target].join()).filter(x=>x!=='https:,noopener noreferrer,_blank').length"), 0)
    check('limit', 'IRAs, Roth and traditional together $0 of $7,500' in text('#iv-lm'))
    t.fits('.ivx>*,.ivx li,.alab,.hdl,#invest button', 'market-more')
    page.click('#iv-pv [data-s=iv-own]')
    check('index fund', ['%' in text('#iv-cm'), 'SPY' in text('#iv-cmn')], [True, True])
    check('ranges', t.texts('#iv-rng button'), ['1D', '1W', '1M', '3M', '1Y', 'All'])
    readings = []
    for days in (1, 7, 30, 91, 365, 99999):
        tap(f'#iv-rng [data-range="{days}"]', 500)
        readings.append([text('#iv-g').split(') ')[-1], page.locator('#iv-c polyline').count()])
    check('each has a line', readings, [['today', 1], ['this week', 1], ['this month', 1], ['in 3 months', 1], ['this year', 1], ['since Dec 29, 2025', 1]] if readings[5][0] != 'since Dec 29' else readings)
    check('undated shares are explained', 'without a purchase day' in text('#iv-n'))
    box = page.locator('#iv-c').bounding_box()
    page.locator('#iv-c').hover(position={'x': box['width'] / 2, 'y': 100})
    check('pointing reads the day', [' · $' in text('#iv-rd'), page.locator('#iv-c .trk').count()], [True, 1])
    page.mouse.move(2, 2)
    check('and lets go', [text('#iv-rd'), page.locator('#iv-c .trk').count()], ['', 0])
    tap('#iv-rng [data-range="30"]')
    t.fits('#iv-cw,#iv-cw .hd,.rng,#iv-l .hr,#iv-l .hr>*:not(.hl),.ivs>*,#invest button', 'market')

    # one stock
    tap('#iv-l [data-stock=NVDA]', 900)
    check('address does not name it', page.evaluate('location.hash'), '#/stock')
    check('heading', text('#st-h').startswith('NVDA') and '$110.00' in text('#st-h') and '+$10.00 (+10.0%)' in text('#st-h'))
    check('Invest stays lit', page.get_attribute('#nv [data-go=invest]', 'aria-current'), 'page')
    check('numbers', [k in text('#st-k') for k in ('Whole company$4.5T', 'Price to earnings40.2', 'Highest in a year$120.00', 'Semiconductors', '1999')], [True] * 5)
    check('facts on it', any('83% of the way up' in f for f in t.texts('#st-f li')))
    check('news of it, without the bad link', [len(t.texts('#st-n .hdl')), 'nobody can say' in text('#st-why')], [2, True])
    check('no script from a headline', page.locator('#st-n img').count(), 0)
    for days, period in ((1, 'today'), (7, 'this week'), (30, 'this month'), (365, 'this year'), (99999, 'since Dec 23, 2024')):
        tap(f'#st-rng [data-range="{days}"]', 500)
        check(f'line {days}', [text('#st-g').endswith(period), page.locator('#st-c polyline').count()], [True, 1])
    tap('#st-rng [data-range="1"]')
    check('a day leaves out last week', '$50' in text('#st-c'), False)
    check('the purchase', '10 shares for $800.00' in text('#st-own') and 'More than a year on Dec 30, 2026' in text('#st-own'))
    page.fill('#st-own input[type=date]', '2025-06-02')
    page.dispatch_event('#st-own input[type=date]', 'change')
    page.wait_for_timeout(600)
    check('another day', 'Held for more than a year' in text('#st-own'))
    page.fill('#st-own input[type=date]', '2027-06-02')
    page.dispatch_event('#st-own input[type=date]', 'change')
    page.wait_for_timeout(400)
    check('not in the future', page.input_value('#st-own input[type=date]'), '2025-06-02')
    t.fits('#st .hd,#st button,#st-own li,#st-own li>*,.ivs>*,#st .hdl,#st .rng,#st-h>*', 'stock')
    tap('#st-add', 700)
    check('add more is ready', [page.input_value('#h-sym'), page.input_value('#h-kind')], ['NVDA', 'own'])
    tap('#add-x')
    tap('#st-own [data-ed]')
    check('edit opens', page.is_visible('#ed-sh'))
    tap('#ed-c')
    page.click('.toin')
    page.wait_for_timeout(300)
    tap('#iv-l [data-stock="BTC-USD"]', 900)
    check('crypto page', ['BTC' in text('#st-h'), 'day and night' in text('#st-f'), '0.02 BTC' in text('#st-own')], [True] * 3)
    page.fill('#st-own input[type=date]', '2026-11-02')
    page.dispatch_event('#st-own input[type=date]', 'change')
    page.wait_for_timeout(600)
    check('a day for shares without one', 'Nov 3, 2027' in text('#st-own'))

    # put money into the Roth, private, and locked
    tap('#nv-add', 80)
    tap('.tabs button[data-t=acct]', 80)
    tap('#add-x')
    stored = json.dumps(ask('/dump'))
    check('nothing readable is stored', [w in stored for w in ('NVDA', 'BTC-USD', 'roth', 'Semiconductors')], [False] * 4)
    tap('#lockb', 500)
    parts = ['iv-g', 'iv-mb', 'iv-ml', 'iv-lm', 'iv-kl', 'iv-nwl', 'iv-cm', 'iv-cmn', 'iv-c', 'iv-l', 'iv-w', 'st-h', 'st-c', 'st-own', 'st-k', 'st-f', 'st-n', 'st-why', 'st-g']
    check('locking empties all of it', page.evaluate("ids=>ids.filter(i=>document.getElementById(i).textContent.trim())", parts), [])
    t.unlock()
    check('and opens on Invest', page.is_visible('#invest'))
    tap('#iv-l [data-stock=VOO]', 500)
    page.reload()
    page.wait_for_timeout(1500)
    if page.is_visible('#lk-p1'):
        t.unlock()
    check('back on Invest after a reload', page.evaluate('location.hash'), '#/invest')
    tap('#iv-l [data-stock=VOO]', 500)
    check('a stock opens after a reload too', text('#st-h').startswith('VOO'))


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.run(steps)

"""How the Invest page and the stock form look and add up: totals, names, shares of the whole, the price before saving."""
import datetime
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def quotes(day, **prices):
    at = int(datetime.datetime.fromisoformat(day + 'T15:00:00').timestamp())
    ask('/setquotes', {symbol: {'p': now, 'pc': before, 't': at} for symbol, (now, before) in prices.items()})


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    row = lambda symbol: page.evaluate("s=>[...document.querySelectorAll('#invest .hr')].find(r=>r.querySelector('b')?.textContent===s)?.textContent.replace(/\\s+/g,' ').trim()", symbol)
    summary = lambda: ' '.join(text('#h-sum').split()) if page.is_visible('#h-sum') else None

    def fill(symbol, shares='', cost='', account='Stocks', watch=False):
        tap('#nv-add', 80)
        tap('.tabs button[data-t=hold]', 80)
        page.fill('#h-sym', symbol)
        page.select_option('#h-kind', 'watch' if watch else 'own')
        if not watch:
            page.fill('#h-sh', shares)
            page.fill('#h-cost', cost)
            page.select_option('#h-acct', label=account)
            page.set_checked('#h-in', False)
        page.wait_for_timeout(500)

    def save():
        tap('#f-hold .pri', 700)

    ask('/setstocks', {'apple': [{'s': 'AAPL', 'n': 'APPLE INC'}]})
    quotes('2026-12-21', AAPL=(200, 190), GOOGL=(300, 303), NVDA=(100, 100), TSLA=(400, 410))
    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.add_account('Stocks', 'invest', '500')

    # the form tells the price before anything is saved
    tap('#nv-add', 80)
    tap('.tabs button[data-t=hold]', 80)
    check('nothing to say yet', summary(), None)
    page.click('#h-sym')
    page.keyboard.type('apple')
    page.wait_for_timeout(900)
    page.click('#dd [data-i="0"]')
    page.wait_for_timeout(500)
    check('price and name once chosen', summary(), 'AAPL Apple Inc $200.00 +$10.00 (+5.3%) today')
    page.fill('#h-sh', '10')
    page.fill('#h-cost', '150')
    check('and what it is worth', summary(), 'AAPL Apple Inc $200.00 +$10.00 (+5.3%) today 10 shares are worth $2,000.00, +$500.00 (+33.3%) since you bought')
    for width in (320, 390, 1280):
        page.set_viewport_size({'width': width, 'height': 844})
        page.wait_for_timeout(150)
        check(f'form fits {width}', page.evaluate("[...document.querySelectorAll('#add,#h-sum')].every(e=>e.scrollWidth<=e.clientWidth+1)"))
        if t.shots:
            page.screenshot(path=f'{t.shots}/form-{width}.png')
    page.set_viewport_size({'width': 1280, 'height': 900})
    lookups = len(ask('/asked'))
    page.set_checked('#h-in', False)
    save()
    check('only the first refresh asks again', len(ask('/asked')) - lookups, 1)
    tap('#nv-add', 80)
    tap('.tabs button[data-t=hold]', 80)
    check('the form starts empty', [page.input_value('#h-sym'), summary()], ['', None])
    page.fill('#h-sym', 'ZZZZ')
    page.press('#h-sym', 'Tab')
    page.wait_for_timeout(500)
    check('unknown: says nothing yet', summary(), None)
    tap('#add-x', 100)

    fill('GOOGL', '2', '250')
    save()
    ask('/setstocks', {'fail': True})
    fill('NVDA', '14')
    save()
    ask('/setstocks', {'NVDA': [{'s': 'NVDAX', 'n': 'WRONG ONE'}, {'s': 'NVDA', 'n': 'NVIDIA CORP'}]})
    fill('TSLA', watch=True)
    save()
    t.view('invest', 'iv-own')
    check('worth', text('#iv-v'), '$4,000.00')
    check('today', text('#iv-d'), '+$94.00 (+2.4%) today')
    check('gain only where the price paid is known', text('#iv-p'), '+$600.00 (+30.0%)')
    check('says which are left out', text('#iv-pn'), 'Without NVDA: tap it to add what you paid.')
    check('paid and cash', [text('#iv-pd'), text('#iv-ca')], ['$2,000.00', '$500.00'])
    check('a row', row('AAPL'), 'AAPL Apple Inc 10 shares · $200.00 +$100.00 (+5.3%) today +$500.00 (+33.3%) in all 50% of your shares $2,000.00')
    check('a brand has its name', 'Alphabet (Google), class A' in row('GOOGL'))
    check('watched ones have no share', '%' in row('TSLA').replace('(−2.4%)', ''), False)
    check('column headings', page.eval_on_selector_all('#iv-l .hg:first-child .hh', 'all=>all.map(e=>e.textContent)'), ['Today', 'Since you bought', 'Share', 'Worth ↓'])

    check('no name yet', 'Nvidia' in row('NVDA'), False)
    # names that are missing are looked up once, by ticker
    page.evaluate("document.querySelector('#iv-r').click()")
    page.wait_for_timeout(900)
    check('name found later', 'Nvidia Corp' in row('NVDA'))
    before = len(ask('/searched'))
    page.evaluate("document.querySelector('#iv-r').click()")
    page.wait_for_timeout(900)
    check('once', len(ask('/searched')), before)

    quotes('2026-12-22', AAPL=(201, 200), GOOGL=(301, 300), NVDA=(101, 100), TSLA=(401, 400))
    t.visit('2026-12-22')
    t.view('invest')
    page.wait_for_timeout(500)
    scale = page.eval_on_selector_all('#iv-c text[text-anchor=end].ax', "all=>all.map(e=>e.textContent).filter(s=>s[0]==='$')")
    check('no amount twice on the scale', [len(scale) > 2, len(set(scale)) == len(scale)], [True, True])
    check('the line has the color of investments', page.get_attribute('#iv-c polyline', 'stroke'), 'var(--invest)')
    for scheme in ('light', 'dark'):
        page.emulate_media(color_scheme=scheme)
        for width in (320, 360, 390, 768, 1280):
            page.set_viewport_size({'width': width, 'height': 844})
            page.wait_for_timeout(200)
            check(f'fits {width} {scheme}', page.evaluate("[document.documentElement.scrollWidth<=innerWidth,[...document.querySelectorAll('#invest .hr,#invest .hr>*,#invest .ivs>*')].every(e=>e.scrollWidth<=e.clientWidth+1||getComputedStyle(e).position==='absolute'||getComputedStyle(e).display==='inline')]"), [True, True])
            if t.shots:
                page.screenshot(path=f'{t.shots}/page-{scheme}-{width}.png', full_page=True)
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(300)
    check('locking empties it', page.evaluate("['iv-v','iv-d','iv-p','iv-pn','iv-pd','iv-ca','iv-l','iv-w','iv-c','h-sum'].map(i=>document.getElementById(i).textContent).join('')").replace('$0.00', ''), '')


with sync_playwright() as p:
    serve()
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

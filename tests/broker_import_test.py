"""Importing a broker's file, the day shares were bought, and sorting the lists on the Invest page."""
import datetime
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

HEADER = '"Activity Date","Process Date","Settle Date","Instrument","Description","Trans Code","Quantity","Price","Amount"\n'
LINE = '"{0}","{0}","{0}","{1}","{2}\nCUSIP: 1","{3}","{4}","{5}","{6}"\n'
FIRST = HEADER + ''.join(LINE.format(*row) for row in [
    ('12/10/2026', 'AAPL', 'Cash Div: 8 shares', 'CDIV', '', '', '$2.08'),
    ('11/03/2026', 'AAPL', 'Apple', 'Sell', '2', '$250.00', '$500.00'),
    ('10/01/2026', 'TSLA', 'TSLA Call $300', 'BTO', '1', '$5.00', '($500.00)'),
    ('09/15/2026', '', 'ACH Deposit', 'ACH', '', '', '$1,000.00'),
    ('06/02/2026', 'NVDA', 'NVIDIA <b>', 'Buy', '3', '$100.00', '($300.00)'),
    ('03/03/2025', 'AAPL', 'Apple', 'Buy', '10', '$150.00', '($1,500.00)'),
    ('02/02/2025', 'OLD', 'Sold before', 'Sell', '4', '$10.00', '$40.00'),
])
SECOND = FIRST.replace(HEADER, HEADER + LINE.format('12/20/2026', 'NVDA', 'NVIDIA <b>', 'Buy', '1', '$100.00', '($100.00)'))


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    at = int(datetime.datetime.fromisoformat('2026-12-21T15:00:00').timestamp())
    ask('/setquotes', {s: {'p': p, 'pc': pc, 't': at} for s, p, pc in [('AAPL', 200, 190), ('NVDA', 110, 121), ('VOO', 500, 500)]})
    order = lambda: page.evaluate("[...document.querySelectorAll('#iv-l .hr b')].map(b=>b.textContent)")
    rows = lambda: t.texts('#bi-l .bir')
    balance = lambda: page.evaluate("[...document.querySelectorAll('.card')].find(c=>c.querySelector('b').textContent==='Robinhood').textContent.match(/\\$[\\d,.]+/)[0]")

    def choose(content):
        page.set_input_files('#bi-f', {'name': 'activity.csv', 'mimeType': 'text/csv', 'buffer': content.encode()})
        page.wait_for_timeout(300)

    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.add_account('Robinhood', 'invest', '3000')

    # one typed by hand, with the day it was bought
    def add(symbol, shares, cost, day):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=hold]', 50)
        page.fill('#h-sym', symbol)
        page.fill('#h-sh', shares)
        page.fill('#h-cost', cost)
        page.fill('#h-on', day)
        page.select_option('#h-acct', label='Robinhood')
        tap('#f-hold .pri', 700)
    add('AAPL', '8', '', '2027-01-01')
    check('not bought in the future', 'cannot be in the future' in text('#add-e'))
    page.fill('#h-on', '')
    tap('#f-hold .pri', 700)
    add('VOO', '1', '400', '2026-05-05')
    check('balance before', balance(), '$3,000.00')

    t.view('invest')
    tap('#iv-im')
    check('nothing to import yet', page.is_visible('#bi-go'), False)
    choose('hello,world\n1,2')
    check('not a broker file', 'No list of trades' in text('#bi-e'))
    choose(FIRST)
    check('what it found', rows(), [
        'NVDA NVIDIA <b>New: 3 shares, bought Jun 2, 2026$300.00paid',
        'AAPL Apple8 shares, as you have here. Adds what you paid and when you bought$1,200.00paid',
        'OLD Sold beforeThe file starts after you first bought this. Download one that goes further back',
    ])
    check('said what is left out', text('#bi-s'), 'Also $2.08 in dividends. Left out: 1 option trade and 1 other line, such as deposits and fees.')
    check('the button', text('#bi-go'), 'Import 2 stocks')
    t.fits('#bi .dg,#bi .bir,#bi label,#bi button', 'broker')
    page.click('#bi-go')
    page.wait_for_timeout(900)
    check('done', text('#toast').startswith('Imported 2 stocks'))
    check('balance did not move', balance(), '$3,000.00')
    check('worth', text('#iv-v'), '$2,430.00')
    check('gain now counts all of them', [text('#iv-pd'), text('#iv-pn')], ['$1,900.00', ''])
    ids = json.dumps([r['id'] for r in ask('/dump')])
    check('nothing about the stocks in the ids', [s for s in ('AAPL', 'NVDA', 'buy') if s in ids], [])

    tap('#iv-im')
    choose(FIRST)
    check('again: nothing new', [text('#bi-go'), page.is_disabled('#bi-go')], ['Nothing to import', True])
    choose(SECOND)
    check('later: only what is new', rows()[0], 'NVDA NVIDIA <b>You have 3 here. The file says 4 shares, bought Jun 2, 2026 to Dec 20, 2026$400.00paid')
    page.click('#bi-go')
    page.wait_for_timeout(900)
    check('one more share', text('#iv-v'), '$2,540.00')
    tap('#undo', 700)
    check('undone', text('#iv-v'), '$2,430.00')
    tap('#iv-im')
    choose(SECOND)
    check('and the file counts as new again', text('#bi-go'), 'Import 1 stock')
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(300)
    check('lock empties it', [page.is_visible('#bi'), text('#bi-l')], [False, ''])
    t.unlock()

    # sorting
    t.view('invest')
    check('worth first', order(), ['AAPL', 'VOO', 'NVDA'])
    page.click('#iv-l [data-sort=day]')
    page.wait_for_timeout(300)
    check('by today', order(), ['AAPL', 'VOO', 'NVDA'])
    page.click('#iv-l [data-sort=day]')
    page.wait_for_timeout(300)
    check('turned around', [order(), text('#iv-up')], [['NVDA', 'VOO', 'AAPL'], 'Lowest first'])
    check('focus stays', page.evaluate("document.activeElement.dataset.sort"), 'day')
    page.click('#iv-l [data-sort=gain]')
    page.wait_for_timeout(300)
    check('by gain', order(), ['AAPL', 'VOO', 'NVDA'])
    page.select_option('#iv-so', 'name')
    page.wait_for_timeout(300)
    check('by name', [order(), text('#iv-up')], [['AAPL', 'NVDA', 'VOO'], 'A to Z'])
    page.select_option('#iv-so', 'bought')
    page.wait_for_timeout(300)
    check('by day', order(), ['AAPL', 'VOO', 'NVDA'])
    t.visit('2026-12-21')
    t.view('invest')
    check('remembered', page.input_value('#iv-so'), 'bought')
    t.fits('#invest .hd,#iv-o,#iv-l .hgt,#iv-l .hr,#iv-l .hr>*,#iv-l button', 'sorted')


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.run(steps)

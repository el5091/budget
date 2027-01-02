"""Dividends added by hand on a stock's page: the money, deleting, undo, and a broker's file with the same one."""
import datetime
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

HEADER = '"Activity Date","Process Date","Settle Date","Instrument","Description","Trans Code","Quantity","Price","Amount"\n'
LINE = '"{0}","{0}","{0}","AAPL","Cash Div: 8 shares","CDIV","","","{1}"\n'
FILE = HEADER + LINE.format('12/12/2026', '$2.08') + LINE.format('09/12/2026', '$2.08')


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    at = int(datetime.datetime.fromisoformat('2026-12-21T15:00:00').timestamp())
    ask('/setquotes', {'AAPL': {'p': 200, 'pc': 190, 't': at}})
    rows = lambda: t.texts('.dvs li')

    def balance():
        t.view('accounts')
        return page.evaluate("[...document.querySelectorAll('.card')].find(c=>c.querySelector('b').textContent.startsWith('Robin')).textContent.match(/\\$[\\d,.]+/)[0]")

    def stock():
        t.view('invest')
        tap('#iv-l .hr', 300)

    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.add_account('Robin <b>', 'invest', '3000')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=hold]', 50)
    page.fill('#h-sym', 'AAPL')
    page.fill('#h-sh', '8')
    page.select_option('#h-acct', label='Robin <b>')
    tap('#f-hold .pri', 700)

    stock()
    check('none yet', text('.dvs p'), 'None yet')
    tap('#dv-add')
    check('for this stock, one account so no choice', [text('#dv-t'), page.is_visible('#dv-a'), text('#dv-ct')], ['Dividend from AAPL', False, 'Add it to the cash in Robin <b>'])
    page.press('#dv-m', 'Enter')
    check('needs an amount', text('#dv-e'), 'Enter how much you got.')
    page.fill('#dv-m', '1+1.08')
    page.fill('#dv-d', '2026-12-25')
    page.press('#dv-m', 'Enter')
    check('not ahead', 'today or before' in text('#dv-e'))
    page.fill('#dv-d', '2026-12-10')
    t.fits('#dv,#dv label,#dv button,#dv p', 'dividend')
    page.press('#dv-m', 'Enter')
    page.wait_for_timeout(600)
    check('listed', [text('.dvs p'), rows()], ['$2.08 so far', ['Dec 10, 2026$2.08×']])
    t.fits('.dvs,.dvs li,.dvs li *', 'dividends')
    check('the cash went up', balance(), '$3,002.08')
    t.view('activity')
    check('once, as money in', text('#it').count('AAPL dividend'), 1)
    t.view('invest')
    check('this year', '$2.08' in text('#iv-s') if page.locator('#iv-s').count() else '$2.08' in text('[data-v=invest]'), True)
    stock()
    tap('[data-dvx]', 500)
    check('deleted with its money', [text('.dvs p'), balance()], ['None yet', '$3,000.00'])
    tap('#undo', 600)
    check('undo brings both back', balance(), '$3,002.08')

    # reinvested: no cash
    stock()
    tap('#dv-add')
    page.fill('#dv-m', '5')
    page.uncheck('#dv-c')
    page.press('#dv-m', 'Enter')
    page.wait_for_timeout(600)
    check('newest first', rows(), ['Dec 21, 2026$5.00×', 'Dec 10, 2026$2.08×'])
    check('no cash added', balance(), '$3,002.08')

    # with the stock in two accounts there is a choice, with their icons
    t.add_account('Fidelity', 'invest', '500')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=hold]', 50)
    page.fill('#h-sym', 'AAPL')
    page.fill('#h-sh', '1')
    page.select_option('#h-acct', label='Fidelity')
    tap('#f-hold .pri', 700)
    t.view('me', 'mp-lk')
    tap('#ic-all', 400)
    stock()
    tap('#dv-add')
    options = page.evaluate("[...document.querySelectorAll('#dv-a option')].map(o=>[o.textContent,!!o.dataset.icon])")
    check('which account', [page.is_visible('#dv-a'), sorted(options)], [True, [['Fidelity', True], ['Robin <b>', True]]])
    tap('#dv-x')

    # the same one in the broker's file is not added again; an older one of the same size is
    t.view('invest')
    tap('#iv-im')
    page.set_input_files('#bi-f', {'name': 'a.csv', 'mimeType': 'text/csv', 'buffer': FILE.encode()})
    page.wait_for_timeout(300)
    check('only the other one is new', text('#bi-s'), 'Also $2.08 in dividends.')
    tap('#bi-go', 800)
    stock()
    check('three in all', [text('.dvs p'), rows()[2]], ['$9.16 so far', 'Sep 12, 2026$2.08from your broker'])
    t.view('invest')
    tap('#iv-im')
    page.set_input_files('#bi-f', {'name': 'a.csv', 'mimeType': 'text/csv', 'buffer': FILE.encode()})
    page.wait_for_timeout(300)
    check('nothing the second time', text('#bi-go'), 'Nothing to import')
    tap('#bi-x')
    stock()
    tap('#dv-add')
    page.fill('#dv-m', '7')
    page.evaluate("document.querySelector('#lockf').click()")
    page.wait_for_timeout(400)
    check('nothing left behind when locked', page.evaluate("[document.querySelector('#dv-m').value, document.querySelector('#dv-t').textContent, document.querySelector('#st-own').innerHTML]"), ['', '', ''])


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

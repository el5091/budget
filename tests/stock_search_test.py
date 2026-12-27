"""Finding a stock by its name while adding it."""
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def steps(t):
    page, check, tap = t.page, t.check, t.tap
    options = lambda: page.eval_on_selector_all('#dd [data-i]', "all=>all.map(e=>[...e.children].map(c=>c.textContent).join(' | '))")
    searched = lambda: ask('/searched')

    def type_in(text, wait=900):
        page.fill('#h-sym', '')
        page.click('#h-sym')
        page.keyboard.type(text)
        page.wait_for_timeout(wait)

    def open_form():
        tap('#nv-add', 100)
        tap('.tabs button[data-t=hold]', 100)

    ask('/setstocks', {'apple': [{'s': 'AAPL', 'n': 'APPLE INC'}, {'s': 'APLE', 'n': 'APPLE HOSPITALITY REIT INC'}], 'tesla': [{'s': 'TSLA', 'n': 'TESLA INC'}, {'s': 'BAD', 'n': '<img src=x>'}]})
    ask('/setquotes', {'GOOGL': {'p': 300, 'pc': 299, 't': 1766600000}})
    t.visit('2026-12-24')
    t.sign_up('ann@example.com')
    t.add_account('Fidelity', 'invest', '10000')
    open_form()

    type_in('apple')
    check('names and tickers', options(), ['AAPL | Apple Inc', 'APLE | Apple Hospitality REIT Inc'])
    check('asked once, after a pause', searched(), ['apple'])
    page.keyboard.press('ArrowDown')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    page.wait_for_timeout(700)
    check('keyboard fills in the ticker', [page.input_value('#h-sym'), page.is_visible('#dd'), page.is_visible('#add')], ['APLE', False, True])
    check('choosing asks nothing', searched(), ['apple'])

    type_in('google')
    check('a brand', options(), ['GOOGL | Alphabet (Google), class A', 'GOOG | Alphabet (Google), class C'])
    for width in (320, 390, 1280):
        page.set_viewport_size({'width': width, 'height': 844})
        type_in('google', 500)
        check(f'fits {width}', page.evaluate("[document.querySelector('#dd').getBoundingClientRect().right<=innerWidth,document.querySelector('#dd').scrollWidth<=document.querySelector('#dd').clientWidth]"), [True, True])
        if t.shots:
            page.screenshot(path=f'{t.shots}/search-{width}.png')
    page.click('#dd [data-i="0"]')
    page.fill('#h-sh', '2')
    tap('#f-hold .pri', 900)
    check('adds it', 'GOOGL' in t.text('#iv-l'), True)

    open_form()
    type_in('tesla')
    check('names are only text', [options()[1], page.locator('#dd img').count()], ['BAD | <img src=x>', 0])
    ask('/setstocks', {'fail': True})
    type_in('zebra')
    check('without an answer, typing still works', [options(), t.text('#add-e')], [[], ''])
    ask('/setstocks', {'slow': [{'s': 'SLOW', 'n': 'SLOW INC'}]})
    type_in('slow', 100)
    page.click('#h-sh')
    page.wait_for_timeout(900)
    check('no list once you moved on', page.is_visible('#dd'), False)
    type_in('nothing like it')
    page.fill('#h-sh', '2')
    tap('#f-hold .pri', 500)
    check('a name is not a ticker', t.text('#add-e'), 'Choose a stock from the list, or type its ticker, like AAPL.')

    type_in('google', 500)
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(400)
    check('locking empties it', [page.is_visible('#dd'), page.input_value('#h-sym'), page.locator('#h-list option').count()], [False, '', 0])


with sync_playwright() as p:
    serve()
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

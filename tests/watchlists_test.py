"""Watchlists: making, naming, filling and deleting them; one stock on several; lock and sizes."""
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve


def ask(path, body=None):
    request = urllib.request.Request(API + path, data=json.dumps(body or {}).encode(), headers={'content-type': 'application/json'})
    return json.loads(urllib.request.urlopen(request).read())


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    ask('/setquotes', {s: {'p': p, 'pc': pc, 't': 0} for s, p, pc in [('AMD', 200, 190), ('NVDA', 110, 121), ('KO', 70, 70)]})
    groups = lambda: page.evaluate("Object.fromEntries([...document.querySelectorAll('#invest .hg')].map(g=>[g.querySelector('h3').textContent,[...g.querySelectorAll('.hr b')].map(b=>b.textContent)]))")

    def follow(symbol):
        page.fill('#h-sym', symbol)
        tap('#f-hold .pri', 700)

    def named(name):
        page.fill('#wl-n', name)
        page.click('#wl-s')
        page.wait_for_timeout(400)

    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.view('invest')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=hold]', 50)
    check('no list to choose when owning', page.is_visible('#h-li'), False)
    page.select_option('#h-kind', 'watch')
    check('the first list', page.evaluate("[...document.querySelector('#h-li').options].map(o=>o.textContent)"), ['Watching'])
    follow('KO')
    check('on it', groups(), {'Watching': ['KO']})
    page.click('#iv-nl')
    named('')
    check('needs a name', text('#wl-e'), 'Give it a name.')
    named('watching')
    check('not the same twice', 'already have' in text('#wl-e'))
    named('Chips <b>🍟')
    check('made, still empty', [groups(), 'Nothing on this list yet' in text('#iv-w')], [{'Watching': ['KO'], 'Chips <b>🍟': []}, True])
    page.click('[data-list-add]:not([data-list-add=list_main])')
    page.wait_for_timeout(200)
    check('the form is ready for it', page.evaluate("[document.querySelector('#h-kind').value,document.querySelector('#h-li').selectedOptions[0].textContent]"), ['watch', 'Chips <b>🍟'])
    follow('AMD')
    page.click('[data-list-add]:not([data-list-add=list_main])')
    follow('KO')
    page.click('[data-list-add]:not([data-list-add=list_main])')
    follow('KO')
    check('once per list', 'already on your list' in text('#add-e'))
    tap('#add-x')
    check('one stock on two lists', groups(), {'Watching': ['KO'], 'Chips <b>🍟': ['AMD', 'KO']})
    # buying takes it off the first list only
    t.add_account('Broker', 'invest', '1000')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=hold]', 50)
    page.select_option('#h-kind', 'own')
    page.fill('#h-sh', '1')
    follow('KO')
    check('your own list keeps it', groups(), {'Broker': ['KO'], 'Chips <b>🍟': ['AMD', 'KO']})
    page.click('#iv-pv [data-s=iv-watch]')
    page.click('[data-list]:not([data-list=list_main])')
    named('Semis')
    check('renamed', list(groups()), ['Broker', 'Semis'])
    t.visit('2026-12-21')
    t.view('invest', 'iv-watch')
    check('kept', groups(), {'Broker': ['KO'], 'Semis': ['AMD', 'KO']})
    t.fits('.ivo,.ivo button,#iv-w .hgt,#iv-w .hr,#iv-w button', 'lists')
    page.click('[data-list]:not([data-list=list_main])')
    t.fits('#wl .dg,#wl button,#wl input', 'list-window')
    page.click('#wl-d')
    check('says what goes', text('#wl-d'), 'Tap again: 2 on it go too')
    page.click('#wl-d')
    page.wait_for_timeout(500)
    check('gone', groups(), {'Broker': ['KO'], 'Watching': []})
    tap('#undo', 600)
    check('and back', groups(), {'Broker': ['KO'], 'Semis': ['AMD', 'KO']})
    tap('#lockb')
    check('lock empties it', [text('#iv-l'), text('#iv-w'), page.input_value('#wl-n')], ['', '', ''])


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.run(steps)

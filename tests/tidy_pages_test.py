"""Plan and Invest in tabs: one thing on each, links open the right one, and a new stock shows where it went."""
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

INVEST = {'iv-own', 'iv-watch', 'iv-more'}


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    body = {s: {'p': p, 'pc': p, 't': 0} for s, p in [('AMD', 200), ('NVDA', 110), ('KO', 70), ('SPY', 500)]}
    urllib.request.urlopen(urllib.request.Request(API + '/setquotes', data=json.dumps(body).encode(), headers={'content-type': 'application/json'})).read()
    tabs = lambda view: page.evaluate("v=>[...document.querySelectorAll(`[data-v=${v}] .parts button`)].map(b=>b.textContent)", view)
    shown = lambda *ids: [i for i in ids if page.locator(f'#{i}').count() and page.is_visible(f'#{i}')]
    part = lambda: shown(*sorted(INVEST))
    screens = lambda: page.evaluate('document.documentElement.scrollHeight/innerHeight')

    def add(symbol, kind):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=hold]', 50)
        page.select_option('#h-kind', kind)
        page.fill('#h-sym', symbol)
        if kind == 'own':
            page.fill('#h-sh', '2')
        tap('#f-hold .pri', 800)

    t.visit('2027-01-13')
    t.sign_up('tabs@example.com')

    # nothing there yet: no tabs, only how to start
    t.view('invest')
    check('no tabs on an empty Invest', [page.is_visible('#iv-pv'), page.is_visible('#iv-e'), part()], [False, True, []])

    # follows a stock, owns none: that is what opens
    add('KO', 'watch')
    check('only follows: Watching opens', [tabs('invest'), part()], [['Your shares', 'Watching', 'More'], ['iv-watch']])
    check('and lists it', 'KO' in text('#iv-w'))
    page.click('#iv-pv [data-s=iv-own]')
    check('owning none is said', 'KO' in text('#iv-own'), False)
    check('in words', page.is_visible('#iv-none'))
    add('KO', 'watch')
    t.add_account('Broker', 'invest', '5000')
    add('AMD', 'own')
    check('a share opens Your shares', [part(), 'AMD' in text('#iv-l'), 'KO' in text('#iv-l')], [['iv-own'], True, False])
    add('NVDA', 'watch')
    check('a followed one opens Watching', [part(), 'NVDA' in text('#iv-w'), 'AMD' in text('#iv-w')], [['iv-watch'], True, False])

    # a message about one stock stays on the tab that stock is on
    urllib.request.urlopen(urllib.request.Request(API + '/setquotes', data=json.dumps({s: q for s, q in body.items() if s != 'NVDA'}).encode(), headers={'content-type': 'application/json'})).read()
    tap('#iv-r', 900)
    said = {}
    for name in ('iv-own', 'iv-more', 'iv-watch'):
        page.click(f'#iv-pv [data-s={name}]')
        said[name] = 'NVDA' in text('#iv-m')
    check('no price: said on its own tab only', said, {'iv-own': False, 'iv-more': False, 'iv-watch': True})

    # each list has its own sort menu, and both follow the same choice
    page.select_option('#iv-wso', 'name')
    page.wait_for_timeout(400)
    rows = lambda: page.evaluate("[...document.querySelectorAll('#iv-w .hr b')].map(b=>b.textContent)")
    first = rows()
    page.click('#iv-wup')
    page.wait_for_timeout(400)
    check('turned around', rows(), first[::-1])
    check('the same choice on the other list', page.input_value('#iv-so'), 'name')
    page.click('#iv-w [data-sort=day]')
    page.wait_for_timeout(400)
    check('keeps the keyboard where it was', page.evaluate("document.activeElement.closest('#iv-w')&&document.activeElement.dataset.sort"), 'day')

    # the line is drawn at its full width when its tab opens
    page.click('#iv-pv [data-s=iv-more]')
    check('More: mix, facts and news', [part(), page.is_visible('#iv-mb'), page.is_visible('#iv-nwl')], [['iv-more'], True, True])
    check('the two cut parts are gone', [w for w in ('Did you know', 'Moving the most') if w in page.inner_text('#invest')], [])
    page.click('#iv-pv [data-s=iv-own]')
    page.wait_for_timeout(200)
    check('the chart is there', page.is_visible('#iv-cw'))
    tap('#iv-l .hr', 300)
    page.click('#stock .toin')
    page.wait_for_timeout(200)
    check('back from a stock: the tab it was on', part(), ['iv-own'])
    page.reload()
    page.wait_for_timeout(1500)
    check('opens on your shares', part(), ['iv-own'])

    # Plan: how you are doing, apart from what you set
    t.view('overview')
    tap('#sample', 1800)
    t.view('plan')
    PARTS = ('month', 'plans', 'goals', 'trends')
    check('four tabs', [tabs('plan'), shown(*PARTS)], [['This month', 'Split', 'Goals', 'Trends'], ['month']])
    check('no settings on This month', shown('usual', 'pr-by', 'pl-c'), [])
    page.evaluate('scrollTo(0,300)')
    page.click('#b-ch')
    page.wait_for_timeout(200)
    check('its link opens the split, at the top', [shown(*PARTS), shown('usual', 'pr-by', 'pl-c'), page.evaluate('scrollY')], [['plans'], ['usual', 'pr-by', 'pl-c'], 0])
    before = text('#pl-sum')
    page.click('[aria-label="More for Wants"]')
    page.wait_for_timeout(500)
    check('a wrong total is said where it is set', ['Make it 100%' in before, 'Make it 100%' in text('#pl-sum'), text('#pl-sum') == text('#b-sum')], [False, True, True])
    page.click('[aria-label="Less for Wants"]')
    page.wait_for_timeout(500)
    t.view('overview')
    page.click('[data-dc=buckets] .more')
    page.wait_for_timeout(200)
    check('See plan opens This month', shown(*PARTS), ['month'])

    for width in (320, 360, 375, 390, 414):
        page.set_viewport_size({'width': width, 'height': 844})
        t.view('plan', 'month')
        check(f'all four tabs fit at {width}', page.evaluate("(()=>{const p=document.querySelector('#pv');return p.scrollWidth<=p.clientWidth+1})()"))
    for width in (320, 390, 1280):
        page.set_viewport_size({'width': width, 'height': 844})
        for view, parts in (('plan', ('month', 'plans')), ('invest', sorted(INVEST))):
            for name in parts:
                t.view(view, name)
                page.wait_for_timeout(150)
                t.fits(f'#{name} .hd,#{name} button,#{name} label,.parts button', f'{name}-{width}')
                if width == 390:
                    print(f'  {name}: {screens():.1f} screens')
    for width in (320, 390):
        page.set_viewport_size({'width': width, 'height': 844})
        t.view('invest', 'iv-watch')
        line = page.evaluate("['#iv-wsl','#iv-wup'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [Math.round(r.bottom),r.height>20,r.right<=innerWidth]})")
        check(f'sort and direction share a line at {width}', [abs(line[0][0] - line[1][0]) < 4, line[0][1:], line[1][1:]], [True, [True, True], [True, True]])

    # locking forgets the tab
    t.view('invest', 'iv-more')
    tap('#lockb', 300)
    check('lock empties them', page.evaluate("['iv-l','iv-w','iv-mb','iv-kl','iv-nwl'].map(i=>document.getElementById(i).textContent).join('')"), '')


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.run(steps)

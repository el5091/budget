"""Cards from other pages on Overview: each says what its own page says, and copes with what is deleted or hostile."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve

serve()
DAY = '2026-12-16'
NASTY = '<img src=x onerror=alert(1)> & "Goal"'


def steps(t):
    page, check, tap = t.page, t.check, t.tap
    card = lambda key: t.text(f'#dash > [data-dc="{key}"]')
    keys = lambda: page.evaluate("[...document.querySelectorAll('#dash > .dc.mini:not([hidden]),#dash > .dc[data-dc*=\":\"]:not([hidden])')].map(e=>e.dataset.dc)")
    def add(name, group=None):
        tap('#de-add', 50)
        page.evaluate("([n,g])=>[...document.querySelectorAll('#da-l button')].find(b=>b.textContent===n&&(!g||b.parentElement.previousElementSibling.textContent===g)).click()", [name, group])
        page.wait_for_timeout(50)

    t.visit(DAY)
    t.sign_up('cards@example.com')
    page.wait_for_timeout(300)
    tap('#sample', 1500)

    # what the pages say
    t.view('accounts')
    sizes = page.evaluate("Object.fromEntries([...document.querySelectorAll('#cards .card')].map(c=>[c.querySelector('b').textContent,c.querySelector('.num').textContent]))")
    t.view('plan')
    goals = page.evaluate("[...document.querySelectorAll('.gl')].map(g=>[g.querySelector('.gln').textContent,g.querySelector('.num').textContent,g.querySelector('.gla').textContent])")
    groceries = page.evaluate("document.querySelector('.bds[data-name=Groceries] .num').textContent")
    t.view('overview')
    worth, left, safe = t.text('#k-nw'), t.text('#k-left'), t.text('#sts-a')

    tap('#de-go')
    for name in ('Safe to spend', 'Net worth', 'Left to assign', goals[0][0], 'Rewards card', 'High-yield savings', 'Debts in all', 'Investments in all', 'Net worth over time', 'Groceries'):
        add(name)
    tap('#de-add')
    check('what is there is not offered again', [n for n in t.texts('#da-l button') if n in ('Groceries', 'Net worth', 'Debts in all')], [])
    tap('#da-x')
    tap('#de-ok')
    check('numbers', [safe in card('number:safe'), worth in card('number:worth'), left in card('number:left')], [True, True, True])
    goal_key = next(k for k in keys() if k.startswith('goal:'))
    check('goal', [goals[0][1] in card(goal_key), goals[0][2] in card(goal_key)], [True, True])
    accounts = [card(k) for k in keys() if k.startswith('account:')]
    check('accounts', [sizes['Rewards card'] in accounts[0], 'Owed' in accounts[0], sizes['High-yield savings'] in accounts[1]], [True, True, True])
    check('debts', [sizes['Car loan'] in card('debts'), sizes['Rewards card'] in card('debts'), '$9,260.98' in card('debts')], [True, True, True])
    check('category', groceries in card('category:cat:groceries'))
    check('the chart is drawn', page.evaluate("document.querySelector('#dc-nw polyline').getAttribute('points').length>5"))

    # taps lead to their page
    go = lambda key: (tap(f'#dash > [data-dc="{key}"] [data-to]'), page.evaluate('location.hash'))[1]
    seen = [go('debts')]
    t.view('overview')
    seen.append(go(goal_key))
    check('goals are open', page.is_visible('#goals'))
    t.view('overview')
    seen.append(go('worth'))
    check('trends are open', page.is_visible('#trends'))
    t.view('overview')
    check('pages', seen, ['#/accounts', '#/plan', '#/plan'])
    tap('#dash > [data-dc="number:safe"] button')
    check('how it was worked out', page.is_visible('#sf'))
    tap('#sf-x')
    tap('#dash > [data-dc=invested] button')
    check('without stocks it invites to add one', page.is_visible('#f-hold'))
    page.keyboard.press('Escape')

    # an earlier month
    tap('#prev')
    check('safe to spend is only about now', 'number:safe' in keys(), False)
    check('a category is about the month', 'This month' in card('category:cat:groceries'))
    tap('#next')

    # renamed, deleted, put back
    t.view('plan')
    tap('.gln')
    page.fill('#ed [name=name], #ed input[type=text], #ed input:not([type])', NASTY)
    tap('#ed .pri', 500)
    t.view('overview')
    check('a name is only ever text', [NASTY in card(goal_key), page.locator('#dash img').count()], [True, 0])
    tap('#de-go')
    check('also while editing', [f'Goal: {NASTY}' in t.text(f'[data-dc="{goal_key}"] .dce b'), page.locator('#dash img').count()], [True, 0])
    tap('#de-no')
    t.view('plan')
    tap('.gln')
    tap('#ed-d', 100)
    if page.is_visible('#ed'):
        tap('#ed-d', 400)
    t.view('overview')
    check('deleted: no card', goal_key in keys(), False)
    tap('#de-go')
    check('said while editing', 'This goal was deleted' in t.text(f'[data-dc="{goal_key}"] .dce'))
    tap('#de-no')
    tap('#undo', 500)
    check('undo brings it back', goal_key in keys())
    tap('#de-go')
    tap(f'[data-dc="{goal_key}"] [data-e=options]')
    tap(f'[data-dc="{goal_key}"] [data-e=remove]')
    check('removed for good, not hidden', [goal_key in keys(), page.is_visible('#de-off')], [False, False])
    tap('#de-no')

    # sizes, with huge amounts
    t.add_account('An account with a very long name that goes on', 'savings', '123456789.12')
    tap('#de-go')
    add('An account with a very long name that goes on')
    add('Watching')
    tap('#de-ok')
    t.fits('#dash .dc,#dash .dc *:not(svg *):not(.vh)', 'cards')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(200)
    check('side by side on a phone', page.evaluate("new Set([...document.querySelectorAll('#dash > .mini:not([hidden])')].slice(0,2).map(e=>Math.round(e.getBoundingClientRect().top))).size"), 1)
    page.set_viewport_size({'width': 1280, 'height': 900})

    # layouts
    for key, first in (('simple', 'numbers'), ('saver', 'numbers'), ('investor', 'invested'), ('debt', 'debts')):
        tap('#de-go')
        tap('#de-st')
        tap(f'[data-start={key}]')
        tap('#de-ok')
        shown = page.evaluate("[...document.querySelectorAll('#dash > .dc:not([hidden])')].map(e=>e.dataset.dc)")
        check(key, [shown[0], 'flow' in shown], [first, False])
        t.fits('#dash .dc,#dash .dc *:not(svg *):not(.vh)', key)

    # the limit
    tap('#de-go')
    for _ in range(20):
        tap('#de-add', 30)
        if not page.locator('#da-l button').count():
            break
        tap('#da-l button', 30)
    check('20 is the most', [page.evaluate("document.querySelectorAll('#dash > .dc:not([hidden])').length"), '20 cards is the most' in t.text('#da-l')], [20, True])
    tap('#da-x')
    tap('#de-off [data-show]')
    check('also when showing a hidden one', [page.evaluate("document.querySelectorAll('#dash > .dc:not([hidden])').length"), '20 cards is the most' in t.text('#toast'), page.is_visible('[data-dc=attention]')], [20, True, True])
    tap('#de-ok')

    # all hidden
    page.evaluate("document.querySelector('#lo-dr').click()")
    page.wait_for_timeout(300)
    tap('#de-go')
    for key in ('numbers', 'flow', 'upcoming', 'buckets', 'latest'):
        tap(f'[data-dc={key}] > .dce [data-e=options]', 50)
        tap(f'[data-dc={key}] > .dce [data-e=hide]', 50)
    tap('#de-ok')
    page.evaluate("document.querySelector('#chk-tour').click()")
    page.wait_for_timeout(300)
    check('the tour still has a place to start', t.text('#tour-h'), 'Your dashboard')
    tap('#tour-x')
    page.evaluate("document.querySelector('#undo').click()")
    page.wait_for_timeout(300)
    t.view('overview')
    tap('#de-go')
    tap('#de-st')
    tap('[data-start=debt]')
    tap('#de-ok')

    # nothing readable stays behind the lock
    tap('#lockb')
    check('locked: no card and no name is left', [page.locator('#dash > .mini').count(), [w for w in ('Checking', 'savings', 'Groceries', 'Goal', '9,260') if w in t.text('#dash')]], [0, []])
    t.unlock()
    check('back after unlocking', page.locator('#dash > .mini').count() > 2)


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

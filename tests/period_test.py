"""Budgets from payday to payday: the offer, switching, moving around, words, undo, reload, sizes."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    label = lambda: ' '.join(text('#mlabel').split())

    def log(kind, fields, selects=None):
        tap('#nv-add', 80)
        tap(f'.tabs button[data-t={kind}]', 80)
        for selector, value in (selects or {}).items():
            page.select_option(selector, value)
        for selector, value in fields.items():
            page.fill(selector, value)
        tap('#e-go' if kind == 'exp' else '#f-pay .pri', 500)

    t.visit('2027-01-01')
    t.sign_up('ann@example.com')
    t.add_account('Chase', 'checking', '1000')
    t.view('overview')
    check('no offer without a paycheck', page.is_visible('#prc'), False)
    t.view('plan', 'plans')
    page.select_option('#pr-by', 'pay')
    page.wait_for_timeout(400)
    check('needs a paycheck first', [text('#pr-n'), 'Jan' in label()], ['Add your paycheck first. Until then, each budget is one calendar month.', True])
    tap('#undo', 400)
    check('undone', page.input_value('#pr-by'), 'month')

    log('pay', {'#p-date': '2026-12-24', '#p-src': 'Work', '#p-gross': '2000', '#p-tax': '400'}, {'#p-rep': 'biweekly'})
    log('pay', {'#p-date': '2026-12-10', '#p-src': 'Work', '#p-gross': '2000', '#p-tax': '400'})
    log('exp', {'#e-date': '2026-12-28', '#e-desc': 'Groceries', '#e-amt': '100'}, {'#e-cat': 'needs'})
    log('exp', {'#e-date': '2026-12-20', '#e-desc': 'Old thing', '#e-amt': '40'}, {'#e-cat': 'wants'})
    t.view('overview')
    check('January starts empty', [label(), text('#k-net'), text('#k-sp')], ["Jan 2027’27", '$0', '$0'])
    check('offered', text('#prc-n'), 'You are paid every 2 weeks. This one would run Dec 24 – Jan 6.')
    t.fits('#prc,#prc *', 'offer')
    tap('#prc-y', 600)
    check('one budget', [label(), text('#k-net'), text('#k-sp')], ['Dec 24 – Jan 6', '$1,600', '$100'])
    check('words', page.evaluate("[...document.querySelectorAll('[data-tp]')].map(e=>e.textContent)"), ['this pay period'] * 3)
    check('not offered again', page.is_visible('#prc'), False)
    t.fits('.top,.mon,#mlabel,.mon button,#meb,.kg>*', 'overview-paydays')
    t.view('plan', 'plans')
    check('plan', [text('#pv [data-s=month]'), text('#b-needs-t'), 'about' in text('#b-needs-n')], ['This pay period', 'of $800', True])
    check('the choice', [page.input_value('#pr-by'), page.is_visible('#pr-r'), page.evaluate("document.querySelector('#pr-r').selectedOptions[0].textContent")], ['pay', True, 'Work, every 2 weeks'])
    tap('.seg [data-m=amt]', 500)
    check('dollars are for a month', [page.input_value('#t-needs'), text('#b-needs-t')], ['1733', 'of $800'])
    check('never more than the check', 'more than this check' in text('#pl-c'), False)
    check('and says so', '$1,000 a month is about $462 in each pay period' in text('#pl-u'))
    t.fits('#plans .prs,#plans .prs *,#usual *', 'plan-paydays')
    tap('.seg [data-m=pct]', 500)
    check('and back', [page.input_value('#t-needs'), text('#b-needs-t')], ['50', 'of $800'])

    tap('#prev', 300)
    check('the one before', [label(), text('#pv [data-s=month]')], ['Dec 10 – Dec 23', 'Dec 10 – Dec 23'])
    t.view('activity')
    check('its expenses', page.evaluate("[...document.querySelectorAll('#xt td.a b')].map(b=>b.textContent)"), ['Old thing'])
    t.view('accounts')
    check('its account moves', text('.card .cm span'), 'Dec 10 – Dec 23')
    tap('#next', 300)
    tap('#next', 300)
    t.view('activity')
    check('the next, empty', [label(), 'this pay period' in text('#xt')], ['Jan 7 – Jan 20', True])
    tap('#prev', 300)

    t.visit('2027-01-01')
    check('kept after a reload', label(), 'Dec 24 – Jan 6')
    t.visit('2027-01-07')
    page.wait_for_timeout(600)
    t.view('overview')
    check('payday starts the next', [label(), text('#k-net')], ['Jan 7 – Jan 20', '$1,600'])
    t.view('plan', 'plans')
    page.select_option('#pr-r', 'any')
    page.wait_for_timeout(500)
    check('by logged checks', [label(), text('#k-net') if page.is_visible('#k-net') else ''], ['Jan 7 – now', ''])
    page.select_option('#pr-by', 'month')
    page.wait_for_timeout(500)
    check('back to months', [label(), page.is_visible('#pr-r')], ["Jan 2027’27", False])
    tap('#undo', 500)
    check('undo', label(), 'Jan 7 – now')

    # one paycheck logged, not repeating: nothing is guessed, it asks
    t.visit('2027-01-01')
    page.evaluate("document.querySelector('#clear').click()")
    page.wait_for_timeout(200)
    page.evaluate("document.querySelector('#clear').click()")
    page.wait_for_timeout(900)
    tap('#nv-add', 80)
    tap('.tabs button[data-t=pay]', 80)
    for box, value in (('#p-date', '2026-12-24'), ('#p-src', 'Work'), ('#p-net', '1600')):
        page.fill(box, value)
    page.select_option('#p-rep', '')
    tap('#f-pay .pri', 700)
    t.view('plan', 'plans')
    page.select_option('#pr-by', 'pay')
    page.wait_for_timeout(500)
    check('asks how often', [label(), page.is_disabled('#next'), page.is_visible('#pr-e'), text('#pr-n')], ['Dec 24 – now', True, True, 'Say how often you are paid, so this budget ends the day before your next paycheck.'])
    t.fits('.prs,.prs label,.prs select', 'how-often')
    page.select_option('#pr-e', 'biweekly')
    page.wait_for_timeout(500)
    check('then knows the days', [label(), page.is_disabled('#next')], ['Dec 24 – Jan 6', False])
    tap('#next', 300)
    check('and the next ones', label(), 'Jan 7 – Jan 20')
    page.select_option('#pr-by', 'month')
    page.wait_for_timeout(400)
    page.select_option('#pr-by', 'pay')
    page.wait_for_timeout(400)
    check('remembered', [label(), page.input_value('#pr-e')], ['Dec 24 – Jan 6', 'biweekly'])
    check('no errors', page.locator('#bad').is_visible(), False)


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

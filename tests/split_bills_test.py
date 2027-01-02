"""Repeating bills shared with others: the IOUs they make by themselves, those that vary, editing, two devices, sizes."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    ious = lambda: page.evaluate("[...document.querySelectorAll('#ot tr')].map(r=>[...r.cells].slice(0,3).map(c=>c.textContent))")
    rules = lambda: t.texts('#recl .rrow .m')

    def form(desc, amount, date, freq='', bucket='needs', vary=False):
        tap('#nv-add', 80)
        tap('.tabs button[data-t=exp]', 80)
        page.fill('#e-date', date)
        page.fill('#e-desc', desc)
        page.fill('#e-amt', amount)
        page.select_option('#e-cat', bucket)
        page.select_option('#e-from', label='Chase')
        page.select_option('#e-rep', freq)
        if vary:
            page.check('#e-vary')

    def share(*people):
        page.check('#e-sh')
        for i, (who, amount) in enumerate(people):
            if i:
                page.click('#e-ppl [data-more]')
            page.fill(f'#e-ppl-w{i}', who)
            page.fill(f'#e-ppl-a{i}', amount)

    def edit_rule(name):
        t.view('activity')
        page.evaluate("n=>[...document.querySelectorAll('#recl .rrow')].find(r=>r.querySelector('b').textContent===n).click()", name)
        page.wait_for_selector('#ed[open]')

    t.visit('2026-12-10')
    t.sign_up('ann@example.com')
    t.add_account('Chase', 'checking', '5000')
    t.view('plan')
    form('Rent', '1000', '2026-12-01', 'monthly')
    share(('Sam <b>', '400'), ('Jess', ''))
    tap('#e-go', 800)
    check('the first one makes its IOUs', ious(), [['Sam <b>', 'Rent', '$400.00'], ['Jess', 'Rent', '$300.00']])
    t.view('plan')
    check('only your share counts', text('#b-needs-a'), '$300')
    t.view('activity')
    check('listed with who', rules()[0].endswith('split with Sam <b>, Jess'))
    form('Internet', '', '2026-12-15', 'monthly', vary=True)
    share(('Sam', ''))
    tap('#e-go', 800)
    check('an amount not known yet is fine', len(rules()), 2)
    t.view('overview')
    page.click('#up-r [data-days="30"]')
    check('coming up shows all that leaves', [r for r in t.texts('#up-l .rc') if 'Rent' in r and '$1,000.00' in r] != [])

    # the month turns, the bills come
    t.visit('2027-01-02')
    page.wait_for_timeout(800)
    check('the next rent too', [i[0] for i in ious() if i[1] == 'Rent'], ['Sam <b>', 'Jess', 'Sam <b>', 'Jess'])
    t.answer()
    check('asks, and says who shares', 'Split with Sam.' in text('#blc'))
    page.fill('#bl-amt', '61')
    tap('#bl-go', 800)
    check('its IOU', [i for i in ious() if i[1] == 'Internet'], [['Sam', 'Internet', '$30.50']])
    tap('#undo', 800)
    t.answer()
    check('undo takes it away', [[i for i in ious() if i[1] == 'Internet'], page.is_visible('#blc')], [[], True])
    page.fill('#bl-amt', '61')
    tap('#bl-go', 800)
    t.visit('2027-01-02')
    page.wait_for_timeout(700)
    check('opening again adds nothing', len(ious()), 5)

    # a bill already logged and split by hand keeps its own IOU when it is matched
    t.visit('2027-01-16')
    page.wait_for_timeout(700)
    form('Internet', '70', '2027-01-15')
    share(('Lee', '10'))
    tap('#e-go', 800)
    t.view('overview')
    t.answer()
    tap('#bl-use', 900)
    check('matched: the hand-made IOU stays, no second one', [i for i in ious() if i[1] == 'Internet'], [['Sam', 'Internet', '$30.50'], ['Lee', 'Internet', '$10.00']])
    shares = "[...document.querySelectorAll('#xt tr')].filter(r=>/Internet/.test(r.textContent)).map(r=>/Your share \\$([\\d.]+)/.exec(r.textContent)?.[1])"
    t.view('activity')
    check('and still counts', page.evaluate(shares), ['60.00'])
    tap('#undo', 800)
    check('also after undo', page.evaluate(shares), ['60.00'])
    t.view('overview')
    t.answer()
    tap('#bl-use', 900)

    # editing
    edit_rule('Rent')
    check('who shares it is shown', [page.is_checked('#ed-share'), page.input_value('#ed-people-w0'), page.input_value('#ed-people-a0'), page.input_value('#ed-people-a1'), text('#ed-people [role=status]')], [True, 'Sam <b>', '400', '', 'Your share: $300.00'])
    t.fits('#ed,#ed-f,#ed .ppr,#ed .ppr>*', 'split-bill')
    page.fill('#ed-people-a0', '1200')
    tap('#ed-s', 300)
    check('not more than it costs', text('#ed-e'), 'Their parts add up to more than $1,000.00.')
    page.select_option('#ed-cat', 'savings')
    check('not for savings', [page.is_visible('#ed-share'), page.is_visible('#ed-people')], [False, False])
    page.select_option('#ed-cat', 'needs')
    page.fill('#ed-people-a0', '500')
    tap('#ed-s', 700)
    edit_rule('Rent')
    check('kept', page.input_value('#ed-people-a0'), '500')
    page.uncheck('#ed-share')
    tap('#ed-s', 700)
    check('no longer split', [r for r in rules() if 'Jess' in r], [])
    count = len(ious())
    t.visit('2027-02-02')
    page.wait_for_timeout(800)
    check('so no more IOUs', len(ious()), count)
    edit_rule('Rent')
    page.click('#lockf') if page.is_visible('#lockf') else page.evaluate("document.querySelector('#lockf').click()")
    page.wait_for_timeout(400)
    check('nothing left behind when locked', page.evaluate("document.querySelector('#ed-f').innerHTML"), '')


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

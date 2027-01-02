"""Setting aside for big bills: the list on Plan, what it changes and what it leaves alone, undo, reload, sizes."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def log(kind, fields, selects=None):
        tap('#nv-add', 80)
        tap(f'.tabs button[data-t={kind}]', 80)
        for selector, value in (selects or {}).items():
            page.select_option(selector, **({'label': value} if selector == '#e-from' else {'value': value}))
        for selector, value in fields.items():
            page.fill(selector, value)
        tap('#e-go' if kind == 'exp' else '#f-pay .pri', 700)

    t.visit('2027-01-08')
    t.sign_up('ann@example.com')
    t.add_account('Chase', 'checking', '2000')
    log('pay', {'#p-date': '2027-01-07', '#p-src': 'Work', '#p-gross': '2000', '#p-tax': '400'}, {'#p-rep': 'biweekly'})
    log('exp', {'#e-date': '2027-02-01', '#e-desc': 'Rent', '#e-amt': '1350'}, {'#e-rep': 'monthly', '#e-cat': 'needs', '#e-from': 'Chase'})
    log('exp', {'#e-date': '2027-01-09', '#e-desc': 'Gym <b>', '#e-amt': '10'}, {'#e-rep': 'weekly', '#e-cat': 'wants', '#e-from': 'Chase'})
    t.view('plan')
    check('not by month', page.is_visible('#sa'), False)
    page.click('#pv [data-s=plans]')
    page.select_option('#pr-by', 'pay')
    page.wait_for_timeout(500)
    page.click('#pv [data-s=month]')
    rows = lambda: page.evaluate("[...document.querySelectorAll('.sas p')].map(p=>p.textContent)")
    check('lists what comes less often than pay', rows(), ['Rent$1,350.00 due Feb 1, counted all at once.'])
    check('nothing yet', text('#b-needs-a'), '$0')
    tap('[data-sas]', 600)
    check('half counts now', [text('#b-needs-a'), rows()], ['$675', ['Rent$1,350.00 due Feb 1, in 2 parts of about $675.00. $675.00 set aside so far.']])
    check('keeps the keyboard there', page.evaluate("document.activeElement.dataset.sas===document.querySelector('[data-sas]').dataset.sas"))
    check('by category', 'Housing' in text('#bd-l') and '$675' in text('#bd-l'))
    t.fits('#sa,.sas,.sas *', 'set-aside')
    on_plan = text('.bds[data-name=Housing] .num')
    t.view('overview')
    tap('#de-go')
    tap('#de-add')
    page.evaluate("[...document.querySelectorAll('#da-l button')].find(b=>b.textContent==='Housing').click()")
    tap('#de-ok', 500)
    card = lambda: text('#dash > [data-dc="category:cat:housing"] .num')
    check('a card on Overview says what Plan says', [card(), on_plan], ['$675', '$675'])
    t.view('overview')
    tap('#sts', 300)
    check('safe to spend holds it', 'Set aside for bills after payday-$675.00' in text('#sf-l').replace('−', '-').replace('\n', ''), True)
    check('and says so', 'Spent or set aside so far' in text('#sf-l'))
    tap('#sf-x')
    t.view('activity')
    check('nothing was logged', 'Rent' in text('#xt'), False)
    t.view('plan')
    tap('#next', 300)
    check('the other half in the next', text('#b-needs-a'), '$675')
    t.view('overview')
    check('also on the card', card(), '$675')
    tap('#prev', 300)
    t.visit('2027-02-05')
    page.wait_for_timeout(700)
    t.view('plan')
    check('still on after opening it again', page.get_attribute('[data-sas]', 'aria-pressed'), 'true')
    check('paid: half of the next one', text('#b-needs-a'), '$675')
    t.view('accounts')
    check('the account paid all of it: 2000 + 3 checks - rent - 4 times the gym', '$5,410.00' in text('.card'))
    t.view('plan')
    tap('[data-sas]', 500)
    check('off again', [text('#b-needs-a'), page.get_attribute('[data-sas]', 'aria-pressed')], ['$0', 'false'])
    tap('#undo', 500)
    check('undo', text('#b-needs-a'), '$675')


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

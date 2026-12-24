"""Quick add: one line fills in the form, and only Add (or Enter) saves it."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    form = lambda: [page.input_value(f'#e-{b}') for b in ('desc', 'amt', 'date', 'cat', 'sub')] + [page.evaluate("document.querySelector('#e-from').selectedOptions[0].text"), page.is_checked('#e-back')]
    rows = lambda: page.locator('#xt tr[data-ed]').count()
    t.visit('2026-12-24')
    t.sign_up('quick@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Visa', 'credit', '0')
    t.view('activity')
    page.click('#nv-add')
    check('ready to type', page.evaluate('document.activeElement.id'), 'e-quick')
    page.keyboard.type('coffee 4.50 yesterday')
    check('fills in the rest', form(), ['Coffee', '4.5', '2026-12-23', 'wants', 'Dining out', 'Checking', False])
    check('says what it understood', text('#e-qs'), 'Coffee $4.50 · Wednesday, Dec 23, 2026 · Dining out · from Checking')
    page.wait_for_timeout(300)
    check('nothing saved yet', rows(), 0)
    page.keyboard.press('Enter')
    page.wait_for_timeout(600)
    check('Enter saves', [rows(), 'Coffee' in text('#xt'), '$4.50' in text('#xt'), 'Dec 23' in text('#xt')], [1, True, True, True])

    page.click('#nv-add')
    check('starts clean', [page.input_value('#e-quick'), text('#e-qs'), page.input_value('#e-date')], ['', '', '2026-12-24'])
    page.fill('#e-quick', 'coffee')
    check('the usual price', form()[:3], ['Coffee', '4.5', '2026-12-24'])
    page.fill('#e-quick', 'coffee 6 with visa')
    check('unless given', [form()[1], form()[5]], ['6', 'Visa'])
    page.fill('#e-quick', 'coffee 6')
    check('account goes back', form()[5], 'Checking')
    page.fill('#e-quick', 'refund for coffee 6 with visa')
    check('refund', [form(), text('#e-go')], [['Coffee', '6', '2026-12-24', 'wants', 'Dining out', 'Visa', True], 'Add refund'])
    page.fill('#e-quick', '')
    check('emptied', [form(), text('#e-go')], [['', '', '2026-12-24', 'wants', '', 'Checking', False], 'Add expense'])

    page.fill('#e-quick', 'lamp')
    page.keyboard.press('Enter')
    check('needs an amount', [page.is_visible('#add'), text('#add-e'), 'no amount yet' in text('#e-qs')], [True, 'Add a description and an amount', True])
    page.fill('#e-quick', '<img src=x onerror=hacked=1> 40')
    check('only text', [page.evaluate('window.hacked'), page.locator('#e-qs img').count()], [None, 0])
    page.fill('#e-quick', 'lamp 40')
    page.select_option('#e-cat', 'needs')
    check('a choice below counts', 'Needs' in text('#e-qs') or 'No category' not in text('#e-qs'))
    page.fill('#e-quick', 'lamp 45')
    check('and stays while typing on', form()[3], 'needs')
    t.fits('#add label,#add button,#e-qs', 'quick')
    tap('#e-go', 600)
    check('added', [rows(), '$45.00' in text('#xt')], [2, True])
    page.click('#nv-add')
    page.fill('#e-quick', 'secret 9')
    tap('#lockb')
    check('nothing left when locked', [page.input_value('#e-quick'), text('#e-qs'), page.input_value('#e-desc')], ['', '', ''])


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

"""A whole line in "What was it?" fills in the form, here with the options open. short_add_test.py has them closed."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    name = lambda: text('#f-exp .smy b').split(' · ')[0]
    form = lambda: [name()] + [page.input_value(f'#e-{b}') for b in ('amt', 'date', 'cat', 'sub')] + [page.evaluate("document.querySelector('#e-from').selectedOptions[0].text"), page.is_checked('#e-back')]
    rows = lambda: page.locator('#xt tr[data-ed]').count()
    t.visit('2026-12-24')
    t.sign_up('quick@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Visa', 'credit', '0')
    t.view('activity')
    page.click('#nv-add')
    check('ready to type', page.evaluate('document.activeElement.id'), 'e-desc')
    page.keyboard.type('coffee 4.50 yesterday')
    check('fills in the rest', form(), ['Coffee', '4.5', '2026-12-23', 'wants', 'Dining out', 'Checking', False])
    check('says what it understood', text('#f-exp .smy'), 'Coffee · Wants · Dining outYesterday · from Checking Change')
    page.wait_for_timeout(300)
    check('nothing saved yet', rows(), 0)
    page.keyboard.press('Enter')
    page.wait_for_timeout(600)
    check('Enter saves', [rows(), 'Coffee' in text('#xt'), '$4.50' in text('#xt'), 'Dec 23' in text('#xt')], [1, True, True, True])

    page.click('#nv-add')
    check('starts clean', [page.input_value('#e-desc'), text('#f-exp .smy b'), page.input_value('#e-date')], ['', '', '2026-12-24'])
    page.fill('#e-desc', 'coffee')
    check('the usual price', form()[1:3], ['4.5', '2026-12-24'])
    page.fill('#e-desc', 'coffee 6 with visa')
    check('unless given', [form()[1], form()[5]], ['6', 'Visa'])
    page.fill('#e-desc', 'coffee 6')
    check('account goes back', form()[5], 'Checking')
    page.fill('#e-desc', 'refund for coffee 6 with visa')
    check('refund', [form(), text('#e-go')], [['Coffee', '6', '2026-12-24', 'wants', 'Dining out', 'Visa', True], 'Add refund'])
    page.fill('#e-desc', '')
    check('emptied', [form(), text('#e-go')], [['', '', '2026-12-24', 'wants', '', 'Checking', False], 'Add expense'])

    page.fill('#e-desc', 'lamp')
    page.keyboard.press('Enter')
    check('needs an amount', [page.is_visible('#add'), text('#add-e')], [True, 'Add a description and an amount'])
    page.fill('#e-desc', '<img src=x onerror=hacked=1> 40.00')
    check('only text', [page.evaluate('window.hacked'), page.locator('#f-exp .smy img').count()], [None, 0])
    page.fill('#e-desc', 'lamp 40.00')
    page.select_option('#e-cat', 'needs')
    check('a choice below counts', 'Needs' in text('#f-exp .smy b'))
    page.fill('#e-desc', 'lamp 45.00')
    check('and stays while typing on', form()[3], 'needs')
    t.fits('#add label,#add button', 'quick')
    tap('#e-go', 600)
    check('added', [rows(), '$45.00' in text('#xt')], [2, True])
    # the line leaves alone what was corrected by hand, and gives the account back afterwards
    page.click('#nv-add')
    page.fill('#e-desc', 'bread 5.00 with visa')
    page.fill('#e-date', '2026-12-20')
    page.fill('#e-desc', 'bread 5.00 with visa ')
    check('corrected date stays', page.input_value('#e-date'), '2026-12-20')
    tap('#e-go', 600)
    page.click('#nv-add')
    page.fill('#e-desc', 'soup 7.00')
    check('next one is from the usual account, on the day picked for several', form()[2:6:3], ['2026-12-20', 'Checking'])
    page.fill('#e-date', '2026-12-24')
    page.fill('#e-desc', 'refund shoes 30.00 dec 3 with visa')
    tap('#add-x')
    tap('#lockb')
    t.unlock()
    page.click('#nv-add')
    page.fill('#e-desc', 'Lunch')
    page.fill('#e-amt', '12')
    check('nothing left over after locking', [form()[2], form()[5], form()[6], text('#e-go')], ['2026-12-24', 'Checking', False, 'Add expense'])
    page.check('#e-back')
    tap('#add-x')
    t.view('overview')
    page.evaluate("document.querySelector('#up [data-repeat]').click()")
    check('a bill is not a refund', [page.is_checked('#e-back'), page.input_value('#e-rep')], [False, 'monthly'])
    tap('#add-x')
    page.click('#nv-add')
    page.fill('#e-desc', 'secret 9.00')
    tap('#lockb')
    check('nothing left when locked', [page.input_value('#e-desc'), text('#f-exp .smy b'), text('#f-exp .smy span')], ['', '', ''])


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

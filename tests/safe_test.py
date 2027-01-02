"""Safe to spend on Overview: the number, how it was worked out, when it hides, and every width."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def bill(name, amount, date, account='Checking'):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=exp]', 50)
        page.fill('#e-desc', name)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', 'needs')
        page.select_option('#e-from', label=account)
        page.select_option('#e-rep', 'monthly')
        tap('#e-go', 500)

    def paycheck(net, date, repeats=''):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=pay]', 50)
        page.fill('#p-src', 'Job')
        page.fill('#p-net', net)
        page.fill('#p-date', date)
        page.select_option('#p-rep', repeats)
        tap('#f-pay .pri', 500)

    dialog = lambda: ' | '.join(t.texts('#sf-l dl div'))
    t.visit('2026-12-10')
    t.sign_up('safe@example.com')
    t.view('overview')
    check('nothing without an account', page.is_visible('#sts'), False)
    t.add_account('Checking', 'checking', '2000.75')
    t.add_account('Visa', 'credit', '300')
    t.add_account('Rainy day', 'savings', '9000')
    t.view('overview')
    check('until the end of the month', [text('#sts-a'), text('#sts-n')], ['$1,700', 'until Dec 31, about $77 a day'])
    tap('#lockb')
    t.unlock()
    page.click('#sts')
    check('explained again after unlocking', 'Checking and cash$2,000.75' in text('#sf-l'))
    check('says why it is not payday', ['No next paycheck' in text('#sf-h'), text('#sf-add'), 'plan is not counted yet' in text('#sf-l')], [True, 'Add your paycheck', True])
    page.click('#sf-add')
    check('straight to the paycheck form', [page.is_visible('#p-net'), page.is_visible('#sf')], [True, False])
    tap('#add-x')
    paycheck('1500', '2026-12-04')
    paycheck('1500', '2026-12-18', 'biweekly')
    page.click('#sts')
    check('warns that no bills are set up', ['too high' in text('#sf-h'), text('#sf-add')], [True, 'Add a bill'])
    page.click('#sf-x')
    bill('Phone', '60', '2026-12-15')
    bill('Rent', '900', '2027-01-01')
    # three paychecks land in December (the one for Jan 1 comes on Dec 31): 3600 - 60 = 3540, and 8 of 22 days of it
    check('the plan is lower', [text('#sts-a'), text('#sts-n')], ['$1,287', 'until payday, Dec 18, about $160 a day'])
    page.click('#sts')
    check('worked out', dialog(), 'Checking and cash$3,500.75 | Bills before payday−$60.00 | Owed on credit cards−$300.00 | Left in your accounts$3,140.75 | Needs and Wants this month, with pay still to come$3,600.00 | Spent so far$0.00 | Bills still to come−$60.00 | Kept for after payday (14 of 22 days)−$2,252.73 | Left in your plan$1,287.27')
    check('the lower one stands out', [t.texts('#sf-l dl.low .tot dt'), text('#sf-h'), page.is_visible('#sf-add')], [['Left in your plan'], '', False])
    check('savings nowhere', '9,000' in text('#sf'), False)
    t.fits('#sf,#sf dl,#sf dt,#sf dd,#sf p', 'why')
    page.click('#sf-x')
    t.fits('#sts,#sts *,.hero .num', 'safe')
    tap('#prev')
    check('not next to another month', page.is_visible('#sts'), False)
    tap('#next')
    bill('Car', '3200', '2026-12-16')
    check('short', [text('#sts-a'), text('#sts-n')], ['$0', 'Bills and cards need $59.25 more than you have until payday, Dec 18'])
    page.focus('#sts')
    page.keyboard.press('Enter')
    check('opens from the keyboard', page.is_visible('#sf'))
    tap('#lockb')
    check('nothing left when locked', [text('#sts-a'), text('#sf-l'), page.is_visible('#sf')], ['', '', False])
    t.unlock()
    check('back after unlocking', text('#sts-a'), '$0')
    page.click('#sts')
    check('and so is how it was worked out', 'Checking and cash$3,500.75' in text('#sf-l'))
    page.click('#sf-x')


with sync_playwright() as pw:
    Suite(pw.chromium.launch().new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

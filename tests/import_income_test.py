"""Money in from bank files: dividends, pay, transfers and card payments, and never the same money twice."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()
SAVINGS = '''Date,Description,Amount
12/18/2026,DIVIDEND EARNED,12.61
12/11/2026,DIVIDEND EARNED,12.50
12/15/2026,TRANSFER FROM CHECKING,200.00
12/14/2026,TRANSFER REF 88,30.00
12/12/2026,ZELLE FROM SAM,40.00
12/10/2026,TRANSFER TO CHECKING,-50.00
'''
CHECKING = '''Date,Description,Amount
12/15/2026,TRANSFER TO SAVINGS,-200.00
12/10/2026,TRANSFER FROM SAVINGS,50.00
12/18/2026,ACME PAYROLL,950.00
12/16/2026,VISA CARD PAYMENT,-80.00
'''
VISA = '''Date,Description,Type,Amount
12/17/2026,PAYMENT THANK YOU,Payment,80.00
12/15/2026,BLUE LANTERN,Sale,-60.00
'''


def steps(t):
    page, check, tap, text, texts = t.page, t.check, t.tap, t.text, t.texts
    card = lambda name: page.evaluate("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).textContent.replace(/\\s+/g,' ')", name)
    row = lambda name: page.evaluate("""n=>{const r=[...document.querySelectorAll('#im-l .imr')].find(r=>r.textContent.includes(n));return [r.querySelector('input').checked,...[...r.querySelectorAll('select')].map(s=>s.selectedOptions[0].text)]}""", name)
    note = lambda name: page.evaluate("n=>[...document.querySelectorAll('#im-l .imr')].find(r=>r.textContent.includes(n)).querySelector('small').textContent", name)

    def choose(body, account):
        tap('#expenses [data-import]')
        page.set_input_files('#im-f', {'name': 'x.csv', 'mimeType': 'text/csv', 'buffer': body.encode()})
        page.wait_for_selector('#im-l .imr')
        page.select_option('#im-a', label=account)
        page.wait_for_timeout(150)

    def save(moves):
        page.click('#im-bn' if moves else '#im-by')
        page.click('#im-go')
        page.wait_for_selector('#im', state='hidden')
        page.wait_for_timeout(400)

    t.visit('2026-12-11')
    t.sign_up('income@example.com')
    t.add_account('Checking', 'checking', '1000')
    t.add_account('Savings', 'savings', '500')
    t.add_account('Visa', 'credit', '100')
    # a dividend that repeats, and pay that is asked for
    tap('#nv-add', 50)
    tap('.tabs button[data-t=in]', 50)
    page.fill('#i-src', 'Dividend')
    page.fill('#i-amt', '12.50')
    page.select_option('#i-to', label='Savings')
    page.select_option('#i-rep', 'weekly')
    tap('#f-in .pri', 700)
    tap('#nv-add', 50)
    tap('.tabs button[data-t=pay]', 50)
    page.fill('#p-src', 'Acme')
    page.fill('#p-date', '2026-12-18')
    page.press('#p-date', 'Tab')
    page.fill('#p-net', '900')
    page.select_option('#p-rep', 'biweekly')
    page.check('#p-vary')
    tap('#f-pay .pri', 700)
    t.visit('2026-12-20')
    check('to start with', ['$525.00' in card('Savings'), page.is_visible('#qst')], [True, True])

    t.view('activity')
    choose(SAVINGS, 'Savings')
    check('groups', texts('#im-l h3'), ['Sorted for you 1', 'Money in 1', 'From your other accounts 2', 'Already logged 2'])
    check('a different amount is said, not added', [row('Dec 18')[0], note('Dec 18')], [False, 'Dec 18 · Dividend, Dec 18, as $12.50'])
    check('the usual one is logged', row('Dec 11')[0], False)
    check('from checking', row('Transfer From Checking'), [True, 'Transfer', 'Checking'])
    check('unclear: asks first', [row('Transfer Ref'), 'choose where it came from' in note('Transfer Ref')], [[False, 'Transfer', 'Not tracked'], True])
    check('from a person', row('Zelle From Sam'), [True, 'Money in, just saved'])
    check('the sum says both ways', text('#im-go'), 'Import 3 · $50.00 out, $240.00 in')
    t.fits('#im .ims, #im .imr, #im-go', 'import')
    clipped = '''[...document.querySelectorAll('#im [data-im=as]')].filter(box=>{const s=getComputedStyle(box),pen=document.createElement('canvas').getContext('2d');pen.font=s.font;
      return pen.measureText(box.selectedOptions[0].text).width>box.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight)}).length'''
    for width in (320, 360, 390, 1280):
        page.set_viewport_size({'width': width, 'height': 844})
        check(f'what it is can be read at {width}', page.evaluate(clipped), 0)
    page.set_viewport_size({'width': 1280, 'height': 900})
    if t.shots:
        for width in (320, 390, 1280):
            page.set_viewport_size({'width': width, 'height': 844})
            page.evaluate("document.querySelector('#im').scrollTo(0, 420)")
            page.wait_for_timeout(200)
            page.screenshot(path=f'{t.shots}/lower-{width}.png')
        page.set_viewport_size({'width': 1280, 'height': 900})
    page.locator('#im-l .imr', has_text='Transfer Ref').locator('[data-im=as]').select_option('plan')
    check('may be something else', row('Transfer Ref'), [False, 'Money in, to budget'])
    page.locator('#im-l .imr', has_text='Transfer Ref').locator('[data-im=as]').select_option('move')
    page.locator('#im-l .imr', has_text='Transfer Ref').locator('[data-im=source]').select_option(label='Checking')
    check('choosing the account ticks it', row('Transfer Ref'), [True, 'Transfer', 'Checking'])
    page.locator('#im-l .imr', has_text='Transfer Ref').locator('input').uncheck()
    check('question', 'already count these entries?' in text('#im-bq'))
    save(True)
    check('balances', ['$715.00' in card('Savings'), '$850.00' in card('Checking')], [True, True])
    check('saving counts, the rest does not', text('#k-sp'), '$200')
    tap('#undo', 700)
    check('undo takes all of it back', ['$525.00' in card('Savings'), '$1,000.00' in card('Checking'), 'Zelle' in text('#it')], [True, True, False])
    choose(SAVINGS, 'Savings')
    save(True)

    # the other side of the same moves, and the pay Overview asks for
    choose(CHECKING, 'Checking')
    check('both moves are known', [row('Transfer To Savings')[0], row('Transfer From Savings')[0]], [False, False])
    check('pay answers the question', [row('Acme'), note('Acme')], [[True, 'Paycheck'], 'Dec 18 · you were asked for this'])
    save(True)
    check('paid', ['$1,720.00' in card('Checking'), '$20.00' in card('Visa')], [True, True])
    t.view('overview')
    check('nobody asks again', page.is_visible('#qst'), False)
    check('take-home', text('#k-net'), '$950')

    # the card's own file
    t.view('activity')
    choose(VISA, 'Visa')
    check('the payment is known', row('Payment Thank You')[0], False)
    save(True)
    check('only the purchase', ['$80.00' in card('Visa'), '$1,720.00' in card('Checking')], [True, True])
    for body, account in ((SAVINGS, 'Savings'), (CHECKING, 'Checking'), (VISA, 'Visa')):
        choose(body, account)
        left = page.evaluate("[...document.querySelectorAll('#im-l .imr input:checked')].length")
        check(f'{account} again adds nothing', left, 0)
        page.click('#im-x')

    # keeping the balance as it is
    choose('Date,Description,Amount\n12/19/2026,TRANSFER FROM CHECKING,100\n12/19/2026,GIFT,7\n12/02/2026,SHOP,-1\n', 'Savings')
    save(False)
    check('all balances stay', ['$715.00' in card('Savings'), '$1,720.00' in card('Checking')], [True, True])


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

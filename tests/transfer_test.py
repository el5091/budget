"""The Transfer tab: what each direction counts as, swapping, card payments and repeats."""
import sys
from playwright.sync_api import sync_playwright
from harness import Suite, serve

serve()


def steps(t):
    page, check, tap, text, texts = t.page, t.check, t.tap, t.text, t.texts
    card = lambda name: page.evaluate("n=>[...document.querySelectorAll('.card')].find(c=>c.textContent.includes(n)).textContent.replace(/\\s+/g,' ')", name)
    chosen = lambda s: page.evaluate("s=>document.querySelector(s).selectedOptions[0].text", s)
    has = lambda name, amount: amount in card(name)

    def form(origin=None, to=None):
        tap('#nv-add', 50)
        tap('.tabs button[data-t=move]', 100)
        if origin:
            page.select_option('#t-from', label=origin)
        if to:
            page.select_option('#t-to', label=to)

    def move(origin, to, amount):
        form(origin, to)
        page.fill('#t-amt', amount)
        tap('#f-move .pri', 600)

    t.visit('2026-12-10')
    t.sign_up('move@example.com')
    t.add_account('Checking', 'checking', '1000')
    form()
    check('needs two accounts', text('#t-hint'), 'Add a second account first, under Account.')
    page.click('#add-x')
    t.add_account('Savings', 'savings', '500')
    t.add_account('Broker', 'invest', '100')
    t.add_account('Visa', 'credit', '200')

    form()
    check('never into the same account', 'Checking' in texts('#t-to option'), False)
    check('never out of a card', 'Visa' in texts('#t-from option'), False)
    tap('#f-move .pri')
    check('asks for the accounts', text('#add-e'), 'Choose where the money leaves and where it goes')
    page.select_option('#t-to', label='Savings')
    tap('#f-move .pri')
    check('asks for the amount', text('#add-e'), 'Add an amount')
    check('into savings can count as saving', [page.is_visible('#t-save'), page.is_checked('#t-save'), text('#t-svl')], [True, True, 'Count it toward Savings in my plan'])
    page.select_option('#t-rep', 'monthly')
    t.fits('#f-move label, #f-move p', 'transfer')
    page.select_option('#t-rep', '')
    for width in (320, 390, 1280):
        page.set_viewport_size({'width': width, 'height': 844})
        hidden = page.evaluate("(()=>{const b=document.querySelector('#add').getBoundingClientRect();return [...document.querySelectorAll('.tabs button')].filter(e=>e.getBoundingClientRect().right>b.right-10).map(e=>e.textContent)})()")
        check(f'every tab is in sight at {width}', hidden, [])
        if t.shots:
            page.screenshot(path=f'{t.shots}/tabs-{width}.png')
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.select_option('#t-from', label='Savings')
    check('choosing the other one swaps them', [chosen('#t-from'), chosen('#t-to')], ['Savings', 'Checking'])
    check('out of savings only moves', [page.is_visible('#t-save'), text('#t-hint')], [False, 'It only moves. Nothing is counted as spent or saved.'])
    page.click('#add-x')

    move('Savings', 'Checking', '50')
    check('both balances', [has('Savings', '$450'), has('Checking', '$1,050')], [True, True])
    check('not spent', text('#k-sp'), '$0')
    check('net worth is the same', text('#k-nw'), '$1,400')
    check('in Latest', texts('#ov-r .rc')[0], 'Savings to CheckingDec 10 · Transfer$50.00')

    move('Checking', 'Savings', '100')
    check('saving counts', [text('#k-sp'), has('Savings', '$550')], ['$100', True])
    form('Checking', 'Savings')
    page.uncheck('#t-save')
    check('says so when it does not', text('#t-hint'), 'It only moves. Nothing is counted as spent or saved.')
    page.fill('#t-amt', '10')
    page.fill('#t-note', 'Put back')
    tap('#f-move .pri', 600)
    check('unticked: only moved', [text('#k-sp'), has('Savings', '$560'), 'Put back' in texts('#ov-r .rc')[0]], ['$100', True, True])
    form('Checking', 'Broker')
    check('the tick is back, for investments', [page.is_checked('#t-save'), text('#t-svl')], [True, 'Count it toward Investments in my plan'])
    page.select_option('#t-from', label='Savings')
    check('saved already, so no tick', page.is_visible('#t-save'), False)
    page.click('#add-x')

    form('Checking', 'Visa')
    check('a card is paid down', 'pays down Visa' in text('#t-hint'))
    page.fill('#t-amt', '200')
    tap('#f-move .pri', 600)
    check('card is clear and nothing was spent', ['$0' in card('Visa'), text('#k-sp'), 'Visa payment' in texts('#ov-r .rc')[0]], [True, '$100', True])

    form('Checking', 'Savings')
    page.fill('#t-amt', '25')
    page.select_option('#t-rep', 'weekly')
    tap('#f-move .pri', 900)
    check('repeats', [any('Checking to Savings' in r and 'Dec 17' in r for r in texts('#up-l .rc')), has('Savings', '$585')], [True, True])
    t.visit('2026-12-17')
    check('and logs itself', has('Savings', '$610'))

    t.view('activity')
    tap('#xf button[data-f=xfer]')
    check('under Transfers', len(texts('#xt tr')), 3)
    tap('#xt tr:nth-child(1)')
    check('edited as a transfer', text('#ed-t'), 'Edit transfer')
    tap('#ed-c')
    form('Checking', 'Savings')
    page.fill('#t-note', 'secret')
    page.click('#add-x')
    tap('#lockb', 600)
    check('cleared when locked', [page.input_value('#t-note'), texts('#t-to option')[1:]], ['', []])


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

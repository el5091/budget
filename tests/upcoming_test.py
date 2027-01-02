"""Coming up on Overview: bills ahead, whether accounts can cover them, on a pretend clock."""
import sys
from playwright.sync_api import sync_playwright
from harness import WEB, keep_options_open, serve

serve()
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
SIGN = 'velvet otter lantern quilt'
PHRASE = 'maple tugboat crimson fern'
passed = 0
failures = []


def check(name, got, want=True):
    global passed
    if got == want:
        passed += 1
    else:
        failures.append(f'{name}: got {got!r} want {want!r}')


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    context = browser.new_context(viewport={'width': 1280, 'height': 900})
    keep_options_open(context)
    context.set_default_timeout(6000)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:200]))
    wait = page.wait_for_timeout
    text = lambda selector: page.evaluate("s=>document.querySelector(s).textContent.replace(/\\s+/g,' ').trim()", selector)
    rows = lambda selector: page.evaluate("s=>[...document.querySelectorAll(s)].map(r=>[...r.children].map(c=>c.textContent).join(' | '))", selector)
    tap = lambda selector: page.evaluate('s=>document.querySelector(s).click()', selector)
    shot = lambda name: SHOTS and page.locator('#up').screenshot(path=f'{SHOTS}/{name}.png')

    def visit(day):
        context.clock.set_fixed_time(day + 'T12:00:00')
        page.goto(WEB)
        wait(1800)

    def add_account(name, kind, balance):
        tap('#nv-add')
        tap('.tabs button[data-t=acct]')
        page.fill('#a-name', name)
        page.select_option('#a-type', kind)
        page.fill('#a-bal', balance)
        tap('#f-acct .pri')
        wait(400)

    def fill_expense(name, amount, date, bucket='needs', source='Checking', to=None):
        page.fill('#e-desc', name)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', bucket)
        page.select_option('#e-from', label=source) if source else page.select_option('#e-from', '')
        if to:
            page.select_option('#e-to', label=to)

    def add_bill(*args, **kwargs):
        page.click('#up [data-add]')
        fill_expense(*args, **kwargs)
        tap('#f-exp .pri')
        wait(700)

    try:
        visit('2026-12-24')
        page.click('#au-sw')
        page.fill('#au-e', 'bills@example.com')
        page.fill('#au-p', SIGN)
        page.click('#au-go')
        page.wait_for_selector('#lk-p2')
        page.fill('#lk-p1', PHRASE)
        page.fill('#lk-p2', PHRASE)
        page.click('#lk-go')
        page.wait_for_selector('#su-go')
        page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        check('hidden until there is an account', page.is_visible('#up'), False)
        add_account('Checking', 'checking', '500')
        add_account('Savings', 'savings', '1000')
        add_account('Card', 'credit', '200')
        check('says what it is for when empty', 'Add rent' in text('#up-s'))
        shot('empty')

        # the button starts on every month, and other ways in do not keep that
        page.click('#up [data-add]')
        check('Add a bill starts on monthly', page.input_value('#e-rep'), 'monthly')
        tap('#add-x')
        tap('#nv-add')
        check('+ Add does not', page.input_value('#e-rep'), '')
        tap('#add-x')

        add_bill('Rent', '400', '2027-01-01')
        check('bill listed', rows('#up-l .rc'), ['RentJan 1 · Needs · from Checking | $400.00'])
        check('summary', text('#up-s'), '1 bill in the next 14 days, $400.00 in all.')
        check('enough', rows('.ua'), ['Checking$500.00 | Enough. Lowest is $100.00 on Jan 1.'])
        check('nothing logged yet', rows('#xt tr[data-ed]'), [])

        add_bill('Power', '150', '2027-01-03')
        check('short', rows('.ua'), ['Checking$500.00 | Runs short on Jan 3. Needs $50.00 more.'])
        check('short is marked', page.locator('.ua.short').count(), 1)
        add_bill('Card payment', '100', '2027-01-05', bucket='xfer', to='Card')
        check('short, and until when', rows('.ua'), ['Checking$500.00 | Runs short on Jan 3. Needs $150.00 more to get through Jan 5.'])
        check('a transfer is listed but is not a bill', text('#up-s'), '2 bills in the next 14 days, $550.00 in all.')
        add_bill('Stream', '10', '2027-01-06', bucket='wants', source='Card')
        check('a bill on a card does not touch checking', 'Needs $150.00' in text('.ua'))
        shot('short')

        # one-time expense dated ahead: listed as coming, and not already taken from the balance shown here
        tap('#nv-add')
        fill_expense('Dentist', '30', '2026-12-28', source='Savings')
        tap('#f-exp .pri')
        wait(700)
        check('dated ahead is listed first', rows('#up-l .rc')[0], 'DentistDec 28 · Needs · from Savings | $30.00')
        check('not counted twice', rows('.ua')[1], 'Savings$1,000.00 | Enough. Lowest is $970.00 on Dec 28.')

        # a paycheck that varies
        tap('#nv-add')
        tap('.tabs button[data-t=pay]')
        page.fill('#p-src', 'Job')
        page.fill('#p-net', '600')
        page.fill('#p-date', '2027-01-02')
        page.select_option('#p-to', label='Checking')
        page.select_option('#p-rep', 'biweekly')
        page.check('#p-vary')
        page.uncheck('#p-adj')
        tap('#f-pay .pri')
        wait(900)
        check('expected pay', [r for r in rows('#up-l .rc') if r.startswith('Job')], ['JobJan 2 · to Checking | about $600.00'])
        check('relies on it', rows('.ua')[0], 'Checking$500.00 | Enough if your paycheck comes in as expected. Lowest is $100.00 on Jan 1.')
        shot('mixed')

        page.click('#up-r [data-days="30"]')
        check('30 days', text('#up-s').startswith('4 bills in the next 30 days'))
        check('second paycheck shows', sum(r.startswith('Job') for r in rows('#up-l .rc')), 2)
        page.click('#up-r [data-days="14"]')

        # tapping opens the rule; pausing takes it off
        page.locator('#up-l .rc', has_text='Power').click()
        check('tap opens the repeating entry', text('#ed h2'), 'Edit repeating entry')
        tap('#ed-c')
        page.evaluate("[...document.querySelectorAll('.rrow')].find(r=>r.textContent.includes('Power')).querySelector('[data-tog]').click()")
        wait(600)
        check('paused is gone', any(r.startswith('Power') for r in rows('#up-l .rc')), False)

        tap('#prev')
        check('only on this month', page.is_visible('#up'), False)
        tap('#next')
        check('and back', page.is_visible('#up'))

        add_bill('<img src=x>', '1', '2027-01-07', source=None)
        check('names are plain text', page.locator('#up img').count(), 0)
        check('no account: says it is not checked', 'no account chosen' in rows('#up-l .rc')[-1])

        if SHOTS:
            page.locator('#up').scroll_into_view_if_needed()
        for scheme in ('light', 'dark'):
            page.emulate_media(color_scheme=scheme)
            for width in (320, 360, 390, 768, 1280):
                page.set_viewport_size({'width': width, 'height': 844})
                wait(150)
                fits = page.evaluate("document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('#up .rc,#up .ua')].every(e=>e.scrollWidth<=e.clientWidth)")
                check(f'fits {width} {scheme}', fits)
                if width in (320, 390, 1280):
                    shot(f'{scheme}-{width}')

        # once the day comes it is logged and leaves the list
        visit('2027-01-01')
        if page.is_visible('#lk-p1'):
            page.fill('#lk-p1', PHRASE)
            page.click('#lk-go')
            page.wait_for_selector('#lock', state='hidden')
            wait(900)
        check('rent was paid', rows('.ua')[0].startswith('Checking$100.00'))
        check('and left the list', any(r.startswith('Rent') for r in rows('#up-l .rc')), False)
        tap('#lockb')
        wait(300)
        check('locking clears it', [text('#up-a'), text('#up-l')], ['', ''])
        check('no page errors', errors, [])
    except Exception as error:
        failures.append(f'stopped: {str(error)[:600]}')
        import traceback
        failures.append(f"at {[l.lineno for l in traceback.extract_tb(error.__traceback__) if 'upcoming_test' in l.filename]}")

print(f'\nRESULT {passed} passed, {len(failures)} failed')
for failure in failures:
    print(' -', failure)
sys.exit(1 if failures else 0)

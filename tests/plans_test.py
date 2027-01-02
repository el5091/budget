"""A plan for each paycheck, plans kept by name, and picking one while logging, on a pretend clock."""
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
    tap = lambda selector: page.evaluate('s=>document.querySelector(s).click()', selector)
    targets = lambda: page.evaluate("['needs','wants','savings','invest'].map(k=>document.querySelector(`#b-${k}-t`).textContent.replace('of ',''))")
    card = lambda n: page.locator('.pp').nth(n)
    boxes = lambda n: card(n).locator('[data-ppb]').evaluate_all('l=>l.map(i=>i.value)')
    picked = lambda n: card(n).locator('[data-pps]').evaluate('s=>s.selectedOptions[0].textContent')
    note = lambda n: card(n).locator('[data-ppn]').text_content()

    def visit(day):
        context.clock.set_fixed_time(day + 'T12:00:00')
        page.goto(WEB)
        wait(1500)

    def view(name):
        page.evaluate('n=>{location.hash="#/"+n}', name)
        wait(200)

    def set_box(n, bucket, value):
        box = card(n).locator(f'[data-ppb={bucket}]')
        box.fill(value)
        box.press('Tab')
        wait(300)

    def add_paycheck(name, net, date, more=None):
        tap('#nv-add')
        tap('.tabs button[data-t=pay]')
        page.fill('#p-src', name)
        page.fill('#p-net', net)
        page.fill('#p-date', date)
        if more:
            more()
        tap('#f-pay .pri')
        wait(700)

    try:
        visit('2026-12-24')
        page.click('#au-sw')
        page.fill('#au-e', 'plans@example.com')
        page.fill('#au-p', SIGN)
        page.click('#au-go')
        page.wait_for_selector('#lk-p2')
        page.fill('#lk-p1', PHRASE)
        page.fill('#lk-p2', PHRASE)
        page.click('#lk-go')
        page.wait_for_selector('#su-go')
        page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
        view('plan')
        tap('#pv [data-s=plans]')
        check('says how to start', 'Log a paycheck' in text('#pl-c'))
        check('no saved plans yet', page.is_visible('#pl-sw'), False)
        tap('#nv-add')
        tap('.tabs button[data-t=pay]')
        check('no plan to pick yet', page.is_visible('#p-plan'), False)
        tap('#add-x')
        add_paycheck('Second', '2000', '2026-12-22')
        add_paycheck('First', '1000', '2026-12-08')
        check('oldest first', page.locator('.pph b').all_text_contents(), ['First', 'Second'])
        check('both follow the usual plan', [picked(0), boxes(0)], ['How you split your pay', ['500', '300', '100', '100']])
        check('month adds up', targets(), ['$1,500', '$900', '$300', '$300'])

        # its own amounts
        set_box(0, 'needs', '800+50')
        check('sum worked out, plan is its own', [picked(0), boxes(0)], ['Its own amounts', ['850', '300', '100', '100']])
        check('tab moved to the next box', page.evaluate('document.activeElement.dataset.ppb'), 'wants')
        check('says it is saved', 'Plan saved' in text('#toast'))
        check('too much is said', note(0), '$350.00 more than this check')
        set_box(0, 'wants', '50')
        set_box(0, 'invest', '0')
        check('all planned', note(0), 'All of it planned')
        check('the other check is untouched', boxes(1), ['1000', '600', '200', '200'])
        check('month follows', targets(), ['$1,850', '$650', '$300', '$200'])
        set_box(0, 'invest', '')
        check('emptied keeps its value', boxes(0)[3], '0')
        view('overview')
        check('Overview agrees', '$1,850' in text('#ov-b'))
        view('plan')
        tap('#pv [data-s=plans]')
        set_box(0, 'savings', '40')
        check('left over is said', note(0), '$60.00 not planned yet')
        page.click('#undo')
        wait(400)
        check('undo', boxes(0), ['850', '50', '100', '0'])

        # keep it by name, use it on another check
        card(0).locator('[data-ppk]').click()
        page.keyboard.type('Rent <b>check')
        if SHOTS:
            page.locator('#plans').screenshot(path=f'{SHOTS}/naming.png')
        page.keyboard.press('Enter')
        wait(400)
        check('saved and listed', text('#pl-s'), 'Rent <b>checkNeeds 85% · Wants 5% · Savings 10%×')
        check('the check shows its name', picked(0), 'Rent <b>check')
        check('nothing to save again', card(0).locator('[data-ppk]').is_visible(), False)
        card(1).locator('[data-pps]').select_option(label='Rent <b>check')
        wait(400)
        check('applied to a bigger check', boxes(1), ['1700', '100', '200', '0'])
        check('month follows both', targets(), ['$2,550', '$150', '$300', '$0'])
        check('usual plan is for later', 'for later ones' in text('#pl-u'))
        card(1).locator('[data-pps]').select_option('')
        wait(400)
        check('back to usual', boxes(1), ['1000', '600', '200', '200'])

        # dollar targets are for the month: the other check gets what is left
        tap('#plans .seg [data-m=amt]')
        wait(400)
        check('usual in dollars', [page.input_value('#t-needs'), targets()[0]], ['1500', '$1,500'])
        check('the rest falls to the other check', boxes(1)[0], '650')
        tap('#plans .seg [data-m=pct]')
        wait(400)
        check('and back', boxes(1)[0], '1000')
        page.fill('#t-needs', '55')
        page.press('#t-needs', 'Tab')
        wait(300)
        check('usual says it is saved', 'Saved how you split your pay' in text('#toast'))
        page.click('#undo')
        wait(300)
        check('usual can be undone', page.input_value('#t-needs'), '50')

        # picked while logging, and remembered by a repeating paycheck that varies
        def rent():
            page.select_option('#p-plan', label='Rent <b>check')
            check('hint shows the picked plan', 'Needs $850' in text('#p-hint'))
            page.select_option('#p-rep', 'biweekly')
            page.check('#p-vary')
            page.uncheck('#p-adj')
        add_paycheck('Job', '1000', '2026-12-23', rent)
        check('logged with the plan', [picked(2), boxes(2)], ['Rent <b>check', ['850', '50', '100', '0']])
        tap('#nv-add')
        check('the next one starts on usual', page.input_value('#p-plan'), '')
        tap('#add-x')

        if SHOTS:
            page.evaluate("document.querySelector('#toast').classList.remove('show')")
        for scheme in ('light', 'dark'):
            page.emulate_media(color_scheme=scheme)
            for width in (320, 360, 390, 768, 1280):
                page.set_viewport_size({'width': width, 'height': 844})
                wait(150)
                # both halves of Plan
                tap(f"#pv [data-s={'month' if width in (360, 768) else 'plans'}]")
                cut = page.evaluate("""[...document.querySelectorAll('[data-v=plan] input,[data-v=plan] .chip,.pp,.us,.brow,.svp')]
                    .filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id||e.dataset.ppb)""")
                check(f'nothing cut {width} {scheme}', [cut, page.evaluate('document.documentElement.scrollWidth<=innerWidth')], [[], True])
                if SHOTS and (width, scheme) in ((320, 'dark'), (390, 'light'), (768, 'light'), (1280, 'light'), (1280, 'dark')):
                    page.screenshot(path=f'{SHOTS}/plan-{scheme}-{width}.png', full_page=True)

        tap('#pv [data-s=plans]')
        check('color dots are not squeezed', page.evaluate("[...document.querySelectorAll('[data-v=plan] .chip i')].filter(e=>e.getClientRects().length).every(e=>e.getBoundingClientRect().width===10)"))
        page.click('[data-spd]')
        wait(300)
        check('deleted plan leaves the amounts', [picked(0), boxes(0)], ['Its own amounts', ['850', '50', '100', '0']])
        page.click('#undo')
        wait(300)
        check('and can come back', picked(0), 'Rent <b>check')

        # payday of the one that varies
        visit('2027-01-06')
        if page.is_visible('#lk-p1'):
            page.fill('#lk-p1', PHRASE)
            page.click('#lk-go')
            page.wait_for_selector('#lock', state='hidden')
            wait(900)
        view('overview')
        page.click('#qst')
        check('payday starts on its plan', page.evaluate("document.querySelector('#pd-plan').selectedOptions[0].textContent"), 'Rent <b>check')
        page.fill('#pd-net', '1500')
        page.click('#pd-go')
        wait(700)
        view('plan')
        tap('#pv [data-s=plans]')
        check('scaled to what came in', [picked(0), boxes(0)], ['Rent <b>check', ['1275', '75', '150', '0']])
        tap('#lockb')
        wait(300)
        check('locking clears it', [text('#pl-s'), page.locator('.pp').count()], ['', 0])
        check('no page errors', errors, [])
    except Exception as error:
        failures.append(f'stopped: {str(error)[:600]}')
        import traceback
        failures.append(f"at {[l.lineno for l in traceback.extract_tb(error.__traceback__) if 'plans_test' in l.filename]}")

print(f'\nRESULT {passed} passed, {len(failures)} failed')
for failure in failures:
    print(' -', failure)
sys.exit(1 if failures else 0)

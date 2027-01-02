"""Overview answers before it asks: questions are one line, offers wait below the numbers, and empty things stay away."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def questions(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    seen = lambda *ids: [i for i in ids if page.is_visible(i)]
    top = lambda s: page.evaluate("s=>document.querySelector(s).getBoundingClientRect().top+scrollY", s)

    def log(kind, fields, selects=None, ticks=()):
        tap('#nv-add', 80)
        tap(f'.tabs button[data-t={kind}]', 80)
        for selector, value in (selects or {}).items():
            page.select_option(selector, **({'label': value} if selector in ('#e-from', '#p-to') else {'value': value}))
        for tick in ticks:
            page.check(tick)
        for selector, value in fields.items():
            page.fill(selector, value)
        tap('#e-go' if kind == 'exp' else '#f-pay .pri', 700)

    t.visit('2027-01-04')
    t.sign_up('ann@example.com')
    t.add_account('Chase', 'checking', '3000')

    # questions
    log('pay', {'#p-src': 'Work', '#p-net': '2000', '#p-date': '2027-01-13'}, {'#p-rep': 'biweekly', '#p-to': 'Chase'}, ['#p-vary'])
    for name, date in (('Gas <b>', '2027-01-08'), ('Water', '2027-01-12')):
        log('exp', {'#e-desc': name, '#e-amt': '50', '#e-date': date}, {'#e-cat': 'needs', '#e-from': 'Chase', '#e-rep': 'monthly'}, ['#e-vary'])
    t.view('overview')
    check('nothing to ask yet', seen('#qst', '#pdc', '#blc'), [])
    t.visit('2027-01-13')
    line = lambda: text('#qst') if page.is_visible('#qst') else None
    check('one line, pay first', [line(), seen('#pdc', '#blc')], ['Payday: how much came in?2 moreAnswer', []])
    t.fits('#qst,#qst span', 'question')
    t.view('plan')
    check('said on other pages', text('#nv-at').endswith('3 things need you'))
    t.view('overview')

    page.click('#qst')
    check('opens its card', [line(), seen('#pdc', '#blc'), '2 more to enter' in text('#pdc')], [None, ['#pdc'], True])
    check('the keyboard is there', page.evaluate("document.activeElement.textContent"), 'Payday. How much came in?')
    page.fill('#pd-net', '1234')
    page.wait_for_timeout(1500)
    check('typing survives a sync', page.input_value('#pd-net'), '1234')
    t.fits('#pdc,#pdc button,#pdc label', 'question-open')
    page.click('#pdc [data-later]')
    check('later brings the next one', [line(), seen('#pdc', '#blc')], ['How much was Gas <b>?2 moreAnswer', []])
    check('with the keyboard on it', page.evaluate("document.activeElement.id"), 'qst')
    page.keyboard.press('Enter')
    page.click('#blc [data-later]')
    check('and the one after', line(), 'How much was Water?2 moreAnswer')
    tap('#qst')
    page.click('#blc [data-later]')
    check('then the first again', line(), 'Payday: how much came in?2 moreAnswer')

    page.click('#qst')
    page.fill('#pd-net', '2000')
    page.evaluate("(()=>{document.querySelector('#pd-go').click()})()")
    page.wait_for_selector('#blc h2')
    check('answering goes on to the next', [text('#blc h2'), '1 more to enter' in text('#blc')], ['How much was Gas <b>?', True])
    check('a double tap does not answer it', page.is_disabled('#bl-skip'))
    page.wait_for_timeout(700)
    page.fill('#bl-amt', '40')
    page.press('#bl-amt', 'Enter')
    page.wait_for_timeout(800)
    check('the last one', [text('#blc h2'), 'more to enter' in text('#blc')], ['How much was Water?', False])
    tap('#lockb')
    check('locking empties it', page.evaluate("['#qst','#pdc','#blc'].map(s=>document.querySelector(s).innerHTML)"), ['', '', ''])
    t.unlock()
    check('closed again after unlocking', [line(), seen('#blc')], ['How much was Water?Answer', []])
    page.click('#qst')
    tap('#bl-skip', 800)
    check('nothing left to ask', seen('#qst', '#pdc', '#blc'), [])
    tap('#undo', 800)
    check('undo asks again', line(), 'How much was Water?Answer')


def offers(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    OFFERS = ('#chk', '#yrc', '#wkc', '#prc')
    offered = lambda: [i for i in OFFERS if page.is_visible(i)]
    under = lambda: page.evaluate("(()=>{const o=document.querySelector('#ofr'),n=document.querySelector('#sts');return o.getBoundingClientRect().top>=n.getBoundingClientRect().bottom})()")

    t.visit('2026-12-27')
    t.sign_up('offers@example.com')
    check('first, what to set up next', [offered(), text('#chk-go'), page.is_visible('#chk-hide'), page.is_visible('#sample')], [['#chk'], 'Next: Add your accounts 0 of 6 doneStart', False, True])
    t.fits('#chk,#chk *:not(.vh)', 'offer-new')
    t.add_account('Chase', 'checking', '1000')
    check('then the next step', [text('#chk-t'), page.is_visible('#sample')], ['Next: Set up your paycheck', False])
    page.click('#chk-go')
    check('leads there', page.is_visible('#f-pay'))
    page.fill('#p-src', 'Work')
    page.fill('#p-net', '1000')
    page.fill('#p-date', '2026-12-24')
    page.select_option('#p-rep', 'biweekly')
    tap('#f-pay .pri', 700)
    check('no question about budgets after one paycheck', [offered(), text('#chk-t')], [['#chk'], 'Next: Choose how to split your pay'])
    page.click('#chk-hide')
    page.wait_for_timeout(500)
    check('can be put away', offered(), [])
    tap('#undo', 600)
    check('and back', offered(), ['#chk'])
    t.visit('2027-01-07')
    check('still one', offered(), ['#chk'])
    page.click('#chk-hide')
    page.wait_for_timeout(500)
    check('nothing takes its place today', offered(), [])
    page.reload()
    page.wait_for_timeout(1500)
    check('also after opening again', offered(), [])
    t.visit('2027-01-08')
    check('two paychecks: budgets by paycheck', [offered(), text('#prc-n')], [['#prc'], 'You are paid every 2 weeks. This one would run Jan 7 – Jan 20.'])
    t.fits('#prc,#prc *', 'offer-paydays')
    check('under the number', under())


def offers_later(t):
    page, check, tap = t.page, t.check, t.tap
    offered = lambda: [i for i in ('#chk', '#yrc', '#wkc', '#prc') if page.is_visible(i)]
    t.visit('2026-12-27')
    t.sign_up('later@example.com')
    tap('#sample', 1500)
    check('the year comes before the week', offered(), ['#yrc'])
    t.fits('#yrc,#yrc *', 'offer-year')
    page.click('#yrc-x')
    page.wait_for_timeout(500)
    check('one a day', offered(), [])
    tap('#undo', 600)
    check('unless it is undone', offered(), ['#yrc'])
    page.click('#yrc-x')
    page.wait_for_timeout(500)
    t.visit('2026-12-28')
    check('the next on another day', offered(), ['#wkc'])
    t.fits('#wkc,#wkc *', 'offer-week')
    page.click('#wkc [data-week]')
    page.click('#wk-ok')
    page.wait_for_timeout(500)
    check('looked at: done for today', offered(), [])
    t.visit('2026-12-29')
    last = offered()
    check('and one of the others after that', len(last), 1)

    # where the numbers are
    tap('#de-go')
    for _ in range(4):
        tap('[data-dc=numbers] > .dce [data-e=down]', 50)
    tap('#de-ok', 500)
    check('goes along with the numbers', [page.evaluate("document.querySelector('#ofr').parentElement.dataset.dc"), offered()], ['numbers', last])
    tap('#de-go')
    tap('[data-dc=numbers] > .dce [data-e=options]', 50)
    tap('[data-dc=numbers] > .dce [data-e=hide]', 50)
    tap('#de-ok', 500)
    check('without them it waits at the end', [page.evaluate("[...document.querySelectorAll('#dash > *')].filter(e=>e.getClientRects().length).at(-1).id"), offered()], ['ofr', last])
    tap('#de-go')
    check('not while arranging', page.is_visible('#ofr'), False)
    tap('#de-no')
    check('usable again', page.evaluate("document.querySelector('#ofr').inert"), False)


def empty_things(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    cards = lambda: page.evaluate("[...document.querySelectorAll('#dash > .dc')].filter(e=>e.getClientRects().length).map(e=>e.dataset.dc)")
    numbers = lambda: page.evaluate("[...document.querySelectorAll('.hero [data-n]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.n)")

    t.visit('2027-01-13')
    t.sign_up('empty@example.com')
    page.wait_for_timeout(300)
    check('a new budget shows no zeros', [cards(), page.is_visible('#chk'), page.is_visible('#sk')], [[], True, False])
    check('its offer comes first', page.evaluate("[...document.querySelectorAll('#dash > *')].find(e=>e.getClientRects().length).id"), 'ofr')
    tap('#de-go')
    check('all can be arranged', len(cards()), 6)
    tap('#de-no')
    t.add_account('Chase', 'checking', '1500')
    check('with an account', [cards(), numbers()], [['numbers', 'upcoming'], ['safe', 'worth']])
    t.fits('#dash,.hero,.hero *', 'one-account')
    page.set_viewport_size({'width': 390, 'height': 844})
    tap('#nv-add', 80)
    page.fill('#e-desc', 'Coffee')
    page.fill('#e-amt', '4.50')
    tap('#e-go', 800)
    check('with an expense', [cards(), numbers()], [['numbers', 'flow', 'upcoming', 'buckets', 'latest'], ['safe', 'worth', 'spent']])
    check('the chart fits the phone at once', page.evaluate("(()=>{const s=document.querySelector('#sk');return Math.abs(s.viewBox.baseVal.width-s.clientWidth)<2})()"))
    tap('#xt tr[data-ed] button.x', 800)
    check('gone again', cards(), ['numbers', 'upcoming'])
    tap('#nv-add', 80)
    tap('.tabs button[data-t=pay]', 80)
    page.fill('#p-src', 'Work')
    page.fill('#p-net', '1000')
    page.fill('#p-date', '2027-01-13')
    tap('#f-pay .pri', 800)
    check('with a paycheck', numbers(), ['safe', 'worth', 'net', 'left', 'rate'])
    tap('#prev', 300)
    check('a month without entries says so', [cards(), text('#ov-r')], [['numbers', 'latest'], 'Nothing logged this month.'])
    tap('#next', 300)
    tap('#lockb')
    t.unlock()
    check('the same after unlocking', numbers(), ['safe', 'worth', 'net', 'left', 'rate'])


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    shots = sys.argv[1] if len(sys.argv) > 1 else None
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), shots)

    def each_person(t):
        for steps in (questions, offers, offers_later, empty_things):
            person = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), shots)
            person.failures = t.failures
            steps(person)
            t.passed += person.passed
            t.errors += person.errors

    suite.run(each_person)

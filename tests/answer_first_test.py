"""Overview answers before it asks: questions are one line, offers wait below the numbers, and empty things stay away."""
import sys

from playwright.sync_api import sync_playwright

from harness import Suite, serve


def steps(t):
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


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

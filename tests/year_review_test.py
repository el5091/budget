"""The year in review: when it is offered, each slide, moving through it, hiding amounts, locking, every width."""
import json
import re
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

serve()


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text

    def expense(name, amount, date, cat='wants', sub=''):
        tap('#nv-add', 30)
        tap('.tabs button[data-t=exp]', 30)
        page.fill('#e-desc', name)
        page.fill('#e-amt', amount)
        page.fill('#e-date', date)
        page.select_option('#e-cat', cat)
        if sub:
            page.select_option('#e-sub', label=sub)
        page.select_option('#e-from', label='Checking')
        tap('#e-go', 350)

    def pay(amount, date):
        tap('#nv-add', 30)
        tap('.tabs button[data-t=pay]', 30)
        page.fill('#p-src', 'Job')
        page.fill('#p-net', amount)
        page.fill('#p-date', date)
        tap('#f-pay .pri', 350)

    slide = lambda: text('#yr-l')
    offered = lambda: page.is_visible('#yrc')

    t.visit('2026-12-26')
    t.sign_up('year@example.com')
    check('nothing logged, nothing to show', [offered(), page.query_selector('#me-yr button')], [False, None])
    t.add_account('Checking', 'checking', '1000')
    tap('#chk-hide')  # what to set up next comes before the year
    t.visit('2026-12-28')
    t.add_account('Rainy day', 'savings', '0')
    pay('2000', '2026-10-02')
    pay('2500', '2026-11-02')
    for date in ('2026-10-03', '2026-10-10', '2026-10-17', '2026-11-07'):
        expense('Cafe <b>', '6', date, sub='Dining out')
    expense('Laptop', '900', '2026-11-05', sub='Shopping')
    expense('Rent', '1200', '2026-12-01', 'needs', 'Housing')
    check('not for a handful of entries', offered(), False)
    expense('Groceries', '80', '2026-12-02', 'needs', 'Groceries')
    expense('To savings', '450', '2026-12-03', 'savings')
    t.view('overview')
    check('offered at the end of December', [offered(), text('#yrc-t')], [True, 'Your 2026 in review'])
    t.fits('#yrc,#yrc button,#yrc p', 'year-card')

    page.click('#yrc-go')
    total = len(page.query_selector_all('#yr-p i'))
    check('starts with the year', [slide().startswith('Your year so far2026'), 'since Oct 2' in slide(), 'Money inNeedsWantsSavings' in slide(), text('#yr-n')], [True, True, True, f'1 of {total}'])
    check('no way back yet', page.is_visible('#yr-b'), False)
    seen = [slide()]
    for number in range(1, total):
        page.click('#yr-go')
        seen.append(slide())
    pictures = page.evaluate('getComputedStyle(document.querySelector("#yr")).backgroundColor')
    has = lambda *parts: any(all(p in s for p in parts) for s in seen) or seen
    check('earned', has('You brought in$4,500', '2 paychecks'), True)
    check('spent', has('You spent$2,204', 'a day', '$1,280', 'December was the biggest month'), True)
    check('categories', has('Most of it went toHousing', 'Housing 54%$1,200.00', 'Shopping 41%$900.00'), True)
    check('shop, as text', has('Your most visited spotCafe <b>', '4 purchases, $24.00', 'Laptop, $900.00 on Nov 5'), True)
    check('days without buying', has('Days you bought nothing', 'Saturdays'), True)
    check('put away', has('You put away$450', '10%'), True)
    check('net worth', has('Your net worth went up$2,', 'From $1,000 to'), True)
    check('no stocks, no slide about them', any('shares' in s for s in seen), False)
    check('ends in short', ['2026 in short' in seen[-1], text('#yr-go')], [True, 'Done'])

    check('a money type with its reason', has('Your money typeThe Quiet Spender', '93%'), True)
    check('a dark ground', sum(int(n) for n in re.findall(r'\d+', pictures)) < 200)

    # guessing
    while 'Take a guess' not in slide():
        page.click('#yr-b')
    check('three to pick from', t.texts('.yg button'), ['Groceries', 'Housing', 'Shopping'])
    page.click('.yg button:has-text("Shopping")')
    check('a wrong guess', slide().startswith('Close! Most went toHousing'))
    page.click('#yr-b')
    page.click('.yg button:has-text("Housing")')
    check('a right one', slide().startswith('You got it. Most went toHousing'))
    while text('#yr-go') != 'Done':
        page.click('#yr-go')

    # hiding amounts
    page.click('#yr-b')
    while 'Most went to' not in slide():
        page.click('#yr-b')
    areas = page.evaluate("[...document.querySelectorAll('.bubbles circle')].map(c=>c.r.baseVal.value**2)")
    check('bubbles are as large as their parts', [len(areas), round(areas[1] / areas[0], 2)], [4, 0.75])
    page.click('#yr-go')
    check('a line of text stays one line', page.evaluate("[...document.querySelector('.yx').children].every(e=>['H2','P'].includes(e.tagName))"))
    while text('#yr-go') != 'Done':
        page.click('#yr-go')
    page.click('#yr-h')
    check('amounts can be hidden', ['$•••' in slide(), '$4,500' in slide(), text('#yr-h')], [True, False, 'Show amounts'])
    leaks = []
    for _ in range(total - 1):
        page.click('#yr-b')
        leaks += re.findall(r'\$\d\S*', slide())
    check('on every slide', leaks, [])
    page.click('#yr-h')

    # other ways through it
    page.keyboard.press('ArrowRight')
    check('arrow keys', text('#yr-n'), f'2 of {total}')
    box = page.locator('#yr-l').bounding_box()
    page.mouse.click(1000, box['y'] + 200)
    check('a tap goes on', text('#yr-n'), f'3 of {total}')
    page.mouse.click(260, box['y'] + 200)
    check('a tap on the left goes back', text('#yr-n'), f'2 of {total}')
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    check('closing early keeps the offer', [page.is_visible('#yr'), offered(), slide()], [False, True, ''])

    # every slide at every width
    for scheme, sizes in (('light', ((320, 568), (390, 844), (768, 1024), (1280, 800), (844, 390))), ('dark', ((390, 844),))):
        page.emulate_media(color_scheme=scheme, reduced_motion='reduce')
        for width, height in sizes:
            page.set_viewport_size({'width': width, 'height': height})
            page.click('#yrc-go')
            bad = []
            for number in range(total):
                bad += page.evaluate("""n=>{const l=document.querySelector('#yr-l');const go=document.querySelector('#yr-go').getBoundingClientRect();
                  return [...(l.scrollWidth>l.clientWidth+1?[n+' wide']:[]),...(go.bottom>innerHeight+1?[n+' button off screen']:[]),
                  ...(n<4&&l.querySelector('.yb+p').getBoundingClientRect().top>go.top-20?[n+' text out of view']:[]),
                  ...(innerHeight>500&&l.scrollHeight>l.clientHeight+1?[n+' tall']:[]),
                  ...[...l.querySelectorAll('*')].filter(e=>!e.closest('.jar,.confetti')&&e.getBoundingClientRect().right>innerWidth+1).map(e=>n+' '+e.tagName)]}""", number + 1)
                # a picture that is there has room to be seen
                bad += page.evaluate("n=>[...document.querySelectorAll('.ya svg')].filter(s=>s.getBoundingClientRect().height<100).map(()=>n+' picture too small')", number + 1)
                if t.shots:
                    page.screenshot(path=f'{t.shots}/yr-{scheme}-{width}-{number + 1:02}.png')
                if number < total - 1:
                    page.click('#yr-go')
            check(f'fits {width}x{height} {scheme}', bad, [])
            page.keyboard.press('Escape')
    page.emulate_media(color_scheme='light', reduced_motion='no-preference')
    page.set_viewport_size({'width': 1280, 'height': 900})

    # putting it away
    page.click('#yrc-x')
    page.wait_for_timeout(500)
    check('not now', offered(), False)
    tap('#undo', 600)
    check('taken back', offered())
    page.click('#yrc-go')
    page.evaluate("document.querySelector('#lockb').click()")
    page.wait_for_timeout(400)
    check('locking empties it', [page.is_visible('#yr'), slide(), text('#yrc-t'), text('#me-yr')], [False, '', '', ''])
    t.unlock()
    page.click('#yrc-go')
    for _ in range(total):
        page.click('#yr-go')
    page.wait_for_timeout(500)
    check('done after the last one', [page.is_visible('#yr'), offered()], [False, False])
    t.visit('2027-01-10')
    check('still done in January', offered(), False)
    t.view('me', 'mp-dt')
    check('always in My account', t.texts('#me-yr button'), ['2026'])
    page.click('#me-yr button')
    check('the year is over now', 'so far' in slide(), False)
    page.keyboard.press('Escape')

    # a big, full year: long amounts, a long name, twelve months, a stock
    for month in range(1, 13):
        pay('123456.78', f'2026-{month:02}-15')
    for day in range(1, 7):
        expense('The Extraordinarily Long Restaurant Name Company', '98765.43', f'2026-0{day}-20', sub='Dining out')
    prices = json.dumps({'AAPL': {'p': 200, 'pc': 190, 't': 1799500000}}).encode()
    urllib.request.urlopen(urllib.request.Request(API + '/setquotes', data=prices, headers={'content-type': 'application/json'})).read()
    t.add_account('Broker', 'invest', '5000')
    tap('#nv-add', 50)
    tap('.tabs button[data-t=hold]', 50)
    page.fill('#h-sym', 'AAPL')
    page.fill('#h-sh', '10')
    page.fill('#h-cost', '150')
    page.wait_for_timeout(600)
    tap('#f-hold .pri', 1500)
    t.view('me', 'mp-dt')
    page.emulate_media(reduced_motion='reduce')
    for width, height in ((320, 568), (390, 844), (1280, 800)):
        page.set_viewport_size({'width': width, 'height': height})
        page.click('#me-yr button')
        wide, seen = [], []
        while True:
            seen.append(slide())
            wide += page.evaluate("n=>[...document.querySelectorAll('#yr-l *')].filter(e=>!e.closest('.jar,.confetti')&&e.getBoundingClientRect().right>innerWidth-10).map(e=>n+' '+e.tagName)", len(seen))
            wide += page.evaluate("""n=>{const l=document.querySelector('#yr-l'),b=l.querySelector('.yb');
              return [...(b&&!b.querySelector('.yn')&&b.offsetHeight>parseFloat(getComputedStyle(b).fontSize)*1.5?[n+' amount in two lines']:[]),...(innerHeight>700&&l.scrollHeight>l.clientHeight+1?[n+' tall']:[])]}""", len(seen))
            if t.shots:
                page.screenshot(path=f'{t.shots}/yr-big-{width}-{len(seen):02}.png')
            if text('#yr-go') == 'Done':
                break
            page.click('#yr-go')
        check(f'a big year fits {width}', wide, [])
        page.keyboard.press('Escape')
    check('small parts are not nothing', has('Groceries under 1%$80.00'), True)
    check('shares', has('Your shares are up', '33%', '+$500 since you bought them, as of today', 'AAPL, up 33%'), True)
    page.emulate_media(reduced_motion='no-preference')
    page.set_viewport_size({'width': 1280, 'height': 900})
    t.fits('.set,.set button,.set p', 'year-settings')


with sync_playwright() as p:
    browser = p.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

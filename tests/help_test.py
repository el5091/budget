"""My account, Help: the guide, and a problem report that holds nothing from the budget and is sent by nobody but you."""
import re
import sys
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

from harness import Suite, WEB, serve


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    asked = []
    page.context.route('https://github.com/**', lambda r: (asked.append(r.request), r.fulfill(body='ok', content_type='text/html')))

    t.visit('2026-12-21')
    t.sign_up('ann@example.com')
    t.add_account('SecretBank', 'checking', '4321')
    t.view('me', 'mp-hp')

    tap('#lo-th [data-th=dark]', 500)
    tap('#me-rp')
    check('the theme on screen, not the one of the device', text('#rp-i').count('dark'), 1)
    tap('#rp-x')
    tap('#lo-th [data-th=""]', 500)
    tap('#me-rp')
    about = text('#rp-i')
    check('which version', bool(re.search(r'^Version: \d{4}-\d\d-\d\d [0-9a-f]{7}', about)))
    check('nothing from the budget', [word for word in ('SecretBank', '4321', '4,321', 'ann@', 'example.com') if word in about], [])
    tap('#rp-cp')
    check('says what is missing', text('#rp-e'), 'Say what went wrong first.')
    page.fill('#rp-m', 'The list & chart <b> broke\nafter I tapped it')
    t.fits('#rp,#rp .dg>*,#rp button', 'report')
    page.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async x=>{window.copied=x}}})")
    with page.context.expect_page() as opened:
        page.click('#rp-gh')
    opened.value.wait_for_load_state()
    url = urlparse(opened.value.url)
    query = parse_qs(url.query)
    check('opens a new issue', [url.netloc + url.path, query['title'], query['body'][0].startswith('The list & chart <b> broke\nafter I tapped it\n\nVersion: ')], ['github.com/el5091/budget/issues/new', ['The list & chart <b> broke'], True])
    check('without saying where from', [asked[0].headers.get('referer'), opened.value.evaluate('window.opener')], [None, None])
    opened.value.close()
    tap('#rp-cp', 300)
    check('copied as shown', page.evaluate('copied'), 'The list & chart <b> broke\nafter I tapped it\n\n' + page.evaluate("copied.split('\\n\\n').at(-1)"))
    check('closed and empty', [page.is_visible('#rp'), page.input_value('#rp-m')], [False, ''])
    tap('#me-rp')
    page.fill('#rp-m', 'half a thought')
    page.evaluate("document.querySelector('#lockf').click()")
    page.wait_for_timeout(300)
    check('empty when locked', page.input_value('#rp-m'), '')
    t.unlock()
    t.view('me', 'mp-hp')

    with page.context.expect_page() as opened:
        page.click('#me-gd')
    guide = opened.value
    guide.on('console', lambda m: t.errors.append(m.text[:200]) if m.type == 'error' else None)
    guide.wait_for_load_state()
    check('the guide opens', [guide.url, guide.text_content('h1')], [WEB + 'guide.html', 'Guide'])
    for width, scheme in ((320, 'dark'), (390, 'light'), (1280, 'light')):
        guide.set_viewport_size({'width': width, 'height': 844})
        guide.emulate_media(color_scheme=scheme)
        check(f'the guide fits {width}', guide.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        if t.shots:
            guide.screenshot(path=f'{t.shots}/guide-{width}.png', full_page=True)
    check('no scripts on it', guide.locator('script').count(), 0)
    # what the guide calls things is what they are called in the app
    names = page.evaluate("document.body.textContent.replace(/\\s+/g,' ')").lower()
    steps_in_guide = guide.evaluate("[...document.querySelectorAll('b')].flatMap(b=>b.textContent.replace(/\\s+/g,' ').split(' → ')).map(x=>x.replace(/:$/,'').trim())")
    check('every name in it is in the app', [n for n in steps_in_guide if n.lower() not in names and n != 'coffee 4.50 yesterday'], [])


serve()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None).run(steps)

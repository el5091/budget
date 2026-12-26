"""Importing PDF statements in the browser: real PDF files, the check against the balances, and files that cannot be read."""
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from playwright.sync_api import sync_playwright

from harness import Suite, serve

SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
ROWS = [
    ('12/03', 'Card Purchase 12/02 BLUE LANTERN #12 ROCHESTER NY', '-45.10', '954.90'),
    ('12/05', 'Card Purchase 12/05 NETFLIX.COM <img src=x onerror=window.hacked=1>', '-15.00', '939.90'),
    ('12/15', 'ACME PAYROLL DIRECT DEP', '1,000.00', '1,939.90'),
    ('12/16', 'Payment to Visa card ending 1234', '-100.00', '1,839.90'),
]


def statement(rows=ROWS, style='font-family:Arial'):
    """A statement as a bank might print it, with the table going on over pages."""
    body = ''.join(f'<tr><td>{a}<td>{b.replace("<", "&lt;")}<td>{c}<td>{d}' for a, b, c, d in rows)
    return f'''<style>body{{{style};font-size:11px}}td:nth-child(n+3),th:nth-child(n+3){{text-align:right}}td,th{{padding:3px 14px 3px 0;text-align:left}}</style>
<h2>Example Bank</h2><p>December 01, 2026 through December 31, 2026</p>
<h3>Checking summary</h3><table><tr><td>Beginning Balance<td>$1,000.00<tr><td>Ending Balance<td>$1,839.90</table>
<h3>Transaction detail</h3><table><thead><tr><th>Date<th>Description<th>Amount<th>Balance</thead>{body}</table>
<p>Questions? Call 1-800-555-0100 by 12/31/2026.</p>'''


def raw_pdf(content='', trailer='', objects=()):
    """A one-page PDF written by hand, with a built-in font."""
    parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
             '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Rotate 0/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
             f'<</Length {len(content)}>>stream\n{content}\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', *objects]
    out, places = '%PDF-1.4\n', []
    for i, part in enumerate(parts, 1):
        places.append(len(out))
        out += f'{i} 0 obj{part}endobj\n'
    start = len(out)
    out += f'xref\n0 {len(parts) + 1}\n0000000000 65535 f \n' + ''.join(f'{p:010d} 00000 n \n' for p in places)
    return (out + f'trailer<</Size {len(parts) + 1}/Root 1 0 R{trailer}>>\nstartxref\n{start}\n%%EOF').encode('latin-1')


reached = []


class Elsewhere(BaseHTTPRequestHandler):
    """Another server, which should never hear from the reader."""
    def do_GET(self):
        reached.append(self.path)
        self.send_response(200)
        self.send_header('content-type', 'text/javascript')
        self.send_header('access-control-allow-origin', '*')
        self.end_headers()

    def log_message(self, *_):
        pass


elsewhere = HTTPServer(('127.0.0.1', 0), Elsewhere)
threading.Thread(target=elsewhere.serve_forever, daemon=True).start()


def steps(t):
    page, check, text, texts, tap = t.page, t.check, t.text, t.texts, t.tap
    printer = page.context.browser.new_page()

    def pdf(html):
        printer.set_content(html)
        return printer.pdf(format='Letter')

    def choose(data, name='statement.pdf'):
        page.set_input_files('#im-f', {'name': name, 'mimeType': 'application/pdf', 'buffer': data})
        for _ in range(100):
            page.wait_for_timeout(100)
            if text('#im-e') or page.is_visible('#im-r'):
                break

    def shot(name):
        if SHOTS:
            page.screenshot(path=f'{SHOTS}/P-{name}.png')

    names = lambda: [re.sub(r'(Dec|Jan) \d+.*', '', n) for n in texts('#im-l .imr label')]
    amounts = lambda: texts('#im-l .imr .num')
    good = pdf(statement())
    asked, sent = [], []
    page.on('request', lambda r: (asked.append(r.url), sent.append(r.post_data or '')))

    t.visit('2027-01-05')
    t.sign_up('pdf@example.com')
    t.add_account('Chase', 'checking', '1839.90')
    t.add_account('Visa', 'credit', '400')
    check('the reader waits until it is needed', [u for u in asked if 'pdf' in u.split('/')[-1]], [])
    t.view('activity')
    tap('#expenses [data-import]')
    choose(good, 'chase-dec.pdf')
    shot('review')
    check('the year is shown if it is not this one', any('Dec 3, 2026' in n for n in texts('#im-l .imr label')))
    check('four lines', sorted(amounts()), sorted(['$100.00', '$15.00', '$45.10', '+$1,000.00']))
    check('readable name', any(n.startswith('Blue Lantern #12 Rochester NY') for n in names()))
    check('text stays text', [page.evaluate('window.hacked'), page.locator('#im-l img').count()], [None, 0])
    check('adds up', [text('#im-v'), page.locator('#im-v.bad').count()], ['Everything adds up to the balances on the statement.', 0])
    check('pay is offered', any('Money in' in h for h in texts('#im-l h3')))
    check('account from the file name', page.evaluate("document.querySelector('#im-a').selectedOptions[0].textContent"), 'Chase')
    check('the balance question knows the ending balance', 'The file ends at $1,839.90 on Dec 31.' in text('#im-bq'))
    check('file name is back', text('#im-fn'), 'chase-dec.pdf')
    check('nothing left the device', [x for x in sent if any(w in x.lower() for w in ('blue lantern', 'netflix', '%pdf'))], [])
    page.click('#im-by')
    page.click('#im-go')
    page.wait_for_selector('#im', state='hidden')
    page.wait_for_timeout(500)
    check('saved', [w in text('#xt') for w in ('Blue Lantern', '$100.00')], [True, True])
    tap('#expenses [data-import]')
    choose(good)
    check('same statement twice adds nothing', text('#im-go'), 'Nothing to import')

    # what does not add up is said
    choose(pdf(statement(ROWS[:2] + ROWS[3:])))
    check('a missing line', [text('#im-v').startswith('These are off by $1,000.00'), page.locator('#im-v.bad').count()], [True, 1])
    shot('off')
    choose(good)
    tap('#im-sw')
    check('swapping ends the check', text('#im-v').startswith('You swapped money in and out'))
    csv = 'Date,Description,Amount\n12/14/2026,CAFE,-7.50\n12/13/2026,PAY,12\n'
    choose(csv.encode(), 'x.csv')
    check('a CSV file has no such line', [text('#im-v'), len(names())], ['', 2])

    # the last list is gone while the next file is read
    page.evaluate("""()=>{window.seen=null;document.querySelector('#im-f').addEventListener('change',()=>{window.seen=[document.querySelector('#im-r').hidden,document.querySelector('#im-go').disabled,document.querySelector('#im-go').textContent]},{once:true})}""")
    choose(good)
    check('nothing old to import while reading', page.evaluate('window.seen'), [True, True, ''])

    # many pages, another font, a page on its side
    many = [(f'{1 + i // 28 % 12:02d}/{1 + i % 28:02d}', f'SHOP {"ABCDEFGHIJ"[i % 10]}BC', '-1.00', '') for i in range(300)]
    choose(pdf(statement(many, 'font-family:Courier New').replace('$1,839.90', '$700.00')))
    check('300 lines over pages', [len(names()), text('#im-v')], [300, 'Everything adds up to the balances on the statement.'])
    put = lambda x, y, s: f'BT /F1 10 Tf {x} {y} Td ({s}) Tj ET\n'
    lines = put(40, 700, 'Statement Date 12/31/26') + put(40, 680, 'Date') + put(100, 680, 'Description') + put(400, 680, 'Amount')
    lines += put(40, 660, '12/03') + put(100, 660, 'BLUE') + put(130, 660, 'LANTERN') + put(405, 660, '- $4') + put(422.5, 660, '5.10')
    choose(raw_pdf(lines))
    check('built-in font, text in pieces', [len(names()), amounts()], [1, ['$45.10']])
    check('no balances to check against', 'The statement’s balances were not found' in text('#im-v'))
    choose(raw_pdf(lines.replace('BT /F1 10 Tf ', 'BT /F1 10 Tf 0 1 -1 0 0 0 Tm ')).replace(b'/Rotate 0', b'/Rotate 90'))
    check('a page on its side', amounts(), ['$45.10'])

    # files that cannot be read say why
    for name, data, want in [
        ('picture', raw_pdf('0 0 100 100 re f'), 'This PDF is a picture'),
        ('locked', raw_pdf(lines, '/Encrypt 6 0 R/ID[<00><00>]', [f'<</Filter/Standard/V 1/R 2/P -4/O<{"11" * 32}>/U<{"22" * 32}>>>']), 'This PDF needs a password'),
        ('cut off', good[:300], 'This PDF could not be read'),
        ('a letter', pdf('<p>Dear customer,</p><p>we have changed our terms.</p><p>They are here.</p><p>Thank you</p><p>The bank</p><p>of examples</p>'), 'No transactions found in this PDF'),
    ]:
        choose(data)
        check(name, [text('#im-e').startswith(want), page.is_visible('#im-r')], [True, False])
    choose(good)
    check('and a good one after them', [text('#im-e'), len(names())], ['', 4])

    # locking while it is being read
    page.set_input_files('#im-f', {'name': 'a.pdf', 'mimeType': 'application/pdf', 'buffer': pdf(statement(many))})
    tap('#lockf', 1500)
    check('locked: nothing shown or kept', [text('#im-l'), text('#im-v'), text('#im-fn'), page.evaluate("document.querySelector('#im').open")], ['', '', 'No file chosen', False])
    t.unlock()

    # offline
    t.visit('2027-01-05')
    tap('#expenses [data-import]')
    choose(good)
    page.wait_for_timeout(500)
    page.context.set_offline(True)
    page.reload()
    page.wait_for_timeout(1500)
    if page.is_visible('#lk-p1'):
        t.unlock()
    tap('#expenses [data-import]')
    choose(good)
    check('works offline once it was used', len(names()), 4)
    page.context.new_cdp_session(page).send('Network.clearBrowserCache')
    page.evaluate("caches.keys().then(ks=>Promise.all(ks.map(async k=>{const c=await caches.open(k);for(const r of await c.keys())if(/pdf-/.test(r.url))await c.delete(r)})))")
    page.reload()
    page.wait_for_timeout(1500)
    if page.is_visible('#lk-p1'):
        t.unlock()
    tap('#expenses [data-import]')
    choose(good)
    check('offline without it', text('#im-e').startswith('The PDF reader could not load'))
    page.context.set_offline(False)

    # the reader itself has no way out
    page.evaluate("""async()=>{const app=await(await fetch('app.js')).text();window.w=new Worker(app.match(/\\.\\/pdf-worker-[A-Z0-9]+\\.js/)[0],{type:'module'})}""")
    page.wait_for_timeout(800)
    left = page.workers[-1].evaluate("['fetch','XMLHttpRequest','WebSocket','EventSource','indexedDB','caches','Worker'].filter(n=>self[n])")
    check('network and storage are off in the reader', left, [])
    check('no other way to fetch', page.workers[-1].evaluate("[Object.getPrototypeOf(Object.getPrototypeOf(self)).fetch,navigator.storage].map(x=>typeof x)"), ['undefined', 'undefined'])
    page.workers[-1].evaluate("u=>import(u).catch(()=>0)", f'http://127.0.0.1:{elsewhere.server_port}/x.js')
    page.wait_for_timeout(300)
    check('nor to load code from another server', reached, [])
    page.evaluate('window.w.terminate()')

    t.shots = SHOTS
    choose(pdf(statement(ROWS[:2] + ROWS[3:])))
    t.fits('#im,#im p,#im .imr,#im label,#im button', 'pdf')


with sync_playwright() as p:
    serve()
    Suite(p.chromium.launch().new_context(viewport={'width': 1100, 'height': 900})).run(steps)

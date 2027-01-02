"""A backup of a budget that uses everything, restored into a new account: every entry and every screen the same."""
import json
import sys
import urllib.request

from playwright.sync_api import sync_playwright

from harness import API, Suite, serve

serve()
TODAY = '2026-12-30'
CRYPTO = """
const b=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0)),e=new TextEncoder();
const to=a=>{let s='';for(const c of new Uint8Array(a))s+=String.fromCharCode(c);return btoa(s)};
const un=async(s,l,k)=>JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b(s.iv),additionalData:e.encode(l)},k,b(s.ct))));
const keyOf=async(v,phrase)=>{
  const w=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b(v.salt),iterations:v.it,hash:'SHA-256'},await crypto.subtle.importKey('raw',e.encode(phrase),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['decrypt']);
  return crypto.subtle.importKey('raw',b((await un(v.wk,'dek',w)).k),{name:'AES-GCM'},false,['encrypt','decrypt'])};
"""
PLAN = {'needs': 1000, 'wants': 500.5, 'savings': 400, 'invest': 99.5}
CHECK = {'src': 'Employer "A" & Söhne <b>', 'gross': 3100, 'tax': 522.6, 'ded': 220, 'net': 2357.4, 'to': 'chk'}
QUOTE = {'p': 191.25, 'pc': 189.5, 't': 1798600000}

# Every kind of entry, with every field the app can save and the awkward values they can hold.
EVERYTHING = {
    'acct': [
        {'id': 'chk', 'name': 'Checking 🏦', 'type': 'checking', 'open': 2400.55, 'keep': 500, 'icon': '🏦'},
        {'id': 'sav', 'name': 'Savings', 'type': 'savings', 'open': 8200},
        {'id': 'inv', 'name': 'Brokerage', 'type': 'invest', 'open': 14500, 'plan': 'roth'},
        {'id': 'cash', 'name': 'Кошелёк', 'type': 'cash', 'open': 0},
        {'id': 'card', 'name': "Rewards 'gold' card", 'type': 'credit', 'open': 310.1},
        {'id': 'loan', 'name': 'Car loan', 'type': 'loan', 'open': 9800},
        {'id': 'oth', 'name': 'Other', 'type': 'other', 'open': -12.34},
    ],
    'pay': [
        {'id': 'p1', 'date': '2026-12-15', **CHECK, 'split': [{'to': 'sav', 'amt': 200}, {'to': 'inv', 'pct': 12.5}], 'plan': PLAN},
        {'id': 'p2', 'date': '2026-11-30', 'src': 'Old job', 'gross': 900, 'tax': 100, 'net': 800, 'to': 'gone-account'},
        {'id': 'p3', 'date': '2026-12-20', 'src': 'Interest', 'gross': 4.21, 'tax': 0, 'net': 4.21, 'to': 'sav', 'extra': 'kept'},
        {'id': 'p4', 'date': '2026-12-21', 'src': 'Gift', 'gross': 100, 'tax': 0, 'net': 100, 'to': 'cash', 'extra': 'plan', 'plan': PLAN},
        {'id': 'rp-20261201', 'date': '2026-12-01', **CHECK, 'rec': 'rp'},
        {'id': 'p6', 'date': '2027-01-15', **CHECK},
        {'id': 'dvt3', 'date': '2026-11-13', 'src': 'AAPL dividend', 'gross': 2.75, 'tax': 0, 'net': 2.75, 'to': 'inv', 'extra': 'kept'},
    ],
    'exp': [
        {'id': 'e1', 'date': '2026-12-04', 'desc': 'Groceries', 'amt': 164.2, 'cat': 'needs', 'sub': 'Groceries', 'from': 'card', 'to': ''},
        {'id': 'e2', 'date': '2026-12-06', 'desc': 'Groceries refund', 'amt': -20.05, 'cat': 'needs', 'sub': 'Groceries', 'from': 'card', 'to': ''},
        {'id': 'e3', 'date': '2026-12-07', 'desc': '晚餐 🍜 <script>alert(1)</script>', 'amt': 72.8, 'cat': 'wants', 'from': 'chk', 'to': ''},
        {'id': 'e4', 'date': '2026-12-08', 'desc': 'To savings', 'amt': 400, 'cat': 'savings', 'from': 'chk', 'to': 'sav'},
        {'id': 'e5', 'date': '2026-12-09', 'desc': 'Buy funds', 'amt': 200, 'cat': 'invest', 'from': 'chk', 'to': 'inv'},
        {'id': 'e6', 'date': '2026-12-10', 'desc': 'Card payment', 'amt': 380, 'cat': 'xfer', 'from': 'chk', 'to': 'card'},
        {'id': 'e7', 'date': '2024-02-29', 'desc': 'Leap day', 'amt': 0.01, 'cat': 'wants', 'sub': 'A category since removed', 'from': '', 'to': ''},
        {'id': 're-20261203', 'date': '2026-12-03', 'desc': 'Netflix', 'amt': 15.49, 'cat': 'wants', 'sub': 'Subscriptions', 'from': 'card', 'to': '', 'rec': 're'},
        {'id': 'e9', 'date': '2027-02-01', 'desc': 'Ahead', 'amt': 12, 'cat': 'needs', 'from': 'chk', 'to': ''},
        *[{'id': f'x{n}', 'date': f'2026-{n:02}-11', 'desc': f'Shop {n}', 'amt': n * 10.1, 'cat': 'wants', 'sub': 'Shopping', 'from': 'chk', 'to': ''} for n in range(1, 13)],
    ],
    'owed': [
        {'id': 'o1', 'who': 'Marcus', 'amt': 60, 'date': '2026-10-05', 'note': 'Line one\nline two', 'paid': False},
        {'id': 'o2', 'who': 'Sam', 'amt': 200, 'date': '2026-11-02', 'note': '', 'paid': True, 'paidDate': '2026-11-18', 'to': 'chk'},
        {'id': 're-20261203_1', 'who': 'Jess', 'amt': 7.74, 'date': '2026-12-03', 'note': 'Netflix', 'paid': False, 'exp': 're-20261203'},
        {'id': 'o3', 'who': 'No date', 'amt': 5, 'date': '', 'note': '', 'paid': False},
    ],
    'cfg': [
        {'id': 'period', 'by': 'pay', 'rule': 'any', 'every': 'biweekly'},
        {'id': 'targets', 'needs': 45, 'wants': 25, 'savings': 20, 'invest': 10, 'm_needs': 'pct', 'm_wants': 'pct', 'm_savings': 'pct', 'm_invest': 'pct', 'was': {'pct': PLAN, 'amt': PLAN}},
        {'id': 'words', 'words': {'needs': ['costco', 'h mart'], 'wants': ['steam']}},
        {'id': 'categories', 'list': [
            {'name': 'Groceries', 'key': 'groceries', 'only': 'wants', 'from': 'card'},
            {'name': 'Fun money', 'key': 'fun', 'was': ['Entertainment', 'Fun']},
            {'name': 'Travel', 'key': 'travel', 'gone': True},
            {'name': 'Shopping', 'key': 'shopping', 'icon': '🛍️'},
            {'name': 'Pets 🐈', 'icon': '👨‍👩‍👧‍👦'},
        ]},
        {'id': 'cats', 'cats': {'wants': [{'name': 'From before'}]}},
        {'id': 'look', 'theme': 'dark', 'start': 'plan', 'main': 'teal', 'colors': {'needs': 'green', 'savings': 'blue', 'cat:groceries': '#a1b2c3', 'own:Pets 🐈': 'rose', 'later': 'x'}},
        {'id': 'dash', 'cards': [{'c': 'numbers', 'w': 6, 'show': ['safe', 'worth']}, {'c': 'goal', 'of': 'g1', 'w': 2}, {'c': 'account', 'of': 'chk'}, {'c': 'category', 'of': 'own:Pets 🐈', 'w': 3}, {'c': 'latest', 'off': True}, {'c': 'from-a-newer-app', 'shape': 'round'}, {'c': 'attention', 'w': 6}]},
        {'id': 'checkin', 'done': '2026-12-27'},
        {'id': 'year', 'seen': '2025'},
        {'id': 'invest', 'sort': 'gain', 'up': True},
        {'id': 'list_main', 'name': 'Maybe later'},
        {'id': 'list_a', 'name': 'Chips 🍟'},
        {'id': 'plan1', 'name': 'Tight month', 'needs': 60, 'wants': 10, 'savings': 20, 'invest': 10},
    ],
    'rec': [
        {'id': 'rp', 'kind': 'pay', 'freq': 'semi', 'start': '2026-12-01', 'day': 1, 'last': '2026-12-15', 'active': True, 'adj': True, 't': {**CHECK, 'split': [{'to': 'sav', 'pct': 10}]}},
        {'id': 're', 'kind': 'exp', 'freq': 'monthly', 'start': '2026-12-03', 'day': 3, 'last': '2026-12-03', 'active': True, 't': {'desc': 'Netflix', 'amt': 15.49, 'cat': 'wants', 'sub': 'Subscriptions', 'from': 'card', 'to': ''}},
        {'id': 'rv', 'kind': 'exp', 'freq': 'monthly', 'start': '2026-12-28', 'day': 28, 'active': True, 'vary': True, 'spread': True, 'share': [{'who': 'Sam', 'amount': 0}, {'who': 'Jess', 'amount': 20.5}], 't': {'desc': 'Electric', 'amt': 90, 'cat': 'needs', 'from': 'chk', 'to': ''}},
        {'id': 'rw', 'kind': 'exp', 'freq': 'weekly', 'start': '2026-10-31', 'day': 31, 'last': '2026-11-28', 'active': False, 't': {'desc': 'Paused', 'amt': 5, 'cat': 'wants', 'from': 'chk', 'to': ''}},
        {'id': 'rb', 'kind': 'pay', 'freq': 'biweekly', 'start': '2026-12-25', 'day': 25, 'active': True, 'vary': True, 't': {**CHECK, 'net': 0}},
    ],
    'hold': [
        {'id': 'h1', 'sym': 'AAPL', 'name': 'Apple', 'acct': 'inv', 'sh': 10.12345, 'cost': 1500.5, 'base': 1600, 'off': 1600, 'rg': 12.5, 'in': True, 'since': '2026-06-01', 'lots': [{'d': '2025-06-01', 'sh': 4, 'c': 600.25}, {'d': '2026-06-01', 'sh': 1.5}]},
        {'id': 'h2', 'sym': 'BRK.B', 'name': 'Berkshire', 'acct': 'inv', 'sh': 2, 'base': 900, 'off': 0, 'since': '2026-07-01'},
        {'id': 'h3', 'sym': 'GOOGL', 'name': 'Google', 'sh': 0, 'watch': True},
        {'id': 'h5', 'sym': 'GOOGL', 'sh': 0, 'watch': True, 'list': 'list_a'},
        {'id': 'h6', 'sym': 'BTC-USD', 'name': 'Bitcoin', 'acct': 'inv', 'sh': 0.00012345, 'base': 6, 'off': 0},
        {'id': 'h4', 'sym': 'SOLD', 'name': 'Sold Out', 'acct': 'inv', 'sh': 0, 'cost': 0, 'base': 0, 'off': -300, 'rg': 55},
    ],
    'mkt': [
        {'id': 'last', 'at': 0, 'q': {'AAPL': QUOTE, 'BRK.B': {'p': 480, 'pc': 481, 't': 0}, 'GOOGL': QUOTE}},
        {'id': 'd20261130', 'd': '2026-11-30', 'v': 2500, 'g': 100, 'a': {'inv': 42.5}},
        {'id': 'd20261229', 'd': '2026-12-29', 'v': 2600, 'g': 200, 'a': {'inv': -7}},
    ],
    'trade': [
        {'id': 't1', 'acct': 'inv', 'sym': 'AAPL', 'd': '2026-06-01', 'k': 'buy', 'sh': 1.5, 'amt': 300, 'key': 'a|b'},
        {'id': 't2', 'acct': 'inv', 'sym': 'AAPL', 'd': '2026-08-14', 'k': 'div', 'sh': 0, 'amt': 2.6, 'key': 'c'},
        {'id': 't3', 'acct': 'inv', 'sym': 'AAPL', 'd': '2026-11-13', 'k': 'div', 'sh': 0, 'amt': 2.75, 'key': 'hand'},
    ],
    'goal': [
        {'id': 'g1', 'name': 'Emergency fund', 'amt': 10000, 'acct': 'sav', 'rank': 1, 'by': '2027-06-01'},
        {'id': 'g2', 'name': 'Trip ✈️', 'amt': 1800, 'acct': 'sav', 'rank': 2},
    ],
}
TODAYS_SNAPSHOT = 'mkt/d20261230'


def by_name(contents):
    """Every entry under collection/id, without the version stamp."""
    return {f'{c}/{r["id"]}': {k: v for k, v in r.items() if k != '_v'} for c, rows in contents.items() for r in rows}


def differences(got, want):
    return {name: [got.get(name), want.get(name)] for name in {*got, *want} if got.get(name) != want.get(name)}


def steps(t):
    check = t.check

    def until(page, test):
        for _ in range(600):
            if page.evaluate(test):
                return
            page.wait_for_timeout(100)
        raise TimeoutError(test)

    def opened(page, text, phrase=t.PHRASE):
        return page.evaluate('async([t,p])=>{' + CRYPTO + 'const f=JSON.parse(t);return un(f.data,"backup",await keyOf(f.vault,p))}', [text, phrase])

    def sealed(page, like, contents):
        """The same backup file with other contents, as if that budget had held them."""
        return page.evaluate('async([t,p,c])=>{' + CRYPTO + """const f=JSON.parse(t),k=await keyOf(f.vault,p),iv=crypto.getRandomValues(new Uint8Array(12));
          f.data={v:1,iv:to(iv),ct:to(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:e.encode('backup')},k,e.encode(JSON.stringify(c))))};return JSON.stringify(f)}""", [like, t.PHRASE, contents])

    def open_dialog(page):
        page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.querySelector('#bkb').click()")

    def download(page):
        open_dialog(page)
        with page.expect_download() as file:
            page.click('#bk-dl')
        with open(file.value.path(), encoding='utf-8') as saved:
            text = saved.read()
        page.click('#bk-c')
        return text

    def restore(page, text, phrase=t.PHRASE, as_file=True):
        """Returns what the app says about it."""
        open_dialog(page)
        if as_file:
            page.set_input_files('#bk-f', {'name': 'backup.json', 'mimeType': 'application/json', 'buffer': text.encode()})
        else:
            page.fill('#bk-t', text)
        page.fill('#bk-p', phrase)
        page.evaluate("document.querySelector('#toast').textContent=''")
        page.click('#bk-r')
        until(page, "!document.querySelector('#bk').open||document.querySelector('#bk-e').textContent")
        page.wait_for_timeout(1200)
        return page.evaluate("document.querySelector('#bk').open?document.querySelector('#bk-e').textContent:document.querySelector('#toast').textContent")

    def person(email, new=True):
        """Another device, signed in to its own or an existing account."""
        other = Suite(t.browser.new_context(viewport={'width': 1280, 'height': 900}))
        other.errors = t.errors
        other.page.on('pageerror', lambda e: t.errors.append(str(e)[:200]))
        other.visit(TODAY)
        if new:
            other.sign_up(email)
        else:
            other.page.fill('#au-e', email)
            other.page.fill('#au-p', t.SIGN)
            other.page.click('#au-go')
            other.page.wait_for_selector('#lk-p1')
            other.page.wait_for_timeout(1000)
            other.unlock()
        return other

    def screens(page):
        """The words, amounts and choices on every tab."""
        return page.evaluate("""()=>Object.fromEntries([...document.querySelectorAll('[data-v]')].map((e,i)=>[e.dataset.v+' '+(e.id||i),e.textContent.replace(/\\s+/g,' ').trim()]))""")

    # past prices are fetched and saved too, but a backup leaves them out
    prices = [['2026-12-28', 190], ['2026-12-29', 191]]
    market = json.dumps({'history': {f'{s} years': prices for s in ('AAPL', 'BRK.B', 'BTC-USD', 'SPY')}}).encode()
    urllib.request.urlopen(urllib.request.Request(API + '/setmarket', data=market)).read()
    t.visit(TODAY)
    t.sign_up('first@example.com')
    page = t.page
    # just checked, in whatever time zone this runs, so the app does not ask for new prices
    EVERYTHING['mkt'][0]['at'] = page.evaluate('Date.now()')
    first = download(page)
    message = restore(page, sealed(page, first, EVERYTHING))
    want = by_name(EVERYTHING)
    check('says how many', message.startswith(f'Restored {len(want)} entries'), True)
    check('none skipped', 'skipped' in message, False)

    # what a backup holds is what was saved, down to every field
    backup = download(page)
    held = by_name(opened(page, backup))
    held.pop('cfg/setup')
    check('today’s closing value was added', bool(held.pop(TODAYS_SNAPSHOT, None)))
    check('the backup holds everything', differences(held, want), {})
    check('nothing readable in the file', [w for w in ('Checking', 'Netflix', 'Marcus', 'AAPL', 'Tight') if w in backup], [])

    # a new account
    other = person('second@example.com')
    check('starts empty', len(opened(other.page, download(other.page))['acct']), 0)
    check('restores the file', 'skipped' in restore(other.page, backup), False)
    again = by_name(opened(other.page, download(other.page)))
    again.pop('cfg/setup')
    again.pop(TODAYS_SNAPSHOT)
    check('the new account has everything', differences(again, want), {})
    t.visit(TODAY)
    other.visit(TODAY)
    mine, theirs = screens(page), screens(other.page)
    check('looked at every tab', len(mine) >= 5 and sum(map(len, mine.values())) > 5000)
    different = {k: [mine[k], theirs.get(k)] for k in mine if mine[k].replace('first@', '') != theirs.get(k, '').replace('second@', '')}
    check('every screen is the same', different, {})

    # from the server, on another device
    third = person('second@example.com', new=False)
    arrived = by_name(opened(third.page, download(third.page)))
    arrived.pop('cfg/setup')
    arrived.pop(TODAYS_SNAPSHOT)
    check('and it all reached the server', differences(arrived, want), {})
    restore(third.page, backup, as_file=False)
    twice = by_name(opened(third.page, download(third.page)))
    twice.pop('cfg/setup')
    twice.pop(TODAYS_SNAPSHOT)
    check('restoring twice adds nothing', differences(twice, want), {})

    third.view('invest')
    third.page.wait_for_timeout(1500)
    kept = opened(third.page, download(third.page))
    check('past prices are drawn but left out', [third.page.locator('#iv-c polyline').count(), 'hist' in kept], [1, False])

    # files that are not whole
    check('wrong passphrase', restore(other.page, backup, 'not the passphrase'), 'That passphrase does not open this backup.')
    broken = json.loads(backup)
    broken['data']['ct'] = 'AAAA' + broken['data']['ct'][4:]
    check('a damaged file is not blamed on the passphrase', 'damaged' in restore(other.page, json.dumps(broken)))
    check('a file cut short says so', 'cut short' in restore(other.page, backup[:-200]))

    # an entry this app cannot read is left out, and that is said
    row = next(r for r in json.loads(urllib.request.urlopen(API + '/dump').read()) if r['uid'] == 'u1' and r['coll'] == 'exp')
    bad = {'uid': 'u1', 'rows': [{'coll': 'exp', 'id': 'unreadable', 'data': row['data'], 'deleted': False}]}
    urllib.request.urlopen(urllib.request.Request(API + '/upsert', json.dumps(bad).encode(), {'content-type': 'application/json'}))
    other.visit(TODAY)
    check('one entry cannot be read', other.page.is_visible('#bad'))
    open_dialog(other.page)
    check('the backup says it is not in it', other.page.is_visible('#bk-u') and '1 entry' in other.text('#bk-u'))
    open_dialog(page)
    check('nothing to say when all is read', page.is_visible('#bk-u'), False)

    # years of entries, and a backup asked for before they are all open
    many = {'acct': EVERYTHING['acct'], 'exp': [{'id': f'm{n}', 'date': f'20{16 + n % 10}-{1 + n % 12:02}-{1 + n % 28:02}', 'desc': f'Entry {n}', 'amt': n / 100, 'cat': 'wants', 'from': 'chk', 'to': ''} for n in range(6000)]}
    big = person('third@example.com')
    check('restores years of entries', restore(big.page, sealed(page, first, many)), 'Restored 6007 entries')
    until(big.page, "document.body.textContent.includes('Encrypted · synced')")
    big.tap('#lockb')
    big.page.fill('#lk-p1', t.PHRASE)
    open_early = """()=>new Promise(done=>{const lock=document.querySelector('#lock');
      new MutationObserver(()=>{if(lock.hidden){document.querySelector('#bkb').click();document.querySelector('#bk-cp').click();done()}}).observe(lock,{attributes:true});
      document.querySelector('#lk-go').click()})"""
    big.page.evaluate(open_early)
    until(big.page, "document.querySelector('#bk-x').value")
    early = opened(big.page, big.page.input_value('#bk-x'))
    check('a backup made while opening is whole', [len(early['acct']), len(early['exp'])], [7, 6000])

    if t.shots:
        open_dialog(other.page)
        other.page.screenshot(path=f'{t.shots}/unreadable.png')


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    suite = Suite(browser.new_context(viewport={'width': 1280, 'height': 900}), sys.argv[1] if len(sys.argv) > 1 else None)
    suite.browser = browser
    suite.run(steps)

"""What the app really sends to Supabase for accounts: the real library, with the answers made up here."""
import base64
import json
import time

from playwright.sync_api import sync_playwright

from harness import APP, SUPABASE, WEB, PORT, Suite, _serve

USER = {'id': '00000000-0000-0000-0000-00000000000a', 'email': 'ann@example.com', 'aud': 'authenticated'}
PASSWORD = 'copper lantern walrus thimble'


def b64(value):
    return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip('=')


def session(email='ann@example.com'):
    token = '.'.join([b64({'alg': 'HS256', 'typ': 'JWT'}), b64({'sub': USER['id'], 'exp': int(time.time()) + 3600}), 'c2ln'])
    return {'access_token': token, 'refresh_token': 'r', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'user': {**USER, 'email': email}}


def steps(t):
    page, check, tap, text = t.page, t.check, t.tap, t.text
    sent, gone, writes = [], [], []

    def answer(route):
        request = route.request
        path = request.url.split(SUPABASE)[1].split('?')[0]
        body = json.loads(request.post_data or 'null') if request.method != 'OPTIONS' else None
        headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
        reply = lambda data, status=200: route.fulfill(status=status, headers=headers, content_type='application/json', body=json.dumps(data))
        if request.method == 'OPTIONS':
            return reply({})
        if path.startswith('/auth') or '/rpc/' in path:
            sent.append((request.method, path, {k: v for k, v in (body or {}).items() if v is not None and k != 'gotrue_meta_security'}))
        if path == '/rest/v1/records' and request.method == 'POST':
            writes.extend(body)
        if gone and path == '/auth/v1/logout':
            return reply({'code': 'user_not_found', 'message': 'User from sub claim in JWT does not exist'}, 500)
        if path == '/auth/v1/verify':
            if body['type'] == 'email_change' and body['email'] == 'new@example.com':
                return reply({'msg': 'Confirmation link accepted. Please proceed to confirm link sent to the other email', 'code': '200'})
            return reply(session('new@example.com' if body['type'] == 'email_change' else body['email']))
        if path == '/auth/v1/token':
            return reply(session())
        if path == '/auth/v1/user':
            return reply(USER)
        if path == '/rest/v1/rpc/delete_account':
            gone.append(1)
            return route.fulfill(status=204, headers=headers)
        reply([] if path.startswith('/rest') else {})

    last = lambda count=1: [(m, p, {k: v for k, v in b.items() if k in ('email', 'token', 'type', 'password')}) for m, p, b in sent[-count:]]
    page.route(SUPABASE + '/**', answer)
    # config.js as it will be once README step 9 is done
    page.add_init_script("let c;Object.defineProperty(window,'BT_CONFIG',{get:()=>c,set:v=>{c={...v,accountsReady:true}}})")
    page.goto(WEB + '#access_token=stolen&refresh_token=x&expires_in=3600&token_type=bearer&type=recovery')
    page.wait_for_selector('#au-e')
    check('a link cannot sign anyone in', [sent, page.evaluate("localStorage.getItem('bt-auth')")], [[], None])

    page.click('text=Forgot your password?')
    page.fill('#au-e', 'ann@example.com')
    page.click('#au-go')
    page.wait_for_selector('#au-c')
    check('asks for a code', last(), [('POST', '/auth/v1/recover', {'email': 'ann@example.com'})])
    page.fill('#au-c', '123 456')
    page.fill('#au-p', PASSWORD)
    page.click('#au-go')
    page.wait_for_selector('#lk-p2')
    check('uses it, then sets the password', last(2), [
        ('POST', '/auth/v1/verify', {'email': 'ann@example.com', 'token': '123456', 'type': 'recovery'}),
        ('PUT', '/auth/v1/user', {'password': PASSWORD}),
    ])
    page.fill('#lk-p1', t.PHRASE)
    page.fill('#lk-p2', t.PHRASE)
    page.click('#lk-go')
    page.wait_for_selector('#su-go')
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")

    t.view('me')
    tap('#me-ml')
    page.fill('#my-p', PASSWORD)
    page.fill('#my-m', 'new@example.com')
    tap('#my-go', 800)
    check('signs in again, then asks for the change', last(2), [
        ('POST', '/auth/v1/token', {'email': 'ann@example.com', 'password': PASSWORD}),
        ('PUT', '/auth/v1/user', {'email': 'new@example.com'}),
    ])
    page.fill('#my-c1', '111111')
    page.fill('#my-c2', '222222')
    tap('#my-go', 800)
    check('one code each', last(2), [
        ('POST', '/auth/v1/verify', {'email': 'new@example.com', 'token': '222222', 'type': 'email_change'}),
        ('POST', '/auth/v1/verify', {'email': 'ann@example.com', 'token': '111111', 'type': 'email_change'}),
    ])
    check('new address', text('#me-em'), 'new@example.com')

    # someone else signs in from another tab
    stored = page.evaluate("localStorage.getItem('bt-auth')")
    theirs = json.loads(stored)
    theirs['user'] = {**theirs['user'], 'id': '00000000-0000-0000-0000-00000000000b', 'email': 'bob@example.com'}
    writes.clear()
    page.evaluate("s=>localStorage.setItem('bt-auth',s)", json.dumps(theirs))
    tap('#nv-add', 50)
    tap('.tabs button[data-t=acct]', 50)
    page.fill('#a-name', 'Hers')
    page.fill('#a-bal', '5')
    tap('#f-acct .pri', 1500)
    check('her entries do not go to them', [w for w in writes if w['coll'] == 'acct'], [])
    page.wait_for_timeout(500)
    check('and her budget closes', text('#who'), 'bob@example.com')
    page.evaluate("s=>localStorage.setItem('bt-auth',s)", stored)
    page.reload()
    page.wait_for_selector('#lock', state='hidden')
    page.wait_for_timeout(600)
    page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    t.view('me')
    tap('#me-del')
    page.fill('#my-p', PASSWORD)
    tap('#my-go', 1500)
    page.wait_for_selector('#au-e')
    check('deletes by itself, naming nobody', [b for m, p, b in sent if p.endswith('delete_account')], [{}])
    check('forgets the session even if the server cannot end it', page.evaluate("localStorage.getItem('bt-auth')"), None)


with sync_playwright() as p:
    _serve(APP, PORT)
    time.sleep(1.5)
    browser = p.chromium.launch()
    Suite(browser.new_context(service_workers='block'), None).run(steps)

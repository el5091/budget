"""Shared by the browser tests: serves a copy of dist/ next to a stand-in for Supabase (mock-server.js).

Each suite gets its own ports from BT_PORT, so run_all.py can run several at once.
"""
import atexit
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(os.path.dirname(HERE), 'dist')
PORT = int(os.environ.get('BT_PORT', '8080'))
WEB = f'http://localhost:{PORT}/'
API = f'http://127.0.0.1:{PORT + 1}'
UNCONFIGURED_WEB = f'http://localhost:{PORT + 2}/'
SUPABASE = 'https://cpuojrqilhcbiqeergga.supabase.co'

os.environ.setdefault('NO_PROXY', '127.0.0.1,localhost')
for name in ('NODE_OPTIONS', 'NODE_PATH', 'NODE_COMPILE_CACHE', 'PLAYWRIGHT_NODEJS_PATH'):
    os.environ.pop(name, None)
os.environ['WS_NO_BUFFER_UTIL'] = os.environ['WS_NO_UTF_8_VALIDATE'] = '1'

_temp = tempfile.mkdtemp(prefix='budget-test-')
_running = []


def _read(path):
    with open(path, encoding='utf-8') as file:
        return file.read()


def _write(path, text):
    with open(path, 'w', encoding='utf-8', newline='\n') as file:
        file.write(text)


def _stage(folder, config):
    """Copies the built app, with another config.js and the stand-in allowed by the load rules."""
    site = os.path.join(_temp, folder)
    shutil.copytree(APP, site)
    _write(os.path.join(site, 'config.js'), config)
    page = _read(os.path.join(site, 'index.html'))
    assert SUPABASE in page
    _write(os.path.join(site, 'index.html'), page.replace(SUPABASE, API))
    return site


def _run(*command, **env):
    process = subprocess.Popen(command, env={**os.environ, **env}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    _running.append(process)
    return process


def _serve(site, port):
    return _run(sys.executable, '-m', 'http.server', str(port), '-d', site)


def serve():
    """Starts the stand-in server and the app; both stop when the test ends. Returns the app's folder."""
    site = _stage('site', _read(os.path.join(HERE, 'config.test.js')).replace('%API%', API))
    _run('node', os.path.join(HERE, 'mock-server.js'), PORT=str(PORT + 1))
    _serve(site, PORT)
    time.sleep(1.5)
    return site


def serve_unconfigured():
    """A copy whose config.js still has the placeholders."""
    placeholders = 'window.BT_CONFIG={supabaseUrl:"https://YOUR-PROJECT-ID.supabase.co",supabaseKey:"YOUR-PUBLISHABLE-KEY"};\n'
    _serve(_stage('unconfigured', placeholders), PORT + 2)


def keep_options_open(context):
    """Most tests fill in every box of the Add window, like someone who leaves "More options" open."""
    context.add_init_script("for(const f of ['exp','pay','in','move'])try{localStorage['bt-more-'+f]??='1'}catch{}")


class Suite:
    """What the newer browser tests share: counting checks, a signed-up budget, and short ways to look and tap."""
    SIGN = 'velvet otter lantern quilt'
    PHRASE = 'maple tugboat crimson fern'

    def __init__(self, context, shots=None, options_open=True):
        self.context, self.shots = context, shots
        if options_open:
            keep_options_open(context)
        self.passed, self.failures, self.errors = 0, [], []
        context.set_default_timeout(6000)
        self.page = context.new_page()
        self.page.on('pageerror', lambda e: self.errors.append(str(e)[:200]))

    def check(self, name, got, want=True):
        if got == want:
            self.passed += 1
        else:
            self.failures.append(f'{name}: got {got!r} want {want!r}')

    def visit(self, day):
        self.context.clock.set_fixed_time(day + 'T12:00:00')
        self.page.goto(WEB)
        self.page.wait_for_timeout(1500)
        if self.page.is_visible('#lk-p1') and not self.page.is_visible('#lk-p2'):
            self.unlock()

    def unlock(self):
        self.page.fill('#lk-p1', self.PHRASE)
        self.page.click('#lk-go')
        self.page.wait_for_selector('#lock', state='hidden')
        self.page.wait_for_timeout(700)

    def sign_up(self, email):
        page = self.page
        page.click('#au-sw')
        page.fill('#au-e', email)
        page.fill('#au-p', self.SIGN)
        page.click('#au-go')
        page.wait_for_selector('#lk-p2')
        page.fill('#lk-p1', self.PHRASE)
        page.fill('#lk-p2', self.PHRASE)
        page.click('#lk-go')
        page.wait_for_selector('#su-go')
        page.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")

    def text(self, selector):
        return self.page.evaluate("s=>document.querySelector(s).textContent.replace(/\\s+/g,' ').trim()", selector)

    def texts(self, selector):
        return self.page.evaluate("s=>[...document.querySelectorAll(s)].map(e=>e.textContent.replace(/\\s+/g,' ').trim())", selector)

    def tap(self, selector, wait=300):
        self.page.evaluate('s=>document.querySelector(s).click()', selector)
        self.page.wait_for_timeout(wait)

    def answer(self):
        """Opens what Overview asks, if it asks something."""
        if self.page.is_visible('#qst'):
            self.tap('#qst', 100)

    def view(self, name, part=None):
        self.page.evaluate('n=>{location.hash="#/"+n}', name)
        self.page.wait_for_timeout(200)
        if part:
            self.page.click(f'[data-v={name}] .parts [data-s={part}]')

    def lose_answer(self, path):
        """The next call reaches the server, but its answer never arrives."""
        def lose(route):
            route.fetch()
            route.abort()
        self.page.route(f'**{path}', lose, times=1)

    def add_account(self, name, kind, balance):
        self.tap('#nv-add', 50)
        self.tap('.tabs button[data-t=acct]', 50)
        self.page.fill('#a-name', name)
        self.page.select_option('#a-type', kind)
        self.page.fill('#a-bal', balance)
        self.tap('#f-acct .pri', 400)

    def fits(self, selector, view):
        """Nothing cut off or wider than the screen, at every width, light and dark."""
        self.page.evaluate("document.querySelector('#toast').classList.remove('show')")
        for scheme in ('light', 'dark'):
            self.page.emulate_media(color_scheme=scheme)
            for width in (320, 360, 390, 768, 1280):
                self.page.set_viewport_size({'width': width, 'height': 844})
                self.page.wait_for_timeout(150)
                cut = self.page.evaluate("""s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.id||e.tagName)""", selector)
                self.check(f'{view} fits {width} {scheme}', [cut, self.page.evaluate('document.documentElement.scrollWidth<=innerWidth')], [[], True])
                if self.shots and (width, scheme) in ((320, 'dark'), (390, 'light'), (1280, 'light'), (1280, 'dark')):
                    self.page.screenshot(path=f'{self.shots}/{view}-{scheme}-{width}.png', full_page=True)
        self.page.set_viewport_size({'width': 1280, 'height': 900})

    def run(self, steps):
        """Runs the steps, prints the result and ends the program."""
        import traceback
        try:
            steps(self)
            self.check('no page errors', self.errors, [])
        except Exception as error:
            lines = [line.lineno for line in traceback.extract_tb(error.__traceback__) if 'harness' not in line.filename]
            self.failures.append(f'stopped at {lines[:3]}: {str(error)[:600]}')
        print(f'\nRESULT {self.passed} passed, {len(self.failures)} failed')
        for failure in self.failures:
            print(' -', failure)
        sys.exit(1 if self.failures else 0)


@atexit.register
def _stop():
    for process in _running:
        process.terminate()
        process.wait()
    shutil.rmtree(_temp, ignore_errors=True)

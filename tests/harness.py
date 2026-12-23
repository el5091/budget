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


@atexit.register
def _stop():
    for process in _running:
        process.terminate()
        process.wait()
    shutil.rmtree(_temp, ignore_errors=True)

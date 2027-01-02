"""Runs every test, several at a time. Build first (npm test does both).

Needs node, and: pip install playwright && playwright install chromium
"""
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
AT_ONCE = min(5, os.cpu_count() or 1)
FIRST_PORT = 8100
SUITES = [f for f in os.listdir(HERE) if f.endswith(('_test.py', '_test.js'))]
SUITES.sort(key=lambda f: -os.path.getsize(os.path.join(HERE, f)))  # the longest first, so none runs alone at the end


def run(job):
    index, suite = job
    started = time.time()
    command = ['node' if suite.endswith('.js') else sys.executable, suite]
    env = {**os.environ, 'BT_PORT': str(FIRST_PORT + 10 * index), 'PYTHONUTF8': '1'}
    result = subprocess.run(command, cwd=HERE, env=env, capture_output=True, text=True, encoding='utf-8')
    return suite, result, time.time() - started


sys.stdout.reconfigure(encoding='utf-8', errors='replace')  # a failure can hold any character
failed = []
total = 0
with ThreadPoolExecutor(AT_ONCE) as pool:
    for suite, result, seconds in pool.map(run, enumerate(SUITES)):
        passed = re.search(r'RESULT (\d+) passed|(\d+)/\d+ .*passed', result.stdout)
        count = int(passed[1] or passed[2]) if passed else 0
        total += count
        ok = result.returncode == 0 and count > 0
        print(f"{'ok  ' if ok else 'FAIL'} {suite:22} {count:4} checks  {seconds:3.0f}s", flush=True)
        if not ok:
            failed.append(suite)
            print(result.stdout[-3000:], result.stderr[-2000:])
print(f"\n{total} checks passed" + (f"; failed: {', '.join(failed)}" if failed else ''))
sys.exit(1 if failed else 0)

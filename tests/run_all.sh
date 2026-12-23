#!/usr/bin/env bash
# Runs every test. Needs: node, python3, and `pip install playwright && playwright install chromium`.
set -e; cd "$(dirname "$0")"
node schedule_test.js
node prices_test.js
python3 sync_test.py
python3 features_test.py
python3 onboarding_test.py
python3 security_test.py
python3 paycheck_test.py
python3 layout_test.py
python3 invest_test.py

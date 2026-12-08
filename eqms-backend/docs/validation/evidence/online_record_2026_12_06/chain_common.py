"""Signature chain run (DEC-DOC-2026-12-06-06, DEV only). State of this run in chain_state.json; screenshots in chain/screens. DEVPW from the environment, never written."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
CHAIN_STATE = os.path.join(HERE, 'chain_state.json')
import ui
from ui import *   # noqa: F401,F403
ui.SHOTS = os.path.join(HERE, 'chain', 'screens'); os.makedirs(ui.SHOTS, exist_ok=True)
import lib31
lib31.RESULTS = os.path.join(HERE, 'results.json'); lib31.STATE = os.path.join(HERE, 'lib_state.json'); lib31.INDEX = os.path.join(HERE, 'index.json')
from lib31 import sql, U, attempt
S = json.load(open(CHAIN_STATE, encoding='utf-8')) if os.path.exists(CHAIN_STATE) else {}


def keep(**more):
    S.update(more); json.dump(S, open(CHAIN_STATE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


def snap(page, name):
    page.screenshot(path=os.path.join(ui.SHOTS, name + '.png')); print('shot', name, flush=True)

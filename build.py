#!/usr/bin/env python3
"""Deterministic zero-dependency build; Python 3 standard library only."""
from pathlib import Path
import json
root=Path(__file__).resolve().parent
src=root/'src'
manifest=json.loads((src/'manifest.json').read_text(encoding='utf-8'))
js="'use strict';\n"+'\n'.join('// source: '+p+'\n'+(src/p).read_text(encoding='utf-8') for p in manifest)
shell=(src/'app/shell.html').read_text(encoding='utf-8')
assert shell.count('<!-- GTM_BUNDLE -->')==1
out=shell.replace('<!-- GTM_BUNDLE -->','<script>\n'+js+'\n</script>')
(root/'index.html').write_text(out,encoding='utf-8')
print('Built',root/'index.html')

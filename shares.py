"""Extract AZTN's 2025 top-five market share ranges, pages 12–16."""
import json
import re
import sys
from pathlib import Path
import fitz
import requests

target = Path(sys.argv[1]) / 'az'
if not target.exists():
    r = requests.get('https://www.aztn.hr/ea/wp-content/uploads/2026/09/Prikaz-stanja-trgovina-na-malo-RH-2025-1.pdf', timeout=35)
    r.raise_for_status()
    target.write_bytes(r.content)

rows = {}
brands = {'KONZUM plus':'Konzum', 'SPAR':'SPAR', 'KTC':'KTC', 'NTL':'NTL',
          'NEWMIP':'NewMip', 'PPK-BJELOVAR':'PPK Bjelovar', 'SLAVONIJA BOŠKOVIĆ':'Slavonija Bošković'}
doc = fitz.open(target)
for n in range(11, 16):
    text = ' '.join(doc[n].get_text().split())
    if n == 11:
        text = text[text.index('GRAD ZAGREB'):]
    else:
        text = text.removeprefix(str(n+1)).strip()
    for block in text.split(' % '):
        if 'Tržišni udio' in block:
            county = block.split(' Tržišni')[0].removesuffix(' ŽUPANIJA').capitalize()
            county = county.replace('Grad zagreb', 'Grad Zagreb')
            rows[county] = []
            block = block.split('godini ')[1]
        m = re.match(r'(.+?) \[(\d+)-(\d+)\]', block)
        if m:
            rows[county].append([brands.get(m[1], m[1].title()), int(m[2]), int(m[3])])
assert len(rows) == 21 and all(len(v) == 5 for v in rows.values())
Path(__file__).with_name('shares.js').write_text('const shares=' + json.dumps(
    rows, ensure_ascii=False, indent=None) + ';\n', encoding='utf8')

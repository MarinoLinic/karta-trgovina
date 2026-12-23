"""Check the published directory against both geography and county sales series."""
from collections import Counter
import json
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).parent


def read_js(file, name):
    text = (ROOT / file).read_text(encoding='utf-8-sig').strip()
    return json.loads(text.removeprefix('const ' + name + '=').removesuffix(';'))


def validate(stores):
    shares = read_js('shares.js', 'shares')
    counties = read_js('region.js', 'region')['names']
    assert len(counties) == 21 and set(counties) == set(shares)
    assert {s['county'] for s in stores} == set(counties)
    counts = Counter(s['chain'] for s in stores)
    for county, series in shares.items():
        assert len({name for name, _, _ in series}) == len(series) == 5, county
        for name, low, high in series:
            assert counts[name], f'Missing retailer {name} in the national directory'
            assert 0 <= low < high <= 40, (name, county, low, high)
    seen = set()
    for row in stores:
        key = row['chain'], row['code']
        assert key not in seen, key
        seen.add(key)
        for field in ('chain', 'code', 'format', 'street', 'city', 'county', 'url'):
            assert isinstance(row[field], str) and row[field].strip(), (key, field)
        assert 42.37 < row['lat'] < 46.57 and 13.47 < row['lon'] < 19.46, key
        for field in ('url', 'article', 'source'):
            if field in row:
                url = urlsplit(row[field])
                assert url.scheme == 'https' and url.hostname and not url.username, (key, field)
        assert bool(row.get('area')) == bool(row.get('article')), key


if __name__ == '__main__':
    data = read_js('stores.js', 'directory')
    validate(data['stores'])
    print(f"{len(data['stores'])} listings checked · {data['date']}")

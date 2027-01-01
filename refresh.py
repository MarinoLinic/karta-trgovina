"""Build the static store directory. Supply an empty cache directory for a fresh run."""
import csv
from datetime import date
import io
import json
import math
from pathlib import Path
import re
import sys
import zipfile
import zlib

from bs4 import BeautifulSoup
import requests

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
root = Path(__file__).parent
stamp = cache / 'snapshot.txt'
if not stamp.exists():
    stamp.write_text(date.today().isoformat())
snapshot = stamp.read_text()


def read(key, url):
    path = cache / key
    if not path.exists():
        r = requests.get(url, timeout=40)
        r.raise_for_status()
        path.write_bytes(r.content)
    return path.read_text(encoding='utf-8-sig')


def html(key, url):
    return BeautifulSoup(read(key, url), 'lxml')


def directory(key, chain):
    page = read(key, f'https://najcijena.hr/trgovina/{chain}/poslovnice')
    # Next streams the complete marker array across several script elements.
    stream = ''.join(json.loads(m[1])[1] for m in re.finditer(
        r'self\.__next_f\.push\((\[1,.*?\])\)</script>', page))
    start = stream.rfind('[{"id":', 0, stream.rfind('"coordinates":{"lat"'))
    rows = json.JSONDecoder().raw_decode(stream[start:])[0]
    if any(isinstance(r['coordinates'], str) for r in rows):
        first = stream.index('"stores":[{"id":') + len('"stores":')
        initial = {r['id']: r for r in json.JSONDecoder().raw_decode(stream[first:])[0]}
        for r in rows:
            if isinstance(r['coordinates'], str):
                r['coordinates'] = initial[r['id']]['coordinates']
    assert len(rows) == len({r['id'] for r in rows})
    assert all(r.get('coordinates') for r in rows)
    return rows


def prices(chain):
    # Read just the stores.csv member from the daily archive, via HTTP ranges.
    file = cache / (chain + '.csv')
    if not file.exists():
        archive = json.loads(read('cl', 'https://api.cijene.dev/v0/list'))['archives'][0]
        def part(start, end):
            with requests.get(archive['url'], headers={'Range': f'bytes={start}-{end}'},
                              stream=True, timeout=45) as r:
                if r.status_code != 206:
                    raise RuntimeError('Archive range unavailable. Extract stores.csv manually.')
                return r.content
        offset = archive['size'] - 65536
        tail = zipfile.ZipFile(io.BytesIO(part(offset, archive['size'] - 1)))
        info = tail.getinfo(chain + '/stores.csv')
        start = offset + info.header_offset
        block = part(start, start + info.compress_size + 1024)
        head = 30 + sum(int.from_bytes(block[i:i + 2], 'little') for i in [26, 28])
        data = zlib.decompress(block[head:head + info.compress_size], -15)
        assert info.CRC == zlib.crc32(data)
        file.write_bytes(data)
    with file.open(encoding='utf-8-sig', newline='') as f:
        return {r['store_id']: r for r in csv.DictReader(f)}


stores = []


def add(chain, code, label, address, city, county, point, url, phone='', **other):
    lat, lon = (round(float(x), 6) for x in point)
    assert 42.37 < lat < 46.57 and 13.47 < lon < 19.46, (address, lat, lon)
    assert url.startswith('https://') and city.strip() and address.strip()
    row = dict(chain=chain, code=str(code), format=label, street=' '.join(address.split()),
               city=city.strip(), county=county.removesuffix(' županija'),
               lat=lat, lon=lon, url=url, phone=phone, **other)
    stores.append({k: v for k, v in row.items() if v})


def point(r):
    return r['coordinates']['lat'], r['coordinates']['lng']


def locate(rows, pos):
    def distance(r):
        lat, lon = point(r)
        return math.hypot(lat - pos[0], lon - pos[1])
    match = min(rows, key=distance)
    assert distance(match) < .001, (pos, match['address'])
    rows.remove(match)
    return match['county']


def konzum():
    places = directory('nz', 'konzum')
    url = 'https://trgovine.konzum.hr/'
    data = json.loads(read('kapi', url + 'api/locations/'))
    for r in data['locations']:
        pos = point(r)
        street, city = re.split(r',\s*\d{5}\s*', r['address'], maxsplit=1)
        if city.isupper():
            city = city.title()
        fmt = data['location_types'][r['type'][0]]
        add('Konzum', r['id'], fmt, street, city, locate(places, pos), pos, url,
            r['phone_number'], pickup='POKUPI' in r['type'])
    assert not places


def tommy():
    places = directory('nt', 'tommy')
    url = 'https://www.tommy.hr/prodavaonice'
    props = json.loads(html('t', url).find(id='__NEXT_DATA__').string)['props']['pageProps']
    result = next(q['state']['data'] for q in props['dehydratedState']['queries']
                  if q['queryKey'][0:3:2] == ['channels', 'list'])
    assert len(result['hydra:member']) == result['hydra:totalItems']
    for r in result['hydra:member']:
        pos = r['position']['latitude'], r['position']['longitude']
        a = r['address']
        add('Tommy', r['storeCode'], 'Tommy ' + r['storeType'], a['street'], a['city'],
            locate(places, pos), pos, url, r['phoneNumber'],
            services=[f['name'] for f in r['features'] if f['code'] != 'virtual-tour'])
    assert not places


def plodine():
    # Price-list IDs differ from locator IDs. Address-checked crosswalk for hypermarkets.
    hyper = {'001': 35, '008': 105, '015': 103, '054': 75, '055': 104, '061': 68,
             '064': 90, '066': 27, '073': 106, '091': 58, '108': 64}
    kinds = prices('plodine')
    assert set(hyper) == {k for k, r in kinds.items() if r['type'] == 'hipermarket'}, 'Review format changes'
    places = {r['storeUrl']: r for r in directory('np', 'plodine')}
    for tag in html('p', 'https://www.plodine.hr/supermarketi').select('.marker'):
        url = tag.a['href']
        code = int(url.split('/')[-2])
        r = places.pop(url)
        street = tag.select('p')[-1].get_text(strip=True).rsplit(',', 1)[0]
        fmt = 'Hipermarket' if code in hyper.values() else 'Supermarket'
        add('Plodine', code, fmt, street, r['city'], r['county'],
            (tag['data-lat'], tag['data-lng']), url, r.get('phone'))
    assert not places and len(kinds) == len([s for s in stores if s['chain'] == 'Plodine'])


def kaufland():
    kinds = prices('kaufland')
    places = {r['storeUrl']: r for r in directory('nk', 'kaufland')}
    for r in json.loads(read('kal', 'https://www.kaufland.hr/.klstorefinder.json')):
        url = 'https://www.kaufland.hr/usluge/poslovnica/' + r['friendlyUrl'] + '.html'
        kind = kinds.get(r['n'][2:], {}).get('type', 'Unclassified')
        add('Kaufland', r['n'], kind.capitalize(), r['sn'], r['t'], places.pop(url)['county'],
            (r['lat'], r['lng']), url, r['p'], opened=r['opd'][:10])
    assert not places


def lehem(chain, code):
    host = 'studenac.hr' if chain == 'Studenac' else 'spiza.tommy.hr'
    url = f'https://lehem.hr/trgovina/{host}/{code}'
    raw = read(('s' + code.lstrip('T')) if chain == 'Studenac' else code, url)
    return re.search(r'destination=([\d.]+)%2C([\d.]+)', raw).groups(), url


def studenac():
    page = html('st', 'https://www.studenac.hr/trgovine')
    addresses = {li.a['href']: li.h3.get_text(strip=True) for li in page.select('.marketlisting__item')}
    rows = directory('naj', 'studenac')
    assert set(addresses) == {r['storeUrl'] for r in rows}
    for r in rows:
        url = r['storeUrl']
        code = re.search(r'/t(\d+)', url)[1]
        if '/1558/t1583-pula' in url and any('/1599/t1583-pula' in k and addresses[k] == addresses[url] for k in addresses):
            continue  # Same code and address. The second pin agrees with the street number.
        pos, source, note = point(r), None, None
        if code in ('522', '620'):
            pos, source = lehem('Studenac', 'T' + code)
        if code in ('991', '992') and 'Mon Perin' in r['address']:
            # Both directory pins point to the same inland town centre.
            lat, lon, area = {'991': (45.00448, 13.72365, '169963984'),
                              '992': (45.01773, 13.71461, '169964005')}[code]
            pos, source = (lat, lon), 'https://mapcarta.com/W' + area
            note = 'Approximate campsite position'
        add('Studenac', 'T' + code, 'Studenac', r['address'].removesuffix(', ' + r['city']),
            r['city'], r['county'], pos, url, r.get('phone'), note=note, source=source)


def supplements():
    # Distinct price-list addresses missing from the locators. Opening status unknown.
    for chain, extras in [
        ('Tommy', {'10113': 'Šibensko-kninska', '10195': 'Splitsko-dalmatinska',
                   '10272': 'Zadarska', '10279': 'Zadarska', '10315': 'Dubrovačko-neretvanska',
                   '10403': 'Primorsko-goranska'}),
        ('Studenac', {'1621': 'Zagrebačka'})
    ]:
        entries = prices(chain.lower())
        for code, county in extras.items():
            r = entries.get(code)
            if not r:
                continue
            pos, url = lehem(chain, code)
            if any(s['chain'] == chain and math.dist((s['lat'], s['lon']), tuple(map(float, pos))) < .00025 for s in stores):
                continue
            kind = {'supermarket': 'Supermarket', 'prodavaonica': 'Shop',
                    'hipermarket': 'Hipermarket'}.get(r['type'], 'Unclassified')
            add(chain, code, kind, r['address'], r['city'], county, pos, url,
                extra=True, note='Price list only · opening status unconfirmed')

def eurospin():
    base = 'https://www.eurospin.com/hr-hr/nase-poslovnice/'
    markers = html('eu2', base).select_one('[data-js="markers"]')
    rows = {r['businessStoreId']: r for r in json.loads(markers.string)}
    places = {r['storeUrl']: r for r in directory('ne', 'eurospin')}
    prices_by_id = prices('eurospin')
    # Three stores with published branch pages are absent from the locator index.
    extra = {'310003': ('zadar', 'Zadarska'), '310014': ('slavonski-brod', 'Brodsko-posavska'),
             '310032': ('dugo-selo', 'Zagrebačka')}
    assert set(prices_by_id) - rows.keys() <= extra.keys(), 'Review Eurospin store changes'
    for code, r in prices_by_id.items():
        if code in rows:
            loc = rows[code]
            url = loc['storeDetailUrl']
            county = places.pop(url)['county']
            street = re.split(r', \d{5,6}', loc['address'])[0]
        else:
            slug, county = extra[code]
            url = base + slug + '/'
            page = html('e' + code[-2:], url)
            loc = next(j['geo'] for j in (json.loads(s.string) for s in
                       page.select('script[type="application/ld+json"]')) if j['@type'] == 'GroceryStore')
            street = r['address'].removesuffix(' ' + r['city'])
        fmt = 'Discount store' if r['type'] == 'diskontna_prodavaonica' else 'Supermarket'
        add('Eurospin', code, fmt, street, r['city'], county,
            (loc['latitude'], loc['longitude']), url)
    assert not places


def other_chains():
    metro = directory('nm', 'metro')
    assert len(metro) == len(prices('metro'))
    for r in metro:
        code = r['storeUrl'].split('/')[-1]
        add('METRO', code, 'Wholesale', r['address'].split(',')[0], r['city'],
            r['county'], point(r), r['storeUrl'], r.get('phone'), branch=r['name'])

    kiosks = json.loads(read('inost', 'https://www.inovine.hr/wp-admin/admin-ajax.php?action=asl_load_stores'))
    kinds = prices('inovine')
    for r in kiosks:
        code = re.search(r'\d+', r['title'])[0]
        county = r['state'].replace('Splitako', 'Splitsko').replace('-Neretvanska', '-neretvanska')
        if not county and r['city'] == 'Zagreb':
            county = 'Grad Zagreb'
        fmt = {'kiosk': 'Kiosk', 'prodavaonica': 'Shop'}.get(kinds.get(code, {}).get('type'), 'Unclassified')
        add('iNovine', code, fmt, r['street'], r['city'], county,
            (r['lat'], r['lng']), 'https://www.inovine.hr/lokator-prodajnih-mjesta/')

    for r in directory('nti', 'tisak'):
        street = re.split(r', \d{5}', r['address'])[0]
        fmt = 'Tisak media' if 'tisakmedia' in r['name'].lower() else (
            'Tisak plus' if 'tisakplus' in r['name'].lower() else 'Kiosk')
        add('Tisak', r['id'], fmt, street.title() if street.isupper() else street,
            r['city'].title(), r['county'], point(r), 'https://lokator.tisak.hr/', branch=r['name'])


    # Reconciliation of 557 published price addresses against 556 directory rows.
    extra = prices('tisak').get('926680')
    if extra and not any(s['chain']=='Tisak' and s['street'].lower()==extra['address'].lower() for s in stores):
        add('Tisak', '926680', 'Kiosk', extra['address'], extra['city'], 'Grad Zagreb',
            (45.812911,15.97714), 'https://lokator.tisak.hr/', extra=True,
            source='https://www.auto-karta-hrvatske.com/zagreb/trg-bana-josipa-jelacica/17/',
            note='Price list only · opening status unconfirmed')


def tommy_areas():
    # City of Rijeka lease register, premises rather than sales floors.
    city = 'https://www.rijeka.hr/wp-content/uploads/2026/04/Prijedlog-zakljucka-o-zahtjevu-zakupnika-za-priznanjem-pravnog-sljednistva-te-sklapanju-dodataka-ugovora-o-zakupu-poslovnih-prostora-TD-Tommy-d.o.o.pdf'
    areas = {385: 487, 402: 63, 379: 875, 397: 196, 396: 260}
    for s in stores:
        if s['chain'] != 'Tommy' or not s['code'].startswith('T-'):
            continue
        n = int(s['code'][2:])
        if n in areas:
            s.update(area=f'{areas[n]} m² leased premises', article=city)


def reconcile():
    # Independently matched address points from DGU INSPIRE via Lehem.
    page = html('lemap', 'https://lehem.hr/karta')
    url = 'https://lehem.hr' + page.select_one('[data-trgovine]')['data-trgovine']
    data = json.loads(read('lelist', url))
    assert data['stupci'][1:6] == ['lat', 'lon', 'navod', 'host', 'oznaka']
    coords = {(row[4], row[5].lstrip('T0')): (row[1]/1e6, row[2]/1e6, row[5])
              for row in data['trgovine'] if row[3] == 0}
    reviewed = {
        'Konzum': '1714 1535 1514 858 3276'.split(),
        'Tommy': '325 332 339 346 355 362'.split(),
        'Studenac': ('1505 1835 407 152 1734 1011 313 959 1230 176 1203 1049 477 1184 1628 1040 1427 '
                     '1201 955 966 1426 1658 960 965 772 822 1107 581 319 1104 1362 422 1185 1204 '
                     '1110 1034 919 1589 1423 1187 1550 1496 88 744 239 1345 483 1389 579 355 720 '
                     '409 932 1066 258 1064 218 18 755 754 437 578 1076 138').split()
    }
    plodine_ids = {2:57, 118:151, 12:85, 14:34, 24:124, 135:138, 116:143, 30:94,
                   112:131, 117:136, 114:109, 134:163, 141:144, 157:189, 115:140}
    counties = {'1505':'Istarska', '1835':'Ličko-senjska', '407':'Dubrovačko-neretvanska',
                '152':'Dubrovačko-neretvanska', '1734':'Primorsko-goranska', '1230':'Zagrebačka'}
    for s in stores:
        chain, code = s['chain'], s['code'].lstrip('T-0')
        s['city'] = {'Cakovec':'Čakovec','Cazma':'Čazma','Sibenik':'Šibenik'}.get(s['city'],s['city'])
        if chain == 'iNovine' and code in ('134','562'):
            lat, lon, area = {'134': (44.81327,13.9347,'297067624'),
                              '562': (43.93009,15.45106,'304442712')}[code]
            s.update(lat=lat, lon=lon, source='https://mapcarta.com/W'+area, note='Approximate beach position')
        if chain == 'Tisak' and 'Čatrnja 172' in s['street']:
            s['city'] = 'Rakovica'
        if chain == 'Studenac' and code in ('1866','1840'):
            # The directory transposed these two pairs. Their counterparts match DGU exactly.
            lat, lon, county = {'1866': (42.971697,17.050142,'Dubrovačko-neretvanska'),
                                '1840': (45.317259,13.56731,'Istarska')}[code]
            s.update(lat=lat, lon=lon, county=county)
        if chain == 'Studenac' and code == '1610':
            s['city'] = 'Gradac'
        if chain == 'Studenac' and code == '475':
            s['city'] = 'Selce'
        if chain == 'Plodine' and code == '29':
            s.update(lat=45.12021, lon=14.11999, source='https://mapcarta.com/W294562774')
        if chain == 'Konzum' and code in ('676', '1533'):
            lat, lon = {'676': (46.265,16.52), '1533': (44.92742,13.80349)}[code]
            s.update(lat=lat, lon=lon, source='https://www.geonames.org/', note='Approximate town position')
        if chain == 'Plodine' and int(code) in plodine_ids:
            address_id = str(plodine_ids[int(code)])
        elif code in reviewed.get(chain, []):
            address_id = str(10000+int(code)) if chain == 'Tommy' else code
        else:
            continue
        host = 'spiza.tommy.hr' if chain == 'Tommy' else chain.lower() + '.hr'
        lat, lon, raw = coords[host, address_id]
        s.update(lat=lat, lon=lon, source=f'https://lehem.hr/trgovina/{host}/{raw}')
        if chain == 'Studenac' and code in counties:
            s['county'] = counties[code]

def regional_stores():
    # Keep one listing per current branch. NewMip merged into Trgovina Krk in
    # June 2026. Its shop numbers now occur in Krk's 126xxx series. Use the
    # current directory for pins, with the old network as a separate filter.
    rows = []
    for file in ('regional_a.json', 'regional_b.json', 'jadranka.json'):
        rows.extend(json.loads((root / file).read_text(encoding='utf-8-sig')))
    former = {s['code']: s for s in rows if s['chain'] == 'NewMip'}
    for s in rows:
        chain, code = s['chain'], s['code']
        if chain == 'NewMip':
            continue
        if chain == 'KTC' and code.startswith(('djecjicentar', 'dobrakob', 'kucnepotrepstine')):
            continue  # Toys, hunting and homeware departments.
        # Building supplies, outlets and non-food departments in the main locator.
        # https://trgovina-krk.hr/ostale-prodavaonice/
        if chain == 'Trgovina Krk' and code in {
            '112088', '123635', '121172', 'prodavaonica-171-kutina', '121007-milanaprpica65'
        }:
            continue
        if chain == 'Trgovina Krk' and code.startswith('126') and code.isdigit():
            old = former.get(str(int(code[3:])))
            if code in {'126005', '126051', '126031'}:
                continue  # Shared premises in Sisak, counted once per address.
            if int(code[3:]) <= 424:
                s.update(chain='NewMip', operator='Trgovina Krk')
                if old and old['street'].casefold() == s['street'].casefold():
                    s['previous'] = old['url']
                    if old.get('coordinateSource', '').startswith('https://geoportal.dgu.hr/'):
                        if math.dist((s['lat'], s['lon']), (old['lat'], old['lon'])) < .01:
                            s.update(lat=old['lat'], lon=old['lon'], source=old['coordinateSource'])
        if s['format'] == 'Unclassified' and chain == 'Trgovina Krk' and re.match(
                r'^(Market|Prodavaonica|Butiga)\b', s.get('branch', ''), re.I):
            s['format'] = 'Shop'
        stores.append(s)


def build():
    konzum()
    tommy()
    plodine()
    kaufland()
    studenac()
    for key, name, fmt in [('nl', 'Lidl', 'Supermarket'), ('ns', 'SPAR', 'SPAR'),
                           ('ni', 'INTERSPAR', 'INTERSPAR')]:
        for r in directory(key, name.lower()):
            street = re.split(r',\s*\d{5}\s*', r['address'])[0]
            add('Lidl' if name == 'Lidl' else 'SPAR', r['id'], fmt, street, r['city'],
                r['county'], point(r), r['storeUrl'], r.get('phone'))
    supplements()
    eurospin()
    other_chains()
    tommy_areas()
    reconcile()
    areas = {
        '1280': ('2,355 m² sales floor', 'konzum-otvorio-moderni-super-konzum-na-jankomiru'),
        '1435': ('1,772 m² total area', 'u-ovoj-godini-ulazemo-25-milijuna-eura-u-siranje-i-modernizaciju-maloprodajne-mreze'),
        '1625': ('2,250 m² store area', 'u-ovoj-godini-ulazemo-vise-od-10-milijuna-eura-u-sirenje-i-modernizaciju-mreze'),
        '1325': ('Over 3,000 m² store area', 'nastavljamo-s-ulaganjima-u-maloprodaji-super-konzum-u-slavonskom-brodu-otvorio-vrata-kupcima')
    }
    for s in stores:
        if s['chain'] == 'Konzum' and s['code'] in areas:
            label, slug = areas[s['code']]
            assert s['format'] == 'Super Konzum'
            s.update(area=label, article='https://tvrtka.konzum.hr/mediji/' + slug + '/')
    for s in stores:
        if s['chain'] == 'Kaufland' and s['code'] == 'HR7530':
            s.update(area='2,512 m² sales floor',
                     article='https://www.zgportal.com/business/kaufland-jelkovec-otvorena-nova-poslovnica-s-vise-od-18-000-proizvoda-i-59-novih-radnih-mjesta/')
            if s['format'] == 'Unclassified':
                s['format'] = 'Hipermarket'  # More than 2,500 m² of sales floor.
    regional_stores()
    assert len({(s['chain'], s['code']) for s in stores}) == len(stores)
    assert len({s['county'] for s in stores}) == 21
    for chain in sorted({s['chain'] for s in stores}):
        rows = [s for s in stores if s['chain'] == chain]
        print(chain, len(rows), sorted({s['format'] for s in rows}))
    from validate import validate
    validate(stores)
    text = json.dumps(dict(date=snapshot, stores=stores), ensure_ascii=False, separators=(',', ':'))
    (root / 'stores.js').write_text('const directory=' + text + ';\n', encoding='utf8')
    print(len(stores), 'mapped')


if __name__ == '__main__':
    build()

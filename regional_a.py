"""Build the five regional grocery chains into regional_a.json.

Run: py regional_a.py CACHE_DIRECTORY
The cache holds public locator responses, price-list branch indexes, and address points.
"""
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from html import unescape
import json
import math
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import parse_qs, quote, urlsplit

from bs4 import BeautifulSoup
from shapely.geometry import MultiPolygon, Point

from refresh import directory, prices, read

ROOT = Path(__file__).parent
KTC = 'https://www.ktc.hr/lokacije-68/68'
KTC_LIST = 'https://www.ktc.hr/popis-prodajnih-mjesta-996/996'
NTL = 'https://ntl.hr/prodajna-mjesta/'
KRK = 'https://trgovina-krk.hr/prodavaonice/'
KRK_SCHEDULE = 'https://trgovina-krk.hr/raspored-rada-nedjeljom/'
KRK_API = ('https://trgovina-krk.hr/wp-admin/admin-ajax.php'
           '?action=nedjelje_map_fetch_stores&post_type=prodavaonice')
RIBOLA = 'https://ribola.hr/poslovnice/'
RIBOLA_LIST = 'https://ribola.hr/popis-prodajnih-mjesta/'
RIBOLA_API = 'https://ribola.hr/wp-admin/admin-ajax.php?action=asl_load_stores'
BOSO = 'https://www.boso.hr/poslovnice/'
BOSO_PRICE = 'https://www.boso.hr/cjenik/'
LEHEM = 'https://lehem.hr'
FORMATS = {'minimarket': 'Shop', 'klasicna prodavaonica': 'Shop',
           'supermarket': 'Supermarket', 'hipermarket': 'Hipermarket'}
POSTCODE = re.compile(r'(?<!\d)\d{2}\s?\d{3}(?!\d)')
ADDRESS_TAGS = re.compile(r'<[^>]+>')

rows = []
omitted = []


def soup(key, url):
    return BeautifulSoup(read('regional-a-' + key, url), 'lxml')


def clean(text):
    return ' '.join(unescape(text or '').split())


def norm(text):
    ascii_text = unicodedata.normalize('NFKD', clean(text).lower().replace('đ', 'd'))
    return re.sub(r'[^a-z0-9]', '', ascii_text.encode('ascii', 'ignore').decode())


def street_key(text):
    text = re.sub(r'\b(?:ulica|ul\.|trg|cesta)\s*', '', text.lower())
    return norm(text)


def units(address, city=''):
    address = clean(address).strip(' ,')
    parts = [piece.strip() for piece in address.split(',') if piece.strip()]
    street = parts[0] if parts else ''
    if len(parts) == 1 and POSTCODE.search(street):
        street, last = POSTCODE.split(street, maxsplit=1)
        city = last.strip(' ,') or city
    elif len(parts) > 1:
        tail = [POSTCODE.sub('', piece).strip() for piece in parts[1:] if norm(piece) not in ('hr', 'croatia', 'hrvatska')]
        localities = [piece for piece in tail if piece]
        if localities:
            city = localities[0]
    return clean(street), clean(POSTCODE.sub('', city).strip(' ,'))


def point(lat, lon):
    try:
        lat, lon = round(float(lat), 6), round(float(lon), 6)
    except (TypeError, ValueError):
        return None
    if 42.37 < lat < 46.57 and 13.47 < lon < 19.46:
        return lat, lon
    return None


def coords(record):
    return point(record['lat'], record['lng'])


def county_map():
    text = (ROOT / 'region.js').read_text(encoding='utf8')
    data = json.loads(text.removeprefix('const region=').strip().removesuffix(';'))
    def geometry(polygons):
        if isinstance(polygons[0][0][0], (float, int)):
            polygons = [polygons]
        return MultiPolygon([(p[0], p[1:]) for p in polygons])

    return {name: geometry(polygons)
            for name, polygons in zip(data['names'], data['counties'], strict=True)}


def county_for(position, preferred=None):
    if preferred:
        preferred = preferred.removesuffix(' županija')
    geometry = Point(position[1], position[0])
    name = min(COUNTIES, key=lambda key: COUNTIES[key].distance(geometry))
    if preferred in COUNTIES and COUNTIES[preferred].distance(geometry) < .003:
        return preferred
    return name


def add(chain, code, street, city, position, url, fmt='Unclassified',
        source=None, county=None, phone=None, branch=None, notes=(), extra=False):
    if not (street and city and position):
        omitted.append(f'{chain} {code} | {street}, {city} | {url}')
        return
    lat, lon = position
    row = dict(chain=chain, code=str(code), format=fmt, street=clean(street), city=clean(city),
               county=county_for(position, county), lat=lat, lon=lon, url=url)
    for k, v in [('source', source), ('phone', clean(phone)), ('branch', clean(branch)),
                 ('note', ' · '.join(notes)), ('extra', extra)]:
        if v:
            row[k] = v
    rows.append(row)


def naj(chain):
    return directory('regional-a-naj-' + chain, chain)


def naj_url(chain):
    return f'https://najcijena.hr/trgovina/{chain}/poslovnice'


def lehem_points():
    url = soup('lemap', LEHEM + '/karta').select_one('[data-trgovine]')['data-trgovine']
    data = json.loads(read('regional-a-lepoints', LEHEM + url))
    assert data['stupci'][1:9] == ['lat', 'lon', 'navod', 'host', 'oznaka', 'lanac', 'adresa', 'mjesto']
    return {(r[4], r[5]): r for r in data['trgovine'] if r[3] == 0}


def address_point(host, code):
    row = ADDRESS_POINTS.get((host, code))
    if row:
        url = f'{LEHEM}/trgovina/{host}/{quote(code, safe="")}'
        return point(row[1] / 1e6, row[2] / 1e6), url
    return None, None


def price_format(record):
    return FORMATS.get(record.get('type'), 'Unclassified')


def price_match(street, city, catalog, minimum=.78):
    candidates = []
    for code, entry in catalog.items():
        other_street, _ = units(entry['address'])
        if norm(city) != norm(entry['city']) or not other_street:
            continue
        if re.findall(r'\d+', street) != re.findall(r'\d+', other_street):
            continue
        similarity = SequenceMatcher(None, street_key(street), street_key(other_street)).ratio()
        if similarity >= minimum:
            candidates.append((similarity, code, entry))
    candidates.sort(reverse=True)
    if candidates and (len(candidates) == 1 or candidates[0][0] > candidates[1][0]):
        return candidates[0][1:]


def ktc():
    for box in soup('ktc', KTC).select('.lsi-box'):
        link = box.select_one('.lsi-address a')
        if not link:
            continue
        title = box.h3.get_text(' ', strip=True)
        street, city = units(link.get_text(' ', strip=True))
        destination = parse_qs(urlsplit(link['href']).query)['destination'][0]
        phone = box.select_one('a[href^="tel:"]')
        fmt = ('Supermarket' if title.startswith('Supermarket') else
               'Unclassified' if title.startswith('Trgovački centar') else 'Shop')
        add('KTC', norm(title), street, city, point(*destination.split(',')), KTC, fmt,
            source=link['href'], phone=phone.get_text(strip=True) if phone else '', branch=title)
    # The price-list branch at the older Velika Gorica address is absent
    # from the interactive locator, but is still listed in KTC's retail directory.
    entry = prices('ktc').get('PJPJ8B')
    if entry:
        position, source = address_point('ktc.hr', 'PJ8B')
        add('KTC', 'PJPJ8B', 'Trg kralja Petra Krešimira IV 1', entry['city'], position,
            KTC_LIST, 'Supermarket', source=source, extra=True,
            notes=('Retail and price lists only, opening status unconfirmed',))


def ntl():
    script = soup('ntl', NTL).find(id='map-js-extra').get_text()
    stores = json.JSONDecoder().raw_decode(script.split('var locations = ', 1)[1])[0]
    catalog = prices('ntl')
    member_names = ('Boso', 'Bakmaz', 'Gavranović', 'Robin', 'Dergez', 'Trgovina Krk', 'NewMip')
    member_prefixes = tuple(norm(name) for name in member_names)
    references = defaultdict(list)
    for r in naj('ntl'):
        references[coords(r['coordinates'])].append(r)
    # Boso's own locator and current branch price files corroborate these addresses.
    boso_transfers = {'14600', '14601', '15283', '2283'}
    seen = set()
    for r in sorted(stores, key=lambda r: r['id']):
        if str(r['id']) in boso_transfers:
            continue
        if r['country'] != 'hr' or norm(r['title']).removeprefix('ntl').startswith(member_prefixes):
            continue
        title_key = norm(r['title'])
        city = POSTCODE.sub('', r['place']).strip()
        street = clean(r['street'])
        position = coords(r['position'])
        identity = norm(city), street_key(street), position
        if identity in seen:
            continue
        seen.add(identity)
        peers = references.get(position, [])
        named = [peer for peer in peers if norm(peer['name']).removeprefix('ntl') == title_key.removeprefix('ntl')]
        peer = named[0] if len(named) == 1 else peers[0] if len(peers) == 1 else None
        match = price_match(street, city, catalog)
        fmt = price_format(match[1]) if match else 'Unclassified'
        if 'supermarket' in title_key:
            fmt = 'Supermarket'
        elif fmt == 'Unclassified' and ('trgovina' in title_key or 'prodavaonica' in title_key):
            fmt = 'Shop'
        add('NTL', r['id'], street, city, position, NTL, fmt,
            source=naj_url('ntl') if peer else None, county=peer['county'] if peer else None,
            phone=peer['phone'] if peer else None, branch=r['title'])


def krk():
    official = json.loads(read('regional-a-krkapi', KRK_API))
    catalog = prices('trgovina-krk')
    references = {r['storeUrl']: r for r in naj('trgovina-krk')}
    groups = defaultdict(list)
    # Address corrections resolved against the retailer's operating schedule or
    # a second retailer listing with the same branch code and phone.
    corrected_addresses = {
        '111506': ('Vranja 14', 'Vranja', KRK_SCHEDULE),
        '121124': ('Zagrebačka 43', 'Goričica', KRK),
        '121671': ('Mirogojska 4', 'Sivica', KRK),
        '125070': ('Badema 16', 'Zagreb', KRK_SCHEDULE),
        '125152': ('Slavka Čora 37', 'Čehi', KRK),
        '125182': ('Paromlinska cesta 70', 'Zagreb', KRK_SCHEDULE),
        '126001': ('Stjepana i Antuna Radića 10', 'Sisak', 'https://new.mip.hr/prodavaonice'),
        '126093': ('Seljine brigade 1/2', 'Staro Čiče', KRK),
    }
    for r in official:
        url = r['link']
        codes = re.findall(r'\b\d{6}\b', r['title'] + ' ' + url)
        code = codes[0] if codes else urlsplit(url).path.strip('/').split('/')[-1]
        # The map response includes unpublished WordPress posts whose public URLs 404.
        if '?post_type=' in url:
            continue
        # The same address exists in NTL's own up-to-date locator and has no Krk price listing.
        if code == '121625' and code not in catalog:
            continue
        if code == 'p-o-5-oroslavje' or '/p-rkb-1-bistricanka-marija-bistrica/' in url:
            continue
        groups[code].append(r)

    seen_price_codes = set()
    for code, candidates in groups.items():
        entry = catalog.get(code, {})
        unique = {}
        for r in sorted(candidates, key=lambda r: (not bool(coords(r)), r['link'] not in references)):
            street, city = units(r['adresa'])
            address = street_key(re.split(r'\s*\(', street)[0])
            if address in unique:
                continue
            unique[address] = r
        for address, r in unique.items():
            closed = bool(re.search(r'priv?remeno zatvoreno|(?:pon(?:edjeljak)?\.? - ned(?:jelja)?\.?:) zatvoreno',
                                    r['radno-vrijeme'].lower()))
            if len(unique) > 1 and closed and any('zatvoreno' not in x['radno-vrijeme'].lower()
                                                  for x in unique.values()):
                continue
            url = r['link']
            ref = references.get(url)
            title = clean(r['title'])
            fallback_city = (ref or {}).get('city') or entry.get('city') or title.rsplit('–', 1)[-1].split(' (')[0]
            street, city = units(r['adresa'], fallback_city)
            if code == '111206':
                city = 'Soline'
            position = coords(r)
            source = KRK
            if code in corrected_addresses:
                street, city, source = corrected_addresses[code]
            notes = ['Retailer lists this branch as closed or seasonal'] if closed else []
            corrected, evidence = address_point('trgovina-krk.hr', code)
            if corrected and (not position or math.dist(position, corrected) > .003):
                listed_street = units(entry.get('address', ''))[0]
                same_address = street_key(street) == street_key(listed_street)
                if same_address and not (code == '121007' and not ref):
                    position, source = corrected, evidence
                    notes.append('DGU address point')
                elif not position:
                    notes.append('Locator and price-list street numbers differ')
            if code == '111206' and position and position[0] < 44:
                # The locator pin references the Soline in Dalmatia. The store is on Krk.
                position = None
            if position is None and ref:
                position = coords(ref['coordinates'])
                if position:
                    source = naj_url('trgovina-krk')
                    notes.append('Coordinates supplied by NajCijena')
            if code in catalog:
                seen_price_codes.add(code)
            elif not code.isdigit():
                match = price_match(street, city, catalog)
                if match:
                    seen_price_codes.add(match[0])
                    entry = match[1]
            fmt = price_format(entry)
            if re.search(r'\bsupermarket\b', title, re.I):
                fmt = 'Supermarket'
            if code == '126051':
                notes.append('Retailer directories disagree on the branch address')
            if len(unique) > 1:
                code_id = f'{code}-{address}'
            else:
                code_id = code
            add('Trgovina Krk', code_id, street, city, position, url, fmt,
                source=source, county=(ref or {}).get('county'), phone=ADDRESS_TAGS.sub(' ', r['telefon']),
                branch=title, notes=notes, extra=closed)

    # Exact published address points for current price branches absent from the map.
    supplemental_points = {
        '111232': ((45.073176, 14.669163), 'Vrbnik',
                   'https://dina.osm-hr.org/ar/opstine/vrbnik/Vrbnik.html'),
        '111424': ((45.318745, 14.270304), 'Poljane',
                   'https://dina.osm-hr.org/ar/opstine/opatija/Poljane.html'),
        '126002': ((45.442446, 16.276228), 'Petrinja',
                   'https://dina.osm-hr.org/ar/opstine/petrinja/Petrinja.html'),
        '126101': ((45.586018, 16.369061), 'Martinska Ves',
                   'https://katalozi.njuskalo.hr/poslovnica/mlin-i-pekare-luka-lijeva-luka-lijeva-58-44000-martinska-ves'),
    }
    for code, entry in catalog.items():
        if code in seen_price_codes:
            continue
        street, city = units(entry['address'], entry['city'])
        position, evidence = address_point('trgovina-krk.hr', code)
        if code in supplemental_points:
            position, city, evidence = supplemental_points[code]
        if code == '126002':
            street = 'Trg dr. Franje Tuđmana 15'
        if position and any(r['chain'] == 'Trgovina Krk'
                            and math.dist((r['lat'], r['lon']), position) < .00075
                            and (street_key(r['street']) == street_key(street)
                                 or norm(street) == 'dubasljanska80')
                            for r in rows):
            continue
        # Known locator aliases and several records that give headquarters as the branch address.
        if code in {'111011', '111028', '126426', '126427', '126428', '126429', '126431', '126432'}:
            continue
        add('Trgovina Krk', code, street, city, position, 'https://trgovina-krk.hr/objava-cjenika/',
            price_format(entry), source=evidence, extra=True,
            notes=('Price list only, opening status unconfirmed',))


def ribola():
    official = json.loads(read('regional-a-ribapi', RIBOLA_API))
    catalog = prices('ribola')
    refs = {int(re.search(r'\d+', r['name'])[0]): r for r in naj('ribola')}
    promo = {}
    for tr in soup('riblist', RIBOLA_LIST).select('tr'):
        cells = [td.get_text(' ', strip=True) for td in tr.select('td')]
        if len(cells) >= 2 and cells[0].isdigit():
            promo[int(cells[0])] = cells[1]
    included = set()
    for r in official:
        code = re.search(r'\d+', r['title'])[0]
        included.add(int(code))
        # The retailer's acquisition announcement identifies branch 108 at this address.
        if code == '098' and any(x['title'].startswith('Ribola 108 ') and
                                 street_key(x['street']) == street_key(r['street']) for x in official):
            continue
        ref = refs.get(int(code), {})
        city = ref.get('city') or r['city']
        fmt = {'MARKET': 'Shop', 'SUPERMARKET': 'Supermarket',
               'HIPERMARKET': 'Hipermarket'}[r['title'].split()[-1]]
        add('Ribola', code, r['street'], city, coords(r), RIBOLA, fmt, source=RIBOLA_API,
            county=ref.get('county'), phone=r['phone'] or ref.get('phone'), branch=r['title'])
    supplemental = {
        '018': ((43.513518, 16.206771), 'https://www.skrtica.hr/trgovine/ribola/seget-donji/tn-medena',
                'Supermarket', 'Seasonal branch'),
        '093': ((44.264986, 15.231318),
                'https://katalozi.njuskalo.hr/poslovnica/ribola-vrsi-perkovica-vlaka-31-23232-vrsi',
                'Shop', 'Coordinates supplied by Njuškalo'),
    }
    for code, entry in catalog.items():
        if int(code) in included:
            continue
        position, source = address_point('ribola.hr', code)
        street, city = units(promo.get(int(code), entry['address']), entry['city'])
        fmt = 'Unclassified'
        note = 'Price list only, opening status unconfirmed'
        if code in supplemental:
            position, source, fmt, note = supplemental[code]
        add('Ribola', code, street, city, position,
            RIBOLA_LIST if int(code) in promo else 'https://ribola.hr/cjenici/', fmt,
            source=source, extra=True, notes=(note,))


def boso():
    script = read('regional-a-boso', BOSO)
    catalog = prices('boso')
    refs = defaultdict(list)
    for r in naj('boso'):
        name = re.sub(r'^Boso\+?\s+', '', r['name'])
        refs[norm(name)].append(r)
    markers = re.findall(r"category\s*:\s*'(boso|bosoplus)'.*?"
                         r"position:\s*\{lat:\s*([^,]+),\s*lng:\s*([^}]+)\}.*?"
                         r"info\s*:\s*\x60(.*?)\x60", script, re.S)
    assert markers, 'Boso locator contains no markers'
    boso_lehem = {'gradac1': '2848', 'podravskipodgajci1': '2847'}
    prices_by_name = {norm(code): entry for code, entry in catalog.items()}
    for category, lat, lon, popup in markers:
        h = BeautifulSoup(popup, 'lxml')
        name = h.h5.get_text(' ', strip=True)
        small = h.select('small')
        street, city = units(re.sub(r'^(?:Adresa|Address)\s*:\s*', '', small[0].get_text(' ', strip=True)))
        phone = re.sub(r'^(?:Telefon|Phone)\s*:\s*', '', small[1].get_text(' ', strip=True))
        key = norm(name)
        position = point(lat, lon)
        peers = refs.pop(key, [])
        peer = min(peers, key=lambda r: math.dist(position, coords(r['coordinates']))) if peers and position else {}
        if key == 'petshoposcar':
            street, city, phone = 'Lapovačka ulica 4', 'Vinkovci', ''
        elif key == 'sena':
            street, city = 'Naselje Andrije Hebranga, blok 4', 'Slavonski Brod'
        entry = prices_by_name.get(key, {})
        match = price_match(street, city, catalog)
        fmt = price_format(entry or (match[1] if match else {}))
        source = naj_url('boso') if peer else None
        notes = []
        if key == 'podravskipodgajci1':
            position, source = address_point('boso.hr', boso_lehem[key])
            street, city = 'Vladimira Nazora 136', 'Podgajci Podravski'
            notes = ['DGU address point corrects a duplicate locator pin']
        if fmt == 'Unclassified' and category == 'boso':
            fmt = 'Shop'
        add('Boso', key, street, city, position, BOSO, fmt, source=source,
            county=peer.get('county'), phone=phone, branch=name, notes=notes)
    for key, peers in refs.items():
        if key not in {'gradac1', 'vkslavija1', 'vkbjelacic1'}:
            # The remaining unmatched names use different labels for retailer locator markers.
            continue
        r = peers[0]
        street, city = units(r['address'], r['city'])
        position = coords(r['coordinates'])
        source = naj_url('boso')
        if key == 'gradac1':
            position, source = address_point('boso.hr', boso_lehem[key])
        add('Boso', key, street, city, position, BOSO_PRICE, 'Shop', source=source,
            extra=True, notes=('Price list only, opening status unconfirmed',))


def flag_shared_positions():
    locations = defaultdict(list)
    for row in rows:
        locations[row['lat'], row['lon']].append(row)
    for coincident in locations.values():
        addresses = {street_key(row['street']) for row in coincident}
        if len(addresses) > 1:
            for row in coincident:
                row['note'] = ' · '.join(filter(None, (row.get('note'), 'Source pin shared by different addresses')))


if __name__ == '__main__':
    COUNTIES = county_map()
    ADDRESS_POINTS = lehem_points()
    for collect in (ktc, ntl, krk, ribola, boso):
        collect()
    flag_shared_positions()
    assert {r['chain'] for r in rows} == {'KTC', 'NTL', 'Trgovina Krk', 'Ribola', 'Boso'}
    assert len({(r['chain'], r['code']) for r in rows}) == len(rows)
    rows.sort(key=lambda r: (r['chain'], r['code']))
    (ROOT / 'regional_a.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n',
                                        encoding='utf8')
    print(dict(Counter(r['chain'] for r in rows)))
    print('Listings excluded because required data could not be verified:')
    print('\n'.join(omitted))

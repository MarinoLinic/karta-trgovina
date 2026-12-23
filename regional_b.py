"""Rebuild six regional retailer directories. Pass a cache directory as the sole argument."""
import csv
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
from pathlib import Path
import re
import sys
import unicodedata
import zipfile
import zlib

from bs4 import BeautifulSoup
from pyproj import Transformer
import requests
from shapely.geometry import MultiPolygon, Point, Polygon


ROOT = Path(__file__).parent
DGU = 'https://geoportal.dgu.hr/services/atom/ad/xml'
ATLAS = 'https://ultragros.hr/clanice/'
# Manually matched branch IDs at https://lehem.hr/trgovina/gavranoviccjenik.com.hr/{id}.
# Unnumbered streets are approximate.
GAV_MATCHES = {
    '333': (45.127983, 14.789384), '401': (45.884548, 15.856723),
    '429': (45.816847, 16.168659), '434': (45.915059, 16.123219),
    '459': (45.495611, 15.543555), '461': (45.525100, 15.530986),
    '463': (45.489198, 16.375810), '464': (45.502627, 16.376210),
    '468': (45.434107, 16.283264),
}
LOCATOR = 'https://ultragros.hr/wp-content/uploads/agile-store-locator/locator-data.json'
ARCHIVES = 'https://api.cijene.dev/v0/list'
MIP = 'https://new.mip.hr/prodavaonice'
MIP_424 = 'https://new.mip.hr/hr/node/396'
TRG = 'https://trgocentar.com/lista-trgovina/'
GAV = 'https://gavranoviccjenik.com.hr/'
NAJ = 'https://najcijena.hr/trgovina/gavranovic/poslovnice'
ROBIN = 'https://www.robin.hr/marketi'
SLAV = 'https://slavonija-boskovic.hr/cjenici/'
PPK = 'https://ultragros.hr/clanice/ppk-bjelovar/'


def fetch(cache, name, url):
    path = cache / name
    if not path.exists():
        with requests.get(url, timeout=100, stream=True) as response:
            response.raise_for_status()
            partial = path.with_suffix(path.suffix + '.part')
            with partial.open('wb') as output:
                for block in response.iter_content(1024 * 1024):
                    output.write(block)
            partial.replace(path)
    return path


def archive_stores(cache):
    names = ('trgocentar', 'robin', 'gavranovic', 'boskovic')
    missing = [name for name in names if not (cache / (name + '.csv')).exists()]
    if missing:
        archive = json.loads(fetch(cache, 'archive', ARCHIVES).read_bytes())['archives'][0]

        def part(start, end):
            reply = requests.get(archive['url'], headers={'Range': f'bytes={start}-{end}'},
                                 timeout=45, stream=True)
            with reply:
                if reply.status_code != 206:
                    raise RuntimeError(f'Price archive returned HTTP {reply.status_code} to range request')
                return reply.content

        offset = archive['size'] - 131072
        with zipfile.ZipFile(io.BytesIO(part(offset, archive['size'] - 1))) as index:
            for name in missing:
                entry = index.getinfo(name + '/stores.csv')
                start = offset + entry.header_offset
                block = part(start, start + entry.compress_size + 1024)
                header = 30 + sum(int.from_bytes(block[i:i + 2], 'little') for i in (26, 28))
                content = zlib.decompress(block[header:header + entry.compress_size], -15)
                assert zlib.crc32(content) == entry.CRC
                (cache / (name + '.csv')).write_bytes(content)
    return {
        name: list(csv.DictReader((cache / (name + '.csv')).read_text('utf-8-sig').splitlines()))
        for name in names
    }


def store(chain, code, street, city, url, format='Unclassified', **details):
    return dict(chain=chain, code=str(code), street=' '.join(street.split()),
                city=' '.join(city.split()), url=url, format=format, **details)


def text(node):
    return node.get_text(' ', strip=True)


def norm(value):
    value = unicodedata.normalize('NFKD', value.lower().replace('đ', 'd'))
    value = ''.join(c for c in value if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[a-z0-9]+', value))


def street_key(value):
    return ' '.join(token for token in norm(value).split() if token not in {
        'ulica', 'ul', 'broj', 'br', 'dr', 'doktora', 'avenija',
    })


def place_key(value):
    return re.sub(r'^sv ', 'sveti ', re.sub(r'^\d{5} ', '', norm(value)))


def split_number(street):
    match = re.fullmatch(r'(.+?)[ ,]+(\d+\s*[A-Za-z]?(?:[/\-]\d+)?)\.?', street)
    if not match:
        return street, ''
    return match[1], re.sub(r'\s+', '', match[2]).lower()


# Alternate spellings and historical forms checked against the DGU address register.
# Values are lookup addresses; the retailer's published label remains on the record.
ADDRESS_ALIASES = {
    'NewMip': {
        '1': ('Sisak', 'Stjepana i Antuna Radića 10'),
        '13': ('Sisak', 'Stjepana i Antuna Radića 21'),
        '47': ('Petrinja', 'Stjepana Radića 173'),
        '66': ('Petrinja', 'Matije Gupca 103'),
        '92': ('Donji Vukojevac', 'Donji Vukojevac 84'),
        '128': ('Novo Pračno', 'Novo Pračno 3a'),
        '130': ('Odra Sisačka', 'Odra-cesta 178'),
        '131': ('Daruvar', 'Stjepana Radića 17'),
        '145': ('Popovača', 'Raičevec 54'),
        '164': ('Desna Martinska Ves', 'Desna Martinska Ves 67a'),
        '166': ('Velika Gorica', 'Fabijančić Stjepana - Jape 116'),
        '172': ('Daruvar', 'Ivana Mažuranića 33'),
        '174': ('Gornji Draganec', 'Gornji Draganec 234'),
        '180': ('Glina', 'Stjepana i Antuna Radića 17'),
        '200': ('Sunja', 'Branitelja Sunje 18'),
        '208': ('Dubrava', 'Trg Slobode 7'),
        '210': ('Dubrava', 'Svete Margarete 16'),
        '246': ('Sisak', 'Brezovičkog odreda 36'),
        '248': ('Sisak', 'Galdovačka 207'),
        '278': ('Topusko', 'Trg Josipa bana Jelačića 4'),
        '332': ('Kula', 'Kardinala Alojzija Stepinca 48'),
        '380': ('Jeleševec', 'Jeleševec 21'),
        '399': ('Gornja Trebinja', 'Gornja Trebinja 102'),
        '402': ('Kaniška Iva', 'Kaniška Iva 118'),
        '420': ('Velika Buna', 'Turopoljsko-posavskog odreda 64'),
    },
    'Trgocentar Zabok': {
        '56': ('Jakuševec Zabočki', 'Jakuševec Zabočki 2'),
        '161': ('Donja Šemnica', 'Donja Šemnica 169'),
    },
    'Gavranović': {
        '321': ('Karlovac', 'Tadije Smičiklasa 5c'),
        '326': ('Cvitović', 'Cvitović 65a'),
        '345': ('Daruvarski Brestovac', 'Daruvarski Brestovac 180'),
        '351': ('Hreljin Ogulinski', 'Hreljin Ogulinski 31'),
        '368': ('Križišće', 'Križišće 27'),
        '390': ('Smoljanac', 'Smoljanac 50'),
        '401': ('Donja Bistra', 'Stubička 349a'),
        '417': ('Mrežnički Varoš', 'Domobranska 14a'),
        '443': ('Zagreb', 'I. Kozari put III. odvojak 22'),
        '451': ('Vrginmost', 'Kralja Petra Svačića 31'),
        '477': ('Ključ Brdovečki', 'Mokrička 49'),
        '497': ('Jarče Polje', 'Jarče Polje 1b'),
        '507': ('Rečica', 'Rečica 9'),
        '508': ('Mišinci', 'Mišinci 16'),
        '512': ('Barilović', 'Barilović 91a'),
        '524': ('Zvečaj', 'Zvečaj 41'),
    },
    'Robin': {
        '8': ('Apatovec', 'Brežanci 4a'),
        '24': ('Majurec', 'Majurec-Cesta 70'),
        '34': ('Trema', 'Grubiševo 59'),
    },
    'Slavonija Bošković': {
        '96': ('Vinkovci', 'Bana Jelačića 101'),
        '101': ('Ivankovo', 'Rojičani 63'),
        '147': ('Nova Gradiška', 'Jurja Haulika 2'),
    },
}


def lookup_address(row):
    return ADDRESS_ALIASES.get(row['chain'], {}).get(row['code'], (row['city'], row['street']))


def street_matches(left, right):
    if left == right or left.replace(' ', '') == right.replace(' ', ''):
        return True
    synonyms = {'svetog': 'sv', 'svetoga': 'sv', 'svete': 'sv', 'sveti': 'sv',
                'radica': 'radic', 'gojaka': 'gojak', 'rackoga': 'rackog',
                'krsnjavoga': 'krsnjavog'}
    words = [
        [synonyms.get(word, word) for word in name.split() if word != 'cesta']
        for name in (left, right)
    ]
    return bool(words[0] and len(words[0]) == len(words[1])
                and any(len(a) > 2 and a == b for a, b in zip(*words))
                and all(a == b or (min(len(a), len(b)) == 1 and a[0] == b[0])
                        for a, b in zip(*words)))


def archive_rows(stores, key, chain, url, urls=None):
    formats = {'prodavaonica': 'Shop', 'prodavaona': 'Shop', 'minimarket': 'Shop',
               'supermarket': 'Supermarket', 'hipermarket': 'Hipermarket'}
    for row in stores[key]:
        code = row['store_id']
        fmt = formats.get(norm(row['type']), 'Unclassified')
        yield store(chain, code, row['address'], row['city'],
                    (urls or {}).get(code, url), fmt)


def source_rows(cache):
    inputs = {'mipall': MIP, 'trg': TRG, 'ultra-locator.json': LOCATOR,
              'naj-gavranovic': NAJ, 'gavc': GAV, 'mip424': MIP_424}
    with ThreadPoolExecutor(len(inputs)) as pool:
        paths = dict(zip(inputs, pool.map(lambda key: fetch(cache, key, inputs[key]), inputs)))
    soup = {key: BeautifulSoup(paths[key].read_bytes(), 'lxml') for key in ('mipall', 'trg', 'gavc')}
    prices = archive_stores(cache)

    coordinates = defaultdict(dict)
    for row in json.loads(paths['ultra-locator.json'].read_bytes()):
        group = row['categories']
        if group in ('28', '30', '31'):
            code = re.search(r'(\d+\w*)$', row['title'].strip())[1].lstrip('0')
            coordinates[group][code] = row

    rows = []
    seen = set()
    for card in soup['mipall'].select('.prodavaonica'):
        street, city = text(card.select_one('.adresa')), text(card.select_one('.grad'))
        code = text(card.select_one('.prodavaonica-broj')).split(':')[-1].strip()
        title = text(card.select_one('.prodavaonica-title'))
        if '(AGRO)' in title:
            continue
        if code in seen:
            code = code + '-' + re.sub(r'[^a-z0-9]+', '-', norm(city + ' ' + street))
        seen.add(code)
        rows.append(store('NewMip', code, street, city, MIP, branch=title))
    if '424' not in seen:
        article = BeautifulSoup(paths['mip424'].read_bytes(), 'lxml').select_one('article')
        fields = {
            label.strip(): text(label.parent.find_next_sibling())
            for label in article.find_all(string=lambda value: value.strip() in ('Adresa', 'Grad', 'Broj'))
        }
        if fields.get('Broj') == '424':
            rows.append(store('NewMip', '424', fields['Adresa'], fields['Grad'], MIP_424,
                              branch='Prodavaonica 424'))

    group = ''
    for tr in soup['trg'].select('tr'):
        cells = [text(td) for td in tr.find_all('td', recursive=False)]
        if not cells:
            continue
        if not cells[0].isdigit():
            group, *cells = cells
        if 'mješovite robe' not in group or len(cells) < 3 or not cells[0].isdigit():
            continue
        street, city = cells[1].rsplit(',', 1)
        city = re.sub(r'^\s*\d{5}\s+', '', city)
        rows.append(store('Trgocentar Zabok', cells[0], street, city, TRG, 'Shop',
                          phone=cells[2]))

    latest = {}
    for link in soup['gavc'].select('a[href$=".csv"]'):
        filename = link['href']
        match = re.search(r'_(\d+)_cjenik_robe_\d+_(\d{8}_\d{4})\.csv$', filename)
        if match and (match[1] not in latest or match[2] > latest[match[1]][0]):
            latest[match[1]] = (match[2], GAV + filename)
    rows.extend(archive_rows(prices, 'gavranovic', 'Gavranović', GAV,
                             {k: v[1] for k, v in latest.items()}))
    rows.extend(archive_rows(prices, 'robin', 'Robin', ROBIN))
    rows.extend(archive_rows(prices, 'boskovic', 'Slavonija Bošković', SLAV))
    for code, row in coordinates['28'].items():
        rows.append(store('PPK Bjelovar', code.upper(), row['street'].capitalize(), row['city'].title(), ATLAS,
                          branch=row['title']))
    return rows, coordinates, paths['naj-gavranovic']


def counties():
    region = json.loads((ROOT / 'region.js').read_text('utf8').removeprefix('const region=').strip().rstrip(';'))
    def geometry(parts):
        if isinstance(parts[0][0][0], (float, int)):
            parts = [parts]
        return MultiPolygon([Polygon(rings[0], rings[1:]) for rings in parts])

    return {
        name: geometry(parts)
        for name, parts in zip(region['names'], region['counties'])
    }


ADDRESS_FIELDS = re.compile(
    rb'<ad:alternativeIdentifier>([^<]*)</ad:alternativeIdentifier>'
    rb'<ad:position>.*?<gml:pos>([^<]+)</gml:pos>')
REGISTER_ADDRESS = re.compile(r'^(.*?)\s+(\d+\s*[A-Za-z]?(?:[/\-]\d+)?)\s+(.*?)\s+(\d{5})\s+(.+)$')


def address_index(cache, rows):
    """Read only the address fields from the streamed 2.6 GB XML member."""
    lookups = [(row['city'], row['street']) for row in rows] + [lookup_address(row) for row in rows]
    names = {place_key(city) for city, _ in lookups}
    numbers = {split_number(street)[1] for _, street in lookups}
    key = json.dumps([sorted(names), sorted(numbers)], ensure_ascii=True)
    index = cache / 'dgu-index.json'
    if index.exists():
        cached_key, values = json.loads(index.read_bytes())
        if key == cached_key:
            return {(city, number): matches for city, number, matches in values}
    feed = fetch(cache, 'dgu', DGU).read_text('utf8')
    url = re.search(r'https://[^"<]+\.zip', feed)[0]
    archive = fetch(cache, 'dgu.zip', url)
    converter = Transformer.from_crs(3035, 4326, always_xy=True)
    output = defaultdict(list)
    with zipfile.ZipFile(archive) as directory, directory.open('Address.gml') as member:
        trailing = b''
        split_at = b'</wfs:member>'
        while chunk := member.read(4 * 1024 * 1024):
            complete, trailing = (trailing + chunk).rsplit(split_at, 1)
            for match in ADDRESS_FIELDS.finditer(complete):
                address = REGISTER_ADDRESS.fullmatch(match[1].decode('utf8'))
                if not address:
                    continue
                street, number, city, postal, post_city = address.groups()
                number = re.sub(r'\s+', '', number).lower()
                if number not in numbers:
                    continue
                cities = {place_key(city), place_key(post_city)} & names
                if not cities:
                    continue
                northing, easting = map(float, match[2].split())
                lon, lat = converter.transform(easting, northing)
                entry = [street_key(street), city, [lat, lon], street, postal]
                for city_key in cities:
                    output[city_key, number].append(entry)
    index.write_text(json.dumps([key, [[*k, v] for k, v in output.items()]]), 'utf8')
    return output


POSTAL_CONFIRMATIONS = {
    # Retailer catalogue identifies these otherwise ambiguous place names.
    ('NewMip', '76'): '44273',  # Greda near Sela, Sisak
    ('NewMip', '191'): '44400',  # Prekopa, Glina
    ('NewMip', '227'): '43280',  # Kapelica, Garešnica
    ('Robin', '9'): '48260',  # Sveta Helena, Križevci
}


def dgu_match(city, address, index, postal=None):
    street, number = split_number(address)
    city = place_key(city)
    key = street_key(street)
    candidates = index.get((city, number), [])
    if postal:
        candidates = [r for r in candidates if r[4] == postal]
    matches = [
        r for r in candidates
        if street_matches(r[0], key) or (not r[0] and place_key(street) == place_key(r[1]))
    ]
    local = [r for r in matches if place_key(r[1]) == city]
    matches = local or matches
    exact = [r for r in matches if r[0] == key]
    matches = exact or matches
    if matches:
        first = matches[0][2]
        if all(math.hypot(first[0] - r[2][0], first[1] - r[2][1]) < .00025 for r in matches):
            return first
    return None


def locator_match(row, sources):
    groups = {'Trgocentar Zabok': '31', 'Slavonija Bošković': '30', 'PPK Bjelovar': '28'}
    listing = sources.get(groups.get(row['chain']), {}).get(row['code'].lower())
    if not listing or not listing['lat'] or not listing['lng']:
        return None
    if row['chain'] != 'PPK Bjelovar':
        left, number = split_number(row['street'])
        right, locator_number = split_number(listing['street'])
        left, right = (street_key(s).removesuffix(' bb').removesuffix(' b b') for s in (left, right))
        if not (street_matches(left, right) and number == locator_number
                or row['chain'] == 'Trgocentar Zabok' and row['code'] == '56'):
            return None
    return float(listing['lat']), float(listing['lng'])


def najcijena_points(path):
    page = path.read_text('utf8')
    stream = ''.join(json.loads(m[1])[1] for m in re.finditer(
        r'self\.__next_f\.push\((\[1,.*?\])\)</script>', page))
    start = stream.rfind('[{"id":', 0, stream.rfind('"coordinates":{"lat"'))
    records = json.JSONDecoder().raw_decode(stream[start:])[0]
    return {
        (place_key(r['city']), street_key(r['address'].split(',')[0])):
        (r['coordinates']['lat'], r['coordinates']['lng'])
        for r in records if isinstance(r['coordinates'], dict)
    }


def build(cache):
    rows, locators, naj_path = source_rows(cache)
    assert len({(r['chain'], r['code']) for r in rows}) == len(rows)
    shapes = counties()
    index = address_index(cache, rows)
    naj = najcijena_points(naj_path)
    output, unresolved = [], []
    for row in rows:
        point = dgu_match(*lookup_address(row), index,
                          postal=POSTAL_CONFIRMATIONS.get((row['chain'], row['code'])))
        coord_source = DGU
        if not point and row['chain'] == 'Gavranović':
            point = naj.get((place_key(row['city']), street_key(row['street'])))
            coord_source = NAJ
        if not point and row['chain'] == 'Gavranović' and row['code'] in GAV_MATCHES:
            point = GAV_MATCHES[row['code']]
            coord_source = 'https://lehem.hr/trgovina/gavranoviccjenik.com.hr/' + row['code']
            if 'bb' in row['street'].lower():
                row['note'] = 'Approximate street position'
        if not point:
            point = locator_match(row, locators)
            coord_source = ATLAS
        if point:
            lat, lon = point
            matches = [name for name, shape in shapes.items() if shape.covers(Point(lon, lat))]
            if len(matches) == 1:
                row.update(lat=round(lat, 6), lon=round(lon, 6), county=matches[0],
                           coordinateSource=coord_source)
                if coord_source == ATLAS:
                    row['note'] = 'Approximate location from the Ultra gros store locator.'
                output.append(row)
                continue
        unresolved.append(row)
    (cache / 'unresolved.json').write_text(json.dumps(unresolved, ensure_ascii=False, indent=2) + '\n', 'utf8')
    output.sort(key=lambda r: (r['chain'], r['code']))
    print('Mapped:', dict(Counter(r['chain'] for r in output)))
    print('Unresolved:', dict(Counter(r['chain'] for r in unresolved)))
    return output


if __name__ == '__main__':
    cache = Path(sys.argv[1])
    cache.mkdir(parents=True, exist_ok=True)
    rows = build(cache)
    ROOT.joinpath('regional_b.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2) + '\n', 'utf8')

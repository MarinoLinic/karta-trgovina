"""Rebuild the regional backdrop from Natural Earth 1:10m shapefiles."""
from pathlib import Path
import io
import json
import sys
import zipfile

import requests
import shapefile
from shapely.geometry import shape, box, mapping
from shapely.ops import unary_union

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
extent = box(0, 34, 33, 54)
detail = box(10, 40, 23, 49)


def features(key, dataset):
    target = cache / key
    if not target.exists():
        category = 'physical' if key == 'river' else 'cultural'
        url = f'https://naturalearth.s3.amazonaws.com/10m_{category}/ne_10m_{dataset}.zip'
        response = requests.get(url, timeout=90)
        response.raise_for_status()
        target.write_bytes(response.content)
    with zipfile.ZipFile(target) as z:
        def part(ext):
            return io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith('.' + ext))))
        with shapefile.Reader(shp=part('shp'), shx=part('shx'), dbf=part('dbf'), encodingErrors='replace') as reader:
            for item in reader.iterShapeRecords(bbox=extent.bounds if key == 'nat' else detail.bounds):
                yield item.record, shape(item.shape.__geo_interface__).intersection(extent if key == 'nat' else detail)


def coords(geom, epsilon):
    return mapping(geom.simplify(epsilon))['coordinates']


land, roads, rivers, counties = [], [], [], []
for record, geom in features('nat', 'admin_0_countries'):
    if not geom.is_empty:
        if record.ADM0_A3 == 'HRV':
            croatia = coords(geom, .002)
        else:
            land.append(coords(geom, .006))
boundary = cache / 'hr'
if not boundary.exists():
    url = 'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2024_4326_LEVL_3.geojson'
    response = requests.get(url, timeout=90)
    response.raise_for_status()
    boundary.write_bytes(response.content)
counties = {x['properties']['NAME_LATN'].removesuffix(' županija'): shape(x['geometry'])
            for x in json.loads(boundary.read_bytes())['features'] if x['properties']['CNTR_CODE']=='HR'}
assert len(counties)==21
croatia = coords(unary_union(list(counties.values())), .0012)
for record, geom in features('river', 'rivers_lake_centerlines'):
    if not geom.is_empty:
        rivers.append(coords(geom, .002))
for record, geom in features('road', 'roads'):
    if not geom.is_empty and record.type in ('Major Highway', 'Beltway', 'Secondary Highway'):
        roads.append(coords(geom, .002))

data = dict(land=land, croatia=croatia, rivers=rivers, roads=roads, counties=[coords(g, .0012) for g in counties.values()])
print(len(land), len(counties), len(roads), len(rivers))
def compact(o):
    return [compact(x) for x in o] if isinstance(o, (tuple, list)) else round(o, 4)

Path(__file__).with_name('region.js').write_text('const region=' + json.dumps(
    dict(names=list(counties), **{k: compact(v) for k, v in data.items()}), separators=(',', ':')) + ';\n', encoding='utf8')

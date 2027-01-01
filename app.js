'use strict';
const $ = id => document.getElementById(id);
const small = matchMedia('(max-width:740px)');
const mainChains = {Konzum:'#df3542', Lidl:'#255be1', Kaufland:'#852fb0', Plodine:'#e0710b',
  Tommy:'#d12c88', SPAR:'#008454', Studenac:'#098ba5', Eurospin:'#234474'};
const regionalChains = {Boso:'#693513', Gavranović:'#9a6f04', 'Jadranka trgovina':'#116553', KTC:'#bc5033', NewMip:'#843c52',
  NTL:'#614a86', 'PPK Bjelovar':'#966948', Ribola:'#ad8063', Robin:'#607b1c',
  'Slavonija Bošković':'#754e34', 'Trgocentar Zabok':'#c48f1b', 'Trgovina Krk':'#924435'};
const optionalChains = {METRO:'#424e5b', Tisak:'#747b81', iNovine:'#9a9fa9'};
const colors = {...mainChains, ...regionalChains, ...optionalChains};
const mainNames = Object.keys(mainChains);
const regionalNames = Object.keys(regionalChains);
const optionalNames = Object.keys(optionalChains);
const groceryChains = [...mainNames, ...regionalNames];
const chains = Object.keys(colors);
const chainCount = chains.length;
const chainIndex = Object.create(null);
chains.forEach((c, i) => { chainIndex[c] = i; });
const isGrocery = s => !Object.hasOwn(optionalChains, s.chain);

function tintHex(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) + (255 - ((n >> 16) & 255)) * amount);
  const g = Math.round(((n >> 8) & 255) + (255 - ((n >> 8) & 255)) * amount);
  const b = Math.round((n & 255) + (255 - (n & 255)) * amount);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}
// Buckets 0..chainCount-1 are confirmed colors; chainCount..2*chainCount-1 are lighter solid tints for unconfirmed stores.
const bucketCount = chainCount * 2;
const bucketColors = new Array(bucketCount);
for (let i = 0; i < chainCount; i++) {
  bucketColors[i] = colors[chains[i]];
  bucketColors[i + chainCount] = tintHex(colors[chains[i]], 0.36);
}
const chipTints = Object.create(null);
for (const c of chains) chipTints[c] = tintHex(colors[c], 0.88);

const count = n => n.toLocaleString(tr('hr-HR', 'en-US'), {useGrouping:'always'});
const normalize = s => s.toLowerCase().replaceAll('đ', 'd').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const records = directory.stores;
const groceries = records.filter(isGrocery);
const collate = new Intl.Collator('hr', {numeric:true});
const towns = new Set();
const countyStats = new Map();
const refPt = L.CRS.EPSG3857.latLngToPoint(L.latLng(44.5, 16.0), 0);

let natMinLat = Infinity, natMaxLat = -Infinity, natMinLon = Infinity, natMaxLon = -Infinity;
for (const s of records) {
  const pt = L.CRS.EPSG3857.latLngToPoint(L.latLng(s.lat, s.lon), 0);
  s.mx = pt.x;
  s.my = pt.y;
  s.pos = L.latLng(s.lat, s.lon);
  s.chainIdx = chainIndex[s.chain];
  s.bucket = s.extra ? s.chainIdx + chainCount : s.chainIdx;
  s.color = colors[s.chain];
  s.title = s.format.toLowerCase().includes(s.chain.toLowerCase()) ? s.format : s.chain;
  s.size = /Wholesale|Hipermarket|Super Konzum|INTERSPAR/.test(s.format) ? 2 :
    /Supermarket|Maxi|^SPAR$|Discount store|Unclassified/.test(s.format) ? 1 : 0;
  s.town = normalize(s.city.split(' (')[0]);
  if (s.chain === 'Kaufland') s.town = s.town.replace(/^(zagreb|rijeka|split|zadar|varazdin) .*/, '$1');
  towns.add(s.town);
  if (isGrocery(s)) {
    if (s.lat < natMinLat) natMinLat = s.lat;
    if (s.lat > natMaxLat) natMaxLat = s.lat;
    if (s.lon < natMinLon) natMinLon = s.lon;
    if (s.lon > natMaxLon) natMaxLon = s.lon;
    let st = countyStats.get(s.county);
    if (!st) {
      st = {count:0, large:0, byChain:new Map(), local:null};
      countyStats.set(s.county, st);
    }
    st.count++;
    if (s.size === 2) st.large++;
    st.byChain.set(s.chain, (st.byChain.get(s.chain) || 0) + 1);
  }
}
for (const st of countyStats.values()) {
  st.local = [...st.byChain.entries()].sort((a, b) => b[1] - a[1]);
}
const nationalBounds = [[natMinLat, natMinLon], [natMaxLat, natMaxLon]];

let keysReady = false;
function ensureKeys() {
  if (keysReady) return;
  keysReady = true;
  for (const s of records) {
    const parts = [s.chain, s.format, translations[s.format], english[s.format], s.city, s.street, s.code, s.area, s.branch, s.operator];
    if (s.services) {
      for (const name of s.services) parts.push(name, english[name]);
    }
    s.key = normalize(parts.join(' '));
  }
}
let sortedReady = false;
function ensureSorted() {
  if (sortedReady) return;
  sortedReady = true;
  const cmp = (a, b) => collate.compare(a.city, b.city) || collate.compare(a.street, b.street);
  records.sort(cmp);
  groceries.sort(cmp);
  if (matched !== records && matched !== groceries) matched.sort(cmp);
  if (visible.length) visible.sort(cmp);
}
function computeBounds(list) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    if (s.lat < minLat) minLat = s.lat;
    if (s.lat > maxLat) maxLat = s.lat;
    if (s.lon < minLon) minLon = s.lon;
    if (s.lon > maxLon) maxLon = s.lon;
  }
  return [[minLat, minLon], [maxLat, maxLon]];
}

function translateHeader() {
  $('total').textContent = count(groceries.length);
  $('asof').textContent = count(groceries.length) + tr(' lokacija u Hrvatskoj · ', ' locations across Croatia · ') +
    new Date(directory.date + 'T12:00:00').toLocaleDateString(tr('hr-HR', 'en-GB'), {day:'numeric', month:'long', year:'numeric'});
}
translateHeader();
for (const el of document.querySelectorAll('[data-about]')) el.onclick = () => $('about').showModal();
document.querySelectorAll('#about a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });

for (const id of ['about', 'finance']) {
  const dlg = $(id);
  let downOutside = false;
  const outside = e => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dlg.addEventListener('pointerdown', e => { downOutside = e.target === dlg && outside(e); });
  dlg.addEventListener('click', e => {
    if (downOutside && e.target === dlg && outside(e)) dlg.close();
    downOutside = false;
  });
}

const map = L.map('map', {zoomControl:false, attributionControl:false, zoomSnap:.125, zoomDelta:1,
  zoomAnimation:false, fadeAnimation:false, minZoom:5, maxZoom:18, wheelPxPerZoomLevel:100,
  maxBounds:[[37, 5], [52, 28]], maxBoundsViscosity:1});
L.control.scale({imperial:false}).addTo(map);

let streets, ready = false, failed = false, mlState = 0; // 0=idle, 1=loading, 2=loaded, -1=failed
let lastStreetW = 0, lastStreetH = 0, streetShown = false;
let lastLiveZ = -1, lastLiveLat = NaN, lastLiveLng = NaN, lastLiveW = 0, lastLiveH = 0;
const streetPane = L.DomUtil.create('div', '', map.getPane('mapPane'));
streetPane.style.cssText = 'position:absolute;pointer-events:none;z-index:200';
const credit = '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';

function loadMapLibre() {
  if (mlState !== 0) return;
  mlState = 1;
  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'vendor/maplibre-gl.css';
  document.head.append(css);
  const js = document.createElement('script');
  js.src = 'vendor/maplibre-gl.js';
  js.onload = () => {
    mlState = 2;
    if (map.getZoom() >= 9.5) syncStreets();
  };
  js.onerror = () => {
    mlState = -1;
    failed = true;
    if (!ready && map.getZoom() >= 9.5) $('credit').textContent = t('Street map unavailable · Natural Earth');
  };
  document.head.append(js);
}

function clearBackground() {
  const ctx = background.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, background.width, background.height);
}

function syncStreets() {
  const z = map.getZoom();
  if (z >= 8.5 && mlState === 0) loadMapLibre();
  const show = z >= 9.5;
  streetShown = show;
  streetPane.style.display = show ? 'block' : 'none';
  streetPane.style.opacity = ready ? '1' : '0';
  const boundaries = tr('© EuroGeographics za administrativne granice', '© EuroGeographics for the administrative boundaries');
  $('credit').innerHTML = (show ? (ready ? credit : failed ? t('Street map unavailable · Natural Earth') : t('Loading street map…')) : 'Natural Earth · Leaflet') +
    (show && !statsOpen && !$('county').value ? '' : ' · ' + boundaries);
  if (!show || mlState !== 2 || !window.maplibregl) return;
  const size = map.getSize(), center = map.getCenter();
  const camera = {center:[center.lng, center.lat], zoom:z - 1};
  streetPane.style.width = size.x + 'px';
  streetPane.style.height = size.y + 'px';
  L.DomUtil.setPosition(streetPane, map.containerPointToLayerPoint([0, 0]));
  lastLiveZ = z; lastLiveLat = center.lat; lastLiveLng = center.lng; lastLiveW = size.x; lastLiveH = size.y;
  if (!streets && !failed) {
    try {
      streets = new maplibregl.Map({container:streetPane, interactive:false, attributionControl:false,
        style:'https://tiles.openfreemap.org/styles/positron', ...camera, fadeDuration:0});
      lastStreetW = size.x; lastStreetH = size.y;
      streets.on('style.load', () => {
        if (streets.getLayer('water')) streets.setPaintProperty('water', 'fill-color', '#cbe5ee');
        if (streets.getLayer('waterway')) streets.setPaintProperty('waterway', 'line-color', '#87c9e6');
      });
      streets.on('render', () => {
        if (!ready || !streets || map.getZoom() < 9.5) return;
        const sc = streets.getCenter();
        const lp = map.latLngToLayerPoint([sc.lat, sc.lng]);
        L.DomUtil.setPosition(streetPane, lp.subtract([lastStreetW / 2, lastStreetH / 2]));
        if (pending) {
          cancelAnimationFrame(pending);
          pending = 0;
          draw();
        }
      });
      streets.on('load', () => { ready = true; syncStreets(); clearBackground(); });
      streets.on('error', () => {
        failed = true;
        if (!ready && map.getZoom() >= 9.5) $('credit').textContent = t('Street map unavailable · Natural Earth');
      });
    } catch {
      failed = true;
      $('credit').textContent = t('Street map unavailable · Natural Earth');
    }
  } else if (streets) {
    if (size.x !== lastStreetW || size.y !== lastStreetH) {
      streets.resize();
      lastStreetW = size.x; lastStreetH = size.y;
    }
    streets.jumpTo(camera);
  }
}

function syncStreetLive() {
  const z = map.getZoom(), center = map.getCenter(), size = map.getSize();
  if (z === lastLiveZ && center.lat === lastLiveLat && center.lng === lastLiveLng && size.x === lastLiveW && size.y === lastLiveH) return;
  lastLiveZ = z; lastLiveLat = center.lat; lastLiveLng = center.lng; lastLiveW = size.x; lastLiveH = size.y;
  if (z >= 8.5 && mlState === 0) loadMapLibre();
  const show = z >= 9.5;
  if (show !== streetShown) {
    syncStreets();
    return;
  }
  if (!show || !streets) return;
  if (size.x !== lastStreetW || size.y !== lastStreetH) {
    streetPane.style.width = size.x + 'px';
    streetPane.style.height = size.y + 'px';
    streets.resize();
    lastStreetW = size.x; lastStreetH = size.y;
  }
  L.DomUtil.setPosition(streetPane, map.containerPointToLayerPoint([0, 0]));
  streets.jumpTo({center:[center.lng, center.lat], zoom:z - 1});
}

const background = L.DomUtil.create('canvas', 'leaflet-zoom-hide', map.getPane('mapPane'));
background.style.cssText = 'position:absolute;pointer-events:none;z-index:100';
const dots = L.DomUtil.create('canvas', 'leaflet-zoom-hide', map.getPane('overlayPane'));
dots.style.cssText = 'position:absolute;pointer-events:none';
const bgCtx = background.getContext('2d');
const dotsCtx = dots.getContext('2d');

let matched = groceries, visible = [], active = null, inList = false, pending = 0;
let national = true, currentPopup = null, beforeCounty, moveendRan = false;
let lastDraw = {z:-1, ox:0, oy:0, pad:0, w:0, h:0};

function getPad(size) {
  return Math.min(200, Math.round(Math.min(size.x, size.y) * 0.25));
}
function context(canvas, pad = 0) {
  const size = map.getSize(), scale = Math.min(devicePixelRatio, 2);
  const cssW = size.x + pad * 2, cssH = size.y + pad * 2;
  const pxW = Math.round(cssW * scale), pxH = Math.round(cssH * scale);
  L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([-pad, -pad]));
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW; canvas.height = pxH;
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);
  return ctx;
}

// Pre-project the regional basemap once. At street scales it remains underneath the tiles.
function project(points) {
  if (typeof points[0] === 'number') {
    const p = L.CRS.EPSG3857.latLngToPoint(L.latLng(points[1], points[0]), 0);
    return [p.x, p.y];
  }
  return points.map(project);
}
const countyNames = region.names;
delete region.names;
for (const k in region) region[k] = project(region[k]);

const countyBoxes = region.counties.map(geom => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  function walk(a) {
    if (!a.length) return;
    if (typeof a[0][0] !== 'number') { a.forEach(walk); return; }
    for (let i = 0; i < a.length; i++) {
      const x = a[i][0], y = a[i][1];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  walk(geom);
  return [minX, minY, maxX, maxY];
});

const geoCaches = new Map();
function buildPath(geom, scale, refX, refY, close) {
  const path = new Path2D();
  function trace(a) {
    if (!a.length) return;
    if (typeof a[0][0] !== 'number') { a.forEach(trace); return; }
    path.moveTo(a[0][0] * scale - refX, a[0][1] * scale - refY);
    for (let i = 1; i < a.length; i++) path.lineTo(a[i][0] * scale - refX, a[i][1] * scale - refY);
    if (close) path.closePath();
  }
  trace(geom);
  return path;
}
function ensureGeoCache(z) {
  let cache = geoCaches.get(z);
  if (cache) return cache;
  const scale = 2 ** z;
  const refX = refPt.x * scale, refY = refPt.y * scale;
  cache = {
    z, scale, refX, refY,
    land: region.land.map(a => buildPath(a, scale, refX, refY, true)),
    croatia: buildPath(region.croatia, scale, refX, refY, true),
    roads: z < 11 ? buildPath(region.roads, scale, refX, refY, false) : null,
    rivers: z < 11 ? buildPath(region.rivers, scale, refX, refY, false) : null,
    counties: region.counties.map(geom => buildPath(geom, scale, refX, refY, true))
  };
  if (geoCaches.size >= 6) {
    const oldest = geoCaches.keys().next().value;
    geoCaches.delete(oldest);
  }
  geoCaches.set(z, cache);
  return cache;
}

let statsOpen = false, shareView = 'sales';
function boundaryLayer(ctx, z, origin, pad = 0) {
  const org = origin || map.project(map.containerPointToLatLng([0, 0]));
  const cache = ensureGeoCache(z);
  const selected = statsOpen ? $('district').value : $('county').value;
  ctx.save();
  ctx.translate(cache.refX - org.x + pad, cache.refY - org.y + pad);
  ctx.lineJoin = 'round';
  const showAll = z < 10 || statsOpen;
  if (showAll) {
    ctx.lineWidth = statsOpen ? 1.1 : 0.7;
    ctx.strokeStyle = statsOpen ? '#738e88' : '#9baea888';
    for (let i = 0; i < cache.counties.length; i++) {
      if (countyNames[i] !== selected) ctx.stroke(cache.counties[i]);
    }
  }
  if (selected) {
    const idx = countyNames.indexOf(selected);
    if (idx >= 0) {
      const path = cache.counties[idx];
      ctx.fillStyle = statsOpen ? '#138b6825' : '#138b6810';
      ctx.fill(path, 'evenodd');
      ctx.strokeStyle = '#08745b';
      ctx.lineWidth = 2;
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

function countyAt(p) {
  const z = map.getZoom();
  const cache = ensureGeoCache(z);
  const org = map.project(map.containerPointToLatLng([0, 0]));
  const wx = p.x + org.x, wy = p.y + org.y;
  const qMx = wx / cache.scale, qMy = wy / cache.scale;
  const tx = wx - cache.refX, ty = wy - cache.refY;
  dotsCtx.save();
  dotsCtx.setTransform(1, 0, 0, 1, 0, 0);
  let found;
  for (let i = 0; i < countyBoxes.length; i++) {
    const b = countyBoxes[i];
    if (qMx < b[0] || qMx > b[2] || qMy < b[1] || qMy > b[3]) continue;
    if (dotsCtx.isPointInPath(cache.counties[i], tx, ty, 'evenodd')) {
      found = countyNames[i];
      break;
    }
  }
  dotsCtx.restore();
  return found;
}

function geography(ctx, z, origin, pad = 0) {
  const org = origin || map.project(map.containerPointToLatLng([0, 0]));
  const cache = ensureGeoCache(z);
  ctx.save();
  ctx.translate(cache.refX - org.x + pad, cache.refY - org.y + pad);
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#eeefea';
  ctx.strokeStyle = '#c1ccca';
  ctx.lineWidth = 1;
  for (let i = 0; i < cache.land.length; i++) {
    const path = cache.land[i];
    ctx.fill(path, 'evenodd');
    ctx.stroke(path);
  }
  ctx.fillStyle = '#fffdf5';
  ctx.strokeStyle = '#90a69d';
  ctx.lineWidth = 1.45;
  ctx.fill(cache.croatia, 'evenodd');
  ctx.stroke(cache.croatia);
  if (cache.roads) {
    ctx.strokeStyle = '#dfdcd0';
    ctx.lineWidth = 0.7;
    ctx.stroke(cache.roads);
  }
  if (cache.rivers) {
    ctx.strokeStyle = '#aad4e4';
    ctx.lineWidth = 1;
    ctx.stroke(cache.rivers);
  }
  ctx.restore();
}

const places = [
  ['Zagreb',45.81,15.98,5,-12,-23],['Split',43.51,16.44,5,-7,15],['Rijeka',45.33,14.44,5,3,-19],
  ['Osijek',45.55,18.69,5,0,-19],['Dubrovnik',42.65,18.1,5,0,18],['Zadar',44.12,15.23,5,-27,11],
  ['Pula',44.87,13.85,5,-13,17],['Varaždin',46.31,16.34,6.2,-28,-14],
  ['Slavonski Brod',45.16,18.01,6.25,4,17],['Šibenik',43.74,15.89,6.4,-20,16],
  ['Karlovac',45.49,15.55,6.5,-21,14],['Sisak',45.49,16.38,6.9,17,13],
  ['Gospić',44.55,15.37,6.8,20,-13],['Bjelovar',45.9,16.85,7,18,14],
  ['Vukovar',45.35,19,7,28,10],['Koprivnica',46.16,16.83,7.3,25,-12],
  ['Poreč',45.23,13.59,7.2,-26,2],['Knin',44.04,16.2,7.3,17,-12],
  ['Požega',45.34,17.68,7.5,0,-13],['Makarska',43.3,17.02,7.6,20,-13],
  ['Rovinj',45.08,13.64,8,-27,8],['Vinkovci',45.29,18.8,8,2,16],
  ['Čakovec',46.39,16.43,8,21,-15],['Virovitica',45.83,17.38,7.8,0,-15],
  ['Senj',44.99,14.9,8,17,-14],['Krk',45.03,14.57,8,-13,15],
  ['Trogir',43.52,16.25,8,-22,-12],['Sinj',43.7,16.64,8,10,-16],
  ['Metković',43.05,17.65,7.8,22,-14],['Hvar',43.17,16.44,8,-11,15],
  ['Ljubljana',46.05,14.51,6.5,0,0,1],['Sarajevo',43.86,18.41,6.5,0,0,1],
  ['Banja Luka',44.77,17.19,7,0,0,1],['Mostar',43.34,17.81,7,0,0,1],['Trieste',45.65,13.77,7,0,0,1]
];
const countries = [['SLOVENIA',45.81,14.67],['HUNGARY',46.52,18.05],['SERBIA',45.23,19.84],
 ['BOSNIA AND',44.43,17.84],['HERZEGOVINA',44.29,17.84],['ITALY',44.97,12.16],['MONTENEGRO',42.75,19.32],
 ['ADRIATIC SEA',43.78,14.1]];

const CELL = 48;
let gridCols = 0, gridRows = 0, grid = [];
const labelWidthCache = new Map();
const LABEL_OFFSETS = [[0,0],[0,-11],[0,11],[-16,0],[16,0],[22,-15],[-22,-15],[-22,15],[22,15],[0,-22],[0,22],[-43,-10],[-42,12],[42,-9],[43,11],[-49,0],[49,0],[-38,-21],[-38,23]];

function ensureGrid(w, h, pad) {
  const cols = Math.ceil((w + pad * 2) / CELL) + 1;
  const rows = Math.ceil((h + pad * 2) / CELL) + 1;
  const total = cols * rows;
  if (grid.length < total) {
    for (let i = grid.length; i < total; i++) grid.push([]);
  }
  for (let i = 0; i < total; i++) grid[i].length = 0;
  gridCols = cols;
  gridRows = rows;
}
function countGridPenalty(X, Y, w, pad) {
  const minC = Math.max(0, ((X - w - 10 + pad) / CELL) | 0);
  const maxC = Math.min(gridCols - 1, ((X + w + 10 + pad) / CELL) | 0);
  const minR = Math.max(0, ((Y - 17 + pad) / CELL) | 0);
  const maxR = Math.min(gridRows - 1, ((Y + 17 + pad) / CELL) | 0);
  let penalty = 0;
  for (let r = minR; r <= maxR; r++) {
    const rowOff = r * gridCols;
    for (let c = minC; c <= maxC; c++) {
      const cell = grid[rowOff + c];
      for (let i = 0; i < cell.length; i++) {
        const p = cell[i];
        if (Math.abs(p.x - X) < w + p.r && Math.abs(p.y - Y) < 7 + p.r) penalty++;
      }
    }
  }
  return penalty;
}
function getLabelHalfWidth(ctx, name, font, pad = 3) {
  const key = (hr ? '1' : '0') + '|' + font + '|' + name;
  let w = labelWidthCache.get(key);
  if (w === undefined) {
    ctx.font = font;
    w = ctx.measureText(name).width / 2 + pad;
    labelWidthCache.set(key, w);
  }
  return w;
}
function labels(ctx, z, pad = 0) {
  const size = map.getSize(), occupied = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  function label(name, x, y, font, ink, outline) {
    const w = getLabelHalfWidth(ctx, name, font);
    if (x < w || y < 12 || x > size.x - w || y > size.y - 12) return;
    let best = Infinity, ax = 0, ay = 0, found = false;
    const candidates = [[0,0],[0,-11],[0,11],[-16,0],[16,0],[-w,0],[w,0],...LABEL_OFFSETS.slice(5)];
    for (let i = 0; i < candidates.length; i++) {
      const u = candidates[i][0], v = candidates[i][1];
      const X = x + u, Y = y + v;
      if (X < w || X > size.x - w || Y < 12 || Y > size.y - 12) continue;
      let clash = false;
      for (let j = 0; j < occupied.length; j++) {
        const o = occupied[j];
        if (Math.abs(X - o[0]) < w + o[2] && Math.abs(Y - o[1]) < 17) { clash = true; break; }
      }
      if (clash) continue;
      const penalty = gridCols ? countGridPenalty(X, Y, w, pad) : 0;
      const score = penalty * 30 + Math.hypot(u, v);
      if (score < best) { ax = X; ay = Y; best = score; found = true; }
      if (!score) break;
    }
    if (!found || (best > 100 && font.includes('11px'))) return;
    ctx.font = font;
    if (outline) { ctx.lineWidth = 3.5; ctx.strokeStyle = outline; ctx.strokeText(name, ax + pad, ay + pad); }
    ctx.fillStyle = ink;
    ctx.fillText(name, ax + pad, ay + pad);
    occupied.push([ax, ay, w]);
  }
  for (let i = 0; i < places.length; i++) {
    const [name, lat, lon, min, dx, dy, other] = places[i];
    if (z < min) continue;
    const p = map.latLngToContainerPoint([lat, lon]);
    label(t(name), p.x + dx, p.y + dy, (other ? '550 ' : '800 ') + (name === 'Zagreb' ? 16 : min === 5 ? 13 : 11) + 'px Manrope',
      other ? '#899896' : '#354c50', other ? '#eeefea' : '#fffffff2');
  }
  for (let i = 0; i < countries.length; i++) {
    const [name, lat, lon] = countries[i];
    const p = map.latLngToContainerPoint([lat, lon]);
    if (p.x < 48 || p.x > size.x - 48 || p.y < 10 || p.y > size.y - 10) continue;
    let clash = false;
    for (let j = 0; j < occupied.length; j++) {
      const o = occupied[j];
      if (Math.abs(o[0] - p.x) < 60 + o[2] && Math.abs(o[1] - p.y) < 17) { clash = true; break; }
    }
    if (clash) continue;
    ctx.save();
    ctx.translate(p.x + pad, p.y + pad);
    const sea = name === 'ADRIATIC SEA';
    if (sea) ctx.rotate(0.55);
    ctx.font = '750 ' + (sea ? 12 : 10) + 'px Manrope';
    ctx.letterSpacing = sea ? '4px' : '2px';
    ctx.fillStyle = sea ? '#709faa' : '#98a49f';
    ctx.fillText(t(name), 0, 0);
    ctx.restore();
  }
}

const TAU = Math.PI * 2;
const tierRadii = [0.79, 1.08, 1.49];
const buckets = Array.from({length:3 * bucketCount}, () => []);
const dimBuckets = Array.from({length:3 * bucketCount}, () => []);
const tierCounts = [0, 0, 0];
const dimTierCounts = [0, 0, 0];

function drawBucketGroup(ctx, group, counts, radii, pad, alpha) {
  ctx.globalAlpha = alpha;
  for (let sz = 0; sz < 3; sz++) {
    if (!counts[sz]) continue;
    const r = radii[sz];
    const off = sz * bucketCount;
    for (let b = 0; b < bucketCount; b++) {
      const arr = group[off + b];
      if (!arr.length) continue;
      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) {
        const x = arr[i].x + pad, y = arr[i].y + pad;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
      ctx.fillStyle = bucketColors[b];
      ctx.fill();
    }
  }
}

function draw() {
  const z = map.getZoom(), size = map.getSize(), pad = getPad(size);
  const origin = map.project(map.containerPointToLatLng([0, 0]));
  const scale = 2 ** z;
  const bg = context(background, pad);
  const ctx = context(dots, pad);
  if (!(z >= 9.5 && ready)) geography(bg, z, origin, pad);
  boundaryLayer(ctx, z, origin, pad);

  visible = [];
  ensureGrid(size.x, size.y, pad);
  for (let i = 0; i < buckets.length; i++) { buckets[i].length = 0; dimBuckets[i].length = 0; }
  tierCounts[0] = tierCounts[1] = tierCounts[2] = 0;
  dimTierCounts[0] = dimTierCounts[1] = dimTierCounts[2] = 0;

  const scaleByFormat = $('sizes').checked;
  const base = Math.min(5.3, Math.max(1.65, (z - 5) * 0.53 + 1.35));
  const radii = scaleByFormat ? [base * tierRadii[0], base * tierRadii[1], base * tierRadii[2]] : [base, base, base];
  const district = statsOpen ? $('district').value : '';
  const minX = -pad - 8, maxX = size.x + pad + 8, minY = -pad - 8, maxY = size.y + pad + 8;
  let activeNode = null;

  for (let i = 0; i < matched.length; i++) {
    const s = matched[i];
    const x = s.mx * scale - origin.x;
    const y = s.my * scale - origin.y;
    if (x < minX || y < minY || x > maxX || y > maxY) continue;
    const r = radii[s.size];
    const node = {x, y, r, s};
    if (x >= 0 && y >= 0 && x <= size.x && y <= size.y) visible.push(s);
    const cx = ((x + pad) / CELL) | 0, cy = ((y + pad) / CELL) | 0;
    if (cx >= 0 && cy >= 0 && cx < gridCols && cy < gridRows) {
      grid[cy * gridCols + cx].push(node);
    }
    const bi = s.size * bucketCount + s.bucket;
    if (statsOpen && s.county !== district) {
      dimBuckets[bi].push(node);
      dimTierCounts[s.size]++;
    } else {
      buckets[bi].push(node);
      tierCounts[s.size]++;
    }
    if (s === active) activeNode = node;
  }

  if (z < 9.5) labels(ctx, z, pad);
  if (statsOpen) drawBucketGroup(ctx, dimBuckets, dimTierCounts, radii, pad, 0.23);
  drawBucketGroup(ctx, buckets, tierCounts, radii, pad, 1);

  if (activeNode) {
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(activeNode.x + pad, activeNode.y + pad, activeNode.r + 1.5, 0, TAU);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(activeNode.x + pad, activeNode.y + pad, activeNode.r + 4, 0, TAU);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#172e32';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  lastDraw = {z, ox:origin.x, oy:origin.y, pad, w:size.x, h:size.y};
  $('inview').textContent = tr('Na karti · ', '') + count(visible.length) + tr('', ' in view');
}

function needsMoveRedraw() {
  const z = map.getZoom(), size = map.getSize();
  if (z !== lastDraw.z || size.x !== lastDraw.w || size.y !== lastDraw.h) return true;
  const origin = map.project(map.containerPointToLatLng([0, 0]));
  const limit = Math.max(0, lastDraw.pad - 16);
  return Math.abs(origin.x - lastDraw.ox) > limit || Math.abs(origin.y - lastDraw.oy) > limit;
}

function settled() {
  if (pending) { cancelAnimationFrame(pending); pending = 0; }
  syncStreets();
  draw();
  if (inList && $('visibleOnly').checked) renderList();
}
map.on('moveend', () => { moveendRan = true; settled(); });
map.on('zoom', () => {
  syncStreetLive();
  if (needsMoveRedraw() && !pending) pending = requestAnimationFrame(() => { pending = 0; draw(); });
});
map.on('move', () => {
  $('hint').hidden = true;
  syncStreetLive();
  if (!needsMoveRedraw()) return;
  if (!pending) pending = requestAnimationFrame(() => { pending = 0; draw(); });
});

function fit() {
  if (!matched.length) { settled(); return; }
  const size = map.getSize();
  const padding = size.y < 450 ? [[34,62],[44,28]] : small.matches ? [[32,120],[32,110]] : [[76,80],[80,63]];
  const bounds = matched === groceries ? nationalBounds : computeBounds(matched);
  national = matched.length === groceries.length && !$('county').value && !$('format').value && !$('query').value.trim();
  moveendRan = false;
  map.fitBounds(bounds, {paddingTopLeft:padding[0], paddingBottomRight:padding[1], maxZoom:15, animate:false});
  if (!moveendRan) settled();
}

function nearest(p, max) {
  if (!gridCols) return null;
  let dx = 0, dy = 0;
  if (lastDraw.z === map.getZoom()) {
    const org = map.project(map.containerPointToLatLng([0, 0]));
    dx = org.x - lastDraw.ox;
    dy = org.y - lastDraw.oy;
  }
  const qx = p.x + dx, qy = p.y + dy, pad = lastDraw.pad;
  const reach = max + 8;
  const minC = Math.max(0, ((qx - reach + pad) / CELL) | 0);
  const maxC = Math.min(gridCols - 1, ((qx + reach + pad) / CELL) | 0);
  const minR = Math.max(0, ((qy - reach + pad) / CELL) | 0);
  const maxR = Math.min(gridRows - 1, ((qy + reach + pad) / CELL) | 0);
  let best = null, dist = max;
  for (let r = minR; r <= maxR; r++) {
    const rowOff = r * gridCols;
    for (let c = minC; c <= maxC; c++) {
      const cell = grid[rowOff + c];
      for (let i = 0; i < cell.length; i++) {
        const a = cell[i];
        const d = Math.hypot(qx - a.x, qy - a.y);
        if (d <= dist) { dist = d; best = a; }
      }
    }
  }
  return best ? {x:best.x - dx, y:best.y - dy, r:best.r, s:best.s} : null;
}

map.on('mousemove', e => {
  if (small.matches || e.originalEvent.buttons) return;
  if (statsOpen) {
    const county = countyAt(e.containerPoint);
    $('map').style.cursor = county ? 'pointer' : '';
    $('hint').hidden = !county;
    if (county) {
      $('hint').textContent = county + ' · ' + count(countyStats.get(county)?.count || 0);
      $('hint').style.left = Math.min(map.getSize().x - 105, Math.max(105, e.containerPoint.x)) + 'px';
      $('hint').style.top = e.containerPoint.y + 'px';
    }
    return;
  }
  const a = nearest(e.containerPoint, 10);
  const tip = $('hint');
  tip.hidden = !a || !!active;
  $('map').style.cursor = a ? 'pointer' : '';
  if (tip.hidden) return;
  tip.style.left = Math.max(112, Math.min(map.getSize().x - 112, a.x)) + 'px';
  tip.style.top = (a.y < 95 ? a.y + 98 : a.y) + 'px';
  tip.innerHTML = '<b>' + esc(t(a.s.title)) + '</b>' + esc(a.s.street + ', ' + a.s.city);
});
map.on('mouseout', () => { $('hint').hidden = true; });

function link(url, label, primary = false, title = '') {
  const tip = title ? ' title="' + esc(t(title)) + '" aria-label="' + esc(t(title)) + '"' : '';
  return '<a rel="noopener noreferrer" target="_blank" class="' + (primary ? 'primary' : '') + '"' + tip + ' href="' + esc(url) + '">' +
    esc(t(label)) + '</a>';
}

function selectStore(s, zoom) {
  map.closePopup();
  $('panel').classList.remove('open');
  $('hint').hidden = true;
  if (zoom) map.setView(s.pos, Math.max(15, map.getZoom()), {animate:false});
  active = s;
  const sameSpot = matched.filter(other => s.pos.equals(other.pos));
  const index = sameSpot.indexOf(s);
  const details = [];
  if (s.operator) details.push(tr('Danas · ', 'Now · ') + s.operator);
  if (sameSpot.length > 1 && !s.branch) details.push('#' + s.code);
  if (s.branch) details.push(s.branch.replace(/^Tisak /, ''));
  if (s.format !== s.title && !s.branch?.toLowerCase().includes(s.format.toLowerCase())) details.push(s.format === 'Unclassified' ? 'Format unknown' : s.format);
  if (['Tommy', 'Studenac', 'Kaufland'].includes(s.chain)) details.push(s.code);
  if (s.format === 'Konzum') details.push(tr('Mali', 'Small'));
  if (s.format === 'SPAR') details.push('Supermarket');
  if (s.format === 'INTERSPAR') details.push('Hipermarket');
  if (s.opened) details.push(tr('Otvoreno ', 'Opened ') + s.opened.slice(0, 4) + tr('.', ''));
  const destination = s.note?.match(/Approximate|shared by different addresses/) ? encodeURIComponent(s.street + ', ' + s.city + ', Croatia') : s.lat + ',' + s.lon;
  const hasFigures = companies.some(company => company.chain === s.chain);
  const body = '<div class="store"><h2><i class="dot" style="color:' + s.color + '"></i>' + esc(t(s.title)) + '</h2>' +
    (details.length ? '<small>' + esc(details.map(t).join(' · ')) + '</small>' : '') +
    '<p>' + esc(s.street) + '<br>' + esc(s.city) + '</p><small>' + esc(s.county) + '</small>' +
    (s.note ? '<p class="meta note">' + esc(s.note.split(' · ').map(t).join(' · ')) + '</p>' : '') +
    (s.area ? '<p>' + link(s.article, areaText(s.area)) + '</p>' : '') +
    (s.pickup ? '<p class="meta">' + t('POKUPI collection') + '</p>' : '') +
    (s.services?.length ? '<p class="meta">' + esc(s.services.map(t).join(' · ')) + '</p>' : '') +
    (s.phone ? '<p><a href="tel:' + s.phone.replace(/[^+0-9]/g, '') + '">' + esc(s.phone) + '</a></p>' : '') +
    (sameSpot.length > 1 ? '<button class="finLink" id="nextStore">' + tr('Na istoj lokaciji', 'At this location') + ' · ' + (index + 1) + '/' + sameSpot.length + '</button><br>' : '') +
    (map.getZoom() < 14 ? '<button class="finLink" id="closer">' + tr('Povećaj kartu', 'Zoom to store') + ' ＋</button><br>' : '') +
    (hasFigures ? '<button class="finLink" id="branchFinance">' + t('2025 company figures') + '</button>' : '') +
    '<nav>' +
    link('https://www.google.com/maps/search/?api=1&query=' + destination, 'View', true, 'View on Google Maps') +
    link('https://www.google.com/maps/dir/?api=1&destination=' + destination, 'Directions') +
    link(s.url, 'Source') +
    '</nav></div>';
  currentPopup = L.popup({offset:[0, -10], autoPanPaddingTopLeft:[14, 72], autoPanPaddingBottomRight:[small.matches ? 14 : 76, small.matches ? 95 : 35]})
    .setLatLng(s.pos).setContent(body).openOn(map);
  const close = currentPopup.getElement().querySelector('.leaflet-popup-close-button');
  close.setAttribute('aria-label', t('Close'));
  close.title = t('Close');
  if ($('closer')) $('closer').onclick = () => selectStore(s, true);
  if ($('nextStore')) $('nextStore').onclick = () => selectStore(sameSpot[(index + 1) % sameSpot.length], false);
  if (hasFigures) $('branchFinance').onclick = () => finance(s.chain);
  draw();
}
map.on('popupclose', () => { active = null; currentPopup = null; draw(); });
map.on('click', e => {
  if (statsOpen) {
    const district = countyAt(e.containerPoint);
    if (district) { $('panel').classList.add('open'); showCounty(district); }
    return;
  }
  const a = nearest(e.containerPoint, small.matches ? 17 : 10);
  if (a) selectStore(a.s, false);
});
$('zoomIn').onclick = () => map.zoomIn();
$('zoomOut').onclick = () => map.zoomOut();
$('fitBtn').onclick = fit;

const enabled = new Set(groceryChains);
const chainRows = new Map();
const chainCounts = new Uint16Array(chainCount);
for (const c of chains) {
  const group = $(c in optionalChains ? 'optional' : c in regionalChains ? 'regional' : 'chains');
  const row = document.createElement('div');
  row.className = 'chain';
  row.style.setProperty('--color', colors[c]);
  row.innerHTML = '<label><input type="checkbox" checked>' + c + '</label><button class="only" aria-label="Only ' + c + '">Only</button><output></output>';
  const input = row.querySelector('input');
  const only = row.querySelector('button');
  const output = row.querySelector('output');
  chainRows.set(c, {row, input, only, output});
  input.onchange = e => {
    if (c === 'METRO') wholesaleAuto = false;
    if (e.target.checked) enabled.add(c); else enabled.delete(c);
    update();
  };
  only.onclick = () => {
    if ($('format').value === 'Wholesale' && c !== 'METRO') $('format').value = '';
    wholesaleAuto = false;
    enabled.clear();
    enabled.add(c);
    update(true);
  };
  group.append(row);
}

// Mobile horizontal chain legend & quick-filter strip
const mobileStrip = $('mobileChains');
const mobileChips = new Map();
const allChip = document.createElement('button');
allChip.type = 'button';
allChip.className = 'chip chip-all';
allChip.dataset.chain = '';
mobileStrip.append(allChip);

function makeChip(c) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'chip';
  btn.dataset.chain = c;
  btn.style.setProperty('--c', colors[c]);
  btn.style.setProperty('--tint', chipTints[c]);
  btn.innerHTML = '<i class="dot" style="color:' + colors[c] + '"></i>' + esc(c);
  mobileChips.set(c, btn);
  return btn;
}
for (const c of mainNames) mobileStrip.append(makeChip(c));
const chipSep = document.createElement('span');
chipSep.className = 'chip-sep';
chipSep.setAttribute('aria-hidden', 'true');
mobileStrip.append(chipSep);
for (const c of regionalNames) mobileStrip.append(makeChip(c));
for (const c of optionalNames) {
  const chip = makeChip(c);
  chip.hidden = true;
  mobileStrip.append(chip);
}
function syncStripFade() {
  mobileStrip.classList.toggle('at-end', mobileStrip.scrollWidth - mobileStrip.scrollLeft - mobileStrip.clientWidth <= 4);
}
mobileStrip.addEventListener('scroll', syncStripFade, {passive:true});
mobileStrip.addEventListener('click', e => {
  const btn = e.target.closest('button.chip');
  if (!btn) return;
  const c = btn.dataset.chain;
  const isDefault = enabled.size === groceryChains.length && groceryChains.every(g => enabled.has(g));
  if (!c) {
    enabled.clear();
    groceryChains.forEach(g => enabled.add(g));
    wholesaleAuto = false;
    if ($('format').value === 'Wholesale') $('format').value = '';
    update();
    return;
  }
  if ($('format').value === 'Wholesale' && c !== 'METRO') $('format').value = '';
  wholesaleAuto = false;
  if (c in optionalChains) {
    if (enabled.has(c)) {
      enabled.delete(c);
      if (!enabled.size) groceryChains.forEach(g => enabled.add(g));
    } else {
      enabled.add(c);
    }
  } else if (isDefault) {
    enabled.clear();
    enabled.add(c);
  } else if (enabled.has(c)) {
    enabled.delete(c);
    if (!enabled.size) groceryChains.forEach(g => enabled.add(g));
  } else {
    enabled.add(c);
  }
  update();
});

const groups = {
  'Grocery stores': isGrocery,
  'Small stores': s => s.size === 0,
  'Medium stores': s => s.size === 1 && s.format !== 'Unclassified',
  'Large stores': s => s.size === 2,
  'Published area': s => !!s.area,
  'Unclassified': s => s.format === 'Unclassified',
  'Wholesale': s => s.format === 'Wholesale'
};
for (const name of Object.keys(groups)) $('format').add(new Option(t(name), name));
for (const name of [...countyNames].sort(collate.compare)) $('county').add(new Option(name, name));
$('county').onchange = () => update(true);
let wholesaleAuto = false;
$('format').onchange = () => {
  if (wholesaleAuto) enabled.delete('METRO');
  wholesaleAuto = $('format').value === 'Wholesale' && !enabled.has('METRO');
  if (wholesaleAuto) {
    enabled.add('METRO');
    $('more').open = true;
  }
  update(true);
};

let queryTimer = 0;
function update(refit = false, keepView = false) {
  if (queryTimer) { clearTimeout(queryTimer); queryTimer = 0; }
  map.closePopup();
  const term = normalize($('query').value);
  let tokens = null, exactTown = false;
  if (term) {
    ensureKeys();
    exactTown = towns.has(term);
    if (!exactTown) {
      tokens = term.split(' ').map(word => /^\d+$/.test(word)
        ? new RegExp('(?:^|[^0-9])' + word + '(?![0-9])') : word);
    }
  }
  const county = $('county').value;
  const format = $('format').value;
  const includeExtra = $('extra').checked;
  const byFormat = format ? (groups[format] || (s => s.format === format)) : null;

  chainCounts.fill(0);
  const nextMatched = [];
  for (let i = 0; i < records.length; i++) {
    const s = records[i];
    if (s.extra && !includeExtra) continue;
    if (county && s.county !== county) continue;
    if (byFormat && !byFormat(s)) continue;
    if (term) {
      if (exactTown) {
        if (s.town !== term) continue;
      } else {
        let ok = true;
        for (let j = 0; j < tokens.length; j++) {
          const tok = tokens[j];
          if (typeof tok === 'string' ? !s.key.includes(tok) : !tok.test(s.key)) { ok = false; break; }
        }
        if (!ok) continue;
      }
    }
    chainCounts[s.chainIdx]++;
    if (enabled.has(s.chain)) nextMatched.push(s);
  }
  const isDefaultFilters = !term && !county && !format && includeExtra;
  const isDefaultChains = enabled.size === groceryChains.length && groceryChains.every(c => enabled.has(c));
  matched = (isDefaultFilters && isDefaultChains && nextMatched.length === groceries.length) ? groceries : nextMatched;

  let optOn = 0;
  for (let i = 0; i < optionalNames.length; i++) if (enabled.has(optionalNames[i])) optOn++;
  $('optionalCount').textContent = optOn || '';

  const onlyLabel = t('Only');
  for (let i = 0; i < chainCount; i++) {
    const c = chains[i];
    const ref = chainRows.get(c);
    const on = enabled.has(c);
    ref.input.checked = on;
    ref.only.textContent = onlyLabel;
    ref.only.setAttribute('aria-label', onlyLabel + ' ' + c);
    ref.output.textContent = count(chainCounts[i]);
    const chip = mobileChips.get(c);
    if (c in optionalChains) chip.hidden = !on;
    chip.classList.toggle('on', on);
    chip.classList.toggle('off', !on);
  }
  allChip.hidden = isDefaultChains;
  allChip.textContent = t('All');
  mobileStrip.classList.toggle('filtered', !isDefaultChains);
  syncStripFade();

  $('show').disabled = !matched.length && !inList && !small.matches;
  $('all').textContent = t(groceryChains.every(c => enabled.has(c)) ? 'Clear all' : 'Select all');
  $('allRegional').textContent = t(regionalNames.every(c => enabled.has(c)) ? 'Clear all' : 'Select all');
  $('empty').hidden = matched.length !== 0;
  $('show').querySelector('span').textContent = small.matches ? tr('Prikaži kartu · ', 'Show map · ') + count(matched.length) :
    inList ? t('Back to filters') : t('List') + ' · ' + count(matched.length);
  $('show').querySelector('svg').style.display = small.matches || inList ? 'none' : '';
  $('filterBtn').classList.toggle('filtered', !isDefaultChains || !isDefaultFilters);
  $('listBtn').querySelector('span').textContent = t('List') + ' · ' + count(matched.length);

  if (refit) fit();
  else {
    settled();
    if (!keepView && !visible.length && matched.length && !inList) fit();
  }
  if (inList && !$('visibleOnly').checked) renderList();
}

$('all').onclick = () => {
  if ($('format').value === 'Wholesale') {
    if (wholesaleAuto) enabled.delete('METRO');
    wholesaleAuto = false;
    $('format').value = '';
  }
  if (groceryChains.every(c => enabled.has(c))) enabled.clear();
  else groceryChains.forEach(c => enabled.add(c));
  update();
};
$('allRegional').onclick = e => {
  e.preventDefault();
  e.stopPropagation();
  if ($('format').value === 'Wholesale') {
    if (wholesaleAuto) enabled.delete('METRO');
    wholesaleAuto = false;
    $('format').value = '';
  }
  if (regionalNames.every(c => enabled.has(c))) regionalNames.forEach(c => enabled.delete(c));
  else regionalNames.forEach(c => enabled.add(c));
  update();
};
$('sizes').onchange = () => { document.querySelector('.legend').classList.toggle('off', !$('sizes').checked); draw(); };
$('extra').onchange = () => update();
$('query').oninput = () => {
  if (queryTimer) clearTimeout(queryTimer);
  queryTimer = setTimeout(() => { queryTimer = 0; update(true); }, 100);
};
$('query').onkeydown = e => {
  if (e.key === 'Enter') {
    if (queryTimer) { clearTimeout(queryTimer); queryTimer = 0; update(true); }
    if (matched.length) {
      e.target.blur();
      if (matched.length === 1) selectStore(matched[0], true);
      else { fit(); $('panel').classList.remove('open'); }
    }
  }
};
$('reset').onclick = $('clear').onclick = () => {
  enabled.clear();
  groceryChains.forEach(c => enabled.add(c));
  $('more').open = false;
  wholesaleAuto = false;
  $('query').value = $('county').value = $('format').value = '';
  $('extra').checked = $('sizes').checked = $('visibleOnly').checked = true;
  document.querySelector('.legend').classList.remove('off');
  update(true);
};

let currentListRows = [];
$('results').addEventListener('click', e => {
  const more = e.target.closest('[data-more]');
  if (more) {
    more.remove();
    appendListBatch(Number(more.dataset.more));
    return;
  }
  const btn = e.target.closest('button.result[data-idx]');
  if (btn) {
    const s = currentListRows[Number(btn.dataset.idx)];
    if (s) selectStore(s, true);
  }
});
function appendListBatch(start) {
  const box = $('results');
  const frag = document.createDocumentFragment();
  const end = Math.min(start + 80, currentListRows.length);
  const unconf = tr(' · Nepotvrđeno', ' · Unconfirmed');
  for (let i = start; i < end; i++) {
    const s = currentListRows[i];
    const button = document.createElement('button');
    button.className = 'result';
    button.dataset.idx = i;
    button.innerHTML = '<i class="dot" style="color:' + s.color + '"></i><span>' + esc(t(s.title)) + ' · ' + esc(s.city) +
      '<small>' + esc(s.street) + (s.extra ? unconf : '') + '</small></span>';
    frag.append(button);
  }
  if (end < currentListRows.length) {
    const more = document.createElement('button');
    more.className = 'result action';
    more.dataset.more = end;
    more.textContent = t('Show more') + ' (' + count(currentListRows.length - end) + ')';
    frag.append(more);
  }
  box.append(frag);
}
function renderList() {
  ensureSorted();
  currentListRows = $('visibleOnly').checked ? visible : matched;
  const box = $('results');
  box.replaceChildren();
  box.scrollTop = 0;
  if (!currentListRows.length) {
    box.textContent = t(matched.length ? 'No matches in view. Zoom out or turn off “In view only”.' : 'No matches. Try clearing filters.');
    return;
  }
  appendListBatch(0);
}

function panel(list) {
  statsOpen = false;
  $('panel').classList.remove('stats');
  $('countyPanel').hidden = true;
  inList = list;
  $('filters').hidden = list;
  $('directory').hidden = !list;
  $('panel').classList.add('open');
  update();
}
$('visibleOnly').onchange = renderList;
$('backBtn').onclick = $('filterBtn').onclick = () => panel(false);
$('listBtn').onclick = () => panel(true);
$('show').onclick = () => {
  if (small.matches) { $('dismiss').click(); if (!inList) fit(); }
  else panel(!inList);
};
document.addEventListener('keydown', e => {
  if ($('about').open || $('finance').open) return;
  if (e.key === 'Escape') {
    if (statsOpen) { leaveCounties(); return; }
    if (currentPopup) map.closePopup();
    else if (small.matches) $('dismiss').click();
    else if (inList) panel(false);
  }
  if (e.key === '/' && document.activeElement !== $('query')) {
    e.preventDefault();
    panel(false);
    $('query').focus();
  }
});
small.addEventListener('change', () => {
  if (statsOpen) { $('panel').classList.add('open'); return; }
  $('panel').classList.remove('open');
  syncStripFade();
  update(true);
});
map.on('resize', () => {
  syncStripFade();
  if (national) fit();
});
map.on('dragstart zoomstart', () => { national = false; });
update(true);
if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(draw);

$('funds').onclick = () => finance();
for (const name of [...countyNames].sort(collate.compare)) $('district').add(new Option(name, name));
function showCounty(name) {
  $('hint').hidden = true;
  $('district').value = name;
  const st = countyStats.get(name) || {count:0, large:0, local:[]};
  const local = st.local;
  const chart = $('stats'), sales = shareView === 'sales';
  const bars = sales ? shares[name] : local.map(([c, n]) => [c, 0, n / st.count * 100, n]);
  chart.innerHTML = '<div class="summary"><div><b>' + count(st.count) + '</b>' + tr('lokacija', 'locations') + '</div><div><b>' + local.length +
    '</b>' + tr('lanaca', 'chains') + '</div><div><b>' + st.large + '</b>' + tr('velikih', 'large') + '</div></div>' +
    '<div class="tabs"><button class="' + (sales ? 'chosen' : '') + '">' + t('Sales share') + '</button><button class="' + (!sales ? 'chosen' : '') + '">' + t('Store share') + '</button></div>' +
    '<h2>' + t(sales ? 'Grocery retail · 2025' : 'Mapped locations · 2026') + '</h2>' +
    '<p>' + (sales ? tr('Prvih pet · do gornje granice udjela', 'Top five · bars show the upper bound') :
      tr('Udio među trgovinama na karti', 'Share of mapped grocery stores')) + '</p>' +
    (sales ? '<div class="axis"><span>0%</span><span>10%</span><span>20%</span><span>30%</span><span>40%</span></div>' : '') +
    bars.map(([c, lo, hi, n]) => '<div class="bar"><div class="row"><span>' + esc(c) + (sales ? '' : ' · ' + n) + '</span><b>' +
      (sales ? lo + '–' + hi : decimal(hi)) + '%</b></div><div class="track"><div style="background:' + (colors[c] || '#607586') +
      ';width:' + (hi * (sales ? 2.5 : 1)) + '%"></div></div></div>').join('') +
    (sales ? '<p>' + link(aztn + '#page=12', 'AZTN · pp. 12–16') + '</p>' : '');
  chart.querySelectorAll('button').forEach((b, i) => b.onclick = () => { shareView = i ? 'stores' : 'sales'; showCounty(name); });
  $('applyCounty').textContent = tr('Prikaži lokacije · ', 'Explore stores · ') + count(st.count);
  $('countyPanel').scrollTop = 0;
  syncStreets();
  draw();
}
function leaveCounties() {
  statsOpen = false;
  $('panel').classList.remove('stats', 'open');
  $('countyPanel').hidden = true;
  $('hint').hidden = true;
  map.setView(beforeCounty.center, beforeCounty.zoom, {animate:false});
  national = beforeCounty.national;
  update(false, true);
}
$('leaveCounties').onclick = leaveCounties;
$('dismiss').onclick = () => { if (statsOpen) leaveCounties(); else $('panel').classList.remove('open'); };
$('district').onchange = () => showCounty($('district').value);
$('countiesBtn').onclick = () => {
  if (statsOpen) { leaveCounties(); return; }
  map.closePopup();
  const start = $('county').value || countyAt(map.getSize().divideBy(2)) || 'Grad Zagreb';
  beforeCounty = {center:map.getCenter(), zoom:map.getZoom(), national};
  statsOpen = true;
  $('panel').classList.add('stats', 'open');
  $('countyPanel').hidden = false;
  matched = groceries;
  $('empty').hidden = true;
  showCounty(start);
  fit();
};
$('applyCounty').onclick = () => {
  const selected = $('district').value;
  leaveCounties();
  inList = false;
  $('directory').hidden = true;
  $('filters').hidden = false;
  $('reset').click();
  $('county').value = selected;
  update(true);
};
$('cancelPick').onclick = () => $('panel').classList.add('open');
$('pickCounty').onclick = () => $('panel').classList.remove('open');
for (const button of document.querySelectorAll('[data-language]')) {
  button.onclick = () => {
    hr = !hr;
    try { localStorage.setItem('karta-trgovina.lang', tr('hr', 'en')); } catch {}
    staticCopy();
    translateHeader();
    for (const option of $('format').options) if (option.value) option.textContent = t(option.value);
    const store = active, scroll = $('results').scrollTop;
    if (statsOpen) showCounty($('district').value);
    else update(false, true);
    $('results').scrollTop = scroll;
    if (store) selectStore(store, false);
  };
}

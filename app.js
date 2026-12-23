'use strict';
const $ = id => document.getElementById(id);
const small = matchMedia('(max-width:740px)');
const mainChains = {Konzum:'#df3542', Lidl:'#255be1', Kaufland:'#852fb0', Plodine:'#e0710b',
  Tommy:'#d12c88', SPAR:'#008454', Studenac:'#098ba5',Eurospin:'#234474'};
const regionalChains = {Boso:'#693513', Gavranović:'#9a6f04', KTC:'#bc5033', NewMip:'#843c52',
  NTL:'#614a86', 'PPK Bjelovar':'#966948', Ribola:'#ad8063', Robin:'#607b1c',
  'Slavonija Bošković':'#754e34','Trgocentar Zabok':'#c48f1b','Trgovina Krk':'#924435'};
const optionalChains = {METRO:'#424e5b',Tisak:'#747b81',iNovine:'#9a9fa9'};
const colors={...mainChains,...regionalChains,...optionalChains};
const groceryChains=Object.keys({...mainChains,...regionalChains});
const chains=Object.keys(colors);
const isGrocery=s=>!Object.hasOwn(optionalChains,s.chain);
const count = n => n.toLocaleString(tr('hr-HR','en-US'),{useGrouping:'always'});
const normalize = s => s.toLowerCase().replaceAll('đ','d').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const records = directory.stores;
const groceries=records.filter(isGrocery);
const collate = new Intl.Collator('hr',{numeric:true});
records.sort((a,b) => collate.compare(a.city,b.city) || collate.compare(a.street,b.street));
for(const s of records){
  s.pos = L.latLng(s.lat,s.lon);
  s.color = colors[s.chain];
  s.title = s.format.toLowerCase().includes(s.chain.toLowerCase()) ? s.format : s.chain;
  s.size = /Wholesale|Hipermarket|Super Konzum|INTERSPAR/.test(s.format) ? 2 :
    /Supermarket|Maxi|^SPAR$|Discount store|Unclassified/.test(s.format) ? 1 : 0;
  s.town = normalize(s.city.split(' (')[0]);
  if(s.chain==='Kaufland')s.town=s.town.replace(/^(zagreb|rijeka|split|zadar|varazdin) .*/,'$1');
  s.key = normalize([s.chain,s.format,translations[s.format],english[s.format],s.city,s.street,s.code,s.area,s.branch,s.operator,...(s.services||[]).flatMap(name=>[name,english[name]])].join(' '));
}
function translateHeader(){
$('total').textContent = count(groceries.length);
$('asof').textContent = count(groceries.length) + tr(' lokacija u Hrvatskoj · ',' locations across Croatia · ') +
  new Date(directory.date+'T12:00:00').toLocaleDateString(tr('hr-HR','en-GB'),{day:'numeric', month:'long',year:'numeric'});
}
translateHeader();
for(const el of document.querySelectorAll('[data-about]')) el.onclick=()=>$('about').showModal();
document.querySelectorAll('#about a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'});

const map = L.map('map',{zoomControl:false, attributionControl:false,zoomSnap:.125,zoomDelta:1,
  zoomAnimation:false,fadeAnimation:false,minZoom:5,maxZoom:18,wheelPxPerZoomLevel:100,
  maxBounds:[[37,5],[52,28]], maxBoundsViscosity:1});
L.control.scale({imperial:false}).addTo(map);
let streets, ready=false, failed=false;
const streetPane=L.DomUtil.create('div','',map.getPane('mapPane'));
streetPane.style.cssText='position:absolute;pointer-events:none;z-index:200';
const credit='<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';
function syncStreets(){
  const show=map.getZoom()>=9.5;
  streetPane.style.display=show?'block':'none';
  streetPane.style.opacity=ready?'1':'0';
  const boundaries=tr('© EuroGeographics za administrativne granice','© EuroGeographics for the administrative boundaries');
  $('credit').innerHTML=(show?(ready?credit:failed?t('Street map unavailable · Natural Earth'):t('Loading street map…')):'Natural Earth · Leaflet')+
    (show&&!statsOpen&&!$('county').value?'':' · '+boundaries);
  if(!show)return;
  const size=map.getSize(),center=map.getCenter();
  const camera={center:[center.lng,center.lat],zoom:map.getZoom()-1};
  streetPane.style.width=size.x+'px';streetPane.style.height=size.y+'px';
  L.DomUtil.setPosition(streetPane,map.containerPointToLayerPoint([0,0]));
  if(!streets&&!failed){
    try{
      streets=new maplibregl.Map({container:streetPane,interactive:false,attributionControl:false,
        style:'https://tiles.openfreemap.org/styles/positron',...camera,fadeDuration:0});
      streets.on('style.load',()=>{
        if(streets.getLayer('water'))streets.setPaintProperty('water','fill-color','#cbe5ee');
        if(streets.getLayer('waterway'))streets.setPaintProperty('waterway','line-color','#87c9e6');
      });
      streets.on('load',()=>{ready=true;syncStreets()});
      streets.on('error',()=>{failed=true;if(!ready&&map.getZoom()>=9.5)$('credit').textContent=t('Street map unavailable · Natural Earth')});
    }catch{failed=true;$('credit').textContent=t('Street map unavailable · Natural Earth')}
  }else if(streets){
    streets.resize();streets.jumpTo(camera);
  }
}
const background = L.DomUtil.create('canvas','leaflet-zoom-hide',map.getPane('mapPane'));
background.style.cssText='position:absolute;pointer-events:none;z-index:100';
const dots = L.DomUtil.create('canvas','leaflet-zoom-hide',map.getPane('overlayPane'));
dots.style.cssText='position:absolute;pointer-events:none';
let matched=groceries, visible=[], active=null, hit=[], inList=false, pending;
let national=true, currentPopup=null, beforeCounty;
const towns=new Set(records.map(s=>s.town));
function context(canvas){
  const size=map.getSize(), scale=Math.min(devicePixelRatio,2);
  L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
  canvas.width=size.x*scale; canvas.height=size.y*scale;
  canvas.style.width=size.x+'px'; canvas.style.height=size.y+'px';
  const ctx=canvas.getContext('2d');
  ctx.scale(scale,scale);
  return ctx;
}

// Pre-project the regional basemap once. At street scales it remains underneath the tiles.
function project(points){
  if(typeof points[0]==='number'){
    const p=L.CRS.EPSG3857.latLngToPoint(L.latLng(points[1],points[0]),0);
    return [p.x,p.y];
  }
  return points.map(project);
}
const countyNames=region.names;
delete region.names;
for (const k in region) region[k]=project(region[k]);
let statsOpen=false, countyPaths=[],shareView='sales';
function boundaryLayer(ctx,z){
  const origin=map.project(map.containerPointToLatLng([0,0])), scale=2**z;
  const selected=statsOpen?$('district').value:$('county').value;
  countyPaths=region.counties.map((geom,i)=>{
    const path=new Path2D();
    function trace(a){
      if(typeof a[0][0]!=='number'){a.forEach(trace);return;}
      path.moveTo(a[0][0]*scale-origin.x,a[0][1]*scale-origin.y);
      for(let j=1;j<a.length;j++)path.lineTo(a[j][0]*scale-origin.x,a[j][1]*scale-origin.y);
      path.closePath();
    }
    trace(geom);
    if(countyNames[i]===selected){
      ctx.fillStyle=statsOpen?'#138b6825':'#138b6810';ctx.fill(path,'evenodd');
      ctx.strokeStyle='#08745b';ctx.lineWidth=2;ctx.stroke(path);
    }else if(z<10||statsOpen){
      ctx.lineWidth=statsOpen?1.1:.7;ctx.strokeStyle=statsOpen?'#738e88':'#9baea888';ctx.stroke(path);
    }
    return path;
  });
}
function countyAt(p){
  const ctx=dots.getContext('2d');
  ctx.save();ctx.resetTransform();
  const i=countyPaths.findIndex(path=>ctx.isPointInPath(path,p.x,p.y,'evenodd'));
  ctx.restore();return countyNames[i];
}
function geography(ctx,z){
  const origin=map.project(map.containerPointToLatLng([0,0])), scale=2**z;
  function trace(a){
    if(!a.length)return;
    if(typeof a[0][0]!=='number'){a.forEach(trace);return;}
    ctx.moveTo(a[0][0]*scale-origin.x,a[0][1]*scale-origin.y);
    for(let i=1;i<a.length;i++) ctx.lineTo(a[i][0]*scale-origin.x,a[i][1]*scale-origin.y);
  }
  function layer(a,fill,line,width){
    ctx.beginPath();trace(a);
    if(fill){ctx.fillStyle=fill;ctx.fill('evenodd');}
    if(line){ctx.strokeStyle=line;ctx.lineWidth=width;ctx.stroke();}
  }
  ctx.lineJoin='round';
  for(const a of region.land)layer(a,'#eeefea','#c1ccca',1);
  layer(region.croatia,'#fffdf5','#90a69d',1.45);
  if(z<11){
    layer(region.roads,null,'#dfdcd0',.7);
    layer(region.rivers,null,'#aad4e4',1);

  }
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
function labels(ctx,z){
  const size=map.getSize(), occupied=[];
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
  function label(name,x,y,font,ink,outline,pad=3){
    ctx.font=font;
    const w=ctx.measureText(name).width/2+pad;
    if(x<w||y<12||x>size.x-w||y>size.y-12)return;
    const nearby=hit.filter(p=>Math.abs(p.x-x)<w*2+55 && Math.abs(p.y-y)<52);
    const candidates=[[0,0],[0,-11],[0,11],[-16,0],[16,0],[-w,0],[w,0],[-22,-15],[22,-15],[-22,15],[22,15],[0,-22],[0,22],[-43,-10],[-42,12],[42,-9],[43,11],[-49,0],[49,0],[-38,-21],[-38,23]];
    let best=Infinity,at;
    for(const [u,v] of candidates){
      const X=x+u,Y=y+v;
      if(X<w||X>size.x-w||Y<12||Y>size.y-12)continue;
      if(occupied.some(([a,b,c])=>Math.abs(X-a)<w+c && Math.abs(Y-b)<17))continue;
      const penalty=nearby.filter(p=>Math.abs(p.x-X)<w+p.r && Math.abs(p.y-Y)<7+p.r).length;
      const score=penalty*30+Math.hypot(u,v);
      if(score<best){at=[X,Y];best=score}
      if(!score)break;
    }
    if(!at||best>100&&font.includes('11px'))return;
    [x,y]=at;
    if(outline){ctx.lineWidth=3.5;ctx.strokeStyle=outline;ctx.strokeText(name,x,y);}
    ctx.fillStyle=ink;ctx.fillText(name,x,y);occupied.push([x,y,w]);
  }
  for(const [name,lat,lon,min,dx,dy,other] of places){
    if(z<min)continue;
    const p=map.latLngToContainerPoint([lat,lon]);
    label(t(name),p.x+dx,p.y+dy,(other?'550 ': '800 ')+(name==='Zagreb'?16:min===5?13:11)+'px Manrope',
      other?'#899896':'#354c50',other?'#eeefea':'#fffffff2');
  }
  for(const [name,lat,lon] of countries){
    const p=map.latLngToContainerPoint([lat,lon]);
    if(p.x<48||p.x>size.x-48||p.y<10||p.y>size.y-10)continue;
    ctx.save();ctx.translate(p.x,p.y);
    const sea=name==='ADRIATIC SEA';
    if(sea)ctx.rotate(.55);
    ctx.font='750 '+(sea?12:10)+'px Manrope';ctx.letterSpacing=sea?'4px':'2px';
    ctx.fillStyle=sea?'#709faa':'#98a49f';
    if(!occupied.some(([x,y,w])=>Math.abs(x-p.x)<60+w&&Math.abs(y-p.y)<17))
      ctx.fillText(t(name),0,0);
    ctx.restore();
  }
}
function draw(){
  const z=map.getZoom(),bg=context(background),ctx=context(dots),size=map.getSize();
  geography(bg,z);
  boundaryLayer(ctx,z);

  hit=[];visible=[];
  const scaleByFormat=$('sizes').checked;
  const base=Math.min(5.3,Math.max(1.65,(z-5)*.53+1.35));
  for(const s of matched){
    const {x,y}=map.latLngToContainerPoint(s.pos);
    if(x<0||y<0||x>size.x||y>size.y) continue;
    const r=base*(scaleByFormat?[.79,1.08,1.49][s.size]:1);
    visible.push(s);hit.push({x,y,r,s});
  }
  if(z<9.5)labels(ctx,z);
  // Draw the smallest dots first, so that large formats remain visible in dense cities.
  hit.sort((a,b)=>a.r-b.r);
  for(const {x,y,r,s} of hit){
    ctx.globalAlpha=statsOpen&&s.county!==$('district').value ? 0.23:1;
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
    ctx.lineWidth=z<9?.75:1.35;ctx.strokeStyle='#fff';ctx.fillStyle=s.color;
    ctx.fill();ctx.stroke();
    if(s.format==='Unclassified'||s.extra){
      ctx.beginPath();ctx.arc(x,y,r*.54,0,2*Math.PI);ctx.fillStyle='white';ctx.fill();
    }
    if(s===active){
      ctx.beginPath();ctx.arc(x,y,r+4,0,2*Math.PI);ctx.lineWidth=2;ctx.strokeStyle='#172e32';ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  $('inview').textContent=tr('Na karti · ','')+count(visible.length)+tr('',' in view');
}
function settled(){
  syncStreets();
  draw();
  if(inList)renderList();
}
map.on('moveend',settled);
map.on('move',()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(draw);$('hint').hidden=true});
function fit(){
  if(!matched.length){settled();return;}
  const padding=map.getSize().y<450?[[34,62],[44,28]]:small.matches?[[32,120],[32,110]]:[[76,80],[80,63]];
  map.fitBounds(matched.map(s=>s.pos),{paddingTopLeft:padding[0],paddingBottomRight:padding[1],maxZoom:15,animate:false});
  national=matched.length===groceries.length;
  settled();
}
function nearest(p,max){
  let best=null, dist=max;
  for(const a of hit){
    const d=Math.hypot(p.x-a.x,p.y-a.y);
    if(d<=dist){dist=d;best=a;}
  }
  return best;
}
map.on('mousemove',e=>{
  if(small.matches||e.originalEvent.buttons)return;
  if(statsOpen){
    const county=countyAt(e.containerPoint);
    $('map').style.cursor=county?'pointer':'';
    $('hint').hidden=!county;
    if(county){
      $('hint').textContent=county+' · '+count(groceries.filter(s=>s.county===county).length);
      $('hint').style.left=Math.min(map.getSize().x-105,Math.max(105,e.containerPoint.x))+'px';
      $('hint').style.top=e.containerPoint.y+'px';
    }
    return;
  }
  const a=nearest(e.containerPoint,10);
  const tip=$('hint');
  tip.hidden=!a||!!active;
  $('map').style.cursor=a?'pointer':'';
  if(tip.hidden)return;
  tip.style.left=Math.max(112,Math.min(map.getSize().x-112,a.x))+'px';
  tip.style.top=(a.y<95?a.y+98:a.y)+'px';
  tip.innerHTML='<b>'+esc(t(a.s.title))+'</b>'+esc(a.s.street+', '+a.s.city);
});
map.on('mouseout',()=>$('hint').hidden=true);
function link(url,label,primary=false){
  return '<a rel="noopener noreferrer" target="_blank" class="'+(primary?'primary':'')+'" href="'+esc(url)+'">'+
    esc(t(label))+'<svg><use href="#go"/></svg></a>';
}
function selectStore(s,zoom){
  map.closePopup();
  $('panel').classList.remove('open');
  $('hint').hidden=true;
  if(zoom)map.setView(s.pos,Math.max(15,map.getZoom()),{animate:false});
  active=s;
  const sameSpot=matched.filter(other=>s.pos.equals(other.pos));
  const index=sameSpot.indexOf(s);
  const details=[];
  if(s.operator)details.push(tr('Danas · ','Now · ')+s.operator);
  if(sameSpot.length>1&&!s.branch)details.push('#'+s.code);
  if(s.branch)details.push(s.branch.replace(/^Tisak /,''));
  if(s.format!==s.title&&!s.branch?.toLowerCase().includes(s.format.toLowerCase()))details.push(s.format==='Unclassified'?'Format unknown':s.format);
  if(['Tommy','Studenac','Kaufland'].includes(s.chain))details.push(s.code);
  if(s.format==='Konzum')details.push(tr('Mali','Small'));
  if(s.format==='SPAR')details.push('Supermarket');
  if(s.format==='INTERSPAR')details.push('Hipermarket');
  if(s.opened)details.push(tr('Otvoreno ','Opened ')+s.opened.slice(0,4)+tr('.',''));
  const destination=s.note?.match(/Approximate|shared by different addresses/)?encodeURIComponent(s.street+', '+s.city+', Croatia'):s.lat+','+s.lon;
  const hasFigures=companies.some(company=>company.chain===s.chain);
  const body='<div class="store"><h2><i class="dot" style="color:'+s.color+'"></i>'+esc(t(s.title))+'</h2>'+
    (details.length?'<small>'+esc(details.map(t).join(' · '))+'</small>':'')+
    '<p>'+esc(s.street)+'<br>'+esc(s.city)+'</p><small>'+esc(s.county)+'</small>'+
    (s.note?'<p class="meta note">'+esc(s.note.split(' · ').map(t).join(' · '))+'</p>':'')+
    (s.area?'<p>'+link(s.article,areaText(s.area))+'</p>':'')+
    (s.pickup?'<p class="meta">'+t('POKUPI collection')+'</p>':'')+
    (s.services?.length?'<p class="meta">'+esc(s.services.map(t).join(' · '))+'</p>':'')+
    (s.phone?'<p><a href="tel:'+s.phone.replace(/[^+0-9]/g,'')+'">'+esc(s.phone)+'</a></p>':'')+
    (sameSpot.length>1?'<button class="finLink" id="nextStore">'+tr('Na istoj lokaciji','At this location')+' · '+(index+1)+'/'+sameSpot.length+' →</button><br>':'')+
    (map.getZoom()<14?'<button class="finLink" id="closer">'+tr('Povećaj kartu','Zoom to store')+' ＋</button><br>':'')+
    (hasFigures?'<button class="finLink" id="branchFinance">'+t('2025 company figures')+' <span>→</span></button>':'')+
    '<nav>'+link('https://www.google.com/maps/dir/?api=1&destination='+destination,'Directions',true)+
    link(s.url,s.extra||s.chain in regionalChains?'Source':['Konzum','Tommy','Tisak','iNovine'].includes(s.chain)?'Store locator':'Store page')+'</nav></div>';
  currentPopup=L.popup({offset:[0,-10],autoPanPaddingTopLeft:[14,72],autoPanPaddingBottomRight:[small.matches?14:76,small.matches?95:35]})
    .setLatLng(s.pos).setContent(body).openOn(map);
  const close=currentPopup.getElement().querySelector('.leaflet-popup-close-button');
  close.setAttribute('aria-label',t('Close'));
  close.title=t('Close');
  if($('closer'))$('closer').onclick=()=>selectStore(s,true);
  if($('nextStore'))$('nextStore').onclick=()=>selectStore(sameSpot[(index+1)%sameSpot.length],false);
  if(hasFigures)$('branchFinance').onclick=()=>finance(s.chain);
  draw();
}
map.on('popupclose',()=>{active=null;currentPopup=null;draw()});
map.on('click',e=>{
  if(statsOpen){
    const district=countyAt(e.containerPoint);
    if(district){$('panel').classList.add('open');showCounty(district)}
    return;
  }
  const a=nearest(e.containerPoint,small.matches?17:10);
  if(a)selectStore(a.s,false);
});
$('zoomIn').onclick=()=>map.zoomIn();
$('zoomOut').onclick=()=>map.zoomOut();
$('fitBtn').onclick=fit;

const enabled=new Set(groceryChains);
const chainRows=new Map();
for(const c of chains){
  const group=$(c in optionalChains?'optional':c in regionalChains?'regional':'chains');
  const row=document.createElement('div');
  chainRows.set(c,row);
  row.className='chain';row.style.setProperty('--color',colors[c]);
  row.innerHTML='<label><input type="checkbox" checked>'+c+'</label><button class="only" aria-label="Only '+c+'">Only</button><output></output>';
  row.querySelector('input').onchange=e=>{
    if(c==='METRO')wholesaleAuto=false;
    if(e.target.checked)enabled.add(c);else enabled.delete(c);
    update();
  };
  row.querySelector('button').onclick=()=>{
    if($('format').value==='Wholesale'&&c!=='METRO')$('format').value='';
    wholesaleAuto=false;
    enabled.clear();enabled.add(c);update(true);
  };
  group.append(row);
}
const groups = {
  'Grocery stores': isGrocery,
  'Small stores': s=>s.size===0,
  'Medium stores': s=>s.size===1&&s.format!=='Unclassified',
  'Large stores': s=>s.size===2,
  'Published area': s=>!!s.area,
  'Unclassified': s=>s.format==='Unclassified',
  'Wholesale': s=>s.format==='Wholesale'
};
for(const name of Object.keys(groups))$('format').add(new Option(t(name),name));
for(const name of [...countyNames].sort(collate.compare))$('county').add(new Option(name,name));
$('county').onchange=()=>update(true);
let wholesaleAuto=false;
$('format').onchange=()=>{
  if(wholesaleAuto)enabled.delete('METRO');
  wholesaleAuto=$('format').value==='Wholesale'&&!enabled.has('METRO');
  if(wholesaleAuto){
    enabled.add('METRO');
    $('more').open=true;
  }
  update(true);
};
function update(refit=false,keepView=false){
  map.closePopup();
  const term=normalize($('query').value);
  const tokens=term.split(' ').map(word=>/^\d+$/.test(word)
    ? new RegExp('(?:^|[^0-9])'+word+'(?![0-9])') : word);
  const exactTown=towns.has(term);
  const format=$('format').value;
  const byFormat=groups[format] || (s=>!format||s.format===format);
  const eligible=records.filter(s=>(!s.extra||$('extra').checked)&&
    (!$('county').value||s.county===$('county').value)&&byFormat(s)
    &&(exactTown?s.town===term:tokens.every(token=>typeof token==='string'?s.key.includes(token):token.test(s.key))));
  matched=eligible.filter(s=>enabled.has(s.chain));
  $('optionalCount').textContent=Object.keys(optionalChains).filter(c=>enabled.has(c)).length||'';
  chains.forEach(c=>{
    const row=chainRows.get(c);
    row.querySelector('input').checked=enabled.has(c);
    const only=row.querySelector('button');
    only.textContent=t('Only');
    only.setAttribute('aria-label',t('Only')+' '+c);
    row.querySelector('output').textContent=count(eligible.filter(s=>s.chain===c).length);
  });
  $('show').disabled=!matched.length && !inList && !small.matches;
  $('all').textContent=t(groceryChains.every(c=>enabled.has(c))?'Clear all':'Select all');
  $('empty').hidden=matched.length!==0;
  $('show').querySelector('span').textContent=small.matches?tr('Prikaži kartu · ','Show map · ')+count(matched.length):
    inList?t('Back to filters'):t('List')+' · '+count(matched.length);
  $('show').querySelector('svg').style.display=small.matches||inList?'none':'';
  if(refit)fit();else {
    settled();
    if(!keepView&&!visible.length&&matched.length&&!inList)fit();
  }
}
$('all').onclick=()=>{
  if($('format').value==='Wholesale'){
    if(wholesaleAuto)enabled.delete('METRO');
    wholesaleAuto=false;$('format').value='';
  }
  if(groceryChains.every(c=>enabled.has(c)))enabled.clear();
  else groceryChains.forEach(c=>enabled.add(c));
  update();
};
$('sizes').onchange=()=>{document.querySelector('.legend').classList.toggle('off',!$('sizes').checked);draw()};
$('extra').onchange=()=>update();
$('query').oninput=()=>update(true);
$('query').onkeydown=e=>{
  if(e.key==='Enter'&&matched.length){
    e.target.blur();
    if(matched.length===1)selectStore(matched[0],true);
    else {fit();$('panel').classList.remove('open')}
  }
};
$('reset').onclick=$('clear').onclick=()=>{
  enabled.clear();groceryChains.forEach(c=>enabled.add(c));
  $('more').open=false;wholesaleAuto=false;
  $('query').value=$('county').value=$('format').value='';
  $('extra').checked=$('sizes').checked=$('visibleOnly').checked=true;
  $('sizes').onchange();update(true);
};
function renderList(){
  const rows=$('visibleOnly').checked?visible:matched;
  const box=$('results');
  box.replaceChildren();
  box.scrollTop=0;
  if(!rows.length) box.textContent=t(matched.length?'No matches in view. Zoom out or turn off “In view only”.':'No matches. Try clearing filters.');
  let i=0;
  function batch(){
    const frag=document.createDocumentFragment();
    const end=Math.min(i+80,rows.length);
    for(;i<end;i++){
      const s=rows[i],button=document.createElement('button');
      button.className='result';
      button.innerHTML='<i class="dot" style="color:'+s.color+'"></i><span>'+esc(t(s.title))+' · '+esc(s.city)+
        '<small>'+esc(s.street)+(s.extra?tr(' · Nepotvrđeno',' · Unconfirmed'):'')+'</small></span>';
      button.onclick=()=>selectStore(s,true);
      frag.append(button);
    }
    if(i<rows.length){
      const more=document.createElement('button');
      more.className='result action';more.textContent=t('Show more')+' ('+count(rows.length-i)+')';
      more.onclick=()=>{more.remove();batch()};
      frag.append(more);
    }
    box.append(frag);
  }
  batch();
}
function panel(list){
  statsOpen=false;$('panel').classList.remove('stats');$('countyPanel').hidden=true;
  inList=list;
  $('filters').hidden=list;$('directory').hidden=!list;
  $('panel').classList.add('open');update();
}
$('visibleOnly').onchange=renderList;
$('backBtn').onclick=$('filterBtn').onclick=()=>panel(false);
$('listBtn').onclick=()=>panel(true);
$('show').onclick=()=>{
  if(small.matches){$('dismiss').click();if(!inList)fit()}
  else panel(!inList);
};
document.addEventListener('keydown',e=>{
  if($('about').open||$('finance').open)return;
  if(e.key==='Escape'){
    if(statsOpen){leaveCounties();return}
    if(currentPopup)map.closePopup();
    else if(small.matches)$('dismiss').click();
    else if(inList)panel(false);
  }
  if(e.key==='/'&&document.activeElement!==$('query')){
    e.preventDefault();panel(false);$('query').focus();
  }
});
small.addEventListener('change',()=>{
  if(statsOpen){$('panel').classList.add('open');return}
  $('panel').classList.remove('open');update(true);
});
map.on('resize',()=>{if(national)fit()});
map.on('dragstart zoomstart',()=>{national=false});
update(true);
document.fonts.ready.then(draw);


$('funds').onclick=()=>finance();
for(const name of [...countyNames].sort(collate.compare))$('district').add(new Option(name,name));
function showCounty(name){
  $('hint').hidden=true;
  $('district').value=name;
  const rows=groceries.filter(s=>s.county===name);
  const local=groceryChains.map(c=>[c,rows.filter(s=>s.chain===c).length]).filter(a=>a[1]).sort((a,b)=>b[1]-a[1]);
  const chart=$('stats'),sales=shareView==='sales';
  const bars=sales?shares[name]:local.map(([c,n])=>[c,0,n/rows.length*100,n]);
  chart.innerHTML='<div class="summary"><div><b>'+count(rows.length)+'</b>'+tr('lokacija','locations')+'</div><div><b>'+local.length+
    '</b>'+tr('lanaca','chains')+'</div><div><b>'+rows.filter(s=>s.size===2).length+'</b>'+tr('velikih','large')+'</div></div>'+
    '<div class="tabs"><button class="'+(sales?'chosen':'')+'">'+t('Sales share')+'</button><button class="'+(!sales?'chosen':'')+'">'+t('Store share')+'</button></div>'+
    '<h2>'+t(sales?'Grocery retail · 2025':'Mapped locations · 2026')+'</h2>'+
    '<p>'+(sales?tr('Prvih pet · do gornje granice udjela','Top five · bars show the upper bound'):
      tr('Udio među trgovinama na karti','Share of mapped grocery stores'))+'</p>'+
    (sales?'<div class="axis"><span>0%</span><span>10%</span><span>20%</span><span>30%</span><span>40%</span></div>':'')+
    bars.map(([c,lo,hi,n])=>'<div class="bar"><div class="row"><span>'+esc(c)+(sales?'':' · '+n)+'</span><b>'+
      (sales?lo+'–'+hi:decimal(hi))+'%</b></div><div class="track"><div style="background:'+(colors[c]||'#607586')+
      ';width:'+(hi*(sales?2.5:1))+'%"></div></div></div>').join('')+
    (sales?'<p>'+link(aztn+'#page=12','AZTN · pp. 12–16')+'</p>':'');
  chart.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{shareView=i?'stores':'sales';showCounty(name)});
  $('applyCounty').textContent=tr('Prikaži lokacije · ','Explore stores · ')+count(rows.length);
  $('countyPanel').scrollTop=0;
  syncStreets();draw();
}
function leaveCounties(){
  statsOpen=false;
  $('panel').classList.remove('stats','open');
  $('countyPanel').hidden=true;
  $('hint').hidden=true;
  map.setView(beforeCounty.center,beforeCounty.zoom,{animate:false});
  national=beforeCounty.national;
  update(false,true);
}
$('leaveCounties').onclick=leaveCounties;
$('dismiss').onclick=()=>{if(statsOpen)leaveCounties();else $('panel').classList.remove('open')};
$('district').onchange=()=>showCounty($('district').value);
$('countiesBtn').onclick=()=>{
  if(statsOpen){leaveCounties();return}
  map.closePopup();
  const start=$('county').value||countyAt(map.getSize().divideBy(2))||'Grad Zagreb';
  beforeCounty={center:map.getCenter(),zoom:map.getZoom(),national};
  statsOpen=true;
  $('panel').classList.add('stats','open');
  $('countyPanel').hidden=false;
  matched=groceries;
  $('empty').hidden=true;
  showCounty(start);
  fit();
};
$('applyCounty').onclick=()=>{
  const selected=$('district').value;
  leaveCounties();
  inList=false;$('directory').hidden=true;$('filters').hidden=false;
  $('reset').click();$('county').value=selected;update(true);
};
$('cancelPick').onclick=()=>$('panel').classList.add('open');
$('pickCounty').onclick=()=>$('panel').classList.remove('open');
for(const button of document.querySelectorAll('[data-language]')){
  button.onclick=()=>{
    hr=!hr;
    try{localStorage.setItem('karta-trgovina.lang',tr('hr','en'))}catch{}
    staticCopy();
    translateHeader();
    for(const option of $('format').options)if(option.value)option.textContent=t(option.value);
    const store=active,scroll=$('results').scrollTop;
    if(statsOpen)showCounty($('district').value);
    else update(false,true);
    $('results').scrollTop=scroll;
    if(store)selectStore(store,false);
  };
}

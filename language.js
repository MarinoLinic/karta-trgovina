'use strict';
// A single language preference, shared by all views. Keep address names in Croatian.
let hr = true;
try { hr = localStorage.getItem('karta-trgovina.lang') !== 'en'; } catch {}
const tr = (croatian, english) => hr ? croatian : english;
const decimal = (n, precision=1) => n.toLocaleString(tr('hr-HR','en-US'),{minimumFractionDigits:precision, maximumFractionDigits:precision, useGrouping:false});
const translations = {

  'Grocery Map':'Karta trgovina', 'Croatia':'Hrvatska', 'stores':'lokacija',
  'About the data':'O podacima', 'Close':'Zatvori', 'Close panel':'Zatvori ploču',
  'Store explorer':'Pregled trgovina', 'Stores':'Trgovine', '21 counties':'21 županija',
  'View county statistics':'Statistika po županijama', 'Explore stores':'Prikaži trgovine',
  'Search stores':'Pretraži trgovine', 'Town, street or store':'Mjesto, ulica ili trgovina',
  'County':'Županija', 'All counties':'Sve županije', 'Store format':'Format trgovine',
  'All formats':'Svi formati', 'Chains':'Trgovački lanci', 'Chains & filters':'Lanci i filtri',
  'Clear all':'Ukloni sve', 'Select all':'Odaberi sve', 'All':'Svi',
  'Size dots by format':'Veličina točaka prema formatu', 'Small':'Male', 'Medium':'Srednje', 'Large':'Velike',
  'Include unconfirmed':'Uključi nepotvrđene lokacije', 'Filters':'Filtri', 'In view only':'Samo na karti',
  'Reset':'Poništi', 'Reset filters':'Poništi filtre', 'Counties':'Županije', '2025 financials':'Financije 2025.',
  'List':'Popis', 'Interactive grocery map of Croatia':'Interaktivna karta trgovina u Hrvatskoj',
  'No matches':'Nema rezultata', 'Zoom in':'Povećaj', 'Zoom out':'Smanji', 'Fit matching stores':'Prikaži sve rezultate',
  'Close financials':'Zatvori financije', 'Only':'Samo', 'Back to filters':'Natrag na filtre',
  'Tap a county · Cancel':'Dodirni županiju · Odustani', 'Pick on map':'Odaberi na karti', 'Show more':'Prikaži više', 'No matches. Try clearing filters.':'Nema rezultata. Poništite filtre.',
  'No matches in view. Zoom out or turn off “In view only”.':'U ovom prikazu nema rezultata. Smanjite kartu ili isključite „Samo na karti”.',
  'Street map unavailable · Natural Earth':'Karta ulica nije dostupna · Natural Earth',
  'Loading street map…':'Učitavanje ulica…', 'View':'Prikaži', 'View on Google Maps':'Prikaži na Google kartama',
  'Directions':'Upute', 'Source':'Izvor',
  'Store locator':'Lokator', 'Store page':'O trgovini', '2025 company figures':'Financije tvrtke 2025.',
  'POKUPI collection':'Usluga POKUPI', 'Source of coordinates':'Izvor koordinata',
  'Grocery stores':'Prehrambene trgovine', 'Small stores':'Male trgovine',
  'Medium stores':'Srednje trgovine', 'Large stores':'Velike trgovine', 'Published area':'Poznata površina',
  'Discount store':'Diskont', 'Shop':'Prodavaonica','Wholesale':'Veleprodaja','Unclassified':'Nepoznat format',
  'Format unknown':'Nepoznat format',
  'Approximate town position':'Približna lokacija u naselju', 'Approximate beach position':'Približna lokacija na plaži',
  'Approximate campsite position':'Približna lokacija u kampu',
  'Price list only · opening status unconfirmed':'Samo u cjeniku · rad trgovine nije potvrđen',

  'DGU address point':'Adresa prema DGU-u',
  'Approximate location from the Ultra gros store locator.':'Približna lokacija prema Ultra grosu',
  'Approximate street position':'Približna lokacija u ulici',
  'Coordinates supplied by Njuškalo':'Koordinate iz izvora Njuškalo',
  'Seasonal branch':'Sezonska trgovina',
  'Retailer directories disagree on the branch address':'Adrese u popisima trgovca razlikuju se',
  'Coordinates supplied by NajCijena':'Koordinate iz izvora NajCijena',
  'DGU address point corrects a duplicate locator pin':'Koordinate prema DGU-u',
  'Locator and price-list street numbers differ':'Kućni broj u cjeniku razlikuje se od onoga u lokatoru',
  'Source pin shared by different addresses':'Iste koordinate za više adresa',
  'Retailer lists this branch as closed or seasonal':'Zatvoreno ili sezonski rad',
  'Price list only, opening status unconfirmed':'Samo u cjeniku · rad trgovine nije potvrđen',
  'Retail and price lists only, opening status unconfirmed':'Rad trgovine nije potvrđen',
  'Price list only':'Samo u cjeniku','opening status unconfirmed':'rad trgovine nije potvrđen',
  'Retailer':'Trgovac', 'Revenue':'Prihodi', 'Net result':'Neto rezultat', 'Net margin':'Neto marža',
  'Rev. / store':'Prihod po lokaciji', 'Loss':'Gubitak', 'Sales share':'Udio u prometu', 'Store share':'Udio lokacija',
  'Grocery retail · 2025':'Trgovina na malo · 2025.', 'Mapped locations · 2026':'Lokacije na karti · 2026.',
  'AZTN · pp. 12–16':'AZTN · str. 12–16',
  'HUNGARY':'MAĐARSKA','SERBIA':'SRBIJA','SLOVENIA':'SLOVENIJA','BOSNIA AND':'BOSNA I','HERZEGOVINA':'HERCEGOVINA',
  'ITALY':'ITALIJA','MONTENEGRO':'CRNA GORA','ADRIATIC SEA':'JADRANSKO MORE','Trieste':'Trst',
  'Regional chains':'Regionalni lanci', 'Excluded from statistics':'Izvan statistike',
  'Dot size indicates store format. Lighter solid dots mark unconfirmed locations.':'Veličina točke označava format trgovine. Svjetlije točke označavaju nepotvrđene lokacije.',
  'Grocery statistics exclude METRO, Tisak and iNovine.':'Statistika ne obuhvaća METRO, Tisak i iNovine.',
  'Sources and methodology':'Izvori i metodologija','Report a correction':'Prijavi pogrešku',
  '© EuroGeographics for the administrative boundaries':'© EuroGeographics za administrativne granice',
  'FINA · Annual change vs. 2024':'FINA · Promjena u odnosu na 2024.',
  'Revenue per store = company revenue ÷ 2025 store count.':'Prihod po lokaciji = prihodi tvrtke ÷ broj trgovina 2025.',
  'AZTN · Store counts':'AZTN · Broj trgovina'
};
const english = {'Mesnica':'Butcher', 'Ribarnica':'Fish counter', 'Gastro':'Prepared food',
  'Naruči & pokupi':'Click & collect', 'Plaćanje računa':'Bill payment',
  'Preuzimanje paketa':'Parcel pickup', 'E-Punionica':'EV charging', 'Hipermarket':'Hypermarket',
  'Tommy Hipermarket':'Tommy Hypermarket'};
const t = s => (hr ? translations[s] : english[s]) ?? s;
function areaText(area){
  if(!hr)return area;
  return area.replace(/(\d),(\d{3})/,'$1.$2').replace('Over ','Više od ').replace('sales floor','prodajne površine')
    .replace('store area','površine trgovine').replace('total area','ukupne površine').replace('leased premises','u zakupu');
}

// Bind the static copy before dynamic content and map controls are added.
const bindings=[];
const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
while(walker.nextNode()){
  const node=walker.currentNode, raw=node.data, key=raw.trim();
  if(Object.hasOwn(translations,key))bindings.push(()=>node.data=raw.replace(key,t(key)));
}
for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')){
  for(const name of ['title','aria-label','placeholder']){
    const value=el.getAttribute(name);
    if(value)bindings.push(()=>el.setAttribute(name,t(value)));
  }
}
function staticCopy(){
  document.documentElement.lang=tr('hr','en');
  document.title=tr('Karta trgovina · Hrvatska','Grocery Map · Croatia');
  for(const apply of bindings)apply();
  for(const button of document.querySelectorAll('[data-language]')){
    button.textContent=tr('EN','HR');
    button.title=tr('Switch to English','Prikaži na hrvatskom');
    button.setAttribute('aria-label',button.title);
  }
}
staticCopy();

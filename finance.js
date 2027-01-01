// FINA Info.BIZ 2025, Croatia. Amounts in € millions, changes in percent.
// Chain, revenue, YoY, net profit, profit YoY, 2025 grocery outlets, company filing summary.
const websites={
 Konzum:'https://www.konzum.hr/', Kaufland:'https://www.kaufland.hr/', Lidl:'https://www.lidl.hr/',
 Plodine:'https://www.plodine.hr/', SPAR:'https://www.spar.hr/', Studenac:'https://www.studenac.hr/',
 Tommy:'https://www.tommy.hr/', Eurospin:'https://www.eurospin.hr/',
 'Trgocentar Zabok':'https://trgocentar.com/', NewMip:'https://new.mip.hr/',
 'Gavranović':'https://gavranovic.hr/', 'Jadranka trgovina':'https://jadranka-trgovina.com/',
 Robin:'https://www.robin.hr/',
 'PPK Bjelovar':'https://ultragros.hr/clanice/ppk-bjelovar/',
 'Slavonija Bošković':'https://slavonija-boskovic.hr/', KTC:'https://www.ktc.hr/',
 NTL:'https://ntl.hr/', 'Trgovina Krk':'https://trgovina-krk.hr/',
 Ribola:'https://ribola.hr/', Boso:'https://www.boso.hr/'
};
const companies=[
 ['Konzum',1940,-4.66,85.37,67.03,630,'https://infobiz.fina.hr/tvrtka/konzum-plus-d-o-o/OIB-62226620908'],
 ['Kaufland',898.26,12.07,27.41,38.63,52,'https://infobiz.fina.hr/tvrtka/kaufland-hrvatska-k-d/OIB-47432874968'],
 ['Lidl',1440,9.93,72.73,13.75,113,'https://infobiz.fina.hr/subjekt/lidl-hrvatska-d-o-o-k-d/OIB-66089976432'],
 ['Plodine',1060,7.14,7.95,-62.65,150,'https://infobiz.fina.hr/tvrtka/plodine-d-d/OIB-92510683607'],
 ['SPAR',1160,6.8,-6.18,'Loss',146,'https://infobiz.fina.hr/tvrtka/spar-hrvatska-d-o-o/OIB-46108893754'],
 ['Studenac',854.41,12.67,-30.56,'Loss',1487,'https://infobiz.fina.hr/tvrtka/studenac-d-o-o/OIB-02023029348'],
 ['Tommy',726.31,11.98,25.65,-0.27,227,'https://infobiz.fina.hr/tvrtka/tommy-d-d/OIB-00278260010'],
 ['Eurospin',151.36,18.8,-6.20,'Loss',37,'https://infobiz.fina.hr/tvrtka/eurospin-hrvatska-d-o-o/OIB-62357811032'],
 // Revenue YoY from the exact filing totals reproduced at https://www.companywall.hr/tvrtka/trgocentar-doo/MMxjqFYD
 ['Trgocentar Zabok',70.48,1.50,0.383669,-36.03,null,'https://infobiz.fina.hr/tvrtka/trgocentar-d-o-o/OIB-84210581427'],
 // The 2025 NewMip filing covers the company before its June 2026 merger into Trgovina Krk.
 ['NewMip',135.30,-4.24,2.85,-28.99,null,'https://infobiz.fina.hr/tvrtka/newmip-d-o-o/OIB-22916544397'],
 // Revenue YoY from the exact filing totals reproduced at https://www.companywall.hr/tvrtka/gavranovic-doo/MMxs2A90
 ['Gavranović',79.52,1.15,4.79,-25.22,null,'https://infobiz.fina.hr/tvrtka/gavranovic-d-o-o/OIB-62423481209'],
 ['Jadranka trgovina',38.62,6.71,0.172530,-76.29,null,'https://infobiz.fina.hr/tvrtka/jadranka-trgovina-d-o-o/OIB-02198337590'],
 ['Robin',36.16,10.27,0.283461,35.30,null,'https://infobiz.fina.hr/subjekt/robin-d-o-o/OIB-50691424765'],
 ['PPK Bjelovar',34.79,6.27,0.693810,-39.75,null,'https://infobiz.fina.hr/tvrtka/ppk-bjelovar-d-d/OIB-37828020359'],
 ['Slavonija Bošković',45.49,14.15,1.93,1.39,null,'https://infobiz.fina.hr/subjekt/slavonija-boskovic-d-o-o/OIB-70158661792'],
 // The AZTN 2025 study (p. 12) gives these company-level grocery outlet counts.
 ['KTC',328.76,7.07,10.09,11.30,30,'https://infobiz.fina.hr/tvrtka/ktc-d-d/OIB-95970838122'],
 ['NTL',254.53,6.86,3.31,257.34,351,'https://infobiz.fina.hr/tvrtka/narodni-trgovacki-lanac-d-o-o/OIB-78344221376'],
 ['Trgovina Krk',193.68,5.38,0.507770,-89.12,384,'https://infobiz.fina.hr/subjekt/trgovina-krk-d-d/OIB-66548420466'],
 ['Ribola',127.10,8.37,5.92,-23.66,null,'https://infobiz.fina.hr/subjekt/ribola-d-o-o/OIB-61395607720'],
 ['Boso',182.07,8.68,5.79,-3.06,null,'https://infobiz.fina.hr/subjekt/boso-d-o-o/OIB-91958721295']
].map(([chain,revenue,growth,profit,change,stores,source])=>({
 chain,revenue,growth,profit,change,stores,source,website:websites[chain],
 margin:revenue>0&&profit!=null?100*profit/revenue:null,
 per:stores>0&&revenue!=null?revenue/stores:null
}));
const aztn='https://www.aztn.hr/ea/wp-content/uploads/2026/09/Prikaz-stanja-trgovina-na-malo-RH-2025-1.pdf';
const euros=n=>{
  if(n==null)return '—';
  const big=Math.abs(n)>=1000;
  const amount=decimal(Math.abs(n)/(big?1000:1),2);
  return (n<0?'−':'')+tr(amount+(big?' mlrd. €':' mil. €'),'€'+amount+(big?'B':'M'));
};
const pct=n=>n==null?'—':typeof n==='number'?(n>0?'+':'')+decimal(n)+'%':t(n);
let sortKey='revenue',direction=-1,focusChain='';
function renderFinance(){
  const columns={chain:'Retailer',revenue:'Revenue',profit:'Net result',margin:'Net margin',stores:'Stores',per:'Rev. / store'};
  const data=companies.slice().sort((a,b)=>{
    if(a[sortKey]==null||b[sortKey]==null)return (a[sortKey]==null)-(b[sortKey]==null);
    return direction*(sortKey==='chain'?collate.compare(a.chain,b.chain):a[sortKey]-b[sortKey]);
  });
  const result=$('figures');
  result.innerHTML='<thead><tr>'+Object.entries(columns).map(([k,v])=>'<th><button data-sort="'+k+'">'+t(v)+
    (sortKey===k?(direction===1?' ↑':' ↓'):'')+'</button></th>').join('')+'</tr></thead><tbody>'+
    data.map(d=>'<tr class="'+(focusChain===d.chain?'marked':'')+'"><th><i class="dot" style="color:'+colors[d.chain]+'"></i>'+
      '<a rel="noopener noreferrer" target="_blank" href="'+esc(d.website)+'">'+esc(d.chain)+'</a></th>'+
      '<td data-label="'+t('Revenue')+'">'+euros(d.revenue)+'<small>'+pct(d.growth)+'</small></td>'+
      '<td data-label="'+t('Net result')+'">'+euros(d.profit)+'<small>'+pct(d.change)+'</small></td>'+
      '<td data-label="'+t('Net margin')+'" class="'+(d.margin==null?'':d.margin<0?'negative':'positive')+'">'+(d.margin==null?'—':decimal(d.margin)+'%')+'</td>'+
      '<td data-label="'+t('Stores')+'">'+(d.stores?count(d.stores):'—')+'</td>'+
      '<td data-label="'+t('Rev. / store')+'">'+euros(d.per)+'</td></tr>').join('')+'</tbody>';
  result.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const k=b.dataset.sort;
    direction=k===sortKey?-direction:k==='chain'?1:-1;sortKey=k;renderFinance();
  });
  const lidl=companies.find(c=>c.chain==='Lidl');
  const kaufland=companies.find(c=>c.chain==='Kaufland');
  const note=$('schwarzNote');
  if(note&&lidl&&kaufland){
    const rev=lidl.revenue+kaufland.revenue;
    const prof=lidl.profit+kaufland.profit;
    const st=(lidl.stores||0)+(kaufland.stores||0);
    note.textContent=tr(
      'Grupa Schwarz obuhvaća Lidl i Kaufland — zajedno '+euros(rev)+' prihoda, '+euros(prof)+' neto dobiti i '+count(st)+' trgovina u 2025.',
      'Schwarz Group comprises Lidl and Kaufland — combined '+euros(rev)+' revenue, '+euros(prof)+' net profit and '+count(st)+' stores in 2025.'
    );
  }
}
function finance(chain=''){
  focusChain=chain;
  renderFinance();
  $('finance').showModal();
  $('finance').scrollTop=0;
  if(chain)$('figures').querySelector('.marked')?.scrollIntoView({block:'center'});
}

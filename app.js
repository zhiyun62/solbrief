'use strict';
/* SolBrief — Solana sector rotation + daily brief.
   Data: CoinGecko public API (categories, markets, trending) + Solana public RPC.
   No keys are embedded. An optional user-supplied CoinGecko demo key is kept
   only in localStorage and sent only to CoinGecko as x-cg-demo-api-key. */

const CG = 'https://api.coingecko.com/api/v3';
const RPCS = ['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com'];
const CACHE_KEY = 'solbrief-cache-v1';
const KEY_KEY = 'solbrief-cg-demo-key';
const CACHE_TTL = 5 * 60 * 1000;
const PALETTE = ['#b34700','#146356','#274690','#8c5e10','#6d3b8a','#0e7c86','#a4133c','#4a6741','#7f4f24','#355070','#bc6c25','#606c38'];

const DEMO = {
  demo: true,
  categories: [
    {id:'solana-ecosystem',name:'Solana Ecosystem',market_cap:9.42e10,market_cap_change_24h:2.4,volume_24h:3.1e9},
    {id:'solana-meme-coins',name:'Solana Meme Coins',market_cap:1.18e10,market_cap_change_24h:6.8,volume_24h:1.9e9},
    {id:'solana-defi',name:'Solana DeFi',market_cap:4.6e9,market_cap_change_24h:1.2,volume_24h:4.2e8},
    {id:'depin',name:'DePIN',market_cap:3.9e9,market_cap_change_24h:-1.6,volume_24h:2.1e8},
    {id:'solana-ai',name:'Solana AI',market_cap:2.7e9,market_cap_change_24h:9.4,volume_24h:6.8e8},
    {id:'liquid-staking-solana',name:'Liquid Staking (Solana)',market_cap:2.2e9,market_cap_change_24h:0.8,volume_24h:9e7},
    {id:'solana-nft',name:'Solana NFT',market_cap:6.4e8,market_cap_change_24h:-3.1,volume_24h:2.8e7},
    {id:'solana-gaming',name:'Solana Gaming',market_cap:5.1e8,market_cap_change_24h:4.2,volume_24h:6.1e7}
  ],
  markets: [
    {symbol:'sol',name:'Solana',current_price:172.4,market_cap:9.1e10,total_volume:3.4e9,price_change_percentage_24h:2.1},
    {symbol:'jup',name:'Jupiter',current_price:0.82,market_cap:2.4e9,total_volume:1.8e8,price_change_percentage_24h:7.9},
    {symbol:'ray',name:'Raydium',current_price:2.31,market_cap:6.2e8,total_volume:9.4e7,price_change_percentage_24h:11.6},
    {symbol:'pyth',name:'Pyth Network',current_price:0.19,market_cap:1.1e9,total_volume:6.2e7,price_change_percentage_24h:-4.8},
    {symbol:'bonk',name:'Bonk',current_price:0.000021,market_cap:1.5e9,total_volume:2.6e8,price_change_percentage_24h:14.2},
    {symbol:'wif',name:'dogwifhat',current_price:1.94,market_cap:1.9e9,total_volume:3.1e8,price_change_percentage_24h:-6.3},
    {symbol:'render',name:'Render',current_price:5.62,market_cap:2.9e9,total_volume:1.4e8,price_change_percentage_24h:5.4},
    {symbol:'hnt',name:'Helium',current_price:4.88,market_cap:8.6e8,total_volume:2.2e7,price_change_percentage_24h:-2.9},
    {symbol:'jto',name:'Jito',current_price:2.14,market_cap:6.7e8,total_volume:4.1e7,price_change_percentage_24h:-8.1},
    {symbol:'orca',name:'Orca',current_price:3.05,market_cap:4.4e8,total_volume:1.9e7,price_change_percentage_24h:-5.6}
  ],
  trending: ['Solana','Jupiter','Bonk','Raydium','Pyth Network','dogwifhat','Render'],
  network: {slot: 312456789, epoch: 724, slotIndex: 210334, slotsInEpoch: 432000, tps: 2840, supply: 5.92e8, circulating: 5.28e8}
};

function fmtUSD(v){ if(v==null||!isFinite(v)) return '—';
  const a=Math.abs(v);
  if(a>=1e12) return '$'+(v/1e12).toFixed(2)+'T';
  if(a>=1e9) return '$'+(v/1e9).toFixed(2)+'B';
  if(a>=1e6) return '$'+(v/1e6).toFixed(1)+'M';
  if(a>=1e3) return '$'+(v/1e3).toFixed(1)+'K';
  return '$'+v.toFixed(2); }
function fmtPct(v){ if(v==null||!isFinite(v)) return '—'; return (v>=0?'+':'')+v.toFixed(1)+'%'; }
function fmtPrice(v){ if(v==null) return '—'; return v>=1?'$'+v.toLocaleString('en-US',{maximumFractionDigits:2}):'$'+v.toPrecision(3); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* Rotation score 0–100: 60% 24h momentum (clamped ±15%), 40% volume intensity
   (volume/market-cap, capped at 30%). Transparent and reproducible. */
function rotationScore(cat){
  const mom = Math.max(-15, Math.min(15, cat.market_cap_change_24h||0));
  const momScore = (mom+15)/30*100;
  const intensity = cat.market_cap>0 ? Math.min(0.30,(cat.volume_24h||0)/cat.market_cap)/0.30*100 : 0;
  return Math.round(0.6*momScore + 0.4*intensity);
}
function signalFor(score, change){
  if(score>=65 && change>0) return 'Rotating in';
  if(score>=50) return 'Warming';
  if(score<=35 && change<0) return 'Rotating out';
  return 'Neutral';
}
function analyseSectors(categories){
  const total = categories.reduce((s,c)=>s+(c.market_cap||0),0) || 1;
  return categories.map(c=>({...c, share:(c.market_cap||0)/total*100,
    score:rotationScore(c), signal:signalFor(rotationScore(c), c.market_cap_change_24h||0)}))
    .sort((a,b)=>b.score-a.score);
}
function movers(markets){
  const pool = markets.filter(m=>(m.market_cap||0)>=1e6 && m.price_change_percentage_24h!=null);
  const sorted = [...pool].sort((a,b)=>b.price_change_percentage_24h-a.price_change_percentage_24h);
  return {gainers:sorted.filter(m=>m.price_change_percentage_24h>0).slice(0,5),
          losers:sorted.filter(m=>m.price_change_percentage_24h<0).slice(-5).reverse()};
}
function headlineFor(sectors, mv){
  if(!sectors.length) return 'Solana market data unavailable right now.';
  const top=sectors[0], bottom=sectors[sectors.length-1];
  const g=mv.gainers[0];
  return `${top.name} leads Solana rotation` + (g?` as ${g.name} jumps ${fmtPct(g.price_change_percentage_24h)}`:'') +
    `; ${bottom.name} lags.`;
}
function buildBrief(d){
  const sectors=analyseSectors(d.categories), mv=movers(d.markets);
  const date=new Date().toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  const totalMcap=d.categories.reduce((s,c)=>s+(c.market_cap||0),0);
  const lines=[];
  lines.push(`# SolBrief — Solana Daily Brief`);
  lines.push(`*${date}${d.demo?' · DEMO DATA (live API unavailable)':''}*`);
  lines.push('');
  lines.push(`**Headline:** ${headlineFor(sectors,mv)}`);
  lines.push('');
  lines.push(`## Sector rotation`);
  sectors.slice(0,6).forEach((s,i)=>lines.push(
    `${i+1}. **${s.name}** — ${fmtUSD(s.market_cap)} (${s.share.toFixed(1)}% share), ${fmtPct(s.market_cap_change_24h)} 24h, rotation score ${s.score}/100 (${s.signal}).`));
  lines.push('');
  lines.push(`Tracked Solana sectors total ${fmtUSD(totalMcap)} in market cap. ` +
    `Money is favouring ${sectors[0].name} (score ${sectors[0].score}) while ${sectors[sectors.length-1].name} ` +
    `sits at ${sectors[sectors.length-1].score} — watch whether that gap narrows or widens tomorrow.`);
  lines.push('');
  lines.push(`## Movers (24h)`);
  lines.push(`Gainers: `+mv.gainers.map(m=>`${m.name} (${m.symbol.toUpperCase()}) ${fmtPct(m.price_change_percentage_24h)}`).join(' · '));
  lines.push(`Losers: `+mv.losers.map(m=>`${m.name} (${m.symbol.toUpperCase()}) ${fmtPct(m.price_change_percentage_24h)}`).join(' · '));
  lines.push('');
  lines.push(`## Attention`);
  lines.push(`Trending searches on CoinGecko: ${d.trending.slice(0,7).join(', ')}.`);
  if(d.network){
    const n=d.network;
    lines.push('');
    lines.push(`## Network`);
    lines.push(`Solana is at slot ${n.slot.toLocaleString('en-US')}, epoch ${n.epoch} ` +
      `(${Math.round(n.slotIndex/n.slotsInEpoch*100)}% through), processing ~${Math.round(n.tps).toLocaleString('en-US')} TPS. ` +
      `Circulating SOL: ${(n.circulating/1e6).toFixed(1)}M of ${(n.supply/1e6).toFixed(1)}M total.`);
  }
  lines.push('');
  lines.push(`---`);
  lines.push(`Market data by CoinGecko API. Network data via Solana public RPC. Generated with SolBrief. Not financial advice.`);
  return lines.join('\n');
}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function cgFetch(path, attempts){
  const tries = attempts || 3;
  let lastErr;
  for(let i=0;i<tries;i++){
    try{
      const headers={}; const key=localStorage.getItem(KEY_KEY);
      if(key) headers['x-cg-demo-api-key']=key;
      const r=await fetch(CG+path,{headers});
      if(r.ok) return r.json();
      lastErr=new Error('CoinGecko '+r.status);
      if(r.status!==429 && r.status<500) throw lastErr;
      if(i<tries-1){
        const ra=parseInt(r.headers.get('retry-after')||'',10);
        await sleep(isFinite(ra)?Math.min(ra,15)*1000:(i===0?2500:6000));
      }
    }catch(e){
      lastErr=e;
      if(i<tries-1 && !/^CoinGecko 4(?!29)/.test(String(e.message))) await sleep(i===0?2500:6000);
      else if(i<tries-1) throw e;
    }
  }
  throw lastErr;
}
async function rpc(method,params){
  let lastErr;
  for(const url of RPCS){
    try{
      const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:params||[]})});
      if(!r.ok) throw new Error('RPC '+r.status);
      const j=await r.json(); if(j.error) throw new Error(j.error.message); return j.result;
    }catch(e){ lastErr=e; }
  }
  throw lastErr;
}
async function fetchNetwork(){
  const [epoch, perf, supply] = await Promise.all([
    rpc('getEpochInfo'), rpc('getRecentPerformanceSamples',[1]), rpc('getSupply')
  ]);
  const sample=perf&&perf[0];
  return {slot:epoch.absoluteSlot, epoch:epoch.epoch, slotIndex:epoch.slotIndex,
    slotsInEpoch:epoch.slotsInEpoch,
    tps: sample? sample.numTransactions/Math.max(1,sample.samplePeriodSecs):0,
    supply:supply.value.total/1e9, circulating:supply.value.circulating/1e9};
}
async function fetchLive(){
  // Solana RPC is independent of CoinGecko: start it now, never let either
  // source's failure drag the other into demo fallback.
  const networkPromise = fetchNetwork().catch(()=>null);
  // Sequential CoinGecko calls with spacing + retry/backoff on 429/5xx:
  // bursting public calls trips rate limits. Core calls first, trending last.
  const cats = await cgFetch('/coins/categories');
  await sleep(1200);
  const markets = await cgFetch('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=100&page=1&price_change_percentage=24h');
  await sleep(1200);
  let trending={coins:[]};
  try{ trending = await cgFetch('/search/trending',2); }catch(e){ /* attention layer optional */ }
  const solCats = cats.filter(c=>/solana|depin/i.test(c.id+' '+c.name) && (c.market_cap||0)>0)
    .sort((a,b)=>b.market_cap-a.market_cap).slice(0,10)
    .map(c=>({id:c.id,name:c.name,market_cap:c.market_cap,
      market_cap_change_24h:c.market_cap_change_24h,volume_24h:c.volume_24h}));
  if(!solCats.length || !markets.length) throw new Error('empty data');
  const network = await networkPromise;
  return {demo:false, categories:solCats, markets,
    trending:(trending.coins||[]).map(c=>c.item&&c.item.name).filter(Boolean),
    network: network || DEMO.network, networkLive: !!network};
}
async function loadData(){
  try{
    const cached=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
    if(cached && Date.now()-cached.at<CACHE_TTL) return {...cached.data, cached:true};
  }catch(e){}
  try{
    const data=await fetchLive();
    try{localStorage.setItem(CACHE_KEY,JSON.stringify({at:Date.now(),data}));}catch(e){}
    return data;
  }catch(e){
    try{
      const cached=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
      if(cached) return {...cached.data, cached:true, stale:true};
    }catch(_){}
    // CoinGecko unavailable: demo market data, but still show live Solana RPC.
    const network = await fetchNetwork().catch(()=>null);
    return network ? {...DEMO, network, networkLive:true} : DEMO;
  }
}

let current=null, briefMd='';
function render(d){
  current=d;
  const badge=document.getElementById('dataBadge');
  badge.textContent = d.demo ? 'Demo data — live API unavailable'
    : d.stale ? 'Cached data (live fetch failed)' : d.cached ? 'Live · CoinGecko (cached)' : 'Live · CoinGecko';
  badge.className='badge '+(d.demo?'badge-demo':'badge-live');
  document.getElementById('updatedAt').textContent='Updated '+new Date().toLocaleTimeString('en-US');
  const sectors=analyseSectors(d.categories), mv=movers(d.markets);
  document.getElementById('headline').textContent=headlineFor(sectors,mv);
  const total=d.categories.reduce((s,c)=>s+(c.market_cap||0),0);
  const vol=d.categories.reduce((s,c)=>s+(c.volume_24h||0),0);
  document.getElementById('ledeText').textContent =
    `Tracked Solana sectors hold ${fmtUSD(total)} of market cap with ${fmtUSD(vol)} traded in 24h. ` +
    `${sectors[0].name} has the strongest rotation score (${sectors[0].score}/100); ` +
    `${sectors[sectors.length-1].name} the weakest (${sectors[sectors.length-1].score}/100).`;
  document.getElementById('kpiRow').innerHTML=[
    ['Tracked sector mcap',fmtUSD(total),sectors.length+' Solana sectors'],
    ['24h sector volume',fmtUSD(vol),'across tracked sectors'],
    ['Rotation leader',sectors[0].name,'score '+sectors[0].score+'/100 · '+fmtPct(sectors[0].market_cap_change_24h)],
    ['Rotation laggard',sectors[sectors.length-1].name,'score '+sectors[sectors.length-1].score+'/100 · '+fmtPct(sectors[sectors.length-1].market_cap_change_24h)]
  ].map(k=>`<div class="kpi"><div class="label">${esc(k[0])}</div><div class="value">${esc(k[1])}</div><div class="sub">${esc(k[2])}</div></div>`).join('');
  document.getElementById('sectorChart').innerHTML=sectors.map((s,i)=>
    `<div title="${esc(s.name)} ${s.share.toFixed(1)}%" style="width:${s.share}%;background:${PALETTE[i%PALETTE.length]}"></div>`).join('');
  document.querySelector('#sectorTable tbody').innerHTML=sectors.map((s,i)=>`<tr>
    <td>${i+1}</td><td><span style="color:${PALETTE[i%PALETTE.length]}">■</span> ${esc(s.name)}</td>
    <td>${fmtUSD(s.market_cap)}</td><td>${s.share.toFixed(1)}%</td>
    <td class="${s.market_cap_change_24h>=0?'up':'down'}">${fmtPct(s.market_cap_change_24h)}</td>
    <td>${fmtUSD(s.volume_24h)}</td><td><b>${s.score}</b>/100</td>
    <td><span class="signal ${s.signal.includes('in')?'up':s.signal.includes('out')?'down':''}">${esc(s.signal)}</span></td></tr>`).join('');
  const moverLi=m=>`<li><span>${esc(m.name)} <span class="sym">${esc(m.symbol)}</span><br><span class="sym">${fmtPrice(m.current_price)} · ${fmtUSD(m.market_cap)}</span></span>
    <span class="${m.price_change_percentage_24h>=0?'up':'down'}">${fmtPct(m.price_change_percentage_24h)}</span></li>`;
  document.getElementById('gainers').innerHTML=mv.gainers.map(moverLi).join('')||'<li class="muted">No gainers in the last 24h.</li>';
  document.getElementById('losers').innerHTML=mv.losers.map(moverLi).join('')||'<li class="muted">No losers in the last 24h.</li>';
  document.getElementById('trendingRow').innerHTML=d.trending.slice(0,10).map((t,i)=>
    `<span class="chip"><b>#${i+1}</b> ${esc(t)}</span>`).join('')||'<span class="muted">No trending data.</span>';
  if(d.network){const n=d.network;
    document.getElementById('networkRow').innerHTML=[
      ['Current slot',n.slot.toLocaleString('en-US'),d.networkLive===false?'demo placeholder':'mainnet-beta · live RPC'],
      ['Epoch',String(n.epoch),Math.round(n.slotIndex/n.slotsInEpoch*100)+'% through'],
      ['Throughput','~'+Math.round(n.tps).toLocaleString('en-US')+' TPS','latest performance sample'],
      ['Circulating SOL',(n.circulating/1e6).toFixed(1)+'M','of '+(n.supply/1e6).toFixed(1)+'M total']
    ].map(k=>`<div class="kpi"><div class="label">${esc(k[0])}</div><div class="value">${esc(k[1])}</div><div class="sub">${esc(k[2])}</div></div>`).join('');
  }
  document.getElementById('genBrief').disabled=false;
}
function mdToHtml(md){
  return md.split('\n').map(line=>{
    const b=esc(line).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*(.+?)\*/g,'<i>$1</i>');
    if(line.startsWith('# ')) return `<h4>${b.slice(2)}</h4>`;
    if(line.startsWith('## ')) return `<h5>${b.slice(3)}</h5>`;
    if(line==='---') return '<hr>';
    if(!line.trim()) return '';
    return `<p>${b}</p>`;
  }).join('');
}
if(typeof document!=='undefined'){
  document.addEventListener('DOMContentLoaded',()=>{
    const keyInput=document.getElementById('apiKey');
    keyInput.value=localStorage.getItem(KEY_KEY)||'';
    document.getElementById('saveKey').addEventListener('click',()=>{
      const v=keyInput.value.trim();
      if(v) localStorage.setItem(KEY_KEY,v); else localStorage.removeItem(KEY_KEY);
      localStorage.removeItem(CACHE_KEY); location.reload();
    });
    document.getElementById('clearKey').addEventListener('click',()=>{
      localStorage.removeItem(KEY_KEY); keyInput.value='';
      localStorage.removeItem(CACHE_KEY); location.reload();
    });
    document.getElementById('genBrief').addEventListener('click',()=>{
      if(!current) return;
      briefMd=buildBrief(current);
      document.getElementById('briefOut').innerHTML=mdToHtml(briefMd);
      document.getElementById('copyBrief').disabled=false;
      document.getElementById('printBrief').disabled=false;
    });
    document.getElementById('copyBrief').addEventListener('click',async()=>{
      const st=document.getElementById('copyStatus');
      try{ await navigator.clipboard.writeText(briefMd); st.textContent='Copied ✓'; }
      catch(e){ st.textContent='Copy failed — select the text manually.'; }
      setTimeout(()=>st.textContent='',3000);
    });
    document.getElementById('printBrief').addEventListener('click',()=>window.print());
    loadData().then(render).catch(()=>render(DEMO));
  });
}
if(typeof module!=='undefined') module.exports={fmtUSD,fmtPct,rotationScore,signalFor,analyseSectors,movers,headlineFor,buildBrief,DEMO};

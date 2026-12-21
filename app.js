// Enhanced SPA with separate custom-locations storage and UI
// (Updated: when at a custom location or targeting a custom destination, the large map shows ONLY
// the previous location and the new destination — no other planets)
const DATA_URL = 'systems.json';
let catalog = null;
let currentSystem = null;
let currentPlanet = null;
let currentCustom = null; // selected custom destination (object from customLocations)
const STORAGE = { LOC: 'nav:loc:v1', CUSTOMS: 'nav:customs_v1', HISTORY: 'nav:history_v1' };

function $(id){ return document.getElementById(id); }

async function loadCatalog(){
  if(window.__CATALOG__){
    catalog = window.__CATALOG__;
    return catalog;
  }
  try{
    const res = await fetch(DATA_URL);
    if(!res.ok) throw new Error('Network response not OK');
    catalog = await res.json();
    return catalog;
  }catch(e){
    if(window.__CATALOG__){
      catalog = window.__CATALOG__;
      return catalog;
    }
    throw e;
  }
}

/* custom locations storage helpers */
function loadCustoms(){ try{ return JSON.parse(localStorage.getItem(STORAGE.CUSTOMS)) || []; }catch(e){ return []; } }
function saveCustoms(list){ localStorage.setItem(STORAGE.CUSTOMS, JSON.stringify(list)); }
function addOrUpdateCustom(c){ const arr = loadCustoms(); const idx = arr.findIndex(x => x.id === c.id); if(idx>=0) arr[idx]=c; else arr.push(c); saveCustoms(arr); renderCustomList(); }
function removeCustomById(id){ let arr = loadCustoms(); arr = arr.filter(x=>x.id !== id); saveCustoms(arr); renderCustomList(); if(currentCustom && currentCustom.id===id) currentCustom=null; }

function saveLocation(loc){ 
  localStorage.setItem(STORAGE.LOC, JSON.stringify(loc)); 
  // Also add to travel history
  addToTravelHistory(loc);
}
function loadLocation(){ try{ return JSON.parse(localStorage.getItem(STORAGE.LOC)); }catch(e){return null} }

/* travel history helpers */
function loadTravelHistory(){ try{ return JSON.parse(localStorage.getItem(STORAGE.HISTORY)) || []; }catch(e){ return []; } }
function saveTravelHistory(list){ localStorage.setItem(STORAGE.HISTORY, JSON.stringify(list)); }
function addToTravelHistory(loc){
  const history = loadTravelHistory();
  const entry = {
    ...loc,
    timestamp: new Date().toISOString()
  };
  // Add to beginning and limit to 10 most recent
  history.unshift(entry);
  // Remove duplicates - keep only the most recent entry for each location
  const unique = [];
  const seen = new Set();
  for(const item of history){
    const key = `${item.system}:${item.planet}`;
    if(!seen.has(key)){
      seen.add(key);
      unique.push(item);
    }
  }
  const limited = unique.slice(0, 10);
  saveTravelHistory(limited);
  renderRecentlyTravelled();
}

function updateOverallStatus(text, progress = null){
  const el = $('overallStatus');
  if(!el) return;
  el.textContent = `Status: ${text}`;
  let bar = document.querySelector('.status-progress');
  if(progress === null){
    if(bar) bar.remove();
    return;
  }
  if(!bar){
    bar = document.createElement('div');
    bar.className = 'status-progress';
    const i = document.createElement('i');
    bar.appendChild(i);
    el.appendChild(bar);
  }
  const inner = document.querySelector('.status-progress > i');
  if(inner) inner.style.width = `${Math.round(progress*100)}%`;
}

function renderSystems(){
  const container = $('systemsList');
  if(!container) return;
  container.innerHTML = '';
  if(!catalog || !catalog.systems) return;
  catalog.systems.forEach(sys=>{
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<div><strong>${sys.name}</strong><div class="small-muted">${sys.star.name}</div></div>
                    <div style="display:flex;gap:8px;align-items:center">
                      <button data-system="${sys.id}" class="btn">Open</button>
                    </div>`;
    container.appendChild(el);
    el.querySelector('button')?.addEventListener('click', ()=> selectSystem(sys.id));
  });
}

function publishNav(){
  window.__navBridge = { system: currentSystem, planet: currentPlanet, custom: currentCustom };
  try { window.dispatchEvent(new CustomEvent('nav:update')); } catch(e) {}
}
function withMode(query){
  const mode = new URLSearchParams(location.search).get('mode');
  if(mode) query.set('mode', mode);
  const s = query.toString();
  return s ? ('?' + s) : location.pathname;
}

function renderPlanets(systemId){
  const sys = catalog.systems.find(s=>s.id===systemId);
  const list = $('planetsList');
  if(!list) return;
  list.innerHTML = '';
  if(!sys) return;
  currentSystem = sys;
  if(currentPlanet && !sys.planets.some(p => p.id === currentPlanet.id)) currentPlanet = null;
  const systemTitle = $('systemTitle');
  if(systemTitle) systemTitle.textContent = sys.name;
  sys.planets.forEach(p=>{
    const el = document.createElement('div');
    el.className = 'item';
    el.innerHTML = `<div><strong>${p.name}</strong><div class="small-muted">${p.type} • ${p.orbitalAU} AU</div></div>
                    <div style="display:flex;gap:8px">
                      <button data-planet="${p.id}" class="btn">View</button>
                    </div>`;
    list.appendChild(el);
    el.querySelector('button')?.addEventListener('click', ()=> selectPlanet(sys.id, p.id));
  });
  // ensure large map shows this system (and any current custom)
  renderMapLarge(sys, currentPlanet, currentCustom);
  publishNav();
}

function renderDetails(sysId, planetId){
  const sys = catalog.systems.find(s=>s.id===sysId);
  const p = sys?.planets.find(pl=>pl.id===planetId);
  const planetName = $('planetName');
  const planetSummary = $('planetSummary');
  const planetType = $('planetType');
  const planetOrbit = $('planetOrbit');
  const planetRadius = $('planetRadius');
  
  if(!p){
    if(planetName) planetName.textContent = '—';
    if(planetSummary) planetSummary.textContent = '';
    return;
  }
  currentSystem = sys; currentPlanet = p;
  currentCustom = null;
  if(planetName) planetName.textContent = p.name;
  if(planetSummary) planetSummary.textContent = p.summary || '';
  if(planetType) planetType.textContent = p.type;
  if(planetOrbit) planetOrbit.textContent = p.orbitalAU + ' AU';
  if(planetRadius) planetRadius.textContent = p.radiusEarth + ' R⊕';
  renderMapLarge(sys, p, null);
  publishNav();
}

/* Selection handlers */
function selectSystem(systemId){
  renderPlanets(systemId);
  const q = new URLSearchParams();
  q.set('system', systemId);
  history.replaceState({}, '', withMode(q));
}

function selectPlanet(systemId, planetId){
  renderDetails(systemId, planetId);
  const q = new URLSearchParams();
  q.set('system', systemId);
  q.set('planet', planetId);
  history.replaceState({}, '', withMode(q));
}

/* Map rendering (shows current-location and destination).
   New behaviour: if either the saved location is a custom OR the current destination is custom,
   we enter "minimal mode" and DO NOT render other planets — only the two markers (origin + dest).
*/
const MAP_W = 1000;
const MAP_H = 480;

function anchors(sys, W, H, sysIndex, renderTwo){
  const n = Math.max((sys && sys.planets && sys.planets.length) || 1, 1);
  const left = renderTwo ? (sysIndex === 0 ? 78 : W * 0.55) : 86;
  const width = renderTwo ? W * 0.36 : (W - left - 46);
  return { n, starX: left, starY: H * 0.50, slot: width / (n + 0.65), width };
}
function bodyXY(sys, index, W, H, sysIndex, renderTwo){
  const a = anchors(sys, W, H, sysIndex, renderTwo);
  return {
    x: a.starX + a.slot * (index + 1),
    y: a.starY + (index % 2 === 0 ? -34 : 40),
    starX: a.starX,
    starY: a.starY
  };
}
function planetVisual(pl){
  const n = (pl.name || '').toLowerCase();
  const t = (pl.type || '').toLowerCase();
  let fill = `hsl(${((pl.index || 1) * 36) % 360}, 52%, 62%)`;
  let ring = false;
  let r = 8;
  if(n.includes('mercury')) { fill = '#b5b1a8'; r = 5.5; }
  else if(n.includes('venus')) { fill = '#e6c27a'; r = 8; }
  else if(n.includes('earth')) { fill = '#3d9ad6'; r = 8.5; }
  else if(n.includes('mars')) { fill = '#c45c3e'; r = 6.5; }
  else if(n.includes('jupiter')) { fill = '#d4a574'; r = 15; }
  else if(n.includes('saturn')) { fill = '#e7d7a8'; r = 13; ring = true; }
  else if(n.includes('uranus')) { fill = '#7ee0d6'; r = 10; ring = true; }
  else if(n.includes('neptune')) { fill = '#4166d6'; r = 10; }
  else if(n.includes('pluto')) { fill = '#cbb6a0'; r = 5; }
  else if(n.includes('carter')) { fill = '#fff1b8'; r = 13; }
  else if(t.includes('gas')) { fill = '#e0b07a'; r = 14; }
  else if(t.includes('ice')) { fill = '#7eb6e6'; r = 11; }
  else if(t.includes('white')) { fill = '#dbe7ff'; r = 7; }
  else if(t.includes('star')) { fill = '#fff6d0'; r = 12; }
  else if(t.includes('station') || t.includes('relay')) { fill = '#9be7c6'; r = 6; }
  else if(t.includes('super')) { fill = '#6fbfa8'; r = 9; }
  else if(t.includes('dwarf')) { fill = '#d2c2ae'; r = 5.5; }
  return { fill, ring, r };
}
function shipMarkup(x, y){
  return `<g id="shipLarge" class="ship" transform="translate(${x},${y})">
      <ellipse cx="-6" cy="10" rx="18" ry="7" fill="rgba(79,209,197,0.45)"></ellipse>
      <image href="images/ob-ship.png" x="-40" y="-28" width="80" height="58" preserveAspectRatio="xMidYMid meet"></image>
    </g>`;
}
function youHere(x, y){
  const labelX = x > 700 ? x - 118 : x + 18;
  const labelY = y - 30;
  return `<g class="you-here-label">
      <rect x="${labelX - 6}" y="${labelY - 14}" rx="6" ry="6" width="108" height="20" fill="rgba(0,0,0,0.55)"></rect>
      <text x="${labelX}" y="${labelY}" fill="#fff4c8" font-size="12" font-weight="700">You are here</text>
    </g>`;
}
function starMarkup(sys, W, H, sysIndex, renderTwo){
  const a = anchors(sys, W, H, sysIndex, renderTwo);
  return `<g data-sys="${sys.id}">
      <circle cx="${a.starX}" cy="${a.starY}" r="16" fill="#ffe7a3" stroke="#fff6d2" stroke-width="2"></circle>
      <circle cx="${a.starX}" cy="${a.starY}" r="7" fill="#fffaf0"></circle>
      <text x="${a.starX}" y="${a.starY - 24}" text-anchor="middle" fill="#e7f6ff" font-size="13" font-weight="700">${escapeHtml(sys.name)}</text>
    </g>`;
}
function planetMarkup(sys, pl, W, H, sysIndex, renderTwo, highlighted){
  const idx = sys.planets.indexOf(pl);
  const pos = bodyXY(sys, idx, W, H, sysIndex, renderTwo);
  const vis = planetVisual(pl);
  const labelY = (idx % 2 === 0) ? (pos.y - vis.r - 8) : (pos.y + vis.r + 14);
  const ring = vis.ring ? `<ellipse cx="${pos.x}" cy="${pos.y}" rx="${vis.r + 11}" ry="${Math.max(3, vis.r * 0.38)}" fill="none" stroke="rgba(255,236,196,0.85)" stroke-width="2" transform="rotate(-18 ${pos.x} ${pos.y})"></ellipse>` : '';
  const stroke = highlighted ? 'stroke="#7ef0df" stroke-width="3"' : 'stroke="rgba(255,255,255,0.25)" stroke-width="1"';
  return `<g class="planet-group" data-id="${pl.id}" data-system="${sys.id}">
      ${ring}
      <circle class="planet ${highlighted ? 'selected-planet' : ''}" data-id="${pl.id}" cx="${pos.x}" cy="${pos.y}" r="${vis.r}" fill="${vis.fill}" ${stroke}></circle>
      <text x="${pos.x}" y="${labelY}" text-anchor="middle" fill="#d5e6f2" font-size="12">${escapeHtml(pl.name)}</text>
    </g>`;
}

function renderMapLarge(destSystem, highlightedPlanet, customDest){
  const svg = $('mapSvgLarge');
  if(!svg) return;
  svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
  svg.innerHTML = '';
  if(!destSystem) return;
  const W = MAP_W, H = MAP_H;
  const loc = loadLocation();
  const savedCustom = (() => {
    if(!loc) return null;
    return loadCustoms().find(c => c.id === loc.planet) || null;
  })();
  const minimalMode = Boolean(savedCustom || customDest);
  const originSystem = savedCustom ? catalog.systems.find(s => s.id === savedCustom.system) : (loc ? catalog.systems.find(s=>s.id===loc.system) : null);
  const destSys = customDest ? catalog.systems.find(s => s.id === customDest.system) : destSystem;
  const twoSystem = originSystem && destSys && originSystem.id !== destSys.id && minimalMode;

  if(minimalMode){
    const systemsToRender = twoSystem ? [originSystem, destSys] : [destSys];
    systemsToRender.forEach((sys, idx) => { svg.innerHTML += starMarkup(sys, W, H, idx, twoSystem); });
    let origin = bodyXY(destSys, 0, W, H, 0, twoSystem);
    origin = { x: anchors(destSys, W, H, 0, twoSystem).starX, y: anchors(destSys, W, H, 0, twoSystem).starY };
    if(savedCustom){
      origin = getCoordsForCustom(originSystem, savedCustom, W, H, 0, twoSystem);
    } else if(loc && loc.planet && originSystem){
      const c = getPlanetCoordsLarge(originSystem, loc.planet, W, H, 0, twoSystem);
      if(c) origin = c;
    }
    let destCoords = null;
    if(customDest){
      destCoords = getCoordsForCustom(destSys, customDest, W, H, twoSystem ? 1 : 0, twoSystem);
    } else if(highlightedPlanet){
      destCoords = getPlanetCoordsLarge(destSys, highlightedPlanet.id, W, H, twoSystem ? 1 : 0, twoSystem);
    }
    svg.innerHTML += shipMarkup(origin.x, origin.y);
    svg.innerHTML += youHere(origin.x, origin.y);
    if(destCoords){
      const name = customDest ? customDest.name : highlightedPlanet.name;
      svg.innerHTML += `<g class="destination-group">
        <circle class="destination" cx="${destCoords.x}" cy="${destCoords.y}" r="10" fill="#ffd27a" stroke="#ffb766" stroke-width="2"></circle>
        <text x="${destCoords.x}" y="${destCoords.y + 24}" text-anchor="middle" fill="#ffe7b0" font-size="13" font-weight="700">${escapeHtml(name)}</text>
      </g>`;
    }
  } else {
    svg.innerHTML += starMarkup(destSystem, W, H, 0, false);
    destSystem.planets.forEach(pl => {
      const highlighted = highlightedPlanet && pl.id === highlightedPlanet.id;
      svg.innerHTML += planetMarkup(destSystem, pl, W, H, 0, false, highlighted);
    });
    let shipPos = { x: anchors(destSystem, W, H, 0, false).starX, y: anchors(destSystem, W, H, 0, false).starY };
    if(loc && loc.system === destSystem.id && loc.planet){
      const coords = getPlanetCoordsLarge(destSystem, loc.planet, W, H, 0, false);
      if(coords) shipPos = coords;
    }
    svg.innerHTML += shipMarkup(shipPos.x, shipPos.y);
    svg.innerHTML += youHere(shipPos.x, shipPos.y);
  }

  svg.querySelectorAll('.planet-group').forEach(g => {
    g.addEventListener('click', () => {
      selectPlanet(g.getAttribute('data-system'), g.getAttribute('data-id'));
    });
  });
}

function clampInsideMap(pt, W, H){
  const minX = Math.max(110, W * 0.20);
  const maxX = Math.min(W - 110, W * 0.78);
  const minY = 110;
  const maxY = H - 110;
  return {
    x: Math.max(minX, Math.min(maxX, pt.x)),
    y: Math.max(minY, Math.min(maxY, pt.y)),
    starX: pt.starX,
    starY: pt.starY
  };
}
function getCoordsForCustom(sys, custom, W = MAP_W, H = MAP_H, sysIndex = 0, renderTwo = false){
  if(!sys) return { x: Math.min(W * 0.5, W - 110), y: H/2 };
  return clampInsideMap(bodyXY(sys, sys.planets.length, W, H, sysIndex, renderTwo), W, H);
}

function getPlanetCoordsLarge(sys, planetId, W = MAP_W, H = MAP_H, sysIndex = 0, renderTwo = false){
  if(!sys) return null;
  const pl = sys.planets.find(p => p.id === planetId);
  if(!pl) return null;
  return bodyXY(sys, sys.planets.indexOf(pl), W, H, sysIndex, renderTwo);
}

function parseDestination(text){
  if(!text) return null;
  const raw = text.trim();
  if(raw.includes('/')){
    const [sysPart, planetPart] = raw.split('/').map(s=>s.trim());
    const sys = catalog.systems.find(s => s.id.toLowerCase() === sysPart.toLowerCase() || s.name.toLowerCase() === sysPart.toLowerCase());
    if(sys){
      const pl = sys.planets.find(p => p.id.toLowerCase() === planetPart.toLowerCase() || p.name.toLowerCase() === planetPart.toLowerCase());
      if(pl) return { system: sys.id, planet: pl.id, planetObj: pl };
      return { system: sys.id, planet: null, planetObj: null };
    }
    return null;
  }
  for(const sys of catalog.systems){
    const p = sys.planets.find(p => p.id.toLowerCase() === raw.toLowerCase());
    if(p){ return { system: sys.id, planet: p.id, planetObj: p }; }
  }
  for(const sys of catalog.systems){
    const p = sys.planets.find(p => p.name.toLowerCase() === raw.toLowerCase());
    if(p){ return { system: sys.id, planet: p.id, planetObj: p }; }
  }
  const sysMatch = catalog.systems.find(s => s.id.toLowerCase() === raw.toLowerCase() || s.name.toLowerCase() === raw.toLowerCase());
  if(sysMatch) return { system: sysMatch.id, planet: null, planetObj: null };
  return null;
}

/* animation helpers (two-stage approach) */
function animateShipSegment(ship, fromX, fromY, toX, toY, duration, opts = {}, onProgress){
  const start = performance.now();
  const warpClass = opts.warpClass || 'warp';
  return new Promise(resolve=>{
    function step(now){
      const t = Math.min(1, (now - start) / duration);
      const eased = easeInOutCubic(t);
      const curX = fromX + (toX - fromX) * eased;
      const curY = fromY + (toY - fromY) * eased;
      ship.setAttribute('transform', `translate(${curX},${curY})`);
      if(onProgress) onProgress(eased);
      if(t < 1) requestAnimationFrame(step);
      else resolve();
    }
    ship.classList.add(warpClass);
    if(opts.flashRoot){
      document.querySelector('.app')?.classList.add('flash');
      setTimeout(()=> document.querySelector('.app')?.classList.remove('flash'), Math.min(400, duration+80));
    }
    requestAnimationFrame(step);
    setTimeout(()=> ship.classList.remove(warpClass), duration + 120);
  });
}

function easeInOutCubic(t){ return t<0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2,3)/2; }

async function animateShipToLarge(targetX, targetY, opts = {}, onProgress){
  const ship = $('shipLarge');
  if(!ship) return;
  const transform = ship.getAttribute('transform') || 'translate(0,0)';
  const m = transform.match(/translate\(([-\d.]+),\s*([-\d.]+)\)/);
  const fromX = m ? parseFloat(m[1]) : 0;
  const fromY = m ? parseFloat(m[2]) : 0;
  const dx = targetX - fromX;
  const dy = targetY - fromY;
  const dist = Math.sqrt(dx*dx + dy*dy) || 1;
  const approachDist = Math.min(140, Math.max(40, dist * 0.28));
  const approachX = targetX - (dx / dist) * approachDist;
  const approachY = targetY - (dy / dist) * approachDist;
  const seg1 = Math.max(200, (opts.duration ?? 1000) * 0.7);
  const seg2 = Math.max(120, (opts.duration ?? 1000) * 0.3);
  await animateShipSegment(ship, fromX, fromY, approachX, approachY, seg1, opts, (p)=> { if(onProgress) onProgress(p*0.85); } );
  await delay(90);
  await animateShipSegment(ship, approachX, approachY, targetX, targetY, seg2, opts, (p)=> { if(onProgress) onProgress(0.85 + p*0.15); } );
}

function delay(ms){ return new Promise(res=>setTimeout(res,ms)); }

/* Travel logic */
async function travelToCurrent(mode = 'regular'){
  if(currentCustom==null && (!currentSystem || !currentPlanet)) return updateOverallStatus('Select or create a destination first');
  updateOverallStatus('Preparing engines…', 0);
  let opts = {};
  if(mode === 'regular'){ opts.duration = 1200; opts.warpClass = 'warp'; }
  else if(mode === 'warp'){ opts.duration = 700; opts.warpClass = 'warp-strong'; }
  else if(mode === 'hyper'){ opts.duration = 260; opts.warpClass = 'warp-strong'; opts.flashRoot = true; }
  await delay(240);
  updateOverallStatus('In transit…', 0.02);

  const loc = loadLocation();
  const savedCustom = loc ? loadCustoms().find(c => c.id === loc.planet) : null;
  const originSystem = savedCustom ? catalog.systems.find(s => s.id === savedCustom.system) : (loc ? catalog.systems.find(s=>s.id===loc.system) : null);
  const destSys = currentCustom ? catalog.systems.find(s=>s.id===currentCustom.system) : currentSystem;
  const twoSystem = originSystem && destSys && originSystem.id !== destSys.id && (savedCustom || currentCustom);

  let target = null;
  if(currentCustom){
    const destIdx = twoSystem ? 1 : 0;
    target = getCoordsForCustom(destSys, currentCustom, 1000, 480, destIdx, twoSystem);
  } else {
    const destIdx = twoSystem ? 1 : 0;
    target = getPlanetCoordsLarge(currentSystem, currentPlanet.id, 1000, 480, destIdx, twoSystem);
  }
  if(!target){ updateOverallStatus('Unable to navigate to target'); return; }

  const destName = currentCustom ? currentCustom.name : (currentPlanet && currentPlanet.name);
  document.getElementById('navViewport')?.scrollIntoView({ behavior:'smooth', block:'start' });
  const fx = (typeof window.playTravelCinematic === 'function') ? window.playTravelCinematic(mode || 'regular', destName || 'destination') : null;
  if(mode === 'warp' || mode === 'hyper'){
    if(fx) await fx;
    opts.duration = mode === 'hyper' ? 2600 : 2900;
    await animateShipToLarge(target.x, target.y, opts, (p)=> updateOverallStatus(`In transit… ${Math.round(p*100)}%`, p));
  } else {
    opts.duration = 1500;
    await Promise.all([
      animateShipToLarge(target.x, target.y, opts, (p)=> updateOverallStatus(`In transit… ${Math.round(p*100)}%`, p)),
      fx || Promise.resolve()
    ]);
  }

  if(currentCustom){
    saveLocation({ system: currentCustom.system, planet: currentCustom.id, name: currentCustom.name, systemName: destSys && destSys.name });
  } else {
    saveLocation({ system: currentSystem.id, planet: currentPlanet.id, name: currentPlanet.name, systemName: currentSystem.name });
  }
  updateOverallStatus('Arrived', 1);
  setTimeout(()=> updateOverallStatus('Idle'), 900);
  renderMapLarge(currentSystem || catalog.systems[0], currentPlanet, currentCustom);
  publishNav();
}

/* Favorites list UI (from pb_favorites) */
function renderFavoritesList(){
  const container = $('favoritesList');
  if(!container) return;
  
  let pbFavorites = [];
  try {
    const raw = localStorage.getItem('pb_favorites') || '[]';
    pbFavorites = JSON.parse(raw);
  } catch(e) {
    pbFavorites = [];
  }
  
  container.innerHTML = '';
  
  if(pbFavorites.length === 0){
    container.innerHTML = '<div class="small-muted" style="padding:8px">No favorites yet. Add favorites from the Mainframe Weather page.</div>';
    return;
  }
  
  // Show most recent favorites first (reverse order, limit to 8)
  pbFavorites.slice().reverse().slice(0,8).forEach(item => {
    const row = document.createElement('div');
    row.className = 'fav-item';
    
    const thumb = document.createElement('div');
    thumb.className = 'fav-thumb';
    if(item.thumbnail){
      const img = document.createElement('img');
      img.src = item.thumbnail;
      img.alt = item.name || (item.planet && item.planet.planetCode) || 'saved';
      thumb.appendChild(img);
    } else {
      thumb.textContent = '🔭';
      thumb.style.fontSize = '18px';
      thumb.style.display = 'flex';
      thumb.style.alignItems = 'center';
      thumb.style.justifyContent = 'center';
      thumb.style.color = 'rgba(191,230,255,0.6)';
    }
    
    const meta = document.createElement('div');
    meta.className = 'fav-meta';
    const title = document.createElement('div');
    title.className = 'fav-title';
    title.textContent = item.name || (item.planet && item.planet.planetCode) || 'Saved Location';
    const sub = document.createElement('div');
    sub.className = 'fav-sub';
    const sys = (item.star && item.star.name) ? item.star.name : (item.planet && item.planet.systemName) || '';
    const pcode = (item.planet && item.planet.planetCode) || '';
    sub.textContent = `${sys} ${pcode}`.trim();
    
    meta.appendChild(title);
    meta.appendChild(sub);
    
    const actions = document.createElement('div');
    actions.className = 'fav-actions';
    
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'primary';
    loadBtn.textContent = 'Load';
    loadBtn.title = 'Load into the custom location input';
    loadBtn.addEventListener('click', () => {
      const input = $('customGotoInput');
      if(!input) return;
      input.value = item.name || (item.planet && item.planet.planetCode) || '';
      input.focus();
    });
    
    actions.appendChild(loadBtn);
    
    row.appendChild(thumb);
    row.appendChild(meta);
    row.appendChild(actions);
    
    container.appendChild(row);
  });
}

/* Recently travelled list UI */
function renderRecentlyTravelled(){
  const container = $('recentlyTravelledList');
  if(!container) return;
  
  const history = loadTravelHistory();
  
  container.innerHTML = '';
  
  if(history.length === 0){
    container.innerHTML = '<div class="small-muted" style="padding:8px">No travel history yet.</div>';
    return;
  }
  
  // Show up to 8 most recent travels
  history.slice(0, 8).forEach(entry => {
    const el = document.createElement('div');
    el.className = 'recent-item';
    
    // Try to find the destination details from catalog
    const sys = catalog.systems.find(s => s.id === entry.system);
    const planet = sys?.planets.find(p => p.id === entry.planet);
    const customs = loadCustoms();
    const custom = customs.find(c => c.id === entry.planet);
    
    const displayName = custom ? custom.name : (planet ? planet.name : entry.planet);
    const systemName = sys ? sys.name : entry.system;
    
    const meta = document.createElement('div');
    meta.className = 'recent-meta';
    
    const name = document.createElement('div');
    name.className = 'recent-name';
    name.textContent = displayName;
    
    const detail = document.createElement('div');
    detail.className = 'recent-detail';
    const timestamp = new Date(entry.timestamp);
    const timeAgo = getTimeAgo(timestamp);
    detail.textContent = `${systemName} • ${timeAgo}`;
    
    meta.appendChild(name);
    meta.appendChild(detail);
    
    const actions = document.createElement('div');
    actions.className = 'recent-actions';
    
    const goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'primary';
    goBtn.textContent = 'Go';
    goBtn.title = 'Travel to this location';
    goBtn.addEventListener('click', async () => {
      if(custom){
        currentCustom = custom;
        currentPlanet = null;
        currentSystem = sys || currentSystem;
        renderMapLarge(currentSystem, null, currentCustom);
        await travelToCurrent($('travelModeSelect')?.value || 'regular');
      } else if(planet){
        renderDetails(entry.system, entry.planet);
        currentCustom = null;
        await travelToCurrent($('travelModeSelect')?.value || 'regular');
      }
    });
    
    actions.appendChild(goBtn);
    
    el.appendChild(meta);
    el.appendChild(actions);
    
    container.appendChild(el);
  });
}

/* Helper function to format time ago */
function getTimeAgo(date){
  const now = new Date();
  const seconds = Math.floor((now - date) / 1000);
  
  if(seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if(minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if(hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if(days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

/* Wrapper function to render both lists */
function renderCustomList(){
  renderFavoritesList();
  renderRecentlyTravelled();
}

/* Creating/updating a custom location (stored separately) */
async function goToTypedDestination(rawInput, useMode = null){
  const raw = (rawInput || '').trim();
  if(!raw) return updateOverallStatus('Type a destination.');
  const parsed = parseDestination(raw);
  if(parsed && parsed.system && parsed.planet){
    renderDetails(parsed.system, parsed.planet);
    currentCustom = null;
    const mode = useMode || ($('travelModeSelect')?.value || 'regular');
    await travelToCurrent(mode);
    return;
  }
  if(parsed && parsed.system && !parsed.planet){
    selectSystem(parsed.system);
    currentCustom = null;
    updateOverallStatus(`Opened system ${parsed.system}`);
    return;
  }

  // create or update a custom location stored separately (won't be added to middle planets)
  const sys = currentSystem || catalog.systems[0];
  if(!sys){ updateOverallStatus('No system available'); return; }
  const existing = loadCustoms().find(c => c.name.toLowerCase() === raw.toLowerCase());
  const id = existing ? existing.id : `custom-${Date.now()}`;
  const maxAU = Math.max(...sys.planets.map(p=>p.orbitalAU));
  const orbital = (maxAU || 1) + 0.6;
  const custom = {
    id,
    name: raw,
    system: sys.id,
    orbitalAU: orbital,
    radiusEarth: 1.2,
    massEarth: 1.0,
    type: 'Waypoint',
    summary: 'Temporary destination saved as custom location'
  };
  addOrUpdateCustom(custom);
  currentCustom = custom;
  currentPlanet = null;
  renderMapLarge(sys, null, currentCustom);
  const mode = useMode || ($('travelModeSelect')?.value || 'regular');
  await travelToCurrent(mode);
}

/* Initialization and event wiring */
function initFromUrl(){
  const params = new URLSearchParams(location.search);
  const system = params.get('system');
  const planet = params.get('planet');
  const customId = params.get('custom');
  if(system){
    renderPlanets(system);
    if(customId){
      const customs = loadCustoms();
      const c = customs.find(x=>x.id===customId);
      if(c){ currentCustom = c; currentPlanet = null; currentSystem = catalog.systems.find(s=>s.id===c.system); renderMapLarge(currentSystem, null, currentCustom); }
    } else if(planet) {
      renderDetails(system, planet);
    } else {
      renderMapLarge(catalog.systems.find(s=>s.id===system), null, null);
    }
  }
}

async function start(){
  await loadCatalog();
  renderSystems();
  renderCustomList();

  // wire events
  $('travelBtn').addEventListener('click', ()=> {
    const mode = $('travelModeSelect')?.value || 'regular';
    travelToCurrent(mode);
  });
  $('customGotoBtn').addEventListener('click', ()=> goToTypedDestination($('customGotoInput')?.value, $('travelModeSelect')?.value));
  $('customGotoInput').addEventListener('keydown', e => { if(e.key === 'Enter') goToTypedDestination($('customGotoInput')?.value, $('travelModeSelect')?.value); });

  // wire solar systems section toggle
  const toggleSolarSystemsBtn = $('toggleSolarSystemsBtn');
  const solarSystemsGrid = $('solarSystemsGrid');
  if(toggleSolarSystemsBtn && solarSystemsGrid){
    toggleSolarSystemsBtn.addEventListener('click', () => {
      const isCollapsed = solarSystemsGrid.style.display === 'none';
      solarSystemsGrid.style.display = isCollapsed ? 'grid' : 'none';
      toggleSolarSystemsBtn.textContent = isCollapsed ? '▼' : '▲';
      toggleSolarSystemsBtn.title = isCollapsed ? 'Collapse solar systems section' : 'Expand solar systems section';
    });
  }

  // restore last location or URL
  const urlParams = new URLSearchParams(location.search);
  const systemParam = urlParams.get('system');
  const planetParam = urlParams.get('planet');
  const customParam = urlParams.get('custom');
  const last = loadLocation();
  if(systemParam){
    renderPlanets(systemParam);
    if(customParam){
      const customs = loadCustoms();
      const c = customs.find(x=>x.id===customParam);
      if(c){ currentCustom = c; currentPlanet = null; currentSystem = catalog.systems.find(s=>s.id===c.system); renderMapLarge(currentSystem, null, currentCustom); }
    } else if(planetParam){
      renderDetails(systemParam, planetParam);
    } else {
      renderMapLarge(catalog.systems.find(s=>s.id===systemParam), null, null);
    }
  } else if(last){
    const customs = loadCustoms();
    const savedCustom = customs.find(c=>c.id === last.planet);
    if(savedCustom){
      currentCustom = savedCustom;
      currentPlanet = null;
      currentSystem = catalog.systems.find(s=>s.id === savedCustom.system);
      renderPlanets(currentSystem.id);
      renderMapLarge(currentSystem, null, currentCustom);
      $('planetName').textContent = savedCustom.name;
      $('planetSummary').textContent = savedCustom.summary || '';
    } else {
      renderPlanets(last.system);
      renderDetails(last.system, last.planet);
    }
  } else {
    const first = catalog.systems[0];
    if(first) selectSystem(first.id);
  }
  updateOverallStatus('Idle');
  publishNav();
  const destParam = urlParams.get('dest');
  if(destParam){
    const input = $('customGotoInput');
    if(input) input.value = destParam;
    await goToTypedDestination(destParam, 'warp');
  }
}

function escapeHtml(str){ return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

start().catch(err=>{
  console.error(err);
  updateOverallStatus('Failed to load catalog: '+err.message);
});
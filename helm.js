const shipImg = new Image();
shipImg.src = 'images/ob-ship.png';

const GEARS = [
  { name: 'Idle Cruise', speed: 90 },
  { name: 'Slow Burn', speed: 150 },
  { name: 'Cruise Drive', speed: 230 },
  { name: 'Full Thrust', speed: 340 },
  { name: 'WARP SPEED', speed: 520 }
];

const canvas = document.getElementById('helmCanvas');
const fx = document.getElementById('travelFx');
const hud = document.getElementById('helmHud');
const readout = document.getElementById('helmReadout');
const inspect = document.getElementById('helmInspect');
if (canvas && fx) {
  const ctx = canvas.getContext('2d');
  const fctx = fx.getContext('2d');
  let mode = new URLSearchParams(location.search).get('mode') === 'helm' ? 'helm' : 'map';
  let gear = 0;
  let soundOn = false;
  let audioCtx = null;
  let osc = null;
  let gain = null;
  const keys = {};
  let camX = 0, camY = 0;
  let posX = 0, posY = 0, velX = 0, velY = 0;
  let last = performance.now();
  let near = null;

  function catalog(){ return window.__CATALOG__; }
  function currentSystem(){
    const bridge = window.__navBridge;
    if (bridge && bridge.system) return bridge.system;
    try {
      const loc = JSON.parse(localStorage.getItem('nav:loc:v1') || 'null');
      const cat = catalog();
      if (loc && cat) return cat.systems.find(s => s.id === loc.system) || cat.systems[0];
    } catch (e) {}
    const cat = catalog();
    return cat && cat.systems[0];
  }
  function landmarks(sys, w, h){
    const cx = w / 2, cy = h / 2;
    return (sys.planets || []).map((pl, i) => {
      const ang = -Math.PI / 2 + (i / Math.max(1, sys.planets.length)) * Math.PI * 2;
      const rad = 180 + i * 90;
      return { pl, x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad * 0.72 };
    });
  }
  function resize(){
    const stage = document.getElementById('navViewport');
    if (!stage) return;
    const r = window.devicePixelRatio || 1;
    [canvas, fx].forEach(c => {
      c.width = Math.max(2, Math.round(stage.clientWidth * r));
      c.height = Math.max(2, Math.round(stage.clientHeight * r));
      c.getContext('2d').setTransform(r, 0, 0, r, 0, 0);
    });
  }
  window.addEventListener('resize', resize);

  function setMode(next){
    mode = next;
    const mapStage = document.getElementById('mapStage');
    canvas.style.display = mode === 'helm' ? 'block' : 'none';
    if (mapStage) mapStage.style.visibility = mode === 'helm' ? 'hidden' : 'visible';
    hud.classList.toggle('on', mode === 'helm');
    document.getElementById('modeMap').classList.toggle('active', mode === 'map');
    document.getElementById('modeHelm').classList.toggle('active', mode === 'helm');
    const url = new URL(location.href);
    if (mode === 'helm') url.searchParams.set('mode', 'helm');
    else url.searchParams.delete('mode');
    history.replaceState({}, '', url.pathname + url.search);
    if (mode === 'helm') placeAtCurrent();
  }
  document.getElementById('modeMap').addEventListener('click', () => setMode('map'));
  document.getElementById('modeHelm').addEventListener('click', () => setMode('helm'));

  function placeAtCurrent(){
    const sys = currentSystem();
    if (!sys) return;
    const marks = landmarks(sys, 2000, 1400);
    let spot = { x: 1000, y: 700 };
    try {
      const loc = JSON.parse(localStorage.getItem('nav:loc:v1') || 'null');
      const hit = marks.find(m => loc && (m.pl.id === loc.planet || m.pl.name === loc.name));
      if (hit) spot = { x: hit.x + 70, y: hit.y + 40 };
    } catch (e) {}
    posX = spot.x; posY = spot.y;
    velX = velY = 0;
  }

  function headingText(vx, vy){
    if (Math.hypot(vx, vy) < 12) return '—';
    const deg = Math.round((Math.atan2(vx, -vy) * 180 / Math.PI + 360) % 360);
    const names = ['N','NE','E','SE','S','SW','W','NW'];
    return deg + '° ' + names[Math.round(deg / 45) % 8];
  }

  function ensureAudio(){
    if (!soundOn) return;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (osc) return;
    osc = audioCtx.createOscillator();
    gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 180;
    gain.gain.value = 0;
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start();
  }
  function setSound(on){
    soundOn = on;
    document.getElementById('helmSound').textContent = soundOn ? 'Sound on' : 'Sound off';
    if (!soundOn && gain) gain.gain.value = 0;
    if (soundOn) ensureAudio();
  }
  document.getElementById('helmSound').addEventListener('click', () => setSound(!soundOn));

  function shiftGear(dir){
    const next = gear + dir;
    if (next < 0 || next >= GEARS.length) return;
    gear = next;
    if (soundOn) {
      ensureAudio();
      const blip = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      blip.type = 'sine';
      blip.frequency.value = dir > 0 ? 280 : 168;
      g.gain.value = 0.05;
      blip.connect(g); g.connect(audioCtx.destination);
      blip.start(); blip.stop(audioCtx.currentTime + 0.12);
    }
  }
  document.getElementById('gearUp').addEventListener('click', () => shiftGear(1));
  document.getElementById('gearDown').addEventListener('click', () => shiftGear(-1));

  document.querySelectorAll('#helmHud .pad button').forEach(btn => {
    const k = btn.getAttribute('data-k');
    const down = ev => { ev.preventDefault(); keys[k] = true; };
    const up = ev => { ev.preventDefault(); keys[k] = false; };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
  });

  window.addEventListener('keydown', e => {
    if (mode !== 'helm') return;
    const k = e.key.toLowerCase();
    if (['arrowup','arrowdown','w','a','s','d'].includes(k) || ['arrowup','arrowdown'].includes(e.key.toLowerCase())) e.preventDefault();
    if (e.repeat && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || k === 'm')) return;
    if (k === 'm') { setSound(!soundOn); return; }
    if (e.key === 'ArrowUp') { shiftGear(1); return; }
    if (e.key === 'ArrowDown') { shiftGear(-1); return; }
    if ('wasd'.includes(k)) keys[k] = true;
  });
  window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

  function colorFor(pl){
    const n = pl.name.toLowerCase();
    if (n.includes('earth')) return '#3d9ad6';
    if (n.includes('mars')) return '#c45c3e';
    if (n.includes('jupiter') || (pl.type || '').includes('Gas')) return '#d4a574';
    if (n.includes('saturn')) return '#e7d7a8';
    if (n.includes('venus')) return '#e6c27a';
    if (n.includes('neptune')) return '#4166d6';
    return '#8eb4d4';
  }

  function loop(now){
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    resize();
    if (mode === 'helm') {
      const speed = GEARS[gear].speed;
      const accel = speed * 1.6;
      if (keys.w) velY -= accel * dt;
      if (keys.s) velY += accel * dt;
      if (keys.a) velX -= accel * dt;
      if (keys.d) velX += accel * dt;
      const thrusting = !!(keys.w || keys.a || keys.s || keys.d);
      const mag = Math.hypot(velX, velY);
      if (mag > speed) { velX = velX / mag * speed; velY = velY / mag * speed; }
      if (!thrusting) {
        velX *= Math.pow(0.15, dt);
        velY *= Math.pow(0.15, dt);
      }
      posX += velX * dt;
      posY += velY * dt;
      camX += (posX - camX) * Math.min(1, dt * 4);
      camY += (posY - camY) * Math.min(1, dt * 4);
      if (soundOn && gain && audioCtx) {
        const moving = Math.hypot(velX, velY) > 15;
        gain.gain.setTargetAtTime(moving ? 0.03 + gear * 0.008 : 0, audioCtx.currentTime, 0.1);
        if (osc) osc.frequency.setTargetAtTime(220 - gear * 28, audioCtx.currentTime, 0.15);
      }
      drawHelm();
    }
    requestAnimationFrame(loop);
  }

  function drawHelm(){
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2 - camX, h / 2 - camY);
    for (let i = 0; i < 80; i++) {
      const sx = ((i * 137) % 2000) - 200;
      const sy = ((i * 89) % 1400) - 200;
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
    const sys = currentSystem();
    near = null;
    if (sys) {
      const marks = landmarks(sys, 2000, 1400);
      ctx.fillStyle = '#ffe7a3';
      ctx.beginPath(); ctx.arc(1000, 700, 28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e7f6ff';
      ctx.font = '14px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sys.name, 1000, 660);
      marks.forEach(m => {
        const ring = /saturn|uranus|halo/i.test(m.pl.name);
        if (ring) {
          ctx.strokeStyle = 'rgba(255,236,196,0.8)';
          ctx.beginPath(); ctx.ellipse(m.x, m.y, 28, 10, -0.4, 0, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = colorFor(m.pl);
        ctx.beginPath(); ctx.arc(m.x, m.y, 10 + Math.min(12, (m.pl.radiusEarth || 1) * 1.2), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#d5e6f2';
        ctx.fillText(m.pl.name, m.x, m.y + 28);
        if (Math.hypot(m.x - posX, m.y - posY) < 90) near = m.pl;
      });
    }
    if (Math.hypot(velX, velY) > 20) {
      ctx.save();
      ctx.translate(posX, posY);
      ctx.rotate(Math.atan2(velY, velX));
      ctx.fillStyle = 'rgba(79,209,197,0.85)';
      ctx.beginPath(); ctx.ellipse(-30, 0, 16 + gear * 3, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(posX, posY);
    ctx.rotate(Math.max(-0.4, Math.min(0.4, velX / 500)));
    if (shipImg.complete && shipImg.naturalWidth) ctx.drawImage(shipImg, -48, -34, 96, 70);
    else { ctx.fillStyle = '#9be7c6'; ctx.fillRect(-20, -12, 40, 24); }
    ctx.restore();
    ctx.restore();

    readout.innerHTML = '<strong style="color:#7ef0df">GEAR ' + (gear + 1) + '</strong> ' + GEARS[gear].name +
      '<br>HDG ' + headingText(velX, velY) + '<br>SPD ' + Math.hypot(velX, velY).toFixed(0);
    const esc = s => String(s || '').replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]));
    const nearId = near && near.id;
    if (nearId && nearId !== inspect.dataset.planet) {
      inspect.dataset.planet = nearId;
      inspect.hidden = false;
      const planet = near;
      inspect.innerHTML = '<strong>' + esc(planet.name) + '</strong><div class="small-muted">' + esc(planet.type || '') + '</div><p style="margin:6px 0">' + esc(planet.summary || '') + '</p><button type="button" id="helmTravel" class="btn">Travel here</button>';
      const btn = document.getElementById('helmTravel');
      if (btn) btn.onclick = () => {
        const input = document.getElementById('customGotoInput');
        const go = document.getElementById('customGotoBtn');
        if (input && go) { input.value = planet.name; go.click(); }
      };
    } else if (!nearId && inspect.dataset.planet) {
      delete inspect.dataset.planet;
      inspect.hidden = true;
      inspect.innerHTML = '';
    }
  }

  window.playTravelCinematic = function(modeName, label){
    resize();
    const w = fx.clientWidth, h = fx.clientHeight;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let actx = null;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = 'triangle';
      const filter = actx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      o.frequency.setValueAtTime(modeName === 'hyper' ? 150 : modeName === 'warp' ? 90 : 180, actx.currentTime);
      o.frequency.linearRampToValueAtTime(modeName === 'regular' ? 140 : 40, actx.currentTime + 1);
      g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.05, actx.currentTime + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (modeName === 'hyper' ? 0.55 : 1.3));
      o.connect(filter); filter.connect(g); g.connect(actx.destination);
      o.start();
      o.stop(actx.currentTime + 1.4);
    } catch (e) {}
    const duration = reduce ? 200 : (modeName === 'hyper' ? 650 : modeName === 'warp' ? 1300 : 1500);
    const start = performance.now();
    return new Promise(resolve => {
      function paint(now){
        const t = Math.min(1, (now - start) / duration);
        fctx.clearRect(0, 0, w, h);
        if (modeName === 'warp') {
          fctx.fillStyle = 'rgba(2,6,12,0.35)';
          fctx.fillRect(0, 0, w, h);
          const cx = w / 2, cy = h / 2;
          for (let i = 0; i < 80; i++) {
            const ang = (i / 80) * Math.PI * 2;
            const r1 = 20 + t * 30;
            const r2 = r1 + 40 + t * 220;
            fctx.strokeStyle = 'rgba(126,240,223,' + (0.15 + Math.random() * 0.25) + ')';
            fctx.beginPath();
            fctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
            fctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
            fctx.stroke();
          }
          fctx.fillStyle = '#e7fff8';
          fctx.font = '700 18px Segoe UI, sans-serif';
          fctx.textAlign = 'center';
          fctx.fillText('WARP — ' + label, cx, cy);
        } else if (modeName === 'hyper') {
          fctx.fillStyle = 'rgba(230,255,250,' + (1 - t) + ')';
          fctx.fillRect(0, 0, w, h);
          fctx.fillStyle = '#042023';
          fctx.font = '800 20px Segoe UI, sans-serif';
          fctx.textAlign = 'center';
          fctx.fillText('HYPERWARP', w / 2, h / 2);
        } else {
          fctx.fillStyle = 'rgba(79,209,197,' + (0.25 * (1 - t)) + ')';
          fctx.fillRect(0, h - 8, w * t, 8);
        }
        if (t < 1) requestAnimationFrame(paint);
        else { fctx.clearRect(0, 0, w, h); resolve(); }
      }
      requestAnimationFrame(paint);
    });
  };

  resize();
  setMode(mode);
  placeAtCurrent();
  requestAnimationFrame(loop);
  window.addEventListener('nav:update', () => { if (mode === 'helm') placeAtCurrent(); });
}

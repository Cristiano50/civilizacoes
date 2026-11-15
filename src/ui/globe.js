// O globo da escolha da civilização (rodada 37; Parte 6 de docs/MULTIJOGADOR.md; data/civilizations.json, data/world.json).
//
// Um globo em canvas, em projeção ortográfica, com os continentes simplificados de data/world.json, os rios das regiões
// das civilizações e um marcador por civilização, na cor da facção dela. Arrastar gira o globo, a roda aproxima, um
// clique num marcador escolhe a civilização: o globo gira até ela e aproxima a região, e o painel ao lado mostra o
// período e a região, as eras em que ela existiu, a história (os textos da facção e as fichas dela), o que muda na
// partida e o pacote de cada era com os nomes da região. Nada aqui muda o jogo: a escolha volta por onPick.

import { el } from './dom.js';
import { civDefs, civList } from '../core/civs.js';

const D2R = Math.PI / 180;
let worldCache = null;

// Projeção ortográfica centrada em (lon0, lat0): x para leste, y para cima, em raios do globo; z > 0 na face visível.
export function project(lon, lat, lon0, lat0) {
  const l = (lon - lon0) * D2R, p = lat * D2R, p0 = lat0 * D2R;
  const cp = Math.cos(p);
  return { x: cp * Math.sin(l), y: Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cp * Math.cos(l), z: Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cp * Math.cos(l) };
}

// O ponto da face visível sob (x, y), em raios do globo (y para cima); null fora do disco.
export function unproject(x, y, lon0, lat0) {
  const rho = Math.hypot(x, y);
  if (rho > 1) return null;
  if (rho < 1e-9) return [lon0, lat0];
  const c = Math.asin(rho), p0 = lat0 * D2R, sc = Math.sin(c), cc = Math.cos(c);
  const lat = Math.asin(cc * Math.sin(p0) + (y * sc * Math.cos(p0)) / rho) / D2R;
  const lon = lon0 + Math.atan2(x * sc, rho * Math.cos(p0) * cc - y * Math.sin(p0) * sc) / D2R;
  return [((lon + 540) % 360) - 180, lat];
}

// O zoom que mostra a região de raio `deg` graus em ~1/3 da menor dimensão do quadro.
export function regionZoom(deg) { return Math.min(8, Math.max(1.6, 0.34 / (0.46 * Math.sin(Math.max(2, deg) * D2R)))); }

export async function loadWorld(base = '') {
  if (!worldCache) worldCache = fetch(base + 'data/world.json').then((r) => { if (!r.ok) throw new Error('world ' + r.status); return r.json(); });
  return worldCache;
}

// O nome de uma unidade, obra ou técnica para a civilização: o da era (data/eras.json, overlay) e, por cima, o do
// bloco regional dela (ch3, ch4 ou jp).
function itemName(data, table, id, block) {
  const def = data[table][id], over = ((data.eras && data.eras.overlay && data.eras.overlay[table]) || {})[id] || {};
  return (block && def[block] && def[block].nameKey) || over.nameKey || def.nameKey;
}

// Abre o globo. opts: { current (civilização marcada), taken (civilizações já escolhidas por outros), onPick(civ),
// title }. Devolve close().
export function openGlobe(app, opts = {}) {
  const data = app.data, t = (k, p) => app.i18n.t(k, p), C = civDefs(data), ids = civList(data);
  const taken = new Set(opts.taken || []);
  const fac = (id) => data.factions[C[id].factions[0]];
  let sel = opts.current && C[opts.current] ? opts.current : ids[0];
  const view = { lon0: C[sel].at[0], lat0: Math.max(-60, Math.min(60, C[sel].at[1])), zoom: 1 };
  let world = null, raf = 0, anim = null, hover = null, closed = false, lastPaint = '';

  const canvas = el('canvas', { class: 'globe-canvas', role: 'img', 'aria-label': t('civ.globeAlt') });
  const side = el('div', { class: 'globe-side' });
  const chips = el('div', { class: 'globe-chips' });
  const btnWorld = el('button', { class: 'btn', onclick: () => goTo(sel, false) }, '🌍 ' + t('civ.world'));
  const btnRegion = el('button', { class: 'btn', onclick: () => goTo(sel, true) }, '🔍 ' + t('civ.region'));
  const close = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey); overlay.remove(); };
  const overlay = el('div', { class: 'globe-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('civ.title') },
    el('div', { class: 'globe-box' },
      el('div', { class: 'globe-head' },
        el('h2', { text: opts.title || t('civ.title') }),
        el('button', { class: 'btn x', 'aria-label': t('civ.close'), onclick: close }, '✕')),
      el('p', { class: 'small', text: t('civ.intro') }),
      el('div', { class: 'globe-main' },
        el('div', { class: 'globe-left' }, canvas, el('div', { class: 'globe-tools' }, btnWorld, btnRegion, el('span', { class: 'small', text: t('civ.dragHint') })), chips),
        side)));
  document.body.append(overlay);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);

  // ---------------------------------------------------------------- desenho
  const size = () => {
    const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, Math.round(r.width)), h = Math.max(200, Math.round(r.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    return { w, h, dpr };
  };
  const radius = (w, h) => 0.46 * Math.min(w, h) * view.zoom;

  function pathOf(ctx, pts, cx, cy, R, closedPath) {
    // Recorte no horizonte: cada trecho que passa para a face de trás sai do disco no ponto em que cruza a borda e volta
    // pelo arco da borda até o ponto em que reaparece, como num globo de verdade.
    const P = pts.map(([lon, lat]) => project(lon, lat, view.lon0, view.lat0)), n = P.length;
    const start = P.findIndex((q) => q.z >= 0);
    if (start < 0) return;
    const at = (x, y) => [cx + x * R, cy - y * R];
    const cross = (a, b) => { const k = a.z / (a.z - b.z), x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, m = Math.hypot(x, y) || 1; return { x: x / m, y: y / m }; };
    let exitAng = null;
    ctx.moveTo(...at(P[start].x, P[start].y));
    for (let s = 1; s <= (closedPath ? n : n - 1); s++) {
      const a = P[(start + s - 1) % n], b = P[(start + s) % n];
      if (a.z >= 0 && b.z >= 0) ctx.lineTo(...at(b.x, b.y));
      else if (a.z >= 0 && b.z < 0) { const c = cross(a, b); ctx.lineTo(...at(c.x, c.y)); exitAng = Math.atan2(c.y, c.x); }
      else if (a.z < 0 && b.z >= 0) {
        const c = cross(b, a), ang = Math.atan2(c.y, c.x);
        if (exitAng !== null) {
          let d = ang - exitAng; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
          ctx.arc(cx, cy, R, -exitAng, -(exitAng + d), d > 0);
        }
        ctx.lineTo(...at(c.x, c.y)); ctx.lineTo(...at(b.x, b.y)); exitAng = null;
      }
    }
    if (closedPath) ctx.closePath();
  }
  function lineOf(ctx, pts, cx, cy, R) {
    // Linhas (rios, paralelos): só os trechos da face visível.
    let pen = false;
    for (const [lon, lat] of pts) {
      const q = project(lon, lat, view.lon0, view.lat0);
      if (q.z <= 0.02) { pen = false; continue; }
      const sx = cx + q.x * R, sy = cy - q.y * R;
      if (pen) ctx.lineTo(sx, sy); else { ctx.moveTo(sx, sy); pen = true; }
    }
  }
  function visibleAny(pts) { for (const [lon, lat] of pts) if (project(lon, lat, view.lon0, view.lat0).z > 0) return true; return false; }

  function draw() {
    if (closed) return;
    const { w, h, dpr } = size(), ctx = canvas.getContext('2d');
    const signature=[w,h,dpr,view.lon0,view.lat0,view.zoom,hover,sel,!!world].join(':');
    if(signature===lastPaint)return;lastPaint=signature;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = radius(w, h);
    // halo
    const halo = ctx.createRadialGradient(cx, cy, R * 0.95, cx, cy, R * 1.12);
    halo.addColorStop(0, 'rgba(200,174,112,0.22)'); halo.addColorStop(1, 'rgba(200,174,112,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, Math.PI * 2); ctx.fill();
    // mar
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const sea = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
    sea.addColorStop(0, '#668d89'); sea.addColorStop(0.7, '#365e63'); sea.addColorStop(1, '#233d49');
    ctx.fillStyle = sea; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    // paralelos e meridianos
    ctx.strokeStyle = 'rgba(220,235,255,0.12)'; ctx.lineWidth = 1;
    const step = view.zoom >= 3 ? 5 : 15;
    ctx.beginPath();
    for (let lat = -90 + step; lat < 90; lat += step) { const pts = []; for (let lon = -180; lon <= 180; lon += 4) pts.push([lon, lat]); lineOf(ctx, pts, cx, cy, R); }
    for (let lon = -180; lon < 180; lon += step) { const pts = []; for (let lat = -88; lat <= 88; lat += 4) pts.push([lon, lat]); lineOf(ctx, pts, cx, cy, R); }
    ctx.stroke();
    if (world) {
      // terra
      for (const poly of world.land) {
        if (!visibleAny(poly.pts)) continue;
        ctx.beginPath(); pathOf(ctx, poly.pts, cx, cy, R, true);
        const land=ctx.createLinearGradient(cx-R,cy-R,cx+R,cy+R);land.addColorStop(0,'#e6d4a4');land.addColorStop(.45,'#b6ad7e');land.addColorStop(1,'#8c875f');
        ctx.fillStyle = poly.id === 'antarctica' || poly.id === 'greenland' ? '#dfe1cd' : land;
        ctx.fill();
        ctx.strokeStyle = 'rgba(239,222,171,.65)';ctx.lineWidth=3;ctx.stroke();
        ctx.strokeStyle = 'rgba(70,62,37,0.65)'; ctx.lineWidth = .8; ctx.stroke();
        ctx.save();ctx.clip();ctx.fillStyle='rgba(80,64,36,.08)';for(let j=0;j<420;j++){const x=((j*7919)%997)/997*w,y=((j*3571)%991)/991*h;ctx.fillRect(x,y,1.2,1.2);}ctx.restore();
      }
      for (const poly of world.lakes) {
        if (!visibleAny(poly.pts)) continue;
        ctx.beginPath(); pathOf(ctx, poly.pts, cx, cy, R, true);
        ctx.fillStyle = '#527d80'; ctx.fill(); ctx.strokeStyle = 'rgba(70,52,28,0.6)'; ctx.stroke();
      }
      ctx.strokeStyle = '#6c9997'; ctx.lineWidth = view.zoom >= 3 ? 2 : 1.2;
      ctx.beginPath(); for (const r of world.rivers) lineOf(ctx, r.pts, cx, cy, R); ctx.stroke();
    }
    // a região da civilização marcada
    const s = C[sel], col = fac(sel).color;
    const ring = []; for (let k = 0; k <= 48; k++) { const a = (k / 48) * Math.PI * 2, r = s.zoom; ring.push([s.at[0] + (r * Math.cos(a)) / Math.max(0.2, Math.cos(s.at[1] * D2R)), s.at[1] + r * Math.sin(a)]); }
    ctx.beginPath(); lineOf(ctx, ring, cx, cy, R);
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
    // sombra da borda
    const shade = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R * 1.02);
    shade.addColorStop(0, 'rgba(255,255,255,0.08)'); shade.addColorStop(0.75, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = shade; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
    // marcadores
    marks = [];
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif'; ctx.textBaseline = 'middle';
    for (const id of ids) {
      const c = C[id], q = project(c.at[0], c.at[1], view.lon0, view.lat0);
      if (q.z <= 0.05) continue;
      let x = cx + q.x * R, y = cy - q.y * R; const anchorX=x,anchorY=y, on = id === sel, isTaken = taken.has(id) && id !== opts.current;
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      for(let attempt=0;attempt<24&&marks.some(m=>Math.hypot(m.x-x,m.y-y)<23);attempt++){const a=attempt*2.4,r=12+attempt*2;x=Math.max(12,Math.min(w-12,anchorX+Math.cos(a)*r));y=Math.max(12,Math.min(h-12,anchorY+Math.sin(a)*r));}
      if(Math.hypot(x-anchorX,y-anchorY)>1){ctx.strokeStyle='rgba(244,225,178,.7)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(anchorX,anchorY);ctx.lineTo(x,y);ctx.stroke();}
      marks.push({ id, x, y });
      ctx.beginPath(); ctx.arc(x, y, on ? 8 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = isTaken ? '#6b6258' : fac(id).color; ctx.fill();
      ctx.lineWidth = on ? 3 : 1.5; ctx.strokeStyle = on ? '#fff3c4' : '#1b140c'; ctx.stroke();
      if (on || id === hover) {
        const label = t(c.nameKey) + (isTaken ? ' · ' + t('civ.taken') : '');
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(20,15,10,0.78)'; ctx.fillRect(Math.min(w-tw-12,x+10), y - 9, tw + 8, 18);
        ctx.fillStyle = on ? '#fff3c4' : '#f3e7cc'; ctx.fillText(label, Math.min(w-tw-8,x+14), y);
      }
    }
  }
  let marks = [];
  const loop = () => {
    if (closed) return;
    if (anim) {
      const k = Math.min(1, (performance.now() - anim.t0) / anim.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      let dl = anim.to.lon0 - anim.from.lon0; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
      view.lon0 = anim.from.lon0 + dl * e; view.lat0 = anim.from.lat0 + (anim.to.lat0 - anim.from.lat0) * e; view.zoom = anim.from.zoom + (anim.to.zoom - anim.from.zoom) * e;
      if (k >= 1) anim = null;
    }
    draw();
    raf = requestAnimationFrame(loop);
  };
  function goTo(id, region) {
    const c = C[id];
    anim = { t0: performance.now(), ms: 750, from: { ...view }, to: { lon0: c.at[0], lat0: Math.max(-60, Math.min(60, c.at[1])), zoom: region ? regionZoom(c.zoom) : 1 } };
  }

  // ---------------------------------------------------------------- toque e mouse
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, lon0: view.lon0, lat0: view.lat0, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        anim = null;
        const R = radius(r.width, r.height);
        view.lon0 = drag.lon0 - (dx / R) / D2R;
        view.lat0 = Math.max(-80, Math.min(80, drag.lat0 + (dy / R) / D2R));
      }
      return;
    }
    const x = e.clientX - r.left, y = e.clientY - r.top, m = marks.find((q) => Math.hypot(q.x - x, q.y - y) <= 12);
    hover = m ? m.id : null;
    canvas.style.cursor = m ? 'pointer' : 'grab';
  });
  canvas.addEventListener('pointerup', (e) => {
    const d = drag; drag = null;
    if (!d || d.moved) return;
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const m = marks.reduce((best, q) => { const dd = Math.hypot(q.x - x, q.y - y); return dd <= 14 && (!best || dd < best.d) ? { id: q.id, d: dd } : best; }, null);
    if (m) select(m.id, true);
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); anim = null; view.zoom = Math.max(1, Math.min(8, view.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); }, { passive: false });

  // ---------------------------------------------------------------- painel
  function select(id, region) {
    sel = id;
    goTo(id, region);
    renderSide();
    for (const b of chips.children) b.classList.toggle('on', b.dataset.civ === id);
  }
  function renderSide() {
    const c = C[sel], f = fac(sel), block = c.block;
    const eraChips = ((data.eras && data.eras.eras) || []).map((e) => {
      const ok = e.n >= c.eras[0] && e.n <= c.eras[1];
      return el('span', { class: 'era-chip ' + (ok ? 'yes' : 'no'), title: t(ok ? 'civ.existed' : 'civ.alternative') }, e.n + ' ' + t(e.nameKey) + (ok ? ' ✓' : ''));
    });
    const rows = ((data.eras && data.eras.eras) || []).map((e) => {
      const first = (tab) => Object.entries((data.eras.items && data.eras.items[tab]) || {}).filter(([id, r]) => r[0] === e.n && data[tab][id] && !(tab === 'techs' && data[tab][id].advancement)).map(([id]) => t(itemName(data, tab, id, block)));
      const units = first('units').filter((x) => x), techs = first('techs').slice(0, 8);
      return el('tr', {}, el('th', { text: e.n + ' ' + t(e.nameKey) }), el('td', { text: [...units, ...techs].join(', ') + (first('techs').length > 8 ? ', …' : '') }));
    });
    const lang = app.i18n.primary || 'pt-BR';
    const hist = (f.historyRefs || []).filter((h) => data.history.entries[h]);
    const isTaken = taken.has(sel) && sel !== opts.current;
    side.replaceChildren(
      el('h3', { text: t(c.nameKey) }),
      el('p', { class: 'small', text: t('civ.factionsOf', { list: c.factions.map((x) => t(data.factions[x].nameKey)).join(', ') }) }),
      el('div', { class: 'era-chips' }, ...eraChips),
      el('dl', { class: 'globe-facts' },
        el('dt', { text: t('fac.period') }), el('dd', { text: f.period }),
        el('dt', { text: t('fac.region') }), el('dd', { text: f.region }),
        el('dt', { text: t('fac.institutions') }), el('dd', { text: t(f.institutionsKey) }),
        el('dt', { text: t('fac.economy') }), el('dd', { text: t(f.economyKey) })),
      el('details', {}, el('summary', { text: t('civ.history') }),
        el('dl', { class: 'globe-facts' },
          el('dt', { text: t('fac.advantages') }), el('dd', { text: t(f.advantagesKey) }),
          el('dt', { text: t('fac.limits') }), el('dd', { text: t(f.limitsKey) }),
          el('dt', { text: t('fac.contacts') }), el('dd', { text: t(f.contactsKey) })),
        ...hist.map((h) => { const e = data.history.entries[h], tx = e[lang] || e['pt-BR']; return el('button', { class: 'btn link', onclick: () => app.panels.open('history', h) }, '📜 ' + (tx ? tx.title : h)); })),
      el('details', {class:'globe-package'},el('summary', { text: t('civ.package') }),el('table', { class: 'globe-pack' }, ...rows)),
      el('p', { class: 'small', text: t('civ.packageNote') }),
      el('p', { class: 'small', text: t('civ.rulesNote') }),
      opts.onPick ? el('div', { class: 'row globe-choice' },
        el('button', { class: 'btn primary' + (isTaken ? ' disabled' : ''), 'aria-disabled': isTaken ? 'true' : null, 'data-civ-pick': sel,
          onclick: () => { if (isTaken) return; opts.onPick(sel); close(); } }, isTaken ? t('civ.taken') : t('civ.choose', { c: c.nameKey }))) : null);
  }
  chips.append(...ids.map((id) => {
    const b = el('button', { class: 'chip civ-chip' + (id === sel ? ' on' : ''), 'data-civ': id, onclick: () => select(id, true) },
      el('span', { class: 'dot', style: 'background:' + fac(id).color }), t(C[id].nameKey));
    return b;
  }));
  renderSide();
  loadWorld().then((w) => { world = w; }).catch(() => { world = { land: [], lakes: [], rivers: [] }; });
  raf = requestAnimationFrame(loop);
  goTo(sel, false);
  return { close, select: (id) => select(id, true), view, overlay };
}


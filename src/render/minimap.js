import {allied,hostile} from '../core/teams.js';
import {tradeOverview} from './trade-readability.js';
import {currentMission} from '../core/campaign.js';
import { knownFords } from './readability.js';
import { floodSoon } from '../core/seasons.js';
import { drawSpaceMinimap } from './space-overlay.js';
// Minimapa isométrico (mesma orientação da vista principal). Clique move a
// câmera; botão direito envia ordem de movimento (via callback de entrada).
// Coordenadas lógicas em px de tela; o canvas tem a resolução física da tela.

import { TERRAIN } from '../core/constants.js';
import { entitySize } from '../core/state.js';
import { isVisibleTo } from '../core/systems.js';

// Era 10 (rodada 44): a unidade de outro dono no tile que se vê; o submarino inimigo (stealth em data/units.json) só quando
// detectado (core/systems.js, isVisibleTo). Só leitura.
function unitSeen(g, pid, e) {
  const m = g.s.map;
  if (g.s.players[pid].visible[Math.floor(e.y) * m.w + Math.floor(e.x)] !== 1) return false;
  return !g.data.units[e.type]?.stealth || isVisibleTo(g, pid, e);
}

const RAIL_RGB = [72, 68, 62];   // capítulo 5: trilho no minimapa
const RGB = {
  [TERRAIN.PLAIN]: [134, 160, 82], [TERRAIN.WATER]: [63, 120, 168], [TERRAIN.FORD]: [127, 165, 160],
  [TERRAIN.MARSH]: [93, 122, 88], [TERRAIN.STEPPE]: [203, 183, 132], [TERRAIN.DESERT]: [226, 200, 150],
  [TERRAIN.ROCK]: [112, 100, 86],   // relevo (rodada 31): a crista de rocha
};
const HILL_RGB = [177, 151, 102];     // a colina puxa o chão para o ocre claro do alto

const hexRGB = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Sinais (rodada 26): ataque, inimigos à vista, obra pronta e cidade tomada, perdida ou em revolta. Cada
// um pulsa alguns segundos e some; dois do mesmo tipo perto um do outro viram um só; no máximo dez ao
// mesmo tempo. A lista dos últimos avisos serve à tecla do último aviso.
export const PING = {
  attack: { color: '#ff4b3e', life: 7000, rings: 3, period: 900 },
  sighted: { color: '#ffae3d', life: 6000, rings: 2, period: 1200 },
  built: { color: '#86e08f', life: 2600, rings: 1, period: 2600 },
  city: { color: '#ffd76a', life: 8000, rings: 2, period: 1400 },
};
const WAR_PINGS = new Set(['attack', 'sighted']);

export class Minimap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buf = document.createElement('canvas');
    this.lastBuild = 0;
    this.w = canvas.width;
    this.h = canvas.height;
    this.dpr = 1;
    this.pings = [];     // sinais em vigor { kind, x, y, t0 }
    this.alerts = [];    // últimos avisos, do mais novo ao mais velho { kind, x, y, t }
    this.mode = 'all';   // configuração: all, attacks (só ataque e inimigos à vista) ou off
  }

  clear() { this.pings = []; this.alerts = []; }

  // Novo sinal em (x, y), em tiles. Um do mesmo tipo a menos de 6 tiles, ainda vivo, só se renova.
  ping(kind, x, y, now = performance.now()) {
    const st = PING[kind];
    if (!st) return;
    const same = this.pings.find((p) => p.kind === kind && Math.hypot(p.x - x, p.y - y) < 6 && now - p.t0 < st.life * 0.6);
    if (same) { same.x = x; same.y = y; same.t0 = now; }
    else { this.pings.push({ kind, x, y, t0: now }); if (this.pings.length > 10) this.pings.shift(); }
    const old = this.alerts.findIndex((a) => a.kind === kind && Math.hypot(a.x - x, a.y - y) < 6);
    if (old >= 0) this.alerts.splice(old, 1);
    this.alerts.unshift({ kind, x, y, t: now });
    if (this.alerts.length > 8) this.alerts.pop();
  }

  // Já houve aviso desse tipo a menos de `r` tiles nos últimos `ms` milissegundos?
  pinged(kind, x, y, r, ms, now = performance.now()) {
    return this.alerts.some((a) => a.kind === kind && now - a.t < ms && Math.hypot(a.x - x, a.y - y) < r);
  }

  // Avisos do último minuto, do mais novo ao mais velho.
  recent(now = performance.now(), ms = 60000) { return this.alerts.filter((a) => now - a.t < ms); }

  // Anéis que se abrem a partir do ponto, com um miolo da mesma cor; a cidade ganha um losango.
  drawPings(ctx, now) {
    this.pings = this.pings.filter((p) => now - p.t0 < PING[p.kind].life);
    for (const p of this.pings) {
      if (this.mode === 'off' || (this.mode === 'attacks' && !WAR_PINGS.has(p.kind))) continue;
      const st = PING[p.kind], age = now - p.t0, fade = 1 - age / st.life, q = this.toMini(p.x, p.y);
      ctx.save();
      ctx.strokeStyle = st.color; ctx.lineWidth = 1.6;
      for (let r = 0; r < st.rings; r++) {
        const ph = (age / st.period + r / st.rings) % 1;
        ctx.globalAlpha = Math.max(0, fade * (1 - ph) * 0.9);
        ctx.beginPath(); ctx.arc(q.x, q.y, 3 + ph * 11, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = Math.min(1, fade * 1.5);
      ctx.fillStyle = st.color; ctx.strokeStyle = '#1d1712'; ctx.lineWidth = 1;
      ctx.beginPath();
      if (p.kind === 'city') { ctx.moveTo(q.x, q.y - 4); ctx.lineTo(q.x + 4, q.y); ctx.lineTo(q.x, q.y + 4); ctx.lineTo(q.x - 4, q.y); ctx.closePath(); }
      else if(p.kind==='attack'){ctx.moveTo(q.x,q.y-4);ctx.lineTo(q.x+4,q.y+3);ctx.lineTo(q.x-4,q.y+3);ctx.closePath();}
      else if(p.kind==='built')ctx.rect(q.x-2.8,q.y-2.8,5.6,5.6);
      else ctx.arc(q.x, q.y, 2.4, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // Resolução física = tamanho em px de tela × densidade (nítido em telas densas).
  resize(dpr) {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.round(r.width) || this.w, h = Math.round(r.height) || this.h;
    const pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    this.w = w; this.h = h; this.dpr = dpr;
  }

  // Transformação: tile (x,y) -> px lógico do minimapa (losango).
  layout(map) {
    const W = this.w, H = this.h;
    const k = Math.min(W / (map.w + map.h), (H * 2) / (map.w + map.h)) * 0.98;
    this.k = k;
    this.ox = W / 2;
    this.oy = (H - (map.w + map.h) * k / 2) / 2;
  }

  toMini(x, y) {
    return { x: this.ox + (x - y) * this.k, y: this.oy + (x + y) * this.k / 2 };
  }

  toWorld(px, py) {
    const a = (px - this.ox) / this.k, b = (py - this.oy) / (this.k / 2);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  rebuild(g, pid, revealAll, paintedPreview = false) {
    const m = g.s.map, me = g.s.players[pid];
    this.buf.width = m.w; this.buf.height = m.h;
    const bctx = this.buf.getContext('2d');
    const img = bctx.createImageData(m.w, m.h);
    for (let i = 0; i < m.w * m.h; i++) {
      const ex = me.explored[i] || revealAll, vis = me.visible[i] || revealAll;
      let c = m.rail && m.rail[i] ? RAIL_RGB : RGB[m.flood && m.terrain[i] === TERRAIN.FORD ? TERRAIN.WATER : m.terrain[i]];   // na cheia o vau é água; capítulo 5: o trilho em cinza-escuro
      if(paintedPreview && !m.rail?.[i] && [TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(m.terrain[i])){
        const x=i%m.w,y=Math.floor(i/m.w),sum=[0,0,0];let total=0;
        for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
          const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=m.w||yy>=m.h)continue;
          const t=m.terrain[yy*m.w+xx];if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t))continue;
          const weight=1/(1+dx*dx+dy*dy);total+=weight;for(let k=0;k<3;k++)sum[k]+=RGB[t][k]*weight;
        }
        c=sum.map(v=>v/total);const pigment=Math.sin(x*.4+Math.sin(y*.3))*3+Math.cos(y*.6-x*.2)*2;
        c=c.map((v,k)=>v*.80+[159,153,111][k]*.20+pigment);
      }
      if (m.hill && m.hill[i]) {const x=i%m.w,y=Math.floor(i/m.w),edge=(x>0&&!m.hill[i-1])||(y>0&&!m.hill[i-m.w]);c=c.map((v,k)=>(v*.5+HILL_RGB[k]*.5)*(edge?1.1:.96));}
      const f = !ex ? 0 : vis ? 1 : 0.55;
      img.data[i * 4] = c[0] * f; img.data[i * 4 + 1] = c[1] * f; img.data[i * 4 + 2] = c[2] * f; img.data[i * 4 + 3] = 255;
    }
    for (const e of g.s.entities.values()) {
      let col;
      if (e.kind === 'node') {
        if (!me.explored[e.y * m.w + e.x] && !revealAll) continue;
        col = e.type === 'tree' || e.type === 'acacia' || e.type === 'baobab' ? [40, 80, 30] : e.type === 'palm' ? [200, 150, 50] : e.type === 'uraniumMine' ? [196, 196, 64] : [150, 90, 60];   // era 10: a mina de urânio, amarela
      } else {
        if (e.abroad) continue;   // barco fora do mapa
        const visible = e.owner === pid || revealAll || (e.kind === 'unit' ? unitSeen(g, pid, e) : me.seen.has(e.id));
        if (!visible) continue;
        col = hexRGB(g.data.factions[g.s.players[e.owner].faction].color);   // terceiro dono: cidades independentes
      }
      const sz = Math.max(1, entitySize(e));
      const x0 = Math.floor(e.x), y0 = Math.floor(e.y);
      for (let y = y0; y < y0 + sz; y++) for (let x = x0; x < x0 + sz; x++) {
        const i = y * m.w + x;
        if (i < 0 || i >= m.w * m.h) continue;
        img.data[i * 4] = col[0]; img.data[i * 4 + 1] = col[1]; img.data[i * 4 + 2] = col[2];
      }
    }
    bctx.putImageData(img, 0, 0);
  }

  draw(g, pid, cam, revealAll) {
    const now = performance.now();
    if (now - this.lastBuild > 250) { this.rebuild(g, pid, revealAll); this.resize(cam.dpr || 1); this.lastBuild = now; }
    const ctx = this.ctx, m = g.s.map;
    this.layout(m);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.save();
    ctx.translate(this.ox, this.oy);
    ctx.transform(this.k, this.k / 2, -this.k, this.k / 2, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.buf, 0, 0);
    ctx.restore();
    // Rotas só atravessam tiles já explorados; não revelam exércitos sob a névoa.
    if(this.routeTick!==g.s.tick||this.routePid!==pid||this.routeReveal!==revealAll){this.routeInfo=tradeOverview(g,pid,revealAll);this.routeTick=g.s.tick;this.routePid=pid;this.routeReveal=revealAll;}
    ctx.save();ctx.lineWidth=1.4;
    for(const l of this.routeInfo?.links||[]){ctx.strokeStyle=l.status==='blocked'?'#ff8b78':l.status==='owned'?'#98d9ac':'#e9c67b';ctx.setLineDash(l.kind==='river'?[2,2]:[]);ctx.beginPath();let pen=false;
      for(const i of l.path){if(!revealAll&&!g.s.players[pid].explored[i]){pen=false;continue;}const p=this.toMini(i%m.w+.5,Math.floor(i/m.w)+.5);if(pen)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);pen=true;}ctx.stroke();
    }ctx.restore();
    const closed=!!m.flood,soon=floodSoon(g);
    if(closed||soon)for(const f of knownFords(m,g.s.players[pid].explored,revealAll)){
      const p=this.toMini(f.x,f.y);ctx.fillStyle='#24231f';ctx.fillRect(p.x-3,p.y-3,6,6);
      ctx.strokeStyle=closed?'#ffe4ba':'#eec762';ctx.lineWidth=1.3;ctx.beginPath();
      if(closed){ctx.moveTo(p.x-2,p.y-2);ctx.lineTo(p.x+2,p.y+2);ctx.moveTo(p.x+2,p.y-2);ctx.lineTo(p.x-2,p.y+2);}
      else{ctx.moveTo(p.x,p.y-3);ctx.lineTo(p.x+3,p.y+2);ctx.lineTo(p.x-3,p.y+2);ctx.closePath();}ctx.stroke();
    }
    // Trade uses a diamond, keeping boats distinct from land units at minimap scale.
    for(const e of g.s.entities.values()){
      if(e.kind!=='unit'||e.abroad||!['boat','caravan','train'].includes(g.data.units[e.type]?.class))continue;
      if(e.owner!==pid&&!revealAll&&!g.s.players[pid].visible[Math.floor(e.y)*m.w+Math.floor(e.x)])continue;
      const p=this.toMini(e.x,e.y);ctx.fillStyle=e.owner===pid?'#8fc5ff':allied(g,pid,e.owner)?'#a9dfba':g.s.relations&&!hostile(g,pid,e.owner)?'#ead68c':'#ffa48e';ctx.strokeStyle='#211d17';ctx.lineWidth=1;   // rodada 36: amarelo para a cidade em paz
      ctx.beginPath();ctx.moveTo(p.x,p.y-4);ctx.lineTo(p.x+3,p.y);ctx.lineTo(p.x,p.y+4);ctx.lineTo(p.x-3,p.y);ctx.closePath();ctx.fill();ctx.stroke();
      if(e.owner!==pid&&allied(g,pid,e.owner)){ctx.strokeStyle='#203a2a';ctx.beginPath();ctx.moveTo(p.x-1.8,p.y);ctx.lineTo(p.x-.3,p.y+1.5);ctx.lineTo(p.x+2,p.y-1.5);ctx.stroke();}
    }
    const objectives=new Set((currentMission(g)?.objectives||[]).filter(o=>o.city&&g.s.campaign?.objectives[o.id]!=='done').map(o=>o.city));
    for(const id of g.s.provinces?.ids||[]){
      const b=g.s.entities.get(id);if(!b)continue;
      if(!revealAll&&b.owner!==pid&&!g.s.players[pid].seen.has(id))continue;
      const p=this.toMini(b.x+2,b.y+2),own=b.owner===pid,risk=own&&b.city.loyalty<=g.data.provinces.loyalty.warnAt;
      ctx.fillStyle=risk?'#ffd37a':g.data.factions[g.s.players[b.owner].faction].color;ctx.strokeStyle='#211b15';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(p.x,p.y-4);ctx.lineTo(p.x+4,p.y-1);ctx.lineTo(p.x+4,p.y+4);ctx.lineTo(p.x-4,p.y+4);ctx.lineTo(p.x-4,p.y-1);ctx.closePath();ctx.fill();ctx.stroke();
      if(objectives.has(b.city.id)){ctx.strokeStyle='#ffe8a0';ctx.lineWidth=1.5;ctx.strokeRect(p.x-6,p.y-6,12,12);}
      if(risk){ctx.fillStyle='#211b15';ctx.font='bold 8px sans-serif';ctx.textAlign='center';ctx.fillText('!',p.x,p.y+3);}
    }
    // Screen-sized tactical dots remain legible at distant zoom. Never expose hidden units.
    const bins=new Set(),relations=new Map();
    for(const e of g.s.entities.values()){
      if(e.kind!=='unit'||e.abroad)continue;
      if(e.owner!==pid&&!revealAll&&!unitSeen(g,pid,e))continue;   // era 10: o submarino inimigo só detectado
      if(!relations.has(e.owner))relations.set(e.owner,e.owner===pid?'own':allied(g,pid,e.owner)?'ally':hostile(g,pid,e.owner)?'enemy':'neutral');
      const rel=relations.get(e.owner),p=this.toMini(e.x,e.y),key=rel+':'+Math.floor(p.x/5)+':'+Math.floor(p.y/5);if(bins.has(key))continue;bins.add(key);
      ctx.fillStyle=rel==='own'?'#8bcaff':rel==='ally'?'#9fdfa9':rel==='enemy'?'#ff8d77':'#e6ca7c';ctx.strokeStyle='#17201c';ctx.lineWidth=.8;ctx.beginPath();
      if(rel==='enemy'){ctx.moveTo(p.x,p.y-3);ctx.lineTo(p.x+3,p.y+2);ctx.lineTo(p.x-3,p.y+2);ctx.closePath();}
      else if(rel==='ally'){ctx.moveTo(p.x,p.y-3);ctx.lineTo(p.x+3,p.y);ctx.lineTo(p.x,p.y+3);ctx.lineTo(p.x-3,p.y);ctx.closePath();}
      else ctx.arc(p.x,p.y,2,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
    drawSpaceMinimap(ctx, this, g, pid);   // capítulo 7 (rodada 49): satélites, transmissão e a faixa da Lua
    this.drawPings(ctx, now);
    // retângulo da câmera
    const pts = [cam.toWorld(0, 0), cam.toWorld(cam.w, 0), cam.toWorld(cam.w, cam.h), cam.toWorld(0, cam.h)].map((p) => this.toMini(p.x, p.y));
    ctx.strokeStyle = '#fff6dc'; ctx.lineWidth = 1.5;
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();ctx.strokeStyle='#1c231d';ctx.lineWidth=3;ctx.stroke();ctx.strokeStyle='#fff4cb';ctx.lineWidth=1.4;ctx.stroke();
  }
}


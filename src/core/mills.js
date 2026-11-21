// Fiações a vapor (capítulo 5 e mapas com trilho). systems.runSystems chama updateIndustry
// no mesmo ponto de sempre: a cada 10 ticks, só com s.map.rail, depois dos cercos e antes da frota.

import { millMult, popUsed, popCap, canAfford, pay } from './rules.js';
import { center, emit } from './state.js';

// A cada `converts.every` segundos, a fábrica pronta gasta do estoque o algodão e o carvão (`in`) e devolve o
// fio (`out`), se o dono tiver casas para os braços de todas as fábricas (rules.popUsed conta `hands` por
// fábrica pronta; a Lei das Fábricas de 1833 pede mais braços por fábrica). Parada, espera sem acumular atraso.
// A fumaça (`smoke`) tira rendimento das fazendas de qualquer dono num raio (rules.farmYield lê b.smoke).
// Shared read-only production check used by simulation and sound.
export function industryInputs(g,b){
 const cv=g.data.buildings[b.type]?.converts,need={};if(!cv)return need;
 for(const [r,v]of Object.entries(cv.in))need[r]=Math.ceil(v*(r==='coal'?millMult(g,b.owner,'coal'):1));
 return need;
}
export function industryStatus(g,b,staffed){
 if(!b.complete||b.dead||!g.data.buildings[b.type]?.converts)return 'inactive';
 const p=g.s.players[b.owner];if(!p)return 'inactive';
 const hands=staffed??(popUsed(g,b.owner)<=popCap(g,b.owner));
 return !hands?'hands':!canAfford(p,industryInputs(g,b))?'input':null;
}
export function updateIndustry(g) {
  const s = g.s, staffed = new Map(), mills = [];
  for (const e of s.entities.values()) if (e.kind === 'building' && e.complete && g.data.buildings[e.type].converts) mills.push(e);
  for (const b of mills) {
    const def = g.data.buildings[b.type], cv = def.converts, p = s.players[b.owner];
    if (!p) continue;
    if (!staffed.has(b.owner)) staffed.set(b.owner, popUsed(g, b.owner) <= popCap(g, b.owner));
    b.millT = (b.millT || 0) + 1;
    if (b.millT < cv.every) continue;
    const need = industryInputs(g,b);
    const why = industryStatus(g,b,staffed.get(b.owner));
    if (why !== (b.idle || null)) {
      b.idle = why;
      const c = center(b);
      if (why === 'hands') emit(g, { type: 'notify', player: b.owner, key: 'msg.millNoHands', level: 'warn', x: c.x, y: c.y });
      else if (why === 'input') emit(g, { type: 'notify', player: b.owner, key: 'msg.millNoInput', level: 'warn', quiet: true, x: c.x, y: c.y });
    }
    if (why) { b.millT = cv.every; continue; }
    b.millT = 0;
    pay(p, need);
    const out = {}, prod = (p.stats.produced ||= {});
    for (const [r, v] of Object.entries(cv.out)) { const n = Math.round(v * millMult(g, b.owner, 'out')); p.resources[r] = (p.resources[r] || 0) + n; out[r] = n; prod[r] = (prod[r] || 0) + n; }
    emit(g, { type: 'milled', id: b.id, owner: b.owner, out });
  }
  if (s.tick % 50 !== 0) return;
  // Fumaça, a cada 5 s: cada fábrica pronta no raio multiplica o rendimento do campo (até o piso).
  for (const f of s.entities.values()) {
    if (f.kind !== 'building' || !g.data.buildings[f.type].farm) continue;
    const fc = center(f);
    let mult = 1;
    for (const b of mills) {
      const sm = g.data.buildings[b.type].smoke, c = center(b);
      if (sm && Math.hypot(c.x - fc.x, c.y - fc.y) <= sm.radius) mult = Math.max(sm.floor ?? 0.5, mult * sm.mult);
    }
    if (mult < 1) f.smoke = mult; else if (f.smoke !== undefined) delete f.smoke;
  }
}

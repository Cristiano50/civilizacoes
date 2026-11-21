// Frota do capítulo 4 (data/network.json, bloco navy). Navios são unidades com u.ship: navegam só na
// água (pathfinding, modo 'naval'), consertam-se perto de um porto do dono e sofrem no mar aberto
// durante a monção de sudoeste, quando os portos do Malabar fechavam. As frotas emprestadas pelo
// roteiro (u.expires) vão embora no prazo. Nada aqui usa texto: as chaves ficam em data/locales.

import { emit, center, removeEntity } from './state.js';
import { currentSeason } from './seasons.js';
import { provinceEffect } from './rules.js';

export function navyOn(g) { return !!g.data.scenarios[g.s.scenarioId].navy || !!g.s.eras; }   // partida com eras (rodada 35): a frota da era 4 no lago e nos rios
export function navyDef(g) { return g.data.network && g.data.network.navy; }

// Fase do ano com o mar fechado (data/seasons.json, bloco ch4: phases[].sea).
export function seaClosed(g) {
  const se = currentSeason(g);
  return !!se && se.phase.sea === 'closed';
}

// O navio está perto de um porto do dono? (Estaleiro e cais, ou cidade governada.)
export function nearOwnPort(g, u, radius = navyDef(g).portRadius) {
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.owner !== u.owner || !e.complete) continue;
    if (e.type !== 'quay' && !e.city) continue;
    const c = center(e);
    if (Math.hypot(c.x - u.x, c.y - u.y) <= radius + e.size / 2) return true;
  }
  return false;
}

// ---------------------------------------------------------------- tropas a bordo
// Trabalhadores e soldados a pé sobem nos navios (data/units.json, `seats`). A bordo, a unidade continua
// nas entidades com u.aboard (id do navio) e u.abroad, que já a tiram do desenho e da visão; o navio guarda
// a lista em ship.cargo. Quem está a bordo afunda com o navio. A ficha "Tropas a bordo" dá as fontes.

// Caminhão da era 7 (rodada 40; ficha "Os táxis do Marne"): o transporte por terra usa o mesmo embarque, marcado com
// `transport` nos dados da unidade. Anda em terra, como as outras unidades, e desce quem leva em volta de si.
export function isTransport(g, u) { return !!u && u.kind === 'unit' && (!!u.ship || !!g.data.units[u.type].transport); }

export function seatsOf(g, ship) { return g.data.units[ship.type].seats || 0; }
export function seatsFree(g, ship) { return seatsOf(g, ship) - (ship.cargo ? ship.cargo.length : 0); }

// Era 9 (rodada 43; ficha "O porta-aviões"): o navio com `carries` (data/units.json) leva só essas classes, e quem é delas
// só sobe nele. Sem navio dado, o avião com combustível sobe se o dono tem um porta-aviões; os outros seguem a lista da frota.
export function isBoardable(g, u, ship = null) {
  const D = navyDef(g);
  if (!navyOn(g) || u.kind !== 'unit' || u.ship || u.aboard) return false;
  const cls = g.data.units[u.type].class, carries = ship ? g.data.units[ship.type].carries : null;
  if (carries) return carries.includes(cls) && (cls !== 'air' || deckPlane(g, u.type));
  if (cls === 'air') return !ship && deckPlane(g, u.type) && hasCarrier(g, u.owner);
  return !!D.boardable && D.boardable.includes(cls);
}

// Era 9 (rodada 43): só os aviões de combate com combustível pousam no porta-aviões; o avião de transporte, que leva
// soldados, e os aviões da era 8, sem combustível, não.
export function deckPlane(g, type) { const d = g.data.units[type]; return !!(d && d.air && d.fuel && !d.transport); }

// O dono tem um navio que leva aviões?
export function hasCarrier(g, pid) {
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && e.owner === pid && e.ship && (g.data.units[e.type].carries || []).includes('air')) return true;
  return false;
}

export function embark(g, u, ship) {
  emit(g,{type:'transportVisual',boarding:true,shipId:ship.id,unitType:u.type,owner:u.owner,id:u.id,x:u.x,y:u.y,x1:ship.x,y1:ship.y});
  (ship.cargo ||= []).push(u.id);
  u.aboard = ship.id;
  u.abroad = true;
  u.order = null; u.path = null; u.pathKey = null; u.stuck = 0;
  delete u.post; delete u.stance;
}

// O próximo a bordo desce no tile dado, com a ordem que vier (avançar até o ponto escolhido).
export function disembark(g, ship, tile, order) {
  const u = g.s.entities.get(ship.cargo.shift());
  if (!ship.cargo.length) delete ship.cargo;
  if (!u) return null;
  emit(g,{type:'transportVisual',boarding:false,unitType:u.type,owner:u.owner,id:u.id,x:ship.x,y:ship.y,x1:tile.x+.5,y1:tile.y+.5});
  delete u.aboard; delete u.abroad;
  u.x = tile.x + 0.5; u.y = tile.y + 0.5;
  u.order = order || null; u.path = null; u.pathKey = null;
  const p = g.s.players[u.owner];
  p.stats.landed = (p.stats.landed || 0) + 1;
  return u;
}

// Navio afundado leva quem está a bordo. Sem queda na água: um aviso diz quantos se perderam.
export function sinkCargo(g, ship, attacker) {
  if (!ship.cargo || !ship.cargo.length) return;
  const victim = g.s.players[ship.owner], killer = attacker && g.s.players[attacker.owner];
  let n = 0;
  for (const id of ship.cargo) {
    const u = g.s.entities.get(id);
    if (!u) continue;
    if (victim) {
      victim.stats.lost++;
      if (g.data.units[u.type].class === 'civilian') victim.stats.lostCivilians = (victim.stats.lostCivilians || 0) + 1;
    }
    if (killer) killer.stats.killed++;
    removeEntity(g, u);
    n++;
  }
  delete ship.cargo;
  const key = ship.ship ? 'msg.shipLostCargo' : g.data.units[ship.type].air ? 'msg.planeLostCargo' : 'msg.truckLostCargo';   // era 9 (rodada 43): o avião de transporte
  if (n) emit(g, { type: 'notify', player: ship.owner, key, params: { n }, level: 'warn', x: ship.x, y: ship.y });
}

// Soldados a pé parados perto do navio, do mais perto para o mais longe (botão "Chamar soldados").
export function nearbyTroops(g, ship) {
  const R = navyDef(g).callRadius, out = [];
  for (const e of g.s.entities.values()) {
    if (e.owner !== ship.owner || e.order || !isBoardable(g, e) || g.data.units[e.type].class !== 'infantry') continue;
    const d = Math.hypot(e.x - ship.x, e.y - ship.y);
    if (d <= R) out.push({ e, d });
  }
  return out.sort((a, b) => a.d - b.d || a.e.id - b.e.id).map((x) => x.e);
}

// Uma vez por segundo. `kill` vem de systems.js, para não criar dependência circular.
export function updateNavy(g, kill) {
  if (!navyOn(g)) return;
  const D = navyDef(g), closed = seaClosed(g), s = g.s;
  const warned = new Set();
  for (const u of [...s.entities.values()]) {
    if (u.kind !== 'unit' || !u.ship) continue;
    if (u.expires && s.tick >= u.expires) { removeEntity(g, u); continue; }
    const def = g.data.units[u.type], near = nearOwnPort(g, u);
    if (near) { if (u.hp < def.hp) u.hp = Math.min(def.hp, u.hp + D.repair); continue; }
    if (!closed) continue;
    const pl = s.players[u.owner];
    u.hp -= D.storm * provinceEffect(g, u.owner, 'stormMult', 1);
    if (!pl.stormSeason || pl.stormSeason !== s.season.year) warned.add(u.owner);
    if (u.hp <= 0) kill(g, u, null);
  }
  for (const pid of warned) {
    s.players[pid].stormSeason = s.season.year;
    emit(g, { type: 'notify', player: pid, key: 'msg.storm', level: 'warn' });
  }
}

// Componentes de terra, para a IA saber o que dá para alcançar a pé (fora do estado salvo).
export function sameLand(g, a, b) {
  const m = g.s.map;
  if (!g._land || g._land.w !== m.w) {
    const id = new Int32Array(m.w * m.h).fill(-1);
    let n = 0;
    for (let i = 0; i < id.length; i++) {
      if (id[i] >= 0 || m.terrain[i] === 1) continue;
      const q = [i];
      id[i] = n;
      while (q.length) {
        const k = q.pop(), x = k % m.w, y = (k - x) / m.w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
          const j = ny * m.w + nx;
          if (id[j] < 0 && m.terrain[j] !== 1) { id[j] = n; q.push(j); }
        }
      }
      n++;
    }
    g._land = { w: m.w, id };
  }
  const at = (p) => g._land.id[Math.floor(p.y) * m.w + Math.floor(p.x)];
  return at(a) === at(b);
}


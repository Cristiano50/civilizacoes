// Rede de caravanas (data/network.json, capítulo 3). As cidades são ligadas por estradas e trechos
// de rio; mercadores independentes vão da mina de sal às terras do ouro, parando em cada cidade do
// caminho, e voltam com o ouro. Quem governa a cidade cobra o pedágio na chegada; cidades ligadas
// pelo mesmo dono rendem mais. Soldados de quem não governa nenhuma das pontas do trecho retêm o
// mercador e, passado um tempo, ficam com a carga; o trecho assusta os outros por um tempo.
//
// Estado: s.network = { links: [{ a, b, kind, path, fear }], flows: [{ from, to, go, back, every, t,
// route: [[link, direto]] }], ends }. O mercador é uma unidade do jogador neutro, com u.net = { flow,
// step, dir, i, cargo, wait, heldFor, held }. Os caminhos são calculados uma vez, ao criar a partida,
// e ficam no estado (o salvamento os leva); map.road marca os tiles de estrada, onde não se constrói.

import { DT, TERRAIN } from './constants.js';
import { addEntity, removeEntity, makeUnit, center, emit } from './state.js';
import { cityById, flagCity } from './provinces.js';
import { provinceEffect } from './rules.js';
import { boatsAground, droughtBoatMult } from './seasons.js';
import { isPassable, mainWater } from './pathfinding.js';
import { seaClosed } from './navy.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const NOT_ROBBERS = ['civilian', 'siege', 'boat', 'caravan', 'train'];

export function networkDef(g) { return g.data.network || null; }

// ------------------------------------------------------------------ montagem

function bfs(m, starts, isGoal, open, loose = false) {
  const w = m.w, h = m.h, came = new Int32Array(w * h).fill(-1), q = [];
  for (const i of starts) if (came[i] === -1 && open(i)) { came[i] = i; q.push(i); }
  for (let head = 0; head < q.length; head++) {
    const i = q[head];
    if (isGoal(i)) {
      const out = [];
      for (let k = i; ; k = came[k]) { out.push(k); if (came[k] === k) break; }
      return out.reverse();
    }
    const x = i % w, y = (i - x) / w;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const j = ny * w + nx;
      if (came[j] !== -1 || !open(j)) continue;
      if (!loose && dx && dy && (!open(y * w + nx) || !open(ny * w + x))) continue;   // por terra, sem cortar quina; no rio, os meandros se tocam em diagonal
      came[j] = i;
      q.push(j);
    }
  }
  return null;
}

// Tiles em volta da cidade (fora dela), do canto para o canto, sempre na mesma ordem.
function ringOf(m, b) {
  const out = [];
  for (let y = b.y - 1; y <= b.y + b.size; y++) for (let x = b.x - 1; x <= b.x + b.size; x++) {
    if (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size) continue;
    if (x >= 0 && y >= 0 && x < m.w && y < m.h) out.push(y * m.w + x);
  }
  return out;
}

// A água em volta da cidade, da mais perto para a mais longe: é onde a piroga encosta. Podem ser
// vários tiles porque um resto de canal, cortado pela terra firme da cidade, não leva a lugar nenhum.
function waterNear(m, b, maxR = 14) {
  const c = center(b), out = [];
  for (let y = Math.max(0, Math.floor(c.y - maxR)); y <= Math.min(m.h - 1, Math.ceil(c.y + maxR)); y++) {
    for (let x = Math.max(0, Math.floor(c.x - maxR)); x <= Math.min(m.w - 1, Math.ceil(c.x + maxR)); x++) {
      if (m.terrain[y * m.w + x] !== TERRAIN.WATER) continue;
      out.push({ i: y * m.w + x, d: Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) });
    }
  }
  return out.sort((p, q) => p.d - q.d || p.i - q.i).map((p) => p.i);
}


function linkPath(g, a, b, kind) {
  const m = g.s.map;
  if (kind === 'sea') {   // de um ancoradouro ao outro, pelo mar
    const main = mainWater(m), inner = (i) => { const x = i % m.w, y = (i - x) / m.w; return x >= 1 && y >= 1 && x < m.w - 1 && y < m.h - 1; };   // a busca não anda na borda do mapa
    const near = (c) => waterNear(m, c, 26).find((i) => main(i) && inner(i));
    const from = near(a), to = near(b);
    if (from === undefined || to === undefined) return null;
    return bfs(m, [from], (i) => i === to, (i) => m.terrain[i] === TERRAIN.WATER, true);
  }
  if (kind === 'river') {
    const goal = new Set(waterNear(m, b));
    const water = (i) => m.terrain[i] === TERRAIN.WATER || m.terrain[i] === TERRAIN.FORD;
    return bfs(m, waterNear(m, a), (i) => goal.has(i), water, true);
  }
  const land = (i) => m.terrain[i] !== TERRAIN.WATER && m.occ[i] === 0;
  const goal = new Set(ringOf(m, b));
  return bfs(m, ringOf(m, a), (i) => goal.has(i), land);
}

// A sequência de trechos entre duas cidades, a de menos trechos (e, no empate, a primeira da lista).
function findRoute(links, from, to) {
  const came = new Map([[from, null]]), q = [from];
  for (let head = 0; head < q.length; head++) {
    const town = q[head];
    if (town === to) {
      const out = [];
      for (let t = to; came.get(t); t = came.get(t).from) out.push([came.get(t).link, came.get(t).fwd]);
      return out.reverse();
    }
    links.forEach((l, li) => {
      const fwd = l.a === town, next = fwd ? l.b : l.b === town ? l.a : null;
      if (next === null || came.has(next)) return;
      came.set(next, { from: town, link: li, fwd });
      q.push(next);
    });
  }
  return null;
}

// Chamada por createGame, depois das cidades e das obras iniciais, para a estrada não passar por cima delas.
export function setupNetwork(g, scn) {
  const N = scn.network, s = g.s, m = s.map;
  if (!N || !s.provinces) return;
  const links = [];
  for (const [a, b, kind] of N.links) {
    const A = cityById(g, a), B = cityById(g, b);
    if (!A || !B) throw new Error(`Rede: cidade desconhecida em ${a}-${b}`);
    const path = linkPath(g, A, B, kind);
    if (!path) throw new Error(`Rede: sem caminho entre ${a} e ${b} (${kind})`);
    links.push({ a, b, kind, path, fear: 0 });
  }
  const flows = N.flows.map((f) => {
    const route = findRoute(links, f.from, f.to);
    if (!route) throw new Error(`Rede: sem rota de ${f.from} a ${f.to}`);
    return { ...f, t: f.offset || 1, route };
  });
  s.network = { links, flows, ends: N.ends || null };
  markRoads(g);
}

// map.road não vai ao salvamento: refeito daqui ao carregar.
export function markRoads(g) {
  const s = g.s, m = s.map;
  m.road = new Uint8Array(m.w * m.h);
  for (const l of s.network.links) if (l.kind !== 'river' && l.kind !== 'sea') for (const i of l.path) m.road[i] = 1;
}

// ------------------------------------------------------------------ cidades ligadas

// As cidades do jogador ligadas a esta por trechos em que as duas pontas são dele (inclui ela).
export function connectedTowns(g, pid, id) {
  const N = g.s.network, seen = new Set([id]), q = [id];
  const mine = (t) => { const b = cityById(g, t); return !!b && b.owner === pid; };
  if (!N || !mine(id)) return new Set();
  for (let head = 0; head < q.length; head++) {
    for (const l of N.links) {
      const next = l.a === q[head] ? l.b : l.b === q[head] ? l.a : null;
      if (next === null || seen.has(next) || !mine(next)) continue;
      seen.add(next);
      q.push(next);
    }
  }
  return seen;
}

// As duas pontas do cenário (a mina de sal e o ouro) ligadas só por cidades do jogador?
export function chainHeld(g, pid) {
  const N = g.s.network;
  return !!N && !!N.ends && connectedTowns(g, pid, N.ends[0]).has(N.ends[1]);
}

// Quantas cidades da rota principal (o primeiro fluxo) ele governa.
// Texto da cadeia conforme o cenário (scenario.network.chainKey), ou o do capítulo 3.
export function chainText(g, part, fallback) {
  const k = g.data.scenarios[g.s.scenarioId].network?.chainKey;
  return k ? k + '.' + part : fallback;
}

export function chainStatus(g, pid) {
  const N = g.s.network;
  if (!N) return null;
  const f = N.flows[0], towns = [f.from];
  for (const [li, fwd] of f.route) towns.push(fwd ? N.links[li].b : N.links[li].a);
  const held = towns.filter((t) => { const b = cityById(g, t); return b && b.owner === pid; }).length;
  return { held, total: towns.length, complete: chainHeld(g, pid) };
}

export function hasChainVictory(g) {
  return !!g.s.network && (g.data.scenarios[g.s.scenarioId].victory || []).includes('chain');
}

// Pedágio de uma chegada nesta cidade: cresce com as cidades ligadas ao mesmo dono.
export function tollAt(g, b, good) {
  const D = networkDef(g), base = D.toll[good] || 0;
  if (!base) return 0;
  const linked = connectedTowns(g, b.owner, b.city.id).size;
  const chain = Math.min(D.chain.max, 1 + D.chain.step * Math.max(0, linked - 1));
  return Math.max(1, Math.round(base * chain * provinceEffect(g, b.owner, 'tollMult', 1)));
}

// ------------------------------------------------------------------ mercadores

const isMerchant = (e) => e.kind === 'unit' && !!e.net;

function legOf(N, T) {
  const [li, fwd] = N.flows[T.flow].route[T.step], link = N.links[li];
  return { link, forward: T.dir > 0 ? fwd : !fwd };
}

const tileAt = (leg, i) => (leg.forward ? leg.link.path[i] : leg.link.path[leg.link.path.length - 1 - i]);
const destOf = (leg) => (leg.forward ? leg.link.b : leg.link.a);

const vehicleOf = (kind) => (kind === 'river' ? 'pirogue' : kind === 'sea' ? 'seaMerchant' : 'merchant');

function placeOnLeg(g, u, leg) {
  const m = g.s.map, i = tileAt(leg, 0);
  u.x = (i % m.w) + 0.5;
  u.y = Math.floor(i / m.w) + 0.5;
  u.type = vehicleOf(leg.link.kind);
  u.net.i = 1;
  u.net.paid = false;
  u.abroad = false;
}

function depart(g, N, fi) {
  const first = legOf(N, { flow: fi, step: 0, dir: 1 });
  const u = addEntity(g, makeUnit(g, vehicleOf(first.link.kind), g.s.provinces.neutral, 0.5, 0.5));
  u.net = { flow: fi, step: 0, dir: 1, i: 1, cargo: N.flows[fi].go, wait: 0, heldFor: 0, held: false };
  placeOnLeg(g, u, first);
}

// Uma vez por segundo: partidas, e quem mantém a cadeia do sal ao ouro.
export function updateNetwork(g) {
  const N = g.s.network;
  if (!N || g.s.winner) return;
  const D = networkDef(g);
  let count = 0;
  for (const e of g.s.entities.values()) if (isMerchant(e)) count++;
  N.flows.forEach((f, fi) => {
    f.t -= 1;
    if (f.t > 0) return;
    if (count >= D.max || f.route.some(([li]) => N.links[li].fear > g.s.tick) || (seaClosed(g) && N.links[f.route[0][0]].kind === 'sea')) { f.t = 5; return; }   // estrada assustada ou mar fechado pela monção: espera
    f.t = f.every;
    depart(g, N, fi);
    count++;
  });
  updateChain(g, N, D);
}

function updateChain(g, N, D) {
  if (!hasChainVictory(g)) return;
  const from = g.data.scenarios[g.s.scenarioId].network.chainFrom || 0;
  if (g.s.tick / 10 < from) return;   // a corrida só conta depois de um tempo: sem isso, o difícil fechava a cadeia aos 4 min e vencia aos 7 (medido)
  for (let pid = 1; pid < g.s.players.length; pid++) {
    const p = g.s.players[pid];
    if (p.neutral || p.defeated) continue;
    if (chainHeld(g, pid)) {
      if (!p.chainHold) {
        emit(g, { type: 'notify', player: 0, key: chainText(g, 'started', 'msg.chainStarted'), params: { f: g.data.factions[p.faction].nameKey, s: D.chainHold }, level: 'warn', forAll: true });
        const c = g.s.campaign;
        if (c && pid === c.player) c.flags.chain = true;
      }
      p.chainHold = (p.chainHold || 0) + 1;
    } else if (p.chainHold) {
      emit(g, { type: 'notify', player: 0, key: 'msg.chainBroken', params: { f: g.data.factions[p.faction].nameKey }, level: 'info', forAll: true });
      p.chainHold = 0;
    }
  }
}

// Soldado de quem não governa nenhuma das pontas do trecho, perto do mercador.
function robberNear(g, u, leg) {
  const D = networkDef(g), R = leg.link.kind === 'sea' ? D.block.seaRadius : D.block.radius;
  const a = cityById(g, leg.link.a), b = cityById(g, leg.link.b), neutral = g.s.provinces.neutral;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.owner === neutral || e.owner === 0 || e.abroad || e === u) continue;
    if (a.owner === e.owner || b.owner === e.owner || NOT_ROBBERS.includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - u.x, e.y - u.y) <= R) return e;
  }
  return null;
}

// Carga tomada: passa a quem reteve, o mercador some e o trecho assusta os próximos.
function rob(g, u, leg, captor) {
  const D = networkDef(g), good = u.net.cargo, n = D.cargo[good] || 0, cp = g.s.players[captor];
  if (cp) {
    cp.resources[good] = (cp.resources[good] || 0) + n;
    cp.stats.seized = (cp.stats.seized || 0) + 1;
    emit(g, { type: 'notify', player: captor, key: 'msg.cargoTaken', params: { cargo: { [good]: n } }, level: 'good', x: u.x, y: u.y });
  }
  leg.link.fear = g.s.tick + D.fear * 10;
  const told = new Set();
  for (const id of [leg.link.a, leg.link.b]) {
    const b = cityById(g, id);
    if (!b || b.owner === g.s.provinces.neutral || told.has(b.owner)) continue;
    told.add(b.owner);
    const p = g.s.players[b.owner];
    p.stats.plundered = (p.stats.plundered || 0) + 1;
    emit(g, { type: 'notify', player: b.owner, key: 'msg.roadRaided', params: { a: 'city.' + leg.link.a, b: 'city.' + leg.link.b }, level: 'warn', x: u.x, y: u.y });
  }
  removeEntity(g, u);
}

function payToll(g, b, good) {
  if (!b || b.owner === g.s.provinces.neutral) return;
  const n = tollAt(g, b, good), p = g.s.players[b.owner];
  if (!n || !p) return;
  p.resources[good] = (p.resources[good] || 0) + n;
  p.stats.tolls = (p.stats.tolls || 0) + 1;
  p.stats.tollGoods ||= {};
  p.stats.tollGoods[good] = (p.stats.tollGoods[good] || 0) + n;
  const c = center(b);
  emit(g, { type: 'toll', player: b.owner, good, n, x: c.x, y: c.y });
  flagCity(g, b.owner, 'toll', b.city.id);
}

function arrive(g, u, N, leg) {
  const D = networkDef(g), T = u.net, flow = N.flows[T.flow];
  payToll(g, cityById(g, destOf(leg)), T.cargo);
  const last = T.dir > 0 ? flow.route.length - 1 : 0;
  if (T.step === last) {
    if (T.dir < 0) { removeEntity(g, u); return; }   // voltou à origem: a viagem acabou
    T.dir = -1;
    T.cargo = flow.back;
  } else T.step += T.dir;
  T.wait = D.turnaround;
  u.abroad = true;   // dentro da cidade
}

// A cada tick, para quem tem u.net (systems.updateUnit).
export function updateMerchant(g, u) {
  const N = g.s.network, T = u.net;
  if (!N) { removeEntity(g, u); return; }
  if (T.wait > 0) {
    T.wait -= DT;
    if (T.wait <= 0) {
      if (legOf(N, T).link.kind === 'sea' && seaClosed(g)) { T.wait = 1; return; }   // na monção, o mercador fica no porto
      T.wait = 0;
      placeOnLeg(g, u, legOf(N, T));
    }
    return;
  }
  const D = networkDef(g), leg = legOf(N, T), sea = leg.link.kind === 'sea', river = leg.link.kind === 'river' || sea, m = g.s.map;
  if ((g.s.tick + u.id) % 3 === 0) {
    const robber = robberNear(g, u, leg);
    // Navio de quem tem o cartaz não rouba: cobra a licença uma vez por trecho e deixa seguir.
    if (robber && robber.ship && g.s.players[robber.owner].techs.cartaz) {
      if (!T.paid) {
        T.paid = true;
        const p = g.s.players[robber.owner], fee = D.navy.cartazFee;
        p.resources.gold = (p.resources.gold || 0) + fee;
        p.stats.cartaz = (p.stats.cartaz || 0) + 1;
        emit(g, { type: 'toll', player: robber.owner, good: 'gold', n: fee, x: u.x, y: u.y });
      }
    } else if (robber) {
      T.heldFor += DT * 3;
      T.held = true;
      if (T.heldFor >= D.block.seizeAfter) rob(g, u, leg, robber.owner);
      return;
    }
    T.held = false;
    T.heldFor = 0;
  } else if (T.held) return;
  if (river && !sea && boatsAground(g)) return;   // rio baixo: a piroga espera
  let budget = (sea ? D.speed.sea : river ? D.speed.river * droughtBoatMult(g) : D.speed.land * provinceSpeed(g, leg)) * DT;
  const len = leg.link.path.length;
  while (budget > 0 && T.i < len) {
    const i = tileAt(leg, T.i), wx = (i % m.w) + 0.5, wy = Math.floor(i / m.w) + 0.5;
    if (!river && !isPassable(m, Math.floor(wx), Math.floor(wy), u.owner)) return;   // vau fechado pela cheia
    const dx = wx - u.x, dy = wy - u.y, d = Math.hypot(dx, dy);
    if (d > 1e-3) u.face = dx - dy >= 0 ? 1 : -1;
    if (d <= budget) { u.x = wx; u.y = wy; budget -= d; T.i++; }
    else { u.x += (dx / d) * budget; u.y += (dy / d) * budget; budget = 0; }
  }
  if (T.i >= len) arrive(g, u, N, leg);
}

// O deserto cansa menos o camelo que os outros, mas a caravana anda mais devagar que o rio.
function provinceSpeed(g, leg) {
  return leg.link.kind === 'desert' ? networkDef(g).speed.desertMult : 1;
}

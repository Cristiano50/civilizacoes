// IA do capítulo 5 (corrida econômica entre companhias, sem exército; ai.js chama industryTick quando o
// cenário tem `peace`). Age só por comandos, como o jogador: trabalhadores, casas e fazendas; a estação perto
// do carvão e o trilho dela até o destino da rota (busca de menor custo pelos tiles onde cabe trilho); mais
// estações ao longo da linha; contratos com as minas e o trilho que as liga; fiações (Ancoats) e cais do
// canal (Bridgewater); rotas escolhidas pelo que falta; pesquisas da lista do nível. Os níveis mudam só
// decisões (quantos trilhos por vez, quantas estações e fábricas, quando), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import {
  buildingStatus, unitStatus, techStatus, placementStatus, popUsed, popCap, countBuildings, getCost, canAfford,
  railOnMarsh, millHands, exchangeStatus, marketDef,
} from '../core/rules.js';
import { nearestNode } from '../core/systems.js';
import { center } from '../core/state.js';
import { routesOf, routeStatus, routeDef, railEdge } from '../core/trade.js';
import { cityEntities, pactStatus, pactCost, railLinked } from '../core/provinces.js';
import { TERRAIN, TERRAIN_BUILDABLE } from '../core/constants.js';
import { tryBuild, findSpot, pickBuilder, foodTargetFor, queueLen, underConstruction } from './ai.js';
import { conductParams } from '../core/conducts.js';

// workers: [no começo, a mais por minuto, teto]; railBatch: canteiros de trilho abertos de uma vez;
// crew: trabalhadores no trilho; stations, mills, quays: quantas de cada; pactAt: primeiro contrato (s).
// ironLow (só pela conduta mercadora, rodada 29; sem ela, 30): o ferro abaixo do qual o Mercado troca libras por ferro.
export const INDUSTRY = {
  easy: { workers: [10, 3, 22], railBatch: 4, crew: 2, stations: 2, mills: 1, quays: 3, more: 1, markets: 1, pactAt: 300, pactEvery: 240, techAt: 150, think: 3,
    techs: ['locomotion', 'staiths', 'rateCut', 'selfActingMule', 'floatingRails', 'secondLocks', 'telegraph'] },
  normal: { workers: [10, 5, 30], railBatch: 8, crew: 4, stations: 2, mills: 2, quays: 3, more: 2, markets: 1, pactAt: 150, pactEvery: 150, techAt: 120, think: 2,
    techs: ['locomotion', 'wroughtRails', 'floatingRails', 'staiths', 'rateCut', 'secondLocks', 'blastpipe', 'selfActingMule', 'multitube', 'telegraph'] },
  hard: { workers: [12, 7, 36], railBatch: 12, crew: 6, stations: 3, mills: 3, quays: 4, more: 3, markets: 1, pactAt: 75, pactEvery: 90, techAt: 60, think: 1,
    techs: ['locomotion', 'floatingRails', 'wroughtRails', 'staiths', 'rateCut', 'secondLocks', 'blastpipe', 'multitube', 'selfActingMule', 'telegraph'] },
};

const DIRS8 = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function industryTick(g, pid, d, M, snap, home, t) {
  const p = g.s.players[pid], lv = INDUSTRY[p.aiLevel || g.s.difficulty] ? p.aiLevel || g.s.difficulty : 'normal';
  const L = conductParams(g, pid, INDUSTRY[lv], 'industry', lv);   // a conduta da partida livre (rodada 29), com a força do nível
  const I = (M.ind ||= { plans: {}, planT: {}, switchT: {}, pactT: 0, crew: [] });
  if (t < (I.next || 0)) return;
  I.next = t + L.think;
  const scn = g.data.scenarios[g.s.scenarioId], res = p.resources;
  const n = (type) => countBuildings(g, pid, type);
  const complete = (type) => snap.buildings.filter((b) => b.type === type && b.complete);

  // 1) Trabalhadores
  const want = Math.min(L.workers[2], L.workers[0] + Math.floor(t * L.workers[1] / 60));
  if (snap.workers.length + queueLen(snap, 'center') < want && snap.home.queue.length < 2 && unitStatus(g, pid, 'worker').ok && res.food >= 60) {
    enqueue(g, { type: 'train', player: pid, buildingId: snap.home.id, unitType: 'worker' });
  }

  // 2) Casas: os braços das fábricas contam na população (a Lei das Fábricas pede mais).
  const cap = popCap(g, pid), used = popUsed(g, pid), millIdle = snap.buildings.some((b) => b.idle === 'hands');
  if (cap < 100 && (cap - used <= 3 || millIdle) && !underConstruction(snap, 'house')) tryBuild(g, pid, snap, 'house', home, { minR: 3, maxR: 14 });

  // 3) Obras, uma por decisão
  const coalNode = nearestNode(g, 'coal', home.x, home.y, 30, pid);
  const base = coalNode ? { x: coalNode.x + 0.5, y: coalNode.y + 0.5 } : home;
  const station = complete('station')[0] || snap.buildings.find((b) => b.type === 'station');
  // Com sobra de libras (e de carga a levar), até `more` estações, fiações ou docas além da conta do nível.
  const cgRes = scn.cargo && scn.cargo.kind !== 'import' ? scn.cargo.res : null;
  const rich = (res.pounds || 0) >= 260 && (!cgRes || cgRes === 'yarn' || (res[cgRes] || 0) >= 250) ? L.more : 0;
  let built = false;
  const can = (type) => buildingStatus(g, pid, type).ok;
  const visible = (type) => !buildingStatus(g, pid, type).hidden;
  const farms = snap.buildings.filter((b) => g.data.buildings[b.type].farm).length;
  if (!built && farms < Math.ceil(snap.workers.length / 6) && res.food < 400 && can('farm')) {
    built = tryBuild(g, pid, snap, 'farm', home, { minR: 3, maxR: 12, score: (x, y) => -Math.hypot(x - home.x, y - home.y) + smokeFree(g, x, y) });
  }
  if (!built && visible('station') && n('station') < L.stations + rich && !underConstruction(snap, 'station') && can('station') && (n('station') === 0 || lineDone(g, pid, I))) {
    const goal = goalPoint(g, pid, station || { x: base.x, y: base.y, size: 1, owner: pid }, defaultRoute(g, pid, 'station'));
    const near = n('station') === 0 ? base : center(station);
    built = tryBuild(g, pid, snap, 'station', near, { minR: 2, maxR: 10, builders: 2, score: (x, y) => -Math.hypot(x - near.x, y - near.y) - (goal ? 0.35 * Math.hypot(x - goal.x, y - goal.y) : 0) });
  }
  if (!built && visible('mill') && n('mill') < L.mills + rich && !underConstruction(snap, 'mill') && can('mill') && (n('mill') === 0 || res.cotton >= 40)) {
    built = tryBuild(g, pid, snap, 'mill', home, { minR: 4, maxR: 14, builders: 2, score: (x, y) => farmGap(g, x, y) - 0.5 * Math.hypot(x - home.x, y - home.y) });
  }
  if (!built && visible('quay') && n('quay') < L.quays + rich + (buildingStatus(g, pid, 'rail').hidden ? 1 : 0) && !underConstruction(snap, 'quay') && can('quay')) {
    built = tryBuild(g, pid, snap, 'quay', home, { minR: 2, maxR: 20, score: (x, y) => -Math.hypot(x - home.x, y - home.y) });
  }
  if (!built && visible('market') && n('market') < L.markets && !underConstruction(snap, 'market') && can('market') && t > 60) {
    built = tryBuild(g, pid, snap, 'market', home, { minR: 3, maxR: 12 });
  }

  // 4) Trilhos: da estação ao destino da rota dela, e de cada mina com contrato à rede.
  if (g.s.map.rail) railPolicy(g, pid, L, I, snap, t);

  // 5) Rotas: estação, cais e mercado escolhem o que falta; cada rota já tocada por outra construção vale
  // menos (as duas estações não correm atrás da mesma coisa), e sem nada que valha a rota fecha.
  const taken = {};
  for (const b of snap.buildings) if (b.complete && b.route) taken[b.route] = (taken[b.route] || 0) + 1;
  for (const b of snap.buildings) {
    if (!b.complete || !g.data.buildings[b.type].trade) continue;
    if (b.route) taken[b.route]--;
    const pick = bestRoute(g, pid, b, snap, taken);
    let now = b.route;
    if (pick !== b.route && t >= (I.switchT[b.id] || 0) && (!pick || routeStatus(g, pid, b, pick).ok)) {
      if (pick || b.route) enqueue(g, { type: 'setRoute', player: pid, buildingId: b.id, route: pick });
      I.switchT[b.id] = t + 30;
      now = pick;
    }
    if (now) taken[now] = (taken[now] || 0) + 1;
  }

  // 6) Contratos com as minas (pagos em libras), a partir de pactAt.
  if (scn.pacts && t >= L.pactAt && t >= I.pactT) {
    const cost = pactCost(g, pid);
    if (Object.entries(cost).every(([r, v]) => (res[r] || 0) >= v + 40)) {
      const pr = g.s.provinces, from = station ? center(station) : home;
      const free = cityEntities(g).filter((b) => b.owner === pr.neutral && b.city.kind !== 'port' && pactStatus(g, pid, b).ok);
      if (free.length) {
        const dist = (b) => Math.hypot(b.x - from.x, b.y - from.y);
        const b = free.reduce((best, x) => (dist(x) < dist(best) ? x : best), free[0]);
        enqueue(g, { type: 'pact', player: pid, buildingId: b.id });
        I.pactT = t + L.pactEvery;
      }
    }
  }

  // 7) Pesquisas, na ordem do nível, guardando ferro para os trilhos.
  if (t >= L.techAt) {
    for (const tech of L.techs) {
      const st = techStatus(g, pid, tech);
      if (st.done || st.busy || st.hidden || !st.ok) continue;
      const cost = getCost(g, pid, 'tech', tech);
      if ((res.iron || 0) - (cost.iron || 0) < 20 && g.s.map.rail && visible('rail')) continue;
      const b = snap.buildings.find((x) => x.complete && x.queue.length === 0 && (g.data.buildings[x.type].researches || []).includes(tech));
      if (b) { enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech }); break; }
    }
  }

  // 8) Mercado: libras viram ferro quando falta ferro para os trilhos.
  const mk = marketDef(g);
  if (mk && mk.resources.includes('iron') && (res.iron || 0) < (L.ironLow ?? 30) && visible('rail') && (res.pounds || 0) >= mk.lot + 80 && exchangeStatus(g, pid, 'pounds', 'iron').ok) {
    enqueue(g, { type: 'exchange', player: pid, give: 'pounds', get: 'iron' });
  }

  // 9) Coleta
  assignWorkers(g, pid, snap, home, I);
}

// ------------------------------------------------------------------ trilhos

// Canteiros de trilho da busca: trilho próprio pronto ou em obra custa 0, tile novo 1, vau 2 (ponte), pântano 3
// (só com os trilhos flutuantes). Devolve os índices do caminho, da partida ao alvo, ou null.
function railPlan(g, pid, starts, goal, rival = false) {   // rival: pode passar pelo trilho alheio (junção, com pedágio)
  const m = g.s.map, w = m.w, h = m.h, p = g.s.players[pid], marsh = railOnMarsh(g, pid);
  const farm = new Uint8Array(w * h), site = new Uint8Array(w * h);
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building') continue;
    const def = g.data.buildings[e.type];
    if (def.walkable) for (let y = e.y; y < e.y + e.size; y++) for (let x = e.x; x < e.x + e.size; x++) farm[y * w + x] = 1;
    if (def.track && e.owner === pid) site[e.y * w + e.x] = 1;
  }
  const cost = (i, x, y) => {
    if (m.rail[i]) return m.rail[i] === pid ? 0 : rival ? 3 : -1;   // o trilho do rival se cruza ou se usa pagando pedágio: custa como três trechos novos
    if (site[i]) return 0;
    // Na era 6 do mapa livre (rodada 38) o plano passa pelo que ainda não foi visto, como o caminho da caravana até a
    // borda; o canteiro só se abre no tile já explorado (rules.placementStatus), e os trabalhadores revelam o seguinte.
    if (x < 1 || y < 1 || x > w - 2 || y > h - 2 || (!p.explored[i] && !g.s.eras) || m.occ[i] || farm[i] || (m.road && m.road[i])) return -1;
    const tt = m.terrain[i];
    if (TERRAIN_BUILDABLE[tt]) return 1;
    if (tt === TERRAIN.FORD) return 2;
    if (tt === TERRAIN.MARSH && marsh) return 3;
    return -1;
  };
  const dist = new Int32Array(w * h).fill(-1), came = new Int32Array(w * h).fill(-1), buckets = [];
  for (const i of starts) {
    const x = i % w, y = (i - x) / w, c = cost(i, x, y);
    if (c < 0 || (dist[i] !== -1 && dist[i] <= c)) continue;
    dist[i] = c; came[i] = i; (buckets[c] ||= []).push(i);
  }
  for (let dd = 0; dd < buckets.length; dd++) {
    const B = buckets[dd];
    if (!B) continue;
    for (let k = 0; k < B.length; k++) {
      const i = B[k];
      if (dist[i] !== dd) continue;
      if (goal[i]) {
        const out = [];
        for (let j = i; ; j = came[j]) { out.push(j); if (came[j] === j) break; }
        return out.reverse();
      }
      const x = i % w, y = (i - x) / w;
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx, c = cost(j, nx, ny);
        if (c < 0) continue;
        const nd = dd + c;
        if (dist[j] !== -1 && dist[j] <= nd) continue;
        dist[j] = nd; came[j] = i; (buckets[nd] ||= []).push(j);
      }
    }
  }
  return null;
}

// Tiles em volta de uma construção (8 vizinhos), numa ordem fixa.
function ring(m, b) {
  const out = [];
  for (let y = b.y - 1; y <= b.y + b.size; y++) for (let x = b.x - 1; x <= b.x + b.size; x++) {
    if (x < 0 || y < 0 || x >= m.w || y >= m.h || (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size)) continue;
    out.push(y * m.w + x);
  }
  return out;
}

// Alvo de uma rota de trem: os tiles em volta das cidades do tipo `to`, ou a faixa da borda.
function routeGoal(g, to) {
  const m = g.s.map, w = m.w, h = m.h, goal = new Uint8Array(w * h);
  if (!to || to === 'edge') {
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (railEdge(m, x, y)) goal[y * w + x] = 1;   // no anel (era 6), a faixa antes da orla
    return goal;
  }
  for (const c of cityEntities(g)) if (c.city.kind === to) for (const i of ring(m, c)) goal[i] = 1;
  return goal;
}

// A rota de trem que a IA quer para as estações: a da carga da vitória, ou a primeira.
function defaultRoute(g, pid, type) {
  const def = g.data.buildings[type];
  if (!def || !def.trade) return null;
  const fake = { type, owner: pid };
  const ids = routesOf(g, fake);
  const cg = g.data.scenarios[g.s.scenarioId].cargo;
  const hit = cg && ids.find((id) => { const r = routeDef(g, id); return cg.kind === 'import' ? r.get[cg.res] : r.give[cg.res]; });
  return hit || ids[0] || null;
}

// Ponto do destino de uma rota (centro da cidade mais perto do tipo pedido, ou a borda mais perto).
function goalPoint(g, pid, b, routeId) {
  const r = routeDef(g, routeId), m = g.s.map, c = { x: b.x + (b.size || 1) / 2, y: b.y + (b.size || 1) / 2 };
  if (!r) return null;
  if (!r.to || r.to === 'edge') {
    const opts = [{ x: 1, y: c.y }, { x: m.w - 2, y: c.y }, { x: c.x, y: 1 }, { x: c.x, y: m.h - 2 }];
    return opts.reduce((a, o) => (Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? o : a), opts[0]);
  }
  let best = null;
  for (const k of cityEntities(g)) if (k.city.kind === r.to && (!best || Math.hypot(k.x - c.x, k.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y))) best = k;
  return best ? center(best) : null;
}

// A linha da primeira estação já chega ao destino (antes disso, nenhuma estação nova).
function lineDone(g, pid, I) {
  const plan = Object.values(I.plans)[0];
  if (!plan) return false;
  const m = g.s.map;
  return plan.every((i) => m.rail[i] !== 0);   // trilho próprio ou do rival (junção)
}

function railPolicy(g, pid, L, I, snap, t) {
  const m = g.s.map, w = m.w;
  // Planos: cada estação até o destino da sua rota; cada mina com contrato até a rede própria.
  const stations = snap.buildings.filter((b) => b.type === 'station');
  const own = new Uint8Array(m.w * m.h);
  for (const b of stations) for (const i of ring(m, b)) own[i] = 1;
  for (let i = 0; i < own.length; i++) if (m.rail[i] === pid) own[i] = 1;
  const jobs = [];
  for (const b of stations) jobs.push({ key: 's' + b.id, starts: ring(m, b), rival: !g.s.eras, goal: () => routeGoal(g, (routeDef(g, b.route || defaultRoute(g, pid, b.type)) || {}).to) });
  for (const c of cityEntities(g)) {
    if (c.owner !== pid || c.city.kind === 'port' || !stations.some((s) => s.complete) || railLinked(g, c, pid)) continue;
    jobs.push({ key: 'c' + c.id, starts: ring(m, c), goal: () => own });
  }
  for (const j of jobs) {
    if (I.plans[j.key] && t < (I.planT[j.key] || 0)) continue;
    I.plans[j.key] = railPlan(g, pid, j.starts, j.goal(), !!j.rival) || [];   // a mina só vale ligada por trilho próprio
    I.planT[j.key] = t + 25;
  }
  for (const k of Object.keys(I.plans)) if (!jobs.some((j) => j.key === k)) { delete I.plans[k]; delete I.planT[k]; }

  // Canteiros abertos e equipe.
  const sites = [];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid && !e.complete && g.data.buildings[e.type].track) sites.push(e);
  const cost = getCost(g, pid, 'building', 'rail'), budget = { ...g.s.players[pid].resources };   // os comandos pagam depois: conta aqui o que já foi pedido
  let open = sites.length;
  const st = buildingStatus(g, pid, 'rail');
  for (const plan of Object.values(I.plans)) {
    for (const i of plan) {
      if (open >= L.railBatch || !st.ok || !Object.keys(cost).every((r) => (budget[r] || 0) >= cost[r])) break;
      if (m.rail[i] || sites.some((e) => e.y * w + e.x === i)) continue;
      const x = i % w, y = (i - x) / w;
      if (!placementStatus(g, pid, 'rail', x, y).ok) { I.planT[Object.keys(I.plans).find((k) => I.plans[k] === plan)] = 0; break; }   // o caminho fechou: refaz o plano
      enqueue(g, { type: 'build', player: pid, buildingType: 'rail', x, y, unitIds: [] });
      for (const r of Object.keys(cost)) budget[r] -= cost[r];
      sites.push({ x, y });
      open++;
    }
  }
  if (!sites.length) { I.crew = []; return; }
  // Equipe: até `crew` trabalhadores no trilho; quem está livre ou colhendo vai ao canteiro mais perto.
  const onTrack = snap.workers.filter((u) => u.order && u.order.type === 'build' && (u.order.track || (g.s.entities.get(u.order.target) && g.data.buildings[g.s.entities.get(u.order.target).type].track)));
  let need = Math.min(L.crew, sites.length) - onTrack.length;
  const real = sites.filter((e) => e.id);
  while (need > 0 && real.length) {
    const target = real[0];
    const u = pickBuilder(g, snap, { x: target.x + 0.5, y: target.y + 0.5 }, []);
    if (!u) break;
    enqueue(g, { type: 'gather', player: pid, unitIds: [u.id], targetId: target.id });   // ordem de obra no canteiro aberto
    snap.reserved.add(u.id);
    need--;
  }
}

// ------------------------------------------------------------------ rotas

// A rota que falta agora: a carga da vitória, o algodão das fábricas, o ferro dos trilhos, libras.
function bestRoute(g, pid, b, snap, taken = {}) {
  const res = g.s.players[pid].resources, cg = g.data.scenarios[g.s.scenarioId].cargo;
  const mills = snap.buildings.filter((x) => x.complete && g.data.buildings[x.type].converts);
  const cottonNeed = mills.reduce((a, x) => a + (g.data.buildings[x.type].converts.in.cotton || 0), 0) * 3;
  let best = null, bestScore = -Infinity;
  for (const id of routesOf(g, b)) {
    const r = routeDef(g, id);
    if (id !== b.route && !routeStatus(g, pid, b, id).ok) continue;
    let sc = 0;
    if (cg && cg.kind !== 'import' && r.give[cg.res]) sc += 3;
    if (cg && cg.kind === 'import' && r.get[cg.res]) sc += 3;
    if (r.get.cotton && mills.length && (res.cotton || 0) < cottonNeed) sc += 4;
    if (r.get.iron && (res.iron || 0) < 40) sc += 2;
    if (r.get.pounds && (res.pounds || 0) < 120) sc += 1.5;
    if (!Object.entries(r.give).every(([k, v]) => (res[k] || 0) >= v)) sc -= 2.5;
    const cargoRoute = cg && (cg.kind === 'import' ? r.get[cg.res] : r.give[cg.res]);
    sc -= (cargoRoute ? 0.3 : 0.8) * (taken[id] || 0);
    if (id === b.route) sc += 0.5;   // sem troca à toa
    if (sc > bestScore) { bestScore = sc; best = id; }
  }
  return bestScore > 0 ? best : null;
}

// ------------------------------------------------------------------ obras e coleta

// Distância a fábricas: quanto mais longe da fumaça, melhor a fazenda (até 9 tiles).
function smokeFree(g, x, y) {
  let d = 9;
  for (const e of g.s.entities.values()) if (e.kind === 'building' && g.data.buildings[e.type].converts) d = Math.min(d, Math.hypot(e.x - x, e.y - y));
  return d;
}

// Distância à fazenda mais perto (até 10): a fábrica longe dos campos.
function farmGap(g, x, y) {
  let d = 10;
  for (const e of g.s.entities.values()) if (e.kind === 'building' && g.data.buildings[e.type].farm) d = Math.min(d, Math.hypot(e.x - x, e.y - y));
  return d;
}

function assignWorkers(g, pid, snap, home, I) {
  const p = g.s.players[pid], res = p.resources;
  const has = (r) => !!nearestNode(g, r, home.x, home.y, 40, pid);
  const mills = snap.buildings.filter((b) => b.complete && g.data.buildings[b.type].converts).length;
  const cg = g.data.scenarios[g.s.scenarioId].cargo;
  const ratio = { food: 0.34, wood: 0.22, clay: 0.14, coal: 0 };
  if (has('coal')) ratio.coal = (cg && cg.res === 'coal') ? 0.4 : mills ? 0.22 : 0.08;
  if (res.wood > 500) ratio.wood *= 0.5;
  if (res.clay > 400) ratio.clay *= 0.5;
  if (res.food > 700) ratio.food *= 0.6;
  const total = snap.workers.length, counts = { food: 0, wood: 0, clay: 0, coal: 0 };
  for (const w of snap.workers) if (w.order && w.order.type === 'gather' && counts[w.order.res] !== undefined) counts[w.order.res]++;
  const sum = Object.values(ratio).reduce((a, v) => a + v, 0);
  const target = (r) => total * ratio[r] / sum;
  const targetOf = (r, w) => (r === 'food' ? foodTargetFor(g, pid, snap, home) : null) || nearestNode(g, r, w.x, w.y, 24, pid) || nearestNode(g, r, home.x, home.y, 40, pid);
  // Um por decisão sai do recurso que sobra para o que falta.
  const keys = Object.keys(counts).filter((r) => ratio[r] > 0);
  const short = keys.sort((a, b) => counts[a] - target(a) - (counts[b] - target(b)))[0];
  const over = keys.slice().sort((a, b) => counts[b] - target(b) - (counts[a] - target(a)))[0];
  if (short && over && short !== over && counts[over] - target(over) > 1.2 && target(short) - counts[short] > 1.2) {
    const mover = snap.workers.find((w) => w.order && w.order.type === 'gather' && w.order.res === over && !w.carry && !snap.reserved.has(w.id));
    const tgt = mover && targetOf(short, mover);
    if (mover && tgt) { enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: tgt.id }); snap.reserved.add(mover.id); counts[over]--; counts[short]++; }
  }
  for (const w of snap.workers) {
    if (w.order || snap.reserved.has(w.id)) continue;
    const pick = keys.slice().sort((a, b) => counts[a] / Math.max(0.1, target(a)) - counts[b] / Math.max(0.1, target(b)))[0] || 'food';
    const tgt = targetOf(pick, w) || targetOf('wood', w);
    if (!tgt) continue;
    counts[pick]++;
    enqueue(g, { type: 'gather', player: pid, unitIds: [w.id], targetId: tgt.id });
    if (tgt.kind === 'building') snap.reserved.add('farm:' + tgt.id);
  }
}

// Não usado fora daqui, mas útil aos testes: quantos braços a fábrica pede agora.
export { railPlan, ring, routeGoal };   // para os testes
export { railPolicy };   // a era 6 do mapa livre (rodada 38, ai/steam.js) assenta o trilho da estação à borda com o mesmo planejador
export function handsNow(g, pid) { return millHands(g, pid, g.data.buildings.mill || { hands: 0 }); }
export { findSpot };

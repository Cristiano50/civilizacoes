// Frota da IA (capítulo 4 e, com eras, a partir da era 4). era.js chama navyPolicy.
// Os comandos saem na mesma ordem de antes da partição. Quem desembarcou, o porto e o alvo
// ficam aqui; a onda por terra continua em ai.js.

import { enqueue } from '../core/sim.js';
import { unitStatus, techStatus, isResearching } from '../core/rules.js';
import { center } from '../core/state.js';
import { nearestFreeTile } from '../core/pathfinding.js';
import { hasChainVictory } from '../core/network.js';
import { cityEntities, provincesDef } from '../core/provinces.js';
import { hostile } from '../core/teams.js';
import { isVisibleTo } from '../core/systems.js';
import { eraOf } from '../core/eras.js';
import { navyDef, seaClosed, nearOwnPort, sameLand, seatsOf, seatsFree, isBoardable } from '../core/navy.js';
import { chainTowns } from './chain.js';
import { isJapan } from './powder.js';
import { power } from './ai.js';

// Capítulo 4: a frota (core/navy.js). Treina no Estaleiro e pesquisa as técnicas do mar. Perto da monção
// de sudoeste volta ao porto; fora dela acode a porto atacado e, com navios bastantes, vai à cidade da
// costa mais perto: primeiro as que a infantaria não alcança, depois as da cadeia, depois as outras.
function ownPorts(g, pid) {
  const out = [];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid && e.complete && (e.type === 'quay' || e.city)) out.push(center(e));
  return out;
}

function harbor(g, pid, ships) {
  const ports = ownPorts(g, pid);
  if (!ports.length) return null;
  const cx = ships.reduce((a, u) => a + u.x, 0) / ships.length, cy = ships.reduce((a, u) => a + u.y, 0) / ships.length;
  const near = ports.reduce((b, c) => (Math.hypot(c.x - cx, c.y - cy) < Math.hypot(b.x - cx, b.y - cy) ? c : b), ports[0]);
  return nearestFreeTile(g.s.map, Math.floor(near.x), Math.floor(near.y), 18, pid, 'naval');
}

function fleetTarget(g, pid, home) {
  const pr = g.s.provinces, neutral = pr ? pr.neutral : -1, m = g.s.map, ports = ownPorts(g, pid);
  if (!ports.length) return null;
  const chain = hasChainVictory(g) ? chainTowns(g) : null;
  const coastal = (b) => { const c = center(b); return m.dist[Math.floor(c.y) * m.w + Math.floor(c.x)] <= 9; };
  // Partida com eras (rodada 35): sem cidades da região, a frota vai ao cais e ao centro rivais junto da água.
  const list = [...cityEntities(g).filter((b) => b.owner !== pid), ...[...g.s.entities.values()].filter((e) => e.kind === 'building' && (e.type === 'quay' || (g.s.eras && e.type === 'center')) && e.owner !== pid && e.owner !== neutral && hostile(g, pid, e.owner))].filter(coastal);
  if (!list.length) return null;
  const score = (b) => {
    const c = center(b), far = Math.min(...ports.map((q) => Math.hypot(q.x - c.x, q.y - c.y)));
    return far + (b.city && b.owner === neutral ? 0 : g.s.eras && b.type === 'quay' ? 0 : 8) - (sameLand(g, home, c) ? 0 : 30) - (b.city && chain && chain.includes(b.city.id) ? 40 : 0);
  };
  return list.reduce((best, b) => (score(b) < score(best) || (score(b) === score(best) && b.id < best.id) ? b : best), list[0]);
}

// Quem desembarcou age sozinho: vai à cidade mais perto na mesma terra; sem alvo, fica onde está.
function overseasOrders(g, pid, snap) {
  const idle = snap.overseas.filter((u) => !u.order);
  if (!idle.length) return;
  const from = idle[0], list = cityEntities(g).filter((b) => b.owner !== pid && sameLand(g, from, center(b)));
  // Japão: sem cidade a tomar nesta terra, quem desceu vai à sede rival que estiver nela (a ilha de Tanegashima)
  if (!list.length && isJapan(g)) { const seat = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner !== pid && e.owner !== 0 && !g.s.players[e.owner].neutral && sameLand(g, from, center(e))); if (seat) enqueue(g, { type: 'attack', player: pid, unitIds: idle.map((u) => u.id), targetId: seat.id }); return; }
  if (!list.length) return;
  const far = (b) => { const c = center(b); return Math.hypot(c.x - from.x, c.y - from.y); };
  const goal = list.reduce((best, b) => (far(b) < far(best) || (far(b) === far(best) && b.id < best.id) ? b : best), list[0]);
  enqueue(g, { type: 'attack', player: pid, unitIds: idle.map((u) => u.id), targetId: goal.id });
}

// Soldados a pé do dono da cidade perto dela: navio não segura muro.
function soldiersOnLand(g, b) {
  const c = center(b), R = provincesDef(g).loyalty.radius;
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && !e.aboard && !e.ship && e.owner === b.owner && g.data.units[e.type].class === 'infantry' && Math.hypot(e.x - c.x, e.y - c.y) <= R) n++;
  return n;
}

// Força dos soldados de um dono a até R tiles de um ponto, fora dos navios (capítulo 4: quem defende a cidade colada à sede).
export function powerNear(g, owner, c, R) {
  let sum = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.owner !== owner || e.aboard || ['civilian', 'boat', 'caravan', 'train', 'siege', 'ship'].includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - c.x, e.y - c.y) <= R) sum += power(g, e);
  }
  return sum;
}

// Soldados rivais na mesma terra que a casa, vistos ou não (capítulo 4: quantos deixar em casa ao embarcar).
function foesOnLand(g, pid, home) {
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || e.owner === pid || e.owner === 0 || g.s.players[e.owner].neutral || ['civilian', 'boat', 'caravan', 'train', 'siege', 'ship'].includes(g.data.units[e.type].class)) continue;
    if (sameLand(g, home, e)) n++;
  }
  return n;
}

// A cidade fora da terra ligada mais perto de um porto meu: é aonde as tropas vão de navio. Sem cidade
// alheia por lá, vale uma cidade minha sem guarnição: quem desce a segura.
function overseasTarget(g, pid, home) {
  const m = g.s.map, ports = ownPorts(g, pid), P = provincesDef(g);
  if (!ports.length) return null;
  const coastal = (b) => { const c = center(b); return m.dist[Math.floor(c.y) * m.w + Math.floor(c.x)] <= 9; };
  const beyond = cityEntities(g).filter((b) => !sameLand(g, home, center(b)) && coastal(b));
  let list = beyond.filter((b) => b.owner !== pid);
  if (!list.length) list = beyond.filter((b) => soldiersOnLand(g, b) < P.loyalty.garrisonMin);
  if (!list.length) return null;
  const far = (b) => { const c = center(b); return Math.min(...ports.map((q) => Math.hypot(q.x - c.x, q.y - c.y))); };
  return list.reduce((best, b) => (far(b) < far(best) || (far(b) === far(best) && b.id < best.id) ? b : best), list[0]);
}

// Tropas pelo mar (ficha "Tropas a bordo"): escolhe soldados parados perto do Estaleiro, enche os navios
// livres, espera embarcar e manda desembarcar junto da cidade. Só para o que a infantaria não alcança.
function landingPolicy(g, pid, M, N, snap, home, t, season, next) {
  const L = N.landing, carried = (u) => !!u.cargo && u.cargo.length > 0, ids = (list) => list.map((u) => u.id);
  const ships = snap.ships.filter((u) => seatsOf(g, u) > 0);
  const sail = (list, goal) => { const c = center(goal); enqueue(g, { type: 'land', player: pid, unitIds: ids(list), x: c.x, y: c.y }); };
  const stop = () => { M.landing = null; M.landingAt = t + L.every; };
  if (M.landing) {
    const T = M.landing, group = ships.filter((u) => T.ships.includes(u.id));
    if (T.phase === 'load') {
      if (snap.boarding.length && t < T.until) return;
      const full = group.filter(carried), goal = g.s.entities.get(T.goal);
      if (!full.length || !goal) return stop();
      sail(full, goal);
      T.phase = 'sail';
    } else if (!group.some(carried)) stop();
    return;
  }
  if (t < L.at || t < (M.landingAt || 0)) return;
  if (season && next.sea === 'closed' && season.left <= N.homeBefore + 30) return;
  const goal = overseasTarget(g, pid, home);
  if (!goal) return;
  const waiting = ships.filter(carried);
  if (waiting.length) {   // voltaram da monção com gente a bordo: partem primeiro
    sail(waiting, goal);
    M.landing = { goal: goal.id, ships: ids(waiting), phase: 'sail' };
    return;
  }
  const quay = snap.buildings.find((b) => b.type === 'quay' && b.complete);
  if (!quay) return;
  const qc = center(quay), near = (u) => Math.hypot(u.x - qc.x, u.y - qc.y);
  let crew = snap.military.filter((u) => (!u.order || u.order.type === 'move') && isBoardable(g, u) && near(u) <= 26).sort((a, b) => near(a) - near(b) || a.id - b.id).slice(0, L.size);
  // Difícil: fica em casa ao menos L.keep dos soldados rivais na mesma terra (medido no estreito: embarcava 6 de 9 com 17
  // rivais do mesmo lado do mar; a sede caiu, e os que desceram ficaram parados em Sumatra).
  if (L.keep) crew = crew.slice(0, Math.max(0, snap.military.filter((u) => !u.aboard && sameLand(g, home, u)).length - Math.ceil(L.keep * foesOnLand(g, pid, home))));
  if (crew.length < L.min) return;
  const boats = ships.filter((u) => !u.order || u.order.type !== 'attack').sort((a, b) => seatsOf(g, b) - seatsOf(g, a) || near(a) - near(b) || a.id - b.id);
  const T = { goal: goal.id, ships: [], phase: 'load', until: t + L.wait };
  let rest = crew;
  for (const b of boats) {
    if (!rest.length) break;
    const n = seatsFree(g, b);
    if (n <= 0) continue;
    enqueue(g, { type: 'board', player: pid, unitIds: ids(rest.slice(0, n)), shipId: b.id });
    rest = rest.slice(n);
    T.ships.push(b.id);
  }
  if (T.ships.length) M.landing = T;
}

export function navyPolicy(g, pid, M, d, snap, home, t, season, spare) {
  const N = d.navy, s = g.s, p = s.players[pid];
  // Uma técnica do mar por vez, na ordem do nível; as que a facção não pode ter ficam de fora.
  // Enquanto a vez é de uma técnica sem recursos, os navios esperam, depois da frota mínima.
  let techDue = false;
  for (const tech of N.techs) {
    if (p.techs[tech.id] || t < tech.at) continue;
    if (isResearching(g, pid, tech.id)) break;
    const st = techStatus(g, pid, tech.id);
    if (st.hidden) continue;
    const b = snap.buildings.find((x) => x.complete && x.queue.length < 4 && (g.data.buildings[x.type].researches || []).includes(tech.id));   // a fila de navios não pode barrar a pesquisa
    if (b && st.ok) enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech.id });
    else if (b) techDue = true;
    break;
  }
  const quays = snap.buildings.filter((b) => b.type === 'quay' && b.complete);
  const queued = (type) => quays.reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && (!type || x.type === type)).length, 0);
  const fleet = snap.ships.length + queued();
  const want = Math.min(N.max, N.base + Math.floor(Math.max(0, t - N.from) * N.perMin / 60));
  const modern = !!s.eras && eraOf(g, pid) >= ((g.data.eras && g.data.eras.ai && g.data.eras.ai.modernFleetFrom) || Infinity);
  for (const q of quays) {
    if (q.queue.length >= 2 || fleet >= want || p.hungry || (techDue && fleet >= N.base)) continue;
    const naus = snap.ships.filter((u) => u.type === 'nau').length + queued('nau');
    const nauTurn = !!p.techs.bombards && naus * N.nauEvery <= fleet;
    // Era 10 (rodada 44): a fragata no lugar da nau e do dhow, e um submarino a cada três navios, com a técnica dele.
    const frigate = unitStatus(g, pid, 'frigate').ok, subs = snap.ships.filter((u) => u.type === 'submarine').length + queued('submarine');
    const subTurn = !!p.techs.nuclearSubs && subs * 3 < fleet;
    // Era 10 (rodada 46; data/eras.json, ai.modernFleetFrom): só a fragata e o submarino; sem eles à mão, a frota espera.
    // Sem isso, sem a técnica da fragata ou sem os 40 de cobre dela na hora, saíam naus e dhows da era 4: de 120 a 230 de
    // cobre por cidade numa partida, num cobre que chega a uns 45 por minuto (medido).
    if (modern && !frigate && !(subTurn && unitStatus(g, pid, 'submarine').ok)) continue;
    if (!frigate && nauTurn && !unitStatus(g, pid, 'nau').ok && fleet >= N.base && t >= N.from + 120) continue;   // a vez da nau: junta madeira e ouro para ela
    const type = subTurn && unitStatus(g, pid, 'submarine').ok ? 'submarine' : frigate ? 'frigate' : nauTurn && unitStatus(g, pid, 'nau').ok ? 'nau' : unitStatus(g, pid, 'dhow').ok ? 'dhow' : 'prau';
    if (unitStatus(g, pid, type).ok && (type === 'nau' || spare('unit', type))) enqueue(g, { type: 'train', player: pid, buildingId: q.id, unitType: type });
  }
  if (t < (M.navyAt || 0)) return;
  M.navyAt = t + N.think;
  overseasOrders(g, pid, snap);
  if (!snap.ships.length) return;
  const ids = (list) => list.map((u) => u.id);
  const goHome = (list) => {
    const away = list.filter((u) => !nearOwnPort(g, u, navyDef(g).portRadius - 1));
    if (!away.length) return;
    const spot = harbor(g, pid, away);
    if (spot) enqueue(g, { type: 'move', player: pid, unitIds: ids(away), x: spot.x + 0.5, y: spot.y + 0.5 });
  };
  // A monção vem ou já chegou: todos para o porto.
  const next = season && g.data.seasons.phases[(season.index + 1) % g.data.seasons.phases.length];
  if (seaClosed(g) || (season && next.sea === 'closed' && season.left <= N.homeBefore)) { goHome(snap.ships); M.fleetGoal = null; M.landing = null; return; }
  if (N.landing) landingPolicy(g, pid, M, N, snap, home, t, season, next);
  const warships = M.landing ? snap.ships.filter((u) => !M.landing.ships.includes(u.id)) : snap.ships;
  if (!warships.length) return;
  // Navio rival perto de um porto meu.
  const vis = p.visible, ports = ownPorts(g, pid);
  let foe = null, foeD = Infinity;
  for (const e of s.entities.values()) {
    if (e.kind !== 'unit' || !e.ship || e.owner === pid || !vis[Math.floor(e.y) * s.map.w + Math.floor(e.x)] || (g.data.units[e.type].stealth && !isVisibleTo(g, pid, e))) continue;   // era 10 (rodada 44): o submarino escondido não conta
    const dd = Math.min(...ports.map((c) => Math.hypot(c.x - e.x, c.y - e.y)));
    if (dd <= N.guard && dd < foeD) { foe = e; foeD = dd; }
  }
  if (foe) {
    const free = warships.filter((u) => !u.order || u.order.type !== 'attack');
    if (free.length) enqueue(g, { type: 'attack', player: pid, unitIds: ids(free), targetId: foe.id });
    return;
  }
  // Frota muito ferida volta para consertar e só sai de novo refeita.
  const health = warships.reduce((a, u) => a + u.hp / g.data.units[u.type].hp, 0) / warships.length;
  if (M.fleetRepair && health >= 0.8) M.fleetRepair = false;
  if (M.fleetGoal && N.retreatAt && health < N.retreatAt) { M.fleetRepair = true; M.fleetGoal = null; }
  if (M.fleetRepair) { goHome(warships); return; }
  let goal = M.fleetGoal ? s.entities.get(M.fleetGoal) : null;
  if (!goal || goal.owner === pid) {
    M.fleetGoal = null;
    if (warships.length < N.wave + (M.fleetWave || 0) * N.waveGrowth) return;
    goal = fleetTarget(g, pid, home);
    if (!goal) return;
    M.fleetGoal = goal.id;
    M.fleetWave = (M.fleetWave || 0) + 1;
  }
  const c = center(goal), spot = nearestFreeTile(s.map, Math.floor(c.x), Math.floor(c.y), 18, pid, 'naval');
  const free = warships.filter((u) => !u.order || u.order.type !== 'attack');
  if (spot && free.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: ids(free), x: spot.x + 0.5, y: spot.y + 0.5 });
}

// IA do capítulo 7 (rodada 49): a corrida espacial, sem exército (ai.js chama spaceTick quando o cenário tem `space`).
// Age só por comandos, como o jogador: trabalhadores, casas e fazendas; um Depósito junto do ferro e outro junto do
// petróleo; a Base de lançamento; as estações terrenas que a meta pede (para a viagem à Lua, uma em cada terço do mapa,
// porque cada estação só vê a Lua num terço da volta); as pesquisas da lista, na ordem; e a carga da missão sempre que
// a base está livre, a confiabilidade passa do mínimo do nível e o estoque dá. Os níveis mudam só decisões (quantos
// trabalhadores, quando pesquisar, que confiabilidade esperar), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { buildingStatus, unitStatus, techStatus, popUsed, popCap, countBuildings } from '../core/rules.js';
import { nearestNode } from '../core/systems.js';
import { center } from '../core/state.js';
import { tryBuild, foodTargetFor, queueLen, underConstruction } from './ai.js';
import { spaceDef, spaceOf, reliability, stations } from '../core/space.js';

// workers: [no começo, a mais por minuto, teto]; techAt: primeira pesquisa (s); minRel: a confiabilidade que o nível
// espera antes de lançar (cai a cada falha, porque cada falha ensina); waitOrbit: até quando (s) a transmissão espera a
// órbita melhor antes do primeiro satélite de comunicação; sats: quantos satélites de órbita baixa sem a órbita melhor.
export const SPACE_AI = {
  easy: { workers: [10, 3, 22], think: 3, techAt: 60, minRel: 0, waitOrbit: 0, sats: 2, skip: ['spStaticFire', 'spGuidance', 'spDocking'] },
  normal: { workers: [12, 5, 28], think: 2, techAt: 20, minRel: 0.55, waitOrbit: 420, sats: 3, skip: [] },
  hard: { workers: [14, 7, 34], think: 1, techAt: 5, minRel: 0.65, waitOrbit: 600, sats: 4, skip: [] },
};
const TECHS = ['spRocket', 'spTelemetry', 'spStaticFire', 'spStations', 'spTransistor', 'spGeo', 'spMolniya', 'spHeavyRocket', 'spLunarModule', 'spGuidance', 'spAllUp', 'spAgc', 'spDocking'];
const PAYLOAD_UNIT = { orbit: 'satellite', link: 'comsat', moon: 'moonRocket' };

export function spaceTick(g, pid, d, M, snap, home, t) {
  const S = spaceDef(g), p = g.s.players[pid], lv = SPACE_AI[p.aiLevel || g.s.difficulty] ? p.aiLevel || g.s.difficulty : 'normal';
  const L = SPACE_AI[lv], A = (M.space ||= {});
  if (t < (A.next || 0)) return;
  A.next = t + L.think;
  const res = p.resources, n = (type) => countBuildings(g, pid, type);
  const can = (type) => buildingStatus(g, pid, type).ok;

  // 1) Trabalhadores
  const want = Math.min(L.workers[2], L.workers[0] + Math.floor(t * L.workers[1] / 60));
  // A reserva cresce com os trabalhadores: sem ela, o difícil treinava mais depressa do que as fazendas davam e passava
  // fome entre os 2 e os 4,5 min da missão 2 (rodada 49).
  if (snap.workers.length + queueLen(snap, 'center') < want && snap.home.queue.length < 2 && unitStatus(g, pid, 'worker').ok && res.food >= 60 + 3 * snap.workers.length) {
    enqueue(g, { type: 'train', player: pid, buildingId: snap.home.id, unitType: 'worker' });
  }
  // 2) Casas
  if (popCap(g, pid) - popUsed(g, pid) <= 3 && popCap(g, pid) < 120 && !underConstruction(snap, 'house')) tryBuild(g, pid, snap, 'house', home, { minR: 3, maxR: 14 });

  // 3) Obras, uma por decisão
  let built = false;
  const farms = snap.buildings.filter((b) => g.data.buildings[b.type].farm).length;
  if (farms < Math.ceil(snap.workers.length / 5) && res.food < 400 && can('farm')) built = tryBuild(g, pid, snap, 'farm', home, { minR: 3, maxR: 12 });
  for (const r of ['iron', 'oil']) {   // o Depósito junto do ferro e do petróleo: o trabalhador não atravessa o mapa a cada carga
    if (built) break;
    const node = nearestNode(g, r, home.x, home.y, 40, pid);
    if (!node || Math.hypot(node.x - home.x, node.y - home.y) < 9) continue;
    const near = snap.buildings.some((b) => (b.type === 'storehouse' || b.type === 'center') && Math.hypot(center(b).x - node.x, center(b).y - node.y) <= 7);
    if (!near && !underConstruction(snap, 'storehouse') && can('storehouse')) built = tryBuild(g, pid, snap, 'storehouse', { x: node.x + 0.5, y: node.y + 0.5 }, { minR: 2, maxR: 6 });
  }
  if (!built && !n('launchSite') && can('launchSite')) built = tryBuild(g, pid, snap, 'launchSite', home, { minR: 5, maxR: 14, builders: 3 });
  if (!built && S.goal === 'moon' && !underConstruction(snap, S.station || 'radar') && can(S.station || 'radar')) {
    // Para a viagem à Lua, uma estação em cada terço do mapa, a partir da primeira.
    const st = stations(g, pid), W = g.s.map.w, first = st[0] || home;
    for (let k = 1; k <= 2 && !built; k++) {
      const x = ((first.x + k * W / 3) % W + W) % W, y = g.s.map.h / 2 + (first.y < g.s.map.h / 2 ? -10 : 10);
      if (st.some((c) => Math.min(Math.abs(c.x - x), W - Math.abs(c.x - x)) <= W / 10)) continue;
      built = tryBuild(g, pid, snap, S.station || 'radar', { x: Math.max(6, Math.min(W - 6, x)), y }, { minR: 0, maxR: 10, builders: 2 });
    }
  }

  // 4) Pesquisas, na ordem, uma por prédio livre
  if (t >= L.techAt) {
    const busy = new Set();
    for (const tech of TECHS) {
      if (L.skip.includes(tech)) continue;
      const st = techStatus(g, pid, tech);
      if (st.done || st.busy || st.hidden || !st.ok) continue;
      const b = snap.buildings.find((x) => x.complete && x.queue.length === 0 && !busy.has(x.id) && (g.data.buildings[x.type].researches || []).includes(tech));
      if (b) { enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech }); busy.add(b.id); }
    }
  }

  // 5) A carga da missão
  const pad = snap.buildings.find((b) => b.type === 'launchSite' && b.complete);
  const unit = PAYLOAD_UNIT[S.goal], sp = spaceOf(g, pid);
  if (pad && !pad.queue.length && unit && unitStatus(g, pid, unit).ok && sp && !sp.done) {
    const minRel = Math.max(0, L.minRel - 0.08 * (sp.fails || 0));
    // Sem pesquisa que ainda suba a chance desta carga, esperar não adianta: no Sputnik, o teto sem falhas é 55%, abaixo do
    // mínimo do difícil. A margem cobre a soma em ponto flutuante (0,25 + 3 × 0,1 dá 0,5499...).
    const payload = g.data.units[unit].payload;
    const more = Object.entries(g.data.techs).some(([id, tt]) => !L.skip.includes(id) && (tt.effects || []).some((ef) => ef.type === 'reliability' && (!ef.payload || ef.payload === payload)) && ((st) => !st.hidden && !st.done)(techStatus(g, pid, id)));
    let go = reliability(g, pid, unit) >= minRel - 1e-9 || !more || t > 900;
    if (S.goal === 'link') {
      const better = ['spGeo', 'spMolniya'].some((x) => p.techs[x]), coming = ['spGeo', 'spMolniya'].some((x) => { const st = techStatus(g, pid, x); return !st.hidden && !st.done; });
      const lows = sp.sats.filter((x) => x.kind === 'low').length;
      if (!better && coming && t < L.waitOrbit && lows >= 1) go = false;   // um de órbita baixa já passa; espera a órbita melhor
      if (!better && lows >= L.sats) go = false;
      // Um geoestacionário fica sempre sobre as estações; o de órbita Molniya some parte da volta, e dois em fases diferentes
      // cobrem quase o tempo todo (a constelação soviética tinha três ou quatro).
      const kept = sp.sats.filter((x) => x.kind !== 'low').length;
      if (better && kept >= (p.techs.spGeo ? 1 : 2)) go = false;
    }
    if (go) enqueue(g, { type: 'train', player: pid, buildingId: pad.id, unitType: unit });
  }

  // 6) Coleta
  assignWorkers(g, pid, snap, home);
}

// A divisão dos trabalhadores entre comida, madeira, barro, ferro e petróleo; um por decisão sai do que sobra.
function assignWorkers(g, pid, snap, home) {
  const res = g.s.players[pid].resources;
  const has = (r) => !!nearestNode(g, r, home.x, home.y, 45, pid);
  const ratio = { food: 0.26, wood: 0.16, clay: 0.12, iron: has('iron') ? 0.26 : 0, oil: has('oil') ? 0.2 : 0 };
  if (res.wood > 500) ratio.wood *= 0.5;
  if (res.clay > 400) ratio.clay *= 0.5;
  if (res.food > 700) ratio.food *= 0.6;
  if (res.iron > 700) ratio.iron *= 0.6;
  if (res.oil > 600) ratio.oil *= 0.6;
  const counts = { food: 0, wood: 0, clay: 0, iron: 0, oil: 0 }, total = snap.workers.length;
  for (const w of snap.workers) if (w.order && w.order.type === 'gather' && counts[w.order.res] !== undefined) counts[w.order.res]++;
  const sum = Object.values(ratio).reduce((a, v) => a + v, 0) || 1, target = (r) => total * ratio[r] / sum;
  const targetOf = (r, w) => (r === 'food' ? foodTargetFor(g, pid, snap, home) : null) || nearestNode(g, r, w.x, w.y, 24, pid) || nearestNode(g, r, home.x, home.y, 45, pid);
  const keys = Object.keys(counts).filter((r) => ratio[r] > 0);
  const short = keys.slice().sort((a, b) => counts[a] - target(a) - (counts[b] - target(b)))[0];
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

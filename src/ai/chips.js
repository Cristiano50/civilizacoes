// IA do capítulo 8 (rodada 50): a corrida dos chips, sem exército (ai.js chama chipsTick quando o cenário tem `chips`).
// Age só por comandos, como o jogador: trabalhadores, casas e fazendas; reservatórios que acompanham as fábricas; as
// Fábricas de chips que o nível pede; as pesquisas da lista, na ordem; e um lote em cada fábrica livre. Com encomenda
// aberta, o lote é o que mais chips bons dá por segundo entre os nós que a atendem; sem ela, o que mais capital dá. Um nó
// novo ganha alguns lotes de aprendizado numa fábrica, para o rendimento subir. Os níveis mudam só decisões (quantos
// trabalhadores e fábricas, quando pesquisar, quantos lotes de aprendizado), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { buildingStatus, unitStatus, techStatus, popUsed, popCap, countBuildings, getCost, exchangeStatus } from '../core/rules.js';
import { nearestNode } from '../core/systems.js';
import { tryBuild, foodTargetFor, queueLen, underConstruction, resumeOrphan } from './ai.js';
import { chipsDef, chipsOf, chipYield, chipPrice, diesOf, fabHeld, scrapOdds } from '../core/chips.js';

// workers: [no começo, a mais por minuto, teto]; techAt: primeira pesquisa (s); fabs: quantas Fábricas de chips; ramp:
// lotes de aprendizado num nó novo; water: reservatórios por fábrica (mais um); reserve: lotes de capital guardados por
// fábrica.
export const CHIPS_AI = {
  easy: { workers: [10, 3, 20], think: 3, techAt: 60, fabs: 1, ramp: 1, water: 1.2, reserve: 2, skip: ['cpSpc', 'cpRecycle', 'cpPackaging'] },
  normal: { workers: [12, 4, 26], think: 2, techAt: 20, fabs: 2, ramp: 2, water: 1.4, reserve: 2, skip: [] },
  hard: { workers: [14, 6, 30], think: 1, techAt: 5, fabs: 3, ramp: 3, water: 1.5, reserve: 1, skip: [] },
};
// A ordem das pesquisas: os nós de cada missão e o que eles pedem primeiro, depois o que sobe o rendimento. As técnicas de
// outra missão ficam escondidas (scenario.techsOff) e saem da conta.
const TECHS = ['nd800', 'nd90', 'cpEuv', 'nd5', 'nd600', 'nd45', 'nd3', 'cpGaa', 'nd2', 'cpSpc', 'cpCleanroom', 'cpWafer200', 'cpWafer300', 'cpLocal', 'cpRecycle', 'cpYieldTeam', 'cpPackaging'];

export function chipsTick(g, pid, d, M, snap, home, t) {
  const S = chipsDef(g), p = g.s.players[pid], lv = CHIPS_AI[p.aiLevel || g.s.difficulty] ? p.aiLevel || g.s.difficulty : 'normal';
  const L = CHIPS_AI[lv], A = (M.chips ||= {});
  if (t < (A.next || 0)) return;
  A.next = t + L.think;
  const res = p.resources, n = (type) => countBuildings(g, pid, type);
  const can = (type) => buildingStatus(g, pid, type).ok;

  // 1) Trabalhadores, com a reserva de alimento que cresce com eles (a mesma do capítulo 7).
  const want = Math.min(L.workers[2], L.workers[0] + Math.floor(t * L.workers[1] / 60));
  if (snap.workers.length + queueLen(snap, 'center') < want && snap.home.queue.length < 2 && unitStatus(g, pid, 'worker').ok && res.food >= 60 + 3 * snap.workers.length) {
    enqueue(g, { type: 'train', player: pid, buildingId: snap.home.id, unitType: 'worker' });
  }
  // 2) Casas
  if (popCap(g, pid) - popUsed(g, pid) <= 3 && popCap(g, pid) < 120 && !underConstruction(snap, 'house')) tryBuild(g, pid, snap, 'house', home, { minR: 3, maxR: 14 });

  // A reserva de capital: o lote mais caro já liberado, duas vezes por fábrica pronta. As obras e as pesquisas que pagam em
  // capital só saem com a reserva guardada; sem ela, a IA gastava tudo nas pesquisas do começo, ficava sem lote e, sem
  // lote, sem venda, e as duas passavam 28 min paradas na missão 1 (rodada 50).
  const fabsDone = snap.buildings.filter((b) => b.type === 'fab' && b.complete);
  const known = (g.data.buildings.fab.trains || []).filter((u) => g.data.units[u] && !unitStatus(g, pid, u).hidden && (g.data.units[u].requires || []).every((r) => p.techs[r]));
  const reserve = Math.max(60, L.reserve * Math.max(0, ...known.map((u) => getCost(g, pid, 'unit', u).capital || 0)) * Math.max(1, fabsDone.length));
  const spare = (cost) => (res.capital || 0) - ((cost && cost.capital) || 0) >= reserve;

  // 3) Um lote em cada fábrica livre, antes de qualquer gasto.
  const ch = chipsOf(g, pid), open = g.s.chips && g.s.chips.open;
  const idle = fabsDone.filter((b) => !b.queue.length && !fabHeld(g, b));
  if (idle.length && ch) {
    const lots = known.filter((u) => unitStatus(g, pid, u).ok);
    const per = (u) => chipYield(g, pid, u) * (1 - scrapOdds(g, pid, u)) * diesOf(g, pid, u) / g.data.units[u].trainTime;   // chips bons por segundo
    const profit = (u) => per(u) * chipPrice(g, pid, u) - (getCost(g, pid, 'unit', u).capital || 0) / g.data.units[u].trainTime;
    const top = lots.slice().sort((a, b) => g.data.units[b].lot.tier - g.data.units[a].lot.tier)[0];
    let ramped = false;
    for (const b of idle) {
      let pick = null;
      // O nó mais novo ainda sem os lotes de aprendizado do nível: uma fábrica por decisão aprende nele.
      if (!ramped && top && (ch.byUnit[top] || 0) < L.ramp && (!open || g.data.units[top].lot.tier >= open.tier)) { pick = top; ramped = true; }
      if (!pick && open) pick = lots.filter((u) => g.data.units[u].lot.tier >= open.tier).sort((a, b) => per(b) - per(a))[0] || null;
      if (!pick) pick = lots.slice().sort((a, b) => profit(b) - profit(a))[0] || null;
      if (!pick || !unitStatus(g, pid, pick).ok) break;
      enqueue(g, { type: 'train', player: pid, buildingId: b.id, unitType: pick });
      break;   // um lote por decisão: o custo do próximo é conferido de novo
    }
  }

  // 4) Com o capital abaixo da reserva, o que sobra de madeira, barro ou comida vai ao Mercado, um lote por vez.
  if ((res.capital || 0) < reserve + 40 && t >= (A.sellAt || 0)) {
    const give = ['wood', 'clay', 'food'].filter((r) => (res[r] || 0) >= (r === 'food' ? 700 : 450)).sort((a, b) => res[b] - res[a])[0];
    if (give && exchangeStatus(g, pid, give, 'capital').ok) { enqueue(g, { type: 'exchange', player: pid, give, get: 'capital' }); A.sellAt = t + 4; }
  }

  // 5) Obras, uma por decisão: fazendas, reservatórios e, com a reserva guardada, fábricas.
  let built = false;
  const farms = snap.buildings.filter((b) => g.data.buildings[b.type].farm).length;
  if (farms < Math.ceil(snap.workers.length / 5) && res.food < 400 && can('farm')) built = tryBuild(g, pid, snap, 'farm', home, { minR: 3, maxR: 12 });
  const fabs = n('fab'), wells = n('reservoir');
  if (!built && wells < Math.ceil(L.water * Math.max(1, fabs)) + 1 && res.water < 400 && !underConstruction(snap, 'reservoir') && can('reservoir')) built = tryBuild(g, pid, snap, 'reservoir', home, { minR: 4, maxR: 14 });
  // Perto da sede, entre o rio, o mar e os bosques, às vezes não cabe uma obra de 3 tiles (missão 2, semente 2: Taiwan ficou
  // com uma fábrica só); então ela procura mais longe.
  if (!built && fabs < L.fabs && !underConstruction(snap, 'fab') && can('fab') && (fabs === 0 || spare(getCost(g, pid, 'building', 'fab')))) built = tryBuild(g, pid, snap, 'fab', home, { minR: 5, maxR: 15, builders: 3 }) || tryBuild(g, pid, snap, 'fab', home, { minR: 12, maxR: 24, builders: 3 });

  // 6) Pesquisas, na ordem, uma por prédio livre, só com a reserva guardada.
  if (t >= L.techAt) {
    const busy = new Set();
    let left = res.capital || 0;
    for (const tech of TECHS) {
      if (L.skip.includes(tech) || !g.data.techs[tech]) continue;
      const st = techStatus(g, pid, tech);
      if (st.done || st.busy || st.hidden || !st.ok) continue;
      const cost = getCost(g, pid, 'tech', tech).capital || 0;
      if (left - cost < reserve) continue;
      const b = snap.buildings.find((x) => x.complete && x.queue.length === 0 && !busy.has(x.id) && x.type !== 'fab' && (g.data.buildings[x.type].researches || []).includes(tech));
      if (b) { enqueue(g, { type: 'research', player: pid, buildingId: b.id, techId: tech }); busy.add(b.id); left -= cost; }
    }
  }

  // 7) A obra largada volta a ter construtor (a mesma regra da IA das eras), e o resto vai à coleta.
  resumeOrphan(g, pid, snap);
  assignWorkers(g, pid, snap, home);
}

// A divisão dos trabalhadores entre comida, madeira e barro; um por decisão sai do que sobra.
function assignWorkers(g, pid, snap, home) {
  const res = g.s.players[pid].resources;
  const ratio = { food: 0.42, wood: 0.3, clay: 0.28 };
  if (res.wood > 600) ratio.wood *= 0.5;
  if (res.clay > 600) ratio.clay *= 0.5;
  if (res.food > 700) ratio.food *= 0.6;
  const counts = { food: 0, wood: 0, clay: 0 }, total = snap.workers.length;
  for (const w of snap.workers) if (w.order && w.order.type === 'gather' && counts[w.order.res] !== undefined) counts[w.order.res]++;
  const sum = Object.values(ratio).reduce((a, v) => a + v, 0) || 1, target = (r) => total * ratio[r] / sum;
  const targetOf = (r, w) => (r === 'food' ? foodTargetFor(g, pid, snap, home) : null) || nearestNode(g, r, w.x, w.y, 24, pid) || nearestNode(g, r, home.x, home.y, 45, pid);
  const keys = Object.keys(counts);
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

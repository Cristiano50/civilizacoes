// IA da era 6 do mapa livre (rodada 38; Parte 7 de docs/MULTIJOGADOR.md). ai/era.js chama steamTick quando a cidade está
// na era 6. Age só por comandos, como o jogador: a estação junto do veio de carvão mais perto de casa (ela recebe o
// carvão e é o começo do trilho); trabalhadores no carvão; o trilho da estação até a borda do mapa, com o mesmo
// planejador do capítulo 5 (ai/industry.js, railPolicy); a rota do trem pelo que falta; e o canhão na Oficina, um para
// cada tantos soldados. O fuzileiro sai do quartel pela escolha de sempre (ai.js, seção 6), no lugar do lanceiro.
// Os níveis mudam só decisões (quantos no carvão e no trilho, a proporção de canhões), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { buildingStatus, unitStatus } from '../core/rules.js';
import { nearestNode } from '../core/systems.js';
import { routeStatus } from '../core/trade.js';
import { tryBuild, underConstruction } from './ai.js';
import { railPolicy } from './industry.js';

// coal: trabalhadores nos veios; railBatch e crew: canteiros de trilho abertos de uma vez e trabalhadores no trilho
// (como no capítulo 5); cannons: um canhão para cada tantos soldados; keepCoal: o carvão guardado para canhões e
// pesquisas antes de vender; think: segundos entre decisões.
export const STEAM = {
  easy: { coal: 2, railBatch: 4, crew: 2, cannons: 6, keepCoal: 40, think: 3 },
  normal: { coal: 3, railBatch: 6, crew: 3, cannons: 5, keepCoal: 60, think: 2 },
  hard: { coal: 4, railBatch: 8, crew: 4, cannons: 4, keepCoal: 80, think: 1 },
};

export function steamTick(g, pid, d, M, snap, home, t, spare) {
  const p = g.s.players[pid], lv = STEAM[p.aiLevel || g.s.difficulty] ? p.aiLevel || g.s.difficulty : 'normal';
  const L = STEAM[lv];
  const S = (M.steam ||= { plans: {}, planT: {}, crew: [], switchT: 0 });
  if (t < (S.next || 0)) return;
  S.next = t + L.think;
  const res = p.resources;
  const seam = nearestNode(g, 'coal', home.x, home.y, 30, pid);

  // 1) A estação junto do veio mais perto de casa: recebe o carvão e é o começo do trilho até a borda.
  const stations = snap.buildings.filter((b) => b.type === 'station');
  if (!stations.length && seam && buildingStatus(g, pid, 'station').ok && !underConstruction(snap, 'station')) {
    tryBuild(g, pid, snap, 'station', { x: seam.x + 0.5, y: seam.y + 0.5 }, { minR: 1, maxR: 6, builders: 2 });
  }
  const station = stations.find((b) => b.complete);

  // 2) Carvão: até L.coal trabalhadores nos veios perto da estação, tirados da madeira ou do barro, um por decisão.
  if (station) {
    const onCoal = snap.workers.filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'coal').length;
    const target = nearestNode(g, 'coal', station.x + 1, station.y + 1, 16, pid);
    if (target && onCoal < L.coal) {
      const free = (u) => !snap.reserved.has(u.id) && !u.carry;
      const mover = snap.workers.find((u) => free(u) && !u.order) || snap.workers.find((u) => free(u) && u.order && u.order.type === 'gather' && (u.order.res === 'wood' || u.order.res === 'clay'));
      if (mover) { enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: target.id }); snap.reserved.add(mover.id); }
    }
  }

  // 3) O trilho da estação até a borda do mapa (o planejador do capítulo 5, que na era 6 só usa trilho próprio).
  if (g.s.map.rail && stations.length) railPolicy(g, pid, L, S, snap, t);

  // 4) A rota do trem pelo que falta, com folga para não trocar a cada viagem: madeira abaixo de 300 até passar de 600;
  // cobre com o carvão que sobra do guardado para canhões e pesquisas, abaixo de 250 até passar de 400. Sem falta, o
  // trem para e o carvão fica (rodada 39: com a rota mantida, a IA juntava até 5 mil de madeira e mil de cobre sem uso).
  if (station) {
    const wood = res.wood || 0, coal = res.coal || 0, copper = res.copper || 0, on = station.route || null;
    const wantWood = coal >= 20 && (wood < 300 || (on === 'timberRail' && wood < 600));
    const wantCopper = coal >= 40 + L.keepCoal && (copper < 250 || (on === 'coalExport' && copper < 400));
    const want = wantWood ? 'timberRail' : wantCopper ? 'coalExport' : null;
    if (want !== on && t >= S.switchT && (!want || routeStatus(g, pid, station, want).ok)) {
      enqueue(g, { type: 'setRoute', player: pid, buildingId: station.id, route: want });
      S.switchT = t + 30;
    }
  }

  // 5) Canhões na Oficina: um para cada L.cannons soldados, fora da poupança (spare) e sem passar do teto do exército.
  const shop = snap.buildings.find((b) => b.type === 'workshop' && b.complete);
  if (shop && shop.queue.length === 0 && unitStatus(g, pid, 'cannon').ok && snap.military.length < d.armyMax) {
    const guns = snap.military.filter((u) => u.type === 'cannon').length;
    if ((guns + 1) * L.cannons <= snap.military.length + 1 && spare('unit', 'cannon')) {
      enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: 'cannon' });
    }
  }
}

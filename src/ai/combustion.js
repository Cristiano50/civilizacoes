// IA da era 7 do mapa livre (rodada 40; Parte 8 de docs/MULTIJOGADOR.md). ai/era.js chama oilTick quando a cidade está na
// era 7, depois do steamTick da era 6. Age só por comandos, como o jogador: um Armazém junto dos poços de petróleo, que
// ficam a 12 a 16 tiles de casa; trabalhadores nos poços; e, na Oficina, o carro blindado, um para cada tantos
// soldados, e o caminhão, um para cada tantos soldados a pé, até o teto do nível. A metralhadora sai do quartel pela
// escolha de soldados (ai.js, seção 6), e os caminhões levam a infantaria das ondas (motorWave, neste arquivo).
// Os níveis mudam só decisões (quantos no petróleo, a proporção de carros e de caminhões), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { unitStatus, buildingStatus } from '../core/rules.js';
import { nearestNode } from '../core/systems.js';
import { seatsFree, isBoardable } from '../core/navy.js';
import { tryBuild, underConstruction, rallyPoint } from './ai.js';

// oil: trabalhadores nos poços; cars: um carro blindado para cada tantos soldados; trucks: caminhões no máximo;
// perTruck: soldados a pé para cada caminhão; think: segundos entre decisões.
export const MOTOR = {
  easy: { oil: 2, cars: 6, trucks: 1, perTruck: 8, think: 3 },
  normal: { oil: 3, cars: 5, trucks: 2, perTruck: 6, think: 2 },
  hard: { oil: 3, cars: 4, trucks: 3, perTruck: 5, think: 1 },
};

export function motorLevel(g, pid) {
  const p = g.s.players[pid];
  return MOTOR[p.aiLevel || g.s.difficulty] || MOTOR.normal;
}

export function oilTick(g, pid, d, M, snap, home, t, spare) {
  const L = motorLevel(g, pid);
  const S = (M.motor ||= {});
  if (t < (S.next || 0)) return;
  S.next = t + L.think;

  // 1) Petróleo: o poço mais perto de casa; um Armazém a até 5 tiles dele, para o trabalhador não andar até a cidade; e até
  // L.oil trabalhadores nos poços, tirados da madeira ou do barro, um por decisão.
  const well = nearestNode(g, 'oil', home.x, home.y, 30, pid);
  if (well) {
    const depot = snap.buildings.some((b) => b.type === 'storehouse' && Math.hypot(b.x + b.size / 2 - well.x, b.y + b.size / 2 - well.y) <= 7);
    if (!depot && !underConstruction(snap, 'storehouse') && buildingStatus(g, pid, 'storehouse').ok && spare('building', 'storehouse')) {
      tryBuild(g, pid, snap, 'storehouse', { x: well.x + 0.5, y: well.y + 0.5 }, { minR: 2, maxR: 5, builders: 1 });
    }
    const onOil = snap.workers.filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'oil').length;
    // Na era 8 (rodada 41), o tanque e os aviões queimam petróleo: dois trabalhadores a mais nos poços.
    if (onOil < L.oil + (g.s.players[pid].era >= 8 ? 2 : 0)) {
      const free = (u) => !snap.reserved.has(u.id) && !u.carry;
      const mover = snap.workers.find((u) => free(u) && !u.order) || snap.workers.find((u) => free(u) && u.order && u.order.type === 'gather' && (u.order.res === 'wood' || u.order.res === 'clay'));
      if (mover) { enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: well.id }); snap.reserved.add(mover.id); }
    }
  }

  // 2) Na Oficina, uma coisa por vez: o caminhão, um para cada L.perTruck soldados a pé, até L.trucks; depois o carro
  // blindado, um para cada L.cars soldados, sem passar do teto do exército. Fora da poupança (spare).
  const shop = snap.buildings.find((b) => b.type === 'workshop' && b.complete);
  if (!shop || shop.queue.length) return;
  const foot = snap.military.filter((u) => g.data.units[u.type].class === 'infantry').length;
  const trucks = (snap.trucks || []).length;
  if (trucks < L.trucks && (trucks + 1) * L.perTruck <= foot && unitStatus(g, pid, 'truck').ok && spare('unit', 'truck')) {
    enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: 'truck' });
    return;
  }
  // Na era 8 (rodada 41), com o Tanque pesquisado, o tanque toma o lugar do carro blindado (warShop, ai/greatwar.js).
  if (g.s.players[pid].techs.tanks) return;
  const cars = snap.military.filter((u) => u.type === 'armoredCar').length;
  if (snap.military.length < d.armyMax && (cars + 1) * L.cars <= snap.military.length + 1 && unitStatus(g, pid, 'armoredCar').ok && spare('unit', 'armoredCar')) {
    enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: 'armoredCar' });
  }
}

// Era 7 (rodada 40; ficha "Os táxis do Marne"): na saída da onda, os caminhões vazios e parados a até 14 tiles de casa
// recebem a infantaria dela, até encher; os outros vão a pé. Devolve os ids de quem sobe. O comboio fica em M.convoy.
export function motorWave(g, pid, M, snap, home, wave, target, t) {
  const riders = new Set();
  if (!snap.trucks || !snap.trucks.length || M.convoy) return riders;
  const trucks = snap.trucks.filter((u) => !u.order && !(u.cargo && u.cargo.length) && Math.hypot(u.x - home.x, u.y - home.y) <= 14);
  const foot = wave.filter((u) => g.data.units[u.type].class === 'infantry' && isBoardable(g, u));
  const convoy = [];
  for (const tr of trucks) {
    const group = foot.filter((u) => !riders.has(u.id)).slice(0, seatsFree(g, tr));
    if (!group.length) break;
    for (const u of group) riders.add(u.id);
    enqueue(g, { type: 'board', player: pid, unitIds: group.map((u) => u.id), shipId: tr.id });
    convoy.push({ id: tr.id, units: group.map((u) => u.id) });
  }
  if (convoy.length) M.convoy = { trucks: convoy, until: t + 25, x: target.x, y: target.y };
  return riders;
}

// O comboio sai quando todos subiram (ou em 25 s; quem não subiu vai a pé) e desce a 9 tiles do alvo, na linha de casa
// até ele, com ordem de seguir atacando até o alvo; depois, o caminhão vazio e parado volta ao ponto de reunião.
export function motorDrive(g, pid, M, home, t) {
  const C = M.convoy, s = g.s;
  const live = C.trucks.map((c) => ({ c, tr: s.entities.get(c.id) })).filter((x) => x.tr);
  if (!live.length) { delete M.convoy; return; }
  if (!C.sent) {
    const waiting = (x) => x.c.units.some((id) => { const u = s.entities.get(id); return u && !u.aboard && u.order && u.order.type === 'board' && u.order.target === x.c.id; });
    if (live.some(waiting) && t < C.until) return;
    const late = live.flatMap((x) => x.c.units).map((id) => s.entities.get(id)).filter((u) => u && !u.aboard && u.order && u.order.type === 'board');
    if (late.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: late.map((u) => u.id), x: C.x, y: C.y });
    const full = live.filter((x) => x.tr.cargo && x.tr.cargo.length).map((x) => x.tr.id);
    const dx = home.x - C.x, dy = home.y - C.y, l = Math.hypot(dx, dy) || 1;
    if (full.length) enqueue(g, { type: 'land', player: pid, unitIds: full, x: C.x + (dx / l) * 9, y: C.y + (dy / l) * 9, gx: C.x, gy: C.y });
    C.sent = true; C.until = t + 150;
    return;
  }
  const back = live.filter((x) => !(x.tr.cargo && x.tr.cargo.length) && !x.tr.order && Math.hypot(x.tr.x - home.x, x.tr.y - home.y) > 10).map((x) => x.tr.id);
  if (back.length) enqueue(g, { type: 'move', player: pid, unitIds: back, ...rallyPoint(g, pid, home) });
  if (t >= C.until || live.every((x) => !(x.tr.cargo && x.tr.cargo.length) && Math.hypot(x.tr.x - home.x, x.tr.y - home.y) <= 10)) delete M.convoy;
}

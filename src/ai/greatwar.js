// IA da era 8 do mapa livre (rodada 41; Parte 9 de docs/MULTIJOGADOR.md). Na era 8, ai/era.js chama warShop antes do
// vapor e da combustão, e warTick depois deles. Age só por comandos, como o jogador: o Campo de aviação; a trincheira e o arame na frente da cidade, do lado
// do rival, com a infantaria parada dentro da trincheira; tanques e morteiros de gás na Oficina; caças, bombardeiros e
// um dirigível no Campo; os caças contra os aviões rivais vistos perto de casa; e o bombardeio ao templo rival, que
// ameaça vencer, ou ao centro do rival. A Máscara de gás e as técnicas da era saem pela pesquisa de sempre (ai.js,
// eras). Os níveis mudam só decisões (proporções, tetos, tramos), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { unitStatus, buildingStatus, placementStatus, getCost } from '../core/rules.js';
import { center } from '../core/state.js';
import { hostile } from '../core/teams.js';
import { isVisibleTo } from '../core/systems.js';
import { tryBuild, pickBuilder, rivalCenter } from './ai.js';

// tanks e gas: um tanque e um morteiro de gás para cada tantos soldados; fighters, bombers e airships: os tetos no Campo
// (o de caças sobe com os aviões rivais vistos); raid: aviões de bomba parados em casa para sair o bombardeio; trench e
// wire: tramos de trincheira e de arame na frente da cidade; man: soldados levados à trincheira por decisão.
export const WAR = {
  easy: { tanks: 8, gas: 10, fighters: 1, bombers: 1, airships: 0, raid: 2, trench: 5, wire: 5, man: 4, think: 3 },
  normal: { tanks: 6, gas: 8, fighters: 2, bombers: 2, airships: 1, raid: 2, trench: 7, wire: 7, man: 6, think: 2 },
  hard: { tanks: 5, gas: 6, fighters: 3, bombers: 3, airships: 1, raid: 2, trench: 9, wire: 9, man: 8, think: 1 },
};

export function warTick(g, pid, d, M, snap, home, t, spare) {
  const p = g.s.players[pid];
  const L = WAR[p.aiLevel || g.s.difficulty] || WAR.normal;
  const W = (M.war ||= {});
  if (t < (W.next || 0)) return;
  W.next = t + L.think;
  const rival = rivalCenter(g, pid);
  const n = (type) => snap.buildings.filter((b) => b.type === type).length;

  // 1) O Campo de aviação, a até 13 tiles de casa.
  if (!n('airfield') && buildingStatus(g, pid, 'airfield').ok && spare('building', 'airfield')) tryBuild(g, pid, snap, 'airfield', home, { minR: 5, maxR: 13, builders: 2 });

  // 2) A trincheira e o arame, na frente da cidade, do lado do rival; a infantaria parada vai para a trincheira.
  if (rival) frontLines(g, pid, L, W, snap, home, center(rival), spare);

  // 3) A Oficina sai antes, em warShop (ai/era.js chama antes do canhão e do carro).

  // 4) No Campo: caças até L.fighters, mais um para cada avião rival visto (até o triplo); bombardeiros até L.bombers;
  // dirigíveis até L.airships. Com o tanque querido (warShop), o avião só sai se sobrar o petróleo do tanque, menos o
  // caça contra aviões rivais vistos: sem isso, cada gota ia para os aviões, mais baratos, e o tanque de 110 nunca
  // juntava o petróleo (medido: o tanque parado por falta de petróleo dos 8 aos 16 min).
  const field = snap.buildings.find((b) => b.type === 'airfield' && b.complete);
  const air = snap.air || [];
  const foes = rivalAir(g, pid, home, 30);
  if (field && field.queue.length < 2) {
    const own = (type) => air.filter((u) => u.type === type).length + field.queue.filter((q) => q.kind === 'unit' && q.type === type).length;
    const want = own('fighter') < Math.min(L.fighters + foes.length, L.fighters * 3) && unitStatus(g, pid, 'fighter').ok ? 'fighter'
      : own('bomber') < L.bombers && unitStatus(g, pid, 'bomber').ok ? 'bomber'
      : own('airship') < L.airships && unitStatus(g, pid, 'airship').ok ? 'airship' : null;
    const keep = W.tankWanted ? getCost(g, pid, 'unit', 'tank').oil || 0 : 0;
    const oilOk = (type) => !keep || (type === 'fighter' && foes.length > own('fighter')) || p.resources.oil - (getCost(g, pid, 'unit', type).oil || 0) >= keep;
    if (want && oilOk(want) && spare('unit', want)) enqueue(g, { type: 'train', player: pid, buildingId: field.id, unitType: want });
  }

  // 5) Os caças contra o avião rival visto a até 18 tiles de casa.
  const fighters = air.filter((u) => u.type === 'fighter');
  const near = foes.filter((f) => Math.hypot(f.x - home.x, f.y - home.y) <= 18);
  if (near.length) {
    const free = fighters.filter((u) => !(u.order && u.order.type === 'attack'));
    if (free.length) enqueue(g, { type: 'attack', player: pid, unitIds: free.map((u) => u.id), targetId: near[0].id });
  }

  // 6) O bombardeio: com L.raid aviões de bomba parados em casa, ao templo rival, que ameaça vencer, ou ao centro do
  // rival; até dois caças parados vão junto.
  const bombers = air.filter((u) => (u.type === 'bomber' || u.type === 'airship') && !u.order && Math.hypot(u.x - home.x, u.y - home.y) <= 16);
  if (rival && bombers.length >= L.raid) {
    const target = rivalTemple(g, pid) || rival;
    enqueue(g, { type: 'attack', player: pid, unitIds: bombers.map((u) => u.id), targetId: target.id });
    const escort = fighters.filter((u) => !u.order).slice(0, 2), c = center(target);
    if (escort.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: escort.map((u) => u.id), x: c.x, y: c.y });
  }
  // Quem ficou parado longe de casa (o alvo caiu) volta.
  const away = air.filter((u) => !u.order && Math.hypot(u.x - home.x, u.y - home.y) > 16);
  if (away.length) enqueue(g, { type: 'move', player: pid, unitIds: away.map((u) => u.id), x: home.x + 2.5, y: home.y + 2.5 });
}

// A Oficina da era 8, antes do canhão do vapor e do carro da combustão (ai/era.js), uma coisa por vez: o tanque, um para
// cada L.tanks soldados, e o morteiro de gás, um para cada L.gas. Com o tanque querido e só a população faltando, o
// quartel espera (W.holdPop, lido na seção 6 de ai.js): sem isso, os soldados de 1 de população tomavam cada vaga, e o
// tanque, de 3, quase não saía (medido: um tanque por cidade em 16 min, com a população em 100 de 100 desde os 9 min).
export function warShop(g, pid, d, M, snap, t, spare) {
  const p = g.s.players[pid];
  const L = WAR[p.aiLevel || g.s.difficulty] || WAR.normal;
  const W = (M.war ||= {});
  if (t < (W.shopNext || 0)) return;
  W.shopNext = t + L.think;
  W.holdPop = 0;
  const shop = snap.buildings.find((b) => b.type === 'workshop' && b.complete);
  const count = (type) => snap.military.filter((u) => u.type === type).length;
  const total = snap.military.length + 1;
  // tankWanted: o Campo guarda o petróleo do tanque (warTick, seção 4).
  W.tankWanted = !!p.techs.tanks && !!shop && snap.military.length < d.armyMax && (count('tank') + 1) * L.tanks <= total;
  if (!shop || shop.queue.length || snap.military.length >= d.armyMax) return;
  if (W.tankWanted) {
    const st = unitStatus(g, pid, 'tank');
    if (st.ok && spare('unit', 'tank')) { enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: 'tank' }); return; }
    if (st.reasons.length === 1 && st.reasons[0].key === 'why.needHouses') W.holdPop = g.data.units.tank.pop;
  }
  if ((count('gasMortar') + 1) * L.gas <= total && unitStatus(g, pid, 'gasMortar').ok && spare('unit', 'gasMortar')) enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: 'gasMortar' });
}

// A trincheira a 7 tiles do centro e o arame a 10, nas linhas perpendiculares à direção do rival, um tramo por decisão
// e com um trabalhador; a infantaria parada a até 14 tiles de casa vai para um tramo de trincheira livre.
function frontLines(g, pid, L, W, snap, home, rc, spare) {
  const m = g.s.map, lines = snap.lines || [];
  if (!W.plan) {
    const dx = rc.x - home.x, dy = rc.y - home.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    W.plan = [];
    for (const [type, dist, count] of [['trench', 7, L.trench], ['wire', 10, L.wire]]) {
      for (let k = 0; k < count; k++) {
        const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2);   // do meio para as pontas
        W.plan.push({ type, x: Math.floor(home.x + ux * dist - uy * off), y: Math.floor(home.y + uy * dist + ux * off) });
      }
    }
  }
  if (lines.filter((b) => !b.complete).length < 2) {
    for (const s of W.plan) {
      if (lines.some((b) => b.x === s.x && b.y === s.y) || s.blocked) continue;
      if (!buildingStatus(g, pid, s.type).ok || !spare('building', s.type)) break;
      if (!placementStatus(g, pid, s.type, s.x, s.y).ok) { s.blocked = true; continue; }
      const w = pickBuilder(g, snap, { x: s.x + 0.5, y: s.y + 0.5 }, []);
      if (w) { enqueue(g, { type: 'build', player: pid, buildingType: s.type, x: s.x, y: s.y, unitIds: [w.id] }); snap.reserved.add(w.id); }
      break;
    }
  }
  const trenches = lines.filter((b) => b.type === 'trench' && b.complete);
  if (!trenches.length || !m.cover) return;
  const tileOf = (u) => Math.floor(u.y) * m.w + Math.floor(u.x);
  const foot = snap.military.filter((u) => g.data.units[u.type].class === 'infantry');
  const taken = new Set(foot.map(tileOf));
  let moved = 0;
  for (const u of foot) {
    if (moved >= L.man) break;
    if (u.order || m.cover[tileOf(u)] === 1 || Math.hypot(u.x - home.x, u.y - home.y) > 14) continue;
    const spot = trenches.find((b) => !taken.has(b.y * m.w + b.x));
    if (!spot) break;
    taken.add(spot.y * m.w + spot.x);
    enqueue(g, { type: 'move', player: pid, unitIds: [u.id], x: spot.x + 0.5, y: spot.y + 0.5 });
    moved++;
  }
}

// Os aviões rivais vistos a até r tiles de casa.
function rivalAir(g, pid, home, r) {
  const out = [];
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !g.data.units[e.type].air || !hostile(g, pid, e.owner)) continue;
    if (Math.hypot(e.x - home.x, e.y - home.y) > r || !isVisibleTo(g, pid, e)) continue;
    out.push(e);
  }
  return out;
}

// O templo em terraço rival, pronto ou em obra: é ele que decide a partida.
function rivalTemple(g, pid) {
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'monument' && e.owner && hostile(g, pid, e.owner)) return e;
  return null;
}

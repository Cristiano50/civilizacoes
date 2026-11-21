// IA da era 8 do mapa livre (rodada 41; Parte 9 de docs/MULTIJOGADOR.md). Na era 8, ai/era.js chama warShop antes do
// vapor e da combustão, e warTick depois deles. Age só por comandos, como o jogador: o Campo de aviação; a trincheira e o arame na frente da cidade, do lado
// do rival, com a infantaria parada dentro da trincheira; tanques e morteiros de gás na Oficina; caças, bombardeiros e
// um dirigível no Campo; os caças contra os aviões rivais vistos perto de casa; e o bombardeio ao templo rival, que
// ameaça vencer, ou ao centro do rival. A Máscara de gás e as técnicas da era saem pela pesquisa de sempre (ai.js,
// eras). Os níveis mudam só decisões (proporções, tetos, tramos), não recursos nem visão.

import { enqueue } from '../core/sim.js';
import { unitStatus, buildingStatus, placementStatus, getCost, unitStat } from '../core/rules.js';
import { center } from '../core/state.js';
import { hostile } from '../core/teams.js';
import { isVisibleTo, nearestNode } from '../core/systems.js';
import { eraOf } from '../core/eras.js';
import { tryBuild, pickBuilder, rivalCenter } from './ai.js';

// tanks e gas: um tanque e um morteiro de gás para cada tantos soldados; fighters, bombers e airships: os tetos no Campo
// (o de caças sobe com os aviões rivais vistos); raid: aviões de bomba parados em casa para sair o bombardeio; trench e
// wire: tramos de trincheira e de arame na frente da cidade; man: soldados levados à trincheira por decisão.
// Era 9 (rodada 43): aa, um canhão antiaéreo para cada tantos soldados, mais um por avião rival visto perto de casa (até o
// dobro); rockets, um lança-foguetes para cada tantos soldados; transports, aviões de transporte, que o comboio da era 7
// usa para os paraquedistas (ai/combustion.js, motorWave).
// Era 10 (rodada 44): helis, helicópteros de ataque no Campo; uranium, trabalhadores nas minas de urânio com a Usina;
// satEvery, segundos entre um satélite e o seguinte.
export const WAR = {
  easy: { tanks: 8, gas: 10, fighters: 1, bombers: 1, airships: 0, raid: 2, trench: 5, wire: 5, man: 4, think: 3, aa: 9, rockets: 12, transports: 0, helis: 1, uranium: 1, satEvery: 360 },
  normal: { tanks: 6, gas: 8, fighters: 2, bombers: 2, airships: 1, raid: 2, trench: 7, wire: 7, man: 6, think: 2, aa: 7, rockets: 9, transports: 1, helis: 2, uranium: 2, satEvery: 240 },
  hard: { tanks: 5, gas: 6, fighters: 3, bombers: 3, airships: 1, raid: 2, trench: 9, wire: 9, man: 8, think: 1, aa: 6, rockets: 8, transports: 2, helis: 3, uranium: 2, satEvery: 180 },
};

// Os aviões de cada era no Campo: na 9, o caça monoplano e o bombardeiro pesado no lugar do biplano e do Gotha, e sem o
// dirigível; na 10, o caça a jato, e o bombardeiro pesado segue. Os das eras de antes que sobraram continuam contando.
const AIR8 = { fighter: 'fighter', bomber: 'bomber', airship: 'airship' };
const AIR9 = { fighter: 'monoplane', bomber: 'heavyBomber', airship: null };
const AIR10 = { fighter: 'jetFighter', bomber: 'heavyBomber', airship: null };
const FIGHTERS = ['fighter', 'monoplane', 'jetFighter'], BOMBERS = ['bomber', 'airship', 'heavyBomber'];
// As peças de terra que a era troca (warShop e o quartel em ai.js): na 9, o tanque médio, o canhão antiaéreo e o
// lança-foguetes; na 10, o tanque de batalha, a bateria antiaérea e o lançador de mísseis.
export function eraKit(g, pid) {
  const e = eraOf(g, pid);
  return e >= 10 ? { tank: 'battleTank', tankTech: 'battleTanks', aa: 'samBattery', rockets: 'missileLauncher', antiTank: 'atgm', transport: 'transportHelicopter' }
    : e >= 9 ? { tank: 'mediumTank', tankTech: 'mediumTanks', aa: 'aaGun', rockets: 'rocketLauncher', antiTank: 'bazooka', transport: 'transportPlane' }
    : { tank: 'tank', tankTech: 'tanks', aa: null, rockets: null, antiTank: null, transport: null };
}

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
  const era = eraOf(g, pid), late = era >= 9, T = era >= 10 ? AIR10 : late ? AIR9 : AIR8, kit = eraKit(g, pid);   // era 9 (rodada 43) e era 10 (rodada 44): os aviões novos
  if (field && field.queue.length < 2) {
    const own = (type) => air.filter((u) => u.type === type).length + field.queue.filter((q) => q.kind === 'unit' && q.type === type).length;
    // Na era 9, o biplano e o Gotha que sobraram contam; na 10, também o monoplano.
    const ownAll = (type) => own(type) + (!late ? 0 : type === T.fighter ? FIGHTERS.filter((f) => f !== type).reduce((a, f) => a + own(f), 0) : type === T.bomber ? own(AIR8.bomber) : 0);
    const lift = (snap.trucks || []).filter((u) => g.data.units[u.type].air).length + field.queue.filter((q) => q.kind === 'unit' && g.data.units[q.type].air && g.data.units[q.type].transport).length;
    // Na era 10, o helicóptero de ataque vem logo depois do caça: atrás do bombardeiro, medido, nunca saía em 12 min.
    const want = ownAll(T.fighter) < Math.min(L.fighters + foes.length, L.fighters * 3) && unitStatus(g, pid, T.fighter).ok ? T.fighter
      : era >= 10 && own('attackHelicopter') < L.helis && unitStatus(g, pid, 'attackHelicopter').ok ? 'attackHelicopter'
      : ownAll(T.bomber) < L.bombers && unitStatus(g, pid, T.bomber).ok ? T.bomber
      : T.airship && own(T.airship) < L.airships && unitStatus(g, pid, T.airship).ok ? T.airship
      : late && lift < L.transports && unitStatus(g, pid, kit.transport).ok ? kit.transport : null;
    const keep = W.tankWanted ? getCost(g, pid, 'unit', W.tankType || 'tank').oil || 0 : 0;
    const oilOk = (type) => !keep || (type === T.fighter && foes.length > ownAll(T.fighter)) || p.resources.oil - (getCost(g, pid, 'unit', type).oil || 0) >= keep;
    if (want && oilOk(want) && spare('unit', want)) enqueue(g, { type: 'train', player: pid, buildingId: field.id, unitType: want });
  }

  // 5) Os caças contra o avião rival visto a até 18 tiles de casa.
  const fighters = air.filter((u) => FIGHTERS.includes(u.type));
  const near = foes.filter((f) => Math.hypot(f.x - home.x, f.y - home.y) <= 18);
  if (near.length) {
    const free = fighters.filter((u) => !(u.order && u.order.type === 'attack') && !(u.order && u.order.refuel));
    if (free.length) enqueue(g, { type: 'attack', player: pid, unitIds: free.map((u) => u.id), targetId: near[0].id });
  }

  // 5b) Era 10 (rodada 44): os helicópteros de ataque contra o inimigo em terra visto a até 16 tiles de casa; sem ele, com
  // L.raid parados em casa e o centro rival ao alcance do combustível, ao centro rival.
  if (era >= 10) {
    const helis = air.filter((u) => u.type === 'attackHelicopter' && !(u.order && (u.order.type === 'attack' || u.order.refuel)));
    const foe = helis.length ? groundFoe(g, pid, home, 16) : null;
    if (foe) enqueue(g, { type: 'attack', player: pid, unitIds: helis.map((u) => u.id), targetId: foe.id });
    else if (rival) {
      const idle = helis.filter((u) => !u.order && Math.hypot(u.x - home.x, u.y - home.y) <= 16), c = center(rival);
      if (idle.length >= L.raid && idle.every((u) => inReach(g, u, c))) enqueue(g, { type: 'attackMove', player: pid, unitIds: idle.map((u) => u.id), x: c.x, y: c.y });
    }
  }

  // 6) O bombardeio: com L.raid aviões de bomba parados em casa, ao templo rival, que ameaça vencer, ou ao centro do
  // rival; até dois caças parados vão junto. Na era 9, só ao alvo que o combustível alcança, ida e volta.
  const bombers = air.filter((u) => BOMBERS.includes(u.type) && !u.order && Math.hypot(u.x - home.x, u.y - home.y) <= 16);
  if (rival && bombers.length >= L.raid) {
    const target = rivalTemple(g, pid) || rival, c = center(target);
    if (bombers.every((u) => inReach(g, u, c))) {
      enqueue(g, { type: 'attack', player: pid, unitIds: bombers.map((u) => u.id), targetId: target.id });
      const escort = fighters.filter((u) => !u.order && inReach(g, u, c)).slice(0, 2);
      if (escort.length) enqueue(g, { type: 'attackMove', player: pid, unitIds: escort.map((u) => u.id), x: c.x, y: c.y });
    }
  }
  // Quem ficou parado longe de casa (o alvo caiu) volta.
  const away = air.filter((u) => !u.order && Math.hypot(u.x - home.x, u.y - home.y) > 16);
  if (away.length) enqueue(g, { type: 'move', player: pid, unitIds: away.map((u) => u.id), x: home.x + 2.5, y: home.y + 2.5 });

  // 7) Era 9: a Estação de radar, uma, a até 12 tiles de casa. A IA não faz porta-aviões: nos mapas de 96 a 192 tiles, o
  // monoplano voa 270 tiles e o bombardeiro pesado 238, e o Campo de casa alcança o rival. Medido numa versão que guardava
  // o petróleo do navio: 4 de 10 partidas tiveram um, nenhum avião pousou nele, e uma partida de duas cidades foi de 19,8
  // para 26,5 min, com os tanques esperando o petróleo.
  if (late) {
    if (!n('radar') && buildingStatus(g, pid, 'radar').ok && spare('building', 'radar')) tryBuild(g, pid, snap, 'radar', home, { minR: 4, maxR: 12 });
  }
  if (era >= 10) atomicTick(g, pid, L, W, snap, home, t, spare, n);
}

// Era 10 (rodada 44): a Usina nuclear e a Base de lançamento, uma de cada, a até 14 tiles de casa, uma obra por decisão;
// com a Usina, até L.uranium trabalhadores na mina de urânio mais perto, com um Depósito junto dela; e, com a Base pronta,
// um satélite a cada L.satEvery s, que mostra o mapa inteiro.
function atomicTick(g, pid, L, W, snap, home, t, spare, n) {
  // A Usina antes da Base: com a técnica dela e só os recursos faltando, a Base espera. Sem isso, com o cobre curto, a
  // Base, mais barata em cobre, passava à frente e a Usina não saía em 14 min (medido na semente 7).
  for (const type of ['nuclearPlant', 'launchSite']) {
    if (n(type)) continue;
    const st = buildingStatus(g, pid, type);
    if (st.ok && spare('building', type)) tryBuild(g, pid, snap, type, home, { minR: 5, maxR: 14, builders: 2 });
    if (st.ok || (!st.hidden && st.reasons.every((r) => r.key === 'why.needRes' || r.key === 'why.copperImport'))) break;
  }
  const mine = n('nuclearPlant') ? nearestNode(g, 'uranium', home.x, home.y, 30, pid) : null;
  if (mine) {
    const depot = snap.buildings.some((b) => b.type === 'storehouse' && Math.hypot(b.x + b.size / 2 - mine.x, b.y + b.size / 2 - mine.y) <= 7);
    const building = snap.buildings.some((b) => b.type === 'storehouse' && !b.complete);
    if (!depot && !building && buildingStatus(g, pid, 'storehouse').ok && spare('building', 'storehouse')) tryBuild(g, pid, snap, 'storehouse', { x: mine.x + 0.5, y: mine.y + 0.5 }, { minR: 2, maxR: 5, builders: 1 });
    // Com 120 de urânio em caixa (20 min de usina, ou quatro submarinos), os mineiros voltam à madeira: sem o teto, dois
    // mineiros juntavam 340 aos 12 min, medido, e a usina gasta 6 por minuto.
    const miners = snap.workers.filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'uranium'), on = miners.length;
    if ((g.s.players[pid].resources.uranium || 0) >= 120) {
      const tree = on ? nearestNode(g, 'wood', home.x, home.y, 30, pid) : null;
      if (tree) enqueue(g, { type: 'gather', player: pid, unitIds: miners.map((u) => u.id), targetId: tree.id });
    } else if (on < L.uranium) {
      const free = (u) => !snap.reserved.has(u.id) && !u.carry;
      const mover = snap.workers.find((u) => free(u) && !u.order) || snap.workers.find((u) => free(u) && u.order && u.order.type === 'gather' && (u.order.res === 'wood' || u.order.res === 'clay'));
      if (mover) { enqueue(g, { type: 'gather', player: pid, unitIds: [mover.id], targetId: mine.id }); snap.reserved.add(mover.id); }
    }
  }
  const pad = snap.buildings.find((b) => b.type === 'launchSite' && b.complete);
  if (pad && !pad.queue.length && t >= (W.satNext || 0) && unitStatus(g, pid, 'satellite').ok && spare('unit', 'satellite')) {
    enqueue(g, { type: 'train', player: pid, buildingId: pad.id, unitType: 'satellite' });
    W.satNext = t + L.satEvery;
  }
}

// O inimigo em terra mais perto de casa, visto, a até R tiles: soldados e máquinas, sem aviões, trabalhadores nem barcos.
function groundFoe(g, pid, home, R) {
  let best = null, bd = R;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || !g.s.players[e.owner] || g.s.players[e.owner].neutral || !hostile(g, pid, e.owner)) continue;
    const def = g.data.units[e.type];
    if (def.air || ['civilian', 'boat', 'caravan', 'ship', 'train', 'orbit'].includes(def.class)) continue;
    const d = Math.hypot(e.x - home.x, e.y - home.y);
    if (d <= bd && isVisibleTo(g, pid, e)) { bd = d; best = e; }
  }
  return best;
}

// O alvo fica ao alcance do combustível do avião, ida e volta, com folga? Sem combustível nos dados (era 8), sempre.
function inReach(g, u, c) {
  const def = g.data.units[u.type];
  if (!def.fuel) return true;
  const range = unitStat(g, u.owner, u.type, 'speed') * def.fuel * 0.42;
  return Math.hypot(c.x - u.x, c.y - u.y) <= range;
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
  // Era 9 (rodada 43): o tanque médio no lugar do tanque, e nada de gás; era 10 (rodada 44), o tanque de batalha.
  const late = eraOf(g, pid) >= 9, kit = eraKit(g, pid), tank = kit.tank;
  if (late) W.tankType = tank;
  // tankWanted: o Campo guarda o petróleo do tanque (warTick, seção 4).
  W.tankWanted = !!p.techs[kit.tankTech] && !!shop && snap.military.length < d.armyMax && (count(tank) + 1) * L.tanks <= total;
  if (!shop || shop.queue.length || snap.military.length >= d.armyMax) return;
  if (W.tankWanted) {
    const st = unitStatus(g, pid, tank);
    if (st.ok && spare('unit', tank)) { enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: tank }); return; }
    if (st.reasons.length === 1 && st.reasons[0].key === 'why.needHouses') W.holdPop = g.data.units[tank].pop;
  }
  if (late) {
    // Era 9: o canhão antiaéreo, um para cada L.aa soldados e mais um por avião rival visto perto de casa (até o dobro); o
    // lança-foguetes, um para cada L.rockets soldados.
    // Na era 10, a bateria antiaérea e o lançador de mísseis nos mesmos papéis.
    const seen = rivalAir(g, pid, center(snap.home), 30).length, base = Math.floor(total / L.aa);
    if (count(kit.aa) < Math.min(base + seen, 2 * base + 1) && unitStatus(g, pid, kit.aa).ok && spare('unit', kit.aa)) { enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: kit.aa }); return; }
    if ((count(kit.rockets) + 1) * L.rockets <= total && unitStatus(g, pid, kit.rockets).ok && spare('unit', kit.rockets)) enqueue(g, { type: 'train', player: pid, buildingId: shop.id, unitType: kit.rockets });
    return;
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

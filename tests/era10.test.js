// Era 10, do átomo e dos mísseis (rodada 44; Parte 11 de docs/MULTIJOGADOR.md): os dados nos dois idiomas, com as treze
// fichas; a partida até a era 9; o começo na era 10; a pesquisa da 9 para a 10; a bateria antiaérea e o antitanque
// guiado; o míssil tático; o helicóptero de carga; o urânio e a Usina nuclear; o satélite; o submarino escondido; a IA;
// IA × IA com tudo da era; salvar e carregar; e uma sala de duas janelas começando na era 10.

import { describe, it, assert } from './harness.js';
import { data, place, spawn, exploreAll } from './helpers.js';
import { createGame, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed, canTarget, unitStat, placementStatus } from '../src/core/rules.js';
import { applyCommand } from '../src/core/commands.js';
import { isPassable } from '../src/core/pathfinding.js';
import { nearestNavalSpace } from '../src/core/naval-space.js';
import { nextEraTech, placeUranium } from '../src/core/eras.js';
import { isVisibleTo, reactorMult } from '../src/core/systems.js';
import { stateHash, serialize, deserialize, toSaveObject } from '../src/core/save.js';
import { hashString } from '../src/core/rng.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 7, size: 96, difficulty: 'normal' };
const atomGame = (d, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era: 10, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));
const nodes = (g, type) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === type);
const quiet = (g) => { for (const p of g.s.players) if (p) p.controller = 'none'; return g; };
const clearFoes = (g) => { for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u); return g; };
// Os dados sem um ajuste da IA (data/eras.json, bloco ai): a IA de antes naquele ponto.
const without = (d, key) => ({ ...d, eras: { ...d.eras, ai: { ...d.eras.ai, [key]: undefined } } });
const NEW_UNITS = ['jetFighter', 'attackHelicopter', 'transportHelicopter', 'battleTank', 'atgm', 'samBattery', 'missileLauncher', 'frigate', 'submarine', 'satellite'];
const NEW_TECHS = ['jets', 'helicopters', 'airmobile', 'battleTanks', 'guidedMissiles', 'samMissiles', 'tacticalMissiles', 'frigates', 'nuclearPower', 'nuclearSubs', 'spaceflight'];
const GONE = ['mediumTank', 'bazooka', 'aaGun', 'rocketLauncher', 'monoplane'];
const CARDS = ['h.era10', 'h.jet', 'h.attackHelicopter', 'h.airmobile', 'h.battleTank', 'h.atgm', 'h.sam', 'h.tacticalMissile', 'h.frigate', 'h.nuclearSub', 'h.satellite', 'h.nuclearPower', 'h.nuclearRace'];

// Um trecho de chão livre perto do centro (como em tests/era9.test.js): de x0 - 1 a x0 + n + 4 e de y0 - 3 a y0 + 1.
function openRow(g, pid, n, r0 = 6) {
  const m = g.s.map, c = mine(g, pid, 'building', 'center')[0];
  for (let r = r0; r < r0 + 20; r++) for (let k = 0; k < 16; k++) {
    const x0 = Math.round(c.x + Math.cos(k / 16 * Math.PI * 2) * r), y0 = Math.round(c.y + Math.sin(k / 16 * Math.PI * 2) * r);
    let ok = true;
    for (let x = x0 - 1; x <= x0 + n + 4 && ok; x++) for (let y = y0 - 3; y <= y0 + 1 && ok; y++) {
      if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1 || m.occ[y * m.w + x] || m.walk[y * m.w + x] || !isPassable(m, x, y)) ok = false;
    }
    if (ok) return { x: x0, y: y0 };
  }
  throw new Error('sem chão livre');
}

describe('Era 10: o Átomo e os Mísseis (rodada 44)', () => {
  it('os dados da era 10 se conferem nos dois idiomas, com as treze fichas lidas e a pesquisa da era só na 9', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
      const keys = ['era.10', 'era.10.period', 'era.10.desc', 'tech.era10', 'res.uranium', 'node.uraniumMine', 'bld.nuclearPlant', 'bld.launchSite', 'msg.satellite', 'msg.reactorOn', 'msg.reactorStop', 'msg.uraniumFound', 'ui.uraniumHint', 'ui.reactorOn', 'ui.reactorOff', 'ui.satellite', 'why.onlyShips', 'cmd.land.heli.desc', 'cmd.callTroops.heli.desc'];
      for (const k of [...keys, ...NEW_UNITS.map((u) => 'unit.' + u), ...NEW_UNITS.map((u) => 'unit.' + u + '.desc'), ...NEW_TECHS.map((t) => 'tech.' + t)]) assert.ok(loc[k], lang + ' ' + k);
    }
    assert.equal(d.eras.max, 10);
    assert.deepEqual(d.eras.items.techs.era10, [9, 9]);
    for (const h of CARDS) {
      const e = d.history.entries[h];
      assert.ok(e && e.region !== 'PROVISORIA' && e.sources.length >= 2 && e.sources.some((s) => s.verifiedBy === 'page'), h + ': ficha com fontes lidas');
    }
    for (const u of GONE) assert.deepEqual(d.eras.items.units[u], [9, 9], u + ' fica na era 9');
    for (const u of ['heavyBomber', 'transportPlane', 'carrier']) assert.deepEqual(d.eras.items.units[u], [9, 10], u + ' segue na 10');
    for (const u of NEW_UNITS) { assert.ok(d.units[u].off, u); assert.deepEqual(d.eras.items.units[u], [10, 10], u); }
    for (const t of NEW_TECHS) assert.deepEqual(d.eras.items.techs[t], [10, 10], t);
    for (const b of ['nuclearPlant', 'launchSite']) { assert.ok(d.buildings[b].off && d.buildings[b].maxCount === 1, b); assert.deepEqual(d.eras.items.buildings[b], [10, 10], b); }
    assert.ok(d.units.samBattery.hitsAir && d.units.samBattery.hitsGround === false, 'a bateria só atinge o ar');
    assert.ok(d.units.submarine.onlyShips && d.units.submarine.stealth === 2 && d.units.frigate.sonar === 8 && d.units.frigate.hitsAir, 'o submarino, a fragata e o sonar');
    assert.ok(d.units.jetFighter.fuel && d.units.attackHelicopter.fuel && d.units.transportHelicopter.fuel && d.units.transportHelicopter.landRadius === 2, 'os aviões da era 10 têm combustível');
    assert.ok(d.units.satellite.orbit === 45 && d.units.satellite.class === 'orbit', 'o satélite fica 45 s em órbita');
    assert.equal(d.nodes.uraniumMine.resource, 'uranium');
    assert.ok(d.buildings.nuclearPlant.reactor && d.buildings.nuclearPlant.reactor.trainMult === 1.3, 'a usina');
  });

  it('a partida que não chega à era 10 é a de antes: sem a pesquisa da 10, sem urânio no mapa e com os poços de 500', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 9, eraMax: 9 }));
    assert.equal(nextEraTech(g, 1), null);
    assert.equal(status(techStatus(g, 1, 'era10')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'jetFighter')), 'oculto');
    assert.equal(status(buildingStatus(g, 1, 'nuclearPlant')), 'oculto');
    assert.equal(nodes(g, 'uraniumMine').length, 0, 'nenhuma mina de urânio');
    assert.ok(nodes(g, 'oilWell').length && nodes(g, 'oilWell').every((n) => n.amount === 500), 'os poços de antes');
    assert.equal(g.s.players[1].stats.gathered.uranium, undefined, 'o urânio fora das contas');
    // A mesma partida podendo chegar à 10: a pesquisa aparece, e o mapa segue sem minas e com os mesmos poços.
    const g10 = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 9 }));
    assert.equal(nextEraTech(g10, 1), 'era10');
    assert.equal(nodes(g10, 'uraniumMine').length, 0, 'as minas só com a primeira cidade na 10');
    assert.ok(nodes(g10, 'oilWell').every((n) => n.amount === 500), 'os poços de 500');
  });

  it('com a 10 aberta, a partida entre IAs da era 9 corre igual à que para na 9 enquanto ninguém chega à 10', async () => {
    const d = await data();
    const run = (eraMax) => {
      const g = createGame(d, 'free_procedural', { ...OPTS, era: 9, eraMax, conduct: 'random' });
      for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
      runTicks(g, 3000);
      return g;
    };
    // Fora da comparação, só o que a era 10 acrescenta: a última era e a conta do urânio colhido.
    const same = (g) => { const o = toSaveObject(g); delete o.eras; for (const p of o.players) if (p && p.stats && p.stats.gathered) delete p.stats.gathered.uranium; return hashString(JSON.stringify(o)); };
    const a = run(9), b = run(10);
    assert.ok(b.s.players.every((p) => !p || p.neutral || p.era === 9), 'ninguém chegou à 10');
    assert.equal(nodes(b, 'uraniumMine').length, 0);
    assert.equal(same(b), same(a), 'os mesmos 5 min de jogo');
  });

  it('começar na era 10 dá a cidade do átomo, sem as peças da 9 que saíram e com as técnicas de antes', async () => {
    const d = await data();
    const g = quiet(atomGame(d));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(p.era, 10);
    assert.equal(mine(g, 1, 'unit', 'worker').length, 24);
    assert.equal(mine(g, 1, 'unit', 'rifleman').length, 5);
    assert.equal(mine(g, 1, 'unit', 'machineGun').length, 2);
    assert.equal(p.resources.oil, 600);
    assert.equal(p.resources.uranium, 0);
    assert.ok(g.s.eras.uranium && nodes(g, 'oilWell').every((n) => n.amount === 500), 'as minas desde o começo e os poços de 500');
    assert.ok(p.techs.monoplanes && p.techs.radar && p.techs.mediumTanks && p.techs.era10, 'as técnicas da era 9');
    assert.ok(NEW_TECHS.every((t) => !p.techs[t]), 'não as da 10');
    for (const u of GONE) assert.equal(status(unitStatus(g, 1, u)), 'oculto', u + ' não se treina');
    assert.notEqual(status(unitStatus(g, 1, 'heavyBomber')), 'oculto', 'o bombardeiro pesado segue');
    assert.deepEqual(unitStatus(g, 1, 'jetFighter').reasons.map((r) => r.key), ['why.needTech'], 'o jato espera a pesquisa');
    assert.ok(buildingStatus(g, 1, 'nuclearPlant').reasons.some((r) => r.key === 'why.needTech'), 'a usina espera a pesquisa');
    assert.equal(nextEraTech(g, 1), null, 'a 10 é a última');
    const near = nodes(g, 'uraniumMine').map((n) => Math.hypot(n.x + 0.5 - c.x, n.y + 0.5 - c.y)).filter((r) => r < 25);
    assert.equal(near.length, 2, 'duas minas perto de casa');
    assert.ok(near.every((r) => r >= 13 && r <= 22), 'de 15 a 19 tiles do início: ' + near.map((r) => r.toFixed(1)).join(','));
  });

  it('da era 9 à 10: a pesquisa pede o Radar, um Campo de aviação e 60 de população', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 9 }));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(nextEraTech(g, 1), 'era10');
    const why = techStatus(g, 1, 'era10').reasons.map((r) => r.key);
    assert.ok(why.includes('why.needTech'), 'sem o radar: ' + why.join(','));
    p.techs.radar = true;
    const at = openRow(g, 1, 0);
    place(g, 'airfield', 1, at.x, at.y - 2);
    for (let i = 0; i < 90 && popUsed(g, 1) < 60; i++) spawn(g, 'rifleman', 1, c.x + 4 + (i % 9), c.y + 6 + Math.floor(i / 9));
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 5000, copper: 500, coal: 500, oil: 900 });
    assert.ok(techStatus(g, 1, 'era10').ok, techStatus(g, 1, 'era10').reasons.map((r) => r.key).join(','));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era10' });
    assert.equal(nodes(g, 'uraniumMine').length, 0, 'sem minas antes');
    g.events = [];
    for (let i = 0; i < 300 && p.era === 9; i++) runTicks(g, 10);
    assert.equal(p.era, 10);
    assert.equal(status(techStatus(g, 1, 'jets')), 'ok', 'o jato abre');
    assert.equal(status(unitStatus(g, 1, 'mediumTank')), 'oculto', 'o tanque médio sai');
    // Com a primeira cidade na 10, as minas entram em volta de cada cidade, em tiles livres, uma vez só.
    const um = nodes(g, 'uraniumMine'), m = g.s.map;
    assert.equal(um.length, 4, 'duas minas por cidade');
    assert.ok(g.events.some((e) => e.key === 'msg.uraniumFound' && e.forAll), 'o aviso a todos');
    assert.ok(um.every((n) => m.occ[n.y * m.w + n.x] === n.id), 'cada mina no seu tile');
    for (const pid of [1, 2]) {
      const cc = mine(g, pid, 'building', 'center')[0];
      assert.equal(um.filter((n) => Math.hypot(n.x + 0.5 - cc.x, n.y + 0.5 - cc.y) < 25).length, 2, 'duas perto da cidade ' + pid);
    }
    assert.equal(placeUranium(g).length, 0, 'não entram de novo');
    assert.equal(nodes(g, 'uraniumMine').length, 4);
  });

  it('a bateria antiaérea só atira em aviões; o antitanque guiado fere 3 vezes mais o tanque de batalha', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    exploreAll(g, 1); exploreAll(g, 2);
    const c = mine(g, 1, 'building', 'center')[0];
    const sam = spawn(g, 'samBattery', 1, c.x - 4, c.y + 6), atgm = spawn(g, 'atgm', 1, c.x - 2, c.y + 6);
    const hb = spawn(g, 'heavyBomber', 2, c.x - 4, c.y + 10), tank = spawn(g, 'battleTank', 2, c.x - 2, c.y + 10), rifle = spawn(g, 'rifleman', 2, c.x, c.y + 10);
    assert.ok(canTarget(g, sam, hb) && !canTarget(g, sam, rifle) && !canTarget(g, sam, tank), 'a bateria só alcança o ar');
    assert.ok(canTarget(g, atgm, tank) && !canTarget(g, atgm, hb), 'o antitanque não alcança o ar');
    const r = applyCommand(g, { type: 'attack', player: 1, unitIds: [sam.id], targetId: rifle.id });
    assert.equal(r.ok, false);
    assert.equal(r.key, 'why.cantReachGround', 'quem só atira no ar é avisado');
    const hb0 = hb.hp, t0 = tank.hp;
    enqueue(g, { type: 'attack', player: 1, unitIds: [sam.id], targetId: hb.id });
    enqueue(g, { type: 'attack', player: 1, unitIds: [atgm.id], targetId: tank.id });
    for (let i = 0; i < 300 && (hb.hp === hb0 || tank.hp === t0); i++) runTicks(g, 1);
    assert.equal(hb0 - hb.hp, 20 * 2 - d.units.heavyBomber.armor, 'o míssil antiaéreo no bombardeiro');
    assert.equal(t0 - tank.hp, 24 * 3 - d.units.battleTank.armor, 'o míssil guiado no tanque');
  });

  it('o míssil tático fere o inimigo a até 2,5 tiles do impacto, não quem está longe nem os do dono', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    exploreAll(g, 1); exploreAll(g, 2);
    const at = openRow(g, 1, 6);
    // Os alvos e o do dono são baterias antiaéreas, que não atiram no chão: só o lançador fere alguém.
    const ml = spawn(g, 'missileLauncher', 1, at.x - 0.5, at.y + 0.5);
    const target = spawn(g, 'samBattery', 2, at.x + 7.5, at.y + 0.5), near = spawn(g, 'samBattery', 2, at.x + 7.5, at.y - 1.5);
    const far = spawn(g, 'samBattery', 2, at.x + 7.5, at.y - 2.6), own = spawn(g, 'samBattery', 1, at.x + 8.5, at.y + 0.5);
    const hp = (u) => (g.s.entities.has(u.id) ? u.hp : 0), hp0 = new Map([target, near, far, own].map((u) => [u.id, u.hp]));
    const full = 40 - unitStat(g, 2, 'samBattery', 'armor');
    runTicks(g, 6);   // a névoa se atualiza a cada 5 tiques: o alvo, a 8 tiles, fica à vista
    assert.ok(applyCommand(g, { type: 'attack', player: 1, unitIds: [ml.id], targetId: target.id }).ok, 'o alvo à vista');
    for (let i = 0; i < 400 && hp(target) === hp0.get(target.id); i++) runTicks(g, 1);
    assert.equal(hp0.get(target.id) - hp(target), full, 'o alvo leva o golpe inteiro');
    const hit = hp0.get(near.id) - hp(near);
    assert.ok(Math.abs(hit - Math.round(full * 0.6 * 10) / 10) < 1e-6, 'quem está a 2 tiles leva 60%: ' + hit);
    assert.equal(hp(far), hp0.get(far.id), 'a 3,1 tiles, nada');
    assert.equal(hp(own), hp0.get(own.id), 'os do dono, nada');
  });

  it('o helicóptero de carga gasta combustível e põe os soldados a até 2 tiles dele, no ponto pedido', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const at = openRow(g, 1, 4), goal = openRow(g, 1, 4, 16);
    const th = spawn(g, 'transportHelicopter', 1, at.x + 0.5, at.y - 1.5);
    const crew = [0, 1, 2].map((k) => spawn(g, 'rifleman', 1, at.x + 1.5 + k, at.y + 0.5));
    assert.ok(applyCommand(g, { type: 'board', player: 1, unitIds: crew.map((u) => u.id), shipId: th.id }).ok);
    for (let i = 0; i < 60 && (th.cargo || []).length < 3; i++) runTicks(g, 10);
    assert.equal((th.cargo || []).length, 3, 'subiram');
    const full = d.units.transportHelicopter.fuel * 10, drop = { x: goal.x + 3.5, y: goal.y - 0.5 };
    assert.ok(applyCommand(g, { type: 'land', player: 1, unitIds: [th.id], x: drop.x, y: drop.y }).ok);
    for (let i = 0; i < 120 && (th.cargo || []).length; i++) runTicks(g, 10);
    assert.ok(!(th.cargo && th.cargo.length), 'soltou todos');
    assert.ok(th.fuel < full, 'gastou combustível: ' + th.fuel);
    assert.ok(Math.hypot(th.x - drop.x, th.y - drop.y) < 1.5, 'no ponto');
    for (const u of crew) assert.ok(!u.aboard && Math.hypot(u.x - th.x, u.y - th.y) <= 3.5, 'no chão, junto dele: ' + u.x.toFixed(1) + ',' + u.y.toFixed(1));
  });

  it('o urânio: o trabalhador colhe na mina e entrega no Depósito, e a conta do colhido sobe', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    exploreAll(g, 1);
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    const um = nodes(g, 'uraniumMine').sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
    let spot = null;
    for (let r = 2; r <= 6 && !spot; r++) for (let k = 0; k < 16 && !spot; k++) {
      const x = Math.round(um.x + Math.cos(k / 16 * Math.PI * 2) * r), y = Math.round(um.y + Math.sin(k / 16 * Math.PI * 2) * r);
      if (placementStatus(g, 1, 'storehouse', x, y).ok) spot = { x, y };
    }
    assert.ok(spot, 'lugar para o Depósito junto da mina');
    place(g, 'storehouse', 1, spot.x, spot.y);
    const w = mine(g, 1, 'unit', 'worker')[0], a0 = um.amount;
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: um.id });
    for (let i = 0; i < 120 && !(p.resources.uranium > 0); i++) runTicks(g, 10);
    assert.ok(p.resources.uranium > 0, 'chegou urânio');
    assert.equal(p.stats.gathered.uranium, p.resources.uranium, 'na conta do colhido');
    assert.ok(um.amount < a0, 'a mina diminui');
  });

  it('a Usina nuclear queima 1 de urânio a cada 10 s e, ligada, a Oficina treina 30% mais depressa; sem urânio, para', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const p = g.s.players[1];
    const at = openRow(g, 1, 0), plant = place(g, 'nuclearPlant', 1, at.x, at.y - 2);
    const shop = mine(g, 1, 'building', 'workshop')[0], barracks = mine(g, 1, 'building', 'barracks')[0];
    assert.equal(reactorMult(g, shop, p), 1, 'desligada antes do urânio');
    p.resources.uranium = 5; g.events = [];
    runTicks(g, 101);
    assert.equal(p.resources.uranium, 4, 'queimou 1');
    assert.ok(plant.reactorOn && g.events.some((e) => e.key === 'msg.reactorOn' && e.player === 1), 'ligou, com o aviso');
    assert.equal(reactorMult(g, shop, p), 1.3, 'a Oficina mais depressa');
    assert.equal(reactorMult(g, barracks, p), 1, 'o Quartel, não');
    p.techs.battleTanks = true; p.hungry = false;
    Object.assign(p.resources, { food: 3000, wood: 3000, oil: 3000 });
    enqueue(g, { type: 'train', player: 1, buildingId: shop.id, unitType: 'battleTank' });
    runTicks(g, 1);
    const q = shop.queue[0], r0 = q.remaining;
    runTicks(g, 10);
    assert.ok(Math.abs(r0 - q.remaining - 1.3) < 1e-6, 'um segundo de fila vale 1,3: ' + (r0 - q.remaining));
    p.resources.uranium = 0; g.events = [];
    runTicks(g, 100);
    assert.ok(!plant.reactorOn && g.events.some((e) => e.key === 'msg.reactorStop' && e.player === 1), 'parou, com o aviso');
    runTicks(g, 2);
    assert.equal(reactorMult(g, shop, p), 1, 'e a Oficina volta ao passo comum');
  });

  it('o satélite: sai da Base de lançamento, mostra o mapa inteiro por 45 s, não entra no mapa nem mostra o submarino', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const p = g.s.players[1], c2 = mine(g, 2, 'building', 'center')[0];
    const at = openRow(g, 1, 0), pad = place(g, 'launchSite', 1, at.x, at.y - 2);
    const w2 = nearestNavalSpace(g, c2.x, c2.y, 60, 2), sub = spawn(g, 'submarine', 2, w2.x + 0.5, w2.y + 0.5);
    const foeWorker = mine(g, 2, 'unit', 'worker')[0];
    runTicks(g, 6);
    assert.ok(!isVisibleTo(g, 1, foeWorker), 'a casa do rival sob a névoa');
    p.techs.spaceflight = true;
    Object.assign(p.resources, { wood: 2000, clay: 2000, copper: 500 });
    assert.equal(status(unitStatus(g, 1, 'satellite')), 'ok');
    g.events = [];
    enqueue(g, { type: 'train', player: 1, buildingId: pad.id, unitType: 'satellite' });
    for (let i = 0; i < 80 && !g.events.some((e) => e.key === 'msg.satellite'); i++) runTicks(g, 10);
    assert.ok(g.events.some((e) => e.key === 'msg.satellite' && e.player === 1 && e.params.s === 45), 'o aviso do lançamento');
    assert.ok(g.events.some((e) => e.type === 'launch' && e.id === pad.id), 'o foguete sobe, para o desenho');
    assert.ok(p.satUntil > g.s.tick && p.satUntil <= g.s.tick + 450, 'em órbita por 45 s');
    assert.equal(mine(g, 1, 'unit', 'satellite').length, 0, 'não entra no mapa');
    runTicks(g, 5);
    assert.ok(p.visible.every((v) => v === 1), 'o mapa inteiro à vista');
    assert.ok(isVisibleTo(g, 1, foeWorker), 'a casa do rival à vista');
    assert.ok(!isVisibleTo(g, 1, sub), 'o submarino segue escondido');
    for (let i = 0; i < 60 && p.satUntil > g.s.tick; i++) runTicks(g, 10);
    runTicks(g, 5);
    assert.ok(!isVisibleTo(g, 1, foeWorker), 'saiu de órbita: a névoa volta');
  });

  it('o submarino só aparece ao inimigo a até 2 tiles, ao sonar da fragata ou logo depois de atirar, e só ataca navios', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const c = mine(g, 1, 'building', 'center')[0], w = nearestNavalSpace(g, c.x, c.y, 60, 1);
    assert.ok(w, 'há água no mapa');
    const sub = spawn(g, 'submarine', 2, w.x + 0.5, w.y + 0.5);
    for (const u of mine(g, 1, 'unit')) if (Math.hypot(u.x - sub.x, u.y - sub.y) < 7) removeEntity(g, u);   // o barco e os trabalhadores do cais, longe
    const eye = spawn(g, 'transportHelicopter', 1, sub.x + 5, sub.y);   // vê o tile do submarino, sem sonar
    runTicks(g, 6);
    assert.equal(g.s.players[1].visible[Math.floor(sub.y) * g.s.map.w + Math.floor(sub.x)], 1, 'o tile à vista');
    assert.ok(!isVisibleTo(g, 1, sub), 'a 5 tiles, sem sonar, o submarino some');
    assert.ok(isVisibleTo(g, 2, sub), 'o dono o vê');
    eye.x = sub.x + 1.5;
    assert.ok(isVisibleTo(g, 1, sub), 'a 1,5 tile, aparece');
    eye.x = sub.x + 5;
    const fr = spawn(g, 'frigate', 1, sub.x + 7, sub.y);
    assert.ok(isVisibleTo(g, 1, sub), 'a fragata a 7 tiles o acha pelo sonar');
    removeEntity(g, fr);
    assert.ok(!isVisibleTo(g, 1, sub), 'sem a fragata, some de novo');
    sub.atkT = g.s.tick - 10;
    assert.ok(isVisibleTo(g, 1, sub), 'logo depois de atirar, aparece');
    sub.atkT = g.s.tick - 40;
    assert.ok(!isVisibleTo(g, 1, sub), 'passados 3 s, some');
    const rifle = spawn(g, 'rifleman', 1, c.x + 3, c.y + 5), ship = spawn(g, 'frigate', 1, sub.x + 12, sub.y);
    assert.ok(!canTarget(g, sub, rifle) && !canTarget(g, sub, eye) && canTarget(g, sub, ship), 'só navios');
    const r = applyCommand(g, { type: 'attack', player: 2, unitIds: [sub.id], targetId: c.id });
    assert.equal(r.ok, false);
    assert.equal(r.key, 'why.onlyShips', 'o aviso');
  });

  it('a IA da era 10: a Usina, a Base, o urânio com teto, o satélite e as peças novas, sem as da 9 que saíram', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const p = g.s.players[1];
    p.controller = 'ai';
    exploreAll(g, 1);
    for (const t of NEW_TECHS) p.techs[t] = true;
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 4000, copper: 900, coal: 600, oil: 1500 });
    const at = openRow(g, 1, 0);
    place(g, 'airfield', 1, at.x, at.y - 2);
    const seen = new Set();
    let miners = 0, sats = 0;
    for (let i = 0; i < 400; i++) {
      runTicks(g, 10);
      for (const b of mine(g, 1, 'building')) { seen.add(b.type); for (const q of b.queue) if (q.kind === 'unit') seen.add(q.type); }
      for (const u of mine(g, 1, 'unit')) seen.add(u.type);
      miners = Math.max(miners, mine(g, 1, 'unit', 'worker').filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'uranium').length);
      sats += g.events.filter((e) => e.key === 'msg.satellite' && e.player === 1).length;
      g.events = [];
      if (['nuclearPlant', 'launchSite', 'battleTank', 'atgm', 'jetFighter', 'attackHelicopter'].every((t) => seen.has(t)) && sats && miners) break;
    }
    for (const t of ['nuclearPlant', 'launchSite', 'battleTank', 'atgm', 'jetFighter', 'attackHelicopter']) assert.ok(seen.has(t), t + ' em ' + [...seen].join(','));
    assert.ok(sats > 0, 'um satélite lançado');
    assert.ok(miners > 0 && miners <= 2, 'trabalhadores no urânio: ' + miners);
    for (const t of GONE) assert.ok(!seen.has(t), t + ' saiu da era');
    // Com 120 de urânio em caixa, os mineiros voltam à madeira.
    p.resources.uranium = 200;
    runTicks(g, 60);
    assert.equal(mine(g, 1, 'unit', 'worker').filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'uranium').length, 0, 'ninguém mais no urânio');
  });

  it('a IA da era 10 à frente na posse guarda o próprio templo; atrás ou empatada, ataca o templo rival (rodada 45)', async () => {
    const d = await data();
    // Os dois templos prontos e contando a posse; o exército do começo, junto do centro, a mais de 14 tiles do templo.
    const setup = (D, mine1, mine2) => {
      const g = clearFoes(quiet(atomGame(D)));
      exploreAll(g, 1);
      const p = g.s.players[1];
      p.controller = 'ai';
      const at = openRow(g, 1, 4, 14), own = place(g, 'monument', 1, at.x, at.y - 2);
      const at2 = openRow(g, 2, 4), foe = place(g, 'monument', 2, at2.x, at2.y - 2);
      p.monumentHold = mine1; g.s.players[2].monumentHold = mine2;
      runTicks(g, 40);
      return { g, own, foe, army: mine(g, 1, 'unit').filter((u) => ['rifleman', 'machineGun'].includes(u.type)) };
    };
    const a = setup(d, 5, 1), tc = { x: a.own.x + 1.5, y: a.own.y + 1.5 };
    assert.ok(a.army.length >= 5, 'o exército do começo');
    assert.ok(a.army.every((u) => !(u.order && u.order.target === a.foe.id)), 'ninguém vai ao templo rival');
    assert.ok(a.army.every((u) => (u.order && u.order.type === 'attackMove' && Math.hypot(u.order.x - tc.x, u.order.y - tc.y) <= 7) || Math.hypot(u.x - tc.x, u.y - tc.y) <= 7), 'todos vão para junto do próprio templo');
    // Atrás na posse, ou empatada, vai ao templo rival: guardando também empatadas, as duas cidades guardavam e ninguém
    // vencia. Sem a regra nos dados, a IA de antes: o exército inteiro ao templo rival.
    for (const [D, h1, h2, label] of [[d, 1, 5, 'atrás'], [d, 3, 3, 'empatada'], [without(d, 'templeGuardFrom'), 5, 1, 'sem a regra']]) {
      const b = setup(D, h1, h2);
      assert.ok(b.army.some((u) => u.order && u.order.target === b.foe.id), label + ', vai ao templo rival');
    }
  });

  it('a IA da era 10 com fome põe mais trabalhadores na comida (rodada 45)', async () => {
    const d = await data();
    const onFood = (D) => {
      const g = clearFoes(quiet(atomGame(D)));
      exploreAll(g, 1);
      const p = g.s.players[1];
      p.controller = 'ai';
      for (let i = 0; i < 12; i++) {   // um minuto e pouco de decisões, sempre com fome
        Object.assign(p.resources, { food: 0, wood: 400, clay: 400 });
        p.hungry = true;
        runTicks(g, 60);
      }
      return mine(g, 1, 'unit', 'worker').filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'food').length;
    };
    // Sem o segundo Cais (rodada 46), que tira trabalhadores para a obra nas duas versões, e sem a comida primeiro (rodada
    // 47), que com fome põe todos na comida nas duas: só a regra da fome muda.
    const base = without(without(d, 'secondQuayFrom'), 'foodFirstFrom'), a = onFood(base), b = onFood(without(base, 'hungerFoodFrom'));
    assert.above(a, b, 'com fome, mais gente na comida: ' + a + ' contra ' + b);
  });

  // Uma cidade da era 10 da IA aos 10 min, com recursos de sobra e a rival sem soldados.
  const richCity = (D, techs = {}) => {
    const g = clearFoes(quiet(atomGame(D)));
    exploreAll(g, 1);
    const p = g.s.players[1];
    p.controller = 'ai';
    Object.assign(p.techs, techs);
    runTicks(g, 10);   // a primeira decisão
    for (const b of mine(g, 1, 'building')) b.queue = [];
    g.s.tick = 6000;
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 5000, copper: 800, oil: 1500 });
    p.hungry = false; p.upkeepTimer = 0;
    return g;
  };

  it('a IA da era 10 ergue um segundo Cais, para o segundo barco na rota do cobre (rodada 46)', async () => {
    const d = await data();
    const quays = (g) => mine(g, 1, 'building', 'quay').length;
    const a = richCity(d);
    assert.equal(mine(a, 1, 'building', 'quay').filter((q) => q.complete).length, 1, 'um Cais pronto, o do começo');
    for (let i = 0; i < 60 && quays(a) < 2; i++) runTicks(a, 10);
    assert.equal(quays(a), 2, 'o segundo Cais');
    const b = richCity(without(d, 'secondQuayFrom'));
    runTicks(b, 600);
    assert.equal(quays(b), 1, 'sem a regra, um só');
  });

  it('a frota da IA da era 10 espera a fragata em vez de fazer naus e dhows (rodada 46)', async () => {
    const d = await data();
    const old = (g) => mine(g, 1, 'building', 'quay').reduce((a, q) => a + q.queue.filter((x) => x.kind === 'unit' && ['nau', 'dhow', 'prau'].includes(x.type)).length, 0) + mine(g, 1, 'unit').filter((u) => ['nau', 'dhow', 'prau'].includes(u.type)).length;
    const a = richCity(d, { bombards: true });
    runTicks(a, 300);
    assert.equal(old(a), 0, 'sem a técnica da fragata, nenhum navio antigo');
    const b = richCity(without(d, 'modernFleetFrom'), { bombards: true });
    runTicks(b, 300);
    assert.above(old(b), 0, 'sem a regra, saem navios antigos');
  });

  it('os barcos da IA da era 10 deixam no celeiro três rações do exército antes de trocar alimento por cobre (rodada 46)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.quayRations, 3, 'três rações');
    // Sem cobre, com 1.500 de alimento e a ração de 1.000 a cada 30 s: com a regra, o alimento não passa das três rações,
    // e o Cais não vai a Magan; sem a regra nos dados, vai buscar o cobre com o alimento.
    const route = (D) => {
      const g = richCity(D);
      const p = g.s.players[1];
      const q = mine(g, 1, 'building', 'quay').find((b) => b.complete);
      for (let i = 0; i < 6; i++) {
        Object.assign(p.resources, { food: 1500, copper: 0 });
        p.lastUpkeep = 1000;
        runTicks(g, 10);
      }
      return q.route || 'nenhuma';
    };
    assert.notEqual(route(d), 'magan', 'com a regra, o barco não leva a comida da ração');
    assert.equal(route(without(d, 'quayRationFrom')), 'magan', 'sem a regra, o barco vai a Magan');
  });

  it('a IA da era 10 guarda a próxima ração do exército antes de gastar comida em trabalhadores (rodada 47)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.rationReserve, 1, 'uma ração');
    // Com 120 de alimento e a ração de 100 a cada 30 s: com a regra, o trabalhador de 50 não sai, porque deixaria 70 no
    // celeiro; sem a regra nos dados, sai.
    const workers = (D) => {
      const g = richCity(D);
      const p = g.s.players[1];
      const before = mine(g, 1, 'unit', 'worker').length;
      for (let i = 0; i < 6; i++) {
        Object.assign(p.resources, { food: 120 });
        p.lastUpkeep = 100;
        runTicks(g, 10);
      }
      const queued = mine(g, 1, 'building').reduce((a, b) => a + b.queue.filter((q) => q.kind === 'unit' && q.type === 'worker').length, 0);
      return queued + mine(g, 1, 'unit', 'worker').length - before;
    };
    assert.equal(workers(d), 0, 'com a regra, nenhum trabalhador come a ração');
    assert.above(workers(without(d, 'rationReserveFrom')), 0, 'sem a regra, o trabalhador sai');
  });

  it('a IA da era 10 com fome manda os ociosos à comida e tira gente da madeira e do barro para ela (rodada 47)', async () => {
    const d = await data();
    // Sem o segundo Cais, que tira trabalhadores para a obra nas duas versões: só a regra da comida primeiro muda.
    const onFood = (D) => {
      const g = clearFoes(quiet(atomGame(D)));
      exploreAll(g, 1);
      const p = g.s.players[1];
      p.controller = 'ai';
      for (let i = 0; i < 12; i++) {   // um minuto e pouco de decisões, sempre com fome
        Object.assign(p.resources, { food: 0, wood: 400, clay: 400 });
        p.hungry = true;
        runTicks(g, 60);
      }
      return mine(g, 1, 'unit', 'worker').filter((u) => u.order && u.order.type === 'gather' && u.order.res === 'food').length;
    };
    const base = without(d, 'secondQuayFrom'), a = onFood(base), b = onFood(without(base, 'foodFirstFrom'));
    assert.above(a, b, 'com fome, mais gente na comida: ' + a + ' contra ' + b);
  });

  it('IA × IA desde a era 10: tanques de batalha, antitanques, aviões da era, a Usina e as técnicas', async () => {
    const d = await data();
    const g = atomGame(d, { conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const made = new Set();
    for (let i = 0; i < 168 && !g.s.winner; i++) {   // 14 min, olhando a cada 5 s
      runTicks(g, 50);
      for (const e of g.s.entities.values()) if (e.kind === 'unit' || e.kind === 'building') made.add(e.type);
    }
    for (const pid of [1, 2]) {
      const p = g.s.players[pid];
      const done = NEW_TECHS.filter((t) => p.techs[t]);
      assert.ok(p.techs.battleTanks && p.techs.guidedMissiles && p.techs.nuclearPower && done.length >= 7, 'as técnicas da era ' + pid + ' aos ' + Math.round(g.s.tick / 60) / 10 + ' min: ' + done.join(','));
    }
    for (const t of ['battleTank', 'atgm', 'nuclearPlant']) assert.ok(made.has(t), t + ' em ' + [...made].join(','));
    assert.ok(['jetFighter', 'attackHelicopter', 'transportHelicopter'].some((t) => made.has(t)), 'um avião da era 10: ' + [...made].join(','));
    assert.ok(made.has('samBattery') || made.has('missileLauncher'), 'a bateria ou o lançador: ' + [...made].join(','));
    for (const t of GONE) assert.ok(!made.has(t), t + ' saiu da era');
  });

  it('salvar e carregar mantém o satélite em órbita, a usina ligada e o submarino, e a partida segue igual', async () => {
    const d = await data();
    const g = clearFoes(quiet(atomGame(d)));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    const at = openRow(g, 1, 0);
    place(g, 'nuclearPlant', 1, at.x, at.y - 2);
    const at2 = openRow(g, 1, 0, 12), pad = place(g, 'launchSite', 1, at2.x, at2.y - 2);
    p.techs.spaceflight = true;
    Object.assign(p.resources, { wood: 2000, clay: 2000, copper: 500, uranium: 9 });
    const w = nearestNavalSpace(g, c.x, c.y, 60, 1);
    spawn(g, 'submarine', 2, w.x + 0.5, w.y + 0.5);
    enqueue(g, { type: 'train', player: 1, buildingId: pad.id, unitType: 'satellite' });
    runTicks(g, 520);
    assert.ok(p.satUntil > g.s.tick && p.reactorUntil > g.s.tick, 'o satélite em órbita e a usina ligada');
    const g2 = deserialize(d, serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.equal(g2.s.players[1].satUntil, p.satUntil, 'o satélite');
    assert.equal(g2.s.players[1].reactorUntil, p.reactorUntil, 'a usina');
    runTicks(g, 200); runTicks(g2, 200);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
  });

  it('multijogador: a sala começa na era 10 e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(44), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 44, era: 10 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'ATOMO', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'ATOMO', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 10 && bia.g.s.players[2].era === 10);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

// Era 9, da aviação (rodada 43; Parte 10 de docs/MULTIJOGADOR.md): os dados nos dois idiomas, com as onze fichas; a
// partida até a era 8; o começo na era 9; a pesquisa da 8 para a 9; o canhão antiaéreo e a bazuca; a salva do
// lança-foguetes; o combustível dos aviões; o porta-aviões; o avião de transporte com os paraquedistas; o radar; a IA;
// IA × IA com tudo da era; salvar e carregar; e uma sala de duas janelas começando na era 9.

import { describe, it, assert } from './harness.js';
import { data, place, spawn, exploreAll } from './helpers.js';
import { createGame, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed, canTarget, unitStat, isResearching } from '../src/core/rules.js';
import { applyCommand } from '../src/core/commands.js';
import { isPassable } from '../src/core/pathfinding.js';
import { nearestNavalSpace } from '../src/core/naval-space.js';
import { nextEraTech } from '../src/core/eras.js';
import { isVisibleTo, FUEL } from '../src/core/systems.js';
import { isBoardable } from '../src/core/navy.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 7, size: 96, difficulty: 'normal' };
const airGame = (d, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era: 9, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));
const quiet = (g) => { for (const p of g.s.players) if (p) p.controller = 'none'; return g; };
const clearFoes = (g) => { for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u); return g; };
// Os dados sem um ajuste da IA (data/eras.json, bloco ai): a IA de antes naquele ponto.
const without = (d, key) => ({ ...d, eras: { ...d.eras, ai: { ...d.eras.ai, [key]: undefined } } });
const NEW_UNITS = ['monoplane', 'heavyBomber', 'transportPlane', 'carrier', 'mediumTank', 'bazooka', 'aaGun', 'rocketLauncher'];
const CARDS = ['h.era9', 'h.monoplane', 'h.heavyBomber', 'h.airlift', 'h.carrier', 'h.radar', 'h.range', 'h.mediumTank', 'h.bazooka', 'h.flak', 'h.katyusha'];

// Um trecho de chão livre perto do centro (como em tests/era8.test.js): de x0 - 1 a x0 + n + 4 e de y0 - 3 a y0 + 1.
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

describe('Era 9: a Aviação (rodada 43)', () => {
  it('os dados da era 9 se conferem nos dois idiomas, com as onze fichas lidas e a pesquisa da era só na 8', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
      for (const k of ['era.9', 'tech.era9', ...NEW_UNITS.map((u) => 'unit.' + u), 'bld.radar', 'msg.outOfFuel', 'msg.planeLostCargo', 'ui.fuel', 'cmd.land.carrier.desc', 'cmd.land.plane.desc', 'cmd.board.carrier.desc', 'why.noCarrier', 'why.cantReachGround']) assert.ok(loc[k], lang + ' ' + k);
    }
    assert.ok(d.eras.max >= 9);   // a 10, do átomo, desde a rodada 44
    assert.deepEqual(d.eras.items.techs.era9, [8, 8]);
    for (const h of CARDS) {
      const e = d.history.entries[h];
      assert.ok(e && e.sources.length >= 2 && e.sources.some((s) => s.verifiedBy === 'page'), h + ': ficha com fontes lidas');
    }
    for (const u of ['tank', 'gasMortar', 'fighter', 'airship', 'bomber']) assert.deepEqual(d.eras.items.units[u], [8, 8], u + ' fica na era 8');
    for (const u of NEW_UNITS) { assert.ok(d.units[u].off, u); assert.deepEqual(d.eras.items.units[u], [9, ['heavyBomber', 'transportPlane', 'carrier'].includes(u) ? 10 : 9], u); }   // o bombardeiro pesado, o avião de transporte e o porta-aviões seguem na 10 (rodada 44)
    assert.ok(d.buildings.radar.off && d.buildings.radar.airSight > 0 && d.buildings.airfield.airBase, 'o radar e o Campo como base');
    assert.ok(d.units.aaGun.hitsAir && d.units.aaGun.hitsGround === false, 'o antiaéreo só atinge o ar');
    assert.ok(d.units.monoplane.fuel && d.units.heavyBomber.fuel && d.units.transportPlane.fuel && !d.units.fighter.fuel && !d.units.bomber.fuel, 'só os aviões da era 9 têm combustível');
  });

  it('a partida que não chega à era 9 é a de antes: sem a pesquisa da 9, sem o monoplano e sem o radar', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 8, eraMax: 8 }));
    assert.equal(nextEraTech(g, 1), null);
    assert.equal(status(techStatus(g, 1, 'era9')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'monoplane')), 'oculto');
    assert.equal(status(buildingStatus(g, 1, 'radar')), 'oculto');
    const f = spawn(g, 'fighter', 1, 20.5, 20.5);
    runTicks(g, 30);
    assert.equal(f.fuel, undefined, 'o biplano da era 8 não tem combustível');
  });

  it('começar na era 9 dá a cidade da aviação, sem gás nem dirigível e com as técnicas de antes', async () => {
    const d = await data();
    const g = quiet(airGame(d));
    const p = g.s.players[1];
    assert.equal(p.era, 9);
    assert.equal(mine(g, 1, 'unit', 'worker').length, 22);
    assert.equal(mine(g, 1, 'unit', 'rifleman').length, 5);
    assert.equal(mine(g, 1, 'unit', 'machineGun').length, 2);
    assert.equal(p.resources.oil, 200);
    assert.ok(p.techs.tanks && p.techs.aviation && p.techs.gasMask && p.techs.era9, 'as técnicas da era 8');
    assert.ok(!p.techs.monoplanes && !p.techs.radar, 'não as da 9');
    for (const u of ['gasMortar', 'airship', 'tank', 'fighter', 'bomber']) assert.equal(status(unitStatus(g, 1, u)), 'oculto', u + ' não se treina');
    assert.deepEqual(unitStatus(g, 1, 'monoplane').reasons.map((r) => r.key), ['why.needTech'], 'o monoplano espera a pesquisa');
    assert.ok(buildingStatus(g, 1, 'radar').reasons.some((r) => r.key === 'why.needTech'), 'o radar espera a pesquisa');
    assert.equal(status(buildingStatus(g, 1, 'airfield')), 'ok');
    assert.equal(status(buildingStatus(g, 1, 'trench')), 'ok', 'a trincheira segue');
    assert.equal(nextEraTech(g, 1), 'era10', 'depois dela, a 10 (rodada 44)');
  });

  it('da era 8 à 9: a pesquisa pede a Aviação militar, um Campo de aviação e 55 de população', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 8 }));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(nextEraTech(g, 1), 'era9');
    const why = techStatus(g, 1, 'era9').reasons.map((r) => r.key);
    assert.ok(why.includes('why.needTech'), 'sem a aviação: ' + why.join(','));
    p.techs.aviation = true;
    const at = openRow(g, 1, 0);
    place(g, 'airfield', 1, at.x, at.y - 2);
    for (let i = 0; i < 80 && popUsed(g, 1) < 55; i++) spawn(g, 'rifleman', 1, c.x + 4 + (i % 8), c.y + 6 + Math.floor(i / 8));
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 5000, copper: 500, coal: 500, oil: 500 });
    assert.ok(techStatus(g, 1, 'era9').ok, techStatus(g, 1, 'era9').reasons.map((r) => r.key).join(','));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era9' });
    for (let i = 0; i < 300 && p.era === 8; i++) runTicks(g, 10);
    assert.equal(p.era, 9);
    assert.equal(status(techStatus(g, 1, 'monoplanes')), 'ok', 'o monoplano abre');
    assert.equal(status(unitStatus(g, 1, 'gasMortar')), 'oculto', 'o gás sai');
  });

  it('o canhão antiaéreo só atira em aviões e fere 2 vezes mais o bombardeiro; a bazuca fere 3 vezes mais o tanque', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    exploreAll(g, 1); exploreAll(g, 2);
    const c = mine(g, 1, 'building', 'center')[0];
    const aa = spawn(g, 'aaGun', 1, c.x - 4, c.y + 6), baz = spawn(g, 'bazooka', 1, c.x - 2, c.y + 6);
    const hb = spawn(g, 'heavyBomber', 2, c.x - 4, c.y + 10), tank = spawn(g, 'mediumTank', 2, c.x - 2, c.y + 10), rifle = spawn(g, 'rifleman', 2, c.x, c.y + 10);
    assert.ok(canTarget(g, aa, hb) && !canTarget(g, aa, rifle) && !canTarget(g, aa, tank), 'o antiaéreo só alcança o ar');
    assert.ok(canTarget(g, baz, tank) && !canTarget(g, baz, hb), 'a bazuca não alcança o ar');
    const r = applyCommand(g, { type: 'attack', player: 1, unitIds: [aa.id], targetId: rifle.id });
    assert.equal(r.ok, false);
    assert.equal(r.key, 'why.cantReachGround', 'quem só atira no ar é avisado');
    const hb0 = hb.hp, t0 = tank.hp;
    enqueue(g, { type: 'attack', player: 1, unitIds: [aa.id], targetId: hb.id });
    enqueue(g, { type: 'attack', player: 1, unitIds: [baz.id], targetId: tank.id });
    for (let i = 0; i < 300 && (hb.hp === hb0 || tank.hp === t0); i++) runTicks(g, 1);
    assert.equal(hb0 - hb.hp, 12 * 2 - d.units.heavyBomber.armor, 'o tiro antiaéreo no bombardeiro');
    assert.equal(t0 - tank.hp, 14 * 3 - d.units.mediumTank.armor, 'o foguete da bazuca no tanque');
  });

  it('a salva do lança-foguetes fere o inimigo a até 2 tiles do impacto, não quem está longe nem os do dono', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    exploreAll(g, 1); exploreAll(g, 2);
    const at = openRow(g, 1, 6);
    // Os alvos e o do dono são canhões antiaéreos, que não atiram no chão: só o lança-foguetes fere alguém.
    const rl = spawn(g, 'rocketLauncher', 1, at.x - 0.5, at.y + 0.5);
    const target = spawn(g, 'aaGun', 2, at.x + 7.5, at.y + 0.5), near = spawn(g, 'aaGun', 2, at.x + 7.5, at.y - 1.0);
    const far = spawn(g, 'aaGun', 2, at.x + 7.5, at.y - 2.6), own = spawn(g, 'aaGun', 1, at.x + 8.5, at.y + 0.5);
    const hp = (u) => (g.s.entities.has(u.id) ? u.hp : 0), hp0 = new Map([target, near, far, own].map((u) => [u.id, u.hp]));
    const full = 22 - unitStat(g, 2, 'aaGun', 'armor');
    runTicks(g, 6);   // a névoa se atualiza a cada 5 tiques: o alvo, a 8 tiles, fica à vista
    assert.ok(applyCommand(g, { type: 'attack', player: 1, unitIds: [rl.id], targetId: target.id }).ok, 'o alvo à vista');
    for (let i = 0; i < 400 && hp(target) === hp0.get(target.id); i++) runTicks(g, 1);
    assert.equal(hp0.get(target.id) - hp(target), full, 'o alvo leva o golpe inteiro');
    assert.equal(hp0.get(near.id) - hp(near), Math.round(full * 0.6 * 10) / 10, 'quem está a 1,5 tile leva 60%');
    assert.equal(hp(far), hp0.get(far.id), 'a 3,1 tiles, nada');   // o centro do impacto é o alvo
    assert.equal(hp(own), hp0.get(own.id), 'os do dono, nada');
  });

  it('o combustível: o avião da era 9 gasta no ar, volta sozinho ao Campo, enche o tanque e, sem base, cai', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const at = openRow(g, 1, 0);
    const field = place(g, 'airfield', 1, at.x, at.y - 2), fc = { x: field.x + 1.5, y: field.y + 1.5 };
    const m = spawn(g, 'monoplane', 1, fc.x, fc.y), full = d.units.monoplane.fuel * 10;
    runTicks(g, 20);
    assert.equal(m.fuel, full, 'na base, o tanque fica cheio');
    const away = { x: Math.min(g.s.map.w - 3, Math.max(2, fc.x + (fc.x < g.s.map.w / 2 ? 30 : -30))), y: fc.y };
    enqueue(g, { type: 'move', player: 1, unitIds: [m.id], x: away.x, y: away.y });
    runTicks(g, 60);
    assert.ok(m.fuel < full, 'no ar, gasta: ' + m.fuel);
    // Com o combustível só para a volta, ela começa sozinha.
    const dist = Math.hypot(m.x - fc.x, m.y - fc.y), perTick = d.units.monoplane.speed / 10;
    m.fuel = Math.ceil(dist / perTick) + FUEL.margin * 10;
    runTicks(g, 1);
    assert.ok(m.order && m.order.refuel && m.order.type === 'move', 'volta à base: ' + JSON.stringify(m.order));
    for (let i = 0; i < 80 && m.fuel < full; i++) runTicks(g, 10);
    assert.equal(m.fuel, full, 'reabasteceu');
    assert.ok(Math.hypot(m.x - fc.x, m.y - fc.y) <= FUEL.reach + 0.5, 'perto do Campo');
    // Sem base, cai quando o combustível acaba.
    removeEntity(g, field);
    m.fuel = 5; g.events = [];
    runTicks(g, 8);
    assert.ok(!g.s.entities.has(m.id), 'caiu');
    assert.ok(g.events.some((e) => e.type === 'notify' && e.key === 'msg.outOfFuel' && e.player === 1), 'o aviso');
  });

  it('o porta-aviões leva só aviões, que reabastecem a bordo e decolam de onde ele está em direção ao ponto', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const c = mine(g, 1, 'building', 'center')[0];
    const w = nearestNavalSpace(g, c.x, c.y, 60, 1);
    assert.ok(w, 'há água no mapa');
    const ship = spawn(g, 'carrier', 1, w.x + 0.5, w.y + 0.5);
    const m1 = spawn(g, 'monoplane', 1, w.x + 3.5, w.y + 3.5), m2 = spawn(g, 'heavyBomber', 1, w.x - 2.5, w.y + 3.5);
    const rifle = spawn(g, 'rifleman', 1, c.x + 3, c.y + 5), bip = spawn(g, 'fighter', 1, w.x + 2.5, w.y - 2.5);
    const tp = spawn(g, 'transportPlane', 1, w.x - 2.5, w.y - 2.5);
    assert.ok(isBoardable(g, m1, ship) && !isBoardable(g, rifle, ship) && isBoardable(g, rifle), 'o soldado não sobe no porta-aviões, mas sobe em navio comum');
    assert.ok(!isBoardable(g, bip, ship) && !isBoardable(g, bip), 'o biplano da era 8 não pousa no porta-aviões');
    assert.ok(!isBoardable(g, tp, ship) && !isBoardable(g, tp), 'nem o avião de transporte');
    assert.equal(applyCommand(g, { type: 'board', player: 1, unitIds: [rifle.id], shipId: ship.id }).ok, false, 'o soldado é recusado');
    assert.ok(applyCommand(g, { type: 'board', player: 1, unitIds: [m1.id, m2.id], shipId: ship.id }).ok);
    const x0 = ship.x, y0 = ship.y;
    for (let i = 0; i < 60 && (ship.cargo || []).length < 2; i++) runTicks(g, 10);
    assert.equal((ship.cargo || []).length, 2, 'os dois pousaram');
    assert.ok(Math.hypot(ship.x - x0, ship.y - y0) < 0.01, 'o navio não saiu do lugar');
    m1.fuel = 100;
    runTicks(g, 30);
    assert.ok(m1.fuel > 250, 'reabastece a bordo: ' + m1.fuel);
    const goal = { x: c.x + 2, y: c.y + 2 };
    assert.ok(applyCommand(g, { type: 'land', player: 1, unitIds: [ship.id], x: goal.x, y: goal.y }).ok);
    for (let i = 0; i < 20 && (ship.cargo || []).length; i++) runTicks(g, 5);
    assert.ok(!(ship.cargo && ship.cargo.length), 'decolaram');
    assert.ok(!m1.aboard && Math.hypot(m1.x - ship.x, m1.y - ship.y) < 8, 'de perto do navio');
    assert.ok(m1.order && m1.order.type === 'attackMove' && m1.order.x === goal.x, 'em direção ao ponto');
  });

  it('o avião de transporte leva os soldados e os solta de paraquedas em volta do ponto', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const c = mine(g, 1, 'building', 'center')[0], at = openRow(g, 1, 4);
    const tp = spawn(g, 'transportPlane', 1, at.x + 0.5, at.y - 1.5);
    const crew = [0, 1, 2].map((k) => spawn(g, 'rifleman', 1, at.x + 1.5 + k, at.y + 0.5));
    assert.ok(applyCommand(g, { type: 'board', player: 1, unitIds: crew.map((u) => u.id), shipId: tp.id }).ok);
    for (let i = 0; i < 60 && (tp.cargo || []).length < 3; i++) runTicks(g, 10);
    assert.equal((tp.cargo || []).length, 3, 'subiram');
    const drop = { x: Math.round(g.s.map.w / 2), y: Math.round(g.s.map.h / 2) };
    assert.ok(applyCommand(g, { type: 'land', player: 1, unitIds: [tp.id], x: drop.x, y: drop.y }).ok);
    for (let i = 0; i < 120 && (tp.cargo || []).length; i++) runTicks(g, 10);
    assert.ok(!(tp.cargo && tp.cargo.length), 'soltou todos');
    for (const u of crew) assert.ok(!u.aboard && Math.hypot(u.x - drop.x, u.y - drop.y) < 9, 'no chão, perto do ponto: ' + u.x.toFixed(1) + ',' + u.y.toFixed(1));
    assert.ok(Math.hypot(c.x - drop.x, c.y - drop.y) > 15, 'longe de casa');
  });

  it('sem combustível, o avião de transporte cai com quem leva, e o aviso diz quantos', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const at = openRow(g, 1, 4);
    const tp = spawn(g, 'transportPlane', 1, at.x + 0.5, at.y - 1.5);
    const crew = [0, 1].map((k) => spawn(g, 'rifleman', 1, at.x + 1.5 + k, at.y + 0.5));
    enqueue(g, { type: 'board', player: 1, unitIds: crew.map((u) => u.id), shipId: tp.id });
    for (let i = 0; i < 60 && (tp.cargo || []).length < 2; i++) runTicks(g, 10);
    assert.equal((tp.cargo || []).length, 2, 'subiram');
    tp.fuel = 4; g.events = [];
    runTicks(g, 8);
    assert.ok(!g.s.entities.has(tp.id) && crew.every((u) => !g.s.entities.has(u.id)), 'caiu com os dois');
    assert.ok(g.events.some((e) => e.key === 'msg.planeLostCargo' && e.params.n === 2), 'o aviso');
  });

  it('a Estação de radar mostra o avião inimigo a até 26 tiles, mesmo sob a névoa, e só ele', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const at = openRow(g, 1, 0), radar = place(g, 'radar', 1, at.x, at.y - 2), rc = { x: radar.x + 1, y: radar.y + 1 };
    const m = g.s.map, dir = rc.x < m.w / 2 ? 1 : -1;
    const plane = spawn(g, 'monoplane', 2, rc.x + dir * 22, rc.y), foot = spawn(g, 'rifleman', 2, rc.x + dir * 22, rc.y + 3);
    plane.order = null; foot.order = null;
    runTicks(g, 5);
    assert.ok(isVisibleTo(g, 1, plane), 'o avião a 22 tiles aparece');
    assert.ok(!isVisibleTo(g, 1, foot), 'o soldado ao lado, não');
    plane.x = rc.x + dir * 30; foot.x = rc.x - dir * 40;
    runTicks(g, 5);
    assert.ok(!isVisibleTo(g, 1, plane), 'a 30 tiles, não');
  });

  it('a IA da era 9: tanque médio, antiaérea e foguetes na Oficina, bazuca no Quartel, monoplano no Campo e o radar', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const p = g.s.players[1];
    p.controller = 'ai';
    Object.assign(p.techs, { monoplanes: true, heavyBombers: true, airlift: true, radar: true, mediumTanks: true, bazookas: true, antiAircraft: true, rocketArtillery: true });
    Object.assign(p.resources, { food: 4000, wood: 4000, clay: 3000, copper: 600, coal: 600, oil: 800 });
    const at = openRow(g, 1, 0);
    place(g, 'airfield', 1, at.x, at.y - 2);
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
      runTicks(g, 10);
      for (const b of mine(g, 1, 'building')) for (const q of b.queue) if (q.kind === 'unit') seen.add(q.type);
      for (const b of mine(g, 1, 'building')) seen.add(b.type);
      if (['mediumTank', 'bazooka', 'monoplane', 'radar'].every((t) => seen.has(t)) && (seen.has('aaGun') || seen.has('rocketLauncher'))) break;
    }
    for (const t of ['mediumTank', 'bazooka', 'monoplane', 'radar']) assert.ok(seen.has(t), t + ' em ' + [...seen].join(','));
    assert.ok(seen.has('aaGun') || seen.has('rocketLauncher'), 'a antiaérea ou o lança-foguetes');
    assert.ok(!seen.has('gasMortar') && !seen.has('tank'), 'nada da era 8 que saiu');
  });

  // Uma cidade da era 8 com a pesquisa da era 9 devida: Campo, Aviação militar, 56 de população, casas de sobra e, como
  // nos testes da rodada 42, as técnicas que a cidade de meio de partida já tem (sem elas, a IA as pesquisava antes de
  // tudo, com outro gasto).
  const dueCity = (D, res, techs = {}) => {
    const g = quiet(createGame(D, 'free_procedural', { ...OPTS, era: 8 }));
    const p = g.s.players[1];
    p.controller = 'ai';
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    Object.assign(p.techs, { accounting: true, canals: true, bronze: true, wagons: true, gasWarfare: true, gasMask: true, aviation: true, ...techs });
    const at = openRow(g, 1, 0);
    place(g, 'airfield', 1, at.x, at.y - 2);
    for (let k = 0; k < 6; k++) { const h = openRow(g, 1, 0); place(g, 'house', 1, h.x, h.y - 2); }
    const c = mine(g, 1, 'building', 'center')[0];
    while (mine(g, 1, 'unit', 'worker').length < 20) spawn(g, 'worker', 1, c.x - 1, c.y + 4);
    for (let i = 0; i < 80 && popUsed(g, 1) < 56; i++) spawn(g, 'rifleman', 1, c.x + 4 + (i % 8), c.y + 6 + Math.floor(i / 8));
    runTicks(g, 10);   // a primeira decisão marca a chegada à era 8
    for (const b of mine(g, 1, 'building')) b.queue = [];   // o que ela pôs na fila, com os recursos do começo, sai
    g.s.tick = 6000;   // 10 min: a pesquisa da era 9 é devida e a meta de trabalhadores está no teto
    Object.assign(p.resources, res);
    p.hungry = false; p.upkeepTimer = 0;
    return g;
  };

  it('a IA da era 8 não persegue a era 9: nem com tudo à mão a pesquisa sai, e para o jogador ela segue aberta (rodada 43)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.stayFrom, 8, 'da era 8 em diante');
    const res = { food: 2000, wood: 2000, clay: 2000, copper: 300, coal: 300, oil: 600 };
    const g = dueCity(d, res);
    assert.ok(techStatus(g, 1, 'era9').ok, 'a pesquisa está à mão');
    runTicks(g, 50);
    assert.ok(!isResearching(g, 1, 'era9'), 'a IA não a pesquisa');
    const g2 = dueCity(without(d, 'stayFrom'), res);
    runTicks(g2, 50);
    assert.ok(isResearching(g2, 1, 'era9'), 'sem a regra nos dados, a IA a pesquisa');
  });

  it('IA × IA desde a era 9: tanques médios, bazucas, aviões novos, radar e as técnicas da era', async () => {
    const d = await data();
    const g = airGame(d, { conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const made = new Set();
    for (let i = 0; i < 168 && !g.s.winner; i++) {   // 14 min, olhando a cada 5 s
      runTicks(g, 50);
      for (const e of g.s.entities.values()) if (e.kind === 'unit' || e.kind === 'building') made.add(e.type);
    }
    for (const pid of [1, 2]) {
      const p = g.s.players[pid];
      assert.ok(p.techs.monoplanes && p.techs.mediumTanks && p.techs.bazookas, 'as técnicas da era ' + pid + ': ' + Object.keys(p.techs).filter((t) => ['monoplanes', 'heavyBombers', 'airlift', 'carriers', 'radar', 'mediumTanks', 'bazookas', 'antiAircraft', 'rocketArtillery'].includes(t)).join(','));
    }
    for (const t of ['mediumTank', 'bazooka', 'monoplane', 'radar']) assert.ok(made.has(t), t + ' em ' + [...made].join(','));
    assert.ok(made.has('aaGun') || made.has('rocketLauncher'), 'a antiaérea ou o lança-foguetes: ' + [...made].join(','));
    assert.ok(!made.has('gasMortar') && !made.has('airship'), 'nada do que saiu');
  });

  it('salvar e carregar mantém o combustível e os aviões a bordo do porta-aviões, e a partida segue igual', async () => {
    const d = await data();
    const g = clearFoes(quiet(airGame(d)));
    const c = mine(g, 1, 'building', 'center')[0], w = nearestNavalSpace(g, c.x, c.y, 60, 1);
    const ship = spawn(g, 'carrier', 1, w.x + 0.5, w.y + 0.5), m1 = spawn(g, 'monoplane', 1, w.x + 2.5, w.y + 2.5);
    const m2 = spawn(g, 'monoplane', 1, c.x + 2, c.y + 9);
    enqueue(g, { type: 'board', player: 1, unitIds: [m1.id], shipId: ship.id });
    enqueue(g, { type: 'move', player: 1, unitIds: [m2.id], x: c.x + 20, y: c.y + 9 });
    runTicks(g, 80);
    assert.ok(m1.aboard === ship.id && m2.fuel < d.units.monoplane.fuel * 10, 'um a bordo, o outro gastando');
    const g2 = deserialize(d, serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.equal(g2.s.entities.get(m2.id).fuel, m2.fuel, 'o combustível');
    runTicks(g, 200); runTicks(g2, 200);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
  });

  it('multijogador: a sala começa na era 9 e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(43), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 43, era: 9 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'AVIACAO', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'AVIACAO', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 9 && bia.g.s.players[2].era === 9);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

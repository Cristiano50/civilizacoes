// A era 8, da Grande Guerra (rodada 41; Parte 9 de docs/MULTIJOGADOR.md): o tanque, o gás com a máscara, a camada do ar
// com o caça, o dirigível e o bombardeiro, a trincheira e o arame, a IA que usa tudo isso e a partida que não chega à
// era 8 igual à de antes.
import { describe, it, assert } from './harness.js';
import { data, place, spawn, exploreAll } from './helpers.js';
import { createGame, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue, step } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed, moveSpeed, canTarget } from '../src/core/rules.js';
import { applyCommand } from '../src/core/commands.js';
import { isPassable } from '../src/core/pathfinding.js';
import { nextEraTech } from '../src/core/eras.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 7, size: 96, difficulty: 'normal' };
// Até a era 8, como na rodada 41 (eraMax: 8): desde a rodada 43 a última era, sem eraMax, é a 9.
const warGame = (d, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era: 8, eraMax: 8, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));
const nodesOf = (g, type) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === type);
const quiet = (g) => { for (const p of g.s.players) if (p) p.controller = 'none'; return g; };
// A cidade de 25 min já escolheu os ramos e pesquisou as técnicas da era (rodada 42): sem isso, a IA dos testes de
// decisão pesquisava o bronze e a máscara antes de tudo, com outra reserva.
const grown = (p) => Object.assign(p.techs, { accounting: true, canals: true, bronze: true, wagons: true, tanks: true, aviation: true, bombers: true, airships: true, gasWarfare: true, gasMask: true });
// Os dados sem um ajuste da IA da rodada 42 (data/eras.json, bloco ai): a IA da rodada 41 naquele ponto.
const without = (d, key) => ({ ...d, eras: { ...d.eras, ai: { ...d.eras.ai, [key]: undefined } } });
// Um trecho de chão livre perto do centro, para as peças do teste: de x0 - 1 a x0 + n + 4 e de y0 - 3 a y0 + 1, todo
// passável e sem nada em cima (a trincheira, o arame e os atiradores do teste cabem nele).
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

describe('Era 8: a Grande Guerra (rodada 41)', () => {
  it('os dados da era 8 se conferem nos dois idiomas, com as onze fichas e a pesquisa da era só na 7', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
      for (const k of ['era.8', 'tech.era8', 'unit.tank', 'unit.gasMortar', 'unit.fighter', 'unit.airship', 'unit.bomber', 'bld.airfield', 'bld.trench', 'bld.wire', 'tech.gasMask', 'msg.gasAttack', 'why.cantReachAir']) assert.ok(loc[k], lang + ' ' + k);
    }
    assert.ok(d.eras.max >= 8);   // a 9, da aviação, desde a rodada 43
    assert.deepEqual(d.eras.items.techs.era8, [7, 7]);
    for (const h of ['h.era8', 'h.tank', 'h.gas', 'h.geneva', 'h.gasMask', 'h.fighter', 'h.zeppelin', 'h.gotha', 'h.airWar', 'h.trenches', 'h.barbedWire']) assert.ok(d.history.entries[h] && d.history.entries[h].sources.length >= 1, h);
    assert.equal(d.techs.gasWarfare.historyRef, 'h.geneva', 'a pesquisa do gás mostra o Protocolo de Genebra');
    for (const u of ['tank', 'gasMortar', 'fighter', 'airship', 'bomber']) assert.ok(d.units[u].off, u);
    for (const b of ['airfield', 'trench', 'wire']) assert.ok(d.buildings[b].off, b);
    assert.ok(d.units.fighter.air && d.units.fighter.hitsAir && d.units.rifleman.hitsAir && d.units.machineGun.hitsAir && !d.units.cannon.hitsAir && !d.units.bomber.hitsAir, 'quem voa e quem atinge o ar');
  });

  it('a partida que não chega à era 8 é a de antes: sem a grade da trincheira, com os poços de 300 e sem a 8', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { ...OPTS, era: 7, eraMax: 7 });
    assert.ok(!g.s.map.cover, 'sem a grade');
    assert.ok(nodesOf(g, 'oilWell').length === 6 && nodesOf(g, 'oilWell').every((w) => w.amount === 300), 'os poços de antes');
    assert.equal(nextEraTech(g, 1), null);
    assert.equal(status(techStatus(g, 1, 'era8')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'tank')), 'oculto');
    assert.equal(status(buildingStatus(g, 1, 'airfield')), 'oculto');
    const free = createGame(d, 'free_procedural', OPTS);
    assert.ok(!free.s.map.cover && !free.s.gas && !free.s.eras, 'nem na partida sem eras');
  });

  it('começar na era 8 dá a cidade da Grande Guerra: metralhadoras, petróleo, poços de 500 e as técnicas de antes', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    const p = g.s.players[1];
    assert.equal(p.era, 8);
    assert.equal(mine(g, 1, 'unit', 'rifleman').length, 5);
    assert.equal(mine(g, 1, 'unit', 'machineGun').length, 2);
    assert.equal(mine(g, 1, 'unit', 'horseman').length, 1);
    assert.equal(p.resources.oil, 160);
    assert.ok(p.techs.maxim && p.techs.combustion && p.techs.boltAction && p.techs.quickFiring && p.techs.era8, 'as técnicas da era 7');
    assert.ok(!p.techs.tanks && !p.techs.gasMask && !p.techs.aviation, 'não as da 8');
    assert.ok(g.s.map.cover instanceof Uint8Array, 'a grade da trincheira e do arame');
    assert.equal(nodesOf(g, 'oilWell').length, 6, 'três poços por cidade, nos mesmos lugares');
    assert.ok(nodesOf(g, 'oilWell').every((w) => w.amount === 500), 'de 500 cada');
    assert.equal(status(buildingStatus(g, 1, 'airfield')), 'ok');
    assert.equal(status(buildingStatus(g, 1, 'trench')), 'ok');
    assert.deepEqual(unitStatus(g, 1, 'tank').reasons.map((r) => r.key), ['why.needTech'], 'o tanque espera a pesquisa');
    assert.equal(nextEraTech(g, 1), null, 'a 8 é a última');
  });

  it('da era 7 à 8: a pesquisa pede o Motor a combustão, uma Oficina e 50 de população', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 7, eraMax: 8 }));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(nextEraTech(g, 1), 'era8');
    const why = techStatus(g, 1, 'era8').reasons.map((r) => r.key);
    assert.ok(why.includes('why.needTech'), 'sem o motor: ' + why.join(','));
    p.techs.combustion = true;
    for (let i = 0; i < 80 && popUsed(g, 1) < 50; i++) spawn(g, 'rifleman', 1, c.x + 4 + (i % 8), c.y + 6 + Math.floor(i / 8));
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 5000, copper: 500, coal: 500, oil: 500 });
    assert.ok(techStatus(g, 1, 'era8').ok, techStatus(g, 1, 'era8').reasons.map((r) => r.key).join(','));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era8' });
    for (let i = 0; i < 300 && p.era === 7; i++) runTicks(g, 10);
    assert.equal(p.era, 8);
    assert.equal(status(techStatus(g, 1, 'tanks')), 'ok', 'o Tanque abre');
    assert.equal(nextEraTech(g, 1), null, 'a 8 é a última');
  });

  it('a camada do ar: o caça voa em linha reta por cima de tudo, e do chão só o fuzil e a metralhadora o alcançam', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    exploreAll(g, 1); exploreAll(g, 2);
    const c = mine(g, 1, 'building', 'center')[0];
    const f = spawn(g, 'fighter', 1, c.x - 3, c.y - 3), ship = spawn(g, 'airship', 2, c.x + 9, c.y - 3), bomber = spawn(g, 'bomber', 2, c.x + 9, c.y + 1);
    const rifle = spawn(g, 'rifleman', 1, c.x + 4, c.y + 5), gun = spawn(g, 'cannon', 1, c.x + 5, c.y + 6), tank = spawn(g, 'tank', 1, c.x + 6, c.y + 5);
    assert.ok(canTarget(g, rifle, ship) && canTarget(g, f, ship) && canTarget(g, f, rifle), 'o fuzil e o caça alcançam o ar; o caça ataca o chão também');
    assert.ok(!canTarget(g, gun, ship) && !canTarget(g, tank, bomber) && !canTarget(g, ship, f) && canTarget(g, bomber, rifle), 'o canhão e o tanque não alcançam o ar; o dirigível e o bombardeiro só atacam o chão');
    const r = applyCommand(g, { type: 'attack', player: 1, unitIds: [gun.id, tank.id], targetId: ship.id });
    assert.equal(r.ok, false);
    assert.equal(r.key, 'why.cantReachAir', 'quem não alcança o ar é avisado');
    assert.ok(applyCommand(g, { type: 'attack', player: 1, unitIds: [gun.id, rifle.id], targetId: ship.id }).ok, 'com o fuzil, o ataque sai, e só ele vai');
    assert.ok(!(gun.order && gun.order.type === 'attack'), 'o canhão fica de fora');
    // O caça vai em linha reta, por cima do centro da cidade, sem desviar: do começo ao ponto em que parou (o tile livre
    // mais perto do clicado, como as outras unidades), todos os pontos do voo ficam na reta.
    const goal = { x: c.x + c.size + 4, y: c.y + c.size + 4 }, x0 = f.x, y0 = f.y, track = [];
    enqueue(g, { type: 'move', player: 1, unitIds: [f.id], x: goal.x, y: goal.y });
    for (let i = 0; i < 80; i++) { runTicks(g, 1); track.push({ x: f.x, y: f.y }); }
    assert.ok(Math.hypot(f.x - goal.x, f.y - goal.y) < 1.6, 'chegou: ' + f.x.toFixed(1) + ',' + f.y.toFixed(1));
    const ux = f.x - x0, uy = f.y - y0, l = Math.hypot(ux, uy);
    const off = Math.max(...track.map((q) => Math.abs((q.x - x0) * uy - (q.y - y0) * ux) / l));
    assert.ok(off < 0.05, 'sem desvio: ' + off.toFixed(3));
    const line = (x, y) => Math.abs((x - x0) * uy - (y - y0) * ux) / l < 0.7;
    let over = false;
    for (let y = c.y; y < c.y + c.size; y++) for (let x = c.x; x < c.x + c.size; x++) if (line(x + 0.5, y + 0.5)) over = true;
    assert.ok(over, 'a reta passa por cima do centro da cidade');
  });

  it('o caça derruba o dirigível, e o bombardeiro arrasa a casa: 3 vezes o golpe contra construção', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    exploreAll(g, 1); exploreAll(g, 2);
    const rc = mine(g, 2, 'building', 'center')[0];
    const f = spawn(g, 'fighter', 1, rc.x - 6, rc.y - 6), ship = spawn(g, 'airship', 2, rc.x - 2, rc.y - 6);
    runTicks(g, 10);
    enqueue(g, { type: 'attack', player: 1, unitIds: [f.id], targetId: ship.id });
    for (let i = 0; i < 400 && g.s.entities.has(ship.id); i++) runTicks(g, 1);
    assert.ok(!g.s.entities.has(ship.id), 'o dirigível caiu');
    const house = place(g, 'house', 2, Math.floor(rc.x) - 6, Math.floor(rc.y) + 6);
    const b = spawn(g, 'bomber', 1, house.x - 3, house.y - 3), hp0 = house.hp;
    runTicks(g, 10);
    enqueue(g, { type: 'attack', player: 1, unitIds: [b.id], targetId: house.id });
    for (let i = 0; i < 200 && house.hp === hp0; i++) runTicks(g, 1);
    assert.equal(hp0 - house.hp, 34 * 3 - d.buildings.house.armor, 'uma bomba');
  });

  it('o gás: a nuvem fica 18 s onde a granada caiu e fere o inimigo; a máscara, o tanque e o avião não sentem', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    for (const pid of [1, 2]) for (const u of mine(g, pid, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    exploreAll(g, 1); exploreAll(g, 2);
    const rc = mine(g, 2, 'building', 'center')[0], at = { x: rc.x - 13, y: rc.y - 13 };   // longe das flechas do centro rival
    const mortar = spawn(g, 'gasMortar', 1, at.x - 6, at.y), foe = spawn(g, 'rifleman', 2, at.x, at.y);
    runTicks(g, 10);
    enqueue(g, { type: 'attack', player: 1, unitIds: [mortar.id], targetId: foe.id });
    for (let i = 0; i < 100 && !g.s.gas; i++) runTicks(g, 1);
    assert.ok(g.s.gas && g.s.gas.length === 1, 'a nuvem');
    const cloud = g.s.gas[0];
    assert.ok(Math.hypot(cloud.x - foe.x, cloud.y - foe.y) < 0.6 && cloud.r === 2.2, 'onde a granada caiu');
    assert.ok(Math.abs(cloud.until - g.s.tick - 180) <= 1, '18 s: ' + (cloud.until - g.s.tick));
    removeEntity(g, mortar);   // sem mais granadas: só a nuvem; e cada prova sozinha nela, para ninguém lutar com ninguém
    const hp0 = foe.hp;
    g.events = [];
    g.s.players[2].lastAlert = -1e9;   // o aviso divide o intervalo com os outros alertas (o tiro do morteiro acabou de dar um)
    runTicks(g, 50);
    assert.equal(hp0 - foe.hp, 15, '3 de vida por segundo');
    assert.ok(g.events.some((ev) => ev.type === 'notify' && ev.key === 'msg.gasAttack' && ev.player === 2), 'o aviso');
    removeEntity(g, foe);
    const tank = spawn(g, 'tank', 2, cloud.x + 0.4, cloud.y), ship = spawn(g, 'airship', 2, cloud.x - 0.4, cloud.y);
    runTicks(g, 30);
    assert.ok(tank.hp === g.data.units.tank.hp && ship.hp === g.data.units.airship.hp, 'o tanque e o avião não sentem');
    removeEntity(g, tank); removeEntity(g, ship);
    const friend = spawn(g, 'rifleman', 1, cloud.x, cloud.y);
    runTicks(g, 30);
    assert.equal(friend.hp, g.data.units.rifleman.hp, 'quem é da cidade que soltou o gás não sente');
    removeEntity(g, friend);
    g.s.players[2].techs.gasMask = true;
    const masked = spawn(g, 'rifleman', 2, cloud.x, cloud.y);
    runTicks(g, 30);
    assert.equal(masked.hp, g.data.units.rifleman.hp, 'com a máscara, nada');
    runTicks(g, 100);
    assert.ok(!g.s.gas, 'a nuvem some no prazo');
  });

  it('a trincheira dá 3 de armadura à infantaria da cidade; o arame atrasa o inimigo, não o dono, o tanque nem o avião', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    const m = g.s.map, at = openRow(g, 1, 4);
    const tr = place(g, 'trench', 1, at.x, at.y), wire = place(g, 'wire', 1, at.x + 2, at.y);
    assert.equal(m.cover[at.y * m.w + at.x], 1, 'a grade marca a trincheira');
    assert.equal(m.cover[at.y * m.w + at.x + 2], 2, 'e o arame');
    // A trincheira: a metralhadora rival fere 5 fora dela e 2 dentro.
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    exploreAll(g, 1); exploreAll(g, 2);
    const hit = (x, y) => {
      const man = spawn(g, 'rifleman', 1, x, y), mg = spawn(g, 'machineGun', 2, x + 4, y + 0.2), hp0 = man.hp;
      runTicks(g, 5);
      enqueue(g, { type: 'attack', player: 2, unitIds: [mg.id], targetId: man.id });
      for (let i = 0; i < 100 && man.hp === hp0; i++) runTicks(g, 1);
      const dmg = hp0 - man.hp;
      removeEntity(g, man); removeEntity(g, mg);
      return Math.round(dmg * 10) / 10;
    };
    const inside = hit(at.x + 0.5, at.y + 0.5), outside = hit(at.x + 0.5, at.y - 2.5);
    assert.equal(outside - inside, 3, 'fora ' + outside + ', dentro ' + inside);
    // O arame: o inimigo a pé vai a 35%; o dono, o tanque e o avião, não.
    const foe = spawn(g, 'rifleman', 2, at.x + 2.5, at.y + 0.5), own = spawn(g, 'rifleman', 1, at.x + 2.5, at.y + 0.5);
    const ftank = spawn(g, 'tank', 2, at.x + 2.5, at.y + 0.5), fplane = spawn(g, 'fighter', 2, at.x + 2.5, at.y + 0.5);
    const v = (u) => g.data.units[u.type].speed;
    assert.equal(Math.round(moveSpeed(g, foe) / v(foe) * 100), 35);
    assert.ok(moveSpeed(g, own) === v(own) && moveSpeed(g, ftank) === v(ftank) && moveSpeed(g, fplane) === v(fplane), 'o dono, o tanque e o avião passam livres');
    // Destruída a peça, a grade se limpa.
    removeEntity(g, wire); removeEntity(g, tr);
    assert.ok(m.cover[at.y * m.w + at.x] === 0 && m.cover[at.y * m.w + at.x + 2] === 0, 'a grade limpa');
  });

  it('a IA da era 8: o tanque na Oficina antes do canhão, o Campo guarda o petróleo dele, e os aviões saem ao bombardeio', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    const p = g.s.players[1];
    p.controller = 'ai';
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    Object.assign(p.techs, { tanks: true, aviation: true, bombers: true });
    Object.assign(p.resources, { food: 3000, wood: 3000, clay: 2000, copper: 400, coal: 300, oil: 400 });
    const home = mine(g, 1, 'building', 'center')[0];
    const bombers = [0, 1].map((k) => spawn(g, 'bomber', 1, home.x - 2 - k, home.y + 2));
    let tankFirst = false, raid = null;
    for (let i = 0; i < 120 && !(tankFirst && raid); i++) {
      runTicks(g, 10);
      const shop = mine(g, 1, 'building', 'workshop')[0];
      if (shop && shop.queue.length && shop.queue[0].type === 'tank') tankFirst = true;
      if (!raid && bombers.every((b) => b.order && b.order.type === 'attack')) raid = g.s.entities.get(bombers[0].order.target);
    }
    assert.ok(tankFirst, 'o tanque sai na Oficina');
    assert.ok(raid && raid.owner === 2 && ['center', 'monument'].includes(raid.type), 'os dois aviões de bomba vão ao centro ou ao templo rival: ' + (raid && raid.type));
    assert.ok(g.s.ai[1].war && g.s.ai[1].war.plan && g.s.ai[1].war.plan.length > 0, 'a linha de trincheira e de arame planejada');
  });

  it('a IA da era 8 com fome segura a Oficina e o Campo, como o quartel; saciada, o tanque e o avião saem (rodada 42)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.hungerHoldFrom, 8, 'só da era 8 em diante');
    const MACHINES = ['tank', 'gasMortar', 'cannon', 'armoredCar', 'truck', 'fighter', 'bomber', 'airship'];
    const setup = (D, hungry) => {
      const g = quiet(warGame(D));
      const p = g.s.players[1];
      p.controller = 'ai';
      for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
      Object.assign(p.techs, { tanks: true, aviation: true, bombers: true });
      Object.assign(p.resources, { food: 0, wood: 3000, clay: 2000, copper: 400, coal: 300, oil: 600 });
      const at = openRow(g, 1, 0);
      place(g, 'airfield', 1, at.x, at.y - 2);
      p.hungry = hungry;
      p.upkeepTimer = 0;   // a ração seguinte só daqui a 30 s: a fome não muda durante o teste
      return g;
    };
    const queued = (g) => mine(g, 1, 'building').flatMap((b) => b.queue.filter((q) => q.kind === 'unit' && MACHINES.includes(q.type)).map((q) => q.type));
    const g = setup(d, true);
    runTicks(g, 200);
    assert.equal(queued(g).join(','), '', 'com fome, a Oficina e o Campo esperam');
    const g2 = setup(d, false);
    runTicks(g2, 200);
    assert.ok(queued(g2).includes('tank') && queued(g2).some((t) => ['fighter', 'bomber', 'airship'].includes(t)), 'saciada, o tanque e o avião saem: ' + queued(g2).join(','));
    const g3 = setup(without(d, 'hungerHoldFrom'), true);
    runTicks(g3, 200);
    assert.ok(queued(g3).length > 0, 'sem a trava nos dados, como na rodada 41, a cidade com fome segue: ' + queued(g3).join(','));
  });

  it('na era 8, o teto de trabalhadores da IA sobe 6, para o petróleo e o carvão não tirarem gente da lavoura (rodada 42)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.workersFrom, 8, 'só da era 8 em diante');
    assert.equal(d.eras.ai.workersAdd, 6);
    const setup = (D) => {
      const g = quiet(warGame(D));
      const p = g.s.players[1];
      p.controller = 'ai';
      for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
      g.s.tick = 6000;   // 10 min: a meta de trabalhadores já está no teto
      Object.assign(p.resources, { food: 3000, wood: 2000, clay: 2000, copper: 200 });
      for (let k = 0; k < 3; k++) { const at = openRow(g, 1, 0); place(g, 'house', 1, at.x, at.y - 2); }   // população de sobra
      const home = mine(g, 1, 'building', 'center')[0];
      while (mine(g, 1, 'unit', 'worker').length < 22) spawn(g, 'worker', 1, home.x - 1, home.y + 4);   // o teto do normal (ai.js, maxWorkers)
      return g;
    };
    const queued = (g) => mine(g, 1, 'building', 'center')[0].queue.filter((q) => q.type === 'worker').length;
    const g = setup(d);
    runTicks(g, 50);
    assert.ok(queued(g) > 0, 'com 22, o centro treina mais um');
    const g2 = setup(without(d, 'workersFrom'));
    runTicks(g2, 50);
    assert.equal(queued(g2), 0, 'sem a regra nos dados, como na rodada 41, para nos 22');
  });

  it('a IA da era 8 volta à obra largada: o trabalhador mais perto retoma a construção que ficou sem construtor (rodada 42)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.orphansFrom, 8, 'só da era 8 em diante');
    const setup = (D) => {
      const g = quiet(warGame(D));
      g.s.players[1].controller = 'ai';
      for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
      const at = openRow(g, 1, 0);
      return { g, site: place(g, 'house', 1, at.x, at.y - 2, false) };   // o alicerce, sem ninguém nele
    };
    const building = (g, site) => mine(g, 1, 'unit', 'worker').some((w) => w.order && w.order.type === 'build' && w.order.target === site.id);
    const { g, site } = setup(d);
    for (let i = 0; i < 30 && !building(g, site); i++) runTicks(g, 10);
    assert.ok(building(g, site), 'um trabalhador voltou à obra');
    const { g: g2, site: site2 } = setup(without(d, 'orphansFrom'));
    runTicks(g2, 300);
    assert.ok(!building(g2, site2), 'sem a regra nos dados, como na rodada 41, a obra fica largada');
  });

  it('a IA da era 8 troca no Mercado a madeira que sobra pelo barro do templo devido (rodada 42)', async () => {
    const d = await data();
    assert.equal(d.eras.ai.templeTradeFrom, 8, 'só da era 8 em diante');
    const setup = (D) => {
      const g = quiet(warGame(D));
      const p = g.s.players[1];
      p.controller = 'ai';
      for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
      g.s.tick = 15000;   // 25 min: o templo já é devido, e a IA decide neste tique
      grown(p);
      Object.assign(p.resources, { food: 1500, wood: 2000, clay: 300, copper: 200 });   // barro abaixo do custo do templo (450 com as técnicas desta cidade) e acima dos 60 da troca comum
      return g;
    };
    const trade = (g) => (g.pending || []).filter((c) => c.type === 'exchange' && c.player === 1).map((c) => c.give + '>' + c.get).join(',');
    const g = setup(d);
    step(g);
    assert.equal(trade(g), 'wood>clay', 'a madeira que sobra paga o barro do templo');
    const g2 = setup(without(d, 'templeTradeFrom'));
    step(g2);
    assert.equal(trade(g2), '', 'sem a regra nos dados, como na rodada 41, com 300 de barro o Mercado não troca');
  });

  it('IA × IA desde a era 8: tanques, gás, caças, bombardeiros, trincheira, arame e as técnicas da era', async () => {
    const d = await data();
    const g = warGame(d, { conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const made = new Set();
    let clouds = 0;
    for (let i = 0; i < 168 && !g.s.winner; i++) {   // 14 min, olhando a cada 5 s: a nuvem dura 18
      runTicks(g, 50);
      for (const e of g.s.entities.values()) if (e.kind === 'unit' || e.kind === 'building') made.add(e.type);
      clouds += (g.s.gas || []).length;
    }
    for (const pid of [1, 2]) {
      const p = g.s.players[pid];
      assert.ok(p.techs.tanks && p.techs.aviation && p.techs.gasWarfare, 'as técnicas da era ' + pid + ': ' + Object.keys(p.techs).filter((t) => ['tanks', 'aviation', 'gasWarfare', 'gasMask', 'airships', 'bombers'].includes(t)).join(','));
    }
    for (const t of ['tank', 'gasMortar', 'fighter', 'airfield', 'trench', 'wire']) assert.ok(made.has(t), t + ' em ' + [...made].join(','));
    assert.ok(made.has('bomber') || made.has('airship'), 'um avião de bomba');
    assert.ok(clouds > 0, 'o gás foi usado');
  });

  it('salvar e carregar mantém a nuvem, a trincheira e o arame, e a partida segue igual', async () => {
    const d = await data();
    const g = quiet(warGame(d));
    const at = openRow(g, 1, 4);
    place(g, 'trench', 1, at.x, at.y); place(g, 'wire', 1, at.x + 2, at.y);
    g.s.gas = [{ x: at.x + 1, y: at.y + 4, r: 2.2, dps: 3, until: g.s.tick + 150, owner: 1, src: 0, type: 'gasMortar' }];
    const foe = spawn(g, 'rifleman', 2, at.x + 1, at.y + 4);
    const g2 = deserialize(d, serialize(g));
    assert.equal(g2.s.gas.length, 1, 'a nuvem');
    assert.ok(g2.s.map.cover[at.y * g2.s.map.w + at.x] === 1 && g2.s.map.cover[at.y * g2.s.map.w + at.x + 2] === 2, 'a grade refeita');
    assert.equal(stateHash(g2), stateHash(g));
    runTicks(g, 200); runTicks(g2, 200);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
    const f2 = g2.s.entities.get(foe.id);
    assert.ok((!f2 || f2.hp < g.data.units.rifleman.hp) && !g2.s.gas, 'a nuvem feriu e sumiu nas duas');
  });

  it('multijogador: a sala começa na era 8 e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(41), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 41, era: 8 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'GUERRA', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'GUERRA', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    let sent = false;
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) {
      hub.advance(FRAME);
      for (const s of all) s.update(FRAME);
      if (!sent && bia.started && bia.g) {   // quem entrou manda um trabalhador cavar uma trincheira
        const g = bia.g, w = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 2 && e.type === 'worker');
        const st = g.s.map.starts[1];
        enqueue(g, { type: 'build', player: 2, unitIds: [w.id], buildingType: 'trench', x: Math.round(st.x) + 4, y: Math.round(st.y) + 4 });
        sent = true;
      }
    }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 8 && bia.g.s.players[2].era === 8);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

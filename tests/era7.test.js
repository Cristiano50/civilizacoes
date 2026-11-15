// A era 7, da combustão (rodada 40; Parte 8 de docs/MULTIJOGADOR.md): os poços de petróleo no mapa, a metralhadora, o
// carro blindado, o caminhão que leva soldados, o fuzil de ferrolho e o canhão de tiro rápido, a IA que usa tudo isso e
// a partida que não chega à era 7 igual à de antes.
import { describe, it, assert } from './harness.js';
import { data, place, spawn } from './helpers.js';
import { createGame, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed, unitStat } from '../src/core/rules.js';
import { dataForEras, nextEraTech } from '../src/core/eras.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 7, size: 96, difficulty: 'normal' };
// Até a era 7, como na rodada 40 (eraMax: 7): desde a rodada 41 a última era, sem eraMax, é a 8, com poços de 500.
const oilGame = (d, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era: 7, eraMax: 7, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));
const nodesOf = (g, type) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === type);
const quiet = (g) => { for (const p of g.s.players) if (p) p.controller = 'none'; return g; };

describe('Era 7: a Combustão (rodada 40)', () => {
  it('os dados da era 7 se conferem nos dois idiomas, com as fichas e a pesquisa da era só na 6', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
      for (const k of ['era.7', 'unit.machineGun', 'unit.armoredCar', 'unit.truck', 'node.oilWell', 'res.oil', 'ui.oilHint', 'msg.truckLostCargo', 'cmd.land.truck.desc']) assert.ok(loc[k], lang + ' ' + k);
    }
    assert.ok(d.eras.max >= 7, 'a 7 existe (e a 8 desde a rodada 41)');
    assert.deepEqual(d.eras.items.techs.era7, [6, 6]);
    for (const h of ['h.era7', 'h.maxim', 'h.armoredCar', 'h.marneTaxis', 'h.lebel', 'h.french75', 'h.oilPersia']) assert.ok(d.history.entries[h] && d.history.entries[h].sources.length >= 1, h);
    const E = dataForEras(d);
    assert.ok(E.buildings.storehouse.dropoff.includes('oil') && E.units.worker.gatherRate.oil > 0, 'o armazém recebe petróleo e o trabalhador o tira');
    assert.ok(d.units.machineGun.off && d.units.armoredCar.off && d.units.truck.off && d.techs.maxim.off, 'fora das eras, nada disso aparece');
    assert.equal(d.units.truck.seats, 6);
  });

  it('a partida que não chega à era 7 é a de antes: sem poço de petróleo, e a 7 nem aparece', async () => {
    const d = await data();
    for (const opts of [{}, { era: 2, eraMax: 5 }, { era: 6, eraMax: 6 }]) {
      const g = createGame(d, 'free_procedural', { ...OPTS, ...opts });
      assert.equal(nodesOf(g, 'oilWell').length, 0, JSON.stringify(opts));
      assert.ok(!('oil' in g.s.players[1].stats.gathered), 'sem petróleo colhido ' + JSON.stringify(opts));
    }
    const g = createGame(d, 'free_procedural', { ...OPTS, era: 6, eraMax: 6 });
    assert.equal(nodesOf(g, 'coalSeam').length, 10, 'os veios de carvão seguem os mesmos');
    assert.equal(nextEraTech(g, 1), null, 'até a era 6, a pesquisa da 7 nem aparece');
    assert.equal(status(techStatus(g, 1, 'era7')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'machineGun')), 'oculto');
  });

  it('cada cidade ganha 3 poços de petróleo no quadro dela, fora dos veios, nos mapas de duas, de quatro e no anel', async () => {
    const d = await data();
    for (const more of [{}, { size: 64 }, { relief: 'hills', map: 'meanders' }, { scn: 'free_four', size: 128 }, { scn: 'free_6' }, { scn: 'free_10' }]) {
      const g = oilGame(d, more);
      const wells = nodesOf(g, 'oilWell'), seams = nodesOf(g, 'coalSeam');
      assert.equal(wells.length, 3 * g.s.map.starts.length, JSON.stringify(more));
      assert.equal(seams.length, 5 * g.s.map.starts.length, 'os veios ' + JSON.stringify(more));
      assert.ok(wells.every((w) => !seams.some((c) => c.x === w.x && c.y === w.y)), 'nenhum poço em cima de um veio ' + JSON.stringify(more));
      for (const st of g.s.map.starts) {
        const ds = wells.map((w) => Math.hypot(w.x - st.x, w.y - st.y)).filter((x) => x <= 17.5);
        assert.equal(ds.length, 3, JSON.stringify(more) + ' ' + ds.join(','));
        assert.ok(ds.every((x) => x >= 11), JSON.stringify(more) + ' ' + ds.join(','));
      }
    }
  });

  it('começar na era 7 dá a cidade da combustão: fuzileiros, cavaleiros, petróleo e as técnicas de antes', async () => {
    const d = await data();
    const g = quiet(oilGame(d));
    const p = g.s.players[1];
    assert.equal(p.era, 7);
    assert.equal(mine(g, 1, 'unit', 'rifleman').length, 5);
    assert.equal(mine(g, 1, 'unit', 'horseman').length, 2);
    assert.equal(p.resources.oil, 60);
    assert.ok(p.techs.minie && p.techs.rifledGuns && p.techs.era7 && !p.techs.maxim && !p.techs.combustion, 'as técnicas da era 6, não as da 7');
    assert.equal(status(unitStatus(g, 1, 'machineGun')), 'why.needTech', 'a metralhadora espera a Maxim');
    assert.equal(status(unitStatus(g, 1, 'truck')), 'why.needTech', 'o caminhão espera o motor');
    assert.equal(status(unitStatus(g, 1, 'rifleman')), 'ok');
    assert.equal(status(buildingStatus(g, 1, 'station')), 'ok');
  });

  it('da era 6 à 7: a pesquisa pede a Artilharia raiada, uma Estação e 45 de população', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 6 }));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(nextEraTech(g, 1), 'era7');
    const why = techStatus(g, 1, 'era7').reasons.map((r) => r.key);
    assert.ok(why.includes('why.needTech'), 'sem a Artilharia raiada: ' + why.join(','));
    p.techs.minie = p.techs.rifledGuns = true;
    place(g, 'station', 1, c.x + 6, c.y - 6);
    for (let i = 0; i < 60 && popUsed(g, 1) < 45; i++) spawn(g, 'rifleman', 1, c.x + 4 + (i % 6), c.y + 6 + Math.floor(i / 6));
    Object.assign(p.resources, { food: 5000, wood: 5000, clay: 5000, copper: 500, coal: 500 });
    assert.ok(techStatus(g, 1, 'era7').ok, techStatus(g, 1, 'era7').reasons.map((r) => r.key).join(','));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era7' });
    for (let i = 0; i < 300 && p.era === 6; i++) runTicks(g, 10);
    assert.equal(p.era, 7);
    assert.equal(status(techStatus(g, 1, 'maxim')), 'ok', 'a Maxim abre');
    assert.equal(nextEraTech(g, 1), 'era8', 'depois da 7 vem a 8 (rodada 41)');
  });

  it('o petróleo vai do poço ao armazém; o ferrolho e o tiro rápido mudam o fuzileiro e o canhão; a chapa do carro segura a metralhadora', async () => {
    const d = await data();
    const g = quiet(oilGame(d));
    const p = g.s.players[1], st0 = g.s.map.starts[0];
    const well = nodesOf(g, 'oilWell').sort((a, b) => Math.hypot(a.x - st0.x, a.y - st0.y) - Math.hypot(b.x - st0.x, b.y - st0.y))[0];
    const w = mine(g, 1, 'unit', 'worker')[0];
    const oil0 = p.resources.oil;
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: well.id });
    for (let i = 0; i < 300 && p.resources.oil === oil0; i++) runTicks(g, 10);
    assert.ok(p.resources.oil > oil0 && p.stats.gathered.oil > 0, 'o petróleo chega ao estoque');
    assert.ok(well.amount < 300 && Number.isFinite(well.amount), 'o poço diminui');
    assert.equal(unitStat(g, 1, 'rifleman', 'range'), 7);
    p.techs.boltAction = true; p.techs.quickFiring = true;
    assert.equal(unitStat(g, 1, 'rifleman', 'range'), 8, 'o ferrolho: 1 tile a mais');
    assert.equal(Math.round(unitStat(g, 1, 'rifleman', 'cooldown') * 10) / 10, 2.4, 'e recarga de 2,4 s');
    assert.equal(unitStat(g, 1, 'cannon', 'cooldown'), 4, 'o tiro rápido: de 6 para 4 s');
    // A metralhadora contra o carro blindado rival: o golpe de 5 contra a chapa de 4 vale 1. Sem os soldados do rival,
    // que matariam a metralhadora antes do primeiro tiro.
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);
    const rc = mine(g, 2, 'building', 'center')[0];
    const car = spawn(g, 'armoredCar', 2, rc.x + 8, rc.y + 8), gun = spawn(g, 'machineGun', 1, rc.x + 3, rc.y + 8);
    g.s.players[2].explored.fill(1); p.explored.fill(1);
    const hp0 = car.hp;
    enqueue(g, { type: 'attack', player: 1, unitIds: [gun.id], targetId: car.id });
    for (let i = 0; i < 200 && car.hp === hp0; i++) runTicks(g, 1);
    assert.equal(Math.round((hp0 - car.hp) * 10) / 10, 1, 'a metralhadora quase não fura a chapa');
  });

  it('o caminhão leva 6 soldados e os desce em volta de si, que seguem atacando até o ponto; destruído, leva quem está a bordo', async () => {
    const d = await data();
    const g = quiet(oilGame(d));
    const c = mine(g, 1, 'building', 'center')[0];
    const truck = spawn(g, 'truck', 1, c.x + 5, c.y + 5);
    const men = [0, 1, 2, 3, 4, 5, 6].map((k) => spawn(g, 'rifleman', 1, c.x + 3 + (k % 4), c.y + 7 + Math.floor(k / 4)));
    enqueue(g, { type: 'board', player: 1, unitIds: men.map((u) => u.id), shipId: truck.id });
    for (let i = 0; i < 100 && (truck.cargo || []).length < 6; i++) runTicks(g, 5);
    assert.equal((truck.cargo || []).length, 6, 'seis a bordo');
    assert.equal(men.filter((u) => u.aboard).length, 6, 'o sétimo não cabe');
    const goal = { x: c.x + 18, y: c.y + 4 };
    enqueue(g, { type: 'land', player: 1, unitIds: [truck.id], x: goal.x, y: goal.y });
    for (let i = 0; i < 300 && (truck.cargo || []).length; i++) runTicks(g, 5);
    assert.ok(!(truck.cargo && truck.cargo.length), 'todos desceram');
    const down = men.filter((u) => !u.aboard && Math.hypot(u.x - truck.x, u.y - truck.y) < 4);
    assert.ok(down.length >= 6, 'em volta do caminhão: ' + down.length);
    assert.ok(Math.hypot(truck.x - goal.x, truck.y - goal.y) < 4, 'o caminhão foi até o ponto');
    // De novo a bordo, e o caminhão destruído: quem estava nele se perde, com o aviso.
    const two = men.slice(0, 2);
    enqueue(g, { type: 'board', player: 1, unitIds: two.map((u) => u.id), shipId: truck.id });
    for (let i = 0; i < 100 && (truck.cargo || []).length < 2; i++) runTicks(g, 5);
    assert.equal((truck.cargo || []).length, 2);
    for (const u of mine(g, 1, 'unit').filter((u) => u.type !== 'worker' && u.type !== 'truck' && !u.aboard)) removeEntity(g, u);   // sem quem mataria o atacante antes do golpe
    const lost0 = g.s.players[1].stats.lost;
    g.events = [];
    truck.hp = 1;
    const foe = spawn(g, 'rifleman', 2, truck.x + 3, truck.y);
    g.s.players[2].explored.fill(1);
    enqueue(g, { type: 'attack', player: 2, unitIds: [foe.id], targetId: truck.id });
    for (let i = 0; i < 200 && g.s.entities.has(truck.id); i++) runTicks(g, 1);
    assert.ok(!g.s.entities.has(truck.id), 'o caminhão foi destruído');
    assert.ok(two.every((u) => !g.s.entities.has(u.id)), 'quem estava a bordo se perdeu');
    assert.equal(g.s.players[1].stats.lost - lost0, 3, 'o caminhão e os dois');
    assert.ok(g.events.some((ev) => ev.type === 'notify' && ev.key === 'msg.truckLostCargo'), 'o aviso');
  });

  it('a onda da IA na era 7 sobe nos caminhões, desce a 9 tiles do alvo e segue até ele', async () => {
    const d = await data();
    const g = quiet(oilGame(d));
    g.s.players[1].controller = 'ai';
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);   // o rival sem soldados: a onda sai e chega
    const home = mine(g, 1, 'building', 'center')[0];
    const trucks = [0, 1].map((k) => spawn(g, 'truck', 1, home.x - 3 - 2 * k, home.y + 5));
    runTicks(g, 10);
    const M = g.s.ai[1];
    M.nextAttack = 0;
    for (let i = 0; i < 30 && !M.attacking; i++) runTicks(g, 10);
    assert.ok(M.attacking && M.convoy, 'a onda saiu com o comboio');
    let landed = false, rode = new Set();
    for (let i = 0; i < 300 && !landed; i++) {
      runTicks(g, 10);
      for (const tr of trucks) for (const id of tr.cargo || []) rode.add(id);
      landed = trucks.some((tr) => tr.order && tr.order.type === 'land');
    }
    assert.ok(rode.size >= 4, 'a infantaria da onda subiu: ' + rode.size);
    const tr = trucks.find((x) => x.order && x.order.type === 'land');
    assert.ok(tr, 'o comboio partiu');
    const rival = mine(g, 2, 'building', 'center')[0], rc = { x: rival.x + rival.size / 2, y: rival.y + rival.size / 2 };
    assert.ok(Math.hypot(tr.order.gx - rc.x, tr.order.gy - rc.y) < 2, 'quem desce segue até o centro rival');
    const drop = Math.hypot(tr.order.x - rc.x, tr.order.y - rc.y);
    assert.ok(drop > 5 && drop < 14, 'desce longe do primeiro tiro: ' + drop.toFixed(1));
    for (let i = 0; i < 200 && trucks.some((x) => x.cargo && x.cargo.length); i++) runTicks(g, 10);
    const off = [...rode].map((id) => g.s.entities.get(id)).filter((u) => u && !u.aboard);
    assert.ok(off.length >= 4 && off.some((u) => u.order && u.order.type === 'attackMove'), 'desceram e seguem atacando');
  });

  it('IA × IA desde a era 7: petróleo, Maxim, motor, metralhadoras, carros blindados e caminhões', async () => {
    const d = await data();
    const g = oilGame(d, { conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const made = new Set();
    for (let i = 0; i < 24 && !g.s.winner; i++) {
      runTicks(g, 300);
      for (const e of g.s.entities.values()) if (e.kind === 'unit') made.add(e.type);
    }
    for (const pid of [1, 2]) {
      const p = g.s.players[pid];
      assert.ok(p.stats.gathered.oil > 100, 'petróleo ' + pid + ': ' + p.stats.gathered.oil);
      assert.ok(p.techs.maxim && p.techs.combustion, 'Maxim e motor ' + pid);
    }
    assert.ok(made.has('machineGun') && made.has('armoredCar') && made.has('truck'), [...made].join(','));
  });

  it('salvar e carregar mantém os poços e o caminhão com gente a bordo, e a partida segue igual', async () => {
    const d = await data();
    const g = quiet(oilGame(d));
    const c = mine(g, 1, 'building', 'center')[0];
    const truck = spawn(g, 'truck', 1, c.x + 5, c.y + 5), men = [0, 1].map((k) => spawn(g, 'rifleman', 1, c.x + 4 + k, c.y + 6));
    enqueue(g, { type: 'board', player: 1, unitIds: men.map((u) => u.id), shipId: truck.id });
    runTicks(g, 120);
    assert.equal((truck.cargo || []).length, 2);
    const g2 = deserialize(d, serialize(g));
    assert.equal(nodesOf(g2, 'oilWell').length, nodesOf(g, 'oilWell').length);
    assert.equal(g2.s.entities.get(truck.id).cargo.length, 2, 'os dois seguem a bordo');
    assert.equal(stateHash(g2), stateHash(g));
    enqueue(g, { type: 'land', player: 1, unitIds: [truck.id], x: c.x + 12, y: c.y + 2 });
    enqueue(g2, { type: 'land', player: 1, unitIds: [truck.id], x: c.x + 12, y: c.y + 2 });
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
  });

  it('multijogador: a sala começa na era 7 e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(40), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 40, era: 7 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'MOTOR', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'MOTOR', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    let sent = false;
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) {
      hub.advance(FRAME);
      for (const s of all) s.update(FRAME);
      if (!sent && bia.started && bia.g) {   // quem entrou manda um trabalhador ao poço mais perto
        const g = bia.g, st = g.s.map.starts[1];
        const w = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 2 && e.type === 'worker');
        const well = nodesOf(g, 'oilWell').sort((a, b) => Math.hypot(a.x - st.x, a.y - st.y) - Math.hypot(b.x - st.x, b.y - st.y))[0];
        enqueue(g, { type: 'gather', player: 2, unitIds: [w.id], targetId: well.id });
        sent = true;
      }
    }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 7 && bia.g.s.players[2].era === 7);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(nodesOf(host.g, 'oilWell').length, 6);
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

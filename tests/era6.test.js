// A era 6, do vapor (rodada 38; Parte 7 de docs/MULTIJOGADOR.md): os veios de carvão no mapa, o fuzileiro, o canhão
// raiado, a estação, o trilho e o trem de carga até a borda, a IA que usa tudo isso e a partida que não chega à era 6
// igual à de antes.
import { describe, it, assert } from './harness.js';
import { data, place, spawn } from './helpers.js';
import { createGame, removeEntity } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed } from '../src/core/rules.js';
import { dataForEras, nextEraTech } from '../src/core/eras.js';
import { railPath, railEdge, routesOf } from '../src/core/trade.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 7, size: 96, difficulty: 'normal' };
const steamGame = (d, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era: 6, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));
const seams = (g) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === 'coalSeam');
const quiet = (g) => { for (const p of g.s.players) if (p) p.controller = 'none'; return g; };
// Um trilho pronto em linha reta, da estação até a borda, como se os trabalhadores o tivessem assentado.
function railToEdge(g, st, pid) {
  const m = g.s.map, c = { x: st.x + st.size / 2, y: st.y + st.size / 2 };
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ dx, dy, n: dx > 0 ? m.w - 2 - (st.x + st.size) : dx < 0 ? st.x - 1 : dy > 0 ? m.h - 2 - (st.y + st.size) : st.y - 1 }));
  const d = dirs.reduce((a, b) => (b.n < a.n ? b : a));
  let x = d.dx > 0 ? st.x + st.size : d.dx < 0 ? st.x - 1 : Math.floor(c.x), y = d.dy > 0 ? st.y + st.size : d.dy < 0 ? st.y - 1 : Math.floor(c.y);
  for (let k = 0; k < 200 && !railEdge(m, x, y); k++) { m.rail[y * m.w + x] = pid; x += d.dx; y += d.dy; }
  m.rail[y * m.w + x] = pid;
}

describe('Era 6: o Vapor (rodada 38)', () => {
  it('os dados da era 6 se conferem nos dois idiomas, com as fichas e a pesquisa da era só na 5', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
      for (const k of ['era.6', 'unit.rifleman', 'unit.cannon', 'route.coalExport', 'route.timberRail', 'ui.coalHint.era']) assert.ok(loc[k], lang + ' ' + k);
    }
    assert.ok(d.eras.max >= 6, 'a 6 existe (e a 7 desde a rodada 40)');
    assert.deepEqual(d.eras.items.techs.era6, [5, 5]);
    for (const h of ['h.era6', 'h.minie', 'h.armstrong']) assert.ok(d.history.entries[h] && d.history.entries[h].sources.length >= 1, h);
    const E = dataForEras(d);
    assert.equal(E.buildings.station.factions, null, 'a estação sem as companhias do capítulo 5');
    assert.deepEqual(E.buildings.station.trade.routes, ['coalExport', 'timberRail']);
    assert.ok(E.buildings.storehouse.dropoff.includes('coal') && E.units.worker.gatherRate.coal > 0, 'o depósito recebe carvão e o trabalhador o tira');
    assert.ok(d.units.rifleman.off && d.units.cannon.off && d.techs.minie.off, 'fora das eras, nada disso aparece');
  });

  it('a partida que não chega à era 6 é a de antes: sem veio de carvão nem grade de trilhos', async () => {
    const d = await data();
    for (const opts of [{}, { era: 2, eraMax: 5 }, { era: 5, eraMax: 5 }]) {
      const g = createGame(d, 'free_procedural', { ...OPTS, ...opts });
      assert.equal(seams(g).length, 0, JSON.stringify(opts));
      assert.ok(!g.s.map.rail, 'sem trilhos ' + JSON.stringify(opts));
      assert.ok(!('coal' in g.s.players[1].stats.gathered));
    }
    const g = createGame(d, 'free_procedural', { ...OPTS, era: 5, eraMax: 5 });
    assert.equal(nextEraTech(g, 1), null, 'até a era 5, a pesquisa da 6 nem aparece');
    assert.equal(status(techStatus(g, 1, 'era6')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'rifleman')), 'oculto');
  });

  it('cada cidade ganha 5 veios de carvão no quadro dela, nos mapas de duas, de quatro e no anel', async () => {
    const d = await data();
    for (const more of [{}, { size: 64 }, { relief: 'hills', map: 'meanders' }, { scn: 'free_four', size: 128 }, { scn: 'free_6' }, { scn: 'free_10' }]) {
      const g = steamGame(d, more);
      const all = seams(g);
      const per = g.s.map.starts.map((st) => all.filter((n) => Math.hypot(n.x - st.x, n.y - st.y) <= 14).map((n) => Math.hypot(n.x - st.x, n.y - st.y)));
      assert.equal(all.length, 5 * g.s.map.starts.length, JSON.stringify(more));
      for (const ds of per) {
        assert.equal(ds.length, 5, JSON.stringify(more));
        assert.ok(ds.every((x) => x >= 8 && x <= 14), JSON.stringify(more) + ' ' + ds.join(','));
      }
      if (!more.scn || more.scn === 'free_four') {
        const sum = (ds) => Math.round(ds.reduce((a, b) => a + b, 0) * 10) / 10;
        assert.ok(per.every((ds) => sum(ds) === sum(per[0])), 'as mesmas distâncias em cada cidade ' + JSON.stringify(more));
      }
    }
  });

  it('começar na era 6 dá a cidade do vapor: fuzileiros, cavaleiros, carvão e as técnicas de antes', async () => {
    const d = await data();
    const g = quiet(steamGame(d));
    const p = g.s.players[1];
    assert.equal(p.era, 6);
    assert.equal(mine(g, 1, 'unit', 'rifleman').length, 4);
    assert.equal(mine(g, 1, 'unit', 'horseman').length, 2);
    assert.equal(p.resources.coal, 100);
    assert.ok(p.techs.gunCopy && p.techs.era6 && p.techs.horses && !p.techs.minie, 'as técnicas das eras anteriores, não as da 6');
    for (const t of ['spearman', 'archer', 'arquebusier', 'slinger']) assert.equal(status(unitStatus(g, 1, t)), 'oculto', t);
    assert.equal(status(unitStatus(g, 1, 'rifleman')), 'why.needTech', 'o fuzileiro espera a Bala Minié');
    assert.equal(status(buildingStatus(g, 1, 'station')), 'ok');
    assert.equal(status(buildingStatus(g, 1, 'saltpeterHouse')), 'oculto');
    assert.ok(g.s.map.rail instanceof Uint8Array, 'a grade dos trilhos');
  });

  it('da era 5 à 6: a pesquisa pede o Arcabuz, uma Oficina e 40 de população, e troca o arcabuzeiro pelo fuzileiro', async () => {
    const d = await data();
    const g = quiet(createGame(d, 'free_procedural', { ...OPTS, era: 5 }));
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    assert.equal(nextEraTech(g, 1), 'era6');
    assert.ok(techStatus(g, 1, 'era6').reasons.some((r) => r.key === 'why.needTech'), 'sem o Arcabuz');
    p.techs.gunCopy = true;
    for (let i = 0; popUsed(g, 1) < 40 && i < 60; i++) spawn(g, 'spearman', 1, c.x + 4 + (i % 6), c.y + 6 + Math.floor(i / 6));
    p.resources.food = p.resources.wood = p.resources.clay = 5000; p.resources.copper = 500;
    assert.ok(techStatus(g, 1, 'era6').ok, techStatus(g, 1, 'era6').reasons.map((r) => r.key).join(','));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era6' });
    for (let i = 0; i < 300 && p.era === 5; i++) runTicks(g, 10);
    assert.equal(p.era, 6);
    assert.equal(status(unitStatus(g, 1, 'arquebusier')), 'oculto', 'o arcabuzeiro sai');
    assert.equal(status(techStatus(g, 1, 'minie')), 'ok', 'a Bala Minié abre');
    assert.equal(nextEraTech(g, 1), 'era7', 'depois da 6 vem a 7 (rodada 40)');
  });

  it('o trabalhador tira carvão do veio e o leva ao depósito; o canhão fere 2,5 vezes mais a construção', async () => {
    const d = await data();
    const g = quiet(steamGame(d));
    const p = g.s.players[1], seam = seams(g).sort((a, b) => Math.hypot(a.x - g.s.map.starts[0].x, a.y - g.s.map.starts[0].y) - Math.hypot(b.x - g.s.map.starts[0].x, b.y - g.s.map.starts[0].y))[0];
    const w = mine(g, 1, 'unit', 'worker')[0];
    const coal0 = p.resources.coal;
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: seam.id });
    for (let i = 0; i < 150 && p.resources.coal === coal0; i++) runTicks(g, 10);
    assert.ok(p.resources.coal > coal0 && p.stats.gathered.coal > 0, 'o carvão chega ao estoque');
    assert.ok(seam.amount < 400 && Number.isFinite(seam.amount), 'o veio diminui');
    // O canhão contra uma casa rival: um tiro tira (24 × 2,5 − armadura) de vida.
    const rival = mine(g, 2, 'building', 'center')[0];
    const house = place(g, 'house', 2, rival.x + 6, rival.y + 6);
    const gun = spawn(g, 'cannon', 1, house.x - 5, house.y + 0.5);
    g.s.players[2].explored.fill(1); p.explored.fill(1);
    const hp0 = house.hp;
    enqueue(g, { type: 'attack', player: 1, unitIds: [gun.id], targetId: house.id });
    for (let i = 0; i < 200 && house.hp === hp0; i++) runTicks(g, 1);
    const armor = g.data.buildings.house.armor;
    assert.equal(Math.round((hp0 - house.hp) * 10) / 10, Math.round((24 * 2.5 - armor) * 10) / 10, 'o tiro na casa');
  });

  it('a estação manda o trem pelo trilho até a borda; na volta, a carga da rota chega', async () => {
    const d = await data();
    for (const scn of ['free_procedural', 'free_6']) {
      const g = quiet(steamGame(d, { scn }));
      const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
      const st = place(g, 'station', 1, c.x + 5, c.y + 5);
      railToEdge(g, st, 1);
      assert.ok(railPath(g, st, 'timberRail'), scn + ': caminho do trem');
      assert.deepEqual(routesOf(g, st), ['coalExport', 'timberRail']);
      p.resources.coal = 200;
      const wood0 = p.resources.wood;
      enqueue(g, { type: 'setRoute', player: 1, buildingId: st.id, route: 'timberRail' });
      let left = false;
      for (let i = 0; i < 400 && p.resources.wood < wood0 + 60; i++) { runTicks(g, 10); if (mine(g, 1, 'unit', 'locomotive').length) left = true; }
      assert.ok(left, scn + ': o trem saiu');
      assert.ok(p.resources.coal <= 180, scn + ': pagou 20 de carvão');
      assert.ok(p.resources.wood >= wood0 + 60, scn + ': voltou com 60 de madeira (rodada 39)');
    }
  });

  it('a IA para o trem quando não falta madeira nem cobre, e volta a mandá-lo quando falta (rodada 39)', async () => {
    const d = await data();
    const g = quiet(steamGame(d));
    g.s.players[1].controller = 'ai';
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    const st = place(g, 'station', 1, c.x + 5, c.y + 5);
    railToEdge(g, st, 1);
    st.route = 'timberRail';
    Object.assign(p.resources, { food: 3000, wood: 3000, clay: 3000, copper: 2000, coal: 300 });
    for (let i = 0; i < 20 && st.route; i++) runTicks(g, 10);
    assert.equal(st.route, null, 'com 3 mil de madeira e 2 mil de cobre, o trem para');
    p.resources.wood = 100;
    for (let i = 0; i < 40 && st.route !== 'timberRail'; i++) runTicks(g, 10);
    assert.equal(st.route, 'timberRail', 'sem madeira, o trem vai buscá-la');
  });

  it('IA × IA desde a era 6: a estação no veio, o trilho até a borda, o carvão, o trem, fuzileiros e canhões', async () => {
    const d = await data();
    const g = steamGame(d, { conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    const made = new Set();
    let trips = 0;
    for (let i = 0; i < 20 && !g.s.winner; i++) {
      runTicks(g, 300);
      for (const e of g.s.entities.values()) if (e.kind === 'unit' || e.kind === 'building') made.add(e.type);
      trips += g.events.filter((ev) => ev.type === 'notify' && ev.key === 'msg.trainLeft').length;
      g.events = [];
    }
    for (const pid of [1, 2]) {
      let rails = 0;
      for (const o of g.s.map.rail) if (o === pid) rails++;
      assert.ok(mine(g, pid, 'building', 'station').some((b) => b.complete), 'estação ' + pid);
      assert.ok(rails >= 3, 'trilho ' + pid + ': ' + rails);
      assert.ok(g.s.players[pid].stats.gathered.coal > 100, 'carvão ' + pid);
      assert.ok(g.s.players[pid].techs.minie, 'Bala Minié ' + pid);
    }
    assert.ok(trips >= 2, 'viagens do trem: ' + trips);
    assert.ok(made.has('rifleman') && made.has('cannon'), [...made].join(','));
  });

  it('a onda da era 6 leva os canhões primeiro, até metade dela, e eles atiram no centro rival (rodada 39)', async () => {
    const d = await data();
    const g = quiet(steamGame(d));
    g.s.players[1].controller = 'ai';
    for (const u of mine(g, 2, 'unit').filter((u) => u.type !== 'worker')) removeEntity(g, u);   // o rival sem soldados: a onda sai e chega
    const home = mine(g, 1, 'building', 'center')[0];
    const guns = [0, 1, 2].map((k) => spawn(g, 'cannon', 1, home.x - 2 - k, home.y + 4));
    runTicks(g, 10);
    const M = g.s.ai[1];
    M.nextAttack = 0;
    for (let i = 0; i < 30 && !M.attacking; i++) runTicks(g, 10);
    assert.ok(M.attacking, 'a onda saiu');
    const wave = M.waveIds.map((id) => g.s.entities.get(id).type);
    assert.equal(wave.length, 4, 'a primeira onda do normal: ' + wave.join(','));
    assert.equal(wave.filter((t) => t === 'cannon').length, 2, 'dois canhões, metade da onda: ' + wave.join(','));
    const rival = mine(g, 2, 'building', 'center')[0];
    let onCenter = false;
    for (let i = 0; i < 300 && !onCenter; i++) {
      runTicks(g, 10);
      onCenter = guns.some((u) => u.order && u.order.type === 'attack' && u.order.target === rival.id);
    }
    assert.ok(onCenter, 'o canhão da onda atira no centro rival, não na casa mais perto');
    assert.ok(!(guns[2].order && guns[2].order.type === 'attack' && guns[2].order.target === rival.id), 'o terceiro canhão ficou em casa');
  });

  it('salvar e carregar mantém os veios, os trilhos e o trem, e a partida segue igual', async () => {
    const d = await data();
    const g = steamGame(d);
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    runTicks(g, 1500);
    const g2 = deserialize(d, serialize(g));
    assert.ok(g2.s.map.rail && g2.s.map.rail.some((o) => o > 0), 'os trilhos');
    assert.equal(seams(g2).length, seams(g).length);
    assert.equal(stateHash(g2), stateHash(g));
    runTicks(g, 900); runTicks(g2, 900);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
  });

  it('multijogador: a sala começa na era 6 e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(38), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 38, era: 6 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'VAPOR', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'VAPOR', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    let sent = false;
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) {
      hub.advance(FRAME);
      for (const s of all) s.update(FRAME);
      if (!sent && bia.started && bia.g) {   // quem entrou começa a estação junto do próprio veio
        const g = bia.g, c = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.owner === 2 && e.type === 'center');
        const w = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 2 && e.type === 'worker');
        enqueue(g, { type: 'build', player: 2, buildingType: 'station', x: c.x + 5, y: c.y + 5, unitIds: [w.id] });
        sent = true;
      }
    }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 6 && bia.g.s.players[2].era === 6);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(seams(host.g).length, 10);
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

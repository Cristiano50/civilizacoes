// Eras e era inicial (rodada 35; core/eras.js, data/eras.json, Parte 4 de docs/MULTIJOGADOR.md): a partida livre e a
// sala do multijogador começam numa era de 1 a 5, cada cidade avança pesquisando a seguinte, o que é velho some, o que é
// da era seguinte aparece travado, os navios da era 4 passam pelos vaus e a IA usa a arma de cada era.
import { describe, it, assert } from './harness.js';
import { data, place, spawn } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, techStatus, buildingStatus, popUsed } from '../src/core/rules.js';
import { dataForEras, eraOf, eraState, nextEraTech, erasOption } from '../src/core/eras.js';
import { dataForChapter } from '../src/core/chapters.js';
import { routesOf } from '../src/core/trade.js';
import { isPassable, findPath } from '../src/core/pathfinding.js';
import { ringGeometry } from '../src/core/map-ring.js';
import { TERRAIN } from '../src/core/constants.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 77, map: 'meanders', size: 96, relief: 'hills', difficulty: 'normal' };
const eraGame = (d, era, more = {}) => createGame(d, more.scn || 'free_procedural', { ...OPTS, era, eraMax: 5, ...more });
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));

describe('Eras e era inicial (rodada 35)', () => {
  it('os dados das eras se conferem nos dois idiomas, e cada pesquisa de era leva à seguinte', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    assert.equal(d.eras.max, 10);   // a era 6, do vapor (rodada 38); a 7, da combustão (rodada 40); a 8, da Grande Guerra (rodada 41); a 9, da aviação (rodada 43); a 10, do átomo (rodada 44)
    for (let n = 2; n <= d.eras.max; n++) {
      const t = d.techs[d.eras.eras[n - 1].advance];
      assert.ok(t.off && t.advancement && t.effects.some((ef) => ef.type === 'era' && ef.value === n), 'era ' + n);
      assert.ok(d.buildings.center.researches.includes('era' + n), 'o centro pesquisa a era ' + n);
    }
    const E = dataForEras(d);
    assert.equal(E.units.archer.chapter, 0, 'o arco perde a marca de capítulo');
    assert.ok(E.units.merchant.off && E.buildings.mill.off && E.techs.gunPurchase.off && E.techs.lacquerBox.off && E.techs.blastpipe.off, 'o que não está nas eras fica de fora');   // o trilho e a locomotiva entram na era 6 (rodada 38)
    assert.equal(E.units.prau.nameKey, 'unit.prau.era', 'a galeota');
    assert.deepEqual(E.units.horseman.cost, { food: 70, copper: 12 }, 'o cavaleiro paga em cobre');
    assert.deepEqual(E.techs.gunCopy.requires, { techs: [] }, 'o arcabuz sem a compra do navio de fora');
    assert.ok(dataForEras(d) === E, 'os dados com eras são feitos uma vez');
  });

  it('sem a opção de era, ou com a era 1 até a 1, a partida é a de antes', async () => {
    const d = await data();
    for (const o of [{}, { era: 1, eraMax: 1 }]) {
      const g = createGame(d, 'free_procedural', { ...OPTS, ...o });
      assert.ok(!g.s.eras && !g.s.map.shallow && !g.s.players[1].era, JSON.stringify(o));
      assert.ok(g.data === dataForChapter(d, 1), 'os dados do capítulo 1');
      assert.equal(status(unitStatus(g, 1, 'archer')), 'oculto', 'sem arco no capítulo 1');
      assert.equal(status(techStatus(g, 1, 'era2')), 'oculto', 'sem pesquisa de era');
    }
    assert.equal(erasOption(d, { era: 3 }).max, 10, 'sem a última, vai até a 10');   // a era 6 desde a rodada 38; a 7 desde a rodada 40; a 8 desde a rodada 41; a 9 desde a rodada 43; a 10 desde a rodada 44
    assert.deepEqual(erasOption(d, { era: 4, eraMax: 2 }), { start: 4, max: 4 }, 'a última nunca fica antes da inicial');
    assert.equal(erasOption(d, { era: 11 }).start, 10);
    const camp = createGame(d, 'lagash_umma', { seed: 2450, era: 3 });
    assert.ok(!camp.s.eras, 'a campanha não tem eras');
  });

  it('cada era começa com as técnicas das anteriores, sem os ramos que se excluem, e com a cidade da era', async () => {
    const d = await data();
    for (let n = 1; n <= 5; n++) {
      const g = eraGame(d, n), E = d.eras, st = (E.eras[n - 1].start) || {};
      for (const pid of [1, 2]) {
        const p = g.s.players[pid];
        assert.equal(p.era, n, 'era ' + n);
        assert.equal(eraOf(g, pid), n);
        if (n === 1) { assert.equal(Object.keys(p.techs).length, 0); assert.equal(mine(g, pid, 'unit', 'worker').length, 4); continue; }
        assert.equal(p.stage, 3, 'a cidade hegemônica');
        for (const [id, r] of Object.entries(E.items.techs)) {
          const excl = (d.techs[id].excludes || []).length > 0;
          assert.equal(!!p.techs[id], r[0] < n && !excl, `era ${n}: ${id}`);
        }
        for (const [r, v] of Object.entries(st.resources)) assert.equal(p.resources[r], v, `era ${n}: ${r}`);
        assert.equal(mine(g, pid, 'unit', 'worker').length, st.workers, `era ${n}: trabalhadores`);
        for (const [type, c] of Object.entries(st.units)) assert.equal(mine(g, pid, 'unit', type).length, c, `era ${n}: ${type}`);
        const want = {}; for (const b of ['center', ...st.buildings]) want[b] = (want[b] || 0) + 1;
        const got = {}; for (const b of mine(g, pid, 'building')) got[b.type] = (got[b.type] || 0) + 1;
        assert.deepEqual(got, want, `era ${n}: obras de ${pid}`);
      }
    }
  });

  it('o que é velho some, o que é da era seguinte aparece travado, e o resto das próximas some', async () => {
    const d = await data();
    const table = {
      1: { spearman: 'ok', slinger: 'why.needTech', archer: 'why.needEra+why.needTech', horseman: 'oculto', prau: 'oculto', arquebusier: 'oculto' },
      2: { slinger: 'ok', wagon: 'ok', archer: 'why.needTech', horseman: 'why.needEra+why.needTech', prau: 'oculto' },
      3: { slinger: 'oculto', wagon: 'oculto', archer: 'ok', horseman: 'why.needTech', siegeTower: 'ok', prau: 'why.needEra', arquebusier: 'oculto' },
      4: { siegeTower: 'oculto', horseman: 'ok', prau: 'ok', dhow: 'ok', nau: 'why.needTech', arquebusier: 'why.needEra+why.needTech' },
      5: { spearman: 'ok', archer: 'ok', nau: 'ok', arquebusier: 'why.needTech', siegeTower: 'oculto', wagon: 'oculto' },
    };
    for (const [n, want] of Object.entries(table)) {
      const g = eraGame(d, Number(n));
      for (const [type, s] of Object.entries(want)) assert.equal(status(unitStatus(g, 1, type)), s, `era ${n}: ${type}`);
    }
    const g = eraGame(d, 1);
    assert.equal(status(buildingStatus(g, 1, 'mosque')), 'oculto', 'a mesquita só aparece na era 2, travada');
    assert.equal(status(techStatus(g, 1, 'era3')), 'oculto', 'só a próxima pesquisa de era aparece');
    assert.ok(techStatus(g, 1, 'era2').reasons.some((r) => r.key === 'why.needTech'), 'a era 2 pede a Realeza de Kish');
    const g3 = eraGame(d, 3);
    assert.equal(status(techStatus(g3, 1, 'sling')), 'oculto', 'a técnica velha some, mesmo feita');
    assert.ok(techStatus(g3, 1, 'sling').done, 'e segue feita');
    assert.equal(status(buildingStatus(g3, 1, 'saltpeterHouse')), 'oculto');
  });

  it('a pesquisa da era leva à seguinte, avisa todas as cidades e muda o que se treina', async () => {
    const d = await data();
    const g = eraGame(d, 2);
    for (const p of g.s.players) if (p) p.controller = 'none';
    const p = g.s.players[1], c = mine(g, 1, 'building', 'center')[0];
    p.techs.compositeBow = true;
    place(g, 'market', 1, c.x + 6, c.y - 8);
    for (let i = 0; popUsed(g, 1) < 30 && i < 40; i++) spawn(g, 'spearman', 1, c.x + 4 + (i % 5), c.y + 6 + Math.floor(i / 5));
    p.resources.food = p.resources.wood = p.resources.clay = 5000; p.resources.copper = 500;
    assert.ok(techStatus(g, 1, 'era3').ok, techStatus(g, 1, 'era3').reasons.map((r) => r.key).join(','));
    assert.equal(nextEraTech(g, 1), 'era3');
    g.events = [];
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'era3' });
    const seen = [];
    for (let i = 0; i < 1000 && p.era === 2; i++) { runTicks(g, 10); seen.push(...g.events); g.events = []; }
    assert.equal(p.era, 3);
    assert.equal(g.s.players[2].era, 2, 'a outra cidade segue na era dela');
    assert.ok(seen.some((e) => e.type === 'era' && e.player === 1 && e.era === 3));
    assert.ok(seen.some((e) => e.type === 'notify' && e.player === 1 && e.key === 'msg.eraUp'));
    assert.ok(seen.some((e) => e.type === 'notify' && e.player === 2 && e.key === 'msg.eraRival'));
    assert.equal(status(unitStatus(g, 1, 'slinger')), 'oculto', 'o fundeiro some');
    assert.ok(unitStatus(g, 2, 'slinger').ok || unitStatus(g, 2, 'slinger').reasons.every((r) => r.key !== 'why.otherEra'), 'mas não para quem ficou na era 2');
    assert.ok(mine(g, 1, 'unit', 'spearman').length >= 3, 'os soldados de antes continuam');
    assert.equal(status(techStatus(g, 1, 'horses')), 'ok', 'o Estribo abre');
    assert.equal(nextEraTech(g, 1), 'era4');
  });

  it('a última era da partida corta as seguintes', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { ...OPTS, era: 3, eraMax: 3 });
    assert.deepEqual(g.s.eras, { start: 3, max: 3 });
    assert.equal(nextEraTech(g, 1), null);
    assert.equal(status(techStatus(g, 1, 'era4')), 'oculto');
    assert.equal(status(unitStatus(g, 1, 'prau')), 'oculto', 'sem a era 4, nem travada');
    assert.equal(eraState(g, 1, g.data.units.horseman), 'on');
  });

  it('as rotas de Magan e de Meluhha abrem na era 2', async () => {
    const d = await data();
    for (const [n, has] of [[1, false], [2, true], [5, true]]) {
      const g = eraGame(d, n), c = mine(g, 1, 'building', 'center')[0];
      const q = mine(g, 1, 'building', 'quay')[0] || place(g, 'quay', 1, c.x, c.y);
      const r = routesOf(g, q);
      assert.equal(r.includes('magan') && r.includes('meluhha'), has, 'era ' + n);
      assert.ok(r.includes('dilmun') && !r.includes('carreira'), 'era ' + n);
    }
  });

  it('na partida com eras os navios passam pelos vaus e chegam do cais à ilha do lago e a cada cidade', async () => {
    const d = await data();
    const g = eraGame(d, 4, { scn: 'free_6', size: 192 }), m = g.s.map;
    assert.ok(m.shallow);
    const c0 = createGame(d, 'free_6', { ...OPTS, size: 192 }).s.map;
    let ford = -1;
    for (let i = 0; i < m.terrain.length && ford < 0; i++) if (m.terrain[i] === TERRAIN.FORD && m.occ[i] === 0) ford = i;
    assert.ok(ford >= 0);
    const fx = ford % m.w, fy = (ford - fx) / m.w;
    assert.ok(isPassable(m, fx, fy, 1, 'naval') && !isPassable(c0, fx, fy, 1, 'naval'), 'o vau: navio com eras, sem eras não');
    const { ri, ro } = ringGeometry(m.w), cx = m.rim.x, cy = m.rim.y;
    let lake = null;
    for (let a = 0; a < 64 && !lake; a++) { const x = Math.round(cx + (ri + ro) / 2 * Math.cos(a / 10)), y = Math.round(cy + (ri + ro) / 2 * Math.sin(a / 10)); if (m.terrain[y * m.w + x] === TERRAIN.WATER) lake = { x, y }; }
    assert.ok(lake, 'água do lago');
    for (let pid = 1; pid <= 6; pid++) {
      const q = mine(g, pid, 'building', 'quay')[0];
      assert.ok(q, 'cada cidade começa a era 4 com um cais');
      let w = null;
      for (let y = q.y - 1; y <= q.y + q.size && !w; y++) for (let x = q.x - 1; x <= q.x + q.size && !w; x++) if (m.terrain[y * m.w + x] === TERRAIN.WATER) w = { x, y };
      assert.ok(w, 'o cais toca a água: ' + pid);
      const path = findPath(m, w.x, w.y, { x0: lake.x, y0: lake.y, x1: lake.x, y1: lake.y }, 9000, pid, 'naval');
      assert.ok(path && path.length && !path.partial, 'do cais ao lago pela água e pelos vaus: ' + pid);
    }
  });

  it('as obras do começo ficam na mesma posição em relação a cada cidade do anel', async () => {
    const d = await data();
    const g = eraGame(d, 5, { scn: 'free_6', size: 192 }), m = g.s.map, cx = m.rim.x, cy = m.rim.y;
    const frame = (pid) => {
      const st = m.starts[pid - 1], ux = st.x - cx, uy = st.y - cy, l = Math.hypot(ux, uy), u = [ux / l, uy / l], v = [-u[1], u[0]];
      return mine(g, pid, 'building').filter((b) => b.type !== 'center').map((b) => { const dx = b.x + b.size / 2 - (st.x + 0.5), dy = b.y + b.size / 2 - (st.y + 0.5); return { type: b.type, a: dx * u[0] + dy * u[1], b: dx * v[0] + dy * v[1] }; });
    };
    const ref = frame(1);
    for (let pid = 2; pid <= 6; pid++) {
      const f = frame(pid);
      assert.equal(f.length, ref.length, 'cidade ' + pid);
      for (const r of ref) {
        const best = f.filter((x) => x.type === r.type).reduce((bb, x) => (Math.hypot(x.a - r.a, x.b - r.b) < Math.hypot(bb.a - r.a, bb.b - r.b) ? x : bb));
        const off = Math.hypot(best.a - r.a, best.b - r.b), dd = Math.abs(Math.hypot(best.a, best.b) - Math.hypot(r.a, r.b));
        assert.atMost(off, 1.5, `cidade ${pid}: ${r.type} a ${off.toFixed(1)} tiles da posição da cidade 1`);
        assert.atMost(dd, 1, `cidade ${pid}: ${r.type} a ${dd.toFixed(1)} tiles a mais ou a menos do centro`);
      }
    }
  });

  it('salvar e carregar mantém as eras, os dados e o que vem depois', async () => {
    const d = await data();
    const g = eraGame(d, 4);
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    runTicks(g, 600);
    const g2 = deserialize(d, serialize(g));
    assert.deepEqual(g2.s.eras, g.s.eras);
    assert.ok(g2.s.map.shallow && g2.s.players[1].era === 4 && g2.data === g.data, 'a era, os vaus e os dados com eras');
    assert.equal(stateHash(g2), stateHash(g));
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g), 'a partida carregada segue igual');
  });

  it('IA × IA: começando em cada era, a IA usa a arma dela e avança', async () => {
    const d = await data();
    const want = { 2: ['archer'], 3: ['horseman'], 4: ['prau', 'dhow', 'nau'], 5: ['arquebusier'] };
    for (const [n, types] of Object.entries(want)) {
      const g = eraGame(d, Number(n));
      for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
      const made = new Set();
      for (let i = 0; i < 16 && !g.s.winner; i++) { runTicks(g, 300); for (const e of g.s.entities.values()) if (e.kind === 'unit') made.add(e.type); }
      assert.ok(types.some((t) => made.has(t)), `era ${n}: ${[...made].join(',')}`);
      if (Number(n) === 5) assert.ok(mine(g, 1, 'building', 'saltpeterHouse').length + mine(g, 2, 'building', 'saltpeterHouse').length > 0, 'casas do salitre');
    }
    const g = eraGame(d, 2);
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    for (let i = 0; i < 17 && !g.s.winner && g.s.players[1].era === 2 && g.s.players[2].era === 2; i++) runTicks(g, 600);
    assert.ok(g.s.players[1].era === 3 || g.s.players[2].era === 3, 'em até 17 min, uma IA da era 2 chega à 3');
  });

  it('multijogador: a sala começa na era escolhida e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(35), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_procedural', opts: { ...OPTS, seed: 35, era: 4, eraMax: 5 }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'ERAS', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'ERAS', name: 'Bia', now });
    const all = [host, bia];
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    bia.pick(2);
    for (let i = 0; i < 20; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    host.start();
    for (let k = 0; host.nextTurn < 900 && k < 100000; k++) {
      hub.advance(FRAME);
      for (const s of all) s.update(FRAME);
      if (k % 50 === 0) for (const s of all) {
        const g = s.g; if (!g || !s.started) continue;
        const q = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.owner === s.pid && e.type === 'quay');
        if (q) enqueue(g, { type: 'train', player: s.pid, buildingId: q.id, unitType: 'prau' });
      }
    }
    host.setPaused(true);
    for (let i = 0; i < 400; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); }
    assert.ok(host.g.s.eras && host.g.s.eras.start === 4 && bia.g.s.players[2].era === 4);
    assert.equal(bia.g.s.tick, host.g.s.tick);
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.ok([...host.g.s.entities.values()].some((e) => e.kind === 'unit' && e.owner === 2 && e.type === 'prau'), 'a galeota de quem entrou');
    assert.equal(host.stats.desyncs, 0, 'nenhuma divergência');
  });
});

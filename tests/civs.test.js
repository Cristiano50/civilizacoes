// Civilizações (rodada 37; Parte 6 de docs/MULTIJOGADOR.md; core/civs.js, ui/globe.js): a escolha por vaga, as regras
// iguais, os nomes e a aparência da região, os cargos e os governantes, o globo e a sala do multijogador.
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { runTicks } from '../src/core/sim.js';
import { assignCivs, civsOption, civList, civDefs, civOfFaction, localDef, randomCivs, civInEra } from '../src/core/civs.js';
import { postHolderId } from '../src/core/rules.js';
import { stateHash, serialize, deserialize } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { project, unproject, regionZoom, loadWorld } from '../src/ui/globe.js';
import { Renderer } from '../src/render/renderer.js';
import { Session } from '../src/net/lockstep.js';
import { MemoryHub } from '../src/net/transport.js';
import '../src/ai/ai.js';

const OPTS = { seed: 4, difficulty: 'normal' };
const facs = (g) => g.s.players.filter(Boolean).map((p) => p.faction);
const quiet = (g) => { for (const p of g.s.players) if (p && p.controller === 'ai') p.controller = 'human'; return g; };

describe('Civilizações e o globo (rodada 37)', () => {
  it('os dados, os textos e a ficha se conferem nos dois idiomas, e cada cidade da partida livre tem civilização', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    assert.equal(civList(d).length, 13);
    assert.ok(d.history.entries['h.civs'].sources.length >= 5, 'a ficha das civilizações tem fontes');
    for (const id of ['free_procedural', 'free_four', 'free_10']) for (const p of d.scenarios[id].players) assert.equal(civOfFaction(d, p.faction), 'sumer', p.faction);
  });

  it('sem a opção, com as vagas vazias ou com a civilização da própria cidade, a partida é a de antes', async () => {
    const d = await data();
    const base = createGame(d, 'free_four', OPTS);
    for (const civs of [undefined, [null, null, null, null], ['sumer', 'sumer', 'sumer', 'sumer']]) {
      const g = createGame(d, 'free_four', { ...OPTS, civs });
      assert.ok(!g.s.civs, JSON.stringify(civs));
      runTicks(g, 300);
      const b = createGame(d, 'free_four', OPTS); runTicks(b, 300);
      assert.equal(stateHash(g), stateHash(b), 'o mesmo estado: ' + JSON.stringify(civs));
    }
    const ummaRuler = Object.keys(d.rulers.rulers).find((k) => d.rulers.rulers[k].faction === 'umma');
    assert.equal(createGame(d, 'free_four', { ...OPTS, rulers: [null, null, ummaRuler, null] }).s.players[3].ruler, ummaRuler, 'governantes como antes');
    assert.equal(createGame(d, 'free_four', { ...OPTS, rulers: [null, null, ummaRuler, null], civs: ['mali', null, null, null] }).s.players[3].ruler, null, 'com civilizações, nenhum');
    assert.ok(base.s.players.filter(Boolean).every((p) => p.faction && !p.civ));
    assert.equal(civsOption(d, d.scenarios.lagash_umma, { civs: ['mali', 'japan'] }), null, 'nas campanhas, nunca');
  });

  it('cada vaga recebe uma facção livre da civilização escolhida; sem facção livre, uma cidade da Suméria', async () => {
    const d = await data();
    const scn = d.scenarios.free_6;
    const a = assignCivs(d, scn, ['japan', 'japan', 'mali', 'mali', null, 'portugal']);
    assert.deepEqual(a.map((x) => x.faction), ['oda', 'tokugawa', 'mali', a[3].faction, scn.players[4].faction, 'portugal']);
    assert.equal(a[3].civ, 'sumer', 'o segundo Mali vira uma cidade da Suméria');
    assert.equal(new Set(a.map((x) => x.faction)).size, 6, 'facções distintas');
    const g = createGame(d, 'free_6', { ...OPTS, civs: ['japan', 'japan', 'mali', 'mali', null, 'portugal'] });
    assert.ok(g.s.civs);
    assert.deepEqual(facs(g), a.map((x) => x.faction));
    assert.ok(g.s.players.filter(Boolean).every((p) => !p.ruler), 'ninguém tem governante');
    assert.deepEqual(g.s.players.filter(Boolean).map((p) => p.civ), a.map((x) => x.civ));
  });

  it('as regras são as mesmas: os dados da partida não mudam, só o nome e a ficha da região', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', { ...OPTS, civs: ['mali', 'japan', 'calicut', null] }), b = createGame(d, 'free_four', OPTS);
    assert.ok(g.data === b.data, 'o mesmo objeto de dados');
    assert.deepEqual([1, 2, 3, 4].map((pid) => localDef(g, pid, 'buildings', 'center').nameKey), ['bld.center.ml', 'bld.center.jp', 'bld.center.in', 'bld.center']);
    assert.equal(localDef(g, 2, 'units', 'spearman').nameKey, 'unit.spearman.jp');
    assert.equal(localDef(g, 1, 'buildings', 'center').descKey, g.data.buildings.center.descKey, 'a descrição é a das regras');
    assert.equal(localDef(g, 1, 'buildings', 'center').hp, g.data.buildings.center.hp);
    assert.equal(localDef(b, 1, 'buildings', 'center').nameKey, 'bld.center', 'sem civilizações, o nome de sempre');
  });

  it('o cargo sem pessoa documentada fica com alguém sem nome, e a cidade da Suméria segue com a sua', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', { ...OPTS, civs: ['mali', null, 'japan', null] });
    for (const post of ['sanga', 'captain', 'headFarmer', 'merchant', 'scribe', 'steward']) {
      assert.ok(d.people.people[postHolderId(g, 1, post)].anonymous, 'Mali: ' + post);
      assert.ok(d.people.people[postHolderId(g, 3, post)].anonymous, 'Japão: ' + post);
    }
    assert.equal(postHolderId(g, 2, 'captain'), d.people.posts.captain.holders[g.s.players[2].faction], 'a cidade da Suméria com a pessoa dela');
    const b = createGame(d, 'free_procedural', OPTS);
    assert.ok(postHolderId(b, 1, 'captain') && !d.people.people[postHolderId(b, 1, 'captain')].anyFaction, 'sem civilizações, nada muda');
  });

  it('cada dono com a arquitetura da facção; a Suméria com a de sempre', async () => {
    const d = await data();
    const g = createGame(d, 'free_6', { ...OPTS, civs: ['japan', 'mali', 'calicut', 'portugal', null, 'akkad'] });
    const arch = (pid) => Renderer.prototype.ownerStyle.call(null, g, pid).arch;
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(arch), ['nihon', 'banco', 'coast', 'feitoria', null, null]);
    const b = createGame(d, 'free_6', OPTS);
    assert.equal(Renderer.prototype.ownerStyle.call(null, b, 2).arch, null, 'sem civilizações, como antes');
  });

  it('o sorteio das civilizações da IA depende da semente e não repete enquanto há outra', async () => {
    const d = await data();
    const a = randomCivs(d, 7, [2, 3, 4, 5, 6], ['japan']), b = randomCivs(d, 7, [2, 3, 4, 5, 6], ['japan']), c = randomCivs(d, 8, [2, 3, 4, 5, 6], ['japan']);
    assert.deepEqual(a, b, 'a mesma semente, o mesmo sorteio');
    assert.notEqual(JSON.stringify(a), JSON.stringify(c), 'outra semente, outro sorteio');
    const all = Object.values(a);
    assert.equal(new Set(all).size, all.length);
    assert.ok(!all.includes('japan'), 'sem a da pessoa');
    assert.ok(civInEra(d, 'mali', 3) && !civInEra(d, 'mali', 1) && civInEra(d, 'japan', 5));
    // As eras da vida do Estado ou do povo, não só do momento que a facção retrata (Ayutthaya até 1767, Yamato desde c. 250).
    assert.ok(civInEra(d, 'siam', 5) && civInEra(d, 'japan', 3) && civInEra(d, 'portugal', 3) && !civInEra(d, 'sumer', 2) && !civInEra(d, 'sosso', 4));
  });

  it('salvar e carregar mantém as civilizações, e a partida segue igual', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', { ...OPTS, civs: ['mali', 'japan', null, 'portugal'] });
    runTicks(g, 200);
    const h = deserialize(d, serialize(g));
    assert.ok(h.s.civs && h.s.players[1].civ === 'mali' && h.s.players[2].faction === 'oda');
    runTicks(g, 600); runTicks(h, 600);
    assert.equal(stateHash(h), stateHash(g));
  });

  it('o globo: a projeção, o ponto sob o clique, o zoom da região e o mapa com cada civilização em terra', async () => {
    const d = await data();
    const c = project(46, 31, 46, 31);
    assert.ok(Math.abs(c.x) < 1e-9 && Math.abs(c.y) < 1e-9 && Math.abs(c.z - 1) < 1e-9, 'o centro no meio');
    assert.ok(project(-134, -31, 46, 31).z < 0, 'o antípoda atrás');
    for (const [lon, lat] of [[-8.2, 12.2], [136.85, 35.21], [-9.14, 38.72], [75.78, 11.25]]) {
      const q = project(lon, lat, 60, 25), back = unproject(q.x, q.y, 60, 25);
      assert.ok(q.z > 0, "na face visível: " + lon);
      assert.ok(Math.abs(back[0] - lon) < 1e-6 && Math.abs(back[1] - lat) < 1e-6, 'ida e volta: ' + lon + ',' + lat);
    }
    assert.equal(unproject(0.9, 0.9, 0, 0), null, 'fora do disco');
    assert.ok(regionZoom(6) > regionZoom(10) && regionZoom(10) >= 1.6 && regionZoom(2) <= 8);
    const w = await loadWorld('../');
    const inside = (pts, x, y) => { let on = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on; } return on; };
    const near = (pts, x, y) => pts.some(([px, py]) => Math.hypot(px - x, py - y) < 0.6);
    for (const id of civList(d)) {
      const [x, y] = civDefs(d)[id].at;
      assert.ok(w.land.some((p) => inside(p.pts, x, y) || near(p.pts, x, y)), 'em terra: ' + id);
    }
    for (const poly of [...w.land, ...w.lakes, ...w.rivers]) assert.ok(poly.pts.every(([x, y]) => x >= -180 && x <= 200 && y >= -90 && y <= 90), poly.id);
  });

  it('a IA joga com civilizações sorteadas, com as regras de sempre', async () => {
    const d = await data();
    const civs = [null, ...Object.values(randomCivs(d, 11, [2, 3, 4]))];
    civs[0] = 'japan';
    const g = createGame(d, 'free_four', { ...OPTS, seed: 11, civs, conduct: 'random' });
    for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
    for (let i = 0; i < 12 && !g.s.winner; i++) runTicks(g, 600);
    const ps = g.s.players.filter(Boolean);
    assert.ok(ps.some((p) => p.stage >= 2), 'alguma cidade chega à Cidade-Estado em 12 min');
    assert.ok(ps.some((p) => Object.values(p.posts || {}).some((x) => x.person && d.people.people[x.person].anyFaction)), 'a IA nomeia o titular sem nome');
  });

  it('multijogador: cada pessoa escolhe a sua civilização na sala, a IA sorteia, e as janelas chegam ao mesmo estado', async () => {
    const d = await data();
    const hub = new MemoryHub(37), now = () => hub.now(), FRAME = 16;
    const setup = { scenarioId: 'free_four', opts: { ...OPTS, seed: 37, aiCivs: 'random' }, level: 'normal' };
    const host = new Session({ transport: hub.connect({ latency: 5 }), data: d, room: 'CIVS', name: 'Ana', host: true, setup, now });
    const bia = new Session({ transport: hub.connect({ latency: 60, jitter: 30 }), data: d, room: 'CIVS', name: 'Bia', now });
    const all = [host, bia];
    const step = (n) => { for (let i = 0; i < n; i++) { hub.advance(FRAME); for (const s of all) s.update(FRAME); } };
    step(20); bia.pick(3); step(20);
    host.setCiv('japan'); bia.setCiv('mali'); step(30);
    assert.equal(host.slots.find((s) => s.pid === 3).civ, 'mali', 'a escolha de Bia chega ao anfitrião');
    assert.equal(bia.slots.find((s) => s.pid === 1).civ, 'japan', 'e a de Ana chega a Bia');
    host.start();
    for (let k = 0; host.nextTurn < 600 && k < 100000; k++) step(1);
    host.setPaused(true);
    step(400);
    assert.equal(host.g.s.players[1].faction, 'oda');
    assert.equal(bia.g.s.players[3].faction, 'mali');
    assert.ok(host.g.s.civs && host.g.s.players.filter(Boolean).every((p) => p.civ), 'as vagas da IA com civilização sorteada');
    assert.deepEqual(facs(bia.g), facs(host.g));
    assert.equal(stateHash(bia.g), stateHash(host.g), 'o mesmo estado nas duas janelas');
    assert.equal(host.stats.desyncs, 0);
  });
});

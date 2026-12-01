// Capítulo 7: A corrida espacial (rodada 49). Três missões com a era 10 fixa e paz entre os lados: o primeiro satélite
// em órbita, 6 minutos de transmissão por satélite entre duas estações e o primeiro pouso na Lua. Os lançamentos podem
// falhar (sorteio da semente, sem gastar o gerador da partida), a falha estraga a base e ensina, cada satélite cobre só
// parte do mapa, a viagem à Lua precisa de contato, a herança segue o país e a IA termina as três corridas.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings } from './helpers.js';
import { step, runTicks } from '../src/core/sim.js';
import { unitStatus, buildingStatus, techStatus } from '../src/core/rules.js';
import { startCampaign, updateCampaign } from '../src/core/campaign.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { dataForChapter } from '../src/core/chapters.js';
import { legacyFor, recordResult } from '../src/core/progress.js';
import { createGame } from '../src/core/state.js';
import { reliability, landingOdds, stations, trackOf, footprint, linkNow, moonContact, readyToLaunch, resolveLaunch, spaceWinner } from '../src/core/space.js';

const SCN = ['sp_sputnik', 'sp_comsat', 'sp_apollo'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg || `esperava ${b}, obteve ${a}`);

describe('Capítulo 7: A corrida espacial (rodada 49)', () => {
  it('três missões numa campanha do capítulo 7, jogável, com os dados conferidos nos dois idiomas', async () => {
    const d = await data();
    assert.equal(d.intros.chapters.find((c) => c.n === 7).status, 'playable');
    assert.deepEqual(d.campaigns.espaco.missions.map((m) => m.scenario), SCN);
    assert.equal(d.campaigns.espaco.chapter, 7);
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    for (const h of ['h.vonbraun', 'h.korolev', 'h.tyuratam', 'h.r7', 'h.sputnik', 'h.laika', 'h.sputnikCrisis', 'h.vanguard', 'h.explorer', 'h.nedelin', 'h.pierce', 'h.telstar', 'h.syncom', 'h.molniya', 'h.computers', 'h.dsn', 'h.apolloFire', 'h.webb', 'h.n1', 'h.luna15', 'h.apollo11', 'h.apolloCost']) {
      const e = d.history.entries[h];
      assert.ok(e && e.sources.length >= 1 && e['pt-BR'].simplification && e.en.simplification, h);
    }
    // O corte do conteúdo (data/intros.json) vale também para as fichas: nenhuma morte nem fonte de 2026 sobre Hamilton.
    assert.ok(!/2026/.test(JSON.stringify(d.history.entries['h.computers'])), 'h.computers sem data depois do corte');
    for (const id of SCN) {
      const s = d.scenarios[id];
      assert.ok(s.chapter === 7 && s.peace && s.space && s.victory.includes('space'), id);
    }
    for (const r of ['korolev', 'vonbraun', 'pierce', 'reshetnev', 'webb', 'mishin']) assert.ok(d.history.entries[d.rulers.rulers[r].historyRef], r);
  });

  it('a era 10 fica fixa e só a corrida aparece: nomes do capítulo, ferro e petróleo, nada de quartel nem muralha', async () => {
    const g = await G('sp_sputnik');
    assert.ok(g.s.eras.start === 10 && g.s.eras.max === 10 && g.s.eras.fixed, JSON.stringify(g.s.eras));
    const kinds = new Set([...g.s.entities.values()].filter((e) => e.kind === 'node').map((e) => e.type));
    assert.ok(kinds.has('ironstone') && kinds.has('oilWell'), 'ferro e petróleo no mapa');
    assert.ok(![...kinds].some((k) => /coal|uranium/i.test(k)), 'sem veios de carvão nem minas de urânio: ' + [...kinds].join(','));
    assert.equal(g.data.buildings.center.nameKey, 'bld.center.sp');
    assert.equal(g.data.buildings.farm.nameKey, 'bld.farm.sp');
    assert.equal(g.data.buildings.farm.work.kind, 'field', 'a fazenda do capítulo não depende da água');
    assert.ok(g.data.units.worker.gatherRate.iron > 0 && g.data.units.worker.gatherRate.oil > 0, 'o trabalhador colhe ferro e petróleo');
    assert.ok(['iron', 'oil'].every((r) => g.data.buildings.center.dropoff.includes(r) && g.data.buildings.storehouse.dropoff.includes(r)), 'e tem onde entregar');
    for (const b of ['barracks', 'wall', 'quay', 'monument', 'airfield', 'trench', 'nuclearPlant']) assert.ok(buildingStatus(g, 1, b).hidden, b);
    assert.ok(unitStatus(g, 1, 'satellite').reasons.some((r) => r.key === 'why.needTech'), 'o satélite espera o Míssil intercontinental');
    // O que a missão do Sputnik ainda não tem (techsOff) some, e com ele o que depende disso.
    for (const u of ['comsat', 'moonRocket']) assert.ok(unitStatus(g, 1, u).hidden, u);
    assert.ok(buildingStatus(g, 1, 'radar').hidden, 'sem Rede de rastreamento, sem estação terrena');
    assert.ok(techStatus(g, 1, 'spHeavyRocket').hidden && !techStatus(g, 1, 'spRocket').hidden);
    const ch = dataForChapter(g.data, 7);
    assert.deepEqual(ch.seasons.phases.map((p) => p.id), ['spSpring', 'spSummer', 'spAutumn', 'spWinter'], 'o calendário do capítulo, sem a cheia do capítulo 1');
    assert.ok(!ch.seasons.phases.some((p) => p.flood));
  });

  it('os dois lados têm a jazida de ferro inteira perto da sede, nas três missões', async () => {
    // Na rodada 49, o Sir Dária passava pela jazida soviética da missão da Lua: só 4 das 9 pedras de ferro ficavam no mapa.
    for (const id of SCN) for (const seed of [3, 8]) {
      const g = await G(id, seed);
      const ironNear = (c) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === 'ironstone' && Math.hypot(e.x - c.x, e.y - c.y) <= 24).length;
      const [a] = buildings(g, 1, 'center'), [b] = buildings(g, 2, 'center');
      assert.equal(ironNear(a), ironNear(b), `${id}/${seed}: o mesmo ferro dos dois lados`);
      assert.ok(ironNear(a) >= 8, `${id}/${seed}: jazida inteira (${ironNear(a)})`);
    }
  });

  it('a confiabilidade soma a carga, as técnicas e o que as falhas ensinaram, até o teto do cenário', async () => {
    const g = await G('sp_sputnik');
    const p = g.s.players[1];
    near(reliability(g, 1, 'satellite'), 0.25);
    p.techs.spTelemetry = true; p.techs.spStaticFire = true; p.techs.spGuidance = true;
    near(reliability(g, 1, 'satellite'), 0.55, 'três técnicas de +10');
    p.space.failBy.orbit = 2;
    near(reliability(g, 1, 'satellite'), 0.71, 'duas falhas de +8');
    p.space.failBy.orbit = 20;
    near(reliability(g, 1, 'satellite'), 0.92, 'o teto da missão');
    const a = await G('sp_apollo');
    const moon0 = reliability(a, 1, 'moonRocket'), com0 = reliability(a, 1, 'comsat');
    near(moon0, 0.35 + 0.3, 'a missão da Lua já começa com a Telemetria, os Testes em bancada e o Sistema de orientação');
    a.s.players[1].techs.spAllUp = true;
    near(reliability(a, 1, 'moonRocket'), moon0 + 0.15, 'o Ensaio completo em solo só vale para o foguete lunar');
    near(reliability(a, 1, 'comsat'), com0);
    near(landingOdds(a, 1), 0.45);
    a.s.players[1].techs.spDocking = true; a.s.players[1].techs.spAgc = true;
    near(landingOdds(a, 1), 0.7);
  });

  it('o sorteio do lançamento é o da semente; a falha tira 30% da vida da base e ensina, e o sucesso põe o satélite em órbita', async () => {
    const run = async () => {
      const g = await G('sp_comsat', 21);
      const pad = buildings(g, 1, 'launchSite')[0];
      const out = [], hp = [], rel = [];
      for (let i = 0; i < 10; i++) { out.push(resolveLaunch(g, pad, 'comsat')); hp.push(pad.hp); rel.push(reliability(g, 1, 'comsat')); }
      return { g, pad, out, hp, rel };
    };
    const A = await run(), B = await run();
    assert.deepEqual(A.out, B.out, 'mesma semente, mesmos resultados');
    const k = A.out.indexOf(false);
    assert.ok(k >= 0 && A.out.includes(true), 'em 10 lançamentos com 35%, há falhas e sucessos: ' + A.out.join(','));
    const full = A.g.data.buildings.launchSite.hp;
    assert.equal(A.hp[k], Math.max(1, Math.round((k ? A.hp[k - 1] : full) - 0.3 * full)), 'a falha tira 30% da vida cheia');
    near(A.rel[k], (k ? A.rel[k - 1] : 0.35) + 0.08, 'a falha ensina');
    const sp = A.g.s.players[1].space;
    assert.equal(sp.launches, 10);
    assert.equal(sp.fails, A.out.filter((x) => !x).length);
    assert.equal(sp.sats.length, A.out.filter(Boolean).length);
    assert.ok(sp.sats.every((s) => s.kind === 'low'), 'sem a órbita do país, todo satélite é de órbita baixa');
    const h = await G('sp_comsat', 21);
    const before = h.s.rng ? JSON.stringify(h.s.rng) : null;
    resolveLaunch(h, buildings(h, 1, 'launchSite')[0], 'comsat');
    assert.equal(h.s.rng ? JSON.stringify(h.s.rng) : null, before, 'o sorteio não gasta o gerador da partida');
  });

  it('cada satélite cobre só parte do mapa: o baixo anda de oeste para leste, o de 24 horas fica parado, o Molniya some um quarto da volta', async () => {
    const g = await G('sp_comsat');
    const T = trackOf(g, 'low');
    const low = { type: 'comsat', kind: 'low', t0: 0, x0: 10 };
    const f0 = footprint(g, low, 0), f1 = footprint(g, low, 100);
    near(f1.x - f0.x, T.speed * 10, 'o baixo anda 12 tiles em 10 s');
    assert.equal(f0.r, 30); assert.equal(f0.y, g.s.map.h * 0.5);
    const geo = { type: 'comsat', kind: 'geo', t0: 0, x0: 0, cx: 40, cy: 50 };
    assert.deepEqual(footprint(g, geo, 0), footprint(g, geo, 5000));
    let seen = 0;
    for (let t = 0; t < 1200; t += 10) if (footprint(g, { type: 'comsat', kind: 'molniya', t0: 0, x0: 0, cx: 40, cy: 50 }, t)) seen++;
    assert.equal(seen, 90, 'três quartos de cada volta de 2 minutos');
  });

  it('a transmissão pede duas estações do dono afastadas sob o mesmo satélite; 6 minutos dão a vitória', async () => {
    const g = await G('sp_comsat');
    const st = stations(g, 1);
    assert.equal(st.length, 2, 'duas estações prontas no mapa');
    assert.ok(Math.hypot(st[0].x - st[1].x, st[0].y - st[1].y) >= g.data.scenarios.sp_comsat.space.link.minGap);
    const sp = g.s.players[1].space;
    sp.sats.push({ type: 'comsat', kind: 'geo', t0: 0, x0: 0, cx: 90, cy: 90 });
    assert.ok(!linkNow(g, 1), 'longe das estações, nada');
    sp.sats.push({ type: 'comsat', kind: 'geo', t0: 0, x0: 0, cx: (st[0].x + st[1].x) / 2, cy: (st[0].y + st[1].y) / 2 });
    assert.ok(linkNow(g, 1), 'sobre o meio das duas, liga');
    assert.ok(!linkNow(g, 2), 'o satélite é só do dono');
    sp.link = 359.5;
    ticks(g, 12);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'space');
  });

  it('a Lua: cada estação a vê um terço do tempo, uma viagem por vez, e no fim o pouso ou a volta', async () => {
    const g = await G('sp_apollo');
    let seen = 0;
    for (let t = 0; t < 600; t += 10) if (moonContact(g, 1, t)) seen++;
    assert.ok(seen >= 19 && seen <= 21, 'uma estação vê a Lua por um terço do minuto: ' + seen);
    const p = g.s.players[1];
    p.techs.spHeavyRocket = true; p.techs.spLunarModule = true;
    assert.ok(!unitStatus(g, 1, 'moonRocket').hidden && readyToLaunch(g, 1, 'moonRocket'));
    p.space.voyage = { t0: g.s.tick, until: g.s.tick + 50, lost: 0, type: 'moonRocket' };
    p.space.voyages = 1;
    assert.ok(unitStatus(g, 1, 'moonRocket').reasons.some((r) => r.key === 'why.voyage'), 'uma viagem por vez');
    assert.ok(!readyToLaunch(g, 1, 'moonRocket') && readyToLaunch(g, 1, 'comsat'));
    ticks(g, 60);
    assert.equal(p.space.voyage, null, 'a viagem acabou');
    assert.ok(p.space.landed !== (p.space.aborts === 1), 'pousou ou voltou sem pousar');
    if (p.space.landed) { ticks(g, 6); assert.equal(g.s.winner, 1); }
  });

  it('chegar no mesmo instante: vence quem lançou menos vezes, e depois o primeiro da lista', async () => {
    const g = await G('sp_sputnik');
    const [a, b] = [g.s.players[1].space, g.s.players[2].space];
    Object.assign(a, { done: true, doneTick: 900, launches: 5 });
    Object.assign(b, { done: true, doneTick: 900, launches: 3 });
    assert.equal(spaceWinner(g, [1, 2]), 2);
    b.launches = 5;
    assert.equal(spaceWinner(g, [1, 2]), 1);
    b.doneTick = 880;
    assert.equal(spaceWinner(g, [1, 2]), 2, 'antes vence, com qualquer número de lançamentos');
  });

  it('a órbita própria de cada país: a de 24 horas só nos Estados Unidos, a Molniya só na União Soviética', async () => {
    const g = await G('sp_comsat');
    assert.equal(g.s.players[1].faction, 'usa');
    assert.ok(!techStatus(g, 1, 'spGeo').hidden && techStatus(g, 1, 'spMolniya').hidden);
    assert.ok(techStatus(g, 2, 'spGeo').hidden && !techStatus(g, 2, 'spMolniya').hidden);
    assert.ok(techStatus(g, 1, 'spHeavyRocket').hidden, 'o foguete da Lua é da missão seguinte');
  });

  it('objetivos e avisos da campanha: carga em órbita, um minuto de transmissão e o aviso do primeiro sinal', async () => {
    const g = await G('sp_comsat');
    startCampaign(g, 'espaco', 'm2', { player: 1 });
    const sp = g.s.players[1].space;
    sp.okBy.comsat = 1; sp.link = 61;
    updateCampaign(g, true);
    assert.equal(g.s.campaign.objectives.orbit, 'done');
    assert.equal(g.s.campaign.objectives.link60, 'done');
    assert.ok(g.s.campaign.fired.includes('live'), 'o primeiro sinal');
  });

  it('a herança segue o país, mesmo quando ele muda de posição no cenário; trocar de país corta a herança', async () => {
    const d = await data();
    assert.ok(d.campaigns.espaco.followFaction && !d.campaigns.espaco.legacy.acrossFactions);
    assert.equal(d.scenarios.sp_sputnik.players[0].faction, 'ussr');
    assert.equal(d.scenarios.sp_comsat.players[1].faction, 'ussr', 'na missão 2 a União Soviética é a segunda');
    const p = { missions: {} };
    recordResult(p, 'espaco', 'm1', { won: true, victoryType: 'space', minutes: 15, perspective: 'ussr', techs: ['spRocket', 'spTelemetry', 'spGuidance'], objectives: { telemetry: 'done', guidance: 'done', win: 'done' } });
    const L = legacyFor(d, p, 'espaco', 'm2', 'ussr');
    assert.ok(!L.prev.switched);
    assert.deepEqual(L.techs, ['spGuidance'], 'o que a missão 2 já não dá no começo');
    assert.deepEqual(L.bonuses, { iron: 60, oil: 60 });
    const S = legacyFor(d, p, 'espaco', 'm2', 'usa');
    assert.ok(S.prev.switched && !S.techs.length && !Object.keys(S.bonuses).length, 'os Estados Unidos não herdam do programa soviético');
  });

  it('o salvamento de uma missão do capítulo 7 volta igual e segue igual', async () => {
    for (const id of SCN) {
      const g = await G(id, 11, { aiBoth: true });
      ticks(g, 900);
      const h = deserialize(await data(), serialize(g));
      assert.equal(h.data.buildings.center.nameKey, 'bld.center.sp', id + ': os nomes do capítulo');
      assert.deepEqual(h.s.players[1].space, g.s.players[1].space, id + ': a corrida');
      assert.equal(stateHash(h), stateHash(g), id);
      ticks(g, 300); ticks(h, 300);
      assert.equal(stateHash(h), stateHash(g), id + ' depois de 30 s');
    }
  });

  it('com a IA nos dois lados, as três corridas terminam em menos de 30 minutos', async () => {
    const d = await data();
    for (const id of SCN) {
      const g = createGame(d, id, { seed: 5, difficulty: 'normal' });
      for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
      for (let i = 0; i < 1800 && !g.s.winner; i++) { runTicks(g, 10); g.events.length = 0; }
      assert.ok(g.s.winner, id + ': sem vencedor em 30 min');
      assert.equal(g.s.victoryType, 'space', id);
      const sp = g.s.players[g.s.winner].space;
      assert.ok(sp.done && sp.launches >= 1, id);
      assert.atMost(g.s.tick / 600, 30, id + ': minutos');
    }
  });
});

// Capítulo 8: A corrida dos chips (rodada 50). Três missões com a era 10 fixa e paz entre Taiwan e a Coreia do Sul: as
// fábricas fazem lotes, o rendimento de cada nó sobe a cada lote (sorteio da semente, sem gastar o gerador da partida),
// o lote perdido para a sala limpa, as encomendas abrem uma de cada vez e vão para quem entrega primeiro, os choques
// históricos atingem quem atingiram, a herança segue o país e a IA termina as três corridas.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings } from './helpers.js';
import { step, runTicks } from '../src/core/sim.js';
import { unitStatus, buildingStatus, techStatus, getCost } from '../src/core/rules.js';
import { startCampaign, updateCampaign } from '../src/core/campaign.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { dataForChapter } from '../src/core/chapters.js';
import { legacyFor, recordResult } from '../src/core/progress.js';
import { createGame } from '../src/core/state.js';
import { chipYield, scrapOdds, diesOf, resolveLot, fabHeld, priceMult, waterMult, lotCostMult, chipsWinner, updateChips, chipsProgress } from '../src/core/chips.js';
import { chipSettlementEnabled, spaceSettlementEnabled, chipPaintedSheets } from '../src/core/appearance.js';
import { campusCell, campusDye } from '../src/render/coldwar-art.js';
import { paintBuilding, buildingKey } from '../src/render/sprites.js';
import { paintChipSign } from '../src/render/chips.js';

const SCN = ['ch_fundicao', 'ch_crise', 'ch_euv'];
const CARDS = ['h.tsmc', 'h.mchang', 'h.itri', 'h.hsinchu', 'h.samsungDram', 'h.leekunhee', 'h.hynix', 'h.nodes', 'h.fab', 'h.jiji', 'h.qimonda', 'h.hwang', 'h.sharps', 'h.rcaTaoyuan', 'h.euv', 'h.japan2019', 'h.shortage', 'h.drought2021', 'h.gaa', 'h.n2', 'h.hbm', 'h.hualien', 'h.siliconShield', 'h.chipsAct', 'h.ccwei', 'h.kimkinam', 'h.chipMarket'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, msg || `esperava ${b}, obteve ${a}`);
const fab = (g, pid) => buildings(g, pid, 'fab')[0];

describe('Capítulo 8: A corrida dos chips (rodada 50)', () => {
  it('três missões numa campanha do capítulo 8, jogável, com os dados conferidos nos dois idiomas e as fichas até 2025', async () => {
    const d = await data();
    assert.equal(d.intros.chapters.find((c) => c.n === 8).status, 'playable');
    assert.ok(d.intros.chapters.every((c) => c.status === 'playable'), 'nenhum capítulo planejado');
    assert.deepEqual(d.campaigns.chips.missions.map((m) => m.scenario), SCN);
    assert.equal(d.campaigns.chips.chapter, 8);
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    for (const h of CARDS) {
      const e = d.history.entries[h];
      assert.ok(e && e.sources.length >= 1 && e['pt-BR'].simplification && e.en.simplification, h);
      // O corte do conteúdo (data/intros.json, 31/12/2025) vale também para as fichas.
      assert.ok(!/202[6-9]/.test(JSON.stringify(e)), h + ' sem ano depois do corte');
    }
    for (const id of SCN) {
      const s = d.scenarios[id];
      assert.ok(s.chapter === 8 && s.peace && s.chips && s.victory.includes('chips'), id);
      assert.ok(s.chips.contracts.length >= s.chips.goal, id + ': encomendas que bastam para a meta');
    }
    for (const r of ['chang', 'leekunhee', 'hwang', 'wei', 'kimkinam']) assert.ok(d.history.entries[d.rulers.rulers[r].historyRef], r);
    assert.ok(d.scenarios.free_ch && d.scenarios.free_ch.base, 'partida livre do capítulo 8');
  });

  it('a era 10 fica fixa e só a corrida aparece: nomes do capítulo, água e capital, nada de quartel, muralha nem foguete', async () => {
    const g = await G('ch_fundicao');
    assert.ok(g.s.eras.start === 10 && g.s.eras.max === 10 && g.s.eras.fixed, JSON.stringify(g.s.eras));
    const kinds = new Set([...g.s.entities.values()].filter((e) => e.kind === 'node').map((e) => e.type));
    assert.ok(![...kinds].some((k) => /coal|uranium|oil|ironstone/i.test(k)), 'sem carvão, urânio, petróleo nem ferro: ' + [...kinds].join(','));
    assert.equal(g.data.buildings.center.nameKey, 'bld.center.ch');
    assert.equal(g.data.buildings.tablethouse.nameKey, 'bld.tablethouse.ch');
    assert.equal(g.data.buildings.farm.work.kind, 'field');
    assert.ok(g.data.buildings.market.market.resources.includes('capital'), 'o Mercado troca o capital');
    for (const b of ['barracks', 'wall', 'quay', 'monument', 'airfield', 'trench', 'nuclearPlant', 'launchSite', 'radar']) assert.ok(buildingStatus(g, 1, b).hidden, b);
    for (const b of ['fab', 'reservoir']) assert.ok(!buildingStatus(g, 1, b).hidden, b);
    assert.ok(g.s.players[1].resources.capital > 0 && g.s.players[1].resources.water > 0, 'começa com capital e água');
    // O que a missão de 1987 ainda não tem (techsOff) some: os nós de 1999 e de 2017 e o que depende deles.
    for (const u of ['chip180', 'chip90', 'chip7', 'chip5', 'chip2']) assert.ok(unitStatus(g, 1, u).hidden, u);
    assert.ok(!unitStatus(g, 1, 'chip1um').hidden && unitStatus(g, 1, 'chip800').reasons.some((r) => r.key === 'why.needTech'));
    assert.ok(techStatus(g, 1, 'cpEuv').hidden && !techStatus(g, 1, 'nd800').hidden);
    const e = await G('ch_euv');
    for (const u of ['chip1um', 'chip600', 'chip180', 'chip45']) assert.ok(unitStatus(e, 1, u).hidden, 'missão 3: ' + u);
    assert.ok(techStatus(e, 1, 'nd5').reasons.some((r) => r.key === 'why.needTech'), 'o 5 nm espera a EUV');
    const ch = dataForChapter(g.data, 8);
    assert.deepEqual(ch.seasons.phases.map((p) => p.id), ['chSpring', 'chPlum', 'chTyphoon', 'chWinter']);
    assert.ok(ch.seasons.phases.every((p) => p.waterMult > 0) && !ch.seasons.phases.some((p) => p.flood));
  });

  it('os dois lados têm madeira e barro perto da sede, nas três missões', async () => {
    for (const id of SCN) for (const seed of [3, 8]) {
      const g = await G(id, seed);
      const near2 = (c, type) => [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === type && Math.hypot(e.x - c.x, e.y - c.y) <= 20).length;
      const [a] = buildings(g, 1, 'center'), [b] = buildings(g, 2, 'center');
      for (const type of ['tree', 'clay']) {
        const na = near2(a, type), nb = near2(b, type);
        assert.ok(na >= 4 && nb >= 4, `${id}/${seed}: ${type} ${na} e ${nb}`);
        assert.ok(Math.abs(na - nb) <= Math.max(4, 0.3 * Math.max(na, nb)), `${id}/${seed}: ${type} parecido dos dois lados (${na} e ${nb})`);
      }
    }
  });

  it('o rendimento começa no do nó, sobe com as técnicas e o governante e fecha 20% da distância até o teto a cada lote', async () => {
    const g = await G('ch_fundicao');
    const p = g.s.players[1], k = g.s.players[2];
    near(chipYield(g, 1, 'chip1um'), 0.55, 'Morris Chang não mexe no rendimento');
    near(chipYield(g, 2, 'chip1um'), 0.6, 'Lee Kun-hee: +5 pontos');
    p.techs.cpSpc = true;
    near(chipYield(g, 1, 'chip1um'), 0.6, 'o controle do processo: +5 pontos');
    p.chips.byUnit.chip1um = 1;
    near(chipYield(g, 1, 'chip1um'), 0.6 + 0.32 * 0.2, 'um lote fecha 20% da distância até 92%');
    p.chips.byUnit.chip1um = 3;
    near(chipYield(g, 1, 'chip1um'), 0.6 + 0.32 * (1 - 0.8 ** 3));
    p.chips.byUnit.chip1um = 200;
    assert.ok(chipYield(g, 1, 'chip1um') <= 0.92 + 1e-9 && chipYield(g, 1, 'chip1um') > 0.919, 'o teto da missão');
    near(chipYield(g, 1, 'chip800'), 0.4, 'o nó novo começa baixo, com o mesmo controle do processo');
    p.techs.cpYieldTeam = true;
    p.chips.byUnit.chip800 = 1;
    near(chipYield(g, 1, 'chip800'), 0.4 + 0.52 * (1 - 0.8 * 0.85), 'a engenharia de rendimento aprende mais depressa');
    k.techs.cpCleanroom = true;
    near(scrapOdds(g, 2, 'chip1um'), 0.12 * (1 - chipYield(g, 2, 'chip1um')) * 0.5, 'a sala limpa melhor corta a perda pela metade');
    assert.equal(diesOf(g, 1, 'chip1um'), 100);
    p.techs.cpWafer200 = true;
    assert.equal(diesOf(g, 1, 'chip1um'), 140, 'lâminas de 200 mm: 40% mais chips');
    const e = await G('ch_euv');
    near(chipYield(e, 1, 'chip5') - chipYield(e, 1, 'chip7'), 0.35 - 0.55 + 0.05, 'C. C. Wei: +5 pontos no 5 nm, não no 7 nm');
  });

  it('o lote é o sorteio da semente: chips bons vendidos por capital, perdas que param a sala limpa e ensinam', async () => {
    const run = async () => {
      const g = await G('ch_crise', 21);
      const f = fab(g, 1), out = [], cap0 = g.s.players[1].resources.capital;
      for (let i = 0; i < 40; i++) { out.push(resolveLot(g, f, 'chip180')); if (f.cleanUntil) f.cleanUntil = 0; }
      return { g, out, cap: g.s.players[1].resources.capital - cap0 };
    };
    const A = await run(), B = await run();
    assert.deepEqual(A.out, B.out, 'mesma semente, mesmos lotes');
    const ch = A.g.s.players[1].chips;
    assert.equal(ch.lots, 40);
    assert.equal(ch.good, A.out.reduce((a, v) => a + v, 0));
    assert.equal(A.out.filter((v) => v === 0).length, ch.scraps, 'só o lote perdido rende zero');
    assert.ok(A.cap > 0 && Math.abs(A.cap - ch.sold) < 1e-9, 'a venda vira capital');
    // Com a perda forçada (uma cópia dos dados com `scrap` alto), os lotes perdidos param a sala limpa e também ensinam.
    const d = await data();
    const d2 = { ...d, scenarios: { ...d.scenarios, ch_crise: { ...d.scenarios.ch_crise, chips: { ...d.scenarios.ch_crise.chips, scrap: 5 } } } };
    const s = createGame(d2, 'ch_crise', { seed: 21, difficulty: 'normal' }), sf = fab(s, 1);
    for (let i = 0; i < 12; i++) resolveLot(s, sf, 'chip180');
    const sc = s.s.players[1].chips;
    assert.ok(sc.scraps >= 3 && sc.scraps < 12, 'perdas com a chance alta: ' + sc.scraps);
    assert.equal(sc.byUnit.chip180, 12, 'os lotes perdidos também ensinam');
    assert.ok(sf.cleanUntil > s.s.tick || sc.last.lost === false, 'a perda marca a limpeza da sala');
    const h = await G('ch_crise', 21);
    const before = h.s.rng ? JSON.stringify(h.s.rng) : null;
    resolveLot(h, fab(h, 1), 'chip180');
    assert.equal(h.s.rng ? JSON.stringify(h.s.rng) : null, before, 'o sorteio não gasta o gerador da partida');
    // a perda para a sala limpa e segura o lote seguinte na fila
    const c = await G('ch_crise', 21), f = fab(c, 1);
    f.cleanUntil = c.s.tick + 50;
    assert.equal(fabHeld(c, f), 'clean');
    c.s.players[1].resources.capital = 1000; c.s.players[1].resources.water = 1000;
    f.queue.push({ kind: 'unit', type: 'chip180', remaining: 30, total: 30 });
    ticks(c, 30);
    near(f.queue[0].remaining, 30, 'a fila não anda com a sala limpa parada');
    ticks(c, 40);
    assert.ok(f.queue.length && f.queue[0].remaining < 30, 'depois da limpeza, anda');
  });

  it('a encomenda abre no prazo, conta só os nós que a atendem e vai para quem entrega primeiro; três dão a vitória', async () => {
    const g = await G('ch_fundicao', 5);
    const S = g.data.scenarios.ch_fundicao.chips, c0 = S.contracts[0];
    g.s.tick = Math.round(c0.at * 10) - 5;
    updateChips(g);
    assert.equal(g.s.chips.open, null, 'antes do prazo, nada');
    g.s.tick += 5;
    updateChips(g);
    assert.equal(g.s.chips.open.id, c0.id);
    const p1 = g.s.players[1].chips, f2 = fab(g, 2) || { kind: 'building', id: -1, owner: 2, x: 60, y: 10, size: 3, type: 'fab' };
    g.s.chips.open.prog[1] = c0.chips - 1;
    const k = g.s.players[2];
    k.chips.byUnit = {};
    // um lote de 1 µm da Coreia que passa da meta fecha a encomenda para ela, mesmo com Taiwan quase lá
    for (let i = 0; i < 60 && !g.s.chips.won.length; i++) { resolveLot(g, f2, 'chip1um'); updateChips(g); }
    assert.equal(g.s.chips.won[0].pid, 2);
    assert.equal(k.chips.wins, 1);
    assert.equal(p1.wins, 0);
    assert.ok(g.s.chips.open === null && g.s.chips.nextAt >= Math.round(S.contracts[1].at * 10), 'a próxima abre no prazo dela');
    // a encomenda de 800 nm não conta os lotes de 1 µm
    g.s.chips.n = 2; g.s.chips.nextAt = g.s.tick; updateChips(g);
    assert.equal(g.s.chips.open.unit, 'chip800');
    resolveLot(g, f2, 'chip1um');
    assert.equal(g.s.chips.open.prog[2] || 0, 0, 'o nó velho não atende');
    for (let i = 0; i < 6 && g.s.chips.open && !(g.s.chips.open.prog[2] > 0); i++) resolveLot(g, f2, 'chip800');
    assert.ok((g.s.chips.open && g.s.chips.open.prog[2] > 0) || g.s.chips.won.length === 2, 'o nó pedido atende');
    // depois da lista, a última encomenda se repete
    g.s.chips.open = null; g.s.chips.n = S.contracts.length + 3; g.s.chips.nextAt = g.s.tick; updateChips(g);
    assert.equal(g.s.chips.open.id, S.contracts[S.contracts.length - 1].id);
    // três encomendas dão a vitória
    k.chips.wins = 2; g.s.chips.open.prog[2] = g.s.chips.open.chips - 1;
    for (let i = 0; i < 60 && !k.chips.done; i++) { resolveLot(g, f2, 'chip600'); updateChips(g); }
    ticks(g, 2);
    assert.equal(g.s.winner, 2);
    assert.equal(g.s.victoryType, 'chips');
  });

  it('dois lados que passam da meta no mesmo instante: leva quem passou mais, e depois o sorteio da semente, não a ordem da lista', async () => {
    const pick = async (seed, a, b) => {
      const g = await G('ch_fundicao', seed);
      g.s.tick = 1500; updateChips(g);
      const c = g.s.chips.open;
      c.prog[1] = c.chips + a; c.prog[2] = c.chips + b;
      updateChips(g);
      return g.s.chips.won[0].pid;
    };
    assert.equal(await pick(1, 5, 9), 2, 'quem passou mais');
    assert.equal(await pick(1, 9, 5), 1);
    const seen = new Set();
    for (let seed = 1; seed <= 12; seed++) seen.add(await pick(seed, 0, 0));
    assert.equal(seen.size, 2, 'no empate exato, as sementes dividem entre os dois lados');
  });

  it('no mesmo instante, vence quem fez mais chips bons, e depois o primeiro da lista', async () => {
    const g = await G('ch_fundicao');
    const [a, b] = [g.s.players[1].chips, g.s.players[2].chips];
    Object.assign(a, { done: true, doneTick: 900, good: 500 });
    Object.assign(b, { done: true, doneTick: 900, good: 700 });
    assert.equal(chipsWinner(g, [1, 2]), 2);
    b.good = 500;
    assert.equal(chipsWinner(g, [1, 2]), 1);
    b.doneTick = 880;
    assert.equal(chipsWinner(g, [1, 2]), 2, 'antes vence');
  });

  it('os choques atingem quem atingiram: o terremoto e a seca em Taiwan, a restrição japonesa na Coreia, o preço para os dois', async () => {
    const g = await G('ch_crise');
    const S = g.data.scenarios.ch_crise.chips, jiji = S.shocks.find((s) => s.id === 'jiji'), crisis = S.shocks.find((s) => s.id === 'crisis');
    g.s.tick = (jiji.at + 1) * 10;
    near(priceMult(g), 2, 'o preço dobra no terremoto');
    assert.equal(fabHeld(g, fab(g, 1)), 'stop', 'Taiwan para');
    assert.equal(fabHeld(g, fab(g, 2)), null, 'a Coreia segue');
    g.s.tick = (jiji.at + 45) * 10;
    near(priceMult(g), 2); assert.equal(fabHeld(g, fab(g, 1)), null, 'a parada dura 40 s');
    g.s.tick = (crisis.at + 10) * 10;
    near(priceMult(g), 0.5, 'a crise corta o preço pela metade');
    const e = await G('ch_euv');
    const E = e.data.scenarios.ch_euv.chips, jp = E.shocks.find((s) => s.id === 'japan'), dr = E.shocks.find((s) => s.id === 'drought');
    e.s.tick = (jp.at + 5) * 10;
    near(lotCostMult(e, 2, 'chip7', 'capital'), 1.3, 'os lotes da Coreia custam mais capital');
    near(lotCostMult(e, 1, 'chip7', 'capital'), 1, 'os de Taiwan, não');
    near(lotCostMult(e, 2, 'chip7', 'water'), 1, 'só o capital');
    assert.equal(getCost(e, 2, 'unit', 'chip7').capital, Math.round(e.data.units.chip7.cost.capital * 1.3), 'o custo que a regra cobra');
    e.s.players[2].techs.cpLocal = true;
    near(lotCostMult(e, 2, 'chip7', 'capital'), 1, 'os materiais locais contornam a restrição');
    e.s.tick = (dr.at + 5) * 10;
    const base = (t) => { e.s.tick = t; return waterMult(e, 2); };
    const t = (dr.at + 5) * 10;
    near(waterMult(e, 1) / base(t), 0.3, 'a seca só em Taiwan');
    e.s.players[1].techs.cpRecycle = true;
    near(lotCostMult(e, 1, 'chip7', 'water'), 0.5, 'a reciclagem corta a água do lote');
  });

  it('o reservatório rende água sem trabalhador, mais nas chuvas e menos no inverno seco', async () => {
    const g = await G('ch_fundicao');
    const p = g.s.players[1], w0 = p.resources.water;
    ticks(g, 100);
    const got = p.resources.water - w0, res = buildings(g, 1, 'reservoir').filter((b) => b.complete).length;
    assert.ok(res >= 1 && got > 0, 'a água sobe sozinha');
    assert.ok(Math.abs(got - res * 0.6 * 10 * waterMult(g, 1)) < 1.5, `10 s de ${res} reservatórios: ${got}`);
    const ph = g.data.seasons.phases;
    assert.ok(ph.find((x) => x.id === 'chPlum').waterMult > 1 && ph.find((x) => x.id === 'chWinter').waterMult < 1);
  });

  it('objetivos e avisos da campanha: rendimento de 80%, lotes, encomendas e o aviso do terremoto', async () => {
    const g = await G('ch_fundicao');
    startCampaign(g, 'chips', 'm1', { player: 1 });
    const ch = g.s.players[1].chips;
    ch.byUnit.chip1um = 30;
    updateCampaign(g, true);
    assert.equal(g.s.campaign.objectives.yield80, 'done', 'muitos lotes de 1 µm passam de 80%');
    const c = await G('ch_crise');
    startCampaign(c, 'chips', 'm2', { player: 1 });
    c.s.players[1].chips.lots = 20;
    c.s.tick = (c.data.scenarios.ch_crise.chips.shocks[0].at + 1) * 10;
    updateChips(c);
    updateCampaign(c, true);
    assert.equal(c.s.campaign.objectives.lots20, 'done');
    assert.ok(c.s.campaign.fired.includes('jiji'), 'o aviso do terremoto');
  });

  it('a herança segue o país; trocar de país corta a herança', async () => {
    const d = await data();
    assert.ok(d.campaigns.chips.followFaction && !d.campaigns.chips.legacy.acrossFactions);
    const p = { missions: {} };
    recordResult(p, 'chips', 'm1', { won: true, victoryType: 'chips', minutes: 14, perspective: 'taiwan', techs: ['nd1um', 'nd800', 'cpSpc', 'cpCleanroom', 'cpWafer200'], objectives: { yield80: 'done', wafer: 'done', win: 'done' } });
    const L = legacyFor(d, p, 'chips', 'm2', 'taiwan');
    assert.ok(!L.prev.switched);
    assert.deepEqual(L.bonuses, { capital: 150, water: 80 });
    const S = legacyFor(d, p, 'chips', 'm2', 'korea');
    assert.ok(S.prev.switched && !S.techs.length && !Object.keys(S.bonuses).length, 'a Coreia não herda da indústria de Taiwan');
  });

  it('o salvamento de uma missão do capítulo 8 volta igual e segue igual', async () => {
    for (const id of SCN) {
      const g = await G(id, 11, { aiBoth: true });
      ticks(g, 1500);
      const h = deserialize(await data(), serialize(g));
      assert.equal(h.data.buildings.center.nameKey, 'bld.center.ch', id + ': os nomes do capítulo');
      assert.deepEqual(h.s.players[1].chips, g.s.players[1].chips, id + ': a corrida');
      assert.deepEqual(h.s.chips, g.s.chips, id + ': as encomendas');
      assert.equal(stateHash(h), stateHash(g), id);
      ticks(g, 300); ticks(h, 300);
      assert.equal(stateHash(h), stateHash(g), id + ' depois de 30 s');
    }
  });

  it('a barra mostra as encomendas e a aberta', async () => {
    const g = await G('ch_fundicao');
    g.s.tick = 1500; updateChips(g);
    const pr = chipsProgress(g, 1);
    assert.ok(pr.open && pr.open.node === '1 µm' && pr.open.need > 0 && pr.goal === 3, JSON.stringify(pr));
  });

  it('com a IA nos dois lados, as três corridas terminam em menos de 30 minutos', async () => {
    const d = await data();
    for (const id of SCN) {
      const g = createGame(d, id, { seed: 5, difficulty: 'normal' });
      for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
      for (let i = 0; i < 1800 && !g.s.winner; i++) { runTicks(g, 10); g.events.length = 0; }
      assert.ok(g.s.winner, id + ': sem vencedor em 30 min');
      assert.equal(g.s.victoryType, 'chips', id);
      const ch = g.s.players[g.s.winner].chips;
      assert.ok(ch.done && ch.wins >= 3 && ch.lots >= 3, id);
      assert.atMost(g.s.tick / 600, 30, id + ': minutos');
    }
  });

  // Rodada 51: o desenho do capítulo 8, sem precisar das folhas pintadas (a página de teste publicada não as leva; as
  // conferências com as folhas ficam em chips-campus.test.js).
  it('o desenho usa o campus do capítulo 7 com o vidro de cada lado, o arrozal e a Era da Informação, e só lê o estado', async () => {
    const d = await data();
    for (const id of [...SCN, 'free_ch']) {
      const g = await G(id);
      assert.ok(chipSettlementEnabled(g) && !spaceSettlementEnabled(g), id);
      assert.equal(chipPaintedSheets(g).join(), 'nihon-farm', id);
      assert.equal(d.scenarios[id].eraKey, 'era.ch8', id);
    }
    for (const id of ['sp_sputnik', 'free_sp', 'en_stockton', 'fr_marne', 'free_procedural']) {
      const g = await G(id);
      assert.ok(!chipSettlementEnabled(g) && !chipPaintedSheets(g).length && !d.scenarios[id].eraKey, id);
    }
    assert.ok(chipSettlementEnabled({ s: { scenarioId: 'ch_euv' } }));
    assert.equal(campusCell('granary', { chipSettlement: true }).join(), 'settlement-space-services,0');
    assert.equal(campusCell('granary', {}).join(), 'settlement-space,3');
    assert.equal(campusCell('house', { chipSettlement: true }).join(), 'settlement-space,1');
    assert.equal(campusCell('farm', { chipSettlement: true }), null);
    const tw = d.factions.taiwan, kr = d.factions.korea;
    assert.equal(JSON.stringify(campusDye({ chipSettlement: true, dye: tw.dye })), JSON.stringify({ h: tw.dye.h, s: 0.35, v: 0.4 }));
    assert.equal(campusDye({ dye: kr.dye }), null);
    assert.ok(Math.abs(campusDye({ chipSettlement: true, color: kr.color }).h - kr.dye.h) < 3);
    // o totem da sede: "semicondutor" em chinês tradicional e em coreano; some na obra, na ruína e no dano pesado
    assert.equal(tw.sign, '半導體');
    assert.equal(kr.sign, '반도체');
    const sign = (o) => { const k = document.createElement('canvas'); k.width = k.height = 200; const y = k.getContext('2d'); y.translate(100, 120); return paintChipSign(y, { type: 'center', size: 3 }, { complete: true, color: tw.color, ...o }) && k.toDataURL(); };
    assert.ok(sign({ sign: tw.sign }) && sign({ sign: kr.sign }) && sign({ sign: tw.sign }) !== sign({ sign: kr.sign }));
    assert.ok(!sign({ sign: tw.sign, dmg: 2 }) && !sign({ sign: tw.sign, ruin: true }) && !sign({ sign: tw.sign, complete: false }) && !sign({}));
    // pintar cada obra do capítulo, em cinco estados, não muda o hash da partida; a chave do desenho separa o capítulo 8
    const g = await G('ch_euv'), before = stateHash(g), c = document.createElement('canvas');
    c.width = c.height = 400;
    const x = c.getContext('2d');
    for (const type of ['center', 'house', 'workshop', 'storehouse', 'granary', 'market', 'tablethouse', 'farm', 'fab', 'reservoir']) {
      for (const v of [{ complete: false, progress: 0.2 }, { complete: false, progress: 0.7 }, { complete: true }, { complete: true, dmg: 1 }, { complete: true, dmg: 2 }]) {
        const b = { type, size: d.buildings[type].size }, o = { spaceSettlement: true, chipSettlement: true, modernSettlement: true, arch: 'industrial', color: tw.color, dye: tw.dye, shape: 'diamond', stage: 3, progress: 1, ...v };
        x.save(); x.translate(200, 220); paintBuilding(x, b, o); x.restore();
        assert.ok(buildingKey(b, o) !== buildingKey(b, { ...o, chipSettlement: false }), type);
      }
    }
    assert.equal(stateHash(g), before);
  });
});

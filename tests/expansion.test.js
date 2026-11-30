// Expansão de conteúdo (2026-11-07): campos de outro tipo (palmeiral, curral, pesqueiro),
// cervejaria, oficina, santuário, as técnicas dos ofícios, o grupo de decretos Culto e
// festas, e a IA usando tudo isso.

import { describe, it, assert } from './harness.js';
import { DIFFICULTY } from '../src/ai/ai.js';
import { newGame, data, units, spawn, place, exploreAll } from './helpers.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import {
  placementStatus, farmFertility, farmYield, seasonMultOf, orchardMaturity, gatherMult, unitStat, tradeMult, getCost,
  buildTimeOf, boatSpeedMult, decreeGroupOpen, decreeStatus, buildingStatus, techStatus, countBuildings, activeDecree,
  researchTimeMult, popCap,
} from '../src/core/rules.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { TERRAIN } from '../src/core/constants.js';

const CRAFTS = ['fishery', 'orchard', 'pasture', 'workshop', 'brewery', 'shrine'];

// Primeiro lote válido para `type` que satisfaz `pred(x, y)`, varrendo o mapa.
function findSpot(g, pid, type, pred = null) {
  const m = g.s.map, sz = g.data.buildings[type].size;
  for (let y = 2; y < m.h - sz - 2; y++) {
    for (let x = 2; x < m.w - sz - 2; x++) {
      if (!placementStatus(g, pid, type, x, y).ok) continue;
      if (!pred || pred(x, y)) return { x, y };
    }
  }
  return null;
}

function minDist(g, x, y, sz) {
  const m = g.s.map;
  let d = Infinity;
  for (let ty = y; ty < y + sz; ty++) for (let tx = x; tx < x + sz; tx++) d = Math.min(d, m.dist[ty * m.w + tx]);
  return d;
}

function byRiver(g, x, y, sz) {
  const m = g.s.map;
  for (let ty = y; ty < y + sz; ty++) for (let tx = x; tx < x + sz; tx++) if (m.riverDist[ty * m.w + tx] <= 1) return true;
  return false;
}

// Fase do ano forçada (as regras leem só g.s.season e map.flood): sowing 0, winter 1, flood 2, summer 3.
function season(g, id, index, climate = 'normal', flood = false) {
  g.s.season = { id, index, year: 1, flood, climate, since: 0 };
  g.s.map.flood = flood;
}

describe('Expansão: dados', () => {
  it('31 construções (a cidade do capítulo 2; o Mercado desde a rodada 4; muralha e portão desde a rodada 6; a Grande Mesquita do capítulo 3; a casa do salitre do Japão; trilho, tirar trilho, estação e fiação do capítulo 5; a embaixada da rodada 36), 59 técnicas, 13 decretos e as fichas novas validam', async () => {
    const d = await data();
    assert.equal(Object.keys(d.buildings).length, 35);   // a Fábrica de chips e o Reservatório (rodada 50); trilho, tirar trilho, estação e fiação do capítulo 5; a embaixada (rodada 36); o Campo de aviação, a trincheira e o arame (rodada 41); a Estação de radar (rodada 43); a Usina nuclear e a Base de lançamento (rodada 44)
    assert.equal(Object.keys(d.techs).length, 129);   // rodada 50: as 20 da corrida dos chips (capítulo 8); rodada 49: as 13 da corrida espacial (capítulo 7);   // seis do arcabuz e dos navios do Japão; onze do capítulo 5; as quatro pesquisas de era (rodada 35); a da era 6, a Bala Minié e a Artilharia raiada (rodada 38); a da era 7, a Maxim, o motor, o ferrolho e o tiro rápido (rodada 40); a da era 8, o tanque, o gás, a máscara, a aviação, o dirigível e o bombardeiro (rodada 41); a da era 9 e as nove dela (rodada 43); a da era 10 e as onze dela (rodada 44)
    assert.equal(Object.keys(d.decrees.decrees).length, 13);
    for (const h of ['h.orchards', 'h.sheep', 'h.fishermen', 'h.beer', 'h.crafts', 'h.shrine', 'h.maltFestival']) assert.ok(d.history.entries[h], h);
    const errs = validateData(d);
    assert.equal(errs.length, 0, errs.join('\n'));
  });

  it('efeitos e campos inválidos são apontados', async () => {
    const bad = JSON.parse(JSON.stringify(await data()));
    bad.techs.nets.effects[0].work = 'vineyard';
    bad.decrees.groups.cult.building = 'temple';
    bad.buildings.orchard.work.waterFar = 1;
    bad.techs.maltFestival.effects[0].phase = 'monsoon';
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('vineyard')), 'tipo de campo');
    assert.ok(errs.some((e) => e.includes('temple')), 'construção do grupo');
    assert.ok(errs.some((e) => e.includes('palmeiral')), 'distâncias do palmeiral');
    assert.ok(errs.some((e) => e.includes('monsoon')), 'fase do ano');
  });
});

describe('Expansão: campos de outro tipo', () => {
  it('curral: rende fixo sem água e sem sal, metade na cheia à beira do rio, 85% no verão e 60% no verão seco', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const far = findSpot(g, 1, 'pasture', (x, y) => minDist(g, x, y, 2) >= 5);
    assert.ok(far, 'lote longe da água');
    const b = place(g, 'pasture', 1, far.x, far.y);
    assert.ok(farmFertility(g, b) >= 0.7 - 1e-9 && farmFertility(g, b) <= 0.8 + 1e-9, 'fertilidade 0,7 (+0,1 na estepe)');
    assert.ok(Math.abs(farmYield(g, b) - farmFertility(g, b)) < 1e-9);
    g.s.players[1].techs.irrigation = true;
    const w = spawn(g, 'worker', 1, far.x + 1, far.y + 1);
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: b.id });
    runTicks(g, 1200);
    assert.equal(b.salt || 0, 0, 'o curral não saliniza');
    assert.ok(g.s.players[1].stats.gathered.food > 0, 'o pastor produz alimento');
    season(g, 'summer', 3, 'dry');
    assert.ok(Math.abs(seasonMultOf(g, b) - 0.6) < 1e-9);
    season(g, 'summer', 3, 'normal');
    assert.ok(Math.abs(seasonMultOf(g, b) - 0.85) < 1e-9);
    const near = findSpot(g, 1, 'pasture', (x, y) => byRiver(g, x, y, 2));
    assert.ok(near, 'lote à beira do rio');
    const b2 = place(g, 'pasture', 1, near.x, near.y);
    season(g, 'flood', 2, 'normal', true);
    assert.ok(Math.abs(seasonMultOf(g, b2) - 0.5) < 1e-9, 'à beira do rio rende metade na cheia');
    assert.ok(Math.abs(seasonMultOf(g, b) - 1) < 1e-9, 'longe do rio não alaga');
  });

  it('pesqueiro: só à beira d\'água, mais junto ao pântano, 130% na cheia, 70% no verão seco; Redes +25%', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const dry = findSpot(g, 1, 'farm', (x, y) => minDist(g, x, y, 2) >= 3);
    assert.equal(placementStatus(g, 1, 'fishery', dry.x, dry.y).key, 'why.placeNeedsWater');
    const shore = findSpot(g, 1, 'fishery');
    assert.ok(shore, 'tile à beira d\'água');
    const b = place(g, 'fishery', 1, shore.x, shore.y);
    const f0 = farmFertility(g, b);
    assert.ok(Math.abs(f0 - 0.8) < 1e-9 || Math.abs(f0 - 1.1) < 1e-9, 'base 0,8 (+0,3 com pântano)');
    season(g, 'flood', 2, 'normal', true);
    assert.ok(Math.abs(seasonMultOf(g, b) - 1.3) < 1e-9);
    season(g, 'flood', 2, 'dry', false);
    assert.ok(Math.abs(seasonMultOf(g, b) - 1.0) < 1e-9);
    season(g, 'summer', 3, 'dry');
    assert.ok(Math.abs(seasonMultOf(g, b) - 0.7) < 1e-9);
    season(g, 'summer', 3, 'normal');
    assert.ok(Math.abs(seasonMultOf(g, b) - 1.0) < 1e-9, 'o verão comum não castiga o pesqueiro');
    g.s.season = null; g.s.map.flood = false;
    g.s.players[1].techs.nets = true;
    assert.ok(Math.abs(farmYield(g, b) - f0 * 1.25) < 1e-9);
    const m = g.s.map;
    const marshy = findSpot(g, 1, 'fishery', (x, y) => {
      for (let ty = y - 1; ty <= y + 1; ty++) for (let tx = x - 1; tx <= x + 1; tx++) if (m.terrain[ty * m.w + tx] === TERRAIN.MARSH) return true;
      return false;
    });
    if (marshy) assert.ok(Math.abs(farmFertility(g, place(g, 'fishery', 1, marshy.x, marshy.y)) - 1.1) < 1e-9, 'pântano ao lado: 1,1');
  });

  it('palmeiral: exige água a até 3 tiles, amadurece em 60 s, rende 130% no verão, 80% na semeadura e não saliniza', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const far = findSpot(g, 1, 'farm', (x, y) => minDist(g, x, y, 2) >= 5);
    const st = placementStatus(g, 1, 'orchard', far.x, far.y);
    assert.equal(st.key, 'why.placeWaterNear');
    assert.equal(st.params.n, 3);
    const near = findSpot(g, 1, 'orchard', (x, y) => minDist(g, x, y, 2) >= 2);
    assert.ok(near, 'lote com água a 2 ou 3 tiles');
    const b = place(g, 'orchard', 1, near.x, near.y);
    assert.ok(Math.abs(farmFertility(g, b) - 0.9) < 1e-9);
    assert.equal(orchardMaturity(g, b), 1, 'nasceu pronto: maduro');
    b.since = g.s.tick;
    assert.equal(orchardMaturity(g, b), 0);
    runTicks(g, 300);
    assert.ok(Math.abs(orchardMaturity(g, b) - 0.5) < 0.02);
    assert.ok(Math.abs(farmYield(g, b) - 0.9 * seasonMultOf(g, b) * 0.5) < 0.02, 'metade da safra (a fase do ano já corre)');
    runTicks(g, 310);
    assert.equal(orchardMaturity(g, b), 1);
    season(g, 'summer', 3, 'normal');
    assert.ok(Math.abs(seasonMultOf(g, b) - 1.3) < 1e-9);
    season(g, 'sowing', 0, 'normal');
    assert.ok(Math.abs(seasonMultOf(g, b) - 0.8) < 1e-9);
    season(g, 'summer', 3, 'dry');
    assert.ok(Math.abs(seasonMultOf(g, b) - 1.0) < 1e-9, 'com água perto, o verão seco não castiga');
    g.s.season = null;
    g.s.players[1].techs.irrigation = true;
    const w = spawn(g, 'worker', 1, near.x + 1, near.y + 1);
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: b.id });
    runTicks(g, 900);
    assert.equal(b.salt || 0, 0, 'o palmeiral não saliniza');
    // Perto do templo (a ida ao depósito é curta: em pousio o sal baixa) e fora da cheia, que lava o sal.
    const home = g.s.map.starts[0];
    const fs = findSpot(g, 1, 'farm', (x, y) => Math.hypot(x - home.x, y - home.y) <= 9 && minDist(g, x, y, 2) >= 3 && !byRiver(g, x, y, 2));
    assert.ok(fs, 'campo perto do templo');
    const farm = place(g, 'farm', 1, fs.x, fs.y);
    const w2 = spawn(g, 'worker', 1, fs.x + 1, fs.y + 1);
    enqueue(g, { type: 'gather', player: 1, unitIds: [w2.id], targetId: farm.id });
    runTicks(g, 900);
    assert.ok(farm.salt > 0, 'uma fazenda igual saliniza');
  });
});

describe('Expansão: cervejaria, oficina, santuário e festa', () => {
  it('cervejaria consome 6 de alimento a cada 30 s com 40 em estoque e dá rações com efeitos', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    for (const u of units(g, 1)) g.s.entities.delete(u.id);   // sem gente: ninguém come
    const p = g.s.players[1];
    p.resources.food = 100;
    const sp = findSpot(g, 1, 'brewery');
    place(g, 'brewery', 1, sp.x, sp.y);
    const atk0 = unitStat(g, 1, 'spearman', 'attack'), gm0 = gatherMult(g, 1, 'wood');
    runTicks(g, 299);
    assert.equal(p.resources.food, 100);
    runTicks(g, 1);
    assert.equal(p.resources.food, 94);
    assert.ok(p.beerUntil > g.s.tick);
    assert.equal(unitStat(g, 1, 'spearman', 'attack'), atk0 + 1);
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - (gm0 + 0.08)) < 1e-9);
    assert.ok(g.events.some((e) => e.key === 'msg.beer'));
    runTicks(g, 300);
    assert.equal(p.resources.food, 88, 'segunda leva');
    p.resources.food = 30;
    runTicks(g, 300);
    assert.equal(p.resources.food, 30, 'abaixo do mínimo não consome');
    runTicks(g, 60);
    assert.equal(unitStat(g, 1, 'spearman', 'attack'), atk0, 'o efeito expira');
  });

  it('Olaria barateia o barro das construções, Betume acelera barco e canal e barateia o Cais, Capacetes dão armadura', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    const house0 = getCost(g, 1, 'building', 'house').clay, quay0 = getCost(g, 1, 'building', 'quay').wood;
    p.techs.pottery = true;
    assert.equal(getCost(g, 1, 'building', 'house').clay, Math.round(house0 * 0.9));
    assert.equal(getCost(g, 1, 'unit', 'wagon').clay, 30, 'só construções');
    p.techs.bitumen = true;
    assert.ok(Math.abs(boatSpeedMult(g, 1) - 1.25) < 1e-9);
    assert.ok(Math.abs(buildTimeOf(g, 1, 'canal') - 25 * 0.7) < 1e-9);
    assert.equal(getCost(g, 1, 'building', 'quay').wood, Math.round(quay0 * 0.8));
    const arm0 = unitStat(g, 1, 'spearman', 'armor');
    p.techs.helmets = true;
    assert.equal(unitStat(g, 1, 'spearman', 'armor'), arm0 + 1);
    const g2 = await newGame();
    assert.ok(techStatus(g2, 1, 'bitumen').reasons.some((r) => r.key === 'why.needTrade'));
    assert.ok(techStatus(g2, 1, 'helmets').reasons.some((r) => r.key === 'why.needTrade'));
    assert.ok(techStatus(g2, 1, 'nets').reasons.some((r) => r.key === 'why.needBuilding'));
    assert.ok(techStatus(g2, 1, 'maltFestival').reasons.some((r) => r.key === 'why.needBuilding'));
  });

  it('Culto e festas só abre com o Santuário pronto; Festa do malte só rende na semeadura', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    assert.equal(decreeGroupOpen(g, 1, 'cult'), false);
    assert.ok(decreeStatus(g, 1, 'offerings').reasons.some((r) => r.key === 'why.decreeBuilding'));
    const sp = findSpot(g, 1, 'shrine');
    const site = place(g, 'shrine', 1, sp.x, sp.y, false);
    assert.equal(decreeGroupOpen(g, 1, 'cult'), false, 'em obra não conta');
    site.complete = true;
    assert.equal(decreeGroupOpen(g, 1, 'cult'), true);
    p.resources.food = 200;
    assert.ok(decreeStatus(g, 1, 'offerings').ok);
    enqueue(g, { type: 'decree', player: 1, id: 'offerings' });
    runTicks(g, 1);
    assert.equal(activeDecree(g, 1, 'cult'), 'offerings');
    assert.ok(Math.abs(researchTimeMult(g, 1, 'writing') - 0.85) < 1e-9);
    assert.ok(popCap(g, 1) >= 14, 'o santuário abriga 4');
    p.techs.maltFestival = true;
    season(g, 'winter', 1);
    const base = gatherMult(g, 1, 'wood');
    season(g, 'sowing', 0);
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - (base + 0.1)) < 1e-9);
    season(g, 'winter', 1);
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - base) < 1e-9);
  });

  it('Tecelagem: currais rendem +10% e a lã conta nas trocas por curral pronto, até 3; o 5º curral é recusado', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    const t0 = tradeMult(g, 1);
    p.techs.weaving = true;
    assert.ok(Math.abs(tradeMult(g, 1) - t0) < 1e-9, 'sem currais, nada muda');
    const folds = [];
    for (let i = 0; i < 4; i++) { const sp = findSpot(g, 1, 'pasture'); assert.ok(sp); folds.push(place(g, 'pasture', 1, sp.x, sp.y)); }
    assert.ok(Math.abs(tradeMult(g, 1) - (t0 + 0.24)) < 1e-9, '4 currais, só 3 contam');
    assert.ok(Math.abs(farmYield(g, folds[0]) - farmFertility(g, folds[0]) * 1.1) < 1e-9);
    assert.equal(buildingStatus(g, 1, 'pasture').reasons[0].key, 'why.maxCount');
    assert.equal(buildingStatus(g, 1, 'pasture').reasons[0].params.n, 4);
  });
});

describe('Expansão: a IA usa os ofícios', () => {
  it('normal × normal em paz: aos 15 min cada lado ergueu ao menos 4 dos 6 ofícios, alguém pesquisou uma técnica deles e promulgou o culto', async () => {
    // Em paz (sem ondas nem contra-ataques): desde a rodada 5, quem repele a primeira onda
    // contra-ataca, e a partida 2450 acaba por conquista aos 15,8 min com a economia do
    // perdedor parada (medido); o que se quer aqui é a ordem de obras da IA, não a guerra.
    const saved = { firstAttack: DIFFICULTY.normal.firstAttack, counter: DIFFICULTY.normal.counter };
    DIFFICULTY.normal.firstAttack = Infinity; DIFFICULTY.normal.counter = null;
    try {
      const g = await newGame({ aiBoth: true, difficulty: 'normal' });
      runTicks(g, 9000);
      for (const pid of [1, 2]) {
        const list = CRAFTS.filter((t) => countBuildings(g, pid, t) > 0);
        assert.ok(list.length >= 4, `jogador ${pid} ergueu só: ${list.join(', ') || 'nada'}`);
      }
      // (As técnicas opcionais saem só com 100 de comida de sobra, desde a rodada 2: qual sai
      // primeiro depende do mapa.)
      assert.ok([1, 2].some((pid) => ['pottery', 'nets', 'weaving', 'bitumen'].some((t) => g.s.players[pid].techs[t])), 'uma técnica dos ofícios');
      assert.ok([1, 2].some((pid) => activeDecree(g, pid, 'cult')), 'decreto do culto');
    } finally {
      Object.assign(DIFFICULTY.normal, saved);
    }
  });

  it('difícil × normal no mapa lento (semente 7): aos 14 min o difícil ergueu ao menos 4 dos 6; salvar e continuar não diverge', async () => {
    const g = await newGame({ aiBoth: true, difficulty: 'hard', seed: 7 });
    g.s.players[2].aiLevel = 'normal';
    runTicks(g, 6000);
    const g2 = deserialize(await data(), serialize(g));
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g), stateHash(g2));
    runTicks(g, 1800);
    const list = CRAFTS.filter((t) => countBuildings(g, 1, t) > 0);
    assert.ok(list.length >= 4, `o difícil ergueu só: ${list.join(', ') || 'nada'}`);
  });
});

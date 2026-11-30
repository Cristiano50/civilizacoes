// Cargos e pessoas documentadas (2026-11-07, rodada 3): data/people.json — nomear e afastar,
// vagas por fase, intervalo, o cargo que cai com a construção, Il como sanga só quando não
// governa, os governantes do modo livre e a IA nomeando.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, exploreAll } from './helpers.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { createGame } from '../src/core/state.js';
import {
  appointStatus, dismissStatus, activePost, postsHeld, postSlots, postHolderId, upkeepMult, unitStat, getCost, tradeMult,
  boatSpeedMult, popCap, placementStatus, researchTimeMult, gatherMult, saltMult,
} from '../src/core/rules.js';
import { validateData } from '../src/core/data.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';

function findSpot(g, pid, type) {
  const m = g.s.map, sz = g.data.buildings[type].size, home = m.starts[pid - 1];
  let best = null, bestD = Infinity;
  for (let y = 2; y < m.h - sz - 2; y++) {
    for (let x = 2; x < m.w - sz - 2; x++) {
      if (!placementStatus(g, pid, type, x, y).ok) continue;
      const d = Math.hypot(x - home.x, y - home.y);
      if (d >= 4 && d < bestD) { best = { x, y }; bestD = d; }
    }
  }
  return best;
}

const NEW_FICHAS = ['h.sanga', 'h.household', 'h.merchants', 'h.captains', 'h.barairnun', 'h.akurgal', 'h.enannatum1', 'h.enannatum2', 'h.enentarzi', 'h.urnansheWar', 'h.gishakidu', 'h.ukush', 'h.scribes', 'h.plowmen'];

describe('Cargos: dados', () => {
  it('59 governantes (6 do capítulo 2, 6 do capítulo 3, 6 do Índico, 6 do Japão, 6 da Inglaterra, 6 da Frente Ocidental e 6 da corrida espacial), 12 cargos com um titular por cidade do capítulo 1, 22 pessoas e 14 fichas novas; dados inválidos são apontados', async () => {
    const d = await data();
    assert.equal(Object.keys(d.rulers.rulers).length, 64);   // rodada 48: Joffre, Kluck, Pétain, Falkenhayn, Rawlinson e Marwitz; rodada 49: Korolev, von Braun, Pierce, Reshetnev, Webb e Mishin; rodada 50: Morris Chang, Lee Kun-hee, Hwang Chang-gyu, C. C. Wei e Kim Ki-nam
    assert.equal(Object.values(d.rulers.rulers).filter((r) => r.faction === 'lagash').length, 9);
    assert.equal(Object.keys(d.people.posts).length, 12);
    assert.equal(Object.keys(d.people.people).length, 76);   // rodada 30: Amabarasi de Ur e onze titulares sem nome de Ur e de Uruk (anonymous); rodada 33: 36 titulares sem nome das seis cidades novas; rodada 37: seis sem nome de qualquer facção, para as civilizações
    for (const h of NEW_FICHAS) assert.ok(d.history.entries[h], h);
    for (const post of Object.values(d.people.posts)) if (!post.chapter) for (const [fac, f] of Object.entries(d.factions)) if (!f.chapter) assert.equal(d.people.people[post.holders[fac]].faction, fac);   // no capítulo 2 só há cargo com pessoa documentada
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.people.posts.sanga.building = 'ziggurat';
    bad.people.posts.captain.holders.umma = 'dudu';
    bad.people.people.ilSanga.ruler = 'naoexiste';
    bad.people.posts.sanga.effects[1].group = 'nope';
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('construção desconhecida ziggurat')), 'construção');
    assert.ok(errs.some((e) => e.includes('titular inválido dudu para umma')), 'titular');
    assert.ok(errs.some((e) => e.includes('governante desconhecido naoexiste')), 'governante');
    assert.ok(errs.some((e) => e.includes('grupo de decretos desconhecido nope')), 'grupo');
  });
});

describe('Cargos: nomear e afastar', () => {
  it('a casa da rainha nasce com o complexo; nomear paga, ocupa a vaga da fase e vale nos efeitos; afastar libera a vaga depois do intervalo', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    assert.equal(postSlots(g, 1), 1);
    assert.equal(postHolderId(g, 1, 'steward'), 'eniggal');
    assert.equal(postHolderId(g, 2, 'steward'), 'barairnun');
    assert.ok(appointStatus(g, 1, 'steward').ok, JSON.stringify(appointStatus(g, 1, 'steward').reasons));
    assert.ok(appointStatus(g, 1, 'captain').reasons.some((r) => r.key === 'why.postBuilding'), 'sem quartel');
    const up0 = upkeepMult(g, 1), clay0 = p.resources.clay;
    enqueue(g, { type: 'appoint', player: 1, post: 'steward' });
    runTicks(g, 2);
    assert.ok(activePost(g, 1, 'steward') && activePost(g, 1, 'steward').person === 'eniggal', 'Eniggal nomeado');
    assert.equal(postsHeld(g, 1), 1);
    assert.equal(p.resources.clay, clay0 - 40);
    assert.ok(Math.abs(upkeepMult(g, 1) - up0 * 0.95) < 1e-9, 'consumo −5%');
    assert.ok(appointStatus(g, 1, 'steward').active, 'já nomeado');
    // Quartel pronto, mas a única vaga da fase está ocupada
    const sp = findSpot(g, 1, 'barracks');
    assert.ok(sp, 'lugar para o quartel');
    place(g, 'barracks', 1, sp.x, sp.y);
    assert.ok(appointStatus(g, 1, 'captain').reasons.some((r) => r.key === 'why.postSlots'), 'vaga ocupada');
    // Afastar: a vaga volta, mas o cargo só pode ser preenchido de novo depois do intervalo
    enqueue(g, { type: 'dismiss', player: 1, post: 'steward' });
    runTicks(g, 2);
    assert.equal(activePost(g, 1, 'steward'), null);
    assert.ok(Math.abs(upkeepMult(g, 1) - up0) < 1e-9, 'efeito some ao afastar');
    assert.ok(appointStatus(g, 1, 'steward').reasons.some((r) => r.key === 'why.postCooldown'), 'intervalo');
    assert.ok(appointStatus(g, 1, 'captain').ok, 'o quartel abre o capitão');
    const cost0 = getCost(g, 1, 'unit', 'spearman').food, tt0 = unitStat(g, 1, 'spearman', 'trainTime');
    enqueue(g, { type: 'appoint', player: 1, post: 'captain' });
    runTicks(g, 2);
    assert.equal(getCost(g, 1, 'unit', 'spearman').food, Math.round(cost0 * 0.9));
    assert.equal(unitStat(g, 1, 'spearman', 'trainTime'), tt0 - 1);
    runTicks(g, 900);
    assert.ok(appointStatus(g, 1, 'steward').reasons.some((r) => r.key === 'why.postSlots'), 'vaga ocupada pelo capitão');
    p.stage = 2;
    assert.equal(postSlots(g, 1), 2);
    assert.ok(appointStatus(g, 1, 'steward').ok, 'segunda vaga na fase 2');
    assert.ok(dismissStatus(g, 1, 'steward').reasons.some((r) => r.key === 'why.postVacant'));
  });

  it('Il não pode ser o sanga de Umma quando governa Umma; com o sanga, o Templo em terraço e só os decretos do culto ficam 10% mais baratos', async () => {
    const g = await newGame();
    exploreAll(g, 2);
    const p = g.s.players[2];
    const sp = findSpot(g, 2, 'shrine');
    assert.ok(sp, 'lugar para o santuário');
    place(g, 'shrine', 2, sp.x, sp.y);
    p.resources.food = 300; p.resources.clay = 300;
    p.ruler = 'il';
    assert.ok(appointStatus(g, 2, 'sanga').reasons.some((r) => r.key === 'why.postRuler'), 'Il governa');
    p.ruler = 'gishakidu';
    assert.ok(appointStatus(g, 2, 'sanga').ok, JSON.stringify(appointStatus(g, 2, 'sanga').reasons));
    const mon0 = getCost(g, 2, 'building', 'monument'), cult0 = getCost(g, 2, 'decree', 'offerings'), lab0 = getCost(g, 2, 'decree', 'rations');
    enqueue(g, { type: 'appoint', player: 2, post: 'sanga' });
    runTicks(g, 2);
    assert.equal(activePost(g, 2, 'sanga').person, 'ilSanga');
    for (const r of Object.keys(mon0)) assert.equal(getCost(g, 2, 'building', 'monument')[r], Math.round(mon0[r] * 0.9), 'templo ' + r);
    for (const r of Object.keys(cult0)) assert.equal(getCost(g, 2, 'decree', 'offerings')[r], Math.round(cult0[r] * 0.9), 'culto ' + r);
    assert.deepEqual(getCost(g, 2, 'decree', 'rations'), lab0, 'os outros grupos não mudam');
  });

  it('o mercador-chefe rende +10% nas trocas e barco 10% mais rápido; o cargo cai com a construção e abre o intervalo', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    const sp = findSpot(g, 1, 'quay');
    assert.ok(sp, 'lugar para o cais');
    const quay = place(g, 'quay', 1, sp.x, sp.y);
    const tm0 = tradeMult(g, 1), bs0 = boatSpeedMult(g, 1);
    enqueue(g, { type: 'appoint', player: 1, post: 'merchant' });
    runTicks(g, 2);
    assert.equal(activePost(g, 1, 'merchant').person, 'uremush');
    assert.ok(Math.abs(tradeMult(g, 1) - (tm0 + 0.1)) < 1e-9, 'trocas +10%');
    assert.ok(Math.abs(boatSpeedMult(g, 1) - bs0 * 1.1) < 1e-9, 'barco +10%');
    // Lanceiros rivais derrubam o cais: Ur-Emush deixa o cargo
    quay.hp = 1;
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push(spawn(g, 'spearman', 2, sp.x - 1, sp.y + i).id);
    enqueue(g, { type: 'attack', player: 2, unitIds: ids, targetId: quay.id });
    runTicks(g, 600);
    assert.ok(!g.s.entities.has(quay.id), 'cais destruído');
    assert.equal(activePost(g, 1, 'merchant'), null, 'cargo perdido');
    assert.ok(Math.abs(tradeMult(g, 1) - tm0) < 1e-9);
    assert.ok(appointStatus(g, 1, 'merchant').reasons.some((r) => r.key === 'why.postBuilding'));
    assert.ok(p.posts.merchant && p.posts.merchant.since > 0, 'intervalo registrado');
  });

  it('salvar e carregar guardam os cargos e não divergem', async () => {
    const g = await newGame();
    enqueue(g, { type: 'appoint', player: 1, post: 'steward' });
    runTicks(g, 300);
    const g2 = deserialize(await data(), serialize(g));
    assert.deepEqual(g2.s.players[1].posts, g.s.players[1].posts);
    assert.equal(activePost(g2, 1, 'steward').person, 'eniggal');
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g), stateHash(g2));
  });
});


describe('Cargos: escriba-chefe e lavrador-chefe', () => {
  it('o escriba-chefe exige a Casa das tabuletas e dá pesquisas 10% mais rápidas e 10% mais baratas em barro; Amar-shuba em Lagash, Ur-Ezida em Umma', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    assert.equal(postHolderId(g, 1, 'scribe'), 'amarshuba');
    assert.equal(postHolderId(g, 2, 'scribe'), 'urezida');
    assert.ok(appointStatus(g, 1, 'scribe').reasons.some((r) => r.key === 'why.postBuilding'), 'sem a casa das tabuletas');
    const sp = findSpot(g, 1, 'tablethouse');
    assert.ok(sp, 'lugar para a casa das tabuletas');
    place(g, 'tablethouse', 1, sp.x, sp.y);
    p.resources.clay = 300;
    const rt0 = researchTimeMult(g, 1, 'writing'), c0 = getCost(g, 1, 'tech', 'writing');
    enqueue(g, { type: 'appoint', player: 1, post: 'scribe' });
    runTicks(g, 2);
    assert.equal(activePost(g, 1, 'scribe').person, 'amarshuba');
    assert.equal(p.resources.clay, 250, 'custa 50 de barro');
    assert.ok(Math.abs(researchTimeMult(g, 1, 'writing') - rt0 * 0.9) < 1e-9, 'pesquisa −10%');
    const c1 = getCost(g, 1, 'tech', 'writing');
    assert.equal(c1.clay, Math.round(c0.clay * 0.9), 'barro da pesquisa −10%');
    assert.equal(c1.food, c0.food, 'o alimento da pesquisa não muda');
  });

  it('o lavrador-chefe exige o Celeiro e dá colheitas +5% e salinização 10% mais lenta, só nos campos; Ur-Enki em Lagash, Lupad em Umma', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    assert.equal(postHolderId(g, 1, 'headFarmer'), 'urenki');
    assert.equal(postHolderId(g, 2, 'headFarmer'), 'lupad');
    assert.ok(appointStatus(g, 1, 'headFarmer').reasons.some((r) => r.key === 'why.postBuilding'), 'sem o celeiro');
    const sp = findSpot(g, 1, 'granary');
    assert.ok(sp, 'lugar para o celeiro');
    place(g, 'granary', 1, sp.x, sp.y);
    p.resources.wood = 200;
    const farm0 = gatherMult(g, 1, 'farm'), wood0 = gatherMult(g, 1, 'wood'), salt0 = saltMult(g, 1);
    enqueue(g, { type: 'appoint', player: 1, post: 'headFarmer' });
    runTicks(g, 2);
    assert.equal(activePost(g, 1, 'headFarmer').person, 'urenki');
    assert.equal(p.resources.wood, 160, 'custa 40 de madeira');
    assert.ok(Math.abs(gatherMult(g, 1, 'farm') - (farm0 + 0.05)) < 1e-9, 'colheita +5%');
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - wood0) < 1e-9, 'a madeira não muda');
    assert.ok(Math.abs(saltMult(g, 1) - salt0 * 0.9) < 1e-9, 'sal −10%');
  });

  it('com seis cargos as vagas continuam 1, 2 e 3: a segunda só abre na fase 2', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const p = g.s.players[1];
    for (const t of ['granary', 'tablethouse']) { const sp = findSpot(g, 1, t); assert.ok(sp, t); place(g, t, 1, sp.x, sp.y); }
    p.resources.wood = 300; p.resources.clay = 300;
    enqueue(g, { type: 'appoint', player: 1, post: 'headFarmer' });
    runTicks(g, 2);
    assert.ok(appointStatus(g, 1, 'scribe').reasons.some((r) => r.key === 'why.postSlots'), 'a única vaga da fase 1 está ocupada');
    p.stage = 2;
    assert.ok(appointStatus(g, 1, 'scribe').ok, JSON.stringify(appointStatus(g, 1, 'scribe').reasons));
    enqueue(g, { type: 'appoint', player: 1, post: 'scribe' });
    runTicks(g, 2);
    assert.equal(postsHeld(g, 1), 2);
    assert.ok(appointStatus(g, 1, 'steward').reasons.some((r) => r.key === 'why.postSlots'), 'duas vagas na fase 2');
  });
});

describe('Cargos: governantes do modo livre', () => {
  it('createGame aceita um governante por cidade (só da própria facção) e aplica os efeitos', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 7, difficulty: 'normal', rulers: ['akurgal', 'ukush'] });
    assert.equal(g.s.players[1].ruler, 'akurgal');
    assert.equal(g.s.players[2].ruler, 'ukush');
    for (const r of Object.keys(d.buildings.shrine.cost)) assert.equal(getCost(g, 1, 'building', 'shrine')[r], Math.round(d.buildings.shrine.cost[r] * 0.8), 'santuário ' + r);
    assert.equal(popCap(g, 2), popCap(g, 1) + 3);
    assert.equal(unitStat(g, 2, 'spearman', 'trainTime'), d.units.spearman.trainTime - 1);
    const g2 = createGame(d, 'free_procedural', { seed: 7, rulers: ['ukush', null] });   // Ukush não é de Lagash; nenhum para Umma
    assert.equal(g2.s.players[1].ruler, null);
    assert.equal(g2.s.players[2].ruler, null);
    const g3 = createGame(d, 'lagash_umma', { seed: 7 });   // a missão mantém os seus governantes
    assert.equal(g3.s.players[1].ruler, d.scenarios.lagash_umma.players[0].ruler || null);
  });
});

describe('Cargos: a IA nomeia', () => {
  it('normal × normal: aos 12 min os dois lados têm alguém num cargo', async () => {
    const g = await newGame({ aiBoth: true, difficulty: 'normal' });
    runTicks(g, 7200);
    for (const pid of [1, 2]) assert.ok(postsHeld(g, pid) >= 1, `jogador ${pid} sem cargo aos 12 min`);
  });

  it('a IA usa os cargos novos: o fácil nomeia o lavrador-chefe e o normal, o escriba-chefe', async () => {
    const easy = await newGame({ aiBoth: true, difficulty: 'easy' });
    runTicks(easy, 6000);   // 10 min
    for (const pid of [1, 2]) assert.ok(activePost(easy, pid, 'headFarmer'), `fácil ${pid} sem lavrador-chefe aos 10 min`);
    const normal = await newGame({ aiBoth: true, difficulty: 'normal' });
    runTicks(normal, 8400);   // 14 min
    assert.ok([1, 2].some((pid) => activePost(normal, pid, 'scribe')), 'normal sem escriba-chefe aos 14 min');
  });
});

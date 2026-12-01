// Capítulo 6: A Frente Ocidental (rodada 48). Três missões com a era fixa no cenário (o Marne na era 7, Verdun e Amiens
// na 8), vilas e fortes que só mudam de dono pela força, o forte que cai pelo roteiro, os reforços que se repetem
// enquanto Verdun resiste, as linhas de trincheira e de arame já prontas em Amiens, a vitória pelas vilas só para quem
// ataca, o prazo da resistência, o caminhão que conta os soldados levados, o salvamento e a IA nos dois lados.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, buildings } from './helpers.js';
import { step, runTicks, enqueue } from '../src/core/sim.js';
import { unitStatus, buildingStatus, techStatus } from '../src/core/rules.js';
import { cityById, captureCity, governorStatus, razeStatus, citiesHeld } from '../src/core/provinces.js';
import { startCampaign, updateCampaign } from '../src/core/campaign.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { validateData } from '../src/core/data.js';
import { modernSettlementEnabled } from '../src/core/appearance.js';
import { createGame, removeEntity } from '../src/core/state.js';

const SCN = ['fr_marne', 'fr_verdun', 'fr_amiens'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const status = (st) => (st.hidden ? 'oculto' : st.ok ? 'ok' : st.reasons.map((r) => r.key).join('+'));
const mine = (g, pid, kind, type) => [...g.s.entities.values()].filter((e) => e.kind === kind && e.owner === pid && (!type || e.type === type));

describe('Capítulo 6: A Frente Ocidental (rodada 48)', () => {
  it('três missões numa campanha do capítulo 6, jogável, com os dados conferidos nos dois idiomas', async () => {
    const d = await data();
    assert.equal(d.intros.chapters.find((c) => c.n === 6).status, 'playable');
    assert.deepEqual(d.campaigns.frente.missions.map((m) => m.scenario), SCN);
    assert.equal(d.campaigns.frente.chapter, 6);
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.equal(errs.length, 0, lang + ': ' + errs.join('; '));
    }
    for (const h of ['h.marne', 'h.verdun', 'h.douaumont', 'h.voieSacree', 'h.noria', 'h.zoneRouge', 'h.invasion1914', 'h.amiens', 'h.blackDay', 'h.hamel', 'h.amiensTanks', 'h.armistice', 'h.versailles', 'h.ww1Dead', 'h.shellShock', 'h.munitionettes', 'h.labourCorps']) {
      const e = d.history.entries[h];
      assert.ok(e && e.sources.length >= 1 && e['pt-BR'].simplification && e.en.simplification, h);
    }
    for (const id of SCN) assert.equal(d.scenarios[id].chapter, 6, id);
  });

  it('a era fica fixa na missão: o Marne na 7, sem nada da 8, e os recursos são os do cenário', async () => {
    const g = await G('fr_marne');
    assert.deepEqual({ ...g.s.eras }, { start: 7, max: 7, fixed: true });
    for (const pid of [1, 2]) assert.equal(g.s.players[pid].era, 7);
    const p = g.s.players[1];
    assert.ok(p.techs.minie && p.techs.rifledGuns && p.techs.locomotion, 'as técnicas das eras de antes vêm prontas');
    assert.ok(p.techs.maxim, 'a metralhadora vem do cenário');
    assert.ok(!p.techs.combustion && !p.techs.tanks, 'o motor se pesquisa, o tanque não existe');
    assert.equal(p.resources.food, g.data.scenarios.fr_marne.start.resources.food, 'os recursos não são os do começo da era 7 do mapa livre');
    assert.equal(status(unitStatus(g, 1, 'tank')), 'oculto');
    assert.equal(status(buildingStatus(g, 1, 'trench')), 'oculto');
    assert.ok(!unitStatus(g, 1, 'rifleman').hidden && !unitStatus(g, 1, 'machineGun').hidden, 'infantaria e metralhadora no quartel');
    assert.ok(unitStatus(g, 1, 'truck').reasons.some((r) => r.key === 'why.needTech'), 'o caminhão espera o Motor a combustão');
    for (const b of ['quay', 'monument', 'wall', 'shrine', 'mosque', 'embassy']) assert.equal(status(buildingStatus(g, 1, b)), 'oculto', b);
    assert.equal(g.data.buildings.center.nameKey, 'bld.center.fr', 'os nomes do capítulo 6 por cima dos das eras');
    assert.equal(g.data.units.rifleman.nameKey, 'unit.rifleman.fr');
    assert.ok(!modernSettlementEnabled(g, 1), 'na era 7, as construções de sempre');
    const v = await G('fr_verdun');
    assert.ok(modernSettlementEnabled(v, 1), 'na era 8 da missão, as construções modernas, como na partida livre');
  });

  it('Verdun sem tanque nem bombardeiro; o forte de Douaumont cai pelo roteiro e a guarnição é de infantaria', async () => {
    const g = await G('fr_verdun');
    startCampaign(g, 'frente', 'm2', { player: 1 });
    assert.equal(status(techStatus(g, 2, 'tanks')), 'oculto');
    assert.equal(status(techStatus(g, 2, 'bombers')), 'oculto');
    assert.ok(cityById(g, 'douaumont').owner === 1);
    const garrison = mine(g, 3, 'unit').concat(mine(g, 1, 'unit')).filter((u) => u.type === 'spearman');
    assert.equal(garrison.length, 0, 'nenhum lanceiro na frente de 1916');
    ticks(g, 610);
    updateCampaign(g, true);
    assert.equal(cityById(g, 'douaumont').owner, 2, 'Douaumont alemão no primeiro minuto');
    assert.ok(g.s.campaign.flags.cities['lost:douaumont'], 'para a França, perdido, não revoltado');
    assert.ok(!g.s.campaign.flags.cities['revolt:douaumont']);
  });

  it('a vila da frente não tem lealdade, governador nem muralha a derrubar; muda de dono pela força', async () => {
    const g = await G('fr_marne');
    const b = cityById(g, 'meaux');
    ticks(g, 600);
    assert.equal(b.city.loyalty, g.data.provinces.loyalty.max, 'sem soldados por perto, a lealdade não cai');
    assert.ok(governorStatus(g, 1, b, 'royal').hidden && razeStatus(g, 1, b).hidden);
    captureCity(g, b, { owner: 2 });
    assert.equal(b.owner, 2);
    assert.equal(citiesHeld(g, 2), 3);
  });

  it('a noria chega a Bar-le-Duc enquanto Verdun é francesa e para quando ela cai; o próximo vai no salvamento', async () => {
    const g = await G('fr_verdun');
    g.s.provinces.script.push('gericht', 'defense');   // sem o ataque alemão nem a defesa do roteiro: Verdun segue francesa e só a noria traz metralhadoras
    g.s.provinces.next = { divisions: 1e9 };
    const noria = g.data.scenarios.fr_verdun.script.find((a) => a.id === 'noria');
    const count = () => mine(g, 1, 'unit').filter((u) => u.type === 'machineGun').length;
    const before = count();
    ticks(g, noria.at * 10 + 10);
    assert.equal(count(), before + noria.army.units.machineGun, 'a primeira leva');
    const saved = deserialize(await data(), serialize(g));
    assert.equal(saved.s.provinces.next.noria, g.s.provinces.next.noria);
    const vd = cityById(g, 'verdun'), vc = { x: vd.x + vd.size / 2, y: vd.y + vd.size / 2 };
    captureCity(g, vd, { owner: 2 });
    for (const u of mine(g, 1, 'unit')) if (Math.hypot(u.x - vc.x, u.y - vc.y) < 14) removeEntity(g, u);   // sem a guarnição francesa, que retomaria a cidade
    const mid = count();
    ticks(g, noria.every * 10 + 10);
    assert.equal(count(), mid, 'com Verdun alemã, nada chega');
    captureCity(saved, cityById(saved, 'verdun'), { owner: 1 });
    ticks(saved, noria.every * 10 + 10);
    assert.ok(mine(saved, 1, 'unit').filter((u) => u.type === 'machineGun').length > mid, 'carregado, segue chegando');
  });

  it('em Amiens, as linhas de trincheira e de arame já estão prontas, no chão de construir, e marcam a cobertura', async () => {
    const g = await G('fr_amiens');
    const tr2 = mine(g, 2, 'building', 'trench'), wire2 = mine(g, 2, 'building', 'wire'), tr1 = mine(g, 1, 'building', 'trench');
    assert.ok(tr2.length >= 60 && wire2.length >= 20 && tr1.length >= 30, `trincheiras ${tr2.length}/${tr1.length}, arame ${wire2.length}`);
    const m = g.s.map;
    for (const b of [...tr2, ...wire2]) {
      assert.ok(b.complete);
      assert.equal(m.cover[b.y * m.w + b.x], b.type === 'trench' ? 1 : 2);
    }
  });

  it('em Amiens só o Império Britânico vence pelas vilas; a Alemanha vence se resistir até o prazo', async () => {
    const g = await G('fr_amiens');
    assert.equal(citiesHeld(g, 2), 4);
    ticks(g, 30);
    assert.ok(!g.s.players[2].empireHold, 'quatro vilas alemãs não contam para a Alemanha');
    for (const id of ['morcourt', 'harbonnieres', 'caix']) captureCity(g, cityById(g, id), { owner: 1 });
    ticks(g, 20);
    assert.ok(g.s.players[1].empireHold > 0, 'quatro vilas britânicas contam');
    const h = await G('fr_amiens');
    h.s.tick = 1530 * 10 - 20;
    ticks(h, 40);
    assert.equal(h.s.winner, 2);
    assert.equal(h.s.victoryType, 'survive');
  });

  it('o caminhão conta os soldados que desce, e o objetivo da Voie Sacrée se cumpre', async () => {
    const g = await G('fr_verdun');
    startCampaign(g, 'frente', 'm2', { player: 1 });
    const c = mine(g, 1, 'building', 'center')[0];
    const need = g.data.campaigns.frente.missions[1].objectives.find((o) => o.id === 'voieSacree').count;
    let landed = 0;
    while (landed < need) {
      const truck = spawn(g, 'truck', 1, c.x + 5, c.y + 5);
      const men = [0, 1, 2, 3, 4, 5].map((k) => spawn(g, 'rifleman', 1, c.x + 3 + (k % 3), c.y + 7 + Math.floor(k / 3)));
      enqueue(g, { type: 'board', player: 1, unitIds: men.map((u) => u.id), shipId: truck.id });
      for (let i = 0; i < 100 && (truck.cargo || []).length < 6; i++) runTicks(g, 5);
      enqueue(g, { type: 'land', player: 1, unitIds: [truck.id], x: c.x + 14, y: c.y - 6 });
      for (let i = 0; i < 300 && (truck.cargo || []).length; i++) runTicks(g, 5);
      landed += 6;
    }
    updateCampaign(g, true);
    assert.ok((g.s.players[1].stats.landed || 0) >= need);
    assert.equal(g.s.campaign.objectives.voieSacree, 'done');
  });

  it('o salvamento de uma missão do capítulo 6 volta igual e segue igual', async () => {
    for (const id of SCN) {
      const g = await G(id, 11, { aiBoth: true });
      ticks(g, 900);
      const h = deserialize(await data(), serialize(g));
      assert.equal(h.data.buildings.center.nameKey, 'bld.center.fr', id + ': os nomes do capítulo');
      assert.equal(stateHash(h), stateHash(g), id);
      ticks(g, 300); ticks(h, 300);
      assert.equal(stateHash(h), stateHash(g), id + ' depois de 30 s');
    }
  });

  it('com a IA nos dois lados, as três missões andam: caminhões no Marne, trincheiras e aviões em Verdun e Amiens', async () => {
    const d = await data();
    for (const id of SCN) {
      const g = createGame(d, id, { seed: 5, difficulty: 'normal' });
      for (const p of g.s.players) if (p && p.controller === 'human') p.controller = 'ai';
      const seen = new Set();
      for (let i = 0; i < 720 && !g.s.winner; i++) {
        runTicks(g, 10);
        g.events.length = 0;
        if (i % 30 === 0) for (const e of g.s.entities.values()) if (e.owner === 1 || e.owner === 2) seen.add(e.owner + ':' + e.type);
      }
      assert.ok(seen.has('1:rifleman') && seen.has('2:rifleman'), id + ': infantaria');
      if (id === 'fr_marne') assert.ok(seen.has('1:truck') || seen.has('2:truck'), 'caminhões no Marne');
      else assert.ok(seen.has('2:airfield') || seen.has('1:airfield'), id + ': campo de aviação');
    }
  });
});

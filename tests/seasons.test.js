// Estações e cheia anual (core/seasons.js): fases do ano pelo relógio, rendimento dos
// campos por estação, vaus fechados na cheia, campos alagados e sal, IA, salvamento,
// eventos da campanha e dados.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, spawn, place } from './helpers.js';
import { step, runTicks } from '../src/core/sim.js';
import { TERRAIN, SALT_RATE } from '../src/core/constants.js';
import { findPath, isPassable } from '../src/core/pathfinding.js';
import { farmYield } from '../src/core/rules.js';
import { seasonAt, phaseLengths, seasonsOn, updateSeasons, farmFlooded, farmSeasonMult, floodBlockUntil, farmRiverDist, yearClimate, announceIndex, saltSeasonMult, leachRate, floodSoon } from '../src/core/seasons.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { startCampaign, updateCampaign } from '../src/core/campaign.js';
import { validateData } from '../src/core/data.js';
import { findSpot } from '../src/ai/ai.js';
import { center, createGame } from '../src/core/state.js';
import { dataForChapter } from '../src/core/chapters.js';
import { farmSeasonState, seasonTileBonus } from '../src/core/seasons.js';
import { exploreAll } from './helpers.js';
import { updateFog } from '../src/core/systems.js';
import { DIFFICULTY } from '../src/ai/ai.js';
import { marketPrices, exchangeAmount, placementStatus, farmFertility } from '../src/core/rules.js';
import { routeStatus, tripTime, boatOf } from '../src/core/trade.js';
import { droughtStreak, droughtFoodPrice, droughtBoatMult, boatsAground, currentSeason } from '../src/core/seasons.js';

// Leva a partida ao começo de um instante (segundos) sem simular: ajusta o relógio e avalia a estação.
function jumpTo(g, seconds) { g.s.tick = Math.round(seconds * 10); updateSeasons(g); g.events.length = 0; }

// Segundo em que a fase `id` começa no ano `year`.
function phaseStart(def, id, year = 1) {
  const lens = phaseLengths(def);
  let acc = 0;
  for (let i = 0; i < def.phases.length; i++) { if (def.phases[i].id === id) return (year - 1) * def.yearSeconds + acc; acc += lens[i]; }
  return null;
}

// Canto de um campo 2×2 só em planície livre cuja menor distância à água satisfaz pred.
function farmSpot(g, pred) {
  const m = g.s.map;
  for (let y = 2; y < m.h - 4; y++) for (let x = 2; x < m.w - 4; x++) {
    let ok = true, minD = Infinity;
    for (let ty = y; ty < y + 2 && ok; ty++) for (let tx = x; tx < x + 2; tx++) {
      const i = ty * m.w + tx;
      if (m.terrain[i] !== TERRAIN.PLAIN || m.occ[i]) { ok = false; break; }
      minD = Math.min(minD, m.dist[i]);
    }
    if (ok && pred(minD, x, y)) return { x, y };
  }
  return null;
}

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

describe('Estações e cheia anual', () => {
  it('não anuncia fechamento em ano seco e avisa antes de uma cheia grande', async () => {
    const g=await newGame();
    g.data={...g.data,scenarios:{...g.data.scenarios,[g.s.scenarioId]:{...g.data.scenarios[g.s.scenarioId],climate:['normal','dry','wet']}}};
    jumpTo(g,599.9);g.s.tick=6000;updateSeasons(g);
    assert.equal(floodSoon(g),false);assert.equal(g.events.filter(e=>e.key==='msg.floodSoon').length,0);
    jumpTo(g,1019.9);g.s.tick=10200;updateSeasons(g);
    assert.equal(floodSoon(g),true);assert.equal(g.events.filter(e=>e.key==='msg.floodSoon').length,g.s.players.length-1);
  });
  it('avisa 30s antes da cheia uma vez por jogador e ano, inclusive após carregar', async () => {
    const g = await newGame();
    g.data = { ...g.data, scenarios: { ...g.data.scenarios, [g.s.scenarioId]: { ...g.data.scenarios[g.s.scenarioId], climate: ['normal','normal'] } } };
    jumpTo(g, 179.9); assert.equal(floodSoon(g), false);
    g.s.tick = 1800; updateSeasons(g);
    assert.equal(floodSoon(g), true);
    assert.equal(g.events.filter(e => e.key === 'msg.floodSoon').length, g.s.players.length - 1);
    g.events.length = 0; updateSeasons(g);
    assert.equal(g.events.filter(e => e.key === 'msg.floodSoon').length, 0);
    const restored = deserialize(g.data, serialize(g));
    updateSeasons(restored);
    assert.equal(restored.events.filter(e => e.key === 'msg.floodSoon').length, 0);
    jumpTo(g, 420 + 179.9); g.s.tick = 6000; updateSeasons(g);
    assert.equal(g.events.filter(e => e.key === 'msg.floodSoon').length, g.s.players.length - 1);
    jumpTo(g, 630); assert.equal(floodSoon(g), false);
  });
  it('tutorial e demonstrações não recebem alertas de cheia', async () => {
    const g = await newGame({ scenario: 'tutorial' });
    g.s.tick = 1800; updateSeasons(g); assert.equal(floodSoon(g), false);
    assert.equal(g.events.filter(e => e.key === 'msg.floodSoon').length, 0);
    const demo = await newGame(); demo.s.valley = true; demo.s.tick = 1800;
    updateSeasons(demo); assert.equal(floodSoon(demo), false);
  });
  it('o ano tem quatro fases em ordem fixa que somam 7 min; a fase vem do relógio e a virada avisa os dois lados', async () => {
    const d = await data(), def = d.seasons;
    assert.deepEqual(phaseLengths(def), [84, 126, 84, 126]);
    assert.equal(seasonAt(def, 0).phase.id, 'sowing');
    assert.equal(seasonAt(def, 0).year, 1);
    assert.equal(seasonAt(def, 84).phase.id, 'winter');
    assert.equal(seasonAt(def, 100).left, 110);
    assert.equal(seasonAt(def, 210).phase.id, 'flood');
    assert.equal(seasonAt(def, 293.9).phase.id, 'flood');
    assert.equal(seasonAt(def, 294).phase.id, 'summer');
    assert.equal(seasonAt(def, 420).phase.id, 'sowing');
    assert.equal(seasonAt(def, 420).year, 2);
    const g = await newGame();
    assert.equal(g.s.season, null, 'antes do primeiro tick não há fase');
    step(g);
    assert.equal(g.s.season.id, 'sowing');
    assert.ok(!g.events.some((e) => e.type === 'notify' && e.key.startsWith('msg.season.')), 'o começo da partida não avisa');
    g.s.tick = 2099; step(g); g.events.length = 0; step(g);
    const warned = g.events.filter((e) => e.type === 'notify' && e.key === 'msg.season.flood').map((e) => e.player);
    assert.deepEqual(warned, [1, 2]);
    assert.ok(g.events.some((e) => e.type === 'season' && e.id === 'flood' && e.year === 1));
    assert.equal(g.s.season.id, 'flood');
  });

  it('o campo rende pela estação: 85% na semeadura, +30% na colheita, menos no verão longe da água, cheio junto à água', async () => {
    const g = await newGame(), d = await data(), def = d.seasons;
    const far = farmSpot(g, (dd) => dd >= 5), close = farmSpot(g, (dd) => dd <= 1);
    assert.ok(far && close, 'há lugar para um campo longe e um junto à água');
    const fFar = place(g, 'farm', 1, far.x, far.y), fNear = place(g, 'farm', 1, close.x, close.y);
    assert.ok(farmRiverDist(g.s.map, fNear) <= 1 && farmRiverDist(g.s.map, fFar) >= 5);
    const at = (id, b) => { jumpTo(g, phaseStart(def, id)); return farmYield(g, b); };
    const wFar = at('winter', fFar), wNear = at('winter', fNear);
    assert.ok(wFar > 0 && wNear > 0);
    assert.ok(near(at('sowing', fFar) / wFar, 0.85), 'semeadura');
    assert.ok(near(at('flood', fFar) / wFar, 1.3), 'colheita na cheia, longe do rio');
    assert.ok(near(at('summer', fFar) / wFar, def.dry.farMult), 'verão longe da água');
    assert.ok(near(at('summer', fNear) / wNear, 1.0), 'verão junto à água');
    assert.equal(at('flood', fNear), 0, 'à beira do rio, o campo alaga na cheia');
    assert.ok(farmFlooded(g, fNear) && !farmFlooded(g, fFar));
    g.s.players[1].techs.dikes = true;
    assert.ok(!farmFlooded(g, fNear) && near(farmYield(g, fNear) / wNear, 1.3), 'com Diques o campo à beira do rio colhe');
    assert.equal(farmSeasonMult(g, fNear), 1.3);
    delete g.s.players[1].techs.dikes;
    // Canais maiores: no verão a água rega mais longe (alcance +2)
    const mid = farmSpot(g, (dd) => dd === 3);
    if (mid) {
      const fMid = place(g, 'farm', 1, mid.x, mid.y);
      jumpTo(g, phaseStart(def, 'summer'));
      const before = farmSeasonMult(g, fMid, 0);
      assert.equal(before, def.dry.nearMult);
      assert.equal(farmSeasonMult(g, fMid, 2), 1.0, 'com alcance +2 o campo a 3 tiles rende cheio');
    }
  });

  it('a cheia fecha os vaus: sem caminho entre as cidades, quem estava no vau sai para a margem; a água baixa e o caminho volta', async () => {
    const g = await newGame(), d = await data(), def = d.seasons;
    const m = g.s.map, [a, b] = m.starts;
    const goal = { x0: b.x - 1, y0: b.y - 1, x1: b.x + 1, y1: b.y + 1, touch: true };
    const fi = m.terrain.findIndex((t) => t === TERRAIN.FORD), fx = fi % m.w, fy = Math.floor(fi / m.w);
    const u = spawn(g, 'spearman', 1, fx + 0.5, fy + 0.5);
    const v0 = m.version;
    jumpTo(g, phaseStart(def, 'flood'));
    assert.ok(m.flood && !isPassable(m, fx, fy), 'vau fechado na cheia');
    assert.ok(m.version > v0, 'o mapa muda de versão (desenho refeito)');
    const p = findPath(m, a.x + 2, a.y + 2, goal, 20000);
    assert.ok(p === null || p.partial, 'na cheia não há caminho completo entre as cidades');
    const ti = Math.floor(u.y) * m.w + Math.floor(u.x);
    assert.notEqual(m.terrain[ti], TERRAIN.FORD, 'a unidade saiu do vau');
    assert.ok(isPassable(m, Math.floor(u.x), Math.floor(u.y)), 'e está em terra livre');
    jumpTo(g, phaseStart(def, 'summer'));
    assert.ok(!m.flood && isPassable(m, fx, fy), 'vau aberto de novo');
    const p2 = findPath(m, a.x + 2, a.y + 2, goal, 20000);
    assert.ok(p2 && !p2.partial, 'o caminho entre as cidades volta');
    assert.equal(floodBlockUntil(g, 30), null);
    jumpTo(g, phaseStart(def, 'flood') - 20);
    assert.equal(floodBlockUntil(g, 30), phaseStart(def, 'summer'), 'cheia a 20 s: bloqueia até a água baixar');
    assert.equal(floodBlockUntil(g, 10), null, 'com 10 s de margem ainda dá tempo de atravessar');
  });

  it('a cheia lava o sal do campo alagado; no verão o sal acumula 1,5× mais depressa', async () => {
    const g = await newGame(), d = await data(), def = d.seasons;
    const p = g.s.players[1];
    p.techs.irrigation = true;
    const close = farmSpot(g, (dd) => dd <= 1), far = farmSpot(g, (dd) => dd >= 5);
    const fNear = place(g, 'farm', 1, close.x, close.y), fFar = place(g, 'farm', 1, far.x, far.y);
    fNear.salt = 0.8;
    jumpTo(g, phaseStart(def, 'flood'));
    runTicks(g, 100);
    assert.ok(near(fNear.salt, 0.8 - def.flood.leach * 10, 1e-6), `sal lavado: ${fNear.salt}`);
    // trabalhador dentro do campo longe da água: o sal acumula enquanto ele colhe
    const w = spawn(g, 'worker', 1, far.x + 1, far.y + 1);
    w.order = { type: 'gather', target: fFar.id, res: 'food' };
    const gain = (phaseId) => { fFar.salt = 0; jumpTo(g, phaseStart(def, phaseId)); runTicks(g, 100); return fFar.salt; };
    const winter = gain('winter'), summer = gain('summer');
    assert.ok(near(winter, SALT_RATE * 10, 1e-6), `inverno: ${winter}`);
    assert.ok(near(summer / winter, def.dry.saltMult, 1e-6), `verão/inverno: ${summer / winter}`);
  });

  it('o tutorial não tem estações: nenhuma fase, vaus abertos e rendimento constante', async () => {
    const g = await newGame({ scenario: 'tutorial' });
    assert.ok(!seasonsOn(g));
    step(g);
    assert.equal(g.s.season, null);
    const far = farmSpot(g, (dd) => dd >= 5);
    const f = place(g, 'farm', 1, far.x, far.y);
    const y0 = farmYield(g, f);
    jumpTo(g, 250);
    assert.equal(g.s.season, null);
    assert.ok(!g.s.map.flood);
    assert.equal(farmYield(g, f), y0);
    const fi = g.s.map.terrain.findIndex((t) => t === TERRAIN.FORD);
    assert.ok(isPassable(g.s.map, fi % g.s.map.w, Math.floor(fi / g.s.map.w)));
  });

  it('IA: tira o trabalhador do campo alagado e só manda a onda quando a água baixa', async () => {
    const g = await newGame({ seed: 2450 }), d = await data(), def = d.seasons;
    g.s.players[2].controller = 'ai';   // normal
    const home = buildings(g, 2, 'center')[0];
    const spot = farmSpot(g, (dd, x, y) => dd <= 1 && Math.hypot(x - home.x, y - home.y) < 14);
    assert.ok(spot, 'há água perto da cidade da IA (o canal do mapa)');
    const farm = place(g, 'farm', 2, spot.x, spot.y);
    const w = spawn(g, 'worker', 2, spot.x + 1, spot.y + 1);
    w.order = { type: 'gather', target: farm.id, res: 'food' };
    for (let k = 0; k < 6; k++) spawn(g, 'spearman', 2, home.x + 5 + (k % 3) * 0.6, home.y + 5 + Math.floor(k / 3) * 0.6);
    g.s.ai = { 2: { nextAttack: 0, wave: 0, lastBuild: -999, defending: false } };
    jumpTo(g, phaseStart(def, 'flood'));
    assert.ok(farmFlooded(g, farm));
    runTicks(g, 11);
    assert.ok(!w.order || w.order.target !== farm.id, `o trabalhador deixou o campo alagado: ${JSON.stringify(w.order)}`);
    const M = g.s.ai[2];
    assert.equal(M.wave, 0, 'nenhuma onda sai com os vaus fechados');
    assert.ok(M.nextAttack >= phaseStart(def, 'summer'), `a onda espera a água baixar: ${M.nextAttack}`);
    jumpTo(g, phaseStart(def, 'summer'));
    M.nextAttack = 0;
    runTicks(g, 11);
    assert.equal(M.wave, 1, 'com a água baixa a onda sai');
  });

  it('salvamento: fase, vaus fechados e distância ao rio voltam iguais e a partida segue determinista; arquivo antigo carrega', async () => {
    const d = await data();
    const g = await newGame({ aiBoth: true });
    runTicks(g, 2150);
    assert.ok(g.s.map.flood && g.s.season && g.s.season.id === 'flood');
    const json = serialize(g);
    const g2 = deserialize(d, json);
    assert.ok(g2.s.map.flood, 'cheia em vigor depois de carregar');
    assert.deepEqual(g2.s.season, g.s.season);
    assert.equal(Array.from(g2.s.map.riverDist).join(','), Array.from(g.s.map.riverDist).join(','));
    runTicks(g, 300); runTicks(g2, 300);
    assert.equal(stateHash(g2), stateHash(g), 'carregar e continuar dá a mesma simulação');
    // Ano 2 (seco na missão 1): o clima volta igual do arquivo e a partida segue determinista.
    runTicks(g, 3000);
    assert.equal(g.s.season.year, 2);
    assert.equal(g.s.season.climate, 'dry');
    assert.ok(!g.s.map.flood);
    const g4 = deserialize(d, serialize(g));
    assert.equal(g4.s.season.climate, 'dry');
    runTicks(g, 300); runTicks(g4, 300);
    assert.equal(stateHash(g4), stateHash(g), 'o ano seco também sobrevive ao salvamento');
    // Versão 4 (sem estações): a fase vem do relógio no primeiro tick; o rio de origem é a água de agora.
    const old = JSON.parse(json);
    delete old.season; delete old.map.riverDist; old.version = 4;
    const g3 = deserialize(d, old);
    assert.equal(g3.s.season, null);
    assert.equal(g3.s.map.riverDist.length, g3.s.map.w * g3.s.map.h);
    step(g3);
    assert.ok(g3.s.season && g3.s.season.id === 'flood' && g3.s.map.flood);
  });

  it('campanha: o evento da cheia dispara na primeira cheia, e só nela', async () => {
    const g = await newGame(), d = await data(), def = d.seasons;
    startCampaign(g, 'first_cities', 'm1');
    jumpTo(g, phaseStart(def, 'winter'));
    updateCampaign(g, true);
    assert.ok(!g.s.campaign.fired.includes('flood'));
    jumpTo(g, phaseStart(def, 'flood'));
    updateCampaign(g, true);
    assert.ok(g.s.campaign.fired.includes('flood'));
    assert.ok(g.events.some((e) => e.type === 'campaignEvent' && e.id === 'flood'));
    const m3 = d.campaigns.first_cities.missions[2];
    assert.ok(m3.events.some((e) => e.trigger.type === 'season' && e.trigger.year === 2), 'a missão 3 tem evento do segundo ano');
  });

  it('clima por ano: a missão fixa a sequência, o modo livre sorteia pela semente e o primeiro ano é sempre comum', async () => {
    const g = await newGame(), d = await data(), def = d.seasons;
    assert.deepEqual([1, 2, 3, 4].map((y) => yearClimate(g, y)), ['normal', 'dry', 'normal', 'wet']);
    const f1 = await newGame({ scenario: 'free_procedural', seed: 31337 }), f2 = await newGame({ scenario: 'free_procedural', seed: 31337 });
    assert.equal(yearClimate(f1, 1), 'normal', 'o primeiro ano é sempre comum');
    const seq = (gg) => [2, 3, 4, 5, 6, 7, 8].map((y) => yearClimate(gg, y));
    assert.deepEqual(seq(f1), seq(f2), 'mesma semente, mesmo clima');
    const kinds = new Set(), count = { normal: 0, wet: 0, dry: 0 };
    let same = 0;
    for (let s = 1; s <= 200; s++) {
      const gg = { data: d, s: { scenarioId: 'free_procedural', seed: s } };
      const y2 = yearClimate(gg, 2), y3 = yearClimate(gg, 3);
      kinds.add(y2); count[y2]++;
      if (y2 === y3) same++;
    }
    assert.ok(kinds.has('normal') && kinds.has('wet') && kinds.has('dry'), `os três climas aparecem no sorteio: ${[...kinds]}`);
    assert.ok(count.normal > 60 && count.wet > 25 && count.dry > 25, `chances próximas de 50/25/25 em 200 sementes: ${JSON.stringify(count)}`);
    assert.ok(same < 125, `anos vizinhos não repetem o clima mais que o acaso (≈88 de 200, já contando a seca que puxa seca): ${same}`);
    assert.deepEqual(phaseLengths(def, 'dry'), [84, 126, 42, 168]);
    assert.deepEqual(phaseLengths(def, 'wet'), [84, 126, 126, 84]);
    assert.equal(announceIndex(def), 1, 'o inverno anuncia');
  });

  it('ano seco: cheia curta sem fechar vaus nem alagar, colheita magra, verão longo e duro; cheia grande: mais longa, alaga a 2 tiles e colhe mais', async () => {
    const g = await newGame(), d = await data(), def = d.seasons, Y = def.yearSeconds;   // missão 1: ano 2 seco, ano 4 de cheia grande
    const m = g.s.map;
    const close = farmSpot(g, (dd) => dd <= 1), two = farmSpot(g, (dd) => dd === 2), far = farmSpot(g, (dd) => dd >= 5);
    assert.ok(close && two && far, 'há campos junto à água, a 2 tiles e longe');
    const fNear = place(g, 'farm', 1, close.x, close.y), fTwo = place(g, 'farm', 1, two.x, two.y), fFar = place(g, 'farm', 1, far.x, far.y);
    const fi = m.terrain.findIndex((t) => t === TERRAIN.FORD), fx = fi % m.w, fy = Math.floor(fi / m.w);
    const climateOf = (y) => yearClimate(g, y);
    jumpTo(g, phaseStart(def, 'winter'));
    const wNear = farmYield(g, fNear), wTwo = farmYield(g, fTwo), wFar = farmYield(g, fFar);
    // ano 2, seco: a cheia começa aos 210 s do ano e dura 42 s
    jumpTo(g, Y + 211);
    assert.equal(g.s.season.id, 'flood');
    assert.equal(g.s.season.climate, 'dry');
    assert.ok(!m.flood && isPassable(m, fx, fy), 'no ano seco os vaus ficam abertos');
    assert.ok(!farmFlooded(g, fNear), 'nada alaga');
    assert.ok(near(farmYield(g, fNear) / wNear, 1.0), 'colheita magra: sem bônus');
    assert.equal(floodBlockUntil(g, 30), null, 'a IA não espera cheia nenhuma');
    jumpTo(g, Y + 253);   // verão do ano seco: 168 s
    assert.equal(g.s.season.id, 'summer');
    assert.ok(near(farmYield(g, fFar) / wFar, 0.5), 'longe da água: metade');
    assert.ok(near(farmYield(g, fTwo) / wTwo, 0.7), 'a 2 tiles: 70%');
    assert.equal(saltSeasonMult(g), 2, 'o sal acumula o dobro');
    assert.equal(seasonAt(def, Y + 253, climateOf).left, 167);
    // ano 4, cheia grande: 126 s de cheia a partir dos 210 s do ano, alaga a 2 tiles, colheita +40%
    jumpTo(g, 3 * Y + 211);
    assert.equal(g.s.season.climate, 'wet');
    assert.ok(m.flood && !isPassable(m, fx, fy), 'vaus fechados');
    assert.ok(farmFlooded(g, fNear) && farmFlooded(g, fTwo) && !farmFlooded(g, fFar), 'a cheia grande alaga a 2 tiles do rio');
    assert.ok(near(farmYield(g, fFar) / wFar, 1.4), 'limo: +40% nos campos poupados');
    assert.equal(leachRate(g), 0.03, 'lava mais sal');
    assert.equal(floodBlockUntil(g, 0), 3 * Y + 336, 'a onda espera até o fim da cheia longa');
    jumpTo(g, 3 * Y + 337);
    assert.equal(g.s.season.id, 'summer');
    assert.equal(seasonAt(def, 3 * Y + 337, climateOf).left, 83, 'verão curto');
  });

  it('o inverno anuncia o clima aos dois lados, o evento da missão dispara e a IA abre canais no ano seco antes da sua hora', async () => {
    const d = await data(), def = d.seasons, Y = def.yearSeconds;
    const g = await newGame();
    g.s.tick = (Y + 84) * 10 - 1; step(g); g.events.length = 0; step(g);
    assert.deepEqual(g.events.filter((e) => e.type === 'notify' && e.key === 'msg.climate.dry').map((e) => e.player), [1, 2]);
    const gc = await newGame();
    startCampaign(gc, 'first_cities', 'm1');
    jumpTo(gc, Y + 10); updateCampaign(gc, true);
    assert.ok(!gc.s.campaign.fired.includes('dryYear'), 'na semeadura ninguém sabe ainda');
    jumpTo(gc, Y + 90); updateCampaign(gc, true);
    assert.ok(gc.s.campaign.fired.includes('dryYear'), 'no inverno do ano seco o evento sai');
    // IA normal com celeiro, quartel e um campo longe da água: no ano seco escava aos 8,5 min
    // (antes dos seus 10 min); no ano comum, não.
    const dig = async (scenario) => {
      const gg = await newGame({ scenario, seed: scenario === 'lagash_umma' ? 2450 : 2350 });
      gg.s.players[2].controller = 'ai';
      const p = gg.s.players[2];
      p.resources.wood = 300; p.resources.clay = 150; p.resources.food = 300;
      const home = buildings(gg, 2, 'center')[0], hc = center(home);
      for (const type of ['granary', 'barracks']) { const sp = findSpot(gg, 2, type, hc, 3, 10); assert.ok(sp, 'lugar para ' + type); place(gg, type, 2, sp.x, sp.y, true); }
      const far = farmSpot(gg, (dd, x, y) => dd >= 4 && dd <= 8 && Math.hypot(x - hc.x, y - hc.y) < 12 && gg.s.players[2].explored[y * gg.s.map.w + x]);
      assert.ok(far, 'campo longe da água perto da cidade');
      place(gg, 'farm', 2, far.x, far.y, true);
      jumpTo(gg, Y + 90);
      runTicks(gg, 12);
      return buildings(gg, 2, 'canal').length;
    };
    assert.ok((await dig('lagash_umma')) > 0, 'ano 2 seco: canal começado no inverno');
    assert.equal(await dig('lu_canal'), 0, 'ano 2 de cheia grande: nenhum canal antes dos 10 min');
  });

  it('dados: fases somam o ano, uma só cheia, cenário do tutorial sem estações, e a validação acusa erros', async () => {
    const d = await data();
    const def = d.seasons;
    assert.ok(Math.abs(def.phases.reduce((a, p) => a + p.share, 0) - 1) < 1e-9);
    assert.equal(def.phases.filter((p) => p.flood).length, 1);
    assert.equal(d.scenarios.tutorial.seasons, false);
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.seasons.phases[0].flood = true;
    assert.ok(validateData(bad).some((e) => e.includes('cheia')), 'duas cheias são erro');
    const bad2 = JSON.parse(JSON.stringify(d));
    bad2.campaigns.tutorial.missions[0].events.push({ id: 'x', trigger: { type: 'season', phase: 'flood' }, titleKey: 'ev.flood.title', textKey: 'ev.flood.text' });
    assert.ok(validateData(bad2).some((e) => e.includes('sem estações')), 'evento de estação no tutorial é erro');
    const bad3 = JSON.parse(JSON.stringify(d));
    bad3.seasons.climate.odds.dry = 0.5;
    assert.ok(validateData(bad3).some((e) => e.includes('chances')), 'chances que não somam 1 são erro');
    const bad4 = JSON.parse(JSON.stringify(d));
    bad4.scenarios.lagash_umma.climate = ['dry', 'normal'];
    assert.ok(validateData(bad4).some((e) => e.includes('primeiro ano')), 'missão que não começa no clima comum é erro');
    const bad5 = JSON.parse(JSON.stringify(d));
    bad5.seasons.climate.kinds.wet.shares = { flood: 0.5 };
    assert.ok(validateData(bad5).some((e) => e.includes('frações do clima')), 'frações de um clima que não fecham o ano são erro');
  });
});

// Secas seguidas (rodada 10): lista de clima trocada numa cópia dos dados, para as outras
// partidas seguirem iguais. Anos 2, 3 e 4 secos; o ano 5 é de cheia grande.
describe('Secas seguidas', () => {
  const L = ['normal', 'dry', 'dry', 'dry', 'wet'];

  async function droughtGame(list = L, ai = 0) {
    const d = JSON.parse(JSON.stringify(await data()));
    d.scenarios.lagash_umma.climate = list;
    const g = createGame(d, 'lagash_umma', { seed: 2450, difficulty: 'normal' });
    for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = i === ai ? 'ai' : 'none';
    updateFog(g);
    return g;
  }

  it('um ano seco puxa outro no modo livre, com teto de três anos, e a sequência só depende da semente', async () => {
    const d = await data(), max = d.seasons.climate.drought.steps.length + 1;
    assert.equal(max, 3, 'dois passos além do primeiro ano seco');
    let afterDry = 0, dryAfterDry = 0, afterOther = 0, dryAfterOther = 0, longest = 0, afterCap = 0;
    for (let s = 1; s <= 800; s++) {
      const gg = { data: d, s: { scenarioId: 'free_procedural', seed: s } };
      let run = 0;
      for (let y = 2; y <= 12; y++) {
        const before = run, cur = yearClimate(gg, y);
        if (before >= max) { afterCap++; assert.notEqual(cur, 'dry', 'depois do teto não vem outro ano seco'); }
        else if (before > 0) { afterDry++; if (cur === 'dry') dryAfterDry++; }
        else { afterOther++; if (cur === 'dry') dryAfterOther++; }
        run = cur === 'dry' ? run + 1 : 0;
        longest = Math.max(longest, run);
        assert.equal(droughtStreak(gg, y), run, `semente ${s}, ano ${y}`);
      }
    }
    assert.equal(longest, max, 'a sequência chega ao teto e não passa dele');
    assert.ok(afterCap > 0, 'o teto foi testado');
    const pa = dryAfterDry / afterDry, po = dryAfterOther / afterOther;
    assert.ok(pa > 0.44 && pa < 0.56, `seca depois de seca perto de 50%: ${pa}`);
    assert.ok(po > 0.2 && po < 0.3, `seca depois de outro ano perto de 25%: ${po}`);
    // A ordem da consulta não muda o resultado (cada ano depende do anterior).
    const a = { data: d, s: { scenarioId: 'free_procedural', seed: 77 } }, b = { data: d, s: { scenarioId: 'free_procedural', seed: 77 } };
    const years = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.deepEqual(years.map((y) => yearClimate(a, y)), [...years].reverse().map((y) => yearClimate(b, y)).reverse());
    // A lista da missão manda: anos secos alternados não formam sequência.
    const g = await droughtGame(['normal', 'dry', 'normal', 'dry']);
    assert.deepEqual([1, 2, 3, 4].map((y) => droughtStreak(g, y)), [0, 1, 0, 1]);
    const g2 = await droughtGame();
    assert.deepEqual([1, 2, 3, 4, 5].map((y) => droughtStreak(g2, y)), [0, 1, 2, 3, 0]);
  });

  it('segundo e terceiro ano: colheita menor, verão mais duro, mais sal e ofícios piores; junto à água ainda é o melhor lugar', async () => {
    const g = await droughtGame(), def = g.data.seasons, Y = def.yearSeconds;
    const close = farmSpot(g, (dd) => dd <= 1), two = farmSpot(g, (dd) => dd === 2), far = farmSpot(g, (dd) => dd >= 5);
    assert.ok(close && two && far, 'há campos junto à água, a 2 tiles e longe');
    const farms = [place(g, 'farm', 1, close.x, close.y), place(g, 'farm', 1, two.x, two.y), place(g, 'farm', 1, far.x, far.y)];
    const pen = place(g, 'pasture', 1, 30, 30), fish = place(g, 'fishery', 1, 33, 33);
    jumpTo(g, phaseStart(def, 'winter'));
    const base = farms.map((f) => farmYield(g, f));
    const check = (want, what) => farms.forEach((f, i) => assert.ok(near(farmYield(g, f) / base[i], want[i], 1e-6), `${what}, campo ${i}: ${farmYield(g, f) / base[i]} em vez de ${want[i]}`));
    jumpTo(g, Y + 253);
    assert.equal(g.s.season.streak, 1);
    check([1, 0.7, 0.5], 'primeiro ano seco, como sempre foi');
    assert.equal(saltSeasonMult(g), 2);
    const pen1 = farmSeasonMult(g, pen), fish1 = farmSeasonMult(g, fish);
    jumpTo(g, 2 * Y + 211);
    assert.equal(g.s.season.id, 'flood');
    assert.equal(g.s.season.streak, 2);
    check([0.85, 0.85, 0.85], 'colheita do segundo ano');
    jumpTo(g, 2 * Y + 253);
    check([0.9, 0.6, 0.4], 'verão do segundo ano');
    assert.equal(saltSeasonMult(g), 2.5);
    assert.ok(near(farmSeasonMult(g, pen), pen1 * 0.9) && near(farmSeasonMult(g, fish), fish1 * 0.9), 'ofícios a 90%');
    assert.equal(seasonAt(def, 2 * Y + 253, (y) => yearClimate(g, y)).left, 167, 'o calendário é o do ano seco');
    jumpTo(g, 3 * Y + 211);
    check([0.7, 0.7, 0.7], 'colheita do terceiro ano');
    jumpTo(g, 3 * Y + 253);
    check([0.75, 0.5, 0.3], 'verão do terceiro ano');
    assert.equal(saltSeasonMult(g), 3);
    assert.ok(near(farmSeasonMult(g, pen), pen1 * 0.8) && near(farmSeasonMult(g, fish), fish1 * 0.8), 'ofícios a 80%');
    // A semeadura de um segundo ano seco ainda não entrega o clima: o ofício rende como sempre.
    jumpTo(g, 10); const sow = farmSeasonMult(g, pen);
    jumpTo(g, 2 * Y + 10);
    assert.equal(g.s.season.streak, 2);
    assert.ok(near(farmSeasonMult(g, pen), sow), 'antes do anúncio nada muda');
    // Acabou a seca: cheia grande, e o nome do clima volta a ser o dela.
    jumpTo(g, 4 * Y + 90);
    assert.equal(g.s.season.climate, 'wet');
    assert.equal(g.s.season.streak, 0);
    assert.equal(currentSeason(g).kind.nameKey, 'climate.wet');
    jumpTo(g, 2 * Y + 90);
    assert.equal(currentSeason(g).kind.nameKey, 'climate.drought2');
    jumpTo(g, 3 * Y + 90);
    assert.equal(currentSeason(g).kind.nameKey, 'climate.drought3');
  });

  it('alimento mais caro e barcos lentos depois do anúncio; no terceiro ano nenhum barco parte, a caravana segue e tudo volta com a chuva', async () => {
    const g = await droughtGame(), def = g.data.seasons, Y = def.yearSeconds, p = g.s.players[1];
    exploreAll(g, 1);
    let spot = null;
    for (let y = 40; y < 70 && !spot; y++) for (let x = 40; x < 70 && !spot; x++) if (placementStatus(g, 1, 'quay', x, y).ok) spot = { x, y };
    assert.ok(spot, "local à beira d'água para o cais");
    const q = place(g, 'quay', 1, spot.x, spot.y);
    const sp = findSpot(g, 1, 'market', center(buildings(g, 1, 'center')[0]), 3, 14);
    assert.ok(sp, 'lugar para o mercado');
    const mk = place(g, 'market', 1, sp.x, sp.y);
    p.resources.food = 3000; p.resources.wood = 500;
    jumpTo(g, 10);
    const price = marketPrices(g, 1).food, buy = exchangeAmount(g, 1, 'wood', 'food'), sell = exchangeAmount(g, 1, 'food', 'wood');
    const trip = tripTime(g, q, 'mountains'), tripC = tripTime(g, mk, 'highlands');
    assert.equal(droughtFoodPrice(g), 1);
    jumpTo(g, Y + 90);
    assert.equal(droughtFoodPrice(g), 1, 'o primeiro ano seco não encarece');
    assert.equal(droughtBoatMult(g), 1);
    jumpTo(g, 2 * Y + 10);
    assert.equal(droughtFoodPrice(g), 1, 'a semeadura não entrega o clima');
    assert.equal(droughtBoatMult(g), 1);
    jumpTo(g, 2 * Y + 90);
    assert.ok(near(marketPrices(g, 1).food, price * 1.25), 'segundo ano: 25% mais caro');
    assert.ok(exchangeAmount(g, 1, 'wood', 'food') < buy && exchangeAmount(g, 1, 'food', 'wood') > sell, 'comprar rende menos e vender rende mais');
    assert.ok(near(droughtBoatMult(g), 0.7));
    assert.ok(tripTime(g, q, 'mountains') > trip, 'barco mais lento');
    assert.equal(tripTime(g, mk, 'highlands'), tripC, 'a caravana não depende do rio');
    assert.ok(!boatsAground(g) && routeStatus(g, 1, q, 'dilmun').ok, 'no segundo ano ainda navegam');
    assert.equal(p.market && p.market.food, undefined, 'o preço da seca não entra no histórico do jogador');
    jumpTo(g, 3 * Y + 90);
    assert.ok(near(marketPrices(g, 1).food, price * 1.5), 'terceiro ano: 50% mais caro');
    assert.ok(boatsAground(g));
    assert.ok(routeStatus(g, 1, q, 'dilmun').reasons.some((r) => r.key === 'why.riverLow'), 'a rota de barco diz o motivo');
    assert.ok(routeStatus(g, 1, mk, 'elamLand').ok, 'a caravana pode sair');
    q.route = 'mountains'; mk.route = 'highlands';
    runTicks(g, 60);
    assert.ok(!boatOf(g, q) && q.aground, 'o barco ficou no cais');
    assert.equal(q.route, 'mountains', 'a rota continua escolhida');
    assert.equal(g.events.filter((e) => e.type === 'notify' && e.key === 'msg.boatsAground').length, 1, 'avisa uma vez');
    assert.ok(boatOf(g, mk), 'a caravana partiu');
    jumpTo(g, 4 * Y + 90);
    assert.ok(!boatsAground(g) && near(droughtFoodPrice(g), 1));
    runTicks(g, 60);
    assert.ok(!q.aground && boatOf(g, q), 'a seca acabou: o barco parte');
  });

  it('o inverno anuncia cada ano da seca e o fim dela; o evento do segundo ano sai só na terceira missão', async () => {
    const g = await droughtGame(), Y = g.data.seasons.yearSeconds;
    const heard = (gg, year) => {
      gg.s.tick = ((year - 1) * Y + 84) * 10 - 1; step(gg); gg.events.length = 0; step(gg);
      return gg.events.filter((e) => e.type === 'notify' && e.player === 1 && e.key.startsWith('msg.climate.')).map((e) => e.key);
    };
    assert.deepEqual(heard(g, 2), ['msg.climate.dry']);
    assert.deepEqual(heard(g, 3), ['msg.climate.drought2']);
    assert.deepEqual(heard(g, 4), ['msg.climate.drought3']);
    assert.deepEqual(heard(g, 5), ['msg.climate.wet', 'msg.climate.droughtOver']);
    const g1 = await droughtGame(['normal', 'dry', 'normal', 'wet']);
    assert.deepEqual(heard(g1, 2), ['msg.climate.dry']);
    assert.deepEqual(heard(g1, 3), ['msg.climate.normal'], 'um ano seco só não é "seca acabou"');
    const gc = await newGame({ scenario: 'lu_reforms' });
    startCampaign(gc, 'first_cities', 'm3');
    jumpTo(gc, Y + 90); updateCampaign(gc, true);
    assert.ok(gc.s.campaign.fired.includes('dryYear'), 'o ano seco da missão');
    assert.ok(!gc.s.campaign.fired.includes('drought2'), 'o evento da seca seguida ainda não');
    jumpTo(gc, 2 * Y + 10); updateCampaign(gc, true);
    assert.ok(!gc.s.campaign.fired.includes('drought2'), 'na semeadura ninguém sabe ainda');
    jumpTo(gc, 2 * Y + 90); updateCampaign(gc, true);
    assert.ok(gc.s.campaign.fired.includes('drought2'), 'no inverno do segundo ano seco o evento sai');
  });

  it('IA: um canal a mais por ano de seca, compra grão mais cedo e manda caravana a Elam quando os barcos param', async () => {
    const Y = (await data()).seasons.yearSeconds;
    async function aiGame(list, year, setup) {
      const g = await droughtGame(list, 2), p = g.s.players[2];
      exploreAll(g, 2);
      const hc = center(buildings(g, 2, 'center')[0]);
      for (const type of ['granary', 'barracks', 'storehouse']) { const sp = findSpot(g, 2, type, hc, 3, 12); assert.ok(sp, 'lugar para ' + type); place(g, type, 2, sp.x, sp.y, true); }
      p.resources.wood = 900; p.resources.clay = 900; p.resources.food = 900;
      const out = setup(g, p, hc);
      jumpTo(g, (year - 1) * Y + 90);
      runTicks(g, 12);
      return { g, p, ...out };
    }
    const dig = async (year) => {
      const { g } = await aiGame(L, year, (g, p, hc) => {
        const far = farmSpot(g, (dd, x, y) => dd >= 4 && dd <= 8 && Math.hypot(x - hc.x, y - hc.y) < 12 && p.explored[y * g.s.map.w + x]);
        assert.ok(far, 'campo longe da água perto da cidade');
        place(g, 'farm', 2, far.x, far.y, true);
        p.stats.canals = DIFFICULTY.normal.maxCanals + 2;   // o teto do primeiro ano seco
        return {};
      });
      return buildings(g, 2, 'canal').length;
    };
    assert.equal(await dig(2), 0, 'primeiro ano seco: no teto de sempre, nenhum canal');
    assert.ok((await dig(3)) > 0, 'segundo ano seco: um canal a mais');
    // Terra fértil longe da água: pela fertilidade não há o que cavar; na seca seguida, sim.
    const digFertile = async (year) => {
      const { g } = await aiGame(L, year, (g, p, hc) => {
        p.techs.irrigation = true;
        const spot = farmSpot(g, (dd, x, y) => dd >= 2 && dd <= 3 && Math.hypot(x - hc.x, y - hc.y) < 12 && p.explored[y * g.s.map.w + x] && farmFertility(g, { type: 'farm', owner: 2, x, y, size: 2 }) >= 1);
        assert.ok(spot, 'campo fértil a 2 ou 3 tiles da água');
        place(g, 'farm', 2, spot.x, spot.y, true);
        return {};
      });
      return buildings(g, 2, 'canal').length;
    };
    assert.equal(await digFertile(2), 0, 'primeiro ano seco: terra fértil não pede canal');
    assert.ok((await digFertile(3)) > 0, 'segundo ano seco: o canal vai ao campo longe da água');
    const buys = async (year) => {
      const { p } = await aiGame(L, year, (g, p, hc) => {
        p.techs.writing = true;
        const sp = findSpot(g, 2, 'market', hc, 3, 14);
        assert.ok(sp, 'lugar para o mercado');
        place(g, 'market', 2, sp.x, sp.y, true);
        DIFFICULTY.test_buy ||= { ...DIFFICULTY.normal, posts: [], decrees: {} };   // sem decreto nem cargo, que também custam comida
        p.aiLevel = 'test_buy';
        p.resources.food = 110;
        for (const group of [g.data.techs, g.data.units, g.data.buildings]) for (const x of Object.values(group)) if (x.cost && x.cost.food) x.cost.food = 0;   // nada mais gasta a comida da decisão
        return {};
      });
      return !!(p.market && p.market.food > 1);
    };
    assert.equal(await buys(2), false, 'primeiro ano seco: 110 de alimento ainda não compram');
    assert.equal(await buys(3), true, 'segundo ano seco: compra mais cedo');
    const caravan = async (list, year) => {
      const { mk } = await aiGame(list, year, (g, p, hc) => {
        p.techs.writing = true;
        p.resources.copper = 0;
        let spot = null;
        for (let y = 2; y < 32 && !spot; y++) for (let x = 2; x < 32 && !spot; x++) if (placementStatus(g, 2, 'quay', x, y).ok) spot = { x, y };
        assert.ok(spot, 'lugar para o cais');
        place(g, 'quay', 2, spot.x, spot.y, true);
        const sp = findSpot(g, 2, 'market', hc, 3, 14);
        assert.ok(sp, 'lugar para o mercado');
        return { mk: place(g, 'market', 2, sp.x, sp.y, true) };
      });
      return mk.route;
    };
    assert.equal(await caravan(L, 4), 'elamLand', 'terceiro ano: o cobre vem por terra');
    assert.notEqual(await caravan(['normal', 'normal', 'normal', 'normal', 'wet'], 4), 'elamLand', 'com o rio normal o cobre vem de barco');
  });

  it('salvamento: a seca seguida volta igual e segue determinista; arquivo antigo carrega', async () => {
    const g = await droughtGame(), d = g.data, Y = d.seasons.yearSeconds;
    jumpTo(g, 2 * Y + 253);
    const json = serialize(g), h = deserialize(d, json);
    assert.equal(h.s.season.streak, 2);
    assert.deepEqual(h.s.season, g.s.season);
    assert.equal(saltSeasonMult(h), 2.5);
    runTicks(g, 200); runTicks(h, 200);
    assert.equal(stateHash(h), stateHash(g), 'carregar e continuar dá a mesma simulação');
    const old = JSON.parse(json);
    delete old.season.streak;
    const h2 = deserialize(d, old);
    assert.equal(saltSeasonMult(h2), 2, 'arquivo antigo: até a próxima fase, ano seco comum');
    jumpTo(h2, 3 * Y + 90);
    assert.equal(h2.s.season.streak, 3, 'depois o relógio decide');
  });

  it('dados: lista da terceira missão, ficha com fontes, evento, e a validação acusa erros', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    assert.deepEqual(d.scenarios.lu_reforms.climate, ['normal', 'dry', 'dry', 'wet']);
    assert.ok(d.campaigns.first_cities.missions.find((m) => m.id === 'm3').events.some((ev) => ev.id === 'drought2' && ev.trigger.streak === 2));
    const f = d.history.entries['h.drought'];
    assert.ok(f && f['pt-BR'] && f.en && f.sources.length >= 5, 'ficha nas duas línguas');
    assert.ok(f.sources.every((s) => s.url && ['page', 'snippet', 'record'].includes(s.verifiedBy)), 'fontes com endereço e forma de conferência');
    const bad = (mut, word) => { const b = JSON.parse(JSON.stringify(d)); mut(b); assert.ok(validateData(b).some((e) => e.includes(word)), word); };
    bad((b) => { b.seasons.climate.drought.afterDry.dry = 0.9; }, 'depois do ano seco');
    bad((b) => { b.seasons.climate.drought.steps = []; }, 'sem passos');
    bad((b) => { b.seasons.climate.drought.steps[0].foodPrice = 0.5; }, 'multiplicador');
    bad((b) => { b.seasons.climate.drought.steps[0].dry.farMult = 0.95; }, 'verão');
    bad((b) => { b.scenarios.lagash_umma.climate = ['normal', 'dry', 'dry', 'dry', 'dry']; }, 'seca seguida');
    bad((b) => { b.scenarios.lu_reforms.climate = ['normal', 'dry', 'normal', 'wet']; }, 'nunca chega');
  });
});

describe('Estações: o aviso da abertura e os textos de cada região', () => {
  it('cada região tem o seu aviso, e ele só fala de cheia e de clima por ano onde eles existem', async () => {
    const d = await data();
    const pt = await (await fetch('../data/locales/pt-BR.json')).json();
    const want = { lagash_umma: 'menu.seasonsNote', ak_sargon: 'menu.seasonsNote', ml_gold: 'menu.seasonsNote.ch3', in_calicut: 'menu.seasonsNote.ch4', jp_sakai: 'menu.seasonsNote.jp', en_stockton: 'menu.seasonsNote.ch5' };
    for (const [id, key] of Object.entries(want)) {
      const scn = d.scenarios[id], sd = dataForChapter(d, scn.chapter, scn.region).seasons;
      assert.equal(sd.noteKey, key, id);
      assert.ok(pt[key], key);
      assert.equal(/fecha os vaus/.test(pt[key]), sd.phases.some((p) => p.flood), id + ': a cheia só aparece onde há fase de cheia');
      assert.equal(/Cada ano pode ser/.test(pt[key]), !!sd.climate, id + ': o clima por ano só aparece onde ele existe');
    }
  });

  it('as fases de cada região têm o aviso de troca e a linha da fazenda nos dois idiomas', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      for (const k of ['ch4', 'jp', 'ch5']) for (const p of d.seasons[k].phases) {
        assert.ok(loc['msg.season.' + p.id], lang + ': msg.season.' + p.id);
        assert.ok(loc['ui.farmSeason.' + p.id], lang + ': ui.farmSeason.' + p.id);
      }
    }
  });

});

// Um tile de planície a um passo do rio de origem do mapa.
const riverTile = (g) => { const m = g.s.map, rd = m.riverDist || m.dist; for (let i = 0; i < m.w * m.h; i++) if (rd[i] === 1 && m.terrain[i] === TERRAIN.PLAIN) return i; return -1; };

describe('Estações: o calendário do Níger (capítulo 3)', () => {
  it('chuvas, cheia, vazante e estiagem, com clima próprio; a Mesopotâmia continua igual', async () => {
    const d = await data(), sd = dataForChapter(d, 3, null).seasons;
    assert.deepEqual(sd.phases.map((p) => p.id), ['niRains', 'niFlood', 'niFall', 'niDry']);
    assert.equal(sd.phases.filter((p) => p.flood).length, 1);
    assert.equal(sd.climate.announce, 'niRains');
    assert.equal(sd.flood.floodedMult, 1);
    assert.equal(sd.historyRef, 'h.nigerFlood');
    assert.equal(sd.yearSeconds, d.seasons.yearSeconds);
    assert.deepEqual(d.seasons.phases.map((p) => p.id), ['sowing', 'winter', 'flood', 'summer']);
    assert.equal(d.seasons.flood.floodedMult, 0);
    assert.equal(d.seasons.climate.announce, 'winter');
  });

  it('na cheia o campo alagado rende o normal e os outros colhem; na vazante a terra que a cheia cobriu rende 15% a mais, e na cheia fraca não', async () => {
    const g = await newGame({ scenario: 'ml_gold' }), def = g.data.seasons;
    const far = farmSpot(g, (dd) => dd >= 5), close = farmSpot(g, (dd) => dd <= 1);
    assert.ok(far && close, 'há lugar para um campo longe e um junto ao rio');
    const fFar = place(g, 'farm', 1, far.x, far.y), fNear = place(g, 'farm', 1, close.x, close.y);
    assert.ok(farmRiverDist(g.s.map, fNear) <= 1 && farmRiverDist(g.s.map, fFar) >= 5);
    const at = (id, b) => { jumpTo(g, phaseStart(def, id)); return farmSeasonMult(g, b); };
    assert.ok(near(at('niRains', fFar), 0.85), 'chuvas: semeadura');
    assert.ok(near(at('niFlood', fNear), 1) && farmFlooded(g, fNear), 'cheia: o arroz cresce na água');
    assert.equal(farmSeasonState(g, fNear), 'niFlood', 'alagado, mas sem perda');
    assert.ok(near(at('niFlood', fFar), 1.3), 'cheia: colheita do milhete');
    assert.ok(near(at('niFall', fNear), 1.15), 'vazante à beira do rio');
    assert.ok(near(at('niFall', fFar), 1), 'vazante longe do rio');
    assert.ok(near(at('niDry', fFar), def.dry.farMult), 'estiagem longe da água');
    // Quarto ano de O ouro e o sal: cheia fraca; nada foi coberto, e a vazante não dá a mais.
    const lens = phaseLengths(def, 'dry');
    jumpTo(g, 3 * def.yearSeconds + lens[0] + lens[1] + 5);
    assert.equal(g.s.season.id, 'niFall');
    assert.equal(g.s.season.climate, 'dry');
    assert.ok(near(farmSeasonMult(g, fNear), 1), 'cheia fraca: sem vazante');
  });

  it('a cheia do Níger tem aviso próprio, não acusa campo alagado, e a IA prefere plantar à beira do rio', async () => {
    const g = await newGame({ scenario: 'ml_gold' }), def = g.data.seasons;
    const close = farmSpot(g, (dd) => dd <= 1);
    place(g, 'farm', 1, close.x, close.y);
    const start = phaseStart(def, 'niFlood');
    g.s.tick = Math.round((start - 20) * 10); updateSeasons(g);
    assert.ok(g.events.some((e) => e.key === 'msg.floodSoon.ml'), 'o aviso de chegada é o do Níger');
    g.events.length = 0;
    g.s.tick = Math.round(start * 10); updateSeasons(g);
    assert.ok(g.events.some((e) => e.key === 'msg.season.niFlood'));
    assert.ok(!g.events.some((e) => e.key === 'msg.floodedFarms'), 'o campo alagado não perde nada');
    assert.ok(seasonTileBonus(g, 1, riverTile(g)) > 0, 'no Níger, a beira do rio é bom lugar para plantar');
    const h = await newGame();
    assert.ok(seasonTileBonus(h, 1, riverTile(h)) < 0, 'na Mesopotâmia, sem Diques, não é');
  });

  it('o pesqueiro rende 80% no pico da cheia do Níger e o normal nas chuvas', async () => {
    const g = await newGame({ scenario: 'ml_gold' }), def = g.data.seasons;
    const close = farmSpot(g, (dd) => dd <= 1);
    const fish = place(g, 'fishery', 1, close.x, close.y);
    jumpTo(g, phaseStart(def, 'niFlood'));
    assert.ok(near(farmSeasonMult(g, fish), 0.8));
    jumpTo(g, phaseStart(def, 'niRains', 2));
    assert.ok(near(farmSeasonMult(g, fish), 1));
  });
});

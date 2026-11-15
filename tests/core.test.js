import { describe, it, assert } from './harness.js';
import { newGame, data, units, buildings, spawn, place, exploreAll } from './helpers.js';
import { createRng, nextFloat } from '../src/core/rng.js';
import { generateMap, scaledTemplate } from '../src/core/map.js';
import { idleWorkers, enemiesNear } from '../src/ui/alerts.js';
import { Minimap } from '../src/render/minimap.js';
import { findPath, isPassable } from '../src/core/pathfinding.js';
import { TERRAIN } from '../src/core/constants.js';
import { enqueue, step, runTicks } from '../src/core/sim.js';
import { getCost, techStatus, popCap, popUsed, fertilityAt, decreeStatus, decreeGroupOpen, knownByContact, researchTimeMult, unitStat, upkeepMult, isResearching, placementStatus, inGuedena, fertilityContext, tileFertility, farmFertility, farmYield, gatherMult, hillRange, hillMult } from '../src/core/rules.js';
import { nearestFreeTile } from '../src/core/pathfinding.js';
import { DIFFICULTY, levelOf } from '../src/ai/ai.js';
import { INDUSTRY } from '../src/ai/industry.js';
import { resolveConduct, applyConduct, conductParams } from '../src/core/conducts.js';
import { teamOf, allied, hostile, enemiesOf, alliesOf } from '../src/core/teams.js';
import { diplomacyOn } from '../src/core/diplomacy.js';
import { updateFog } from '../src/core/systems.js';
import { center } from '../src/core/state.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { startCampaign } from '../src/core/campaign.js';
import { validateData, resolveScenarios } from '../src/core/data.js';
import { findSpot, wallSites, hillRally } from '../src/ai/ai.js';
import { removeEntity, createGame } from '../src/core/state.js';
import { updateCampaign } from '../src/core/campaign.js';
import { proposalStatus, predictAnswer, inTruce, termsFor, startTruce } from '../src/core/diplomacy.js';
import { applyCommand } from '../src/core/commands.js';
import { boatOf, seaPath, tripTime, routeStatus } from '../src/core/trade.js';
import { buildingStatus, knownByLegacy } from '../src/core/rules.js';
import { missionState, missionResult, recordResult, legacyFor, nextMission, nextOpenMission, campaignComplete } from '../src/core/progress.js';
import { loadCampaign, saveCampaign, clearCampaign } from '../src/ui/profile.js';
import { humanPid } from '../src/core/state.js';
import { campaignParams } from '../src/core/campaign.js';

describe('Sementes e mapa', () => {
  it('RNG é determinístico por semente', () => {
    const a = createRng(42), b = createRng(42), c = createRng(43);
    const sa = [1, 2, 3].map(() => nextFloat(a));
    const sb = [1, 2, 3].map(() => nextFloat(b));
    assert.deepEqual(sa, sb);
    assert.notEqual(sa[0], nextFloat(c));
  });

  it('mesmo template e semente geram o mesmo mapa', async () => {
    const d = await data();
    const t = d.scenarios.free_procedural.map;
    const m1 = generateMap(t, 777), m2 = generateMap(t, 777), m3 = generateMap(t, 778);
    assert.equal(m1.terrain.join(''), m2.terrain.join(''));
    assert.deepEqual(m1.nodes, m2.nodes);
    assert.notEqual(JSON.stringify(m1.nodes), JSON.stringify(m3.nodes));
  });

  it('mapa é simétrico por rotação e as cidades se alcançam', async () => {
    const g = await newGame();
    const { w, h, terrain } = g.s.map;
    for (let i = 0; i < w * h; i++) assert.equal(terrain[i], terrain[w * h - 1 - i], `tile ${i} assimétrico`);
    const [a, b] = g.s.map.starts;
    const path = findPath(g.s.map, a.x + 2, a.y + 2, { x0: b.x - 1, y0: b.y - 1, x1: b.x + 1, y1: b.y + 1, touch: true }, 20000);
    assert.ok(path && !path.partial, 'deveria existir caminho completo entre as cidades (vaus)');
  });
});

describe('Busca de caminhos', () => {
  const world = () => {
    const w = 10, h = 10;
    const terrain = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) if (y !== 8) terrain[y * w + 5] = TERRAIN.WATER;
    return { w, h, terrain, occ: new Int32Array(w * h) };
  };

  it('contorna a água pela passagem e nunca pisa em água', () => {
    const m = world();
    const p = findPath(m, 1, 1, { x0: 8, y0: 1, x1: 8, y1: 1, touch: false });
    assert.ok(p && !p.partial);
    for (const pt of p) assert.ok(isPassable(m, Math.floor(pt.x), Math.floor(pt.y)), 'ponto em tile bloqueado');
    assert.ok(p.some((pt) => Math.floor(pt.y) === 8 && Math.floor(pt.x) === 5), 'deveria usar a passagem');
  });

  it('não corta quinas de obstáculos na diagonal', () => {
    const m = world();
    const p = findPath(m, 1, 1, { x0: 8, y0: 1, x1: 8, y1: 1, touch: false });
    let prev = { x: 1.5, y: 1.5 };
    for (const pt of p) {
      const dx = Math.round(pt.x - prev.x), dy = Math.round(pt.y - prev.y);
      if (dx && dy) {
        assert.ok(isPassable(m, Math.floor(prev.x) + dx, Math.floor(prev.y)) && isPassable(m, Math.floor(prev.x), Math.floor(prev.y) + dy), 'diagonal cortando quina');
      }
      prev = pt;
    }
  });

  it('alvo inalcançável devolve caminho parcial marcado', () => {
    const m = world();
    m.terrain[8 * 10 + 5] = TERRAIN.WATER;
    const p = findPath(m, 1, 1, { x0: 8, y0: 1, x1: 8, y1: 1, touch: false });
    assert.ok(p === null || p.partial);
  });

  it('construções bloqueiam a passagem', async () => {
    const g = await newGame();
    const b = buildings(g, 1, 'center')[0];
    const p = findPath(g.s.map, b.x - 2, b.y + 1, { x0: b.x + 4, y0: b.y + 1, x1: b.x + 4, y1: b.y + 1, touch: false });
    for (const pt of p) {
      const inside = pt.x >= b.x && pt.x < b.x + 3 && pt.y >= b.y && pt.y < b.y + 3;
      assert.ok(!inside, 'caminho atravessou o centro');
    }
  });
});

describe('Economia e comandos', () => {
  it('trabalhador coleta tâmaras e deposita no centro', async () => {
    const g = await newGame();
    const w = units(g, 1, 'worker')[0];
    const palm = [...g.s.entities.values()].filter((e) => e.type === 'palm').sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0];
    const before = g.s.players[1].resources.food;
    const amount = palm.amount;
    enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: palm.id });
    runTicks(g, 600);
    assert.above(g.s.players[1].resources.food, before, 'alimento deveria aumentar');
    assert.ok(palm.amount < amount, 'tamareira deveria diminuir');
  });

  it('treinar cobra o custo e respeita recursos', async () => {
    const g = await newGame();
    const c = buildings(g, 1, 'center')[0];
    const p = g.s.players[1];
    const food = p.resources.food;
    enqueue(g, { type: 'train', player: 1, buildingId: c.id, unitType: 'worker' });
    step(g);
    assert.equal(p.resources.food, food - 50);
    p.resources.food = 10;
    enqueue(g, { type: 'train', player: 1, buildingId: c.id, unitType: 'worker' });
    step(g);
    assert.equal(c.queue.length, 1, 'segundo treino deveria ser recusado');
    assert.ok(g.events.some((e) => e.type === 'rejected' && e.key === 'why.needRes'));
    runTicks(g, 130);
    assert.equal(units(g, 1, 'worker').length, 5);
  });

  it('limite populacional exige casas', async () => {
    const g = await newGame();
    const c = buildings(g, 1, 'center')[0];
    const p = g.s.players[1];
    p.resources.food = 5000;
    for (let i = 0; i < 8; i++) enqueue(g, { type: 'train', player: 1, buildingId: c.id, unitType: 'worker' });
    step(g);
    assert.equal(popCap(g, 1), 10);
    assert.equal(popUsed(g, 1), 4 + c.queue.length);
    assert.equal(c.queue.length, 5, 'fila máxima é 5');
    for (let i = 0; i < 3; i++) enqueue(g, { type: 'train', player: 1, buildingId: c.id, unitType: 'worker' });
    step(g);
    assert.atMost(popUsed(g, 1), popCap(g, 1));
  });

  it('expansão rápida encarece casas', async () => {
    const g = await newGame();
    const c0 = getCost(g, 1, 'building', 'house');
    for (let i = 0; i < 5; i++) place(g, 'house', 1, 40 + i * 3, 64);
    const c1 = getCost(g, 1, 'building', 'house');
    assert.above(c1.wood, c0.wood);
  });

  it('construir: posiciona canteiro, cobra e conclui', async () => {
    const g = await newGame();
    const [w] = units(g, 1, 'worker');
    const c = buildings(g, 1, 'center')[0];
    const p = g.s.players[1];
    const wood = p.resources.wood;
    const spot = findSpot(g, 1, 'house', { x: c.x + 1, y: c.y + 1 }, 3, 10);
    enqueue(g, { type: 'build', player: 1, unitIds: [w.id], buildingType: 'house', x: spot.x, y: spot.y });
    step(g);
    const h = buildings(g, 1, 'house')[0];
    assert.ok(h, 'canteiro criado');
    assert.equal(p.resources.wood, wood - 30);
    assert.ok(!h.complete);
    runTicks(g, 400);
    assert.ok(h.complete, 'casa concluída');
    assert.equal(popCap(g, 1), 15);
  });

  it('não constrói sobre água nem em área inexplorada', async () => {
    const g = await newGame();
    const [w] = units(g, 1, 'worker');
    const m = g.s.map;
    let wx = -1, wy = -1;
    for (let i = 0; i < m.w * m.h && wx < 0; i++) if (m.terrain[i] === TERRAIN.WATER && g.s.players[1].explored[i]) { wx = i % m.w; wy = Math.floor(i / m.w); }
    if (wx >= 0) {
      enqueue(g, { type: 'build', player: 1, unitIds: [w.id], buildingType: 'house', x: wx, y: wy });
      step(g);
      assert.ok(g.events.some((e) => e.type === 'rejected' && e.key === 'why.placeTerrain'));
    }
    enqueue(g, { type: 'build', player: 1, unitIds: [w.id], buildingType: 'house', x: 10, y: 10 });
    step(g);
    assert.ok(g.events.some((e) => e.type === 'rejected' && e.key === 'why.placeUnexplored'));
  });

  it('jogador não comanda unidades do adversário', async () => {
    const g = await newGame();
    const enemy = units(g, 2, 'worker')[0];
    const x = enemy.x, y = enemy.y;
    enqueue(g, { type: 'move', player: 1, unitIds: [enemy.id], x: 30, y: 30 });
    runTicks(g, 50);
    assert.equal(enemy.order, null);
    assert.equal(enemy.x, x); assert.equal(enemy.y, y);
  });

  it('fertilidade cai longe da água e a irrigação amplia', () => {
    assert.above(fertilityAt(2, false, 0), fertilityAt(8, false, 0));
    assert.above(fertilityAt(8, true, 0), fertilityAt(8, false, 0));
  });

  it('fome: sem alimento, a cidade entra em escassez', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    p.resources.food = 0;
    runTicks(g, 301);
    assert.ok(p.hungry);
    assert.ok(g.events.some((e) => e.key === 'msg.needFood' && e.player === 1));
  });
});

describe('Tecnologias', () => {
  it('bronze exige escrita e contato comercial', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 9999, wood: 9999, clay: 9999 });
    let st = techStatus(g, 1, 'bronze');
    assert.ok(!st.ok);
    assert.ok(st.reasons.some((r) => r.key === 'why.needTech'));
    assert.ok(st.reasons.some((r) => r.key === 'why.needTrade'));
    p.techs.writing = true;
    exploreAll(g, 1);
    const m = g.s.map;
    let spot = null;
    for (let y = 40; y < 70 && !spot; y++) for (let x = 40; x < 70 && !spot; x++) {
      if (m.dist[y * m.w + x] === 1 && m.terrain[y * m.w + x] === 0 && m.terrain[y * m.w + x + 1] === 0 && m.terrain[(y + 1) * m.w + x] === 0 && m.terrain[(y + 1) * m.w + x + 1] === 0 && !m.occ[y * m.w + x] && !m.occ[y * m.w + x + 1] && !m.occ[(y + 1) * m.w + x] && !m.occ[(y + 1) * m.w + x + 1]) spot = { x, y };
    }
    assert.ok(spot, 'precisa de um local à beira d\'água');
    place(g, 'quay', 1, spot.x, spot.y);
    st = techStatus(g, 1, 'bronze');
    assert.ok(!st.ok && st.reasons.every((r) => r.key === 'why.needRes' || r.key === 'why.copperImport'), 'com o cais, só falta o cobre importado: ' + JSON.stringify(st.reasons));
    p.resources.copper = 60;
    st = techStatus(g, 1, 'bronze');
    assert.ok(st.ok, JSON.stringify(st.reasons));
  });

  it('avanço exige combinação de conhecimento, população e infraestrutura', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 9999, wood: 9999, clay: 9999 });
    const keys = techStatus(g, 1, 'citystate').reasons.map((r) => r.key);
    assert.ok(keys.includes('why.needTech') && keys.includes('why.needPop') && keys.includes('why.needBuilding'));
  });

  it('pesquisa altera estatística perceptível (bronze: ataque do lanceiro)', async () => {
    const g = await newGame();
    const { unitStat } = await import('../src/core/rules.js');
    const a0 = unitStat(g, 1, 'spearman', 'attack');
    g.s.players[1].techs.bronze = true;
    assert.equal(unitStat(g, 1, 'spearman', 'attack'), a0 + 3);
  });

  it('pesquisa na construção certa conclui e muda o estágio', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 9999, wood: 9999, clay: 9999 });
    p.techs.writing = true; p.techs.irrigation = true;
    exploreAll(g, 1);
    place(g, 'granary', 1, 50, 64); place(g, 'storehouse', 1, 53, 64); place(g, 'tablethouse', 1, 46, 64);
    for (let i = 0; i < 10; i++) spawn(g, 'worker', 1, 52.5, 61.5);
    place(g, 'house', 1, 61, 50); place(g, 'house', 1, 64, 50);
    const c = buildings(g, 1, 'center')[0];
    assert.ok(techStatus(g, 1, 'citystate').ok, JSON.stringify(techStatus(g, 1, 'citystate').reasons));
    enqueue(g, { type: 'research', player: 1, buildingId: c.id, techId: 'citystate' });
    runTicks(g, 610);
    assert.ok(p.techs.citystate);
    assert.equal(p.stage, 2);
  });
});

describe('Combate e vitória', () => {
  it('lanceiro mata trabalhador inimigo', async () => {
    const g = await newGame();
    const enemy = units(g, 2, 'worker')[0];
    const sp = spawn(g, 'spearman', 1, enemy.x + 1.2, enemy.y);
    step(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [sp.id], targetId: enemy.id });
    runTicks(g, 200);
    assert.ok(!g.s.entities.has(enemy.id), 'trabalhador deveria morrer');
    assert.ok(g.s.players[1].stats.killed >= 1, 'abate contabilizado');
  });

  it('destruir o centro rival dá vitória por conquista', async () => {
    const g = await newGame();
    const c2 = buildings(g, 2, 'center')[0];
    c2.hp = 5;
    for (const w of units(g, 2)) w.hp = 1;
    const sp = spawn(g, 'spearman', 1, c2.x - 0.6, c2.y + 1.5);
    step(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [sp.id], targetId: c2.id });
    runTicks(g, 100);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'conquest');
  });

  it('manter o monumento dá vitória por prosperidade', async () => {
    const g = await newGame();
    g.s.players[1].techs.citystate = true;
    exploreAll(g, 1);
    place(g, 'monument', 1, 44, 62);
    runTicks(g, 1250);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'monument');
  });

  it('dois templos que completam o prazo juntos: ninguém vence até um deles cair', async () => {
    const g = await newGame();
    const m = g.s.map;
    place(g, 'monument', 1, 44, 62);
    const rival = place(g, 'monument', 2, m.w - 44 - 3, m.h - 62 - 3);
    runTicks(g, 1250);
    assert.equal(g.s.winner, null, 'o empate não pode favorecer o jogador 1');
    removeEntity(g, rival);
    runTicks(g, 20);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'monument');
  });

  it('neblina: cidade rival começa inexplorada', async () => {
    const g = await newGame();
    const [, b] = g.s.map.starts;
    assert.equal(g.s.players[1].explored[b.y * g.s.map.w + b.x], 0);
    const [a] = g.s.map.starts;
    assert.equal(g.s.players[1].explored[a.y * g.s.map.w + a.x], 1);
  });
});

describe('Persistência e determinismo', () => {
  it('salvar e carregar preserva o estado', async () => {
    const g = await newGame({ aiBoth: true });
    runTicks(g, 900);
    const json = serialize(g);
    const g2 = deserialize(await data(), json);
    assert.equal(stateHash(g2), stateHash(g));
    assert.equal(g2.s.entities.size, g.s.entities.size);
  });

  it('carregar e continuar produz a mesma partida que não salvar', async () => {
    const g = await newGame({ aiBoth: true, seed: 99 });
    runTicks(g, 1200);
    const g2 = deserialize(await data(), serialize(g));
    runTicks(g, 1200);
    runTicks(g2, 1200);
    assert.equal(stateHash(g2), stateHash(g));
  });

  it('mesma semente e mesmos comandos geram o mesmo resultado', async () => {
    const a = await newGame({ aiBoth: true, seed: 1234, scenario: 'free_procedural' });
    const b = await newGame({ aiBoth: true, seed: 1234, scenario: 'free_procedural' });
    runTicks(a, 1500); runTicks(b, 1500);
    assert.equal(stateHash(a), stateHash(b));
  });

  it('salvamento com campanha guarda objetivos', async () => {
    const g = await newGame();
    startCampaign(g, 'first_cities', 'm1');
    runTicks(g, 60);
    const g2 = deserialize(await data(), serialize(g));
    assert.deepEqual(g2.s.campaign, g.s.campaign);
  });

  it('rejeita arquivo de outro formato', async () => {
    let threw = false;
    try { deserialize(await data(), '{"format":"x"}'); } catch { threw = true; }
    assert.ok(threw);
  });
});

describe('Conteúdo', () => {
  it('dados sem referências quebradas', async () => {
    const d = await data();
    const errs = validateData(d);
    assert.equal(errs.length, 0, errs.join('\n'));
  });
});

describe('Decretos e rede tecnológica', () => {
  it('ramos excludentes: o outro ramo fecha quando um é pesquisado ou está em pesquisa', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 9999, wood: 9999, clay: 9999 });
    p.techs.writing = true;
    exploreAll(g, 1);
    const th = place(g, 'tablethouse', 1, 46, 64);
    assert.ok(techStatus(g, 1, 'law').ok && techStatus(g, 1, 'accounting').ok, 'os dois ramos abrem com a escrita');
    enqueue(g, { type: 'research', player: 1, buildingId: th.id, techId: 'law' });
    runTicks(g, 1);
    assert.ok(techStatus(g, 1, 'accounting').reasons.some((r) => r.key === 'why.excluded'), 'em pesquisa já fecha o outro');
    runTicks(g, 320);
    assert.ok(p.techs.law);
    assert.ok(!techStatus(g, 1, 'accounting').ok);
    assert.ok(decreeGroupOpen(g, 1, 'rule'), 'Decretos escritos abrem o grupo do governo na fase 1');
  });

  it('tecnologia conhecida por contato custa menos e sai mais rápido', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    const base = getCost(g, 1, 'tech', 'writing');
    g.s.players[2].techs.writing = true;
    assert.ok(!knownByContact(g, 1, 'writing'), 'sem contato, nada muda');
    assert.equal(researchTimeMult(g, 1, 'writing'), 1);
    p.contact = true;
    assert.ok(knownByContact(g, 1, 'writing'));
    const cheaper = getCost(g, 1, 'tech', 'writing');
    assert.equal(cheaper.food, Math.round(base.food * 0.8));
    assert.equal(cheaper.clay, Math.round(base.clay * 0.8));
    assert.equal(researchTimeMult(g, 1, 'writing'), 0.75);
  });

  it('decreto: fase, custo, efeito e intervalo de troca', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 500, wood: 500, clay: 500 });
    assert.ok(decreeStatus(g, 1, 'temple').reasons.some((r) => r.key === 'why.decreeStage'), 'governo só na fase 2');
    const b0 = unitStat(g, 1, 'worker', 'buildRate');
    enqueue(g, { type: 'decree', player: 1, id: 'corvee' });
    runTicks(g, 1);
    assert.equal(p.decrees.labour.id, 'corvee');
    assert.equal(p.resources.food, 440, 'cobra o custo');
    assert.equal(unitStat(g, 1, 'worker', 'buildRate'), b0 + 0.3, 'efeito em vigor');
    enqueue(g, { type: 'decree', player: 1, id: 'rations' });
    runTicks(g, 1);
    assert.equal(p.decrees.labour.id, 'corvee', 'trocar antes do intervalo é recusado');
    assert.ok(decreeStatus(g, 1, 'rations').reasons.some((r) => r.key === 'why.decreeCooldown'));
    runTicks(g, 1200);
    enqueue(g, { type: 'decree', player: 1, id: 'rations' });
    runTicks(g, 1);
    assert.equal(p.decrees.labour.id, 'rations', 'depois do intervalo, aceito');
    assert.equal(upkeepMult(g, 1), 1.3, 'rações maiores consomem mais');
  });

  it('salvar e carregar preserva decretos, contato e ramos', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 500, wood: 500, clay: 500 });
    enqueue(g, { type: 'decree', player: 1, id: 'amagi' });
    runTicks(g, 2);
    p.techs.dikes = true; p.contact = true;
    const g2 = deserialize(await data(), serialize(g));
    assert.deepEqual(g2.s.players[1].decrees, p.decrees);
    assert.ok(g2.s.players[1].contact && g2.s.players[1].techs.dikes);
    assert.equal(stateHash(g2), stateHash(g));
  });

  it('governantes: a vantagem situacional documentada entra nos efeitos da partida', async () => {
    const g = await newGame();
    assert.equal(g.s.players[1].ruler, 'eannatum');
    assert.equal(g.s.players[2].ruler, 'enakale');
    const d = await data();
    assert.equal(unitStat(g, 1, 'spearman', 'attack'), d.units.spearman.attack + 1, 'Eannatum: +1 de ataque');
    assert.equal(unitStat(g, 2, 'spearman', 'armor'), d.units.spearman.armor + 1, 'Enakale: +1 de armadura');
    const free = createGame(d, 'free_procedural', { seed: 5 });
    assert.equal(free.s.players[1].ruler, null, 'o modo livre não tem governante');
    assert.equal(unitStat(free, 1, 'spearman', 'attack'), d.units.spearman.attack);
  });

  it('todos os cenários e variantes de mapa são simétricos e as cidades se alcançam', async () => {
    const d = await data();
    const check = (g, label) => {
      const { w, h, terrain } = g.s.map;
      for (let i = 0; i < w * h; i++) assert.equal(terrain[i], terrain[w * h - 1 - i], `${label}: tile ${i} assimétrico`);
      const [a, b] = g.s.map.starts;
      const path = findPath(g.s.map, a.x + 2, a.y + 2, { x0: b.x - 1, y0: b.y - 1, x1: b.x + 1, y1: b.y + 1, touch: true }, 20000);
      assert.ok(path && !path.partial, `${label}: deveria existir caminho completo entre as cidades`);
      return g.s.map.terrain.join('');
    };
    for (const id of ['lu_canal', 'lu_reforms']) check(createGame(d, id, {}), id);
    const seen = new Set();
    for (const v of Object.keys(d.scenarios.free_procedural.mapVariants)) {
      const t = check(createGame(d, 'free_procedural', { seed: 31337, map: v }), 'variante ' + v);
      assert.ok(!seen.has(t), `variante ${v} repete outro mapa`);
      seen.add(t);
    }
  });

  it('missões 2 e 3: objetivos começam ativos, a abertura dispara e os objetivos fecham', async () => {
    const g = await newGame({ scenario: 'lu_canal' });
    startCampaign(g, 'first_cities', 'm2');
    runTicks(g, 60);
    const c = g.s.campaign;
    assert.ok(c.fired.includes('intro'), 'evento de abertura aos 4 s');
    assert.equal(c.objectives.canals, 'active');
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 999, wood: 999, clay: 999 });
    p.techs.irrigation = true; p.techs.canals = true;
    exploreAll(g, 1);
    // duas fazendas na planície: Lagash domina Gu'edena e o objetivo conta 3 min de domínio
    let placed = 0;
    for (let y = 28; y <= 44 && placed < 2; y++) for (let x = 28; x <= 44 && placed < 2; x++) {
      if (inGuedena(g.s.map, x + 1, y + 1) && placementStatus(g, 1, 'farm', x, y).ok) { place(g, 'farm', 1, x, y); placed++; }
    }
    assert.equal(placed, 2);
    enqueue(g, { type: 'decree', player: 1, id: 'amagi' });
    runTicks(g, 11);
    assert.deepEqual([c.objectives.irrigation, c.objectives.canals, c.objectives.fields, c.objectives.amagi], ['done', 'done', 'active', 'done']);
    runTicks(g, 1850);
    assert.equal(c.objectives.fields, 'done', 'domínio de Gu\'edena por 3 min');
    assert.ok(c.fired.includes('canal') && c.fired.includes('amagi'), 'eventos ligados aos objetivos');
    const g3 = await newGame({ scenario: 'lu_reforms' });
    startCampaign(g3, 'first_cities', 'm3');
    assert.equal(g3.s.players[2].ruler, 'lugalzagesi');
    const p3 = g3.s.players[1];
    Object.assign(p3.resources, { food: 999, wood: 999, clay: 999 });
    p3.techs.writing = true; p3.techs.law = true;
    enqueue(g3, { type: 'decree', player: 1, id: 'rations' });
    enqueue(g3, { type: 'decree', player: 1, id: 'temple' });
    runTicks(g3, 11);
    assert.equal(g3.s.campaign.objectives.law, 'done');
    assert.equal(g3.s.campaign.objectives.decrees, 'done', 'Decretos escritos abrem o governo na fase 1');
    assert.ok(g3.s.campaign.fired.includes('law') && g3.s.campaign.fired.includes('decree'));
  });

  it('canal escavado vira água, aproxima a água e muda a versão do mapa', async () => {
    const g = await newGame();
    const p = g.s.players[1], m = g.s.map;
    Object.assign(p.resources, { food: 999, wood: 999, clay: 999 });
    exploreAll(g, 1);
    let spot = null;
    for (let y = 40; y < 70 && !spot; y++) for (let x = 40; x < 70 && !spot; x++) {
      const i = y * m.w + x;
      if (m.dist[i] === 1 && m.terrain[i] === TERRAIN.PLAIN && !m.occ[i] && placementStatus(g, 1, 'canal', x, y).ok) spot = { x, y };
    }
    assert.ok(spot, 'precisa de um tile de planície à beira d\'água');
    // um vizinho a 2 tiles da água ficará a 1 depois do canal
    let far = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (spot.y + dy) * m.w + spot.x + dx; if (m.dist[j] === 2) far = j; }
    const t = nearestFreeTile(m, spot.x + 2, spot.y + 2, 6);
    const w = spawn(g, 'worker', 1, t.x + 0.5, t.y + 0.5);
    const v0 = m.version || 0;
    enqueue(g, { type: 'build', player: 1, buildingType: 'canal', x: spot.x, y: spot.y, unitIds: [w.id] });
    runTicks(g, 700);
    assert.equal(m.terrain[spot.y * m.w + spot.x], TERRAIN.WATER, 'o tile virou água');
    assert.equal(m.dist[spot.y * m.w + spot.x], 0);
    if (far !== null) assert.equal(m.dist[far], 1, 'a água chegou um tile mais perto');
    assert.ok(m.version > v0, 'o mapa muda de versão (desenho e trilhas se refazem)');
    assert.equal(p.stats.canals, 1);
    assert.equal(buildings(g, 1, 'canal').length, 0, 'o canteiro some');
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(g2.s.map.terrain[spot.y * m.w + spot.x], TERRAIN.WATER, 'o canal persiste no salvamento');
  });

  it('salinização: campo irrigado trabalhado sem pausa rende menos; diques reduzem; pousio recupera', async () => {
    const run = async (dikes) => {
      const g = await newGame();
      const p = g.s.players[1];
      p.techs.irrigation = true;
      if (dikes) p.techs.dikes = true;
      exploreAll(g, 1);
      const farm = place(g, 'farm', 1, 50, 62);
      const w = spawn(g, 'worker', 1, 50.5, 61.5);
      enqueue(g, { type: 'gather', player: 1, unitIds: [w.id], targetId: farm.id });
      runTicks(g, 3000);
      return { g, farm, w };
    };
    const a = await run(false), b = await run(true);
    assert.ok(a.farm.salt > 0.1, `sal acumulado: ${a.farm.salt}`);
    assert.ok(farmYield(a.g, a.farm) < farmFertility(a.g, a.farm), 'o rendimento cai com o sal');
    assert.ok(b.farm.salt < a.farm.salt * 0.65, `diques reduzem: ${b.farm.salt} × ${a.farm.salt}`);
    enqueue(a.g, { type: 'stop', player: 1, unitIds: [a.w.id] });
    const s0 = a.farm.salt;
    runTicks(a.g, 1200);
    assert.ok(a.farm.salt < s0, 'em pousio o campo recupera');
  });

  it("Gu'edena: planície fértil, domínio por fazendas, bônus e objetivo da missão", async () => {
    const g = await newGame();
    const m = g.s.map, fc = fertilityContext(g, 1);
    assert.ok(inGuedena(m, 36, 36) && !inGuedena(m, 56, 56));
    let plainInside = null;
    for (let y = 30; y <= 42 && plainInside === null; y++) for (let x = 30; x <= 42 && plainInside === null; x++) if (inGuedena(m, x, y) && m.terrain[y * m.w + x] === TERRAIN.PLAIN && m.dist[y * m.w + x] > 3) plainInside = { x, y };
    assert.ok(plainInside, 'há planície longe da água dentro de Gu\'edena');
    assert.ok(tileFertility(m, plainInside.x, plainInside.y, fc) >= 1.2 - 1e-9, 'piso aluvial de 1,2 mesmo longe da água');
    startCampaign(g, 'first_cities', 'm1');
    exploreAll(g, 1); exploreAll(g, 2);
    const spotIn = (pid) => {
      for (let y = 28; y <= 44; y++) for (let x = 28; x <= 44; x++) if (inGuedena(m, x + 1, y + 1) && placementStatus(g, pid, 'farm', x, y).ok) return { x, y };
      return null;
    };
    const placeIn = (pid) => { const s = spotIn(pid); assert.ok(s, 'lote livre na planície'); return place(g, 'farm', pid, s.x, s.y); };
    placeIn(1); placeIn(1); placeIn(2);
    runTicks(g, 10);
    assert.equal(g.s.guedena.owner, 1, 'duas fazendas contra uma: Lagash domina');
    assert.deepEqual(g.s.guedena.counts, { 1: 2, 2: 1 });
    assert.ok(gatherMult(g, 1, 'farm') > gatherMult(g, 2, 'farm'), 'bônus nos campos de quem domina');
    placeIn(2); placeIn(2);
    runTicks(g, 10);
    assert.equal(g.s.guedena.owner, 2, 'três contra duas: Umma domina');
    placeIn(1);
    runTicks(g, 10);
    assert.equal(g.s.guedena.owner, 0, 'empate: disputada');
    placeIn(1);
    runTicks(g, 1850);
    assert.ok(g.s.guedena.held[1] >= 180, `tempo de domínio: ${g.s.guedena.held[1]}`);
    assert.equal(g.s.campaign.objectives.guedena, 'done', 'objetivo opcional da missão 1 cumprido');
    assert.ok(g.s.campaign.fired.includes('held'));
  });

  it('a IA difícil expande para Gu\'edena depois da primeira onda e escava canais para campos pouco férteis', async () => {
    DIFFICULTY.turtle ||= { ...DIFFICULTY.normal, firstAttack: 1e9 };
    const g = await newGame({ aiBoth: true });
    g.s.players[1].aiLevel = 'turtle'; g.s.players[2].aiLevel = 'hard';
    g.s.tick = 5600;   // a IA lê o relógio da partida: começa já depois da hora de expandir
    // 12 min de janela: com 10, o celeiro da planície vinha aos 19,3 min no commit 659ccb1 (último meio
    // minuto) e aos 20,3 com os cargos (o difícil fica sem madeira dos 10 aos 19 min; medido nos dois).
    runTicks(g, 7200);
    const m = g.s.map, p2 = g.s.players[2];
    const inRegion = [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.owner === 2 && inGuedena(m, Math.floor(e.x + e.size / 2), Math.floor(e.y + e.size / 2)));
    assert.ok(inRegion.length > 0 || g.s.winner, 'celeiro ou fazenda de Umma na planície (ou a partida acabou antes)');
    const low = [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.type === 'farm' && e.owner === 2 && e.complete && farmFertility(g, e) < 1.0);
    assert.ok((p2.stats.canals || 0) >= 1 || low.length === 0 || buildings(g, 2, 'canal').length > 0, 'escava quando um campo rende pouco');
  });

  it('a IA escolhe ramo e decreto pelo nível, de forma determinista', async () => {
    const g = await newGame({ ai: true, difficulty: 'hard' });
    runTicks(g, 5400);
    const p2 = g.s.players[2];
    assert.ok(p2.decrees.labour, 'o difícil promulga um decreto de trabalho');
    assert.ok(p2.techs.writing, 'escrita até 9 min');
    assert.ok(p2.techs.law || isResearching(g, 2, 'law'), 'o difícil segue o ramo dos decretos escritos');
    assert.ok(!p2.techs.accounting, 'e não o outro ramo');
  });
});

describe('Diplomacia e tributo', () => {
  const put = (g, type, owner, x, y) => { const t = nearestFreeTile(g.s.map, x, y); return spawn(g, type, owner, t.x + 0.5, t.y + 0.5); };

  // Proposta de 1 para 2 entregue pelo emissário e respondida à mão (os dois lados sem IA).
  async function agreed(kind, accept = true, opts = {}) {
    const g = await newGame(opts);
    exploreAll(g, 1); exploreAll(g, 2);
    const r = applyCommand(g, { type: 'propose', player: 1, kind });
    assert.ok(r.ok, `propõe ${kind}: ${r.key || ''}`);
    const p = g.s.diplomacy.proposals[0];
    assert.equal(p.status, 'travelling', 'o emissário partiu');
    runTicks(g, (p.arrive - g.s.tick) + 10);
    assert.equal(p.status, 'pending', 'o emissário chegou');
    const a = applyCommand(g, { type: 'answer', player: 2, id: p.id, accept });
    assert.ok(a.ok, 'resposta aceita pelo comando');
    return { g, p };
  }

  it('trégua: a proposta viaja e chega; aceita, suspende ordens e ataques automáticos até o prazo; sem resposta, caduca', async () => {
    const { g, p } = await agreed('truce');
    assert.ok(inTruce(g) && g.s.diplomacy.truces === 1, 'trégua em vigor');
    const w = put(g, 'worker', 2, 50, 50);
    const sp = put(g, 'spearman', 1, 51, 50);
    assert.equal(applyCommand(g, { type: 'attack', player: 1, unitIds: [sp.id], targetId: w.id }).key, 'why.truce', 'ordem de ataque recusada');
    runTicks(g, 100);
    assert.ok(g.s.entities.has(w.id) && w.hp === g.data.units.worker.hp, 'o lanceiro não ataca por conta própria');
    runTicks(g, p.terms.term * 10);
    assert.ok(!inTruce(g), 'a trégua terminou no prazo');
    const c2 = buildings(g, 2, 'center')[0];
    assert.ok(applyCommand(g, { type: 'attack', player: 1, unitIds: [sp.id], targetId: c2.id }).ok, 'o ataque volta a valer');
    assert.ok(!g.s.entities.has(w.id) || w.hp < g.data.units.worker.hp, 'terminada a trégua, o lanceiro volta a atacar por conta própria');
    const g2 = await newGame();
    assert.ok(applyCommand(g2, { type: 'propose', player: 2, kind: 'truce' }).ok);
    const q = g2.s.diplomacy.proposals[0];
    runTicks(g2, (q.arrive - g2.s.tick) + g2.data.diplomacy.expiry * 10 + 10);
    assert.equal(q.status, 'expired', 'sem resposta, caduca');
    assert.equal(proposalStatus(g2, 2, 'truce').reasons[0].key, 'why.dipCooldown', 'e trava a mesma proposta por um tempo');
  });

  it('tributo: parcela a cada 30 s, dívida com juros quando falta cevada, trava de novos acordos e quitação', async () => {
    const { g } = await agreed('demand');   // Umma (2) paga a Lagash (1)
    const d = g.s.diplomacy, t = d.tribute;
    assert.ok(t && t.payer === 2 && t.receiver === 1 && inTruce(g), 'tributo com trégua no prazo');
    const p1 = g.s.players[1], p2 = g.s.players[2];
    const instalment = () => runTicks(g, (t.next - g.s.tick) + 10);   // até a próxima parcela
    p2.resources.food = 500;
    instalment();
    assert.equal(p1.stats.tributeReceived, t.amount, 'parcela recebida');
    assert.equal(p2.stats.tributePaid, t.amount, 'parcela paga');
    p2.resources.food = 0;
    instalment();
    assert.equal(t.debt, t.amount, 'parcela não paga vira dívida');
    instalment();
    assert.ok(t.debt > 2 * t.amount, `juros sobre a dívida: ${t.debt}`);
    runTicks(g, (t.until - g.s.tick) + 10);
    assert.ok(!d.tribute && d.debts[2] > 2 * t.amount, 'no fim do prazo a dívida fica por pagar');
    assert.equal(predictAnswer(g, 1, { kind: 'truce', from: 2, to: 1, terms: termsFor(g, 'truce', 2) }).reasons[0].key, 'dip.r.debt', 'a dívida trava novos acordos');
    p2.resources.food = 1000;
    assert.ok(applyCommand(g, { type: 'payDebt', player: 2 }).ok);
    assert.equal(d.debts[2], 0, 'dívida quitada');
    assert.equal(applyCommand(g, { type: 'payDebt', player: 2 }).key, 'why.noDebt');
  });

  it("fronteira jurada: só quem domina Gu'edena propõe; o rival não planta na planície; no prazo, vitória por tratado e objetivo da missão", async () => {
    const g = await newGame();
    startCampaign(g, 'first_cities', 'm1');
    exploreAll(g, 1); exploreAll(g, 2);
    const m = g.s.map;
    const spotIn = (pid) => {
      for (let y = 28; y <= 44; y++) for (let x = 28; x <= 44; x++) if (inGuedena(m, x + 1, y + 1) && placementStatus(g, pid, 'farm', x, y).ok) return { x, y };
      return null;
    };
    for (let i = 0; i < 2; i++) { const sp = spotIn(1); place(g, 'farm', 1, sp.x, sp.y); }
    runTicks(g, 10);
    assert.equal(g.s.guedena.owner, 1);
    assert.ok(proposalStatus(g, 2, 'treaty').reasons.some((r) => r.key === 'why.dipNotOwner'), 'quem não domina não propõe');
    assert.ok(applyCommand(g, { type: 'propose', player: 1, kind: 'treaty' }).ok);
    const p = g.s.diplomacy.proposals[0];
    runTicks(g, (p.arrive - g.s.tick) + 10);
    assert.ok(applyCommand(g, { type: 'answer', player: 2, id: p.id, accept: true }).ok);
    const tr = g.s.diplomacy.treaty;
    assert.ok(tr && tr.owner === 1 && inTruce(g) && g.s.diplomacy.sworn[1] === 1, 'fronteira jurada em vigor');
    assert.equal(spotIn(2), null, 'o rival não encontra lote na planície');
    assert.ok(spotIn(1), 'quem domina continua plantando');
    runTicks(g, 10);
    assert.equal(g.s.campaign.objectives.oath, 'done', 'objetivo opcional da missão 1');
    assert.ok(g.s.campaign.fired.includes('oath'), 'evento histórico do juramento');
    runTicks(g, (tr.until - g.s.tick) + 20);
    assert.equal(g.s.winner, 1, 'vitória de quem dominou a planície até o prazo');
    assert.equal(g.s.victoryType, 'treaty');
  });

  it('romper o juramento custa: compensação ao rival, desconfiança da IA, registro e evento', async () => {
    const { g } = await agreed('truce');
    startCampaign(g, 'first_cities', 'm1');
    const p1 = g.s.players[1], p2 = g.s.players[2];
    p1.resources.food = 300;
    const before = p2.resources.food;
    assert.ok(applyCommand(g, { type: 'breakOath', player: 1 }).ok);
    assert.ok(!inTruce(g), 'trégua rompida');
    assert.equal(p2.resources.food, before + 100, 'compensação ao rival');
    assert.equal(p1.resources.food, 200);
    assert.equal(g.s.diplomacy.broken[1], 1);
    assert.equal(p1.stats.oathsBroken, 1);
    const ans = predictAnswer(g, 2, { kind: 'truce', from: 1, to: 2, terms: termsFor(g, 'truce', 1) });
    assert.ok(!ans.accept && ans.reasons[0].key === 'dip.r.distrust', 'a IA recusa quem rompeu');
    runTicks(g, 10);
    assert.ok(g.s.campaign.fired.includes('broken'), 'evento de contexto');
    assert.equal(applyCommand(g, { type: 'breakOath', player: 1 }).key, 'why.noTruce');
  });

  it('a IA responde pelas regras declaradas: trégua quando não é claramente mais forte, tributo sob ameaça ou fraqueza, fronteira só quando dominada', async () => {
    const g = await newGame({ scenario: 'free_procedural' });   // sem governantes: lanceiros iguais dos dois lados
    exploreAll(g, 1); exploreAll(g, 2);
    const ask = (kind, tol) => predictAnswer(g, 2, { kind, from: 1, to: 2, terms: termsFor(g, kind, 1) }, tol);
    g.s.players[2].resources.food = 500;
    for (let i = 0; i < 3; i++) put(g, 'spearman', 1, 50 + i, 50);
    assert.equal(ask('truce').reasons[0].key, 'dip.a.weaker', 'sem exército, aceita trégua');
    assert.equal(ask('demand').reasons[0].key, 'dip.a.weaker', 'sem exército, paga tributo');
    assert.equal(ask('treaty').reasons[0].key, 'dip.r.notOwner', 'fronteira só de quem domina a planície');
    for (let i = 0; i < 6; i++) put(g, 'spearman', 2, 20 + i, 24);
    assert.equal(ask('truce').reasons[0].key, 'dip.r.stronger', 'a 2×, recusa trégua');
    assert.equal(ask('truce', 1.3).accept, false, 'o fácil (tolerância 1,3) ainda recusa a 2×');
    assert.equal(ask('demand').reasons[0].key, 'dip.r.notWeak', 'mais forte, recusa tributo');
    assert.equal(ask('offer').reasons[0].key, 'dip.r.prefersWar', 'a 2×, prefere a guerra a receber tributo');
    for (let i = 0; i < 2; i++) put(g, 'spearman', 1, 50 + i, 52);   // 5 contra 6: oferta aceita
    assert.equal(ask('offer').reasons[0].key, 'dip.a.gain');
    const home2 = buildings(g, 2, 'center')[0];
    for (let i = 0; i < 3; i++) put(g, 'spearman', 1, home2.x + 4 + i, home2.y + 4);
    assert.equal(ask('truce').reasons[0].key, 'dip.a.threatened', 'soldados junto à cidade: aceita trégua');
    assert.equal(ask('demand').reasons[0].key, 'dip.a.threatened', 'e paga tributo');
    // A IA de verdade responde pela mesma regra: trégua proposta a uma Umma sem exército é aceita.
    const g2 = await newGame({ ai: true });
    exploreAll(g2, 1);
    for (let i = 0; i < 6; i++) put(g2, 'spearman', 1, 50 + i, 50);
    assert.ok(applyCommand(g2, { type: 'propose', player: 1, kind: 'truce' }).ok);
    const p = g2.s.diplomacy.proposals[0];
    runTicks(g2, (p.arrive - g2.s.tick) + 30);
    assert.equal(p.status, 'accepted', 'a IA aceitou a trégua');
    assert.ok(inTruce(g2));
  });

  it('a IA toma a iniciativa: trégua quando mais fraca, tributo depois da segunda onda quando bem mais forte, fronteira quando domina a planície; e não ataca na trégua', async () => {
    // (a) mais fraca: Umma (normal) sem soldados diante de 12 lanceiros propõe trégua
    let g = await newGame({ ai: true });
    for (let i = 0; i < 12; i++) put(g, 'spearman', 1, 50 + (i % 6), 50 + Math.floor(i / 6));
    g.s.tick = 2500;
    runTicks(g, 60);
    assert.ok(g.s.diplomacy.proposals.some((p) => p.from === 2 && p.kind === 'truce'), 'propõe trégua');
    // (b) bem mais forte depois da segunda onda: exige tributo
    g = await newGame({ ai: true });
    for (let i = 0; i < 8; i++) put(g, 'spearman', 2, 20 + (i % 4), 24 + Math.floor(i / 4));
    g.s.ai = { 2: { nextAttack: 1e9, wave: 2, lastBuild: -999, defending: false } };
    g.s.tick = 2500;
    runTicks(g, 60);
    assert.ok(g.s.diplomacy.proposals.some((p) => p.from === 2 && p.kind === 'demand'), 'exige tributo');
    // (c) domina Gu'edena com exército superior: propõe a fronteira jurada
    g = await newGame({ ai: true });
    exploreAll(g, 1); exploreAll(g, 2);
    let placed = 0;
    for (let y = 28; y <= 44 && placed < 2; y++) for (let x = 28; x <= 44 && placed < 2; x++) if (inGuedena(g.s.map, x + 1, y + 1) && placementStatus(g, 2, 'farm', x, y).ok) { place(g, 'farm', 2, x, y); placed++; }
    assert.equal(placed, 2);
    for (let i = 0; i < 6; i++) put(g, 'spearman', 2, 20 + i, 24);
    g.s.ai = { 2: { nextAttack: 1e9, wave: 1, lastBuild: -999, defending: false } };
    g.s.tick = 8500;
    runTicks(g, 60);
    assert.ok(g.s.diplomacy.proposals.some((p) => p.from === 2 && p.kind === 'treaty'), 'propõe a fronteira');
    // (d) na trégua, a IA difícil com exército pronto não manda onda nenhuma; sem trégua, manda
    const armed = async (truce) => {
      const h = await newGame({ ai: true, difficulty: 'hard' });
      for (let i = 0; i < 10; i++) put(h, 'spearman', 2, 20 + (i % 5), 24 + Math.floor(i / 5));
      h.s.tick = 3500;
      if (truce) startTruce(h, h.s.tick + 3000);
      h.log = [];
      runTicks(h, 600);
      return h.log.some((l) => l.cmd.player === 2 && (l.cmd.type === 'attackMove' || l.cmd.type === 'attack'));
    };
    assert.ok(!(await armed(true)), 'nenhuma ordem de ataque na trégua');
    assert.ok(await armed(false), 'sem trégua, a onda sai');
  });

  it('salvar e carregar preserva a diplomacia; salvamentos da versão 2 ganham o estado vazio', async () => {
    const { g } = await agreed('demand');
    runTicks(g, 50);
    const d = await data();
    const g2 = deserialize(d, serialize(g));
    assert.deepEqual(g2.s.diplomacy, g.s.diplomacy);
    assert.equal(stateHash(g2), stateHash(g));
    const obj = JSON.parse(serialize(g));
    obj.version = 2; delete obj.diplomacy;
    for (const p of obj.players) { delete p.stats.tributePaid; delete p.stats.tributeReceived; delete p.stats.oathsBroken; }
    const g3 = deserialize(d, JSON.stringify(obj));
    assert.equal(g3.s.diplomacy.truceUntil, 0, 'migração 2 → 3: sem acordos');
    assert.equal(g3.s.players[1].stats.tributePaid, 0);
  });

  it("vitória por tratado nos cenários com Gu'edena; fichas e textos da diplomacia existem; o tutorial não negocia", async () => {
    const d = await data();
    for (const id of ['lagash_umma', 'lu_canal', 'lu_reforms', 'free_procedural']) assert.ok(d.scenarios[id].victory.includes('treaty'), id);
    assert.ok(!d.scenarios.tutorial.victory.includes('treaty'), 'o tutorial não tem rival');
    for (const k of Object.values(d.diplomacy.kinds)) assert.ok(d.history.entries[k.historyRef], k.historyRef);
    assert.equal(validateData(d).length, 0);
    const g = await newGame({ scenario: 'tutorial' });
    assert.equal(proposalStatus(g, 1, 'truce').reasons[0].key, 'why.dipNoRival');
  });
});

describe('Comércio por rotas e cobre', () => {
  // Cais pronto à beira d'água. O barco só existe em viagem: `boat()` o devolve (ou null).
  async function withQuay(pid = 1, opts = {}) {
    const g = await newGame(opts);
    exploreAll(g, 1); exploreAll(g, 2);
    const [x0, x1] = pid === 1 ? [40, 70] : [2, 32];
    let spot = null;
    for (let y = x0; y < x1 && !spot; y++) for (let x = x0; x < x1 && !spot; x++) if (placementStatus(g, pid, 'quay', x, y).ok) spot = { x, y };
    assert.ok(spot, "local à beira d'água para o cais");
    const q = place(g, 'quay', pid, spot.x, spot.y);
    runTicks(g, 1);
    return { g, q, boat: () => boatOf(g, q) };
  }
  const setRoute = (g, q, route, pid = 1) => applyCommand(g, { type: 'setRoute', player: pid, buildingId: q.id, route });
  const until = (g, cond, max = 3000) => { for (let i = 0; i < max && !cond(); i++) step(g); return cond(); };
  const stateIs = (boat, s) => () => { const b = boat(); return s === 'docked' ? !b : !!b && b.trade.state === s; };
  const seedFor = (pred) => { for (let s = 1; s < 10000; s++) if (pred(nextFloat({ s }))) return s; return null; };

  it('o cais escolhe o destino: o barco parte com a carga, sai do mapa pela água, volta com cobre (Dilmun) ou madeira (Montanhas) e o cobre só entra assim', async () => {
    const { g, q, boat } = await withQuay();
    const p = g.s.players[1], m = g.s.map;
    assert.ok(!boat() && units(g, 1, 'boat').length === 0, 'cais pronto sem rota: nenhum barco em viagem');
    assert.equal(p.resources.copper, 0, 'ninguém começa com cobre');
    assert.ok(!routeStatus(g, 1, q, 'dilmun').active && setRoute(g, q, 'dilmun').ok, 'rota escolhida');
    assert.equal(setRoute(g, q, 'dilmun').key, 'why.routeActive', 'a mesma rota de novo é recusada');
    const food = p.resources.food;
    assert.ok(until(g, stateIs(boat, 'out'), 100), 'o barco partiu');
    assert.equal(p.resources.food, food - 40, 'a carga de ida foi paga na partida');
    assert.ok(boat().owner === 1 && q.boatId === boat().id, 'o barco é do cais');
    assert.deepEqual(boat().trade.cargo, { food: 40 });
    const path = seaPath(g, q);
    const last = path[path.length - 1];
    assert.ok(path.length > 2 && (Math.floor(last.x) === 0 || Math.floor(last.y) === 0 || Math.floor(last.x) === m.w - 1 || Math.floor(last.y) === m.h - 1), 'o caminho termina na borda do mapa');
    for (const pt of path) { const t = m.terrain[Math.floor(pt.y) * m.w + Math.floor(pt.x)]; assert.ok(t === TERRAIN.WATER || t === TERRAIN.FORD, 'o barco só anda na água'); }
    assert.ok(until(g, stateIs(boat, 'abroad')), 'chegou à borda e saiu do mapa');
    assert.ok(boat().abroad, 'fora do mapa: não se desenha nem enxerga');
    assert.ok(until(g, stateIs(boat, 'docked')), 'voltou e atracou (o barco some até a próxima partida)');
    assert.equal(units(g, 1, 'boat').length, 0);
    assert.equal(p.resources.copper, 20, 'Dilmun traz 20 de cobre');
    assert.equal(p.stats.traded, 1); assert.equal(p.stats.imported.copper, 20);
    assert.ok(g.events.some((e) => e.type === 'trade' && e.player === 1 && e.route === 'dilmun'), 'evento de viagem concluída');
    assert.ok(g.events.some((e) => e.key === 'msg.tradeDone' && e.params.cargo.copper === 20));
    const trip = tripTime(g, q, 'dilmun');
    assert.ok(trip >= 45 && trip <= 120, `viagem a Dilmun de ${trip} s`);   // 45 s no destino + ida e volta pela água deste cais
    assert.ok(setRoute(g, q, 'mountains').ok);
    const wood = p.resources.wood;
    assert.ok(until(g, stateIs(boat, 'out'), 100) && until(g, stateIs(boat, 'docked')));
    assert.equal(p.resources.wood, wood + 50, 'as montanhas trazem 50 de madeira');
    assert.ok(setRoute(g, q, null).ok, 'fechar a rota');
    assert.equal(setRoute(g, q, null).key, 'why.routeClosed');
    runTicks(g, 100);
    assert.ok(!boat(), 'sem rota, nenhum barco parte');
  });

  it('soldados rivais junto ao barco o retêm e, após 15 s, ficam com a carga; na trégua ninguém retém; inimigos perto do cais impedem a partida; barcos não recebem ordens nem ataques', async () => {
    const { g, q, boat } = await withQuay();
    const p1 = g.s.players[1], p2 = g.s.players[2];
    assert.ok(setRoute(g, q, 'mountains').ok);
    assert.ok(until(g, stateIs(boat, 'out'), 100));
    const b1 = boat(), path = b1.trade.path, mid = path[Math.floor(path.length / 2)];
    const t = nearestFreeTile(g.s.map, Math.floor(mid.x), Math.floor(mid.y), 3);
    const sp = spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5);
    assert.equal(applyCommand(g, { type: 'attack', player: 2, unitIds: [sp.id], targetId: b1.id }).key, 'why.boatTarget', 'barco não é alvo de ataque');
    assert.equal(applyCommand(g, { type: 'move', player: 1, unitIds: [b1.id], x: 10, y: 10 }).key, 'why.noUnits', 'barco não recebe ordens');
    assert.ok(until(g, () => b1.trade.held, 600), 'retido pelo lanceiro na margem');
    assert.ok(g.events.some((e) => e.key === 'msg.boatHeld' && e.player === 1));
    const food2 = p2.resources.food;
    runTicks(g, 160);
    const gain = p2.resources.food - food2;   // menos a ração do intervalo, se houver
    assert.ok(gain >= 40 - 8 && gain <= 40, `após 15 s a carga passa a quem reteve (ganho ${gain})`);
    assert.equal(p2.stats.seized, 1); assert.equal(p1.stats.plundered, 1);
    assert.equal(b1.trade.cargo, null); assert.equal(b1.trade.state, 'back');
    assert.ok(g.events.some((e) => e.type === 'seized' && e.player === 2) && g.events.some((e) => e.type === 'plundered' && e.player === 1 && e.how === 'seized'));
    removeEntity(g, sp);
    assert.ok(until(g, stateIs(boat, 'docked')), 'solto, o barco volta vazio ao cais');
    assert.equal(p1.stats.traded, 0, 'viagem perdida não conta como troca');
    // Trégua: o lanceiro na margem não retém.
    const sp2 = spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5);
    startTruce(g, g.s.tick + 6000);
    const helds = g.events.filter((e) => e.key === 'msg.boatHeld').length;
    assert.ok(until(g, stateIs(boat, 'out'), 100));
    assert.ok(until(g, stateIs(boat, 'abroad')), 'na trégua o barco passa');
    assert.equal(g.events.filter((e) => e.key === 'msg.boatHeld').length, helds, 'sem novo aviso de retenção');
    removeEntity(g, sp2);
    assert.ok(until(g, stateIs(boat, 'docked')));
    // Inimigo perto do cais: não parte.
    g.s.diplomacy.truceUntil = 0;
    const near = nearestFreeTile(g.s.map, q.x + 4, q.y + 1, 2);
    const sp3 = spawn(g, 'spearman', 2, near.x + 0.5, near.y + 0.5);
    runTicks(g, 120);
    assert.ok(!boat(), 'com inimigo a menos de 6 tiles, o barco não sai');
    assert.ok(q.tradeBlocked && g.events.some((e) => e.key === 'msg.tradeBlocked' && e.player === 1));
    removeEntity(g, sp3);
    assert.ok(until(g, stateIs(boat, 'out'), 200), 'sem o inimigo, parte');
    assert.ok(!q.tradeBlocked);
  });

  it('Elam: viagem mais curta, mas a carga pode ser saqueada no destino; bronze, ferramentas e templo exigem cobre', async () => {
    const { g, q, boat } = await withQuay(1, { scenario: 'free_procedural' });
    const p = g.s.players[1];
    Object.assign(p.resources, { food: 9999, wood: 9999, clay: 9999 });
    p.techs.writing = true;
    const st = techStatus(g, 1, 'bronze');
    assert.ok(!st.ok && st.reasons.some((r) => r.key === 'why.needRes' && r.params.missing.copper === 60) && st.reasons.some((r) => r.key === 'why.copperImport'), JSON.stringify(st.reasons));
    assert.ok(techStatus(g, 1, 'tools').reasons.some((r) => r.key === 'why.copperImport'));
    p.techs.citystate = true;
    assert.ok(buildingStatus(g, 1, 'monument').reasons.some((r) => r.key === 'why.copperImport'), 'o templo pede cobre importado');
    p.resources.copper = 60;
    assert.ok(techStatus(g, 1, 'bronze').ok && buildingStatus(g, 1, 'monument').ok);
    assert.ok(tripTime(g, q, 'elam') < tripTime(g, q, 'dilmun'), 'Elam é mais perto');
    assert.ok(setRoute(g, q, 'elam').ok);
    g.s.rng.s = seedFor((v) => v < 0.25);   // o sorteio do saque sai do gerador da partida
    assert.ok(until(g, stateIs(boat, 'out'), 100) && until(g, stateIs(boat, 'docked')));
    assert.equal(p.resources.copper, 60, 'saqueado: nada chegou');
    assert.equal(p.stats.plundered, 1);
    assert.ok(g.events.some((e) => e.key === 'msg.cargoRaided') && g.events.some((e) => e.type === 'plundered' && e.how === 'raid'));
    g.s.rng.s = seedFor((v) => v >= 0.25);
    assert.ok(until(g, stateIs(boat, 'out'), 100) && until(g, stateIs(boat, 'docked')));
    assert.equal(p.resources.copper, 80, 'sem saque, 20 de cobre');
  });

  it('a IA escolhe a rota pelo que falta: madeira quando falta, cobre para o ramo de metal (normal por Dilmun, difícil por Elam), fechada quando nada falta ou sem comida', async () => {
    const run = async (difficulty) => {
      const g = await newGame({ ai: true, difficulty });
      exploreAll(g, 2);
      let spot = null;
      for (let y = 2; y < 32 && !spot; y++) for (let x = 2; x < 32 && !spot; x++) if (placementStatus(g, 2, 'quay', x, y).ok) spot = { x, y };
      const q = place(g, 'quay', 2, spot.x, spot.y);
      const p2 = g.s.players[2];
      Object.assign(p2.resources, { food: 500, wood: 50, clay: 200, copper: 0 });
      runTicks(g, 15);
      assert.equal(q.route, 'mountains', `${difficulty}: falta madeira → montanhas`);
      // Hora do ramo de metal (trade.copperAt), com o quartel pronto, o cobre em falta e comida
      // de sobra (a rota do cobre só fica aberta com comida além da reserva da pesquisa)
      p2.techs.writing = true;
      place(g, 'barracks', 2, 10, 24);
      Object.assign(p2.resources, { food: 5000, wood: 500, clay: 300 });
      g.s.ai[2].nextAttack = 1e9;
      g.s.tick = 6000;
      runTicks(g, 260);
      assert.equal(q.route, difficulty === 'hard' ? 'elam' : 'dilmun', `${difficulty}: cobre para o metal`);
      // Com o cobre do ramo garantido e madeira sobrando (mais do que a IA gasta em obras no
      // intervalo), a rota fecha; sem comida, também
      Object.assign(p2.resources, { copper: 100, wood: 3000 });
      runTicks(g, 260);
      assert.equal(q.route, null, `${difficulty}: nada falta → fechada`);
      Object.assign(p2.resources, { food: 50, wood: 50 });
      runTicks(g, 260);
      assert.equal(q.route, null, `${difficulty}: sem comida sobrando, fechada`);
    };
    await run('normal');
    await run('hard');
  });

  it('salvar e carregar no meio da viagem mantém o barco e o determinismo; salvamentos da versão 3 ganham cobre, a rota das montanhas e o barco', async () => {
    const { g, q, boat } = await withQuay();
    assert.ok(setRoute(g, q, 'dilmun').ok);
    runTicks(g, 120);
    assert.equal(boat().trade.state, 'out');
    const d = await data();
    const g2 = deserialize(d, serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    const b2 = g2.s.entities.get(boat().id);
    assert.ok(b2 && b2.trade.state === 'out' && b2.trade.path.length === boat().trade.path.length, 'barco e caminho preservados');
    const n = tripTime(g, q, 'dilmun') * 10 + 100;
    runTicks(g, n); runTicks(g2, n);
    assert.equal(stateHash(g2), stateHash(g), 'a viagem continua igual depois de carregar');
    assert.equal(g2.s.players[1].resources.copper, 20, 'e o cobre chega nas duas');
    const obj = JSON.parse(serialize(g));
    obj.version = 3;
    for (const p of obj.players) { delete p.resources.copper; delete p.stats.imported; delete p.stats.seized; delete p.stats.plundered; }
    obj.entities = obj.entities.filter((e) => e.type !== 'boat');
    for (const e of obj.entities) if (e.type === 'quay') { e.tradeOff = false; delete e.route; delete e.boatId; delete e.lastTrip; }
    const g3 = deserialize(d, JSON.stringify(obj));
    const q3 = [...g3.s.entities.values()].find((e) => e.type === 'quay');
    assert.equal(g3.s.players[1].resources.copper, 0, 'migração 3 → 4: cobre zerado');
    assert.equal(q3.route, 'mountains', 'troca ligada vira a rota das montanhas');
    g3.s.players[1].resources.food = 500;
    runTicks(g3, 60);
    assert.ok(boatOf(g3, q3), 'o cais despacha o barco da rota herdada');
  });

  it('missão 1: objetivo do cobre e evento de Dilmun; carga perdida dispara o evento da incursão; os dados validam', async () => {
    const { g, q, boat } = await withQuay();
    startCampaign(g, 'first_cities', 'm1');
    assert.ok(setRoute(g, q, 'dilmun').ok);
    assert.ok(until(g, stateIs(boat, 'out'), 100) && until(g, stateIs(boat, 'docked')));
    runTicks(g, 10);
    assert.equal(g.s.campaign.objectives.copper, 'done', 'objetivo opcional do cobre');
    assert.ok(g.s.campaign.fired.includes('dilmun'), 'evento histórico de Dilmun');
    assert.ok(!g.s.campaign.fired.includes('raid'));
    assert.ok(setRoute(g, q, 'elam').ok);
    g.s.rng.s = seedFor((v) => v < 0.25);
    assert.ok(until(g, stateIs(boat, 'out'), 100) && until(g, stateIs(boat, 'docked')));
    runTicks(g, 10);
    assert.ok(g.s.campaign.fired.includes('raid'), 'evento da incursão elamita');
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    for (const r of Object.values(d.trade.routes)) assert.ok(d.history.entries[r.historyRef], r.historyRef);
  });
});

describe('Campanha: progressão, herança e perspectiva', () => {
  const C = 'first_cities';
  const res = (o) => ({ won: true, victoryType: 'conquest', minutes: 15, perspective: 'lagash', techs: [], objectives: {}, ...o });

  it('progresso: a missão seguinte abre com resultado da anterior; vitória, derrota e tentativas ficam guardadas; o perfil grava e lê', async () => {
    const d = await data();
    const p = { missions: {} };
    assert.equal(missionState(d, p, C, 'm1'), 'available');
    assert.equal(missionState(d, p, C, 'm2'), 'locked');
    assert.equal(nextOpenMission(d, p, C).id, 'm1');
    recordResult(p, C, 'm1', res({ victoryType: 'treaty', minutes: 18.2, techs: ['writing', 'irrigation'], objectives: { fed: 'done', copper: 'done', oath: 'done', win: 'done', civilians: 'failed' } }));
    assert.equal(missionState(d, p, C, 'm1'), 'done');
    assert.equal(missionState(d, p, C, 'm2'), 'available');
    assert.equal(missionState(d, p, C, 'm3'), 'locked');
    assert.equal(missionResult(p, C, 'm1').attempts, 1);
    recordResult(p, C, 'm1', res({ won: false, victoryType: null, minutes: 9 }));
    assert.equal(missionState(d, p, C, 'm1'), 'lost');
    assert.equal(missionResult(p, C, 'm1').attempts, 2, 'tentativas somam');
    assert.equal(missionState(d, p, C, 'm2'), 'available', 'a derrota também abre a seguinte (transição)');
    assert.ok(!campaignComplete(d, p, C));
    recordResult(p, C, 'm2', res({ victoryType: 'monument', perspective: 'umma', minutes: 20 }));
    recordResult(p, C, 'm3', res({ won: false, victoryType: null, perspective: 'umma', minutes: 12 }));
    assert.ok(campaignComplete(d, p, C));
    assert.equal(nextOpenMission(d, p, C), null);
    assert.equal(nextMission(d, C, 'm3'), null);
    assert.equal(nextMission(d, C, 'm1').id, 'm2');
    const key = 'cls.campaign.test';
    saveCampaign(p, key);
    const back = loadCampaign(key);
    clearCampaign(key);
    assert.deepEqual(back.missions, p.missions, 'o perfil guarda o progresso');
    assert.deepEqual(loadCampaign(key).missions, {}, 'apagado');
  });

  it('herança: técnicas da missão anterior saem mais baratas e rápidas, objetivos cumpridos deixam estoque; a IA e quem muda de cidade não herdam', async () => {
    const d = await data();
    const p = { missions: {} };
    recordResult(p, C, 'm1', res({ techs: ['writing', 'irrigation', 'nope'], objectives: { fed: 'done', copper: 'done', civilians: 'failed', explore: 'done' } }));
    const L = legacyFor(d, p, C, 'm2', 'lagash');
    assert.deepEqual(L.techs, ['writing', 'irrigation'], 'só técnicas que existem');
    assert.deepEqual(L.bonuses, { food: 40, copper: 20 }, 'só objetivos cumpridos com bônus');
    assert.equal(L.prev.victoryType, 'conquest');
    assert.ok(!L.prev.switched);
    assert.equal(legacyFor(d, p, C, 'm1', 'lagash'), null, 'a primeira missão não herda');
    const S = legacyFor(d, p, C, 'm2', 'umma');
    assert.ok(S.prev.switched && S.techs.length === 0 && Object.keys(S.bonuses).length === 0, 'outra cidade: nada se herda');
    const g = createGame(d, 'lu_canal', { seed: 2400 });
    for (const i of [1, 2]) g.s.players[i].controller = 'none';
    const base = getCost(g, 1, 'tech', 'writing');
    startCampaign(g, C, 'm2', { player: 1, legacy: L });
    const p1 = g.s.players[1];
    assert.equal(p1.resources.food, 240, 'estoque herdado');
    assert.equal(p1.resources.copper, 20);
    assert.ok(knownByLegacy(g, 1, 'writing') && knownByLegacy(g, 1, 'irrigation') && !knownByLegacy(g, 1, 'citystate'));
    assert.equal(getCost(g, 1, 'tech', 'writing').food, Math.round(base.food * 0.8), 'custo −20%');
    assert.ok(Math.abs(researchTimeMult(g, 1, 'writing') - 0.75) < 1e-9, 'tempo −25%');
    assert.equal(researchTimeMult(g, 2, 'writing'), 1, 'a IA não herda');
    assert.deepEqual(g.s.campaign.prev, L.prev);
    const g2 = deserialize(d, serialize(g));
    assert.ok(knownByLegacy(g2, 1, 'writing'), 'a herança sobrevive ao salvamento');
    p1.techs.writing = true;
    assert.ok(!knownByLegacy(g, 1, 'writing'), 'pesquisada, deixa de ser herança');
  });

  it('o resultado anterior dispara o evento certo da missão: vitória por tratado, derrota, ou troca de cidade', async () => {
    const d = await data();
    const run = async (result, faction, player) => {
      const p = { missions: {} };
      recordResult(p, C, 'm1', res(result));
      const g = createGame(d, 'lu_canal', { seed: 2400, perspective: player });
      for (const i of [1, 2]) g.s.players[i].controller = 'none';
      startCampaign(g, C, 'm2', { player, legacy: legacyFor(d, p, C, 'm2', faction) });
      runTicks(g, 100);
      return g.s.campaign.fired.filter((id) => id.startsWith('prev_'));
    };
    assert.deepEqual(await run({ victoryType: 'treaty' }, 'lagash', 1), ['prev_treaty']);
    assert.deepEqual(await run({ won: false, victoryType: null }, 'lagash', 1), ['prev_defeat']);
    assert.deepEqual(await run({ won: false, victoryType: null }, 'umma', 2), ['prev_switch']);
    assert.deepEqual(await run({ victoryType: 'conquest' }, 'umma', 2), ['prev_switch']);
    const g0 = createGame(d, 'lu_canal', { seed: 2400 });
    for (const i of [1, 2]) g0.s.players[i].controller = 'none';
    startCampaign(g0, C, 'm2', {});
    runTicks(g0, 100);
    assert.deepEqual(g0.s.campaign.fired.filter((id) => id.startsWith('prev_')), [], 'sem missão anterior, nenhum');
  });

  it('transição de perspectiva: o humano conduz Umma, a IA conduz Lagash com o governante da missão, e os objetivos valem para Umma', async () => {
    const d = await data();
    const g = createGame(d, 'lagash_umma', { seed: 2450, perspective: 2 });
    assert.equal(g.s.players[2].controller, 'human');
    assert.equal(g.s.players[1].controller, 'ai');
    assert.equal(humanPid(g), 2);
    assert.equal(g.s.players[1].ruler, 'eannatum');
    assert.equal(g.s.players[2].ruler, 'enakale');
    startCampaign(g, C, 'm1', { player: 2 });
    assert.equal(g.s.campaign.player, 2);
    const cp = campaignParams(g, 2);
    assert.equal(cp.you, 'fac.umma');
    assert.equal(cp.rival, 'fac.lagash');
    assert.equal(cp.ruler, d.rulers.rulers.enakale.nameKey);
    g.s.players[2].techs.irrigation = true;
    runTicks(g, 15);
    assert.equal(g.s.campaign.objectives.irrigation, 'done', 'objetivo avaliado para Umma');
    runTicks(g, 600);
    assert.ok(g.s.ai && g.s.ai[1], 'a IA de Lagash decide');
    assert.ok(buildings(g, 1).length > 1 || units(g, 1).length > 4, 'a IA de Lagash constrói ou treina');
    const g1 = createGame(d, 'lagash_umma', { seed: 2450 });
    assert.equal(humanPid(g1), 1);
    assert.equal(g1.s.players[2].controller, 'ai', 'perspectiva padrão: nada muda');
  });

  it('dados da campanha: herança só de objetivos existentes, epílogo com fichas lidas, eventos do resultado anterior em cada missão seguinte', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const c = d.campaigns[C];
    for (const r of c.epilogue.refs) assert.ok(d.history.entries[r], r);
    assert.ok(d.history.entries['h.sargon'].sources.some((s) => s.verifiedBy === 'page') && d.history.entries['h.dynasty'].sources.every((s) => s.verifiedBy === 'page'));
    for (const m of c.missions.slice(1)) assert.ok(m.events.some((e) => e.id === 'prev_defeat') && m.events.some((e) => e.id === 'prev_switch') && m.events.some((e) => e.id === 'prev_treaty'), m.id);
    for (const obj of Object.keys(c.legacy.bonuses)) assert.ok(c.missions.some((m) => m.objectives.some((o) => o.id === obj)), obj);
  });
});

describe('Mapas maiores, trabalhadores ociosos e sinais no minimapa (rodada 26)', () => {
  const nodes = (g) => [...g.s.entities.values()].filter((e) => e.kind === 'node');
  const reach = (g, a, b) => {
    const p = findPath(g.s.map, a.x, a.y, { x0: b.x - 1, y0: b.y - 1, x1: b.x + 1, y1: b.y + 1, touch: true }, 40000);
    return !!p && !p.partial;
  };

  it('modo livre: quatro tamanhos e sete tipos, simétricos, com as cidades em terra e ligadas', async () => {
    const d = await data();
    const kinds = Object.keys(d.scenarios.free_procedural.mapVariants);
    assert.ok(['twoRivers', 'steppe', 'lakes'].every((k) => kinds.includes(k)), 'os três tipos novos');
    const count = {};
    for (const size of [72, 96, 128, 160]) for (const map of kinds) {
      const g = createGame(d, 'free_procedural', { seed: 4242, map, size });
      const { w, h, terrain } = g.s.map, label = `${map} ${size}`;
      assert.equal(w, size, label); assert.equal(h, size, label);
      let asym = 0;
      for (let i = 0; i < w * h; i++) if (terrain[i] !== terrain[w * h - 1 - i]) asym++;
      assert.equal(asym, 0, `${label}: tiles assimétricos`);
      const [a, b] = g.s.map.starts;
      for (const s of [a, b]) assert.ok(terrain[(s.y + 2) * w + s.x + 2] !== TERRAIN.WATER, `${label}: cidade em terra`);
      assert.ok(reach(g, { x: a.x + 2, y: a.y + 2 }, b), `${label}: caminho completo entre as cidades`);
      if (map === 'meanders') count[size] = { nodes: nodes(g).length, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    }
    assert.ok(count[96].nodes > count[72].nodes && count[128].nodes > count[96].nodes && count[160].nodes > 2 * count[72].nodes, JSON.stringify(count));
    assert.ok(count[160].dist > 1.8 * count[72].dist, 'as cidades se afastam no mapa maior');
  });

  it('o tamanho de sempre continua o mesmo mapa; a ilha do lago é Gu\'edena e se alcança a pé', async () => {
    const d = await data();
    const t = d.scenarios.free_procedural.map;
    assert.equal(scaledTemplate(t, t.size), t, 'o pequeno é o template sem mudança');
    const a = createGame(d, 'free_procedural', { seed: 4242 }), b = createGame(d, 'free_procedural', { seed: 4242, size: 72 });
    assert.equal(a.s.map.terrain.join(''), b.s.map.terrain.join(''));
    assert.equal(JSON.stringify(nodes(a).map((e) => [e.type, e.x, e.y])), JSON.stringify(nodes(b).map((e) => [e.type, e.x, e.y])));
    for (const size of [72, 128]) {
      const g = createGame(d, 'free_procedural', { seed: 99, map: 'lakes', size });
      const gu = g.s.map.guedena, m = g.s.map;
      assert.ok(gu && gu.r >= 4, `${size}: a ilha tem Gu'edena`);
      assert.ok(m.terrain[gu.y * m.w + gu.x] !== TERRAIN.WATER, `${size}: o centro da ilha é terra`);
      let water = 0;
      for (let y = gu.y - gu.r - 4; y <= gu.y + gu.r + 4; y++) for (let x = gu.x - gu.r - 4; x <= gu.x + gu.r + 4; x++) if (m.terrain[y * m.w + x] === TERRAIN.WATER) water++;
      assert.ok(water > 20, `${size}: há lago em volta`);
      const s = m.starts[0];
      assert.ok(reach(g, { x: s.x + 2, y: s.y + 2 }, gu), `${size}: a ilha se alcança pelos vaus`);
    }
    // Salvar e carregar num mapa maior devolve o mesmo mapa e segue igual.
    const g = createGame(d, 'free_procedural', { seed: 99, map: 'lakes', size: 128 });
    for (const pid of [1, 2]) g.s.players[pid].controller = 'ai';
    runTicks(g, 600);
    const g2 = deserialize(d, serialize(g));
    assert.equal(g2.s.map.w, 128);
    assert.deepEqual(g2.s.map.guedena, g.s.map.guedena);
    assert.deepEqual(g2.s.map.starts, g.s.map.starts);
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g), 'carregar no mapa de 128 segue igual');
  });

  it('Dois rios: a margem da cidade fica livre e a IA ergue campos e soldados (Médio, semente 3)', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 3, map: 'twoRivers', size: 96, difficulty: 'normal' });
    for (const pid of [1, 2]) g.s.players[pid].controller = 'ai';
    runTicks(g, 6000);
    for (const pid of [1, 2]) {
      const farms = buildings(g, pid).filter((b) => b.type === 'farm').length;
      const soldiers = units(g, pid).filter((u) => g.data.units[u.type].class === 'infantry' || g.data.units[u.type].class === 'vehicle').length;
      assert.ok(farms >= 6, `lado ${pid}: ${farms} campos aos 10 min (antes da correção, 4 e sem comida)`);
      assert.ok(soldiers > 0, `lado ${pid}: soldados aos 10 min`);
    }
  });

  it('depósito avançado: com a madeira de perto acabada, a IA ergue um depósito junto aos bosques distantes', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 5, map: 'meanders', size: 128, difficulty: 'normal' });
    g.s.players[1].controller = 'ai';
    const home = buildings(g, 1)[0], hc = { x: home.x + 1.5, y: home.y + 1.5 };
    place(g, 'storehouse', 1, home.x + 4, home.y - 1);
    for (const e of [...g.s.entities.values()]) if (e.kind === 'node' && e.type === 'tree' && Math.hypot(e.x - hc.x, e.y - hc.y) < 17) removeEntity(g, e);
    const ws = [];
    for (let i = 0; i < 8; i++) ws.push(spawn(g, 'worker', 1, home.x - 2 + (i % 4), home.y + 4 + (i >> 2)));
    Object.assign(g.s.players[1].resources, { food: 800, wood: 800, clay: 400 });
    // Como no jogo: o bosque de perto acabou e os lenhadores seguiram para a árvore seguinte, longe.
    const far = [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === 'tree').sort((a, b) => Math.hypot(a.x - hc.x, a.y - hc.y) - Math.hypot(b.x - hc.x, b.y - hc.y))[0];
    enqueue(g, { type: 'gather', player: 1, unitIds: ws.slice(0, 4).map((w) => w.id), targetId: far.id });
    runTicks(g, 1500);
    const stores = buildings(g, 1).filter((b) => b.type === 'storehouse');
    const trees = [...g.s.entities.values()].filter((e) => e.kind === 'node' && e.type === 'tree');
    const forward = stores.filter((b) => Math.hypot(b.x - hc.x, b.y - hc.y) > 14 && trees.some((t) => Math.hypot(t.x - b.x, t.y - b.y) <= 6));
    assert.ok(forward.length >= 1, `depósitos: ${stores.map((b) => Math.round(Math.hypot(b.x - hc.x, b.y - hc.y))).join(', ')} tiles de casa`);
    assert.ok(stores.length <= 5, 'no máximo cinco depósitos');
  });

  it('trabalhadores ociosos: só os do jogador, sem ordem e em terra', async () => {
    const g = await newGame();
    const mine = units(g, 1).filter((e) => e.type === 'worker');
    assert.ok(mine.length >= 3);
    for (const e of mine) e.order = null;
    assert.equal(idleWorkers(g, 1).length, mine.length);
    mine[0].order = { type: 'move', x: mine[0].x + 1, y: mine[0].y };
    mine[1].aboard = 999999;
    assert.equal(idleWorkers(g, 1).length, mine.length - 2);
    assert.ok(idleWorkers(g, 1).every((e) => e.owner === 1 && e.type === 'worker'));
    assert.equal(idleWorkers(g, 2).every((e) => e.owner === 2), true);
  });

  it('inimigos à vista: soldados perto das nossas obras contam; civis, longe, névoa, trégua e paz não', async () => {
    const g = await newGame();
    const c = buildings(g, 1)[0];
    for (let i = 0; i < 3; i++) spawn(g, 'spearman', 2, c.x + 4 + i, c.y + 6);
    const me = g.s.players[1];
    me.visible.fill(1);
    assert.equal(enemiesNear(g, 1).length, 3);
    spawn(g, 'worker', 2, c.x + 5, c.y + 5);
    const far = g.s.map.starts[1];
    spawn(g, 'spearman', 2, far.x + 2, far.y + 2);
    assert.equal(enemiesNear(g, 1).length, 3, 'trabalhador inimigo e soldado em casa não contam');
    me.visible.fill(0);
    assert.equal(enemiesNear(g, 1).length, 0, 'sob a névoa não conta');
    me.visible.fill(1);
    g.s.diplomacy = g.s.diplomacy || {};
    g.s.diplomacy.truceUntil = g.s.tick + 100;
    assert.equal(enemiesNear(g, 1).length, 0, 'na trégua, nada');
    const p = await newGame({ scenario: 'en_stockton' });
    const pc = buildings(p, 1)[0];
    for (let i = 0; i < 3; i++) spawn(p, 'spearman', 2, pc.x + 4 + i, pc.y + 6);
    p.s.players[1].visible.fill(1);
    assert.equal(enemiesNear(p, 1).length, 0, 'capítulo 5: corrida sem guerra');
  });

  it('minimapa: sinais próximos se juntam, a configuração filtra, no máximo dez e somem com o tempo', () => {
    const mm = new Minimap(document.createElement('canvas'));
    mm.ox = 0; mm.oy = 0; mm.k = 1;
    mm.ping('attack', 10, 10, 1000);
    mm.ping('attack', 12, 11, 1500);
    assert.equal(mm.pings.length, 1, 'mesmo tipo a menos de 6 tiles: um só sinal');
    assert.equal(mm.pings[0].t0, 1500, 'renovado');
    mm.ping('built', 10, 10, 1600);
    assert.equal(mm.pings.length, 2, 'outro tipo no mesmo lugar: outro sinal');
    let arcs = 0;
    const ctx = new Proxy({}, { get: (t, k) => (k === 'arc' ? () => { arcs++; } : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    mm.mode = 'off'; mm.drawPings(ctx, 1700);
    assert.equal(arcs, 0, 'desligado');
    mm.mode = 'attacks'; mm.drawPings(ctx, 1700);
    const war = arcs; arcs = 0;
    mm.mode = 'all'; mm.drawPings(ctx, 1700);
    assert.ok(war > 0 && arcs > war, `só ataques desenha menos (${war} × ${arcs})`);
    for (let i = 0; i < 12; i++) mm.ping('built', 30 + i * 8, 30, 1800 + i);
    assert.equal(mm.pings.length, 10, 'no máximo dez sinais');
    assert.ok(mm.alerts.length <= 8, 'no máximo oito avisos guardados');
    assert.equal(mm.recent(1900)[0].x, 30 + 11 * 8, 'o mais novo primeiro');
    assert.ok(mm.pinged('built', 118, 30, 6, 1000, 1900));
    assert.ok(!mm.pinged('sighted', 10, 10, 6, 1000, 1900));
    mm.drawPings(ctx, 1000000);
    assert.equal(mm.pings.length, 0, 'os sinais somem');
    assert.equal(mm.recent(1000000).length, 0, 'e o último minuto fica vazio');
    mm.ping('city', 5, 5, 0); mm.clear();
    assert.equal(mm.pings.length + mm.alerts.length, 0, 'nova partida começa limpa');
  });
});

// Modo livre dos capítulos 2 a 5 (rodada 28): cenários que estendem uma missão (data/scenarios.json, `extends`,
// resolvidos por core/data.js resolveScenarios), sem campanha nem roteiro, com o lado escolhido (perspective).
describe('Modo livre dos capítulos 2 a 5 (rodada 28)', () => {
  const FREE = ['free_ak', 'free_mlk', 'free_mlg', 'free_in', 'free_jp', 'free_en'];

  it('cada cenário livre herda mapa, jogadores, início e vitória da missão-base, sem campanha, roteiro, clima fixo nem semente', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const loc = {};
    for (const l of ['pt-BR', 'en']) loc[l] = await (await fetch('../data/locales/' + l + '.json')).json();
    for (const id of FREE) {
      const s = d.scenarios[id], b = d.scenarios[s.base];
      assert.ok(b && !b.base, `${id}: base ${s.base}`);
      assert.equal(s.mode, 'alternative', id);
      for (const k of ['campaign', 'script', 'climate', 'seed', 'extends']) assert.equal(s[k], undefined, `${id}: sem ${k}`);
      assert.deepEqual(s.map, b.map, `${id}: o mapa da missão`);
      assert.deepEqual(s.players, b.players, `${id}: os mesmos jogadores e governantes`);
      assert.deepEqual(s.start, b.start, `${id}: o mesmo início`);
      assert.deepEqual(s.victory, b.victory, `${id}: a mesma vitória`);
      assert.equal(s.chapter, b.chapter, id);
      for (const k of [s.menuKey, s.titleKey, s.introKey, s.simKey]) for (const l of ['pt-BR', 'en']) assert.ok(k && loc[l][k], `${id}: texto ${k} em ${l}`);
    }
    assert.ok(FREE.every((id) => d.scenarios[id].chapter >= 2), 'capítulos 2 a 5');
    assert.ok(new Set(FREE.map((id) => d.scenarios[id].chapter)).size === 4, 'os quatro capítulos');
  });

  it('a resolução apaga chaves com null, guarda a base, não muda a missão e recusa base que não existe', () => {
    const data0 = { scenarios: { m: { chapter: 2, seed: 7, campaign: ['c', 'm1'], map: { size: 88 } }, f: { extends: 'm', seed: null, campaign: null, mode: 'alternative' }, x: { extends: 'nada' } } };
    resolveScenarios(data0);
    assert.deepEqual(data0.scenarios.f, { chapter: 2, map: { size: 88 }, mode: 'alternative', base: 'm' });
    assert.equal(data0.scenarios.m.seed, 7, 'a missão fica como era');
    data0.scenarios.f.map.size = 1;
    assert.equal(data0.scenarios.m.map.size, 88, 'cópia, não a mesma referência');
    assert.equal(data0.scenarios.x.extends, 'nada', 'sem base: fica para a conferência acusar');
  });

  it('o jogador conduz o lado escolhido e a IA o outro, nos dois lados de cada mapa', async () => {
    const d = await data();
    for (const id of FREE) for (const perspective of [1, 2]) {
      const g = createGame(d, id, { seed: 5, perspective });
      const human = g.s.players.findIndex((p) => p && p.controller === 'human');
      assert.equal(human, perspective, `${id}, lado ${perspective}`);
      assert.equal(g.s.players[3 - perspective].controller, 'ai', `${id}: a IA do outro lado`);
      assert.equal(g.s.mode, 'alternative');
      assert.equal(g.s.campaign == null, true, `${id}: sem campanha`);
    }
  });

  it('a semente muda o mapa da missão; a mesma semente repete; salvar e carregar segue igual', async () => {
    const d = await data();
    const a = createGame(d, 'free_ak', { seed: 1 }), b = createGame(d, 'free_ak', { seed: 2 }), c = createGame(d, 'free_ak', { seed: 1 });
    assert.notEqual(a.s.map.terrain.join(''), b.s.map.terrain.join(''), 'outra semente, outros rios');
    assert.equal(a.s.map.terrain.join(''), c.s.map.terrain.join(''), 'mesma semente, mesmo mapa');
    const g = createGame(d, 'free_mlg', { seed: 9, perspective: 2 });
    for (const pid of [1, 2]) g.s.players[pid].controller = 'ai';
    runTicks(g, 600);
    const g2 = deserialize(d, serialize(g));
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g), 'carregar a partida livre de Mali segue igual');
  });
});

// Condutas da IA (rodada 29; data/conducts.json; core/conducts.js): na partida livre, a IA segue a construtora, a guerreira ou
// a mercadora, sorteada pela semente ou escolhida; a conduta muda os parâmetros do nível, nunca recursos, visão ou reação.
describe('Condutas da IA (rodada 29)', () => {
  const has = (obj, path) => path.split('.').reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : undefined), obj) !== undefined;

  it('os dados das condutas se conferem: sorteio, textos, ficha e passos sobre parâmetros que existem', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const C = d.conducts;
    assert.deepEqual(C.random, ['builder', 'warrior', 'merchant']);
    assert.equal(C.conducts.balanced.ai.length + C.conducts.balanced.industry.length, 0, 'a equilibrada não muda nada');
    const loc = {};
    for (const l of ['pt-BR', 'en']) loc[l] = await (await fetch('../data/locales/' + l + '.json')).json();
    // Parâmetros que só a conduta cria (sem ela valem o número que o código já usava).
    const NEW = { ai: ['tabletWorkers', 'trade.exchangeHigh', 'trade.exchangeLow', 'trade.caravanWood', 'trade.caravanFood', 'diplomacy.treatyRatio', 'diplomacy.demandRatio'], industry: ['ironLow'] };
    for (const [id, c] of Object.entries(C.conducts)) {
      for (const k of [c.nameKey, c.descKey, c.peaceDescKey].filter(Boolean)) for (const l of ['pt-BR', 'en']) assert.ok(loc[l][k], `${id}: ${k} em ${l}`);
      assert.ok(d.history.entries[c.historyRef], `${id}: ficha`);
      for (const [path] of c.ai) {
        assert.ok(NEW.ai.includes(path) || Object.values(DIFFICULTY).some((L) => has(L, path)), `${id}: ${path} existe em algum nível`);
        assert.ok(!['think', 'reads'].includes(path.split('.')[0]), `${id}: a conduta não muda a reação nem a leitura do rival`);
      }
      for (const [path] of c.industry) assert.ok(NEW.industry.includes(path) || Object.values(INDUSTRY).some((L) => has(L, path)), `${id}: ${path} existe na IA do capítulo 5`);
    }
    const h = d.history.entries['h.conducts'];
    assert.ok(h.en && h.certainty === 'low' && h.sources.filter((x) => x.verifiedBy === 'page').length >= 5 && h.sources.every((x) => x.verifiedBy !== 'unchecked'), 'ficha com fontes conferidas e certeza baixa');
  });

  it('a conduta muda os parâmetros dentro do nível, sem mexer na tabela do nível nem ligar o que o nível desliga', async () => {
    const d = await data();
    const N = DIFFICULTY.normal, before = JSON.stringify(N);
    const [B, W, Mc] = ['builder', 'warrior', 'merchant'].map((id) => applyConduct(N, d.conducts.conducts[id].ai));
    assert.equal(JSON.stringify(N), before, 'a tabela do nível fica como era');
    assert.ok(W.firstAttack < N.firstAttack && W.barracksAt < N.barracksAt && W.armyPerMin > N.armyPerMin && W.waveEvery < N.waveEvery && W.barracks2At > 0, 'guerreira: quartel, exército e ondas mais cedo');
    assert.ok(W.walls.at > N.walls.at && W.maxWorkers < N.maxWorkers && W.trade.marketAt > N.trade.marketAt, 'guerreira: muralha, Mercado e trabalhadores para depois');
    assert.ok(B.firstAttack > N.firstAttack && B.baseWave > N.baseWave && B.walls.at < N.walls.at && B.monumentAfter < N.monumentAfter && B.maxWorkers > N.maxWorkers, 'construtora: cresce e mura antes, ataca depois e maior');
    assert.ok(Mc.trade.marketAt < N.trade.marketAt && Mc.trade.exchangeLow > 60 && Mc.diplomacy.treatyRatio < 1.5 && Mc.attackRatio > N.attackRatio && Mc.tabletWorkers < 12, 'mercadora: Mercado, trocas e tratado antes, ataque só com folga');
    assert.deepEqual(W.posts.slice(0, 2), ['captain', 'general']);
    assert.equal(Mc.posts[0], 'merchant');
    assert.equal(B.decrees.realm, 'kingsWorks');
    assert.ok(B.armyPerMin < N.armyPerMin && B.armyMax < N.armyMax, 'construtora: exército menor, as obras primeiro');
    for (const L of [B, W, Mc]) { assert.equal(L.think, N.think); assert.deepEqual(L.reads, N.reads); }
    const Em = applyConduct(DIFFICULTY.easy, d.conducts.conducts.merchant.ai), Ew = applyConduct(DIFFICULTY.easy, d.conducts.conducts.warrior.ai);
    assert.equal(Em.guedenaAt, Infinity, 'o fácil continua sem ir à planície');
    assert.equal(Ew.counter, null, 'nem contra-ataca');
    assert.equal(Em.attackRatio, 0, 'e segue atacando às cegas');
    // No difícil a conduta vale pela metade (data/conducts.json, strength): ele já joga no limite da comida, e com a
    // conduta inteira perdia para o normal equilibrado (medido na rodada 29).
    assert.equal(d.conducts.strength.hard, 0.5);
    assert.equal(applyConduct(N, d.conducts.conducts.warrior.ai, 0.5).maxWorkers, 20.9, 'metade do passo: 0,9 vira 0,95');
    // E o plano de ataque do difícil fica como é (data/conducts.json, fixed): quartel, ataques, ondas e exército.
    const gh = createGame(d, 'free_procedural', { seed: 3, difficulty: 'hard', conduct: 'builder' });
    const H = DIFFICULTY.hard, Lh = levelOf(gh, 2);
    for (const k of ['barracksAt', 'firstAttack', 'waveEvery', 'baseWave', 'armyPerMin', 'armyMax', 'attackRatio']) assert.equal(Lh[k], H[k], `construtora no difícil: ${k} do nível`);
    assert.equal(Lh.walls.at, H.walls.at - 90, 'o resto vale pela metade: a muralha 1,5 min antes');
    assert.equal(Lh.think, H.think);
  });

  it('o sorteio pela semente repete, usa as três condutas, vai só para a IA e não toca o gerador da partida', async () => {
    const d = await data();
    const seen = new Set();
    for (let sd = 1; sd <= 30; sd++) { const c = resolveConduct(d, 'random', sd, 2); assert.equal(resolveConduct(d, 'random', sd, 2), c); seen.add(c); }
    assert.deepEqual([...seen].sort(), ['builder', 'merchant', 'warrior']);
    assert.equal(resolveConduct(d, 'warrior', 1, 2), 'warrior');
    assert.equal(resolveConduct(d, 'nada', 1, 2), undefined);
    const g = createGame(d, 'free_procedural', { seed: 11, conduct: 'random' }), g0 = createGame(d, 'free_procedural', { seed: 11 });
    assert.equal(g.s.players[2].conduct, resolveConduct(d, 'random', 11, 2), 'a IA recebe a sorteada');
    assert.equal(g.s.players[1].conduct, undefined, 'o jogador não tem conduta');
    assert.equal(g0.s.players[2].conduct, undefined, 'sem a escolha, a IA das campanhas');
    assert.equal(g.s.rng.s, g0.s.rng.s);
    assert.equal(g.s.map.terrain.join(''), g0.s.map.terrain.join(''), 'o mesmo mapa');
    const g2 = createGame(d, 'free_ak', { seed: 11, conduct: 'merchant', perspective: 2 });
    assert.equal(g2.s.players[1].conduct, 'merchant', 'pelo outro lado, a conduta vai para a IA do lado 1');
    assert.equal(g2.s.players[2].conduct, undefined);
  });

  it('campanhas, tutorial e partidas sem escolha seguem com a IA de antes', async () => {
    const d = await data();
    for (const id of ['lagash_umma', 'ak_sargon', 'jp_sakai', 'tutorial']) {
      const g = createGame(d, id, { seed: 3 });
      for (const p of g.s.players) if (p) assert.equal(p.conduct, undefined, id);
    }
    const g = createGame(d, 'free_procedural', { seed: 3 });
    assert.equal(levelOf(g, 2), DIFFICULTY.normal, 'a mesma tabela, sem cópia');
    g.s.players[2].conduct = 'balanced';
    assert.equal(levelOf(g, 2), DIFFICULTY.normal, 'a equilibrada é a das campanhas');
    g.s.players[2].conduct = 'warrior';
    assert.notEqual(levelOf(g, 2), DIFFICULTY.normal);
    assert.equal(levelOf(g, 2), levelOf(g, 2), 'a cópia é guardada: a IA pergunta a cada decisão');
  });

  it('na partida, a guerreira ataca antes, a construtora mura antes e ataca depois, a mercadora ergue o Mercado antes', async () => {
    const d = await data();
    const run = (c) => {
      const g = createGame(d, 'free_procedural', { seed: 5, conduct: c });
      const S = {};
      while (g.s.tick < 12 * 600 && !g.s.winner) {
        step(g); g.events.length = 0;
        if (g.s.tick % 50) continue;
        const t = g.s.tick / 600, M = g.s.ai && g.s.ai[2];
        if (M && M.wave >= 1 && S.wave == null) S.wave = t;
        for (const e of g.s.entities.values()) {
          if (e.owner !== 2 || e.kind !== 'building') continue;
          if (S.market == null && e.type === 'market' && e.complete) S.market = t;
          if (S.wall == null && g.data.buildings[e.type].wall) S.wall = t;
        }
      }
      return S;
    };
    const N = run('balanced'), W = run('warrior'), B = run('builder'), Mc = run('merchant');
    assert.ok(N.wave && W.wave && W.wave < N.wave - 1, `guerreira: primeira onda aos ${W.wave} min, equilibrada aos ${N.wave}`);
    assert.ok(N.wall && B.wall && B.wall < N.wall, `construtora: primeira muralha aos ${B.wall} min, equilibrada aos ${N.wall}`);
    assert.ok(!B.wave || B.wave > N.wave + 1, `construtora: primeira onda depois (${B.wave})`);
    assert.ok(N.market && Mc.market && Mc.market < N.market - 1, `mercadora: Mercado aos ${Mc.market} min, equilibrada aos ${N.market}`);
  });

  it('salvar e carregar mantém a conduta e a partida segue igual', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 21, conduct: 'warrior' });
    g.s.players[1].controller = 'ai';
    runTicks(g, 900);
    const g2 = deserialize(d, serialize(g));
    assert.equal(g2.s.players[2].conduct, 'warrior');
    assert.equal(g2.s.players[1].conduct, undefined);
    runTicks(g, 900); runTicks(g2, 900);
    assert.equal(stateHash(g2), stateHash(g));
  });

  it('no capítulo 5 a conduta muda a corrida entre companhias, sem mexer na tabela do nível', async () => {
    const d = await data();
    const g = createGame(d, 'free_en', { seed: 4, conduct: 'builder' });
    assert.equal(g.s.players[2].conduct, 'builder');
    const N = INDUSTRY.normal, before = JSON.stringify(N);
    const L = conductParams(g, 2, N, 'industry');
    assert.equal(L.stations, N.stations + 1); assert.equal(L.railBatch, N.railBatch + 4); assert.equal(L.crew, N.crew + 2);
    g.s.players[2].conduct = 'merchant';
    const Lm = conductParams(g, 2, N, 'industry');
    assert.ok(Lm.pactAt < N.pactAt && Lm.pactEvery < N.pactEvery && Lm.ironLow === 60);
    g.s.players[2].conduct = 'warrior';
    const Lw = conductParams(g, 2, N, 'industry');
    assert.equal(Lw.more, 0); assert.equal(Lw.workers[1], N.workers[1] + 1); assert.ok(Lw.techAt < N.techAt);
    assert.equal(JSON.stringify(N), before, 'a tabela fica como era');
    runTicks(g, 1200);
    assert.ok(g.s.entities.size > 0 && !g.s.winner, 'a corrida segue com a conduta');
  });
});

// Quatro jogadores (rodada 30; data/scenarios.json free_four; core/map.js generateMap4; core/teams.js): o mapa gira de
// quarto em quarto de volta, as equipes decidem quem é inimigo, a diplomacia fica de fora e quem perde a sede sai.
describe('Quatro cidades (rodada 30)', () => {
  it('o mapa de quatro é simétrico a cada quarto de volta, com os inícios girados e a ilha no meio', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    for (const size of [128, 160]) {
      const g = createGame(d, 'free_four', { seed: 4, size });
      const m = g.s.map, n = m.w;
      assert.equal(n, size);
      let asym = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.terrain[y * n + x] !== m.terrain[x * n + (n - 1 - y)]) asym++;
      assert.equal(asym, 0, `${size}: terreno igual girado`);
      const nodes = new Set([...g.s.entities.values()].filter((e) => e.kind === 'node').map((e) => e.type + ':' + e.x + ',' + e.y));
      for (const k of nodes) { const [t, xy] = k.split(':'); const [x, y] = xy.split(',').map(Number); assert.ok(nodes.has(t + ':' + (n - 1 - y) + ',' + x), `${size}: recurso ${k} girado`); }
      for (let i = 1; i < 4; i++) assert.deepEqual([m.starts[i].x, m.starts[i].y], [n - 1 - m.starts[i - 1].y, m.starts[i - 1].x], `${size}: início ${i + 1}`);
      assert.equal(m.guedena.x, (n - 1) / 2);
      assert.ok(m.terrain[Math.round(m.guedena.y) * n + Math.round(m.guedena.x)] === TERRAIN.PLAIN, 'a ilha no meio');
    }
    const g72 = createGame(d, 'free_four', { seed: 4 });
    assert.equal(g72.s.map.w, 128, 'sem tamanho, o Grande (minSize)');
    assert.equal(createGame(d, 'free_procedural', { seed: 4 }).s.map.w, 72, 'o de duas cidades segue como era');
  });

  it('equipes: no dois contra dois, Lagash e Uruk contra Umma e Ur; no todos contra todos, cada um por si; com dois, o de sempre', async () => {
    const d = await data();
    const duo = createGame(d, 'free_four', { seed: 4, teams: 'duo' }), ffa = createGame(d, 'free_four', { seed: 4 }), two = createGame(d, 'lagash_umma', { seed: 4 });
    assert.deepEqual(duo.s.players.slice(1).map((p) => p.faction + ':' + p.team), ['lagash:A', 'urukEd:A', 'umma:B', 'ur:B']);
    assert.ok(allied(duo, 1, 2) && allied(duo, 3, 4) && hostile(duo, 1, 3) && hostile(duo, 2, 4) && !hostile(duo, 1, 2));
    assert.deepEqual(enemiesOf(duo, 1), [3, 4]); assert.deepEqual(alliesOf(duo, 1), [2]);
    assert.deepEqual(enemiesOf(ffa, 1), [2, 3, 4]); assert.deepEqual(alliesOf(ffa, 1), []);
    assert.ok(hostile(two, 1, 2) && !hostile(two, 1, 0) && !hostile(two, 1, 1) && allied(two, 2, 2));
    assert.equal(teamOf(two, 2), 2, 'sem equipe, o jogador é a própria equipe');
  });

  it('com quatro cidades não há diplomacia; com duas, há', async () => {
    const d = await data();
    const four = createGame(d, 'free_four', { seed: 4 }), two = createGame(d, 'lagash_umma', { seed: 4 });
    assert.equal(diplomacyOn(four), false); assert.equal(diplomacyOn(two), true);
    const st = proposalStatus(four, 1, 'truce');
    assert.ok(!st.ok && st.reasons[0].key === 'why.dipFour');
    assert.ok(!d.scenarios.free_four.victory.includes('treaty'));
  });

  it('aliados não se atacam e veem o que o outro vê; no todos contra todos, lutam', async () => {
    const d = await data();
    for (const teams of ['duo', 'ffa']) {
      const g = createGame(d, 'free_four', { seed: 4, teams });
      const a = spawn(g, 'spearman', 1, 64.5, 110.5), b = spawn(g, 'spearman', 2, 65.5, 110.5);
      const hpA = a.hp, hpB = b.hp;   // a vida do começo (outros testes mexem nos dados compartilhados)
      updateFog(g);
      assert.equal(g.s.players[2].visible[Math.floor(a.y) * g.s.map.w + Math.floor(a.x)] === 1, true);
      const far = Math.floor(100) * g.s.map.w + Math.floor(100);   // perto da sede de Lagash, longe de Uruk
      assert.equal(g.s.players[2].visible[far], teams === 'duo' ? 1 : 0, `${teams}: a visão da aliada`);
      const cmd = applyCommand(g, { type: 'attack', player: 1, unitIds: [a.id], targetId: b.id });
      assert.equal(cmd.ok, teams === 'ffa', `${teams}: ordem de ataque ao lado`);
      runTicks(g, 60);
      const hurt = !!(a.hp < hpA || b.hp < hpB || a.dead || b.dead);
      assert.equal(hurt, teams === 'ffa', `${teams}: ${teams === 'duo' ? 'aliados em paz' : 'rivais lutam'} (vida ${a.hp}/${b.hp}, ordens ${JSON.stringify(a.order)} ${JSON.stringify(b.order)}, perto ${[...g.s.entities.values()].filter((e) => e.kind === 'unit' && Math.hypot(e.x - 65, e.y - 110.5) < 8).map((e) => e.owner + e.type).join(',')})`);
    }
  });

  it('quem perde a sede sai da partida, que segue; vence a última aliança ou a última cidade', async () => {
    const d = await data();
    const seat = (g, pid) => [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === pid);
    const g = createGame(d, 'free_four', { seed: 4, teams: 'duo' });
    removeEntity(g, seat(g, 3)); runTicks(g, 10);
    assert.ok(g.s.players[3].defeated && !g.s.winner, 'Umma saiu, a partida segue');
    assert.equal([...g.s.entities.values()].filter((e) => e.owner === 3).length, 0, 'o que era de Umma se desfez');
    removeEntity(g, seat(g, 4)); runTicks(g, 10);
    assert.ok(allied(g, g.s.winner, 1) && g.s.victoryType === 'conquest', 'vence a aliança de Lagash e Uruk');
    const f = createGame(d, 'free_four', { seed: 4 });
    for (const pid of [2, 3]) removeEntity(f, seat(f, pid));
    runTicks(f, 10);
    assert.ok(!f.s.winner, 'duas de pé: segue');
    removeEntity(f, seat(f, 4)); runTicks(f, 10);
    assert.equal(f.s.winner, 1);
  });

  it('as quatro cidades procuram lugar no referencial girado: a mesma obra no mesmo lugar, girado', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', { seed: 4 });
    updateFog(g);   // a busca só considera o terreno explorado
    const n = g.s.map.w, rotB = (p, sz) => ({ x: n - p.y - sz, y: p.x });
    const homes = [1, 2, 3, 4].map((pid) => center([...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === pid)));
    for (const type of ['house', 'barracks', 'farm']) {
      const sz = g.data.buildings[type].size;
      const spots = [1, 2, 3, 4].map((pid) => findSpot(g, pid, type, homes[pid - 1], 3, 12));
      assert.ok(spots.every(Boolean), `${type}: há lugar`);
      for (let i = 1; i < 4; i++) assert.deepEqual(spots[i], rotB(spots[i - 1], sz), `${type}: P${i + 1}`);
    }
  });

  it('as quatro cidades muram os vaus da borda do quadrante no mesmo lugar, girado', async () => {
    const d = await data();
    for (const seed of [1, 9]) {
      const g = createGame(d, 'free_four', { seed });
      updateFog(g);
      const n = g.s.map.w;
      const canon = (pid) => {
        const home = center([...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === pid));
        return wallSites(g, pid, home).map((sites) => sites.map((st) => { let x = st.x, y = st.y; for (let k = 0; k < pid - 1; k++) [x, y] = [y, n - 1 - x]; return x + ',' + y + (st.gate ? 'G' : ''); }).sort().join(' ')).sort();
      };
      const c1 = canon(1);
      assert.ok(c1.length >= 4, `semente ${seed}: travessias nas duas bordas`);
      for (let pid = 2; pid <= 4; pid++) assert.deepEqual(canon(pid), c1, `semente ${seed}: P${pid} mura como P1, girado`);
    }
  });

  it('salvar e carregar a partida de quatro mantém as equipes e segue igual', async () => {
    const d = await data();
    const g = createGame(d, 'free_four', { seed: 6, teams: 'duo' });
    for (let pid = 1; pid <= 4; pid++) g.s.players[pid].controller = 'ai';
    runTicks(g, 600);
    const g2 = deserialize(d, serialize(g));
    assert.deepEqual(g2.s.players.slice(1).map((p) => p.team), ['A', 'A', 'B', 'B']);
    assert.equal(g2.s.map.starts.length, 4);
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g));
  });
});

describe('Relevo (rodada 31)', () => {
  const nodesOf = (g) => [...g.s.entities.values()].filter((e) => e.kind === 'node').map((e) => e.type + '@' + e.x + ',' + e.y).sort();
  const linkedStarts = (m) => {
    const n = m.w, s0 = m.starts[0], seen = new Uint8Array(n * m.h), q = [s0.y * n + s0.x];
    seen[q[0]] = 1;
    for (let h = 0; h < q.length; h++) {
      const x = q[h] % n, y = (q[h] - x) / n;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= n || ny >= m.h) continue;
        const k = ny * n + nx;
        if (!seen[k] && m.terrain[k] !== TERRAIN.WATER && m.terrain[k] !== TERRAIN.ROCK) { seen[k] = 1; q.push(k); }
      }
    }
    return { all: m.starts.every((s) => seen[s.y * n + s.x]), seen };
  };

  it('sem pedir relevo, o modo livre sai plano como antes, e com Plano também', async () => {
    const d = await data();
    for (const size of [72, 128]) {
      const a = createGame(d, 'free_procedural', { seed: 11, size });
      const b = createGame(d, 'free_procedural', { seed: 11, size, relief: 'flat' });
      assert.ok(!a.s.map.hill && !a.s.map.passes, `${size}: sem camada de colinas`);
      assert.ok(![...a.s.map.terrain].includes(TERRAIN.ROCK), `${size}: sem pedra`);
      assert.deepEqual([...b.s.map.terrain], [...a.s.map.terrain]);
      assert.deepEqual(nodesOf(b), nodesOf(a));
    }
    const c = createGame(d, 'ak_sargon', { seed: 3, relief: 'hills' });
    assert.ok(!c.s.map.hill, 'cenário sem relevo no modelo não ganha relevo');
  });

  it('com relevo, os mapas de dois e de quatro saem simétricos, ligados, com passos livres e sem recurso na pedra', async () => {
    const d = await data();
    const cases = [];
    for (const size of [72, 96, 128, 160]) for (const map of ['meanders', 'lakes', 'twoRivers', 'steppe']) cases.push(['free_procedural', size, map, false]);
    for (const size of [128, 160]) for (const map of ['meanders', 'canal', 'steppe']) cases.push(['free_four', size, map, true]);
    for (const [scn, size, map, four] of cases) for (const seed of [1, 2]) {
      const g = createGame(d, scn, { seed, size, map, relief: 'hills' });
      const m = g.s.map, n = m.w, tag = `${scn} ${size} ${map} s${seed}`;
      let asym = 0, rock = 0;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = y * n + x, j = four ? x * n + (n - 1 - y) : (n - 1 - y) * n + (n - 1 - x);
        if (m.terrain[i] === TERRAIN.ROCK) rock++;
        if (m.terrain[i] !== m.terrain[j] || m.hill[i] !== m.hill[j]) asym++;
      }
      assert.equal(asym, 0, `${tag}: simétrico`);
      assert.ok(rock > 0, `${tag}: há crista`);
      const { all, seen } = linkedStarts(m);
      assert.ok(all, `${tag}: as cidades se ligam por terra`);
      const per = m.passes.filter((p) => p.side === 1).length;
      assert.ok(per >= 2, `${tag}: ao menos dois passos por cidade (${per})`);
      assert.equal(m.passes.length, per * (four ? 4 : 2), `${tag}: os passos dos outros lados`);
      for (const p of m.passes) {
        const t = m.terrain[p.y * n + p.x];
        assert.ok(t !== TERRAIN.ROCK && t !== TERRAIN.WATER && seen[p.y * n + p.x], `${tag}: passo em (${p.x}, ${p.y}) livre e ligado`);
        assert.equal(m.hill[p.hy * n + p.hx], 1, `${tag}: colina do passo em (${p.hx}, ${p.hy})`);
      }
      for (const e of g.s.entities.values()) {
        if (e.kind !== 'node') continue;
        assert.notEqual(m.terrain[e.y * n + e.x], TERRAIN.ROCK, `${tag}: recurso na pedra`);
        for (const p of m.passes) assert.ok(Math.hypot(e.x - p.x, e.y - p.y) > 2, `${tag}: recurso no passo (${p.x}, ${p.y})`);
      }
      for (const s of m.starts) for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) assert.notEqual(m.terrain[(s.y + dy) * n + s.x + dx], TERRAIN.ROCK, `${tag}: pedra colada na cidade`);
    }
  });

  it('a crista não se atravessa: a busca de caminho passa pelo passo', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 5, size: 96, relief: 'hills' });
    const m = g.s.map, n = m.w;
    const i = [...m.terrain.keys()].find((k) => m.terrain[k] === TERRAIN.ROCK);
    assert.ok(!isPassable(m, i % n, Math.floor(i / n)), 'pedra não se pisa');
    const mid = m.passes.find((p) => p.side === 1 && p.kind === 'mid');
    const path = findPath(m, mid.x, mid.y - 3, { x0: mid.x, y0: mid.y + 3, x1: mid.x, y1: mid.y + 3, touch: false });
    assert.ok(path && !path.partial, 'atravessa pelo passo');
    for (const pt of path) assert.notEqual(m.terrain[Math.floor(pt.y) * n + Math.floor(pt.x)], TERRAIN.ROCK);
    const s = m.starts[0], t = m.starts[1];
    const far = findPath(m, s.x, s.y + 3, { x0: t.x, y0: t.y - 3, x1: t.x, y1: t.y - 3, touch: true });
    assert.ok(far && !far.partial, 'as duas cidades se alcançam');
  });

  it('na colina se vê mais longe', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 5, size: 96, relief: 'hills' });
    const m = g.s.map, n = m.w;
    for (const e of [...g.s.entities.values()]) if (e.owner === 1) removeEntity(g, e);
    const p = m.passes.find((q) => q.side === 1 && q.kind === 'mid');
    const u = spawn(g, 'spearman', 1, p.hx + 0.5, p.hy + 0.5);
    const sight = g.data.units.spearman.sight, bonus = g.data.combat.relief.sight;
    assert.equal(m.hill[p.hy * n + p.hx], 1);
    updateFog(g);
    const vis = (x, y) => g.s.players[1].visible[y * n + x] === 1;
    assert.ok(vis(p.hx + sight + 1, p.hy), `da colina enxerga ${sight + 1} tiles`);
    assert.ok(!vis(p.hx + sight + bonus + 1, p.hy), 'mas não além do bônus');
    // fora da colina, o mesmo soldado enxerga só a visão dele
    let flat = null;
    for (let y = 10; y < n - 10 && !flat; y++) for (let x = 10; x < n - 10 && !flat; x++) {
      let ok = true;
      for (let dx = -2; dx <= sight + 2 && ok; dx++) { const k = y * n + x + dx; if (m.hill[k] || m.terrain[k] === TERRAIN.WATER || m.terrain[k] === TERRAIN.ROCK) ok = false; }
      if (ok) flat = { x, y };
    }
    u.x = flat.x + 0.5; u.y = flat.y + 0.5;
    updateFog(g);
    assert.ok(vis(flat.x + sight - 1, flat.y) && !vis(flat.x + sight + 1, flat.y), 'embaixo, a visão de sempre');
  });

  it('da colina quem atira alcança mais quem está embaixo, e o golpe de cima vale mais', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 5, size: 96, relief: 'hills' });
    const m = g.s.map, n = m.w, R = g.data.combat.relief;
    for (const e of [...g.s.entities.values()]) if (e.kind === 'unit') removeEntity(g, e);
    // um tile de colina com o chão a leste fora dela, livre por 5 tiles
    let edge = null;
    for (let i = 0; i < n * n && !edge; i++) {
      const x = i % n;
      if (!m.hill[i] || x + 6 >= n) continue;
      let ok = true;
      for (let dx = 1; dx <= 5; dx++) { const k = i + dx; if (m.hill[k] || m.terrain[k] === TERRAIN.WATER || m.terrain[k] === TERRAIN.ROCK || m.terrain[k] === TERRAIN.MARSH || m.occ[k]) ok = false; }
      if (ok) edge = { x, y: (i - x) / n };
    }
    assert.ok(edge, 'há borda de colina com chão livre a leste');
    const sl = spawn(g, 'slinger', 1, edge.x + 0.5, edge.y + 0.5);
    const far = spawn(g, 'spearman', 2, edge.x + 0.5 + 4.6, edge.y + 0.5);
    assert.equal(hillRange(g, sl, far, g.data.units.slinger.range), R.range);
    assert.equal(hillMult(g, sl, far), R.downhill);
    assert.equal(hillMult(g, far, sl), R.uphill);
    exploreAll(g, 1); updateFog(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [sl.id], targetId: far.id });
    for (let k = 0; k < 40 && !(g.s.projectiles || []).length; k++) step(g);
    assert.ok((g.s.projectiles || []).length > 0, 'atira de 4,6 tiles, além do alcance de 4');
    assert.ok(Math.abs(sl.x - (edge.x + 0.5)) < 0.01, 'sem sair da colina');
    // golpe corpo a corpo: de cima 25% a mais, de baixo 20% a menos
    removeEntity(g, sl); removeEntity(g, far); g.s.projectiles = [];
    const top = spawn(g, 'spearman', 1, edge.x + 0.5, edge.y + 0.5), low = spawn(g, 'spearman', 2, edge.x + 1.5, edge.y + 0.5);
    const base = g.data.units.spearman.attack - g.data.units.spearman.armor, hp = g.data.units.spearman.hp;
    updateFog(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [top.id], targetId: low.id });
    let first = null, back = null;
    for (let k = 0; k < 60 && (first === null || back === null); k++) {
      step(g);
      if (first === null && low.hp < hp) first = hp - low.hp;
      if (back === null && top.hp < hp) back = hp - top.hp;
    }
    assert.ok(Math.abs(first - Math.round(base * R.downhill * 10) / 10) < 1e-9, `de cima: ${first}`);
    assert.ok(Math.abs(back - Math.round(base * R.uphill * 10) / 10) < 1e-9, `de baixo: ${back}`);
  });

  it('a IA reúne os soldados na colina do passo e não ergue obra dentro de um passo', async () => {
    const d = await data();
    for (const [scn, size] of [['free_procedural', 96], ['free_four', 128]]) {
      const g = createGame(d, scn, { seed: 3, size, relief: 'hills' });
      const m = g.s.map, n = m.w;
      exploreAll(g, 1); updateFog(g);
      const home = center([...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1));
      const r = hillRally(g, 1, home, home);
      assert.ok(r && m.hill[Math.floor(r.y) * n + Math.floor(r.x)] === 1, `${scn}: ponto de reunião na colina`);
      assert.ok(m.passes.some((p) => p.side === 1 && p.hx + 0.5 === r.x && p.hy + 0.5 === r.y), `${scn}: a colina de um passo próprio`);
      const sz = g.data.buildings.house.size;
      for (const p of m.passes.filter((q) => q.side === 1)) {
        const spot = findSpot(g, 1, 'house', { x: p.x + 0.5, y: p.y + 0.5 }, 0, 6);
        if (!spot) continue;
        for (const q of m.passes) {
          const nx = Math.max(spot.x, Math.min(q.x, spot.x + sz - 1)), ny = Math.max(spot.y, Math.min(q.y, spot.y + sz - 1));
          assert.ok(Math.hypot(nx - q.x, ny - q.y) > 2.5, `${scn}: casa em (${spot.x}, ${spot.y}) fecharia o passo (${q.x}, ${q.y})`);
        }
      }
    }
  });

  it('salvar e carregar mantém colinas e passos e a partida segue igual', async () => {
    const d = await data();
    const g = createGame(d, 'free_procedural', { seed: 8, size: 96, relief: 'hills' });
    g.s.players[1].controller = 'ai';
    runTicks(g, 600);
    const g2 = deserialize(d, serialize(g));
    assert.deepEqual([...g2.s.map.hill], [...g.s.map.hill]);
    assert.deepEqual(g2.s.map.passes, g.s.map.passes);
    runTicks(g, 600); runTicks(g2, 600);
    assert.equal(stateHash(g2), stateHash(g));
  });
});

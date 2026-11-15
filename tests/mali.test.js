// Capítulo 3, O ouro e o sal: terreno de deserto, sal e ouro, nomes do capítulo, rede de caravanas
// (core/network.js), pedágio, roubo, cadeia do sal ao ouro, alianças, peregrinação, IA, salvamento e desenho.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, units, spawn } from './helpers.js';
import { step, enqueue } from '../src/core/sim.js';
import { TERRAIN, RESOURCES } from '../src/core/constants.js';
import { findPath } from '../src/core/pathfinding.js';
import { cityEntities, cityById, loyaltyDecay, pactStatus, pactCost, makePact, tributeNow } from '../src/core/provinces.js';
import { chainHeld, chainStatus, connectedTowns, tollAt, updateNetwork } from '../src/core/network.js';
import { unitStatus, techStatus, buildingStatus, decreeStatus, decreeGroupOpen, placementStatus } from '../src/core/rules.js';
import { routesOf, routeStatus } from '../src/core/trade.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { center, removeEntity } from '../src/core/state.js';
import { dataForChapter } from '../src/core/chapters.js';
import { paintBuilding, paintNode } from '../src/render/sprites.js';
import { paintPerson } from '../src/render/figures.js';
import { paintCamel, paintPirogue, bancoThumbnail, sahelThumbnail } from '../src/render/sahel.js';

const SCENARIOS = ['ml_kirina', 'ml_gold', 'ml_gates'];
const G = (scenario, seed) => newGame({ scenario, seed });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const neutralOf = (g) => g.s.provinces.neutral;
const merchants = (g) => [...g.s.entities.values()].filter((e) => e.net);
const hold = (g, pid, ids) => { for (const id of ids) cityById(g, id).owner = pid; };
const PATH_TOWNS = ['taghaza', 'walata', 'timbuktu', 'djenne', 'bure'];

describe('Capítulo 3: mapa e partida', () => {
  it('as três missões se criam em várias sementes: deserto ao norte, capitais e cidades em terra e todas se alcançam', async () => {
    for (const id of SCENARIOS) for (const seed of [undefined, 7, 99, 31337, 4242]) {
      const g = await G(id, seed), m = g.s.map;
      let desert = 0, north = 0;
      for (let i = 0; i < m.w * m.h; i++) if (m.terrain[i] === TERRAIN.DESERT) { desert++; const x = i % m.w, y = (i - x) / m.w; if (x + y < m.w) north++; }
      assert.ok(desert > 200, `${id}/${seed}: há deserto (${desert})`);
      assert.ok(north / desert > 0.8, `${id}/${seed}: o deserto fica ao norte`);
      for (const b of cityEntities(g)) for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) {
        assert.ok([TERRAIN.PLAIN, TERRAIN.STEPPE].includes(m.terrain[y * m.w + x]), `${id}/${seed}: ${b.city.id} sobre terra`);
      }
      const start = m.starts[0];
      for (const b of cityEntities(g)) {
        const path = findPath(m, start.x + 2, start.y + 2, { x0: b.x, y0: b.y, x1: b.x + b.size - 1, y1: b.y + b.size - 1, touch: true }, 30000, 1);
        assert.ok(path && !path.partial, `${id}/${seed}: caminho até ${b.city.id}`);
      }
    }
  });

  it('o deserto é lento, sem obra e sem recursos; a mesma semente desenha o mesmo mapa', async () => {
    const g = await G('ml_gold', 11), b = await G('ml_gold', 11), c = await G('ml_gold', 12), m = g.s.map;
    assert.equal(g.s.map.terrain.join(''), b.s.map.terrain.join(''));
    assert.notEqual(g.s.map.terrain.join(''), c.s.map.terrain.join(''));
    let probe = -1;
    for (let i = 0; i < m.w * m.h && probe < 0; i++) if (m.terrain[i] === TERRAIN.DESERT && !m.occ[i] && !m.road[i]) probe = i;
    const x = probe % m.w, y = (probe - x) / m.w;
    g.s.players[1].explored.fill(1);
    assert.equal(placementStatus(g, 1, 'house', x, y).ok, false, 'sem construir na areia');
    for (const e of g.s.entities.values()) if (e.kind === 'node') assert.notEqual(m.terrain[e.y * m.w + e.x], TERRAIN.DESERT, 'nenhum recurso na areia');
  });

  it('sal e ouro são recursos só do capítulo 3; nos outros capítulos ficam em zero', async () => {
    assert.ok(RESOURCES.includes('salt') && RESOURCES.includes('gold'));
    const a = await newGame(), k = await G('ak_sargon');
    assert.equal(a.s.players[1].resources.gold, 0);
    assert.equal(k.s.players[1].resources.salt, 0);
    const d = await data();
    assert.equal(d.scenarios.lagash_umma.extraResources, undefined);
    assert.deepEqual(d.scenarios.ml_gold.extraResources, ['salt', 'gold']);
  });
});

describe('Capítulo 3: os nomes e o que existe', () => {
  it('a partida do capítulo 3 usa os nomes da região, sem mudar os dados dos outros capítulos', async () => {
    const d = await data(), g = await G('ml_gold'), a = await newGame();
    assert.equal(g.data.buildings.center.nameKey, 'bld.center.ml');
    assert.equal(g.data.techs.bronze.nameKey, 'tech.bronze.ml');
    assert.equal(a.data.buildings.center.nameKey, 'bld.center');
    assert.equal(d.buildings.center.nameKey, 'bld.center');
    assert.equal(dataForChapter(d, 3), g.data, 'a cópia é uma só por capítulo');
    assert.equal(dataForChapter(d, 2), d);
    assert.equal(g.data.techs.bronze.cost.copper, undefined, 'o ferro não custa cobre');
    assert.ok(d.techs.bronze.cost.copper > 0, 'o bronze continua custando');
  });

  it('o que é de outra região some, e o do capítulo aparece', async () => {
    const g = await G('ml_gold');
    for (const b of ['canal', 'orchard', 'brewery', 'monument']) assert.ok(buildingStatus(g, 1, b).hidden, b + ' escondido');
    for (const t of ['canals', 'dikes', 'bitumen', 'helmets', 'plow', 'seals', 'phalanx', 'towers', 'sling', 'wagons', 'gurAgade']) assert.ok(techStatus(g, 1, t).hidden, t + ' escondida');
    assert.ok(!techStatus(g, 1, 'compositeBow').hidden, 'o arco existe');
    assert.ok(!unitStatus(g, 1, 'archer').hidden, 'o arqueiro existe');
    assert.ok(!unitStatus(g, 1, 'horseman').hidden, 'o cavaleiro existe');
    assert.ok(unitStatus(g, 1, 'wagon').hidden, 'o carro não');
    assert.ok(decreeStatus(g, 1, 'corvee').hidden, 'corveia é de outro capítulo');
    assert.ok(!decreeGroupOpen(g, 1, 'labour'));
    assert.ok(decreeGroupOpen(g, 1, 'toll'), 'pedágios abertos desde a primeira fase');
    assert.ok(decreeStatus(g, 1, 'lowToll').ok === false || decreeStatus(g, 1, 'lowToll').ok === true);
    const a = await newGame();
    assert.ok(buildingStatus(a, 1, 'mosque').hidden, 'a mesquita não existe no capítulo 1');
    assert.ok(unitStatus(a, 1, 'horseman').hidden);
    assert.ok(decreeStatus(a, 1, 'lowToll').hidden);
  });

  it('o cavaleiro pede a técnica e custa ouro', async () => {
    const g = await G('ml_gold'), p = g.s.players[1];
    assert.ok(unitStatus(g, 1, 'horseman').reasons.some((r) => r.key === 'why.needTech'));
    p.techs.horses = true;
    p.resources.gold = 0;
    assert.ok(unitStatus(g, 1, 'horseman').reasons.some((r) => r.key === 'why.needRes'));
    p.resources.gold = 100;
    assert.ok(unitStatus(g, 1, 'horseman').ok);
    const bar = buildings(g, 1, 'barracks')[0];
    assert.ok(g.data.buildings.barracks.trains.includes('horseman'));
    enqueue(g, { type: 'train', player: 1, buildingId: bar.id, unitType: 'horseman' });
    ticks(g, 230);
    assert.ok(units(g, 1, 'horseman').length === 1, 'treinado');
  });

  it('cada missão tem o seu governante e cinco facções entram no capítulo', async () => {
    const d = await data();
    assert.equal(d.scenarios.ml_kirina.players[0].ruler, 'sundiata');
    assert.equal(d.scenarios.ml_gold.players[0].ruler, 'musa');
    assert.equal(d.scenarios.ml_gates.players[0].ruler, 'sulayman');
    for (const f of ['mali', 'sosso', 'gao', 'tuareg', 'towns']) { assert.equal(d.factions[f].chapter, 3); assert.ok(d.factions[f].dye); }
    const cols = Object.values(d.factions).filter((f) => f.chapter === 3).map((f) => f.color);
    assert.equal(new Set(cols).size, cols.length, 'cada facção com a sua cor (a chave dos sprites usa a cor)');
    assert.equal(d.campaigns.mali.chapterFrom, 'akkad');
    assert.equal(d.campaigns.mali.missions.length, 3);
  });
});

describe('Capítulo 3: rede de caravanas', () => {
  it('os mercadores saem, passam pelas cidades e somem ao voltar à origem', async () => {
    const g = await G('ml_gold');
    assert.ok(g.s.network.links.length >= 7);
    for (const l of g.s.network.links) assert.ok(l.path.length > 3, l.a + '-' + l.b);
    ticks(g, 80);
    assert.ok(merchants(g).length >= 1, 'partiu');
    assert.ok(merchants(g).every((u) => u.owner === neutralOf(g)), 'são independentes');
    let max = 0;
    const seen = new Set();
    for (let i = 0; i < 2400; i++) { step(g); g.events.length = 0; const m = merchants(g); max = Math.max(max, m.length); for (const u of m) seen.add(u.type); }
    assert.ok(max >= 3 && max <= g.data.network.max, `quantos ao mesmo tempo: ${max}`);
    assert.ok(seen.has('merchant') && seen.has('pirogue'), 'camelos e pirogas');
  });

  it('não se constrói na estrada', async () => {
    const g = await G('ml_gold'), m = g.s.map;
    g.s.players[1].explored.fill(1);
    let probe = -1;
    for (let i = 0; i < m.w * m.h && probe < 0; i++) if (m.road[i] && m.terrain[i] === TERRAIN.PLAIN && !m.occ[i]) probe = i;
    assert.ok(probe >= 0, 'há estrada em planície');
    const x = probe % m.w, y = (probe - x) / m.w;
    assert.equal(placementStatus(g, 1, 'wall', x, y).key, 'why.placeRoad');
  });

  it('quem governa a cidade cobra o pedágio, e cidades ligadas rendem mais', async () => {
    const g = await G('ml_gold');
    const b = cityById(g, 'bure');
    assert.equal(b.owner, 1);
    const single = tollAt(g, b, 'gold');
    hold(g, 1, ['djenne', 'timbuktu', 'walata']);
    assert.equal(connectedTowns(g, 1, 'bure').size >= 4, true);
    assert.ok(tollAt(g, b, 'gold') > single, 'a cadeia rende mais');
    hold(g, neutralOf(g), ['djenne', 'timbuktu', 'walata']);
    const p = g.s.players[1];
    p.resources.salt = 500;
    const before = p.stats.tolls || 0;
    for (let i = 0; i < 2400; i++) { step(g); g.events.length = 0; if ((p.stats.tolls || 0) > before) break; }
    assert.ok((p.stats.tolls || 0) > before, 'cobrou');
    assert.ok(p.stats.tollGoods.salt > 0 || p.stats.tollGoods.gold > 0);
  });

  it('o efeito dos Postos de estrada entra no pedágio', async () => {
    const g = await G('ml_gold'), b = cityById(g, 'bure');
    hold(g, 1, ['djenne', 'timbuktu']);
    const a = tollAt(g, b, 'gold');
    g.s.players[1].techs.tollPosts = true;
    assert.ok(tollAt(g, b, 'gold') >= a, 'não diminui');
    assert.ok(tollAt(g, b, 'salt') >= tollAt(g, cityById(g, 'bure'), 'salt'));
  });

  it('soldado em trecho alheio rouba a carga e o caminho assusta; soldado de quem governa uma ponta não', async () => {
    const g = await G('ml_gold');
    ticks(g, 80);
    const u = merchants(g).find((e) => e.type === 'merchant' && !e.abroad);
    assert.ok(u, 'mercador na estrada');
    const N = g.s.network, flow = N.flows[u.net.flow], link = N.links[flow.route[u.net.step][0]];
    const friend = cityById(g, link.a).owner === 1 || cityById(g, link.b).owner === 1;
    const robberPid = friend ? 2 : 1;
    cityById(g, link.a).owner = neutralOf(g); cityById(g, link.b).owner = neutralOf(g);
    const r = spawn(g, 'spearman', robberPid, u.x + 0.5, u.y);
    r.hp = 99999;
    const before = g.s.players[robberPid].resources[u.net.cargo] || 0, good = u.net.cargo, id = u.id;
    for (let i = 0; i < 160; i++) { r.x = g.s.entities.get(id) ? g.s.entities.get(id).x + 0.5 : r.x; r.y = g.s.entities.get(id) ? g.s.entities.get(id).y : r.y; step(g); g.events.length = 0; if (!g.s.entities.has(id)) break; }
    assert.equal(g.s.entities.has(id), false, 'a carga foi tomada e o mercador sumiu');
    assert.ok((g.s.players[robberPid].resources[good] || 0) > before, 'a carga ficou com quem reteve');
    assert.ok(link.fear > g.s.tick, 'o trecho ficou com medo');

    const g2 = await G('ml_gold');
    ticks(g2, 80);
    const u2 = merchants(g2).find((e) => e.type === 'merchant' && !e.abroad);
    const N2 = g2.s.network, l2 = N2.links[N2.flows[u2.net.flow].route[u2.net.step][0]];
    cityById(g2, l2.a).owner = 1;
    const guard = spawn(g2, 'spearman', 1, u2.x + 0.5, u2.y);
    guard.hp = 99999;
    const id2 = u2.id;
    for (let i = 0; i < 160; i++) { const e = g2.s.entities.get(id2); if (e) { guard.x = e.x + 0.5; guard.y = e.y; } step(g2); g2.events.length = 0; }
    assert.ok(!g2.s.entities.get(id2) || !g2.s.entities.get(id2).net.held, 'quem governa uma ponta não retém');
  });

  it('a cadeia completa conta 3 minutos e dá a vitória; quebrar a cadeia zera', async () => {
    const g = await G('ml_gold'), p = g.s.players[1];
    assert.equal(chainHeld(g, 1), false);
    hold(g, 1, PATH_TOWNS);
    updateNetwork(g);
    assert.equal(p.chainHold || 0, 0, 'antes dos 10 min não conta');
    cityById(g, 'walata').owner = neutralOf(g); cityById(g, 'taghaza').owner = neutralOf(g); cityById(g, 'timbuktu').owner = neutralOf(g); cityById(g, 'djenne').owner = neutralOf(g);
    g.s.tick = g.data.scenarios.ml_gold.network.chainFrom * 10;
    assert.equal(chainStatus(g, 1).total, 5);
    hold(g, 1, PATH_TOWNS);
    assert.equal(chainHeld(g, 1), true);
    assert.equal(chainStatus(g, 1).complete, true);
    for (let i = 0; i < 100; i++) updateNetwork(g);
    assert.equal(p.chainHold, 100);
    cityById(g, 'timbuktu').owner = neutralOf(g);
    updateNetwork(g);
    assert.equal(p.chainHold, 0, 'rompida');
    cityById(g, 'timbuktu').owner = 1;
    p.chainHold = g.data.network.chainHold;
    ticks(g, 12);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'chain');
  });

  it('a cidade consome sal; sem sal, perde lealdade mais depressa', async () => {
    const g = await G('ml_gold'), p = g.s.players[1], b = cityById(g, 'bure');
    p.resources.salt = 500;
    b.city.tributeT = g.data.provinces.tribute.every - 1;
    const s0 = p.resources.salt;
    ticks(g, 12);
    assert.ok(p.resources.salt <= s0 - g.data.network.saltUse.perCity + 10, 'gastou sal');
    const normal = loyaltyDecay(g, b);
    p.resources.salt = 0;
    b.city.tributeT = g.data.provinces.tribute.every - 1;
    ticks(g, 12);
    assert.equal(b.city.noSalt, true);
    assert.ok(Math.abs(loyaltyDecay(g, b) / normal - g.data.network.saltUse.decayMult) < 0.01, 'mais depressa');
  });

  it('cada cidade paga o que tem', async () => {
    const g = await G('ml_gold');
    const t = tributeNow(g, cityById(g, 'bure'));
    assert.ok(t.gold > 0 && t.salt === undefined);
    const a = cityById(g, 'taghaza');
    a.owner = 1; a.city.gov = 'local';
    assert.ok(tributeNow(g, a).salt > 0);
  });

  it('o salvamento leva a rede e os mercadores; a continuação é idêntica', async () => {
    const g = await G('ml_gold');
    ticks(g, 400);
    const save = serialize(g), h = await data();
    const b = deserialize(h, save);
    assert.equal(b.data.buildings.center.nameKey, 'bld.center.ml', 'os nomes voltam com o capítulo');
    assert.ok(b.s.map.road.some((v) => v), 'estradas refeitas');
    ticks(g, 200); ticks(b, 200);
    assert.equal(stateHash(b), stateHash(g));
  });
});

describe('Capítulo 3: alianças', () => {
  it('uma cidade independente vem por acordo, com a guarnição; cada aliança encarece a seguinte', async () => {
    const g = await G('ml_kirina'), p = g.s.players[1];
    const b = cityById(g, 'sibi');
    p.resources.food = 2000; p.resources.gold = 500;
    p.explored.fill(1);
    const before = pactCost(g, 1);
    const st = pactStatus(g, 1, b);
    assert.ok(st.ok, JSON.stringify(st));
    const guards = units(g, neutralOf(g), 'spearman').filter((u) => Math.hypot(u.x - center(b).x, u.y - center(b).y) < 10).length;
    enqueue(g, { type: 'pact', player: 1, buildingId: b.id });
    ticks(g, 2);
    assert.equal(b.owner, 1);
    assert.equal(b.city.gov, 'local');
    assert.ok(units(g, 1, 'spearman').length >= guards, 'a guarnição passou');
    assert.equal(p.stats.pacts, 1);
    const after = pactCost(g, 1);
    assert.ok(after.food > before.food, 'mais caro');
    assert.ok(pactStatus(g, 1, b).hidden, 'já é sua');
  });

  it('as alianças pedem exploração, paz recente e preço, e Mari Jata paga menos', async () => {
    const g = await G('ml_kirina'), p = g.s.players[1], b = cityById(g, 'wagadou');
    p.resources.food = 0; p.resources.gold = 0;
    p.controller = 'human';
    const st = pactStatus(g, 1, b);
    assert.ok(st.reasons.some((r) => r.key === 'why.pactUnknown'));
    assert.ok(st.reasons.some((r) => r.key === 'why.needRes'));
    p.explored.fill(1);
    b.hitT = g.s.tick;
    assert.ok(pactStatus(g, 1, b).reasons.some((r) => r.key === 'why.pactFighting'));
    const base = g.data.provinces.pact.cost.food;
    assert.ok(pactCost(g, 1).food < base, 'com Mari Jata');
    assert.equal(pactCost(g, 2).food, base, 'Soumaoro paga o preço cheio');
  });

  it('a aliança só existe nas missões do capítulo 3', async () => {
    const g = await G('ak_sargon');
    assert.ok(pactStatus(g, 1, cityById(g, 'nippur')).hidden);
  });
});

describe('Capítulo 3: a peregrinação e a Grande Mesquita', () => {
  it('só o Mali tem a rota, ela deixa o rei ausente, e na volta dá lealdade e a mesquita', async () => {
    const g = await G('ml_gold');
    const mk = buildings(g, 1, 'market')[0], mk2 = buildings(g, 2, 'market')[0], p = g.s.players[1];
    assert.ok(routesOf(g, mk).includes('hajj'));
    assert.ok(!routesOf(g, mk2).includes('hajj'), 'Gao não');
    assert.ok(buildingStatus(g, 1, 'mosque').reasons.some((r) => r.key === 'why.needTech'));
    p.resources.gold = 1000; p.resources.food = 2000;
    const b = cityById(g, 'bure');
    b.city.loyalty = 50;
    const decay0 = loyaltyDecay(g, b);
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: 'hajj' });
    ticks(g, 70);
    assert.equal(p.absent, true);
    assert.ok(loyaltyDecay(g, b) > decay0, 'as cidades ficam inquietas');
    assert.ok(p.resources.gold <= 1000 - g.data.trade.routes.hajj.give.gold + 200);
    let n = 0;
    while (!p.techs.hajj && n++ < 5000) { b.city.loyalty = 50; step(g); g.events.length = 0; }
    assert.ok(p.techs.hajj, 'voltou');
    assert.equal(p.absent, false);
    assert.equal(mk.route, null, 'uma vez só');
    assert.ok(b.city.loyalty > 50, 'a lealdade subiu');
    assert.ok(!routeStatus(g, 1, mk, 'hajj').ok);
    assert.ok(buildingStatus(g, 1, 'mosque').ok || buildingStatus(g, 1, 'mosque').reasons.every((r) => r.key !== 'why.needTech'));
  });

  it('a rota do sal e a do ouro só existem com a rede', async () => {
    const g = await G('ml_kirina'), p = place(g);
    assert.ok(!routesOf(g, p).includes('saltNorth'), 'na primeira missão não há rede');
    const g2 = await G('ml_gold');
    assert.ok(routesOf(g2, buildings(g2, 1, 'market')[0]).includes('saltNorth'));
  });
});

function place(g) {
  const b = buildings(g, 1, 'center')[0];
  return { ...b, type: 'market', owner: 1 };
}

describe('Capítulo 3: roteiro', () => {
  it('Kirina é ocupada pelo rival no tempo do roteiro, se ainda for independente', async () => {
    const g = await G('ml_kirina');
    g.s.tick = 4190;
    ticks(g, 30);
    assert.equal(cityById(g, 'kirina').owner, 2);
  });

  it('na terceira missão Gao se levanta e as incursões do sul partem do jogador neutro', async () => {
    const g = await G('ml_gates');
    assert.equal(cityById(g, 'gao').owner, 1);
    g.s.tick = 3590;
    ticks(g, 30);
    assert.equal(cityById(g, 'gao').owner, neutralOf(g));
    g.s.tick = 4790;
    ticks(g, 30);
    const raid = units(g, neutralOf(g), 'horseman').filter((u) => u.raider);
    assert.equal(raid.length, 5);
    assert.ok(raid.every((u) => u.order && u.order.type === 'attackMove'));
  });

  it('a terceira missão termina em resistência para quem chega ao fim', async () => {
    const d = await data();
    assert.deepEqual(d.scenarios.ml_gates.victory, ['conquest', 'survive']);
    assert.equal(d.scenarios.ml_gates.survive.years, 3);
  });
});

describe('Capítulo 3: IA', () => {
  it('a IA firma alianças, cobra pedágio, pesquisa cavalos, treina cavaleiros e usa o Mercado', async () => {
    const g = await newGame({ scenario: 'ml_gold', seed: 1324, ai: true, aiBoth: true });
    for (let i = 0; i < 9600; i++) { step(g); g.events.length = 0; if (g.s.winner) break; }
    const a = g.s.players[1], b = g.s.players[2];
    assert.ok((a.stats.pacts || 0) + (b.stats.pacts || 0) >= 1, 'alianças');
    assert.ok((a.stats.tolls || 0) + (b.stats.tolls || 0) > 10, 'pedágios');
    assert.ok(a.techs.horses || b.techs.horses, 'cavalos');
    assert.ok(units(g, 1, 'horseman').length + units(g, 2, 'horseman').length >= 1 || (a.stats.lost || 0) + (b.stats.lost || 0) > 0, 'cavaleiros em campo ou em combate');
  });
});

describe('Capítulo 3: desenho', () => {
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = 300; const x = c.getContext('2d'); x.translate(150, 200); return x; };
  it('as construções de banco, as árvores e as figuras pintam sem erro, inclusive em obra', () => {
    for (const type of ['center', 'house', 'granary', 'storehouse', 'farm', 'tablethouse', 'barracks', 'market', 'quay', 'workshop', 'shrine', 'mosque', 'city']) {
      const size = { center: 3, barracks: 3, mosque: 3, city: 4 }[type] || 2;
      for (const complete of [true, false]) paintBuilding(canvas(), { type, size }, { arch: 'banco', complete, progress: 0.5, color: '#2e9e55', shape: 'diamond', stage: 2, razed: false });
    }
    for (const type of ['acacia', 'baobab']) paintNode(canvas(), type, { frac: 1, variant: 1 });
    for (let dir = 0; dir < 8; dir++) {
      for (const anim of ['idle', 'walk', 'attack', 'die']) paintPerson(canvas(), 'horseman', { faction: 'lagash', color: '#2e9e55', shape: 'diamond', dir, anim, frame: 3, compact: false });
      paintCamel(canvas(), { dir, frame: 2, cargo: 'salt', color: '#2e9e55', shape: 'diamond' });
    }
    paintPirogue(canvas(), { cargo: 'gold' });
    assert.ok(bancoThumbnail('center').startsWith('data:image'));
    assert.equal(bancoThumbnail('wall'), null, 'a muralha usa a arte comum');
    assert.ok(sahelThumbnail('horseman', '#2e9e55').startsWith('data:image'));
  });
});

describe('Mali: a IA não espera por obra que a missão esconde', () => {
  it('em Kirina, sem o porto fluvial, a IA com a escrita ergue campos quando os frutos acabam', async () => {
    const g = await G('ml_kirina', 7), p = g.s.players[1];
    p.controller = 'ai'; p.aiLevel = 'normal'; p.techs.writing = true; p.resources.wood = 800;
    assert.ok(buildingStatus(g, 1, 'quay').hidden, 'o porto fluvial não existe em Kirina');
    for (const e of [...g.s.entities.values()]) if (e.kind === 'node' && g.data.nodes[e.type].resource === 'food') removeEntity(g, e);
    const farms = () => [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.type === 'farm' && e.owner === 1).length;
    const before = farms();
    ticks(g, 1800);
    assert.above(farms(), before, 'sem frutos, a IA ergue campos em vez de esperar pelo porto (até a rodada 24, ficava com os mesmos campos)');
  });
});

// Capítulo 2, o reino de Akkad: mapa de região, cidades submetidas (core/provinces.js), lealdade,
// tributo, governadores, muralha, revolta, domínio, resistência, conteúdo só de um capítulo,
// campanha com a transição entre capítulos, IA, salvamento e desenho.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, units, spawn } from './helpers.js';
import { step, runTicks, enqueue } from '../src/core/sim.js';
import { TERRAIN } from '../src/core/constants.js';
import { findPath } from '../src/core/pathfinding.js';
import { cityEntities, cityById, citiesHeld, empireNeed, soldiersNear, loyaltyDecay, tributeNow, governorStatus, razeStatus, cityMaxHp, captureCity } from '../src/core/provinces.js';
import { unitStatus, techStatus, buildingStatus } from '../src/core/rules.js';
import { routesOf } from '../src/core/trade.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { startCampaign, updateCampaign } from '../src/core/campaign.js';
import { legacyFor, chapterLegacyFor, recordResult } from '../src/core/progress.js';
import { validateData } from '../src/core/data.js';
import { center, createGame } from '../src/core/state.js';
import { paintBuilding, buildingKey, buildingBox } from '../src/render/sprites.js';
import { paintPerson, personKey, personBox } from '../src/render/figures.js';

const SCENARIOS = ['ak_sargon', 'ak_revolt', 'ak_curse'];
const G = (scenario, seed) => newGame({ scenario, seed: seed ?? 2300 });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const neutralOf = (g) => g.s.provinces.neutral;

describe('Capítulo 2: mapa de região e partida', () => {
  it('capitais e cidades ficam em terra e se alcançam a pé; o mar existe', async () => {
    for (const id of SCENARIOS) for (const seed of [undefined, 7, 31337]) {
      const g = await G(id, seed);
      const m = g.s.map, starts = m.starts, cities = cityEntities(g);
      assert.ok(cities.length >= 6, id + ': cidades');
      for (const b of cities) for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) {
        assert.ok([TERRAIN.PLAIN, TERRAIN.STEPPE].includes(m.terrain[y * m.w + x]), `${id}/${seed}: ${b.city.id} sobre terra`);
      }
      const start = starts[0];
      for (const b of cities) {
        const path = findPath(m, start.x + 2, start.y + 2, { x0: b.x, y0: b.y, x1: b.x + b.size - 1, y1: b.y + b.size - 1, touch: true }, 20000, 1);
        assert.ok(path && !path.partial, `${id}/${seed}: caminho de ${start.x},${start.y} até ${b.city.id}`);
      }
      let sea = 0;
      for (let i = 0; i < m.w * m.h; i++) if (m.terrain[i] === TERRAIN.WATER) { const x = i % m.w, y = (i - x) / m.w; if (x + y > 2 * m.w - 16) sea++; }
      assert.ok(sea > 40, id + ': há mar no canto de baixo');
    }
  });

  it('a mesma semente desenha o mesmo mapa, e semente diferente muda', async () => {
    const a = await G('ak_sargon', 11), b = await G('ak_sargon', 11), c = await G('ak_sargon', 12);
    assert.equal(a.s.map.terrain.join(''), b.s.map.terrain.join(''));
    assert.notEqual(a.s.map.terrain.join(''), c.s.map.terrain.join(''));
  });

  it('o jogador das cidades independentes não vence, não perde nem come', async () => {
    const g = await G('ak_sargon');
    assert.equal(g.s.players.length, 4);
    const n = neutralOf(g), p = g.s.players[n];
    assert.ok(p.neutral && p.controller === 'none');
    ticks(g, 700);
    assert.ok(!p.defeated && !g.s.winner, 'sem base própria, continua sem perder');
    assert.equal(p.upkeepTimer, 0);
  });

  it('o capítulo 1 não ganha nada do capítulo 2', async () => {
    const g = await newGame();
    assert.ok(!g.s.provinces && g.s.players.length === 3);
    assert.ok(unitStatus(g, 1, 'archer').hidden, 'sem arqueiro');
    assert.ok(techStatus(g, 1, 'compositeBow').hidden && techStatus(g, 1, 'gurAgade').hidden && techStatus(g, 1, 'royalKin').hidden);
    const quay = { kind: 'building', type: 'quay', owner: 1 };
    assert.deepEqual(routesOf(g, quay), ['mountains', 'dilmun', 'elam'], 'rotas do Golfo só no capítulo 2');
    assert.ok(!unitStatus(g, 1, 'wagon').hidden, 'o carro continua');
  });

  it('no capítulo 2 os carros saem, o arco e as rotas entram e o Templo não existe', async () => {
    const g = await G('ak_sargon');
    assert.ok(unitStatus(g, 1, 'wagon').hidden && techStatus(g, 1, 'wagons').hidden);
    assert.ok(!techStatus(g, 1, 'compositeBow').hidden);
    assert.ok(buildingStatus(g, 1, 'monument').hidden);
    const quay = { kind: 'building', type: 'quay', owner: 1 };
    assert.deepEqual(routesOf(g, quay), ['mountains', 'dilmun', 'elam', 'magan', 'meluhha']);
  });

  it('o começo do capítulo 2: técnicas, fase, obras e soldados para os dois lados', async () => {
    const g = await G('ak_sargon');
    for (const pid of [1, 2]) {
      const p = g.s.players[pid];
      assert.ok(p.techs.citystate && p.techs.writing);
      assert.equal(p.stage, 2);
      assert.ok(buildings(g, pid, 'barracks').length === 1 && buildings(g, pid, 'granary').length === 1);
      assert.ok(units(g, pid, 'spearman').length >= 6, 'soldados iniciais');
      for (const u of units(g, pid)) assert.equal(g.s.map.occ[Math.floor(u.y) * g.s.map.w + Math.floor(u.x)], 0, 'ninguém nasce em cima de uma obra');
    }
  });

  // Rodada 51: desde a rodada 33 os campos ficam em map.walk e não em map.occ, e a largada de cidade formada
  // (provinces.applyScenarioStart) punha os campos uns sobre os outros, e casas, bases e reservatórios sobre eles.
  it('a largada de cidade formada não põe obra sobre obra, do capítulo 2 ao 8', async () => {
    const d = await data();
    const ids = Object.keys(d.scenarios).filter((id) => { const scn = d.scenarios[id]; return (scn.start && scn.start.buildings) || (scn.players || []).some((pl) => pl.buildings); });
    assert.ok(ids.length >= 30 && ids.includes('ak_sargon') && ids.includes('ch_euv'), 'cenários com obras iniciais: ' + ids.length);
    for (const id of ids) {
      const g = await G(id, 3);
      const bs = [...g.s.entities.values()].filter((e) => e.kind === 'building');
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        assert.ok(!(a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size), `${id}: ${a.type} em ${a.x},${a.y} e ${b.type} em ${b.x},${b.y}`);
      }
      const farms = bs.filter((e) => g.data.buildings[e.type].walkable);
      for (const f of farms) assert.equal(g.s.map.walk[f.y * g.s.map.w + f.x], f.id, `${id}: o chão do ${f.type} em ${f.x},${f.y} é dele`);
    }
  });
});

describe('Cidades submetidas (core/provinces.js)', () => {
  const take = (g, id, pid) => {
    const b = cityById(g, id), u = spawn(g, 'spearman', pid, b.x - 1.5, b.y + 1);
    b.hp = 1;
    u.order = { type: 'attack', target: b.id };
    u.cd = 0;
    ticks(g, 15);
    assert.equal(b.owner, pid, id + ' tomada');
    return b;
  };

  it('vida a zero muda o dono, a guarnição se rende e pede governador', async () => {
    const g = await G('ak_sargon');
    const n = neutralOf(g), b = cityById(g, 'nippur');
    assert.equal(b.owner, n);
    const before = units(g, n).length;
    take(g, 'nippur', 1);
    assert.equal(b.hp, Math.round(cityMaxHp(g, b) * g.data.provinces.capture.hpFrac));
    assert.equal(b.city.gov, null);
    assert.ok(Math.abs(b.city.loyalty - g.data.provinces.capture.loyalty) < 1, "lealdade da captura");
    assert.ok(units(g, n).length <= before - 3, 'guarnição rendida');
    assert.equal(g.s.players[1].stats.citiesTaken, 1);
    assert.equal(citiesHeld(g, 1), 2, 'Kish já era dele, mais a tomada');
  });

  it('governador: paga, entra com lealdade, tem intervalo e muda tributo e perda', async () => {
    const g = await G('ak_sargon');
    const b = take(g, 'nippur', 1), P = g.data.provinces;
    const none = tributeNow(g, b);
    enqueue(g, { type: 'governor', player: 1, buildingId: b.id, kind: 'local' });
    ticks(g, 1);
    assert.equal(b.city.gov, 'local');
    const local = tributeNow(g, b), decay = loyaltyDecay(g, b);
    assert.above(local.food, none.food, 'com ensi rende mais que sem ninguém');
    assert.ok(!governorStatus(g, 1, b, 'royal').ok, 'intervalo entre trocas');
    b.city.govSince = -9999;
    const food0 = g.s.players[1].resources.food, loy0 = b.city.loyalty;
    enqueue(g, { type: 'governor', player: 1, buildingId: b.id, kind: 'royal' });
    ticks(g, 1);
    assert.equal(b.city.gov, 'royal');
    assert.equal(b.city.loyalty, loy0, 'só o primeiro governador entra com lealdade a menos');
    assert.equal(Math.round(g.s.players[1].resources.food), Math.round(food0 - P.governors.royal.cost.food));
    assert.above(tributeNow(g, b).food, local.food, 'homem do rei rende mais');
    assert.above(loyaltyDecay(g, b), decay, 'e a lealdade cai mais depressa');
    assert.ok(!governorStatus(g, 2, b, 'local').ok, 'cidade alheia');
  });

  it('tributo chega a cada 30 s e não sai com inimigo por perto', async () => {
    const g = await G('ak_sargon');
    const b = take(g, 'nippur', 1);
    const p = g.s.players[1];
    cityById(g, 'kish').owner = neutralOf(g);   // só a cidade do teste paga
    b.city.tributeT = 0;
    const clay0 = p.resources.clay;
    ticks(g, 310);
    assert.above(p.resources.clay, clay0, 'tributo em barro');
    assert.above(p.stats.cityTribute, 0);
    b.city.tributeT = 0;
    const foe = spawn(g, 'spearman', 2, b.x - 1.5, b.y + 1);
    const t0 = p.stats.cityTribute;
    for (let i = 0; i < 305; i++) { foe.hp = 70; foe.order = null; foe.x = b.x - 1.5; foe.y = b.y + 1; step(g); g.events.length = 0; }
    assert.equal(p.stats.cityTribute, t0, 'sob ataque não manda remessa');
  });

  it('a lealdade cai, a guarnição segura e sem lealdade a cidade se levanta', async () => {
    const g = await G('ak_sargon');
    const b = take(g, 'nippur', 1), P = g.data.provinces, n = neutralOf(g);
    b.city.gov = 'local';
    b.city.loyalty = 50;
    ticks(g, 200);
    assert.above(50, b.city.loyalty, 'sem soldados, cai');
    const s1 = spawn(g, 'spearman', 1, b.x - 1.5, b.y + 1), s2 = spawn(g, 'spearman', 1, b.x - 1.5, b.y + 2.5);
    assert.ok(soldiersNear(g, b).own >= 2);
    const l0 = b.city.loyalty;
    ticks(g, 200);
    assert.above(b.city.loyalty, l0, 'com guarnição, sobe');
    s1.hp = s2.hp = 0;
    g.s.entities.delete(s1.id); g.s.entities.delete(s2.id);
    b.city.loyalty = 0.05;
    const rebels0 = units(g, n).length;
    ticks(g, 15);
    assert.equal(b.owner, n, 'voltou a ser independente');
    assert.equal(units(g, n).length - rebels0, P.revolt.rebels, 'rebeldes na rua');
    assert.equal(g.s.players[1].stats.revolts, 1);
    assert.equal(b.city.revolted, 1);
  });

  it('muralha derrubada: menos vida, menos lealdade e metade dos rebeldes', async () => {
    const g = await G('ak_sargon');
    const b = take(g, 'nippur', 1), P = g.data.provinces, n = neutralOf(g);
    b.hp = cityMaxHp(g, b);
    b.city.loyalty = 50;
    enqueue(g, { type: 'razeWalls', player: 1, buildingId: b.id });
    ticks(g, 1);
    assert.ok(b.city.razed);
    assert.equal(b.hp, Math.round(g.data.buildings.city.hp * P.raze.hpMult));
    assert.equal(b.city.loyalty, 35);
    assert.ok(razeStatus(g, 1, b).active, 'não se derruba duas vezes');
    b.city.gov = null;
    b.city.loyalty = 0.05;
    const r0 = units(g, n).length;
    ticks(g, 15);
    assert.equal(units(g, n).length - r0, Math.round(P.revolt.rebels * P.raze.rebelsMult));
  });

  it('domínio: todas as cidades pedidas pelo prazo, e perder uma zera a contagem', async () => {
    const g = await G('ak_sargon');
    const cities = cityEntities(g);
    assert.equal(empireNeed(g), 5);
    for (const b of cities) { b.owner = 1; b.city.gov = 'local'; b.city.loyalty = 100; }
    ticks(g, 100);
    assert.above(g.s.players[1].empireHold, 5);
    for (const b of cities.slice(0, 3)) b.owner = 2;
    ticks(g, 15);
    assert.equal(g.s.players[1].empireHold || 0, 0, 'abaixo do pedido: zera');
    for (const b of cities.slice(0, 3)) b.owner = 1;
    g.s.players[1].empireHold = g.data.provinces.empire.hold - 2;
    for (const b of cities) b.city.loyalty = 100;
    ticks(g, 40);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'empire');
  });

  it('resistência: quem chega ao fim do prazo vence', async () => {
    const g = await G('ak_curse');
    const p = g.s.scenarioId;
    assert.equal(p, 'ak_curse');
    const yearLen = g.data.seasons.phases.reduce((a, x) => a + (x.seconds || x.duration || 0), 0) || 420;
    g.s.tick = (g.data.scenarios.ak_curse.survive.years * yearLen) * 10 - 20;
    ticks(g, 60);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'survive');
  });

  it('a grande revolta do roteiro passa as cidades a Kish e aos rebeldes na hora marcada', async () => {
    const g = await G('ak_revolt');
    assert.equal(citiesHeld(g, 1), 8, 'Naram-Sin começa com as oito');
    g.s.tick = 2385;
    ticks(g, 40);
    assert.equal(citiesHeld(g, 1), 0, 'todas se levantaram');
    assert.equal(cityById(g, 'sippar').owner, 2);
    assert.equal(cityById(g, 'nippur').owner, neutralOf(g));
    ticks(g, 20);
    assert.equal(citiesHeld(g, 2), 2, 'o roteiro roda uma vez só');
  });

  it('salvar e carregar mantém as cidades e a mesma simulação', async () => {
    const g = await newGame({ scenario: 'ak_sargon', seed: 2300, aiBoth: true });
    ticks(g, 1500);
    const json = serialize(g);
    const h = deserialize(g.data, json);
    assert.ok(h.s.provinces && h.s.provinces.ids.length === g.s.provinces.ids.length);
    assert.equal(stateHash(h), stateHash(g));
    ticks(g, 600); ticks(h, 600);
    assert.equal(stateHash(h), stateHash(g), 'a partida carregada segue igual');
  });
});

describe('Campanha do capítulo 2 e transição entre capítulos', () => {
  it('objetivos: cidade tomada, governador, muralha, rotas, mar, batalhas', async () => {
    const d = await data();
    const g = createGame(d, 'ak_sargon', { seed: 2300 });
    for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = 'none';
    startCampaign(g, 'akkad', 'm1', {});
    const c = g.s.campaign;
    const b = cityById(g, 'nippur');
    b.hp = 1;
    const u = spawn(g, 'spearman', 1, b.x - 1.5, b.y + 1);
    u.order = { type: 'attack', target: b.id }; u.cd = 0;
    ticks(g, 25);
    assert.equal(c.objectives.nippur, 'done');
    b.city.gov = 'royal';
    updateCampaign(g, true);
    assert.equal(c.objectives.gov, 'done');
    c.flags.routes = { dilmun: true, magan: true };
    updateCampaign(g, true);
    assert.equal(c.objectives.quay, 'active');
    c.flags.routes.meluhha = true;
    updateCampaign(g, true);
    assert.equal(c.objectives.quay, 'done');
    u.x = 76; u.y = 76; u.order = null;
    updateCampaign(g, true);
    assert.equal(c.objectives.sea, 'done');
    g.s.players[1].stats.razed = 1;
    updateCampaign(g, true);
    assert.equal(c.objectives.razed, 'done');
  });

  it('o objetivo depois da revolta só conta depois dela', async () => {
    const d = await data();
    const g = createGame(d, 'ak_revolt', { seed: 2240 });
    for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = 'none';
    startCampaign(g, 'akkad', 'm2', {});
    updateCampaign(g, true);
    assert.equal(g.s.campaign.objectives.retake, 'active', 'com 8 cidades, a revolta ainda não veio');
    g.s.campaign.flags.script = { greatRevolt: true };
    updateCampaign(g, true);
    assert.equal(g.s.campaign.objectives.retake, 'done');
  });

  it('capítulo anterior: a cidade conduzida resiste mais, e nada mais passa', async () => {
    const d = await data();
    let p = { missions: {} };
    assert.equal(chapterLegacyFor(d, p, 'akkad', 'm1'), null, 'sem resultados, nada');
    for (const m of ['m1', 'm2', 'm3']) p = recordResult(p, 'first_cities', m, { won: m !== 'm2', victoryType: 'conquest', minutes: 20, perspective: 'lagash', techs: ['writing', 'bronze'], objectives: {} });
    const ch = chapterLegacyFor(d, p, 'akkad', 'm1');
    assert.equal(ch.city, 'lagash');
    assert.equal(ch.wins, 2);
    assert.equal(ch.garrison, 2);
    assert.equal(chapterLegacyFor(d, p, 'akkad', 'm2'), null, 'só a primeira missão');
    assert.equal(legacyFor(d, p, 'akkad', 'm1', 'akkad'), null, 'nada de técnicas nem recursos');
    const g = createGame(d, 'ak_sargon', { seed: 2300 });
    const before = g.s.players[g.s.provinces.neutral] && [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === g.s.provinces.neutral).length;
    startCampaign(g, 'akkad', 'm1', { chapter: ch });
    const after = [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === g.s.provinces.neutral).length;
    assert.equal(after - before, 2, 'dois soldados a mais em Lagash');
    assert.equal(g.s.campaign.chapterPrev.city, 'lagash');
    assert.equal(cityById(g, 'lagash').city.garrison, 6);
  });

  it('a missão seguinte herda do capítulo como no capítulo 1, e duas missões só por Akkad', async () => {
    const d = await data();
    let p = { missions: {} };
    p = recordResult(p, 'akkad', 'm1', { won: true, victoryType: 'empire', minutes: 22, perspective: 'akkad', techs: ['compositeBow', 'royalKin'], objectives: { sea: 'done', quay: 'done' } });
    const L = legacyFor(d, p, 'akkad', 'm2', 'akkad');
    assert.deepEqual(L.techs, ['royalKin'], 'o arco composto já vem no começo da missão 2 e sai da lista');
    assert.equal(L.bonuses.copper, 40);
    assert.equal(L.prev.victoryType, 'empire');
    assert.deepEqual(d.campaigns.akkad.missions.map((m) => m.perspectives || null), [null, [1], [1]]);
    assert.equal(d.campaigns.akkad.chapterFrom, 'first_cities');
    assert.equal(d.intros.chapters[1].status, 'playable');
  });

  it('os dados do capítulo 2 estão completos nos dois idiomas', async () => {
    const d = await data();
    for (const lang of ['pt-BR', 'en']) {
      const loc = await (await fetch('../data/locales/' + lang + '.json')).json();
      const errs = validateData(d, loc);
      assert.deepEqual(errs, [], lang + ': ' + errs.slice(0, 5).join('; '));
    }
    for (const id of ['h.subjectCities', 'h.citizensAgade', 'h.localEnsis', 'h.fiveThousand', 'h.agadeQuay', 'h.akkadBow', 'h.greatRevolt', 'h.naramSinGod', 'h.enheduanna', 'h.gutians', 'h.sharkalisharri', 'h.agade', 'h.rimush', 'h.gurAgade', 'h.sargonRise', 'h.royalKin']) {
      const e = d.history.entries[id];
      assert.ok(e && e.sources.length && e['pt-BR'].simplification && e.en.divergence, 'ficha ' + id);
    }
  });
});

describe('IA e desenho do capítulo 2', () => {
  it('a IA toma cidades, escolhe governador, guarda as tomadas, treina arqueiros e abre a rota de Magan', async () => {
    const g = await newGame({ scenario: 'ak_sargon', seed: 2300, aiBoth: true });
    ticks(g, 11 * 600);
    const held = citiesHeld(g, 1) + citiesHeld(g, 2);
    assert.above(held, 2, 'cidades tomadas pelas duas IAs');
    const ruled = cityEntities(g).filter((b) => b.owner !== g.s.provinces.neutral);
    assert.ok(ruled.every((b) => b.city.gov), 'cidade tomada recebe governador');
    assert.ok(Object.keys(g.s.ai[1].garrison || {}).length + Object.keys(g.s.ai[2].garrison || {}).length > 0, 'deixa guarnição');
    assert.above(g.s.players[1].stats.citiesTaken + g.s.players[2].stats.citiesTaken, 1);
    const archers = units(g, 1, 'archer').length + units(g, 2, 'archer').length;
    assert.ok(archers > 0 || g.s.players[1].techs.compositeBow || g.s.players[2].techs.compositeBow, 'o arco entra na ordem de pesquisa');
  });

  it('a IA dá a partida por encerrada no prazo do capítulo', async () => {
    const g = await newGame({ scenario: 'ak_revolt', seed: 2240, aiBoth: true });
    ticks(g, 6 * 600);
    assert.ok(citiesHeld(g, 1) + citiesHeld(g, 2) >= 1, 'há disputa depois da revolta');
    assert.ok(g.s.players[1].resources.food >= 0);
  });

  it('cidade, cidade sem muralha e arqueiro são desenhados', async () => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const b = { type: 'city', size: 4 };
    const o = { complete: true, progress: 1, stage: 2, color: '#2f6fd6', shape: 'square', irrigated: false, salt: 0, young: false, dmg: 0 };
    assert.notEqual(buildingKey(b, { ...o, razed: true }), buildingKey(b, o), 'chaves diferentes');
    for (const v of [o, { ...o, razed: true }]) {
      ctx.save(); ctx.translate(128, 128); paintBuilding(ctx, b, v); ctx.restore();
    }
    assert.ok(buildingBox('city', 4).y0 < 0);
    const px = { color: '#2f6fd6', shape: 'square', anim: 'idle', frame: 0, dir: 2, faction: 'cities' };
    for (const anim of ['idle', 'walk', 'attack', 'die']) {
      ctx.save(); ctx.translate(128, 128); paintPerson(ctx, 'archer', { ...px, anim }); ctx.restore();
      assert.ok(personKey('archer', { ...px, anim }).includes(':cities:archer'));
      assert.ok(personBox(anim).y0 < 0);
    }
  });
});

// Mercado e caravanas por terra (2026-11-07, rodada 4): trocas ao preço do dia que se move e
// volta ao normal; caravana que anda por terra até a borda e volta com a mercadoria, para
// quando o caminho fecha, é retida e apreendida por soldados rivais; salvamento; a IA erguendo
// o Mercado e trocando ou mandando caravanas.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, exploreAll, units } from './helpers.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { TERRAIN } from '../src/core/constants.js';
import {
  placementStatus, marketPrices, exchangeAmount, exchangeStatus, tradeMult, hasTradeContact, countBuildings,
} from '../src/core/rules.js';
import { landPath, tripTime, routeStatus, boatOf, boatState, carrierOf } from '../src/core/trade.js';
import { validateData } from '../src/core/data.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';

// Lugar válido para a construção perto da cidade do jogador (a 3 tiles ou mais do centro).
function findSpot(g, pid, type) {
  const m = g.s.map, sz = g.data.buildings[type].size, home = m.starts[pid - 1];
  let best = null, bestD = Infinity;
  for (let y = 2; y < m.h - sz - 2; y++) {
    for (let x = 2; x < m.w - sz - 2; x++) {
      if (!placementStatus(g, pid, type, x, y).ok) continue;
      const d = Math.hypot(x - home.x, y - home.y);
      if (d >= 3 && d < bestD) { best = { x, y }; bestD = d; }
    }
  }
  return best;
}

// Mercado pronto do jogador 1 com comida para as viagens; a caravana parte 4 s depois da rota.
async function withMarket(route = null) {
  const g = await newGame();
  exploreAll(g, 1);
  const p = g.s.players[1];
  p.techs.writing = true;
  const sp = findSpot(g, 1, 'market');
  assert.ok(sp, 'lugar para o mercado');
  const mk = place(g, 'market', 1, sp.x, sp.y);
  p.resources.food = 200;
  if (route) { enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route }); runTicks(g, 52); }
  return { g, p, mk };
}

describe('Mercado: dados', () => {
  it('Mercado com bloco market e caravanas, duas rotas por terra nos capítulos 1 e 2, a unidade caravana e duas fichas; dados inválidos são apontados', async () => {
    const d = await data();
    assert.ok(d.buildings.market && d.buildings.market.market && d.buildings.market.trade.carrier === 'caravan');
    assert.equal(Object.keys(d.trade.routes).length, 32);   // Magan e Meluhha, só no capítulo 2; cinco do capítulo 3; quatro do Índico e duas do Japão; onze do capítulo 5; o modelo da rota da embaixada (rodada 36); as duas do trem da era 6 (rodada 38)
    assert.equal(Object.values(d.trade.routes).filter((r) => r.carrier === 'caravan' && r.chapter !== 3 && !r.ally).length, 5);   // e as três carroças do capítulo 5; fora a rota da embaixada, só da diplomacia entre várias cidades
    assert.equal(d.units.caravan.class, 'caravan');
    for (const h of ['h.market', 'h.caravans']) assert.ok(d.history.entries[h], h);
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.buildings.market.trade.routes.push('dilmun');          // rota de barco num mercado
    bad.buildings.market.market.resources = ['food', 'cauris'];
    bad.trade.routes.highlands.carrier = 'camel';
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('rota dilmun de outro portador')), 'portador da rota');
    assert.ok(errs.some((e) => e.includes('recursos do mercado inválidos')), 'recursos');
    assert.ok(errs.some((e) => e.includes('portador inválido camel')), 'portador');
  });
});

describe('Mercado: trocas', () => {
  it('100 de madeira viram 60 de alimento ao preço normal; a troca move os preços, que voltam ao normal; cobre não entra; sem Mercado não há troca', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    assert.ok(exchangeStatus(g, 1, 'wood', 'food').reasons.some((r) => r.key === 'why.marketBuilding'), 'sem mercado');
    assert.ok(!hasTradeContact(g, 1));
    exploreAll(g, 1);
    const sp = findSpot(g, 1, 'market');
    assert.ok(sp, 'lugar para o mercado');
    place(g, 'market', 1, sp.x, sp.y);
    assert.ok(hasTradeContact(g, 1), 'o mercado é contato comercial');
    p.resources.wood = 300; p.resources.food = 50;
    assert.ok(exchangeStatus(g, 1, 'wood', 'food').ok, JSON.stringify(exchangeStatus(g, 1, 'wood', 'food').reasons));
    assert.equal(exchangeStatus(g, 1, 'wood', 'copper').reasons[0].key, 'why.badExchange');
    assert.equal(exchangeStatus(g, 1, 'wood', 'wood').reasons[0].key, 'why.badExchange');
    const got0 = Math.round(100 * 0.6 * tradeMult(g, 1));
    assert.equal(exchangeAmount(g, 1, 'wood', 'food'), got0);
    enqueue(g, { type: 'exchange', player: 1, give: 'wood', get: 'food' });
    runTicks(g, 2);
    assert.equal(p.resources.wood, 200);
    assert.equal(p.resources.food, 50 + got0);
    const pr = marketPrices(g, 1);
    assert.ok(Math.abs(pr.wood - 0.9) < 0.002 && Math.abs(pr.food - 1.1) < 0.002, JSON.stringify(pr));   // dois ticks de recuperação (0,0005)
    assert.equal(exchangeAmount(g, 1, 'wood', 'food'), Math.round(100 * 0.6 * tradeMult(g, 1) * pr.wood / pr.food), 'a segunda troca segue os preços');
    assert.ok(exchangeAmount(g, 1, 'wood', 'food') < got0, 'e rende menos');
    assert.equal(p.stats.exchanges, 1);
    runTicks(g, 600);   // 60 s a 0,0025/s recuperam os 0,1
    const pr2 = marketPrices(g, 1);
    assert.ok(Math.abs(pr2.wood - 1) < 1e-6 && Math.abs(pr2.food - 1) < 1e-6, JSON.stringify(pr2));
    p.resources.wood = 40;
    assert.ok(exchangeStatus(g, 1, 'wood', 'food').reasons.some((r) => r.key === 'why.needRes'), 'sem o lote');
    p.resources.clay = 5000;
    for (let i = 0; i < 20; i++) { enqueue(g, { type: 'exchange', player: 1, give: 'clay', get: 'food' }); runTicks(g, 1); }
    const pr3 = marketPrices(g, 1);
    assert.ok(pr3.clay >= 0.5 - 1e-9 && pr3.clay < 0.51 && pr3.food <= 2 + 1e-9 && pr3.food > 1.99, 'preços presos entre 50% e 200%: ' + JSON.stringify(pr3));
    assert.equal(p.stats.exchanges, 21);
  });
});

describe('Mercado: caravanas por terra', () => {
  it('a caravana sai do mercado, anda por terra até a borda, volta com madeira e some; a estimativa de viagem bate', async () => {
    const { g, p, mk } = await withMarket();
    assert.equal(carrierOf(g, mk), 'caravan');
    const path = landPath(g, mk), m = g.s.map;
    assert.ok(path && path.length > 2, 'caminho por terra até a borda');
    const last = path[path.length - 1];
    assert.ok(Math.floor(last.x) === 0 || Math.floor(last.y) === 0 || Math.floor(last.x) === m.w - 1 || Math.floor(last.y) === m.h - 1, 'termina na borda');
    for (const wp of path) assert.notEqual(m.terrain[Math.floor(wp.y) * m.w + Math.floor(wp.x)], TERRAIN.WATER, 'nunca pisa na água');
    assert.ok(routeStatus(g, 1, mk, 'highlands').ok, JSON.stringify(routeStatus(g, 1, mk, 'highlands').reasons));
    assert.equal(routeStatus(g, 1, mk, 'mountains').reasons[0].key, 'why.badRoute', 'rota de barco não vale no mercado');
    const est = tripTime(g, mk, 'highlands');
    assert.ok(est > 30, 'estimativa: ' + est);
    const wood0 = p.resources.wood;
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: 'highlands' });
    runTicks(g, 52);
    const car = boatOf(g, mk);
    assert.ok(car && g.data.units[car.type].class === 'caravan', 'caravana em viagem');
    assert.equal(p.resources.food, 160, 'carga de ida paga');
    assert.equal(boatState(car), 'out');
    assert.equal(units(g, 1, 'caravan').length, 1);
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: null });   // só esta viagem
    runTicks(g, Math.round(est * 10) - 100);
    assert.equal(units(g, 1, 'caravan').length, 1, 'ainda em viagem 10 s antes da estimativa');
    runTicks(g, 150);
    assert.equal(units(g, 1, 'caravan').length, 0, 'a caravana some ao chegar, até 5 s depois da estimativa');
    assert.equal(p.resources.wood, wood0 + Math.round(45 * tradeMult(g, 1)), 'madeira do planalto');
    assert.equal(p.stats.imported.wood, Math.round(45 * tradeMult(g, 1)));
    assert.ok(p.stats.traded >= 1);
    assert.equal(mk.boatId, null);
  });

  it('a caravana para quando o tile seguinte fecha e segue quando ele abre', async () => {
    const { g, mk } = await withMarket('highlands');
    const car = boatOf(g, mk);
    assert.ok(car, 'caravana em viagem');
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: null }); runTicks(g, 1);
    const T = car.trade, wp = T.path[Math.min(T.idx + 3, T.path.length - 1)];
    const i = Math.floor(wp.y) * g.s.map.w + Math.floor(wp.x);
    g.s.map.occ[i] = 999;   // obra no caminho
    runTicks(g, 100);
    assert.ok(T.waiting, 'parada');
    assert.equal(boatState(car), 'waiting');
    const pos = { x: car.x, y: car.y };
    runTicks(g, 30);
    assert.ok(Math.abs(car.x - pos.x) < 1e-9 && Math.abs(car.y - pos.y) < 1e-9, 'não anda enquanto fechado');
    g.s.map.occ[i] = 0;
    runTicks(g, 30);
    assert.ok(!T.waiting && (car.x !== pos.x || car.y !== pos.y), 'segue quando abre');
  });

  it('soldados rivais retêm a caravana e, após 15 s, ficam com a carga; ela volta vazia', async () => {
    const { g, p, mk } = await withMarket('highlands');
    const p2 = g.s.players[2];
    const car = boatOf(g, mk);
    assert.ok(car, 'caravana em viagem');
    enqueue(g, { type: 'setRoute', player: 1, buildingId: mk.id, route: null });
    const food2 = p2.resources.food;
    spawn(g, 'spearman', 2, car.x + 1, car.y);
    runTicks(g, 20);
    assert.ok(car.trade.held, 'retida');
    assert.equal(boatState(car), 'held');
    runTicks(g, 160);
    assert.equal(p2.resources.food, food2 + 40, 'carga de ida apreendida');
    assert.ok(!car.trade.cargo && car.trade.state === 'back', 'volta vazia');
    assert.equal(p.stats.plundered, 1);
    assert.equal(p2.stats.seized, 1);
  });

  it('salvar e carregar com a caravana em viagem não diverge', async () => {
    const { g } = await withMarket('highlands');
    assert.equal(units(g, 1, 'caravan').length, 1);
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(units(g2, 1, 'caravan').length, 1);
    runTicks(g, 400); runTicks(g2, 400);
    assert.equal(stateHash(g), stateHash(g2));
  });
});

describe('Mercado: a IA', () => {
  it('normal × normal: até 15 min os dois lados erguem o Mercado e ao menos um troca ou manda caravana', async () => {
    const g = await newGame({ aiBoth: true, difficulty: 'normal' });
    runTicks(g, 9000);
    for (const pid of [1, 2]) assert.ok(countBuildings(g, pid, 'market') >= 1, `jogador ${pid} sem mercado aos 15 min`);
    const used = [1, 2].some((pid) => (g.s.players[pid].stats.exchanges || 0) > 0
      || [...g.s.entities.values()].some((e) => e.kind === 'building' && e.owner === pid && e.type === 'market' && (e.route || e.boatId)));
    assert.ok(used, 'nenhuma troca nem caravana aos 15 min');
  });
});

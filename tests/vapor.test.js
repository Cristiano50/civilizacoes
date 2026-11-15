// Capítulo 5: O vapor e os trilhos (Inglaterra, 1825 a 1850). Corrida entre companhias sem exército: trilhos
// como camada do mapa, o trem que segue os trilhos até o porto, o pedágio por trilho alheio, o preço que cai no
// porto, as fiações a vapor com braços e fumaça, a Lei das Fábricas pelo roteiro, os contratos com as minas
// ligados por trilho, a vitória pela carga, Rainhill, o salvamento e a IA.

import { describe, it, assert } from './harness.js';
import { newGame, data, buildings, place } from './helpers.js';
import { step, enqueue } from '../src/core/sim.js';
import { techStatus, unitStatus, buildingStatus, placementStatus, popUsed, farmYield, millHands } from '../src/core/rules.js';
import { cityById, railLinked } from '../src/core/provinces.js';
import { railPath, routeStatus, railTolls } from '../src/core/trade.js';
import { isPassable } from '../src/core/pathfinding.js';
import { center } from '../src/core/state.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { TERRAIN } from '../src/core/constants.js';
import { railPlan, ring, routeGoal } from '../src/ai/industry.js';
import { recordResult, legacyFor } from '../src/core/progress.js';

const SCN = ['en_stockton', 'en_rainhill', 'en_ancoats'];
const G = (scenario, seed = 7, opts = {}) => newGame({ scenario, seed, ...opts });
const ticks = (g, n) => { for (let i = 0; i < n; i++) { step(g); g.events.length = 0; } };
const idx = (g, x, y) => y * g.s.map.w + x;

// Lugar livre para uma construção de `size`, perto de (cx, cy), segundo a regra do jogador `pid`.
function spotNear(g, pid, type, cx, cy, minR = 2, maxR = 14) {
  for (let r = minR; r <= maxR; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = Math.floor(cx + dx), y = Math.floor(cy + dy);
    if (placementStatus(g, pid, type, x, y).ok) return { x, y };
  }
  return null;
}

// Liga a estação `st` ao porto `port` com trilho do dono `pid` (só a camada: o teste do trem não depende do terreno).
function layLine(g, st, port, pid) {
  const m = g.s.map, a = { x: st.x + st.size, y: st.y }, b = center(port), tiles = [];
  let x = a.x, y = a.y;
  while (Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) > port.size / 2 + 1.2) {
    m.rail[idx(g, x, y)] = pid; tiles.push({ x, y });
    if (Math.abs(b.x - x) > 1) x += Math.sign(b.x - x); else y += Math.sign(b.y - y);
  }
  m.rail[idx(g, x, y)] = pid; tiles.push({ x, y });
  m.version++;
  return tiles;
}

describe('Capítulo 5: dados e regras sem exército', () => {
  it('três cenários do capítulo 5 em paz, com o mapa conhecido, a vitória pela carga e uma campanha de três missões', async () => {
    const d = await data();
    for (const id of SCN) {
      const s = d.scenarios[id];
      assert.equal(s.chapter, 5, id);
      assert.ok(s.peace && s.reveal, id);
      assert.deepEqual(s.victory, ['cargo'], id);
      assert.ok(s.cargo.amount > 0 && s.cargo.limit === 1500, id);
      assert.ok(s.hideResources.includes('copper'), id);
    }
    assert.deepEqual(d.campaigns.vapor.missions.map((m) => m.scenario), SCN);
    assert.equal(d.intros.chapters.find((c) => c.n === 5).status, 'playable');
  });

  it('sem soldados nem quartel, e ninguém ataca ninguém', async () => {
    const g = await G('en_stockton');
    assert.ok(unitStatus(g, 1, 'spearman').hidden);
    assert.ok(buildingStatus(g, 1, 'barracks').hidden && buildingStatus(g, 1, 'wall').hidden);
    assert.ok(techStatus(g, 1, 'writing').hidden, 'as técnicas antigas ficam fora');
    const me = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 1);
    const foe = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 2);
    enqueue(g, { type: 'attack', player: 1, unitIds: [me.id], targetId: foe.id });
    ticks(g, 2);
    assert.ok(!me.order || me.order.type !== 'attack');
  });

  it('o trabalhador extrai carvão e o escritório o recebe; o canal só existe para quem tem canal', async () => {
    const g = await G('en_stockton');
    assert.ok(g.data.units.worker.gatherRate.coal > 0);
    assert.ok(g.data.buildings.center.dropoff.includes('coal'));
    assert.ok(buildingStatus(g, 1, 'quay').hidden, 'a S&DR não tem doca de canal');
    assert.ok(buildingStatus(g, 1, 'mill').hidden, 'nem fiação');
    const r = await G('en_rainhill');
    assert.ok(buildingStatus(r, 2, 'rail').hidden, 'o canal não assenta trilhos');
    assert.ok(!buildingStatus(r, 2, 'quay').hidden);
  });
});

describe('Capítulo 5: trilhos', () => {
  it('o trilho entra na planície e no vau, não no pântano sem os Trilhos flutuantes, nem onde já há trilho', async () => {
    const g = await G('en_rainhill');
    const m = g.s.map;
    const find = (t) => { for (let y = 2; y < m.h - 2; y++) for (let x = 2; x < m.w - 2; x++) if (m.terrain[idx(g, x, y)] === t && !m.occ[idx(g, x, y)]) return { x, y }; return null; };
    const marsh = find(TERRAIN.MARSH), ford = find(TERRAIN.FORD);
    assert.ok(marsh && ford);
    assert.equal(placementStatus(g, 1, 'rail', marsh.x, marsh.y).key, 'why.placeMarshRail');
    g.s.players[1].techs.floatingRails = true;
    assert.ok(placementStatus(g, 1, 'rail', marsh.x, marsh.y).ok);
    assert.ok(placementStatus(g, 1, 'rail', ford.x, ford.y).ok, 'ponte no vau');
    m.rail[idx(g, marsh.x, marsh.y)] = 1;
    assert.equal(placementStatus(g, 1, 'rail', marsh.x, marsh.y).key, 'why.placeRail');
  });

  it('o canteiro pronto vira trilho no mapa, não bloqueia a passagem e o trabalhador segue ao próximo', async () => {
    const g = await G('en_stockton');
    const w = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 1 && e.type === 'worker');
    let at = null;
    for (let r = 2; r < 12 && !at; r++) for (let dx = -r; dx <= r && !at; dx++) {
      const x = Math.floor(w.x) + dx, y = Math.floor(w.y) + r;
      if (placementStatus(g, 1, 'rail', x, y).ok && placementStatus(g, 1, 'rail', x + 1, y).ok) at = { x, y };
    }
    assert.ok(at);
    const v0 = g.s.map.version || 0;
    enqueue(g, { type: 'build', player: 1, buildingType: 'rail', x: at.x, y: at.y, unitIds: [w.id] });
    enqueue(g, { type: 'build', player: 1, buildingType: 'rail', x: at.x + 1, y: at.y, unitIds: [] });
    ticks(g, 400);
    assert.equal(g.s.map.rail[idx(g, at.x, at.y)], 1);
    assert.equal(g.s.map.rail[idx(g, at.x + 1, at.y)], 1, 'o mesmo trabalhador fez o segundo trecho');
    assert.ok(g.s.map.version >= v0 + 2);
    assert.equal(g.s.players[1].stats.rails, 2);
    assert.ok(!buildings(g, 1, 'rail').length, 'o canteiro sumiu');
    assert.ok(isPassable(g.s.map, at.x, at.y, 2), 'qualquer um passa por cima');
  });

  it('sem trilho até o porto não há rota; com trilho, o trem leva o carvão, conta a exportação e baixa o preço', async () => {
    const g = await G('en_stockton');
    const port = cityById(g, 'stockton'), pc = center(port);
    const spot = spotNear(g, 1, 'station', pc.x - 9, pc.y - 2, 0, 8);
    const st = place(g, 'station', 1, spot.x, spot.y);
    st.complete = true;
    assert.equal(routeStatus(g, 1, st, 'coalPort').reasons[0].key, 'why.noRailRoute');
    layLine(g, st, port, 1);
    const path = railPath(g, st, 'coalPort');
    assert.ok(path && path.dest === port.id);
    assert.ok(routeStatus(g, 1, st, 'coalPort').ok);
    const p = g.s.players[1];
    p.resources.coal = 300;
    const pounds0 = p.resources.pounds;
    enqueue(g, { type: 'setRoute', player: 1, buildingId: st.id, route: 'coalPort' });
    for (let i = 0; i < 1200 && !((p.stats.imported || {}).pounds > 0); i++) ticks(g, 1);
    assert.equal(p.stats.exported.coal, 30);
    assert.ok(p.resources.pounds > pounds0, 'voltou com libras');
    assert.ok(port.city.price.coal < 1, 'o porto paga menos depois da carga');
  });

  it('pelo trilho alheio o trem paga pedágio ao dono, e na quina em L não corta o canto', async () => {
    const g = await G('en_stockton');
    const port = cityById(g, 'stockton'), pc = center(port);
    const spot = spotNear(g, 1, 'station', pc.x - 9, pc.y - 2, 0, 8);
    const st = place(g, 'station', 1, spot.x, spot.y);
    st.complete = true;
    const line = layLine(g, st, port, 1);
    g.s.map.rail[idx(g, line[2].x, line[2].y)] = 2;
    g.s.map.rail[idx(g, line[3].x, line[3].y)] = 2;
    const path = railPath(g, st, 'coalPort');
    assert.ok(path, 'passa pelos trilhos da Clarence');
    assert.deepEqual(railTolls(g, 1, path), { 2: 2 });
    const p1 = g.s.players[1], p2 = g.s.players[2];
    p1.resources.coal = 100;
    const before = p2.resources.pounds;
    enqueue(g, { type: 'setRoute', player: 1, buildingId: st.id, route: 'coalPort' });
    ticks(g, 60);
    assert.equal(p2.resources.pounds, before + 2);
    assert.equal(p2.stats.tollsIn, 2);
    // Quina em L: com trilho nos dois lados da quina, o caminho passa por eles, sem a diagonal.
    const m = g.s.map;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1], b = path[k], dx = b.x - a.x, dy = b.y - a.y;
      if (dx && dy) assert.ok(!m.rail[idx(g, Math.floor(a.x + dx), Math.floor(a.y))] && !m.rail[idx(g, Math.floor(a.x), Math.floor(a.y + dy))]);
    }
  });
});

describe('Capítulo 5: fiações, fumaça e a Lei das Fábricas', () => {
  it('a fiação gasta algodão e carvão e faz fio; parada sem casas para os braços', async () => {
    const g = await G('en_ancoats');
    const p = g.s.players[1], mill = buildings(g, 1, 'mill')[0];
    assert.ok(mill && mill.complete);
    const cot0 = p.resources.cotton;
    ticks(g, 130);
    assert.ok((p.stats.produced || {}).yarn > 0, 'fio fiado');
    assert.equal(p.resources.cotton, cot0 - 10);
    assert.equal(popUsed(g, 1) - [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === 1).length, 4, 'os 4 braços contam na população');
    for (const h of buildings(g, 1, 'house')) h.complete = false;   // sem casas
    const y = p.stats.produced.yarn;
    ticks(g, 260);
    assert.equal(mill.idle, 'hands');
    assert.equal(p.stats.produced.yarn, y);
  });

  it('a fumaça tira rendimento da fazenda perto da fiação, de qualquer dono, e não da longe', async () => {
    const g = await G('en_ancoats');
    const mill = buildings(g, 1, 'mill')[0], mc = center(mill);
    const near = spotNear(g, 2, 'farm', mc.x, mc.y, 2, 4), far = spotNear(g, 2, 'farm', mc.x + 18, mc.y + 18, 0, 8);
    const f1 = place(g, 'farm', 2, near.x, near.y), f2 = place(g, 'farm', 2, far.x, far.y);
    f1.complete = f2.complete = true;
    const y1 = farmYield(g, f1);
    ticks(g, 60);
    assert.ok(f1.smoke < 1 && farmYield(g, f1) < y1);
    assert.equal(f2.smoke, undefined);
  });

  it('aos 5 minutos a Lei das Fábricas vale para os dois lados: cada fiação pede 6 braços', async () => {
    const g = await G('en_ancoats');
    assert.equal(millHands(g, 1, g.data.buildings.mill), 4);
    ticks(g, 3010);
    for (const pid of [1, 2]) assert.ok(g.s.players[pid].techs.factoryAct, 'P' + pid);
    assert.equal(millHands(g, 1, g.data.buildings.mill), 6);
    assert.ok(techStatus(g, 1, 'factoryAct').done);
  });
});

describe('Capítulo 5: contratos, Rainhill e a vitória pela carga', () => {
  it('o contrato com a mina só rende carvão quando um trilho seu a liga a uma estação sua', async () => {
    const g = await G('en_stockton');
    const mine = cityById(g, 'witton'), p = g.s.players[1];
    p.resources.pounds = 500;
    enqueue(g, { type: 'pact', player: 1, buildingId: mine.id });
    ticks(g, 2);
    assert.equal(mine.owner, 1);
    const c0 = p.resources.coal;
    ticks(g, 310);
    assert.ok(mine.city.unserved, 'sem trilho');
    assert.equal(p.resources.coal, c0);
    const mc = center(mine), spot = spotNear(g, 1, 'station', mc.x + 4, mc.y, 0, 6);
    const st = place(g, 'station', 1, spot.x, spot.y);
    st.complete = true;
    for (let x = Math.min(mine.x + mine.size, st.x - 1); x <= Math.max(mine.x + mine.size, st.x - 1); x++) g.s.map.rail[idx(g, x, st.y)] = 1;
    for (let y = Math.min(st.y, mine.y); y <= Math.max(st.y, mine.y + mine.size - 1); y++) g.s.map.rail[idx(g, mine.x + mine.size, y)] = 1;
    assert.ok(railLinked(g, mine, 1));
    ticks(g, 310);
    assert.ok(p.resources.coal >= c0 + 25 && !mine.city.unserved);
  });

  it('a Caldeira de tubos só sai depois das provas de Rainhill', async () => {
    const g = await G('en_rainhill');
    const p = g.s.players[1];
    p.techs.blastpipe = true; p.resources.pounds = 999; p.resources.iron = 999;
    assert.ok(techStatus(g, 1, 'multitube').reasons.some((r) => r.key === 'why.needEvent'));
    ticks(g, 3010);
    assert.ok(techStatus(g, 1, 'multitube').ok);
  });

  it('vence quem entrega a carga pedida; no prazo, quem entregou mais; empate segue', async () => {
    let g = await G('en_stockton');
    g.s.players[1].stats.exported = { coal: 3500 };
    ticks(g, 10);
    assert.equal(g.s.winner, 1);
    assert.equal(g.s.victoryType, 'cargo');
    g = await G('en_stockton');
    g.s.players[1].stats.exported = { coal: 10 }; g.s.players[2].stats.exported = { coal: 10 };
    g.s.tick = 15000;
    ticks(g, 10);
    assert.equal(g.s.winner, null, 'empate no prazo');
    g.s.players[2].stats.exported.coal = 40;
    ticks(g, 10);
    assert.equal(g.s.winner, 2);
  });

  it('a herança passa de uma companhia para a seguinte: libras e ferro pelos opcionais e técnicas com desconto', async () => {
    const d = await data(), progress = {};
    recordResult(progress, 'vapor', 'm1', { won: false, victoryType: 'cargo', minutes: 17, perspective: 'sdr', objectives: { rails: 'done', contracts: 'done', staiths: 'done' }, techs: ['locomotion', 'blastpipe'] });
    const L = legacyFor(d, progress, 'vapor', 'm2', 'lmr');
    assert.ok(L && !L.prev.switched, 'a troca de companhia não corta a herança');
    assert.deepEqual(L.bonuses, { pounds: 60, iron: 40 });
    assert.ok(L.techs.includes('blastpipe'));
    // As outras campanhas continuam como eram: trocar de cidade corta a herança.
    recordResult(progress, 'first_cities', 'm1', { won: true, perspective: 'lagash', objectives: {}, techs: [] });
    assert.ok(legacyFor(d, progress, 'first_cities', 'm2', 'umma').prev.switched);
  });

  it('o salvamento leva os trilhos e o preço do porto', async () => {
    const g = await G('en_stockton');
    g.s.map.rail[idx(g, 10, 10)] = 1; g.s.map.rail[idx(g, 11, 10)] = 2;
    cityById(g, 'stockton').city.price = { coal: 0.7 };
    const h = deserialize(await data(), serialize(g));
    assert.equal(h.s.map.rail[idx(h, 10, 10)], 1);
    assert.equal(h.s.map.rail[idx(h, 11, 10)], 2);
    assert.equal(cityById(h, 'stockton').city.price.coal, 0.7);
    assert.equal(stateHash(h), stateHash(g));
  });
});

describe('Capítulo 5: tirar trilho e cruzar a linha do rival', () => {
  it('tirar trilho só funciona no trilho próprio, na hora, e devolve 1 de ferro', async () => {
    const g = await G('en_stockton');
    const m = g.s.map, p = g.s.players[1];
    m.rail[idx(g, 20, 20)] = 1; m.rail[idx(g, 21, 20)] = 2;
    const iron = p.resources.iron, v0 = m.version || 0;
    enqueue(g, { type: 'build', player: 1, buildingType: 'unrail', x: 20, y: 20, unitIds: [] });
    enqueue(g, { type: 'build', player: 1, buildingType: 'unrail', x: 21, y: 20, unitIds: [] });
    enqueue(g, { type: 'build', player: 1, buildingType: 'unrail', x: 22, y: 20, unitIds: [] });
    ticks(g, 2);
    assert.equal(m.rail[idx(g, 20, 20)], 0, 'o trilho próprio saiu');
    assert.equal(m.rail[idx(g, 21, 20)], 2, 'o do rival ficou');
    assert.equal(p.resources.iron, iron + 1);
    assert.equal(p.stats.railsRemoved, 1);
    assert.ok(m.version > v0);
    assert.equal(placementStatus(g, 1, 'unrail', 22, 20).key, 'why.notYourRail');
    assert.ok(!buildings(g, 1, 'unrail').length, 'nenhum canteiro');
  });

  it('a linha da estação cruza o trilho do rival numa junção; a da mina, não', async () => {
    const g = await G('en_stockton');
    const m = g.s.map, port = cityById(g, 'stockton'), pc = center(port);
    const spot = spotNear(g, 1, 'station', pc.x - 12, pc.y - 2, 0, 8);
    const st = place(g, 'station', 1, spot.x, spot.y);
    const wallX = Math.floor((st.x + st.size + port.x) / 2);
    for (let y = 1; y < m.h - 1; y++) m.rail[idx(g, wallX, y)] = 2;   // uma linha da Clarence de ponta a ponta
    const goal = routeGoal(g, 'port');
    assert.equal(railPlan(g, 1, ring(m, st), goal, false), null, 'sem cruzar, não há caminho');
    const plan = railPlan(g, 1, ring(m, st), goal, true);
    assert.ok(plan && plan.some((i) => m.rail[i] === 2), 'cruza pela linha do rival');
  });
});

describe('Capítulo 5: a IA', () => {
  it('em Stockton, as duas IAs assentam trilhos, erguem estações e exportam carvão', async () => {
    const g = await G('en_stockton', 7, { aiBoth: true });
    ticks(g, 4200);
    for (const pid of [1, 2]) {
      const s = g.s.players[pid].stats;
      assert.ok((s.rails || 0) >= 20, 'P' + pid + ' trilhos ' + s.rails);
      assert.ok(buildings(g, pid, 'station').length >= 1, 'P' + pid);
      assert.ok(((s.exported || {}).coal || 0) > 0, 'P' + pid + ' exportou');
    }
  });

  it('em Rainhill, o canal leva algodão pelas docas e a ferrovia cruza até Liverpool', async () => {
    const g = await G('en_rainhill', 7, { aiBoth: true });
    ticks(g, 5400);
    assert.ok(((g.s.players[2].stats.imported || {}).cotton || 0) > 0, 'o canal');
    assert.ok(((g.s.players[1].stats.imported || {}).cotton || 0) > 0, 'a ferrovia');
  });

  it('em Ancoats, as IAs fiam, trazem algodão e exportam fio', async () => {
    const g = await G('en_ancoats', 7, { aiBoth: true });
    ticks(g, 4200);
    for (const pid of [1, 2]) {
      const s = g.s.players[pid].stats;
      assert.ok(((s.produced || {}).yarn || 0) > 0, 'P' + pid + ' fiou');
      assert.ok(((s.exported || {}).yarn || 0) > 0, 'P' + pid + ' exportou');
    }
  });
});

// Tutorial: passos em sequência, patrulha do último passo, salvamento e guia da interface.

import { describe, it, assert } from './harness.js';
import { newGame, data, units, buildings, place } from './helpers.js';
import { enqueue, step } from '../src/core/sim.js';
import { startCampaign, currentObjective } from '../src/core/campaign.js';
import { nearestNode } from '../src/core/systems.js';
import { findPath } from '../src/core/pathfinding.js';
import { serialize, deserialize } from '../src/core/save.js';
import { findSpot } from '../src/ai/ai.js';
import { center } from '../src/core/state.js';
import { coachView, markerFor } from '../src/ui/tutorial.js';

async function tutorialGame() {
  const g = await newGame({ scenario: 'tutorial' });
  startCampaign(g, 'tutorial', 't1');
  return g;
}

const home = (g) => center(buildings(g, 1, 'center')[0]);

function run(g, ticks) {
  for (let i = 0; i < ticks && !g.s.winner; i++) { step(g); g.events.length = 0; }
}

// Faz o que o guia pede, como um jogador atento: uma ação por passo, assim que ele começa.
function act(g, o, done) {
  const pid = 1, h = home(g);
  const free = () => units(g, pid, 'worker').find((u) => !u.order || (u.order.type === 'gather' && u.order.res !== 'wood')) || units(g, pid, 'worker')[0];
  const build = (type, minR) => {
    const spot = findSpot(g, pid, type, h, minR, 14);
    enqueue(g, { type: 'build', player: pid, unitIds: [free().id], buildingType: type, x: spot.x, y: spot.y });
  };
  const id = o.id;
  if (id === 'gather' && !done.gather) {
    const tree = nearestNode(g, 'wood', h.x, h.y, 30, pid);
    enqueue(g, { type: 'gather', player: pid, unitIds: [units(g, pid, 'worker')[0].id], targetId: tree.id });
    done.gather = true;
  } else if (id === 'house' && !done.house) { build('house', 3); done.house = true; }
  else if (id === 'worker' && !done.worker) {
    enqueue(g, { type: 'train', player: pid, buildingId: buildings(g, pid, 'center')[0].id, unitType: 'worker' });
    done.worker = true;
  } else if (id === 'farm' && !done.farm) { build('farm', 2); done.farm = true; }
  else if (id === 'research') {
    if (!done.granary) { build('granary', 3); done.granary = true; }
    const gr = buildings(g, pid, 'granary').find((b) => b.complete);
    if (gr && !done.research) { enqueue(g, { type: 'research', player: pid, buildingId: gr.id, techId: 'irrigation' }); done.research = true; }
  } else if (id === 'barracks' && !done.barracks) { build('barracks', 4); done.barracks = true; }
  else if (id === 'army' && !done.army) {
    const b = buildings(g, pid, 'barracks')[0];
    for (let k = 0; k < 3; k++) enqueue(g, { type: 'train', player: pid, buildingId: b.id, unitType: 'spearman' });
    done.army = true;
  } else if (id === 'defend' && !done.defend) {
    const raid = g.s.campaign.spawned.defend.map((rid) => g.s.entities.get(rid)).filter(Boolean);
    enqueue(g, { type: 'attackMove', player: pid, unitIds: units(g, pid, 'spearman').map((u) => u.id), x: raid[0].x, y: raid[0].y });
    done.defend = true;
  }
}

// Percorre o tutorial; devolve em que tick cada passo terminou e quando a patrulha surgiu.
function playThrough(g, maxTicks = 9000) {
  const done = {}, finished = {};
  let raidAt = null;
  while (g.s.tick < maxTicks) {
    const o = currentObjective(g);
    if (!o) break;
    act(g, o, done);
    step(g);
    for (const ev of g.events) if (ev.type === 'objective') finished[ev.id] = g.s.tick;
    g.events.length = 0;
    if (raidAt === null && units(g, 2, 'spearman').length) raidAt = g.s.tick;
  }
  return { finished, raidAt };
}

describe('Tutorial', () => {
  it('usa o mapa do cenário histórico, sem IA rival e com recursos de treino', async () => {
    const d = await data();
    const t = d.scenarios.tutorial, lu = d.scenarios.lagash_umma;
    assert.deepEqual(t.map, lu.map, 'o tutorial deve ensinar no mesmo mapa da campanha');
    assert.equal(t.seed, lu.seed);
    assert.equal(t.players[1].controller, 'none');
    assert.deepEqual(t.campaign, ['tutorial', 't1']);
  });

  it('a patrulha surge em terreno livre e alcança o templo do jogador', async () => {
    const g = await tutorialGame();
    const o = g.data.campaigns.tutorial.missions[0].objectives.find((x) => x.spawn);
    const [x, y] = o.spawn.at;
    const c = buildings(g, 1, 'center')[0];
    const path = findPath(g.s.map, x, y, { x0: c.x, y0: c.y, x1: c.x + 2, y1: c.y + 2, touch: true }, 20000);
    assert.ok(path && !path.partial, 'sem caminho do ponto da patrulha até o templo');
    assert.ok(!g.s.players[1].explored[y * g.s.map.w + x], 'a patrulha deveria surgir fora da vista inicial');
  });

  it('só o passo atual conta: casa pronta antes da hora não pula a coleta', async () => {
    const g = await tutorialGame();
    const spot = findSpot(g, 1, 'house', home(g), 3, 12);
    place(g, 'house', 1, spot.x, spot.y);
    run(g, 30);
    assert.equal(currentObjective(g).id, 'gather');
    assert.equal(g.s.campaign.objectives.house, 'active');
    const tree = nearestNode(g, 'wood', home(g).x, home(g).y, 30, 1);
    enqueue(g, { type: 'gather', player: 1, unitIds: [units(g, 1, 'worker')[0].id], targetId: tree.id });
    run(g, 25);
    assert.equal(g.s.campaign.objectives.gather, 'done');
    assert.equal(g.s.campaign.objectives.house, 'done', 'com a casa já pronta, o passo seguinte termina logo');
    assert.equal(currentObjective(g).id, 'worker');
  });

  it('percorrido com ações de jogador, termina em ordem; a patrulha só vem no último passo', async () => {
    const g = await tutorialGame();
    const { finished, raidAt } = playThrough(g);
    const order = g.data.campaigns.tutorial.missions[0].objectives.map((o) => o.id);
    assert.deepEqual(Object.keys(finished), order, `ordem: ${JSON.stringify(finished)}`);
    for (let i = 1; i < order.length; i++) assert.ok(finished[order[i]] >= finished[order[i - 1]], `${order[i]} antes de ${order[i - 1]}`);
    assert.ok(raidAt !== null && raidAt >= finished.army, `patrulha no tick ${raidAt}, exército pronto no ${finished.army}`);
    assert.ok(g.s.campaign.fired.includes('done'), 'o encerramento deveria disparar');
    assert.equal(units(g, 2, 'spearman').length, 0);
    assert.equal(g.s.winner, null, 'o tutorial não termina a partida');
    // Duração de referência: um jogador que age assim que cada passo começa (sem leitura).
    assert.atMost(finished.defend / 600, 6, `levou ${(finished.defend / 600).toFixed(1)} min de jogo`);
    window.__tutorialMinutes = +(finished.defend / 600).toFixed(2);
  });

  it('salvar e carregar no meio do último passo mantém o passo e não repete a patrulha', async () => {
    const g = await tutorialGame();
    const done = {};
    while (!g.s.campaign.spawned.defend && g.s.tick < 9000) { act(g, currentObjective(g), done); step(g); g.events.length = 0; }
    const ids = g.s.campaign.spawned.defend;
    assert.equal(ids.length, 2);
    const g2 = deserialize(g.data, serialize(g));
    assert.equal(currentObjective(g2).id, 'defend');
    run(g2, 50);
    assert.deepEqual(g2.s.campaign.spawned.defend, ids);
    assert.ok(units(g2, 2, 'spearman').length <= 2, 'a patrulha não pode surgir de novo');
  });

  it('guia: marca o que já foi feito, indica o botão certo e a seta no mapa', async () => {
    const g = await tutorialGame();
    const app = { g, pid: 1, selection: new Set(), placement: null, hud: { submenu: null } };
    let v = coachView(app);
    assert.deepEqual([v.index, v.total], [1, 8]);
    assert.deepEqual(v.items.map((i) => i.state), ['current', 'todo']);
    assert.equal(g.s.entities.get(markerFor(app, v).id).type, 'worker');
    app.selection.add(units(g, 1, 'worker')[0].id);
    v = coachView(app);
    assert.deepEqual(v.items.map((i) => i.state), ['done', 'current']);
    assert.equal(g.s.entities.get(markerFor(app, v).id).type, 'tree');
    // Passo da casa: menu aberto, depois posicionamento; o botão indicado acompanha.
    const tree = nearestNode(g, 'wood', home(g).x, home(g).y, 30, 1);
    enqueue(g, { type: 'gather', player: 1, unitIds: [...app.selection], targetId: tree.id });
    run(g, 15);
    app.hud.submenu = 'build';
    v = coachView(app);
    assert.equal(v.objective.id, 'house');
    assert.deepEqual(v.items.find((i) => i.state === 'current').focus, ['build:house']);
    app.hud.submenu = null; app.placement = { type: 'house' };
    v = coachView(app);
    assert.equal(v.items.find((i) => i.state === 'current').key, 'tut.g.placeNear');
    // Depois de posicionar, o menu fecha, mas os itens anteriores continuam feitos.
    app.placement = null;
    const spot = findSpot(g, 1, 'house', home(g), 3, 12);
    place(g, 'house', 1, spot.x, spot.y, false);
    v = coachView(app);
    assert.deepEqual(v.items.map((i) => i.state), ['done', 'done', 'done', 'done', 'current']);
  });

  it('guia: "treine três lanceiros" segue indicando o botão até haver três pedidos', async () => {
    const g = await tutorialGame();
    const c = g.s.campaign;
    for (const id of ['gather', 'house', 'worker', 'farm', 'research', 'barracks']) c.objectives[id] = 'done';
    const spot = findSpot(g, 1, 'barracks', home(g), 4, 14);
    const b = place(g, 'barracks', 1, spot.x, spot.y);
    const app = { g, pid: 1, selection: new Set([b.id]), placement: null, hud: { submenu: null } };
    const current = () => coachView(app).items.find((i) => i.state === 'current');
    assert.equal(currentObjective(g).id, 'army');
    for (let k = 1; k <= 3; k++) {
      assert.equal(current().key, 'tut.g.trainSpearmen', `antes do pedido ${k}`);
      assert.deepEqual(current().focus, ['train:spearman']);
      enqueue(g, { type: 'train', player: 1, buildingId: b.id, unitType: 'spearman' });
      run(g, 1);
    }
    assert.equal(current().key, 'tut.g.waitTrain');
  });
});

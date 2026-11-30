// Muralhas e cerco (2026-11-08, rodada 6): muralha e portão (data/buildings.json), passagem só
// para o dono, traçado em linha, brecha de quem fica bloqueado, sapadores e Trabalho de sapa,
// brechas contadas, e a IA que mura as saídas dos vaus do seu lado e acode à muralha atacada.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, exploreAll, units } from './helpers.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { isPassable, findPath, lineTiles, nearestFreeTile } from '../src/core/pathfinding.js';
import { bonusMult, placementStatus, unitStat, needsRepair, repairCostNow, gatherMult, besieged, unitStatus, techStatus } from '../src/core/rules.js';
import { inTruce, militaryPower } from '../src/core/diplomacy.js';
import { validateData } from '../src/core/data.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { TERRAIN } from '../src/core/constants.js';
import { DIFFICULTY, wallSites, findSpot, engineSite } from '../src/ai/ai.js';
import { paintLadder, paintTower } from '../src/render/sprites.js';
import { center, removeEntity } from '../src/core/state.js';
import { updateFog } from '../src/core/systems.js';

// Retângulo de planície pisável de w × h tiles, longe das duas cidades.
function openArea(g, w, h, minDist = 9) {
  const m = g.s.map;
  for (let y = 3; y < m.h - h - 3; y++) {
    for (let x = 3; x < m.w - w - 3; x++) {
      if (m.starts.some((st) => Math.hypot(st.x - x - w / 2, st.y - y - h / 2) < minDist)) continue;
      let ok = true;
      for (let ty = y; ty < y + h && ok; ty++) {
        for (let tx = x; tx < x + w; tx++) {
          const t = m.terrain[ty * m.w + tx];
          if (!isPassable(m, tx, ty) || (t !== TERRAIN.PLAIN && t !== TERRAIN.STEPPE)) { ok = false; break; }
        }
      }
      if (ok) return { x, y };
    }
  }
  return null;
}
function homeOf(g, pid) { return [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === pid); }
function hasEvent(g, type, key) { return g.events.some((ev) => ev.type === type && ev.key === key); }
function goalOf(b) { return { x0: b.x - 1, y0: b.y - 1, x1: b.x + b.size, y1: b.y + b.size, touch: true }; }

describe('Muralhas e cerco: dados', () => {
  it('31 construções (a cidade do capítulo 2; muralha e portão; a Grande Mesquita; a casa do salitre; trilho, tirar trilho, estação e fiação; a embaixada), 59 técnicas (Trabalho de sapa, Torres de cerco), fichas da muralha e do cerco; dados inválidos são apontados', async () => {
    const d = await data();
    assert.equal(Object.keys(d.buildings).length, 35);   // a Fábrica de chips e o Reservatório (rodada 50); o Campo de aviação, a trincheira e o arame da era 8 (rodada 41); a Estação de radar (rodada 43); a Usina nuclear e a Base de lançamento (rodada 44)
    assert.equal(Object.keys(d.techs).length, 129);   // rodada 50: as 20 da corrida dos chips (capítulo 8); rodada 49: as 13 da corrida espacial (capítulo 7);   // a era 6 (rodada 38); a 7, com mais quatro técnicas (rodada 40); a 8, com mais seis (rodada 41); a da era 9 e as nove dela (rodada 43); a da era 10 e as onze dela (rodada 44)
    assert.ok(d.buildings.wall.wall && d.buildings.gate.gate && d.buildings.gate.wall, 'muralha e portão marcados');
    assert.ok(d.buildings.barracks.researches.includes('sapping'), 'o quartel pesquisa a sapa');
    assert.equal(d.units.worker.bonus.wall, 3, 'sapadores');
    for (const h of ['h.cityWall', 'h.siege']) assert.ok(d.history.entries[h] && d.history.entries[h].en, h);
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.buildings.gate.wall = false;
    bad.techs.sapping.effects[0].target = 'ziggurat';
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('portão')), 'portão');
    assert.ok(errs.some((e) => e.includes('bônus')), 'bônus');
  });
});

describe('Passagem por dono', () => {
  it('num mundo de teste, o caminho pelo portão existe para o dono e fica parcial para o rival; muralha barra até o dono', () => {
    const w = 10, h = 10, terrain = new Uint8Array(w * h), occ = new Int32Array(w * h), gate = new Int16Array(w * h);
    for (let y = 0; y < h; y++) terrain[y * w + 5] = TERRAIN.WATER;   // rio em x = 5
    terrain[8 * w + 5] = TERRAIN.FORD;                                   // vau em (5, 8)
    occ[8 * w + 6] = 99; gate[8 * w + 6] = 1;                            // portão do jogador 1 na saída leste
    const m = { w, h, terrain, occ, gate };
    assert.ok(isPassable(m, 6, 8, 1) && !isPassable(m, 6, 8, 2) && !isPassable(m, 6, 8), 'só o dono passa');
    const goal = { x0: 8, y0: 1, x1: 8, y1: 1, touch: false };
    const own = findPath(m, 1, 1, goal, 9000, 1), rival = findPath(m, 1, 1, goal, 9000, 2);
    assert.ok(own && !own.partial && own.some((p) => Math.floor(p.x) === 6 && Math.floor(p.y) === 8), 'o dono atravessa pelo portão');
    assert.ok(!rival || rival.partial, 'o rival não chega');
    occ[8 * w + 6] = 55; gate[8 * w + 6] = 0;                            // muralha no lugar do portão
    const blocked = findPath(m, 1, 1, goal, 9000, 1);
    assert.ok(!blocked || blocked.partial, 'a muralha barra o próprio dono');
  });

  it('portão e muralha de verdade: passagem por dono, portão caído reabre, o salvamento recompõe a grade', async () => {
    const g = await newGame();
    const area = openArea(g, 6, 6);
    assert.ok(area, 'área aberta');
    const gate = place(g, 'gate', 1, area.x + 2, area.y + 2), wall = place(g, 'wall', 1, area.x + 3, area.y + 2);
    const m = g.s.map;
    assert.ok(isPassable(m, gate.x, gate.y, 1), 'o dono passa pelo portão');
    assert.ok(!isPassable(m, gate.x, gate.y, 2) && !isPassable(m, gate.x, gate.y), 'o rival não passa');
    assert.ok(!isPassable(m, wall.x, wall.y, 1), 'a muralha barra até o dono');
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.ok(isPassable(g2.s.map, gate.x, gate.y, 1) && !isPassable(g2.s.map, gate.x, gate.y, 2), 'a grade de portões volta do salvamento');
    removeEntity(g, gate);
    assert.ok(isPassable(m, gate.x, gate.y, 2), 'portão caído: passagem livre');
  });
});

describe('Traçado de muralha', () => {
  it('lineTiles dá um traçado 8-conexo entre dois tiles, com as pontas', () => {
    const L = lineTiles(2, 3, 7, 5);
    assert.equal(L.length, 6);
    assert.deepEqual(L[0], { x: 2, y: 3 });
    assert.deepEqual(L[5], { x: 7, y: 5 });
    for (let i = 1; i < L.length; i++) assert.ok(Math.abs(L[i].x - L[i - 1].x) <= 1 && Math.abs(L[i].y - L[i - 1].y) <= 1, 'passos vizinhos');
    assert.equal(lineTiles(4, 4, 4, 4).length, 1);
    assert.equal(lineTiles(9, 2, 2, 2).length, 8);
  });

  it('canteiros sem construtor valem; quem acaba um tramo segue ao vizinho até o traçado inteiro ficar de pé, sem aviso por tramo', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const area = openArea(g, 8, 5);
    assert.ok(area, 'área aberta');
    const p = g.s.players[1];
    p.resources.clay = 200; p.resources.wood = 100;
    const a = spawn(g, 'worker', 1, area.x + 1.5, area.y + 1.5), b = spawn(g, 'worker', 1, area.x + 5.5, area.y + 1.5);
    const tiles = lineTiles(area.x + 1, area.y + 3, area.x + 6, area.y + 3);
    tiles.forEach((t, i) => enqueue(g, { type: 'build', player: 1, unitIds: i === 0 ? [a.id] : i === 3 ? [b.id] : [], buildingType: 'wall', x: t.x, y: t.y }));
    runTicks(g, 2);
    const walls = () => [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.type === 'wall' && e.owner === 1);
    assert.equal(walls().length, 6, 'seis canteiros');
    assert.equal(p.resources.clay, 200 - 6 * 15, 'pagos');
    runTicks(g, 600);
    assert.ok(walls().every((e) => e.complete), `todos de pé: ${walls().filter((e) => e.complete).length} de 6`);
    assert.ok(!hasEvent(g, 'notify', 'msg.buildComplete'), 'sem aviso por tramo');
    assert.ok(a.order === null && b.order === null, 'construtores ociosos no fim');
  });
});

describe('Cerco: brecha', () => {
  it('saídas dos vaus muradas pelo rival fecham o caminho; os soldados atacam o tramo à frente, contam a brecha e seguem por ela', async () => {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    const h1 = homeOf(g, 1), h2 = homeOf(g, 2), c2 = center(h2), m = g.s.map;
    const crossings = wallSites(g, 2, c2);
    assert.ok(crossings.length >= 2, `travessias do rio: ${crossings.length}`);
    const placed = [];
    const skipped = [];
    for (const sites of crossings) for (const s of sites) { const ps = placementStatus(g, 2, 'wall', s.x, s.y); if (ps.ok) placed.push(place(g, s.gate ? 'gate' : 'wall', 2, s.x, s.y)); else skipped.push(`${s.x},${s.y}:${ps.key}`); }
    assert.ok(placed.filter((b) => b.type === 'gate').length >= 2, 'um portão por travessia');
    const from = nearestFreeTile(m, h1.x - 2, h1.y + 1, 6);
    assert.ok(from, 'ponto de partida');
    const goal = goalOf(h2);
    const rivalPath = findPath(m, from.x, from.y, goal, 20000, 1);
    assert.ok(!rivalPath || rivalPath.partial, `para o rival, o caminho está fechado (saídas sem muralha: ${skipped.join(' ') || 'nenhuma'})`);
    const ownPath = findPath(m, from.x, from.y, goal, 20000, 2);
    assert.ok(ownPath && !ownPath.partial, 'para o dono, o portão abre caminho');
    // Dois lanceiros do jogador 1 avançam sobre o centro rival: param no tramo e abrem brecha.
    const s1 = spawn(g, 'spearman', 1, from.x + 0.5, from.y + 0.5), s2 = spawn(g, 'spearman', 1, from.x + 0.5, from.y + 1.5);
    enqueue(g, { type: 'attackMove', player: 1, unitIds: [s1.id, s2.id], x: c2.x, y: c2.y });
    // Atacar um tramo rival: pela brecha (caminho fechado) ou pela aquisição do avanço (tramo à vista).
    const isBreaching = (u) => { if (!u.order || u.order.type !== 'attack') return false; const t = g.s.entities.get(u.order.target); return !!t && t.kind === 'building' && t.owner === 2 && !!g.data.buildings[t.type].wall; };
    for (let t = 0; t < 1500 && !isBreaching(s1); t += 10) runTicks(g, 10);
    assert.ok(isBreaching(s1), 'ataca um tramo rival');
    const target = g.s.entities.get(s1.order.target);
    assert.ok(target && target.owner === 2 && g.data.buildings[target.type].wall, 'contra um tramo rival');
    assert.equal(s1.order.resume.type, 'attackMove', 'guarda o avanço para retomar');
    // Cada tramo alvejado cai ao primeiro golpe; uma brecha num tile só de quina não abre passagem
    // (o A* não corta quinas), e o soldado volta a procurar o tramo seguinte até o caminho abrir.
    let opened = 0;
    for (let round = 0; round < 4 && !(findPath(m, from.x, from.y, goal, 20000, 1) || { partial: true }).partial === false; round++) {
      for (let t = 0; t < 600 && !isBreaching(s1); t += 10) runTicks(g, 10);
      const tgt = isBreaching(s1) ? g.s.entities.get(s1.order.target) : null;
      if (!tgt) break;
      tgt.hp = 3;
      for (let t = 0; t < 600 && g.s.entities.has(tgt.id); t += 10) runTicks(g, 10);
      if (!g.s.entities.has(tgt.id)) opened++;
      runTicks(g, 20);
    }
    assert.ok(opened >= 1, 'ao menos uma brecha aberta');
    assert.equal(g.s.players[1].stats.breaches, opened, 'brechas contadas');
    assert.ok(hasEvent(g, 'notify', 'msg.breach'), 'aviso da brecha');
    assert.ok(s1.order && (s1.order.type === 'attackMove' || s1.order.type === 'attack'), 'retoma o avanço');
    const after = findPath(m, from.x, from.y, goal, 20000, 1);
    assert.ok(after && !after.partial, `o caminho do rival está aberto pela brecha ( tramos caídos)`);
  });
});

describe('Sapadores e Trabalho de sapa', () => {
  it('o trabalhador tira 5 por golpe da muralha (3 × 3 − 4), o lanceiro o seu ataque menos 4 e, com a sapa, o dobro menos 4', async () => {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    const area = openArea(g, 8, 5);
    assert.ok(area, 'área aberta');
    const wall = place(g, 'wall', 2, area.x + 4, area.y + 2);
    const wk = spawn(g, 'worker', 1, area.x + 3.5, area.y + 2.5);
    updateFog(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [wk.id], targetId: wall.id });
    runTicks(g, 3);
    assert.equal(Math.round((500 - wall.hp) * 10) / 10, 5, `trabalhador: ${500 - wall.hp}`);
    enqueue(g, { type: 'stop', player: 1, unitIds: [wk.id] });
    runTicks(g, 1);
    wall.hp = 500;
    const sp = spawn(g, 'spearman', 1, area.x + 4.5, area.y + 3.5);
    updateFog(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [sp.id], targetId: wall.id });
    runTicks(g, 3);
    const atk = unitStat(g, 1, 'spearman', 'attack');   // o governante pode somar ataque (Eannatum: +1)
    assert.equal(Math.round((500 - wall.hp) * 10) / 10, atk - 4, `lanceiro: ${500 - wall.hp}`);
    assert.equal(bonusMult(g, 1, 'spearman', 'wall'), 1);
    g.s.players[1].techs.citystate = true; g.s.players[1].techs.sapping = true;
    assert.equal(bonusMult(g, 1, 'spearman', 'wall'), 2);
    wall.hp = 500; sp.cd = 0;
    runTicks(g, 3);
    assert.equal(Math.round((500 - wall.hp) * 10) / 10, atk * 2 - 4, `lanceiro com sapa: ${500 - wall.hp}`);
  });
});

describe('IA: muralhas nos vaus', () => {
  it('a IA difícil mura as saídas dos vaus do seu lado com um portão por travessia, o rival não passa e ela passa; atingida a muralha, acode', async () => {
    const g = await newGame();
    DIFFICULTY.test_walls = { ...DIFFICULTY.hard, walls: { at: 0 }, firstAttack: 1e9, barracksAt: 1e9, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], trade: { ...DIFFICULTY.hard.trade, marketAt: 1e9 } };
    try {
      const p1 = g.s.players[1], p2 = g.s.players[2];
      p1.controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_walls';
      exploreAll(g, 2);
      p2.resources.clay = 900; p2.resources.wood = 400; p2.resources.food = 600;
      const h1 = homeOf(g, 1), h2 = homeOf(g, 2), c2 = center(h2), m = g.s.map;
      const crossings = wallSites(g, 2, c2);
      assert.ok(crossings.length >= 2, `travessias: ${crossings.length}`);
      runTicks(g, 4500);   // 7,5 min: a cheia do 1º ano (3,5 a 4,9 min) fecha os vaus do canal no caminho dos construtores
      let gates = 0;
      const open = [];
      for (const sites of crossings) {
        let hasGate = false;
        for (const s of sites) {
          const e = g.s.entities.get(m.occ[s.y * m.w + s.x]);
          if (!e) { if (placementStatus(g, 2, 'wall', s.x, s.y).ok) open.push(`${s.x},${s.y}`); continue; }
          if (e.kind === 'building' && e.owner === 2 && e.type === 'gate' && e.complete) hasGate = true;
        }
        if (hasGate) gates++;
      }
      assert.equal(open.length, 0, `saídas por murar: ${open.join(' ')}`);
      assert.equal(gates, crossings.length, 'um portão pronto por travessia');
      const from = nearestFreeTile(m, h1.x - 2, h1.y + 1, 6);
      const rival = findPath(m, from.x, from.y, goalOf(h2), 20000, 1);
      assert.ok(!rival || rival.partial, 'o jogador 1 não chega ao centro da IA');
      const back = nearestFreeTile(m, h2.x + 4, h2.y + 1, 6);
      const own = findPath(m, back.x, back.y, goalOf(h1), 20000, 2);
      assert.ok(own && !own.partial, 'a IA sai pelo seu portão');
      // Atingida uma muralha longe do centro, a IA manda soldados ao agressor.
      const def = [];
      for (let i = 0; i < 4; i++) def.push(spawn(g, 'spearman', 2, c2.x + 2 + i * 0.8, c2.y + 3));
      const wall = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.owner === 2 && e.type === 'wall' && e.complete);
      assert.ok(wall, 'uma muralha pronta');
      const spot = nearestFreeTile(m, wall.x + (h1.x > wall.x ? 1 : -1), wall.y, 3);
      const foe = spawn(g, 'spearman', 1, spot.x + 0.5, spot.y + 0.5);
      exploreAll(g, 1); updateFog(g);
      enqueue(g, { type: 'attack', player: 1, unitIds: [foe.id], targetId: wall.id });
      for (let t = 0; t < 300 && !def.some((u) => u.order && u.order.type === 'attack' && u.order.target === foe.id); t += 10) runTicks(g, 10);
      assert.ok(def.some((u) => u.order && u.order.type === 'attack' && u.order.target === foe.id), 'defensores acodem à muralha atacada');
    } finally {
      delete DIFFICULTY.test_walls;
    }
  });
});

// Reparo e fome de cerco (2026-11-08, rodada 8): data/combat.json, blocos repair e siege.

// Soldados de `pid` parados perto do centro `c`: em formação, não saem do posto.
function camp(g, pid, n, c, dir = 1) {
  const m = g.s.map, out = [];
  for (let i = 0; i < n; i++) {
    const t = nearestFreeTile(m, Math.floor(c.x + dir * (5 + i)), Math.floor(c.y + dir * 3), 3);
    const u = spawn(g, 'spearman', pid, t.x + 0.5, t.y + 0.5);
    u.stance = 'line';
    assert.atMost(Math.hypot(u.x - c.x, u.y - c.y), 12, 'dentro do raio do cerco');
    out.push(u);
  }
  return out;
}

describe('Reparo e fome de cerco: dados', () => {
  it('data/combat.json traz reparo e cerco com fichas; parâmetros inválidos são apontados', async () => {
    const d = await data();
    assert.equal(d.combat.repair.historyRef, 'h.repair');
    assert.equal(d.combat.siege.historyRef, 'h.hunger');
    for (const h of ['h.repair', 'h.hunger']) assert.ok(d.history.entries[h] && d.history.entries[h].en, h);
    assert.ok(d.buildings.center.repairCost, 'o Complexo do templo tem custo de reparo');
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.combat.repair.costFrac = 0;
    bad.combat.siege.foodMult = 1.5;
    bad.buildings.center.repairCost = { ouro: 5 };
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('reparo')), 'reparo');
    assert.ok(errs.some((e) => e.includes('cerco')), 'cerco');
    assert.ok(errs.some((e) => e.includes('ouro')), 'custo de reparo');
  });
});

describe('Reparo', () => {
  async function site(hp = 250) {
    const g = await newGame();
    exploreAll(g, 1);
    const area = openArea(g, 8, 5);
    assert.ok(area, 'área aberta');
    const wall = place(g, 'wall', 1, area.x + 3, area.y + 2);
    wall.hp = hp;
    const w = spawn(g, 'worker', 1, area.x + 2.5, area.y + 2.5);
    g.s.players[1].resources.clay = 100;
    return { g, area, wall, w, p: g.s.players[1] };
  }

  it('o trabalhador conserta a muralha, paga metade do preço conforme o dano e para quando ela fica inteira', async () => {
    const { g, wall, w, p } = await site(250);
    assert.ok(needsRepair(g, wall));
    assert.deepEqual(repairCostNow(g, wall), { clay: 4 }, 'metade do dano, metade de 7,5, arredondado para cima');
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: wall.id });
    runTicks(g, 2);
    assert.equal(w.order && w.order.type, 'repair');
    runTicks(g, 40);
    assert.ok(wall.hp > 250 && wall.hp < 500, `reparo em curso: ${wall.hp}`);
    runTicks(g, 40);
    assert.equal(wall.hp, 500, 'inteira em 6 s de trabalho');
    assert.equal(w.order, null, 'o trabalhador fica livre');
    assert.ok(Math.abs(p.resources.clay - (100 - 3.75)) < 1e-6, `barro: ${p.resources.clay}`);
    assert.ok(Math.abs(p.stats.repaired - 250) < 1e-6, 'vida reparada contada');
    assert.ok(!needsRepair(g, wall));
  });

  it('a construção atingida há menos de 5 s espera; passado o assalto, o reparo volta', async () => {
    const { g, wall, w } = await site(250);
    wall.hitT = g.s.tick;
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: wall.id });
    runTicks(g, 30);
    assert.equal(wall.hp, 250, 'sob ataque não se conserta');
    assert.equal(w.order && w.order.type, 'repair', 'o trabalhador espera');
    runTicks(g, 40);
    assert.ok(wall.hp > 250, `voltou a consertar: ${wall.hp}`);
  });

  it('sem recursos o trabalhador desiste e avisa', async () => {
    const { g, wall, w, p } = await site(250);
    p.resources.clay = 0;
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: wall.id });
    runTicks(g, 5);
    assert.equal(wall.hp, 250);
    assert.equal(w.order, null);
    assert.ok(hasEvent(g, 'notify', 'msg.repairNoRes'), 'aviso');
  });

  it('recusa construção rival, construção inteira e ordem sem trabalhador', async () => {
    const { g, area, wall, w } = await site(250);
    const foe = place(g, 'wall', 2, area.x + 5, area.y + 2);
    foe.hp = 100;
    const whole = place(g, 'wall', 1, area.x + 3, area.y + 3);
    const sp = spawn(g, 'spearman', 1, area.x + 2.5, area.y + 1.5);
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: foe.id });
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: whole.id });
    enqueue(g, { type: 'repair', player: 1, unitIds: [sp.id], targetId: wall.id });
    runTicks(g, 1);
    const keys = g.events.filter((ev) => ev.type === 'rejected').map((ev) => ev.key);
    assert.deepEqual(keys, ['why.badTarget', 'why.noRepair', 'why.noWorkers']);
  });

  it('acabado um tramo, segue ao vizinho danificado; o Complexo do templo usa o seu custo de reparo', async () => {
    const { g, area, wall, w } = await site(400);
    const next = place(g, 'wall', 1, area.x + 3, area.y + 3);
    next.hp = 400;
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: wall.id });
    runTicks(g, 70);
    assert.equal(wall.hp, 500);
    assert.equal(next.hp, 500, 'o vizinho também');
    const home = homeOf(g, 1);
    home.hp = 1400;
    assert.deepEqual(repairCostNow(g, home), { wood: 5, clay: 5 }, 'um quinze avos de metade de 150');
  });

  it('salvar com reparo em curso não diverge', async () => {
    const { g, wall, w } = await site(100);
    enqueue(g, { type: 'repair', player: 1, unitIds: [w.id], targetId: wall.id });
    runTicks(g, 20);
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    runTicks(g, 50); runTicks(g2, 50);
    assert.equal(stateHash(g2), stateHash(g));
  });
});

describe('Cidade sitiada', () => {
  async function city() {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    return { g, p: g.s.players[1], c: center(homeOf(g, 1)) };
  }

  it('quatro soldados rivais perto do centro por 15 s sitiam: alimento pela metade, madeira igual; expulsos, o cerco acaba', async () => {
    const { g, p, c } = await city();
    const food0 = gatherMult(g, 1, 'food'), farm0 = gatherMult(g, 1, 'farm'), wood0 = gatherMult(g, 1, 'wood');
    const foes = camp(g, 2, 4, c);
    runTicks(g, 130);
    assert.ok(!besieged(g, 1), 'ainda não');
    runTicks(g, 20);
    assert.ok(besieged(g, 1), 'sitiada');
    assert.ok(hasEvent(g, 'notify', 'msg.siegeStart'), 'aviso');
    assert.equal(p.stats.sieges, 1);
    assert.ok(Math.abs(gatherMult(g, 1, 'food') - food0 * 0.5) < 1e-9, 'coleta de alimento');
    assert.ok(Math.abs(gatherMult(g, 1, 'farm') - farm0 * 0.5) < 1e-9, 'campos');
    assert.ok(Math.abs(gatherMult(g, 1, 'wood') - wood0) < 1e-9, 'madeira não muda');
    for (const u of foes) removeEntity(g, u);
    runTicks(g, 100);
    assert.ok(!besieged(g, 1), 'o cerco acabou');
    assert.ok(hasEvent(g, 'notify', 'msg.siegeEnd'), 'aviso do fim');
    assert.ok(Math.abs(gatherMult(g, 1, 'food') - food0) < 1e-9, 'coleta normal');
  });

  it('defensores em número igual, poucos soldados, trégua e tutorial não deixam sitiar', async () => {
    const a = await city();
    camp(a.g, 2, 4, a.c); camp(a.g, 1, 4, a.c, -1);
    runTicks(a.g, 200);
    assert.ok(!besieged(a.g, 1), 'defensores em número igual');
    const b = await city();
    camp(b.g, 2, 3, b.c);
    runTicks(b.g, 200);
    assert.ok(!besieged(b.g, 1), 'só três soldados');
    const c = await city();
    c.g.s.diplomacy.truceUntil = 1e9;
    assert.ok(inTruce(c.g), 'trégua');
    camp(c.g, 2, 4, c.c);
    runTicks(c.g, 200);
    assert.ok(!besieged(c.g, 1), 'em trégua');
    const d = await city();
    d.g.s.mode = 'tutorial';
    camp(d.g, 2, 4, d.c);
    runTicks(d.g, 200);
    assert.ok(!besieged(d.g, 1), 'no tutorial');
  });

  it('sitiada, nenhuma rota parte; acabado o cerco, a caravana sai', async () => {
    const { g, p } = await city();
    const area = openArea(g, 6, 5);
    assert.ok(area, 'área aberta');
    const mk = place(g, 'market', 1, area.x + 2, area.y + 1);
    mk.route = 'highlands';
    p.resources.food = 300;
    p.siege = { active: true, pressure: 0, calm: 0, since: 0, starve: 0 };
    runTicks(g, 60);
    assert.ok(besieged(g, 1), 'ainda sitiada');
    assert.equal(units(g, 1, 'caravan').length, 0, 'nenhuma caravana');
    assert.ok(mk.tradeBlocked, 'partida bloqueada');
    runTicks(g, 40);
    assert.ok(!besieged(g, 1), 'cerco acabou');
    assert.equal(units(g, 1, 'caravan').length, 1, 'a caravana saiu');
  });

  it('sitiada e sem alimento, morre uma pessoa a cada 20 s, trabalhadores primeiro; alimentada, para', async () => {
    const { g, p, c } = await city();
    const sp = spawn(g, 'spearman', 1, c.x - 9, c.y - 2);
    sp.stance = 'line';
    camp(g, 2, 4, c);
    p.resources.food = 0; p.hungry = true;
    const w0 = units(g, 1, 'worker').length;
    runTicks(g, 420);
    assert.ok(besieged(g, 1), 'sitiada');
    assert.equal(p.stats.starved || 0, 0, 'ainda ninguém');
    runTicks(g, 20);
    assert.equal(p.stats.starved, 1, 'a primeira morte');
    assert.ok(hasEvent(g, 'notify', 'msg.starved'), 'aviso');
    runTicks(g, 200);
    assert.equal(p.stats.starved, 2, 'a segunda, 20 s depois');
    assert.equal(units(g, 1, 'worker').length, w0 - 2, 'trabalhadores primeiro');
    assert.ok(g.s.entities.has(sp.id), 'o soldado segue vivo');
    p.resources.food = 2000; p.hungry = false;
    runTicks(g, 300);
    assert.equal(p.stats.starved, 2, 'alimentada, para');
  });

  it('salvar durante o cerco não diverge', async () => {
    const { g, c } = await city();
    camp(g, 2, 4, c);
    runTicks(g, 200);
    assert.ok(besieged(g, 1));
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.ok(besieged(g2, 1), 'o cerco vem do salvamento');
    runTicks(g, 60); runTicks(g2, 60);
    assert.equal(stateHash(g2), stateHash(g));
  });
});

describe('IA: reparo', () => {
  async function aiCity() {
    const g = await newGame();
    DIFFICULTY.test_repair = { ...DIFFICULTY.normal, firstAttack: 1e9, barracksAt: 1e9, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], walls: { at: 1e9, max: 0 }, repair: { crew: 1, below: 0.9 }, trade: { ...DIFFICULTY.normal.trade, marketAt: 1e9 } };
    const p2 = g.s.players[2];
    g.s.players[1].controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_repair';
    exploreAll(g, 2);
    p2.resources.clay = 300; p2.resources.wood = 300;
    const h2 = homeOf(g, 2), t = nearestFreeTile(g.s.map, h2.x + 6, h2.y + 1, 6);
    const wall = place(g, 'wall', 2, t.x, t.y);
    wall.hp = 100;
    return { g, wall };
  }
  const fixer = (g, wall) => units(g, 2, 'worker').find((u) => u.order && u.order.type === 'repair' && u.order.target === wall.id);

  it('longe do inimigo, a IA manda um trabalhador à muralha danificada', async () => {
    const { g, wall } = await aiCity();
    try {
      for (let i = 0; i < 40 && !fixer(g, wall); i++) runTicks(g, 10);
      assert.ok(fixer(g, wall), 'um trabalhador foi reparar');
      runTicks(g, 300);
      assert.ok(wall.hp > 100, `muralha em reparo: ${wall.hp}`);
    } finally { delete DIFFICULTY.test_repair; }
  });

  it('com soldado rival a 8 tiles, a IA não repara', async () => {
    const { g, wall } = await aiCity();
    try {
      const foe = spawn(g, 'spearman', 1, wall.x + 3.5, wall.y + 0.5);
      foe.stance = 'line';
      for (let i = 0; i < 40; i++) { runTicks(g, 10); assert.ok(!fixer(g, wall), 'ninguém sob fogo'); }
      assert.equal(wall.hp, 100);
    } finally { delete DIFFICULTY.test_repair; }
  });
});

// Escadas e torres (2026-11-08, rodada 9): engenhos de cerco treinados na Oficina e encostados a um
// tramo rival; passagem só para a infantaria do dono; queda do engenho e do tramo; a IA que os usa.
describe('Escadas e torres: dados', () => {
  it('a Oficina treina os dois engenhos e pesquisa a torre; fichas e parâmetros; dados inválidos são apontados', async () => {
    const d = await data();
    assert.deepEqual(d.buildings.workshop.trains, ['ladder', 'siegeTower', 'cannon', 'armoredCar', 'truck', 'tank', 'gasMortar', 'mediumTank', 'aaGun', 'rocketLauncher', 'battleTank', 'samBattery', 'missileLauncher']);   // o canhão da era 6 (rodada 38), o carro blindado e o caminhão da 7 (rodada 40), o tanque e o morteiro de gás da 8 (rodada 41), o tanque médio, o canhão antiaéreo e o lança-foguetes da 9 (rodada 43) e o tanque de batalha, a bateria antiaérea e o lançador de mísseis da 10 (rodada 44), escondidos fora das eras
    assert.ok(d.buildings.workshop.researches.includes('towers'), 'a Oficina pesquisa as torres');
    assert.ok(d.techs.towers.requires.techs.includes('citystate'), 'a torre pede a Cidade-Estado');
    assert.deepEqual(d.units.ladder.requires, ['citystate']);
    assert.deepEqual(d.units.siegeTower.requires, ['towers']);
    assert.ok(d.units.ladder.scale.climb < d.units.siegeTower.scale.climb, 'a escada é mais lenta de subir');
    assert.ok(d.units.ladder.hp < d.units.siegeTower.hp, 'a escada é mais frágil');
    for (const h of ['h.ladders', 'h.towers']) {
      const f = d.history.entries[h];
      assert.ok(f && f['pt-BR'] && f.en && f.sources.length >= 3, h);
    }
    assert.ok(/Anacronismo declarado/.test(d.history.entries['h.towers']['pt-BR'].simplification), 'o anacronismo da torre está declarado');
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.units.ladder.scale.climb = 0;
    bad.combat.scale.classes = ['fantasma'];
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('engenho')), 'engenho');
    assert.ok(errs.some((e) => e.includes('escalada')), 'escalada');
  });

  it('a escada pede a Cidade-Estado e a torre, a pesquisa, que também pede a Cidade-Estado; a Oficina treina', async () => {
    const g = await newGame();
    const p = g.s.players[1];
    p.resources.food = 2000; p.resources.wood = 2000; p.resources.clay = 2000; p.resources.copper = 200;
    assert.ok(!unitStatus(g, 1, 'ladder').ok, 'sem Cidade-Estado');
    assert.ok(!unitStatus(g, 1, 'siegeTower').ok, 'sem a pesquisa');
    assert.ok(!techStatus(g, 1, 'towers').ok, 'sem a Cidade-Estado');
    p.techs.citystate = true;
    assert.ok(unitStatus(g, 1, 'ladder').ok, unitStatus(g, 1, 'ladder').reasons.map((r) => r.key).join());
    const h1 = homeOf(g, 1), t = nearestFreeTile(g.s.map, h1.x + 7, h1.y + 1, 8);
    const shop = place(g, 'workshop', 1, t.x, t.y);
    enqueue(g, { type: 'train', player: 1, buildingId: shop.id, unitType: 'ladder' });
    runTicks(g, 125);
    assert.equal(units(g, 1, 'ladder').length, 1, 'escada treinada');
    assert.ok(techStatus(g, 1, 'towers').ok, techStatus(g, 1, 'towers').reasons.map((r) => r.key).join());
    p.techs.towers = true;
    assert.ok(unitStatus(g, 1, 'siegeTower').ok, 'a torre liberada');
  });
});

describe('Escadas e torres: o engenho no muro', () => {
  // Anel de muralha rival numa área de 10 × 10: o miolo só se alcança por cima do muro.
  async function scene() {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    const area = openArea(g, 10, 10);
    assert.ok(area, 'área aberta');
    for (let y = area.y + 2; y <= area.y + 7; y++) for (let x = area.x + 2; x <= area.x + 7; x++) {
      if (x === area.x + 2 || x === area.x + 7 || y === area.y + 2 || y === area.y + 7) place(g, 'wall', 2, x, y);
    }
    updateFog(g);
    const wall = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'wall' && e.x === area.x + 2 && e.y === area.y + 4);
    return { g, m: g.s.map, area, wall, i: wall.y * g.s.map.w + wall.x, inside: { x: area.x + 4.5, y: area.y + 4.5 }, foot: { x: wall.x - 0.5, y: wall.y + 0.5 } };
  }
  function raise(sc, type = 'ladder') {
    const e = spawn(sc.g, type, 1, sc.foot.x, sc.foot.y);
    enqueue(sc.g, { type: 'scale', player: 1, unitIds: [e.id], targetId: sc.wall.id });
    runTicks(sc.g, sc.g.data.units[type].scale.setup * 10 + 2);
    assert.ok(e.lean && e.order.up, `${type} encostado`);
    return e;
  }

  it('sem caminho antes; a escada encosta em 3 s e abre o tile só para a infantaria do dono, com avisos', async () => {
    const sc = await scene(), { g, m, wall, foot } = sc;
    const goal = { x0: sc.area.x + 4, y0: sc.area.y + 4, x1: sc.area.x + 4, y1: sc.area.y + 4, touch: false };
    const before = findPath(m, Math.floor(foot.x), Math.floor(foot.y), goal, 9000, 1, true);
    assert.ok(!before || before.partial, 'o anel fecha o miolo');
    const lad = spawn(g, 'ladder', 1, foot.x, foot.y);
    enqueue(g, { type: 'scale', player: 1, unitIds: [lad.id], targetId: wall.id });
    runTicks(g, 29);
    assert.ok(!lad.lean, 'ainda encostando');
    assert.ok(!isPassable(m, wall.x, wall.y, 1, true), 'muro fechado');
    runTicks(g, 2);
    assert.ok(lad.lean && lad.order.up, 'encostada');
    assert.ok(isPassable(m, wall.x, wall.y, 1, true), 'a infantaria do dono passa');
    assert.ok(!isPassable(m, wall.x, wall.y, 1), 'quem não sobe segue barrado');
    assert.ok(!isPassable(m, wall.x, wall.y, 2, true), 'o rival não passa');
    assert.equal(g.s.players[1].stats.scaled, 1, 'contada');
    assert.ok(hasEvent(g, 'notify', 'msg.ladderUp') && hasEvent(g, 'notify', 'msg.scaleUp'), 'avisos');
    assert.equal(g.s.players[2].hitBy.attacker, lad.id, 'a IA acode como à muralha atingida');
    const after = findPath(m, Math.floor(foot.x), Math.floor(foot.y), goal, 9000, 1, true);
    assert.ok(after && !after.partial, 'o caminho passa pelo engenho');
  });

  it('o soldado cruza, mais depressa pela torre do que pela escada; carro e trabalhador não sobem', async () => {
    async function crossing(type) {
      const sc = await scene();
      raise(sc, type);
      const s = spawn(sc.g, 'spearman', 1, sc.foot.x, sc.foot.y);
      enqueue(sc.g, { type: 'move', player: 1, unitIds: [s.id], x: sc.wall.x + 2.5, y: sc.wall.y + 0.5 });
      let t = 0;
      for (; t < 300 && Math.floor(s.x) <= sc.wall.x; t++) runTicks(sc.g, 1);
      assert.ok(Math.floor(s.x) > sc.wall.x, `${type}: chegou ao miolo (x ${s.x})`);
      return t;
    }
    const viaLadder = await crossing('ladder'), viaTower = await crossing('siegeTower');
    assert.ok(viaLadder > viaTower, `escada ${viaLadder} ticks, torre ${viaTower}`);
    const sc = await scene();
    raise(sc);
    const wagon = spawn(sc.g, 'wagon', 1, sc.foot.x, sc.foot.y - 1), wk = spawn(sc.g, 'worker', 1, sc.foot.x, sc.foot.y + 1);
    enqueue(sc.g, { type: 'move', player: 1, unitIds: [wagon.id, wk.id], x: sc.inside.x, y: sc.inside.y });
    runTicks(sc.g, 200);
    for (const u of [wagon, wk]) assert.ok(Math.floor(u.x) < sc.wall.x, `${u.type} não subiu (x ${u.x})`);
  });

  it('derrubada a escada, o tile fecha, quem subia desce e o caminho deixa de existir', async () => {
    const sc = await scene(), { g, m, wall, i } = sc;
    const lad = raise(sc);
    const s = spawn(g, 'spearman', 1, wall.x + 0.5, wall.y + 0.5);
    s.stance = 'line'; s.post = { x: wall.x + 0.5, y: wall.y + 0.5 };
    lad.hp = 1;
    const foe = spawn(g, 'spearman', 2, wall.x + 1.5, wall.y + 0.5);
    updateFog(g);
    enqueue(g, { type: 'attack', player: 2, unitIds: [foe.id], targetId: lad.id });
    runTicks(g, 10);
    assert.ok(!g.s.entities.has(lad.id), 'a escada caiu');
    assert.equal(m.scale[i], 0, 'tile fechado');
    assert.ok(!isPassable(m, wall.x, wall.y, 1, true), 'muro fechado de novo');
    assert.equal(m.occ[Math.floor(s.y) * m.w + Math.floor(s.x)], 0, `quem subia desceu para o chão (${s.x}, ${s.y})`);
  });

  it('caído o tramo, o engenho fica sem ordem e a brecha, aberta; ordem nova solta o engenho, que volta ao pé', async () => {
    const a = await scene();
    const lad = raise(a);
    removeEntity(a.g, a.wall);
    runTicks(a.g, 2);
    assert.ok(a.g.s.entities.has(lad.id) && lad.order === null && !lad.lean, 'engenho inteiro, sem ordem');
    assert.equal(a.m.scale[a.i], 0, 'grade limpa');
    assert.ok(isPassable(a.m, a.wall.x, a.wall.y), 'tile livre para todos');
    const b = await scene();
    const tower = raise(b, 'siegeTower');
    const foot = { ...tower.lean };
    enqueue(b.g, { type: 'stop', player: 1, unitIds: [tower.id] });
    runTicks(b.g, 1);
    assert.ok(!tower.lean, 'solta');
    assert.ok(!isPassable(b.m, b.wall.x, b.wall.y, 1, true), 'tile fechado');
    assert.equal(Math.floor(tower.x), Math.floor(foot.x), 'de volta ao pé');
    assert.equal(b.m.occ[Math.floor(tower.y) * b.m.w + Math.floor(tower.x)], 0, 'fora do muro');
  });

  it('dois engenhos vão a tramos diferentes; tramo ocupado passa ao vizinho; portão, muro próprio, canteiro e trégua são recusados', async () => {
    const sc = await scene(), { g, m, wall, foot, area } = sc;
    const a = spawn(g, 'ladder', 1, foot.x, foot.y), b = spawn(g, 'ladder', 1, foot.x, foot.y + 1);
    enqueue(g, { type: 'scale', player: 1, unitIds: [a.id, b.id], targetId: wall.id });
    runTicks(g, 1);
    assert.equal(a.order.target, wall.id, 'o primeiro no tramo clicado');
    assert.ok(b.order.target !== wall.id && b.order.type === 'scale', 'o segundo em outro');
    runTicks(g, 100);
    assert.ok(a.lean && b.lean && a.lean.i !== b.lean.i, 'cada um no seu tramo');
    const c = spawn(g, 'ladder', 1, foot.x, foot.y - 1);
    c.order = { type: 'scale', target: wall.id };   // a ordem foi dada antes de o tramo se ocupar
    runTicks(g, 1);
    assert.ok(c.order.target !== wall.id && !m.scale[(g.s.entities.get(c.order.target).y) * m.w + g.s.entities.get(c.order.target).x], 'passa ao tramo livre vizinho');
    const d = spawn(g, 'ladder', 1, area.x + 0.5, area.y + 0.5);
    const gate = place(g, 'gate', 2, area.x, area.y + 9), own = place(g, 'wall', 1, area.x + 1, area.y + 9), site = place(g, 'wall', 2, area.x + 2, area.y + 9, false);
    for (const t of [gate, own, site]) {
      g.events.length = 0;
      enqueue(g, { type: 'scale', player: 1, unitIds: [d.id], targetId: t.id });
      runTicks(g, 1);
      assert.ok(hasEvent(g, 'rejected', 'why.badTarget'), `recusa ${t.type} de ${t.owner}`);
    }
    g.events.length = 0;
    g.s.diplomacy.truceUntil = 1e9;
    assert.ok(inTruce(g), 'trégua');
    enqueue(g, { type: 'scale', player: 1, unitIds: [d.id], targetId: wall.id });
    runTicks(g, 1);
    assert.ok(hasEvent(g, 'rejected', 'why.truce'), 'recusa na trégua');
  });

  it('o engenho não ataca nem revida; quem abria brecha ali perto larga o muro e sobe', async () => {
    const sc = await scene(), { g, wall, foot, inside } = sc;
    const lad = spawn(g, 'ladder', 1, sc.area.x + 0.5, sc.area.y + 0.5);
    const foe = spawn(g, 'spearman', 2, sc.area.x + 1.5, sc.area.y + 0.5);
    foe.stance = 'line'; foe.post = { x: foe.x, y: foe.y };
    updateFog(g);
    enqueue(g, { type: 'attack', player: 1, unitIds: [lad.id], targetId: foe.id });
    runTicks(g, 1);
    assert.ok(hasEvent(g, 'rejected', 'why.noUnits'), 'ataque recusado');
    enqueue(g, { type: 'attackMove', player: 1, unitIds: [lad.id], x: sc.area.x + 0.5, y: sc.area.y + 1.5 });
    runTicks(g, 1);
    assert.equal(lad.order.type, 'move', 'avanço vira marcha');
    enqueue(g, { type: 'stop', player: 1, unitIds: [lad.id] });
    enqueue(g, { type: 'attack', player: 2, unitIds: [foe.id], targetId: lad.id });
    runTicks(g, 8);
    assert.ok(lad.hp < g.data.units.ladder.hp, 'levou golpe');
    assert.equal(lad.order, null, 'não revida');
    const s = spawn(g, 'spearman', 1, foot.x, foot.y);
    s.order = { type: 'attack', target: wall.id, breach: true, resume: { type: 'move', x: inside.x, y: inside.y } };
    raise(sc);
    assert.equal(s.order.type, 'move', 'retoma a marcha');
    for (let t = 0; t < 80 && Math.floor(s.x) <= wall.x; t++) runTicks(g, 1);   // depois de chegar, ele volta atrás do inimigo à vista
    assert.ok(Math.floor(s.x) > wall.x, `subiu (x ${s.x})`);
  });

  it('avançando atacando, com engenho encostado perto, o soldado larga o tramo e sobe', async () => {
    const sc = await scene();
    const s = spawn(sc.g, 'spearman', 1, sc.foot.x - 2, sc.foot.y);
    enqueue(sc.g, { type: 'attackMove', player: 1, unitIds: [s.id], x: sc.inside.x, y: sc.inside.y });
    runTicks(sc.g, 30);
    assert.equal(s.order.type, 'attack', 'sem engenho, bate no tramo à vista');
    raise(sc);
    assert.equal(s.order.type, 'attackMove', 'com o engenho de pé, retoma o avanço');
    const gap = () => Math.hypot(s.x - sc.inside.x, s.y - sc.inside.y);
    for (let i = 0; i < 300 && gap() > 1.5; i++) runTicks(sc.g, 2);
    assert.atMost(gap(), 1.5, 'chegou ao miolo por cima do muro');
    assert.ok(sc.g.s.entities.has(sc.wall.id), 'o tramo segue de pé');
  });

  it('um ataque ordenado ao tramo continua: só o avanço larga o muro', async () => {
    const sc = await scene();
    const s = spawn(sc.g, 'spearman', 1, sc.foot.x - 1.5, sc.foot.y);
    enqueue(sc.g, { type: 'attack', player: 1, unitIds: [s.id], targetId: sc.wall.id });
    runTicks(sc.g, 20);
    raise(sc);
    assert.equal(s.order.type, 'attack', 'segue a ordem dada');
    assert.equal(s.order.target, sc.wall.id);
  });

  it('engenhos não contam como soldados: cinco escadas não sitiam nem somam força', async () => {
    const g = await newGame();
    exploreAll(g, 2);
    const h1 = homeOf(g, 1), before = militaryPower(g, 2);
    for (let k = 0; k < 5; k++) { const t = nearestFreeTile(g.s.map, h1.x + 5 + k, h1.y + 5, 6); spawn(g, 'ladder', 2, t.x + 0.5, t.y + 0.5); }
    assert.equal(militaryPower(g, 2), before, 'força igual');
    runTicks(g, 200);
    assert.ok(!besieged(g, 1), 'sem cerco');
  });

  it('salvar com o engenho encostado e um soldado subindo não diverge', async () => {
    const sc = await scene(), { g, wall, foot, inside } = sc;
    raise(sc);
    const s = spawn(g, 'spearman', 1, foot.x, foot.y);
    enqueue(g, { type: 'move', player: 1, unitIds: [s.id], x: inside.x, y: inside.y });
    runTicks(g, 12);
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.ok(isPassable(g2.s.map, wall.x, wall.y, 1, true), 'a grade volta do salvamento');
    runTicks(g, 80); runTicks(g2, 80);
    assert.equal(stateHash(g2), stateHash(g), 'iguais depois de 8 s');
  });

  it('os desenhos da escada e da torre pintam nos dois estados', () => {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 240;
    const x = c.getContext('2d');
    const painted = () => { const px = x.getImageData(0, 0, 200, 240).data; for (let k = 3; k < px.length; k += 4) if (px[k]) return true; return false; };
    x.translate(100, 170);
    for (const paint of [paintLadder, paintTower]) for (const up of [false, true]) {
      x.clearRect(-100, -170, 200, 240);
      paint(x, { color: '#c33', shape: 'square', up, frame: 1, dx: up ? 32 : 0, dy: up ? -16 : 0 });
      assert.ok(painted(), `${paint.name} up=${up}`);
    }
  });
});

describe('IA: escadas e torres', () => {
  const LEVEL = { ...DIFFICULTY.normal, firstAttack: 5, baseWave: 2, waveGrowth: 0, waveEvery: 60, attackRatio: 0, retreatAt: 0, barracksAt: 1e9, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], walls: { at: 1e9, max: 0 }, diplomacy: { propose: false, tolerance: 1 }, counter: null };
  async function walled(extra) {
    const g = await newGame();
    DIFFICULTY.test_engines = { ...LEVEL, ...extra };
    exploreAll(g, 1); exploreAll(g, 2);
    const p2 = g.s.players[2], c1 = center(homeOf(g, 1)), c2 = center(homeOf(g, 2));
    for (const sites of wallSites(g, 1, c1)) for (const s of sites) if (placementStatus(g, 1, 'wall', s.x, s.y).ok) place(g, 'wall', 1, s.x, s.y);
    g.s.players[1].controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_engines';
    p2.techs.citystate = true;
    for (const r of ['food', 'wood', 'clay']) p2.resources[r] = 3000;
    const spot = findSpot(g, 2, 'workshop', c2, 3, 14);
    assert.ok(spot, 'lugar da Oficina');
    place(g, 'workshop', 2, spot.x, spot.y);
    for (let k = 0; k < 4; k++) { const t = nearestFreeTile(g.s.map, Math.floor(c2.x) + 4 + k, Math.floor(c2.y) + 4, 8); spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5); }
    return g;
  }

  it('com o caminho fechado por muralha, a IA treina escada na Oficina e a encosta durante a onda', async () => {
    const g = await walled({ engines: { ladders: 2, towers: 0 } });
    try {
      let up = null;
      for (let i = 0; i < 160 && !up; i++) { runTicks(g, 10); up = units(g, 2, 'ladder').find((u) => u.lean); }
      assert.ok(units(g, 2, 'ladder').length >= 1, 'escada treinada');
      assert.ok(up, 'escada encostada ao muro rival');
      assert.equal(g.s.map.scale[up.lean.i], 2, 'grade marcada para a IA');
      assert.ok(g.s.players[2].stats.scaled >= 1, 'contada');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('com muralha rival à vista, a IA pesquisa a torre já na Cidade-Estado, treina uma e a manda ao muro', async () => {
    const g = await walled({ engines: { ladders: 0, towers: 1 } });
    try {
      const p2 = g.s.players[2];
      let tower = null;
      for (let i = 0; i < 200 && !(tower && tower.order && tower.order.type === 'scale'); i++) { runTicks(g, 10); tower = units(g, 2, 'siegeTower')[0] || null; }
      assert.ok(p2.techs.towers, 'pesquisou as torres');
      assert.ok(tower, 'treinou a torre');
      assert.equal(tower.order && tower.order.type, 'scale', 'a caminho do muro');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('com muralha no caminho e sem madeira para a torre, a IA guarda: não treina soldados e compra a torre quando dá', async () => {
    const g = await walled({ engines: { ladders: 0, towers: 1 } });
    try {
      const p2 = g.s.players[2], c2 = center(homeOf(g, 2));
      p2.techs.towers = true;
      const spot = findSpot(g, 2, 'barracks', c2, 3, 14), bk = place(g, 'barracks', 2, spot.x, spot.y);
      for (let k = 0; k < 3; k++) { const h = findSpot(g, 2, 'house', c2, 3, 16); place(g, 'house', 2, h.x, h.y); }   // lugar para a torre
      p2.resources.wood = 60;
      runTicks(g, 1);
      Object.assign(g.s.ai[2], { walled: true, walledUntil: 1e9, walledAt: 1e9 });
      runTicks(g, 1);   // o que foi pedido antes da memoria entra agora na fila
      const before = bk.queue.length;
      runTicks(g, 30);
      assert.equal(bk.queue.length, before, 'o quartel espera');
      const shop = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'workshop' && e.owner === 2);
      assert.equal(shop.queue.length, 0, 'madeira ainda insuficiente para a torre');
      p2.resources.wood = 600;
      runTicks(g, 15);
      assert.ok(shop.queue.some((q) => q.kind === 'unit' && q.type === 'siegeTower'), 'torre encomendada');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('com muralha no caminho e já na Cidade-Estado, a IA ergue a Oficina fora da hora dos ofícios', async () => {
    const g = await walled({ engines: { ladders: 1, towers: 0 } });
    try {
      removeEntity(g, [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'workshop' && e.owner === 2));
      const has = () => [...g.s.entities.values()].some((e) => e.kind === 'building' && e.type === 'workshop' && e.owner === 2);
      assert.ok(!has(), 'sem Oficina');
      for (let i = 0; i < 60 && !has(); i++) runTicks(g, 10);
      assert.ok(has(), 'Oficina erguida');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('a IA lembra da muralha por 3 min: treina o engenho mesmo com o caminho já reaberto', async () => {
    const g = await walled({ engines: { ladders: 1, towers: 0 } });
    try {
      const M = () => (g.s.ai || {})[2] || {}, p2 = g.s.players[2];
      const dry = (ticks) => { p2.resources.wood = 0; runTicks(g, ticks); };   // sem madeira, ainda não treina
      for (let i = 0; i < 30 && !M().walled; i++) dry(10);
      assert.ok(M().walled, 'viu o caminho fechado');
      const until = M().walledUntil;
      assert.ok(until > g.s.tick / 10 + 150, 'memória de 3 min');
      // A rota reabre: só resta um tramo rival, e a próxima busca já não vê muralha no caminho.
      const walls = [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.type === 'wall' && e.owner === 1);
      walls.slice(1).forEach((w) => removeEntity(g, w));
      for (let i = 0; i < 40 && M().walled; i++) dry(10);
      assert.ok(!M().walled, 'caminho reaberto');
      assert.ok(g.s.tick / 10 < until, 'ainda dentro da memória');
      assert.equal(units(g, 2, 'ladder').length, 0, 'ainda sem escada');
      p2.resources.wood = 500;
      for (let i = 0; i < 30 && units(g, 2, 'ladder').length === 0; i++) runTicks(g, 10);
      assert.equal(units(g, 2, 'ladder').length, 1, 'treinou a escada');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('a torre vem com três tramos rivais à vista, mesmo com o caminho aberto; com dois, não', async () => {
    async function scene(walls) {
      const g = await newGame();
      DIFFICULTY.test_engines = { ...LEVEL, engines: { ladders: 0, towers: 1 } };
      exploreAll(g, 2);
      const p2 = g.s.players[2], c2 = center(homeOf(g, 2));
      g.s.players[1].controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_engines';
      p2.techs.citystate = true; p2.techs.towers = true;
      for (const r of ['food', 'wood', 'clay']) p2.resources[r] = 3000;
      const spot = findSpot(g, 2, 'workshop', c2, 3, 14), shop = place(g, 'workshop', 2, spot.x, spot.y);
      for (let k = 0; k < 4; k++) { const t = nearestFreeTile(g.s.map, Math.floor(c2.x) + 4 + k, Math.floor(c2.y) + 4, 8); spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5); }
      for (let k = 0; k < 3; k++) { const h = findSpot(g, 2, 'house', c2, 3, 16); place(g, 'house', 2, h.x, h.y); }
      const h1 = homeOf(g, 1);
      for (let k = 0; k < walls; k++) { const t = nearestFreeTile(g.s.map, h1.x + 6 + k * 2, h1.y + 6, 8); place(g, 'wall', 1, t.x, t.y); }
      return { g, shop };
    }
    try {
      const a = await scene(3);
      for (let i = 0; i < 15 && !a.shop.queue.some((q) => q.type === 'siegeTower'); i++) runTicks(a.g, 2);
      assert.ok(a.shop.queue.some((q) => q.kind === 'unit' && q.type === 'siegeTower'), 'três tramos: torre encomendada');
      const b = await scene(2);
      runTicks(b.g, 60);
      assert.equal(b.shop.queue.filter((q) => q.type === 'siegeTower').length, 0, 'dois tramos: nada');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('o engenho vai à travessia em que a onda está, num tramo que abre passagem, e a onda sobe', async () => {
    const g = await walled({ engines: { ladders: 1, towers: 0 } });
    try {
      let up = null;
      for (let i = 0; i < 300 && !up; i++) { runTicks(g, 10); up = units(g, 2, 'ladder').find((u) => u.lean); }
      assert.ok(up, 'encostada');
      const wave = g.s.ai[2].waveIds.map((id) => g.s.entities.get(id)).filter(Boolean);
      assert.ok(wave.length, 'onda viva');
      const gap = Math.min(...wave.map((u) => Math.hypot(u.x - up.x, u.y - up.y)));
      assert.atMost(gap, 16, `a escada fica na travessia da onda (distância ${gap.toFixed(1)})`);
      const m = g.s.map, h1 = homeOf(g, 1), goal = { x0: h1.x, y0: h1.y, x1: h1.x + h1.size - 1, y1: h1.y + h1.size - 1, touch: true };
      const front = wave.reduce((a, b) => (Math.hypot(b.x - h1.x, b.y - h1.y) < Math.hypot(a.x - h1.x, a.y - h1.y) ? b : a));
      const p = findPath(m, Math.floor(front.x), Math.floor(front.y), goal, 20000, 2, true);
      assert.ok(p && !p.partial, 'com a escada, há caminho até o centro rival');
      let climbed = false;
      for (let i = 0; i < 900 && !climbed; i++) { runTicks(g, 1); climbed = wave.some((u) => !u.dead && m.occ[Math.floor(u.y) * m.w + Math.floor(u.x)] && m.scale[Math.floor(u.y) * m.w + Math.floor(u.x)] === 2); }
      assert.ok(climbed, 'um soldado da onda passa por cima');
    } finally { delete DIFFICULTY.test_engines; }
  });

  // Anel de muralha do jogador 1, de parede dupla a oeste; o centro do anel é o alvo.
  async function ringScene() {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    const a = openArea(g, 16, 14);
    assert.ok(a, 'área aberta');
    const x0 = a.x + 5, y0 = a.y + 2, x1 = x0 + 7, y1 = y0 + 7;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x === x0 || x === x1 || y === y0 || y === y1) place(g, 'wall', 1, x, y);
    for (let y = y0; y <= y1; y++) place(g, 'wall', 1, x0 - 1, y);
    const target = place(g, 'house', 1, x0 + 3, y0 + 3);
    const soldier = spawn(g, 'spearman', 2, x0 - 3.5, y0 + 3.5);
    const ladder = spawn(g, 'ladder', 2, x0 - 3.5, y0 + 5.5);
    return { g, x0, y0, x1, y1, target, soldier, ladder, M: { waveIds: [soldier.id] } };
  }

  it('o engenho evita o trecho de parede dupla, que não abre passagem', async () => {
    const sc = await ringScene();
    const w = engineSite(sc.g, 2, sc.M, sc.ladder, sc.target);
    assert.ok(w, 'há tramo que serve');
    assert.ok(w.x !== sc.x0 && w.x !== sc.x0 - 1, `longe da parede dupla: tramo em x=${w.x}, parede em ${sc.x0 - 1} e ${sc.x0}`);
  });

  it('a escolha do tramo não mexe no mapa', async () => {
    const sc = await ringScene();
    const m = sc.g.s.map, before = [...m.scale].join(''), climb = [...m.climb].join('');
    engineSite(sc.g, 2, sc.M, sc.ladder, sc.target);
    assert.equal([...m.scale].join(''), before, 'grade de subida igual');
    assert.equal([...m.climb].join(''), climb, 'custo de subida igual');
  });

  it('com o caminho já aberto, encosta só se encurtar bem a volta', async () => {
    const sc = await ringScene();
    const gap = [...sc.g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'wall' && e.x === sc.x1 && e.y === sc.y0 + 3);
    removeEntity(sc.g, gap);
    sc.soldier.x = sc.x1 + 2.5; sc.soldier.y = sc.y0 + 3.5;   // ao lado da abertura: nenhum tramo encurta
    assert.equal(engineSite(sc.g, 2, sc.M, sc.ladder, sc.target), null, 'nada a ganhar');
    sc.soldier.x = sc.x0 + 3.5; sc.soldier.y = sc.y1 + 4.5;   // do outro lado: o tramo do sul encurta muito
    const w = engineSite(sc.g, 2, sc.M, sc.ladder, sc.target);
    assert.ok(w && w.y === sc.y1, `encosta no lado do soldado: ${w && w.x},${w && w.y}`);
  });

  it('com a muralha no caminho, a madeira da primeira escada não vira soldado', async () => {
    const g = await walled({ engines: { ladders: 1, towers: 0 } });
    try {
      const p2 = g.s.players[2], M = () => g.s.ai[2];
      for (let k = 0; k < 6; k++) { const t = nearestFreeTile(g.s.map, Math.floor(center(homeOf(g, 2)).x) + 6, Math.floor(center(homeOf(g, 2)).y) + 6 + k, 8); spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5); }
      place(g, 'barracks', 2, findSpot(g, 2, 'barracks', center(homeOf(g, 2)), 3, 18).x, findSpot(g, 2, 'barracks', center(homeOf(g, 2)), 3, 18).y);
      runTicks(g, 30);
      assert.ok(M().walled || g.s.tick / 10 < (M().walledUntil || 0) || units(g, 2, 'ladder').length, 'a IA viu a muralha');
      const soldiersBefore = units(g, 2, 'spearman').length;
      p2.resources.wood = 45; p2.resources.food = 800;
      runTicks(g, 40);
      const inQueue = [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.owner === 2).reduce((a, b) => a + (b.queue || []).filter((q) => q.kind === 'unit' && q.type === 'spearman').length, 0);
      assert.equal(inQueue, 0, 'nenhum soldado na fila enquanto falta a escada');
      assert.atMost(units(g, 2, 'spearman').length, soldiersBefore, 'nenhum soldado novo');
    } finally { delete DIFFICULTY.test_engines; }
  });

  it('sem muralha no caminho, nenhum engenho é treinado', async () => {
    const g = await newGame();
    DIFFICULTY.test_engines = { ...LEVEL, engines: { ladders: 2, towers: 0 } };
    try {
      exploreAll(g, 2);
      const p2 = g.s.players[2], c2 = center(homeOf(g, 2));
      g.s.players[1].controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_engines';
      p2.techs.citystate = true;
      for (const r of ['food', 'wood', 'clay']) p2.resources[r] = 3000;
      const spot = findSpot(g, 2, 'workshop', c2, 3, 14);
      place(g, 'workshop', 2, spot.x, spot.y);
      for (let k = 0; k < 4; k++) { const t = nearestFreeTile(g.s.map, Math.floor(c2.x) + 4 + k, Math.floor(c2.y) + 4, 8); spawn(g, 'spearman', 2, t.x + 0.5, t.y + 0.5); }
      runTicks(g, 400);
      assert.equal(units(g, 2, 'ladder').length, 0, 'sem escadas');
    } finally { delete DIFFICULTY.test_engines; }
  });
});

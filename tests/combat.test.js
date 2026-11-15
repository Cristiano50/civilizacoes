// Formação em linha e contra-ataques (2026-11-07, rodada 5): data/combat.json — a ordem
// Formação (passo de marcha, fileiras voltadas para o destino, muro de escudos, posto), a
// resposta de quem é atingido enquanto derruba uma construção, o ataque repelido com a janela
// do contra-ataque, e a IA que cerra a linha e contra-ataca.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, exploreAll } from './helpers.js';
import { runTicks, enqueue } from '../src/core/sim.js';
import { shieldWall, moveSpeed, canForm, unitStat, counterInfo } from '../src/core/rules.js';
import { formationTargets } from '../src/core/commands.js';
import { validateData } from '../src/core/data.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { isPassable } from '../src/core/pathfinding.js';
import { TERRAIN } from '../src/core/constants.js';
import { DIFFICULTY, enemyMix } from '../src/ai/ai.js';
import { center, removeEntity } from '../src/core/state.js';
import { updateFog } from '../src/core/systems.js';

// Retângulo de planície pisável de w × h tiles, longe das duas cidades: fileiras sem obstáculos.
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

describe('Formação e contra-ataques: dados', () => {
  it('data/combat.json valida, com as fichas da falange e da perseguição; parâmetros inválidos são apontados', async () => {
    const d = await data();
    assert.ok(d.combat && d.combat.formation && d.combat.raid, 'bloco combat');
    assert.equal(d.combat.formation.historyRef, 'h.phalanx');
    assert.equal(d.combat.raid.historyRef, 'h.pursuit');
    for (const h of ['h.phalanx', 'h.pursuit']) assert.ok(d.history.entries[h] && d.history.entries[h].en, h);
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const bad = JSON.parse(JSON.stringify(d));
    bad.combat.formation.pace = 0;
    bad.combat.formation.classes = ['cavalry'];
    bad.combat.raid.counterMin = 0;
    const errs = validateData(bad);
    assert.ok(errs.some((e) => e.includes('passo')), 'passo');
    assert.ok(errs.some((e) => e.includes('classes')), 'classes');
    assert.ok(errs.some((e) => e.includes('repelido')), 'repelido');
  });
});

describe('Formação em linha', () => {
  it('a ordem vale só para soldados, fica guardada no salvamento e se desfaz com a ordem contrária', async () => {
    const g = await newGame();
    const area = openArea(g, 6, 4);
    assert.ok(area, 'área aberta');
    const a = spawn(g, 'spearman', 1, area.x + 1.5, area.y + 1.5), b = spawn(g, 'wagon', 1, area.x + 3.5, area.y + 1.5), w = spawn(g, 'worker', 1, area.x + 1.5, area.y + 2.5);
    assert.ok(canForm(g, a) && canForm(g, b) && !canForm(g, w));
    enqueue(g, { type: 'formation', player: 1, unitIds: [a.id, b.id, w.id] });
    runTicks(g, 1);
    assert.equal(a.stance, 'line'); assert.equal(b.stance, 'line'); assert.equal(w.stance, undefined, 'trabalhador não forma');
    enqueue(g, { type: 'formation', player: 1, unitIds: [w.id] });
    runTicks(g, 1);
    assert.ok(g.events.some((ev) => ev.type === 'rejected' && ev.key === 'why.noSoldiers'), 'só trabalhador: recusado');
    const g2 = deserialize(await data(), serialize(g));
    assert.equal(stateHash(g2), stateHash(g));
    assert.equal(g2.s.entities.get(a.id).stance, 'line', 'o salvamento guarda a formação');
    runTicks(g, 30); runTicks(g2, 30);
    assert.equal(stateHash(g2), stateHash(g), 'continuar depois de carregar não diverge');
    enqueue(g, { type: 'loose', player: 1, unitIds: [a.id, b.id] });
    runTicks(g, 1);
    assert.equal(a.stance, undefined); assert.equal(b.stance, undefined);
  });

  it('em formação, lanceiro e carro marcham ao passo de 1,6 tiles/s; soltos, à velocidade própria', async () => {
    const g = await newGame();
    const f = g.data.combat.formation;
    const area = openArea(g, 14, 4);
    assert.ok(area, 'área aberta');
    const y = area.y + 1.5;
    const a = spawn(g, 'spearman', 1, area.x + 1.5, y), b = spawn(g, 'spearman', 1, area.x + 1.5, y + 1), c = spawn(g, 'wagon', 1, area.x + 1.5, y + 2);
    a.stance = 'line'; c.stance = 'line';
    assert.equal(moveSpeed(g, a), f.pace);
    assert.equal(moveSpeed(g, b), unitStat(g, 1, 'spearman', 'speed'));
    assert.equal(moveSpeed(g, c), f.pace, 'o carro também marcha ao passo');
    const x0 = a.x;
    enqueue(g, { type: 'move', player: 1, unitIds: [a.id], x: area.x + 12.5, y });
    enqueue(g, { type: 'move', player: 1, unitIds: [b.id], x: area.x + 12.5, y: y + 1 });
    runTicks(g, 20);   // 2 s
    const da = a.x - x0, db = b.x - x0;
    assert.ok(Math.abs(da - f.pace * 2) < 0.5, `em formação andou ${da.toFixed(2)}`);
    assert.ok(Math.abs(db - unitStat(g, 1, 'spearman', 'speed') * 2) < 0.5, `solto andou ${db.toFixed(2)}`);
  });

  it('seis lanceiros e dois carros chegam em fileiras voltadas para o destino: lanceiros à frente, carros atrás, um por tile', async () => {
    const g = await newGame();
    const area = openArea(g, 16, 8);
    assert.ok(area, 'área aberta');
    const sp = [], wg = [];
    for (let i = 0; i < 6; i++) sp.push(spawn(g, 'spearman', 1, area.x + 1.5 + (i % 3), area.y + 2.5 + Math.floor(i / 3)));
    for (let i = 0; i < 2; i++) wg.push(spawn(g, 'wagon', 1, area.x + 1.5 + i, area.y + 5.5));
    const all = [...sp, ...wg];
    for (const u of all) u.stance = 'line';
    const tx = area.x + 12.5, ty = area.y + 4.5;
    const slots = formationTargets(g, all, tx, ty);
    assert.equal(slots.size, 8);
    const tiles = new Set([...slots.values()].map((p) => `${Math.floor(p.x)},${Math.floor(p.y)}`));
    assert.equal(tiles.size, 8, 'um posto por tile');
    const front = sp.map((u) => slots.get(u.id)), back = wg.map((u) => slots.get(u.id));
    assert.ok(front.every((p) => Math.floor(p.x) === Math.floor(tx)), 'lanceiros na fileira da frente');
    assert.deepEqual(front.map((p) => Math.floor(p.y)).sort((p, q) => p - q), [0, 1, 2, 3, 4, 5].map((k) => Math.floor(ty) - 2 + k), 'seis postos lado a lado');
    assert.ok(back.every((p) => Math.floor(p.x) === Math.floor(tx) - 1), 'carros uma fileira atrás');
    enqueue(g, { type: 'move', player: 1, unitIds: all.map((u) => u.id), x: tx, y: ty });
    runTicks(g, 150);   // chegam em ~7 s; quem foi empurrado por quem passava volta ao posto
    for (const u of all) {
      const p = slots.get(u.id);
      assert.ok(Math.hypot(u.x - p.x, u.y - p.y) < 0.4, `${u.type} ${u.id} no posto (a ${Math.hypot(u.x - p.x, u.y - p.y).toFixed(2)})`);
      assert.equal(u.stance, 'line');
    }
  });

  it('muro de escudos: lanceiro em formação com dois companheiros ao lado ganha +1 de armadura; sozinho, solto ou carro, não', async () => {
    const setup = async (line) => {
      const g = await newGame();
      exploreAll(g, 1); exploreAll(g, 2);
      const area = openArea(g, 10, 6);
      assert.ok(area, 'área aberta');
      const x = area.x + 3.5, y = area.y + 3.5;
      const a = spawn(g, 'spearman', 1, x, y), b = spawn(g, 'spearman', 1, x, y + 1), c = spawn(g, 'spearman', 1, x, y - 1), v = spawn(g, 'wagon', 1, x - 1.2, y);
      if (line) for (const u of [a, b, c, v]) u.stance = 'line';
      return { g, a, b, c, v, x, y };
    };
    const { g, a, b, c, v, x, y } = await setup(true);
    assert.equal(shieldWall(g, a), 1, 'dois companheiros em formação a 1 tile');
    assert.equal(shieldWall(g, b), 0, 'só um companheiro a 1,5 tile (o outro a 2)');
    assert.equal(shieldWall(g, v), 0, 'o carro não tem escudo');
    delete c.stance;
    assert.equal(shieldWall(g, a), 0, 'companheiro solto não conta');
    c.stance = 'line';
    // Um golpe: 6 de ataque contra 1 de armadura + 1 do muro = 4; sem o muro, 5.
    const e = spawn(g, 'spearman', 2, x + 0.8, y);
    updateFog(g);   // o atacante precisa ver o alvo já no primeiro tick
    enqueue(g, { type: 'attack', player: 2, unitIds: [e.id], targetId: a.id });
    runTicks(g, 8);
    assert.equal(Math.round((70 - a.hp) * 10) / 10, 4, `com o muro perdeu ${70 - a.hp}`);
    const s2 = await setup(false);
    assert.equal(shieldWall(s2.g, s2.a), 0, 'solto, nada');
    const e2 = spawn(s2.g, 'spearman', 2, s2.x + 0.8, s2.y);
    updateFog(s2.g);
    enqueue(s2.g, { type: 'attack', player: 2, unitIds: [e2.id], targetId: s2.a.id });
    runTicks(s2.g, 8);
    assert.equal(Math.round((70 - s2.a.hp) * 10) / 10, 5, `sem o muro perdeu ${70 - s2.a.hp}`);
  });

  it('no posto: em formação só ataca a 2 tiles e volta ao posto depois; solto, persegue a 5', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const f = g.data.combat.formation;
    const area = openArea(g, 14, 8);
    assert.ok(area, 'área aberta');
    const px = area.x + 2.5, py = area.y + 2.5;
    const line = spawn(g, 'spearman', 1, px, py);
    line.stance = 'line';
    const loose = spawn(g, 'spearman', 1, px, py + 3);
    const bait = spawn(g, 'worker', 2, px + 3.5, py + 1.5);   // a 3,8 tiles dos dois
    runTicks(g, 12);
    assert.equal(line.order, null, `em formação, não sai do posto por um alvo a 3,8 tiles (posto a ${f.hold})`);
    assert.ok(loose.order && loose.order.type === 'attack' && loose.order.target === bait.id, 'solto, vai atrás');
    enqueue(g, { type: 'stop', player: 1, unitIds: [loose.id] });
    loose.x = area.x + 12.5; loose.y = area.y + 6.5;   // tira o solto de cena
    bait.x = px + 1.5; bait.y = py;                      // a 1,5 tile do posto
    runTicks(g, 12);
    assert.ok(line.order && line.order.type === 'attack' && line.order.target === bait.id, 'a 1,5 tile, ataca');
    bait.x = px + 7.5; bait.y = py;                      // o alvo escapa para além do posto
    runTicks(g, 50);
    assert.ok(Math.hypot(line.x - px, line.y - py) < 0.8, `voltou ao posto (está a ${Math.hypot(line.x - px, line.y - py).toFixed(2)})`);
    assert.equal(line.order, null, 'e ficou parado');
    assert.ok(g.s.entities.has(bait.id), 'não perseguiu o alvo até matá-lo');
  });
});

describe('Resposta ao agressor', () => {
  it('atingido enquanto derruba uma casa, o soldado responde a quem bate e depois volta à casa', async () => {
    const g = await newGame();
    exploreAll(g, 1); exploreAll(g, 2);
    const area = openArea(g, 10, 8);
    assert.ok(area, 'área aberta');
    const house = place(g, 'house', 2, area.x + 5, area.y + 3);
    const a = spawn(g, 'spearman', 1, area.x + 4.5, area.y + 5.5);
    enqueue(g, { type: 'attack', player: 1, unitIds: [a.id], targetId: house.id });
    runTicks(g, 20);
    assert.equal(a.order && a.order.target, house.id, 'bate na casa');
    const hp0 = house.hp;
    assert.ok(hp0 < g.data.buildings.house.hp, 'a casa já perdeu vida');
    const e = spawn(g, 'spearman', 2, a.x + 0.7, a.y + 0.2);
    e.hp = 12;   // cai em três golpes
    enqueue(g, { type: 'attack', player: 2, unitIds: [e.id], targetId: a.id });
    runTicks(g, 10);
    assert.equal(a.order && a.order.target, e.id, 'respondeu ao agressor');
    assert.ok(a.order.resume && a.order.resume.target === house.id, 'guarda a casa para voltar');
    runTicks(g, 60);
    assert.ok(!g.s.entities.has(e.id), 'o agressor caiu');
    assert.equal(a.order && a.order.target, house.id, 'voltou à casa');
    runTicks(g, 20);
    assert.ok(house.hp < hp0 - 1, 'e continua a derrubá-la');
  });
});

describe('Ataque repelido e contra-ataque', () => {
  it('soldados rivais à vista do centro que morrem dão "ataque repelido"; três soldados sobre o centro rival em 90 s contam como contra-ataque', async () => {
    const g = await newGame();
    exploreAll(g, 1);
    const c1 = center(homeOf(g, 1)), c2 = center(homeOf(g, 2));
    const own = [];
    for (let i = 0; i < 4; i++) own.push(spawn(g, 'spearman', 1, c1.x + 3 + i * 0.8, c1.y + 3));
    const foe = spawn(g, 'spearman', 2, c1.x + 5, c1.y + 3);
    runTicks(g, 150);   // 15 s: o invasor cai e passam 5 s sem ninguém à vista
    assert.ok(!g.s.entities.has(foe.id), 'o invasor caiu');
    const p = g.s.players[1];
    assert.equal(p.stats.repelled, 1, 'um ataque repelido');
    assert.ok(hasEvent(g, 'notify', 'msg.repelled'), 'aviso');
    assert.equal(g.s.players[2].stats.repelled || 0, 0, 'o rival não repeliu nada');
    assert.equal(p.stats.counterAttacks || 0, 0);
    for (const u of own.slice(0, 3)) if (g.s.entities.has(u.id)) { u.x = c2.x + 6; u.y = c2.y + 6; u.path = null; }
    runTicks(g, 20);
    assert.equal(p.stats.counterAttacks, 1, 'contra-ataque contado');
    assert.ok(hasEvent(g, 'notify', 'msg.counterAttack'), 'aviso do contra-ataque');
    runTicks(g, 50);
    assert.equal(p.stats.counterAttacks, 1, 'uma vez por ataque repelido');
  });
});

describe('IA: formação e contra-ataque', () => {
  it('a IA cerra a linha ao defender o centro, contra-ataca depois de repelir e forma a linha ao chegar perto da cidade rival', async () => {
    const g = await newGame();
    DIFFICULTY.test_counter = { ...DIFFICULTY.normal, firstAttack: 1e9, barracksAt: 1e9, formation: true, counter: { ratio: 1.0, min: 3, cooldown: 60, after: 0 } };
    try {
      const p1 = g.s.players[1], p2 = g.s.players[2];
      p1.controller = 'none'; p2.controller = 'ai'; p2.aiLevel = 'test_counter';
      exploreAll(g, 1); exploreAll(g, 2);
      const h2 = homeOf(g, 2), c1 = center(homeOf(g, 1)), c2 = center(h2);
      const def = [];
      for (let i = 0; i < 6; i++) def.push(spawn(g, 'spearman', 2, c2.x - 4 + (i % 3), c2.y - 4 + Math.floor(i / 3)));
      const raiders = [spawn(g, 'spearman', 1, c2.x + 4, c2.y + 4), spawn(g, 'spearman', 1, c2.x + 4.8, c2.y + 4)];
      enqueue(g, { type: 'attack', player: 1, unitIds: raiders.map((u) => u.id), targetId: h2.id });
      let formedInDefence = false;
      for (let t = 0; t < 600 && raiders.some((u) => g.s.entities.has(u.id)); t += 10) {
        runTicks(g, 10);
        if (def.some((u) => u.stance === 'line')) formedInDefence = true;
      }
      assert.ok(raiders.every((u) => !g.s.entities.has(u.id)), 'os dois invasores caíram');
      assert.ok(formedInDefence, 'defensores em formação durante a defesa');
      for (let t = 0; t < 600 && !(g.s.ai[2] && g.s.ai[2].counters); t += 10) runTicks(g, 10);
      const M = g.s.ai[2];
      assert.equal(p2.stats.repelled, 1, 'a IA repeliu');
      assert.equal(M.counters, 1, 'contra-ataque lançado fora do calendário');
      assert.ok(M.attacking, 'onda em curso');
      assert.ok(M.waveIds.length >= 3, 'com o exército');
      const wave = () => M.waveIds.map((id) => g.s.entities.get(id)).filter(Boolean);
      assert.ok(wave().every((u) => u.stance !== 'line'), 'parte em marcha solta');
      const near = () => wave().some((u) => Math.hypot(u.x - c1.x, u.y - c1.y) < 12);
      for (let t = 0; t < 1500 && !near(); t += 10) runTicks(g, 10);
      assert.ok(near(), 'chegou perto do centro rival');
      runTicks(g, 20);
      assert.ok(wave().filter((u) => u.stance === 'line').length >= 3, 'cerra a linha para a batalha');
      assert.equal(p2.stats.counterAttacks, 1, 'contado na tela final');
    } finally {
      delete DIFFICULTY.test_counter;
    }
  });
});

// Contra-unidades (rodada 27): data/units.json bonus e bonusLoose, data/combat.json counters, a leitura do exército
// rival pela IA (ai.js, enemyMix e reads) e a linha "forte contra / fraco contra" (rules.counterInfo).
describe('Contra-unidades (rodada 27)', () => {
  // Campo limpo, sem as unidades do começo, com tudo à vista dos dois lados.
  async function field(scenario) {
    const g = await newGame({ scenario, seed: 7 });
    for (const e of [...g.s.entities.values()]) if (e.kind === 'unit') removeEntity(g, e);
    const a = openArea(g, 12, 10, 12);
    assert.ok(a, 'campo aberto');
    exploreAll(g, 1); exploreAll(g, 2);
    return { g, a };
  }
  // Primeiro golpe de `aType` (lado 1) em `tType` (lado 2), à distância `gap`, com o dano esperado pela conta da simulação.
  async function firstHit(scenario, aType, tType, gap = 1, line = false) {
    const { g, a } = await field(scenario);
    const u = spawn(g, aType, 1, a.x + 2.5, a.y + 4.5), t = spawn(g, tType, 2, a.x + 2.5 + gap, a.y + 4.5);
    if (line) for (const e of [t, spawn(g, tType, 2, t.x, t.y - 1), spawn(g, tType, 2, t.x, t.y + 1)]) { e.stance = 'line'; e.post = { x: e.x, y: e.y }; }
    updateFog(g);
    u.order = { type: 'attack', target: t.id };
    const hp = t.hp;
    for (let i = 0; i < 80 && t.hp === hp; i++) runTicks(g, 1);
    return { g, dmg: Math.round((hp - t.hp) * 10) / 10 };
  }
  const expect = (g, aType, tType, mult, wall = 0) => Math.max(1, Math.round((unitStat(g, 1, aType, 'attack') * mult - unitStat(g, 2, tType, 'armor') - wall) * 10) / 10);
  // Luta de população igual: quem sobra de cada lado.
  async function battle(scenario, A, B) {
    const { g, a } = await field(scenario);
    const sa = A.map((t, i) => spawn(g, t, 1, a.x + 1.5, a.y + 2.5 + i)), sb = B.map((t, i) => spawn(g, t, 2, a.x + 7.5, a.y + 2.5 + i));
    updateFog(g);
    sa.forEach((u, i) => { u.order = { type: 'attack', target: sb[i % sb.length].id }; });
    sb.forEach((u, i) => { u.order = { type: 'attack', target: sa[i % sa.length].id }; });
    const alive = (xs) => xs.filter((u) => g.s.entities.has(u.id) && u.hp > 0).length;
    for (let i = 0; i < 120 && alive(sa) && alive(sb); i++) runTicks(g, 10);
    return { a: alive(sa), b: alive(sb) };
  }

  it('dados: grupos, ficha com fontes nos dois idiomas, multiplicadores e conferência', async () => {
    const d = await data();
    assert.equal(validateData(d).length, 0, validateData(d).join('\n'));
    const ct = d.combat.counters;
    assert.deepEqual(Object.keys(ct.groups).sort(), ['missile', 'mounted', 'spear']);
    const h = d.history.entries[ct.historyRef];
    assert.ok(h && h.sources.length >= 5 && h.sources.every((x) => x.url && x.verifiedBy), 'ficha com fontes');
    assert.ok(h['pt-BR'].divergence.includes('inferência') && h.en.divergence.includes('inference'), 'a inferência declarada');
    assert.equal(d.units.spearman.bonus.horseman, 1.75); assert.equal(d.units.spearman.bonus.wagon, 1.75);
    assert.equal(d.units.horseman.bonus.archer, 1.5); assert.equal(d.units.wagon.bonus.slinger, 1.5);
    assert.equal(d.units.archer.bonusLoose.spearman, 2.5); assert.equal(d.units.slinger.bonusLoose.spearman, 2.5);
    const bad = JSON.parse(JSON.stringify(d));
    bad.units.archer.bonusLoose = { dragon: 2 };
    assert.ok(validateData(bad).some((e) => e.includes('bonusLoose')), 'bônus contra unidade inexistente é recusado');
  });

  it('forte e fraco contra quem, só entre as unidades do capítulo', async () => {
    const g1 = await newGame();
    const s1 = counterInfo(g1, 'spearman');
    assert.deepEqual(s1.strong.map((c) => c.type), ['wagon'], 'no capítulo 1 não há cavaleiro');
    assert.deepEqual(s1.weak.map((c) => [c.type, c.loose]), [['slinger', true]], 'o fundeiro, só fora do muro de escudos');
    assert.deepEqual(counterInfo(g1, 'wagon').weak.map((c) => c.type), ['spearman']);
    const g3 = await newGame({ scenario: 'ml_kirina' });
    assert.deepEqual(counterInfo(g3, 'spearman').strong.map((c) => c.type), ['horseman']);
    assert.deepEqual(counterInfo(g3, 'archer').weak.map((c) => c.type), ['horseman']);
    assert.deepEqual(counterInfo(g3, 'horseman').strong.map((c) => c.type), ['archer']);
    assert.equal(counterInfo(g3, 'worker').strong.length, 0, 'o trabalhador contra a muralha não aparece: é construção');
  });

  it('golpe a golpe: lança em cavalo e carro, montaria em atirador, atirador em lança solta e no muro de escudos', async () => {
    let r = await firstHit('ml_kirina', 'spearman', 'horseman');
    assert.equal(r.dmg, expect(r.g, 'spearman', 'horseman', 1.75), 'lança em cavalo');
    r = await firstHit('lagash_umma', 'spearman', 'wagon');
    assert.equal(r.dmg, expect(r.g, 'spearman', 'wagon', 1.75), 'lança em carro');
    r = await firstHit('ml_kirina', 'horseman', 'archer');
    assert.equal(r.dmg, expect(r.g, 'horseman', 'archer', 1.5), 'cavalo em arqueiro');
    r = await firstHit('lagash_umma', 'wagon', 'slinger');
    assert.equal(r.dmg, expect(r.g, 'wagon', 'slinger', 1.5), 'carro em fundeiro');
    r = await firstHit('ml_kirina', 'archer', 'spearman', 4);
    assert.equal(r.dmg, expect(r.g, 'archer', 'spearman', 2.5), 'flecha em lança solta: 2,5 vezes');
    r = await firstHit('ml_kirina', 'archer', 'spearman', 4, true);
    assert.equal(shieldWall(r.g, [...r.g.s.entities.values()].find((e) => e.owner === 2 && e.hp < 70)), 1, 'no muro de escudos');
    assert.equal(r.dmg, expect(r.g, 'archer', 'spearman', 1, 1), 'flecha no muro de escudos: sem o bônus e com a armadura do muro');
    r = await firstHit('lagash_umma', 'slinger', 'spearman', 3);
    assert.equal(r.dmg, expect(r.g, 'slinger', 'spearman', 2.5), 'bala em lança solta');
  });

  it('o triângulo em luta, com a mesma população dos dois lados', async () => {
    let r = await battle('ml_kirina', ['spearman', 'spearman', 'spearman', 'spearman'], ['horseman', 'horseman']);
    assert.ok(r.a > 0 && r.b === 0, `quatro lanças vencem dois cavalos (${r.a} × ${r.b})`);
    r = await battle('lagash_umma', ['spearman', 'spearman', 'spearman', 'spearman'], ['wagon', 'wagon']);
    assert.ok(r.a > 0 && r.b === 0, `quatro lanças vencem dois carros (${r.a} × ${r.b})`);
    r = await battle('ml_kirina', ['horseman', 'horseman'], ['archer', 'archer', 'archer', 'archer']);
    assert.ok(r.a > 0 && r.b === 0, `dois cavalos vencem quatro arqueiros (${r.a} × ${r.b})`);
    r = await battle('lagash_umma', ['wagon', 'wagon'], ['slinger', 'slinger', 'slinger', 'slinger']);
    assert.ok(r.a > 0 && r.b === 0, `dois carros vencem quatro fundeiros (${r.a} × ${r.b})`);
    r = await battle('ml_kirina', ['archer', 'archer', 'archer', 'archer'], ['spearman', 'spearman', 'spearman', 'spearman']);
    assert.ok(r.a > 0 && r.b === 0, `quatro arcos vencem quatro lanças soltas (${r.a} × ${r.b})`);
    r = await battle('ml_kirina', ['spearman', 'spearman', 'archer', 'archer'], ['spearman', 'spearman', 'spearman', 'spearman']);
    assert.ok(r.a > 0 && r.b === 0, `duas lanças e dois arcos vencem quatro lanças soltas (${r.a} × ${r.b})`);
  });

  it('a IA lê o exército rival: o normal e o difícil leem, o fácil não; enemyMix conta pelos grupos', async () => {
    assert.ok(DIFFICULTY.normal.reads && DIFFICULTY.hard.reads, 'normal e difícil leem');
    assert.equal(DIFFICULTY.easy.reads, undefined, 'o fácil mantém a mistura fixa');
    const { g, a } = await field('ml_kirina');
    const seen = {};
    for (const t of ['horseman', 'horseman', 'horseman', 'archer', 'spearman']) seen[spawn(g, t, 2, a.x + 3.5, a.y + 3.5).id] = 0;
    const mix = enemyMix(g, { seen });
    assert.deepEqual([mix.spear, mix.mounted, mix.missile, mix.total], [1, 3, 1, 5]);
  });

  it('a IA normal que viu cavalaria não treina arqueiros; a que viu arqueiros treina cavaleiros', async () => {
    const run = async (seenTypes) => {
      const { g, a } = await field('ml_kirina');
      const p = g.s.players[1];
      g.s.players[2].controller = 'none'; p.controller = 'ai'; p.aiLevel = 'normal';
      Object.assign(p.techs, { compositeBow: true, horses: true, writing: true });
      Object.assign(p.resources, { food: 3000, wood: 3000, clay: 1000, gold: 500 });
      const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1);
      place(g, 'barracks', 1, home.x + 5, home.y + 5);
      for (let i = 0; i < 4; i++) place(g, 'house', 1, home.x - 6, home.y - 6 + i * 3);
      for (let i = 0; i < 6; i++) spawn(g, 'worker', 1, home.x - 1.5, home.y + 4.5 + i * 0.5);
      for (const t of seenTypes) spawn(g, t, 2, home.x + 1.5, home.y - 7.5);
      updateFog(g);
      const types = [];
      for (let i = 0; i < 90; i++) {
        runTicks(g, 10);
        for (const b of g.s.entities.values()) if (b.kind === 'building' && b.owner === 1) for (const q of b.queue || []) if (q.kind === 'unit' && !types.includes(q.type + '#' + q.id)) types.push(q.type + '#' + q.id);
      }
      const trained = [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === 1 && e.type !== 'worker').map((e) => e.type);
      return trained.concat(types.map((x) => x.split('#')[0]));
    };
    const vsHorse = await run(['horseman', 'horseman', 'horseman', 'horseman']);
    assert.ok(vsHorse.includes('spearman') && !vsHorse.includes('archer'), `contra cavalaria: ${vsHorse.join(', ')}`);
    const vsBow = await run(['archer', 'archer', 'archer', 'archer']);
    assert.ok(vsBow.filter((t) => t === 'horseman').length >= 2, `contra arqueiros: ${vsBow.join(', ')}`);
  });
});

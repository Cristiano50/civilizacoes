// Fundeiro: dados e ficha, pesquisa, tiro em voo, muro de escudos, IA e desenho.

import { describe, it, assert } from './harness.js';
import { newGame, data, spawn, place, units, exploreAll } from './helpers.js';
import { step, runTicks, enqueue } from '../src/core/sim.js';
import { updateFog } from '../src/core/systems.js';
import { unitStatus, techStatus, unitStat } from '../src/core/rules.js';
import { serialize, deserialize, stateHash } from '../src/core/save.js';
import { center, removeEntity } from '../src/core/state.js';
import { DIFFICULTY, findSpot } from '../src/ai/ai.js';
import { TERRAIN } from '../src/core/constants.js';
import { loadUnitArt, hasDirectional, slingerSheetReady, unitThumbnail } from '../src/render/villager.js';
import { paintPerson } from '../src/render/figures.js';

// Um trecho aberto do mapa, para a cena não depender do que há em volta.
function openSpot(g, w, h) {
  const m = g.s.map;
  for (let y = 12; y < m.h - h - 12; y++) for (let x = 12; x < m.w - w - 12; x++) {
    let ok = true;
    for (let j = 0; j < h && ok; j++) for (let k = 0; k < w; k++) {
      const i = (y + j) * m.w + x + k;
      if (m.occ[i] || m.terrain[i] === TERRAIN.WATER || m.terrain[i] === TERRAIN.FORD || m.dist[i] <= 2) { ok = false; break; }
    }
    if (ok) return { x, y };
  }
  return null;
}

async function duel(targetType = 'spearman') {
  const g = await newGame();
  for (const e of [...g.s.entities.values()]) if (e.kind === 'unit') removeEntity(g, e);
  const a = openSpot(g, 10, 6);
  assert.ok(a, 'trecho aberto');
  exploreAll(g, 1); exploreAll(g, 2);
  const s = spawn(g, 'slinger', 1, a.x + 1.5, a.y + 2.5), t = spawn(g, targetType, 2, a.x + 4.5, a.y + 2.5);
  updateFog(g);
  s.order = { type: 'attack', target: t.id };
  return { g, s, t, a };
}

describe('Fundeiro: dados e pesquisa', () => {
  it('sai do Quartel depois de Bandos de funda, custa barro e não madeira; ficha com fontes nos dois idiomas', async () => {
    const d = await data(), u = d.units.slinger;
    assert.ok(d.buildings.barracks.trains.includes('slinger'), 'o Quartel treina');
    assert.ok(d.buildings.barracks.researches.includes('sling'), 'o Quartel pesquisa');
    assert.deepEqual(u.requires, ['sling']);
    assert.ok(u.cost.clay > 0 && !u.cost.wood, 'barro no lugar da madeira');
    assert.above(u.range, 1.5, 'atira de longe');
    assert.ok(u.range < d.units.archer.range, 'menos alcance que o arco de Akkad');
    const h = d.history.entries['h.slingers'];
    assert.ok(h && h.sources.length >= 4, 'ficha com fontes');
    assert.equal(h.certainty, 'low', 'certeza baixa declarada: é inferência em Lagash');
    assert.ok(h['pt-BR'].divergence.includes('inferência') && h.en.divergence.includes('inference'));
  });

  it('sem a pesquisa não treina; com ela, treina no capítulo 1 e não existe no capítulo 2', async () => {
    const g = await newGame(), p = g.s.players[1];
    place(g, 'barracks', 1, 20, 20);
    assert.equal(unitStatus(g, 1, 'slinger').ok, false, 'pede a pesquisa');
    p.techs.sling = true;
    for (const r of ['food', 'clay']) p.resources[r] = 500;
    assert.equal(unitStatus(g, 1, 'slinger').ok, true, 'liberado');
    const k = await newGame({ scenario: 'ak_sargon' });
    k.s.players[1].techs.sling = true;
    assert.equal(unitStatus(k, 1, 'slinger').ok, false, 'fora do capítulo 2');
    assert.equal(techStatus(k, 1, 'sling').ok, false, 'a pesquisa também');
  });
});

describe('Fundeiro: o tiro', () => {
  it('a bala de barro voa: o dano chega depois do preparo e do voo, uma vez só', async () => {
    const { g, t } = await duel();
    step(g);
    assert.equal(g.s.projectiles.length, 1, 'bala preparada');
    assert.equal(g.s.projectiles[0].effect, 'stone');
    assert.equal(t.hp, 70, 'ainda sem dano');
    g.events.length = 0;
    runTicks(g, 3);
    assert.equal(g.events.filter((e) => e.type === 'arrowReleased' && e.effect === 'stone').length, 1, 'efeito da bala');
    assert.equal(t.hp, 70, 'em voo');
    runTicks(g, 3);
    assert.equal(t.hp, 70 - (unitStat(g, 1, 'slinger', 'attack') * g.data.units.slinger.bonusLoose.spearman - unitStat(g, 2, 'spearman', 'armor')), 'chegou: ataque com o bônus contra lança solta (rodada 27), menos a armadura do alvo');
  });

  it('o muro de escudos segura a bala: a armadura pesa mais contra o golpe fraco', async () => {
    const { g, s, t, a } = await duel();
    t.stance = 'line';
    for (const dy of [-1, 1]) { const e = spawn(g, 'spearman', 2, t.x, t.y + dy); e.stance = 'line'; }
    updateFog(g);
    s.order = { type: 'attack', target: t.id };
    runTicks(g, 8);
    const armor = unitStat(g, 2, 'spearman', 'armor');
    assert.equal(t.hp, 70 - Math.max(1, unitStat(g, 1, 'slinger', 'attack') - armor - 1), 'um ponto a menos com o muro');
    assert.ok(a, 'cena');
  });

  it('contra muralha o dano é mínimo', async () => {
    const { g, s, a } = await duel();
    const w = place(g, 'wall', 2, a.x + 3, a.y + 4);
    updateFog(g);
    s.order = { type: 'attack', target: w.id };
    const before = w.hp;
    runTicks(g, 8);
    assert.equal(before - w.hp, Math.max(1, unitStat(g, 1, 'slinger', 'attack') - g.data.buildings.wall.armor), 'pouco por bala');
  });

  it('salvar com a bala em voo não diverge e guarda o efeito', async () => {
    const { g } = await duel();
    runTicks(g, 3);
    const copy = deserialize(g.data, serialize(g));
    assert.equal(copy.s.projectiles[0].effect, 'stone');
    runTicks(g, 40); runTicks(copy, 40);
    assert.equal(stateHash(g), stateHash(copy));
  });
});

describe('Fundeiro: IA', () => {
  const LEVEL = { ...DIFFICULTY.normal, firstAttack: 1e9, barracksAt: 1e9, armyBase: 0, slingers: { at: 1, max: 3 }, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], walls: { at: 1e9, max: 0 } };

  async function scene() {
    const g = await newGame();
    DIFFICULTY.test_sling = { ...LEVEL };
    const p2 = g.s.players[2], home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 2), c = center(home);
    p2.controller = 'ai'; p2.aiLevel = 'test_sling';
    for (const r of ['food', 'wood', 'clay']) p2.resources[r] = 3000;
    const spot = findSpot(g, 2, 'barracks', c, 3, 16);
    assert.ok(spot, 'lugar do Quartel');
    place(g, 'barracks', 2, spot.x, spot.y);
    for (let k = 0; k < 2; k++) spawn(g, 'spearman', 2, c.x + 3 + k, c.y + 4);
    return { g, p2, c };
  }

  it('sem soldado rival à vista, não pesquisa a funda', async () => {
    const { g, p2 } = await scene();
    try {
      runTicks(g, 400);
      assert.ok(!p2.techs.sling, 'contra gente parada, segue na lança');
      assert.equal(units(g, 2, 'slinger').length, 0);
    } finally { delete DIFFICULTY.test_sling; }
  });

  it('com soldado rival à vista, pesquisa a funda e treina fundeiros junto das lanças', async () => {
    const { g, p2, c } = await scene();
    try {
      const foe = spawn(g, 'spearman', 1, c.x + 12, c.y + 12);
      foe.hp = 9999;   // fica vivo e à vista durante a cena
      updateFog(g);
      for (let i = 0; i < 250 && !units(g, 2, 'slinger').length; i++) runTicks(g, 10);
      assert.ok(p2.techs.sling, 'pesquisou');
      assert.ok(units(g, 2, 'slinger').length >= 1, 'treinou');
      assert.ok(units(g, 2, 'spearman').length >= 2, 'a lança continua na frente');
    } finally { delete DIFFICULTY.test_sling; }
  });
});

describe('Fundeiro: o barro do templo', () => {
  it('na hora do templo em terraço, o barro dele vem antes dos fundeiros; com sobra, treina até o teto', async () => {
    const g = await newGame();
    DIFFICULTY.test_sling = { ...DIFFICULTY.normal, firstAttack: 1e9, barracksAt: 1e9, armyBase: 0, slingers: { at: 1, max: 3 }, monumentAfter: 0, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], walls: { at: 1e9, max: 0 } };
    try {
      const p2 = g.s.players[2], home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 2), c = center(home);
      p2.controller = 'ai'; p2.aiLevel = 'test_sling';
      p2.techs.citystate = true; p2.techs.sling = true;
      const spot = findSpot(g, 2, 'barracks', c, 3, 16);
      place(g, 'barracks', 2, spot.x, spot.y);
      for (let k = 0; k < 4; k++) spawn(g, 'spearman', 2, c.x + 3 + k, c.y + 4);
      const foe = spawn(g, 'spearman', 1, c.x + 7, c.y + 6);
      foe.hp = 99999;
      updateFog(g);
      const hold = (clay) => { p2.resources.food = 3000; p2.resources.wood = 3000; p2.resources.clay = clay; };
      for (let i = 0; i < 40; i++) { hold(300); runTicks(g, 10); foe.hp = 99999; }
      assert.equal(units(g, 2, 'slinger').length, 0, 'com 300 de barro, guarda para o templo');
      for (let i = 0; i < 60; i++) { hold(1500); runTicks(g, 10); foe.hp = 99999; }
      const n = units(g, 2, 'slinger').length;
      assert.ok(n >= 1, 'com sobra de barro, treina');
      assert.atMost(n, 3, 'até o teto do nível');
    } finally { delete DIFFICULTY.test_sling; }
  });
});

describe('Fundeiro: a onda da IA', () => {
  it('um fundeiro atirando num tramo não segura a onda; um lanceiro abrindo brecha segura', async () => {
    for (const [type, stays] of [['slinger', false], ['spearman', true]]) {
      const g = await newGame();
      DIFFICULTY.test_sling = { ...DIFFICULTY.normal, firstAttack: 1e9, barracksAt: 1e9, retreatAt: 0, siege: true, slingers: null, guedenaAt: 1e9, canalAt: 1e9, crafts: {}, posts: [], walls: { at: 1e9, max: 0 } };
      try {
        const p2 = g.s.players[2], home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 2), c = center(home);
        p2.controller = 'ai'; p2.aiLevel = 'test_sling';
        const spot = findSpot(g, 2, 'house', c, 4, 18);
        assert.ok(spot, 'lugar do tramo');
        const wall = place(g, 'wall', 1, spot.x, spot.y), u = spawn(g, type, 2, spot.x - 1, spot.y + 0.5);
        exploreAll(g, 2);
        updateFog(g);
        runTicks(g, 12);
        const M = g.s.ai[2], t = g.s.tick / 10;
        M.attacking = true; M.waveIds = [u.id]; M.attackUntil = t + 5; M.nextAttack = 1e9;
        u.order = { type: 'attack', target: wall.id, breach: true };
        runTicks(g, 90);
        assert.equal(!!M.attacking, stays, type);
      } finally { delete DIFFICULTY.test_sling; }
    }
  });
});

describe('Fundeiro: desenho', () => {
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = 256; return c; };
  const opaque = (c) => { const d = c.getContext('2d').getImageData(0, 0, 256, 256).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; };
  const art = (() => { let p = null; return () => (p ||= loadUnitArt()); })();

  it('as folhas têm 4 colunas por 8 linhas de 192 px, nos dois lados', async () => {
    for (const f of ['lagash', 'umma']) for (const part of ['attack', 'gear']) {
      const img = new Image();
      img.src = new URL('../art/fundeiro/' + f + '-' + part + '.png', import.meta.url).href;
      await img.decode();
      assert.equal(img.naturalWidth, 768, f + ' ' + part);
      assert.equal(img.naturalHeight, 1536, f + ' ' + part);
    }
  });

  it('pinta da folha em todas as ações e direções, dos dois lados; em marcha leva o equipamento', async () => {
    await art();
    for (const faction of ['lagash', 'umma']) for (const anim of ['idle', 'walk', 'attack', 'die']) for (let dir = 0; dir < 8; dir++) {
      const o = { faction, color: '#2f6fd6', shape: 'square', anim, frame: anim === 'attack' ? 2 : 1, dir };
      assert.ok(hasDirectional('slinger', o), 'folha ' + anim);
      assert.ok(slingerSheetReady(o), 'pronta ' + anim);
      const c = canvas(), x = c.getContext('2d');
      x.translate(128, 200); x.scale(2, 2);
      paintPerson(x, 'slinger', o);
      assert.above(opaque(c), 800, faction + ' ' + anim + ' ' + dir);
    }
    const walking = (type) => { const c = canvas(), x = c.getContext('2d'); x.translate(128, 200); x.scale(2, 2); paintPerson(x, type, { faction: 'lagash', color: '#2f6fd6', shape: 'square', anim: 'walk', frame: 1, dir: 2 }); return c.getContext('2d').getImageData(0, 0, 256, 256).data.join(','); };
    assert.notEqual(walking('slinger'), walking('worker'), 'diferente do trabalhador');
  });

  it('o retrato do botão sai com o equipamento', async () => {
    await art();
    assert.ok(unitThumbnail('slinger', 'lagash', undefined).startsWith('data:image/png'));
  });
});

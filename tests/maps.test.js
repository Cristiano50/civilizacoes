// Rodada 55: o ambiente de mapas da partida livre. Os mapas prontos saem dos geradores de sempre, simétricos e com as
// cidades ligadas; os ajustes mudam o modelo como prometem; o mapa criado guarda o desenho; o sorteio só escolhe mapas
// que servem às cidades; o perfil só aceita mapas bem formados; e a janela cria, renomeia e apaga.
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { findPath } from '../src/core/pathfinding.js';
import { TERRAIN } from '../src/core/constants.js';
import { READY_MAPS, MAP_TUNE, tuneTemplate, mapOptions, mapAvailable, randomMap, cleanMapDef, mapSizeFor } from '../src/core/map-library.js';
import { openMaps, myMaps } from '../src/ui/maps.js';
import { loadMaps, saveMaps } from '../src/ui/profile.js';

const count = (m, t) => m.terrain.reduce((n, v) => n + (v === t ? 1 : 0), 0);
const linked = (m) => {
  const [a, b] = m.starts;
  const p = findPath(m, a.x + 2, a.y + 2, { x0: b.x - 1, y0: b.y - 1, x1: b.x + 1, y1: b.y + 1, touch: true }, 120000);
  return !!p && !p.partial;
};

describe('Ambiente de mapas da partida livre (rodada 55)', () => {
  it('os 12 mapas prontos têm o tamanho prometido, são simétricos e ligam as duas cidades', async () => {
    const d = await data(), scn = d.scenarios.free_procedural;
    assert.equal(READY_MAPS.length, 12);
    assert.equal(new Set(READY_MAPS.map((m) => m.id)).size, 12, 'ids únicos');
    for (const def of READY_MAPS) {
      assert.ok(mapAvailable(def, scn), def.id + ' serve a duas cidades');
      const m = createGame(d, 'free_procedural', { seed: 7, ...mapOptions(def, scn) }).s.map, { w, h, terrain } = m;
      assert.equal(w, def.size, def.id + ': tamanho');
      for (let i = 0; i < w * h; i++) if (terrain[i] !== terrain[w * h - 1 - i]) { assert.ok(false, `${def.id}: tile ${i} assimétrico`); break; }
      assert.ok(linked(m), def.id + ': caminho entre as cidades');
    }
  });

  it('com quatro cidades, os mapas que servem crescem para o mínimo e ligam as cidades; dois rios e o lago ficam de fora', async () => {
    const d = await data(), scn = d.scenarios.free_four;
    const off = READY_MAPS.filter((m) => !mapAvailable(m, scn)).map((m) => m.id).sort();
    assert.deepEqual(off, ['lake', 'twoRivers']);
    for (const def of READY_MAPS.filter((m) => mapAvailable(m, scn))) {
      const m = createGame(d, 'free_four', { seed: 7, ...mapOptions(def, scn) }).s.map;
      assert.equal(m.w, mapSizeFor(def, scn), def.id + ': tamanho');
      assert.ok(m.w >= 128, def.id + ': no mínimo o grande');
      assert.ok(linked(m), def.id + ': caminho entre a primeira e a segunda cidade');
    }
  });

  it('os ajustes mudam o modelo como prometido, e sem ajuste o modelo fica como está', async () => {
    const t = { size: 96, river: { amp: 8, freq: 0.1, halfWidth: 1.3, fords: [0.3, 0.5, 0.7] }, marsh: 4, groves: 6, relief: { tells: 2 } };
    assert.equal(tuneTemplate(t, null), t);
    assert.deepEqual(tuneTemplate(t, {}), t);
    assert.equal(tuneTemplate(t, { river: 'narrow' }).river.halfWidth, 1.0);
    assert.equal(tuneTemplate(t, { river: 'wide' }).river.halfWidth, 2.2);
    assert.equal(tuneTemplate(t, { bends: 'straight' }).river.amp, 8 * 0.3);
    assert.equal(tuneTemplate(t, { fords: 'few' }).river.fords.length, 2);
    assert.equal(tuneTemplate(t, { fords: 'many' }).river.fords.length, 5);
    for (const f of tuneTemplate(t, { fords: 'many' }).river.fords) assert.ok(f > 0.1 && f < 0.9);
    assert.equal(tuneTemplate(t, { marsh: 'none' }).marsh, 0);
    assert.equal(tuneTemplate(t, { marsh: 'many' }).marsh, 8);
    assert.equal(tuneTemplate(t, { woods: 'many' }).groves, 10);
    assert.equal(tuneTemplate(t, { hills: 'many' }).relief.tells, 5);
    assert.equal(t.river.fords.length, 3, 'o modelo original não muda');
    // no mapa de verdade: sem pântanos não há pântano; muitos vaus dão mais vau que o tipo
    const d = await data(), scn = d.scenarios.free_procedural;
    const base = { seed: 5, map: 'meanders', size: 96, relief: 'flat' };
    assert.equal(count(createGame(d, 'free_procedural', { ...base, mapTune: { marsh: 'none' } }).s.map, TERRAIN.MARSH), 0);
    assert.above(count(createGame(d, 'free_procedural', { ...base, mapTune: { fords: 'many' } }).s.map, TERRAIN.FORD), count(createGame(d, 'free_procedural', base).s.map, TERRAIN.FORD));
    assert.ok(Object.keys(MAP_TUNE).length === 6 && scn.mapVariants.meanders);
  });

  it('o mapa criado guarda o desenho; o pronto e o de antes mudam com a semente da partida', async () => {
    const d = await data();
    const mine = { variant: 'wide', size: 96, relief: 'hills', seed: 4242, tune: { fords: 'many' } }, scn = d.scenarios.free_procedural;
    const a = createGame(d, 'free_procedural', { seed: 1, ...mapOptions(mine, scn) }).s.map, b = createGame(d, 'free_procedural', { seed: 2, ...mapOptions(mine, scn) }).s.map;
    assert.ok(a.terrain.every((t, i) => t === b.terrain[i]), 'mesmo desenho com outra semente da partida');
    const p = createGame(d, 'free_procedural', { seed: 1, ...mapOptions(READY_MAPS[0], scn) }).s.map, q = createGame(d, 'free_procedural', { seed: 2, ...mapOptions(READY_MAPS[0], scn) }).s.map;
    assert.ok(p.terrain.some((t, i) => t !== q.terrain[i]), 'o pronto muda com a semente');
    // o mapa de sempre (Meandros, médio, platôs e rampas, o padrão do menu desde a v75) é o mesmo que o menu criava antes
    const old = createGame(d, 'free_procedural', { seed: 9, map: 'meanders', size: 96, relief: 'tactical' }).s.map, now = createGame(d, 'free_procedural', { seed: 9, ...mapOptions(READY_MAPS[0], scn) }).s.map;
    assert.ok(old.terrain.every((t, i) => t === now.terrain[i]) && old.hill.every((t, i) => t === now.hill[i]), 'mapa de sempre igual ao de antes');
  });

  it('o sorteio escolhe sempre o mesmo mapa para a mesma semente, varia entre sementes e respeita as cidades', async () => {
    const d = await data(), two = d.scenarios.free_procedural, four = d.scenarios.free_four;
    assert.equal(randomMap(123, two).id, randomMap(123, two).id);
    const seen = new Set();
    for (let s = 1; s <= 200; s++) { seen.add(randomMap(s, two).id); assert.ok(mapAvailable(randomMap(s, four), four)); }
    assert.above(seen.size, 9, 'quase todos os mapas saem em 200 sementes');
  });

  it('o perfil só aceita mapas bem formados', () => {
    assert.equal(cleanMapDef(null), null);
    assert.equal(cleanMapDef({ variant: 'vulcão', size: 96, seed: 1 }), null);
    assert.equal(cleanMapDef({ variant: 'canal', size: 100, seed: 1 }), null);
    assert.equal(cleanMapDef({ variant: 'canal', size: 96, seed: 'x' }), null);
    const m = cleanMapDef({ id: 'a', name: '  Um   nome ' + 'x'.repeat(60), variant: 'canal', size: 96, relief: 'qualquer', seed: -7.5, tune: { river: 'wide', fords: 'mil', marsh: 'normal' } });
    assert.equal(m.name.length, 40);
    assert.ok(m.name.startsWith('Um nome'));
    assert.equal(m.relief, 'hills');
    assert.equal(m.seed, 8);
    assert.deepEqual(m.tune, { river: 'wide' });
  });

  it('a janela de mapas cria, escolhe, renomeia e apaga um mapa', async () => {
    const key = 'cls.maps.teste', d = await data();
    saveMaps([], key);
    const app = { data: d, i18n: { primary: 'pt-BR', t: (k) => k } };
    let picked = null, changes = 0;
    const ui = openMaps(app, { scenarioId: 'free_procedural', seed: 3, storageKey: key, onPick: (c) => { picked = c; }, onChange: () => { changes++; } });
    try {
      const q = (s) => ui.overlay.querySelector(s);
      assert.equal(ui.overlay.querySelectorAll('[data-map^="ready:"]').length, 12);
      q('#maps-create').click();
      q('#map-new-name').value = 'Teste da janela';
      q('#map-new-variant').value = 'marshes';
      q('#map-new-size').value = '72';
      q('#map-new-save').click();
      let list = loadMaps(key);
      assert.equal(list.length, 1);
      assert.equal(list[0].name, 'Teste da janela');
      assert.equal(list[0].variant, 'marshes');
      assert.equal(myMaps(key)[0].size, 72);
      const card = q(`[data-map="mine:${list[0].id}"]`);
      assert.ok(card, 'o cartão do mapa criado aparece em Meus mapas');
      card.querySelector('[data-act="rename"]').click();
      const input = q('.map-rename input');
      input.value = 'Novo nome';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      list = loadMaps(key);
      assert.equal(list[0].name, 'Novo nome');
      q(`[data-map="mine:${list[0].id}"] [data-act="pick"]`).click();
      assert.deepEqual(picked, { kind: 'mine', id: list[0].id });
      assert.ok(!ui.overlay.isConnected, 'escolher fecha a janela');
      const again = openMaps(app, { scenarioId: 'free_procedural', seed: 3, storageKey: key, current: picked, onPick: (c) => { picked = c; } });
      try {
        again.overlay.querySelector(`[data-map="mine:${list[0].id}"] [data-act="delete"]`).click();
        again.overlay.querySelector('.map-confirm .danger').click();
        assert.equal(loadMaps(key).length, 0);
        assert.deepEqual(picked, { kind: 'ready', id: 'meanders' }, 'apagar o mapa escolhido volta ao mapa de sempre');
      } finally { again.close(); }
      assert.above(changes, 1);
    } finally { ui.close(); try { localStorage.removeItem(key); } catch (e) { /* sem armazenamento */ } }
  });
});

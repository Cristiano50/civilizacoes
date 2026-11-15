// Folhas de imagem do capítulo 2: tinta por facção, arqueiro com folha própria e a cidade desenhada
// com as folhas da muralha e do portão. Tudo aqui é pintura: nada altera o estado da partida.

import { describe, it, assert } from './harness.js';
import { newGame } from './helpers.js';
import { step } from '../src/core/sim.js';
import { stateHash } from '../src/core/save.js';
import { BASES, dyeBase, dyedFrame } from '../src/render/dye.js';
import { loadUnitArt, hasDirectional, archerSheetReady, unitThumbnail } from '../src/render/villager.js';
import { loadExpansionArt, hasExpansion } from '../src/render/expansion-art.js';
import { paintBuilding, buildingKey, paintLadder, paintTower, ladderKey, engineThumbnail } from '../src/render/sprites.js';
import { paintPerson, personKey } from '../src/render/figures.js';

const TEAL = { h: 172, s: 0.62, v: 0.5 };

function strip(colors) {
  const c = document.createElement('canvas');
  c.width = colors.length; c.height = 1;
  const x = c.getContext('2d'), im = x.createImageData(colors.length, 1);
  colors.forEach((p, i) => im.data.set(p, i * 4));
  x.putImageData(im, 0, 0);
  return c;
}
const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
const at = (d, i) => [...d.slice(i * 4, i * 4 + 4)];
function hueOf([r, g, b]) {
  const M = Math.max(r, g, b), c = M - Math.min(r, g, b);
  if (!c) return 0;
  const h = (M === r ? ((g - b) / c) % 6 : M === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
  return h < 0 ? h + 360 : h;
}
const canvas = (w = 256, h = 256) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function opaque(c) { const d = pixels(c); let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++; return n; }
// Conta pixels opacos e razoavelmente saturados dentro de um arco de matiz.
function countHue(c, a, b) {
  const d = pixels(c); let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const M = Math.max(d[i], d[i + 1], d[i + 2]);
    if (!M || (M - Math.min(d[i], d[i + 1], d[i + 2])) / M < 0.16) continue;
    const h = hueOf([d[i], d[i + 1], d[i + 2]]);
    if (h >= a && h <= b) n++;
  }
  return n;
}
const artReady = (() => { let p = null; return () => (p ||= Promise.all([loadUnitArt(), loadExpansionArt()])); })();

describe('Folhas: tinta por facção', () => {
  it('troca só a cor de base; pele, transparente e a outra cor ficam iguais', () => {
    const blue = at(pixels(dyedFrame(strip([[60, 60, 130, 255]]), 0, 0, 1, 1, TEAL, 'blue')), 0);
    assert.ok(Math.abs(hueOf(blue) - TEAL.h) < 30, 'azul virou a cor da facção: ' + hueOf(blue));
    assert.equal(blue[3], 255);
    const keep = [[181, 125, 85, 255], [0, 0, 0, 0], [140, 30, 20, 255]];
    const out = pixels(dyedFrame(strip(keep), 0, 0, 3, 1, TEAL, 'blue'));
    keep.forEach((p, i) => assert.deepEqual(at(out, i), p, 'pixel preservado ' + i));
    const reds = [[140, 30, 20, 255], [181, 125, 85, 255]];
    const red = pixels(dyedFrame(strip(reds), 0, 0, 2, 1, TEAL, 'red'));
    assert.ok(Math.abs(hueOf(at(red, 0)) - TEAL.h) < 30, 'vermelho virou a cor da facção');
    assert.deepEqual(at(red, 1), reds[1], 'a pele fica fora do arco do vermelho');
  });

  it('guarda o claro e o escuro da pintura', () => {
    const d = pixels(dyedFrame(strip([[30, 30, 70, 255], [90, 90, 190, 255]]), 0, 0, 2, 1, TEAL, 'blue'));
    assert.ok(Math.max(...at(d, 1).slice(0, 3)) > Math.max(...at(d, 0).slice(0, 3)) + 40, 'o claro segue mais claro que o escuro');
  });

  it('cada facção do capítulo 2 tem tinta, folha e cor próprias; a chave do sprite separa as cores', async () => {
    const g = await newGame({ scenario: 'ak_sargon', seed: 2300 });
    const facs = Object.entries(g.data.factions).filter(([, f]) => f.chapter === 2);
    assert.equal(facs.length, 5);
    for (const [id, f] of facs) {
      assert.ok(['lagash', 'umma'].includes(f.artAs), 'folha de ' + id);
      for (const k of ['h', 's', 'v']) assert.ok(Number.isFinite(f.dye?.[k]), k + ' de ' + id);
      assert.ok(dyeBase(f.artAs, 'spearman'), 'cor de base de ' + id);
    }
    assert.equal(new Set(facs.map(([, f]) => f.color)).size, 5, 'cores distintas');
    assert.equal(new Set(facs.map(([, f]) => f.dye.h)).size, 5, 'tintas distintas');
    const o = { faction: 'umma', shape: 'triangle', anim: 'idle', frame: 0, dir: 2 };
    assert.notEqual(personKey('spearman', { ...o, color: g.data.factions.kish.color }), personKey('spearman', { ...o, color: g.data.factions.gutium.color }));
    assert.equal(dyeBase('umma', 'archer'), 'blue', 'a folha do arqueiro é sempre a azul');
    assert.ok(BASES.red.h === g.data.factions.uruk.dye.h, 'Uruk mantém o vermelho da folha de Umma');
  });
});

describe('Folhas: arqueiro', () => {
  it('as três folhas têm 4 colunas por 8 linhas, com células quadradas', async () => {
    for (const n of ['walk', 'attack', 'die']) {
      const img = new Image();
      img.src = new URL('../art/arqueiro/' + (n === 'walk' ? 'marcha' : n) + '.png', import.meta.url).href;
      await img.decode();
      assert.ok(img.naturalWidth >= 768, n);
      assert.equal(img.naturalHeight, img.naturalWidth * 2, n);
    }
  });

  it('é pintado da folha em todas as ações e direções, na cor da facção', async () => {
    await artReady();
    for (const anim of ['idle', 'walk', 'attack', 'die']) for (let dir = 0; dir < 8; dir++) {
      const o = { faction: 'lagash', color: '#19b5a5', shape: 'square', anim, frame: anim === 'attack' ? 3 : 1, dir, dye: TEAL };
      assert.ok(hasDirectional('archer', o), 'folha para ' + anim);
      assert.ok(archerSheetReady(o), 'pronta para ' + anim);
      const c = canvas(), x = c.getContext('2d');
      x.translate(128, 200); x.scale(2, 2);
      paintPerson(x, 'archer', o);
      assert.ok(opaque(c) > 800, anim + ' ' + dir + ' pintado: ' + opaque(c));
      // Na queda a barra de tecido fica oculta por corpo/chão em várias poses; não há marcador de equipe no cadáver.
      if (anim !== 'die') assert.ok(countHue(c, 150, 200) > 150, anim + ' ' + dir + ' identificação da facção: ' + countHue(c, 150, 200));
      assert.ok(countHue(c, 225, 275) < 25, anim + ' ' + dir + ' sem o azul da folha: ' + countHue(c, 225, 275));
    }
  });

  it('o retrato do painel sai na cor da facção e não existe sem tinta', async () => {
    await artReady();
    assert.ok(unitThumbnail('archer', 'lagash', TEAL).startsWith('data:image/png'));
    assert.equal(unitThumbnail('archer', 'lagash', undefined), null);
  });

  it('pintar não muda a partida', async () => {
    await artReady();
    const g = await newGame({ scenario: 'ak_sargon', seed: 2300 });
    for (let i = 0; i < 20; i++) { step(g); g.events.length = 0; }
    const before = stateHash(g), f = g.data.factions.akkad;
    const c = canvas(), x = c.getContext('2d');
    x.translate(128, 200);
    paintPerson(x, 'archer', { faction: f.artAs, color: f.color, shape: f.marker, anim: 'attack', frame: 3, dir: 1, dye: f.dye });
    assert.equal(stateHash(g), before);
  });
});

describe('Folhas: escada e torre de cerco', () => {
  it('a folha da torre tem 4 quadros de 240 × 420, um por posição da roda', async () => {
    const img = new Image();
    img.src = new URL('../art/engenhos/tower.png', import.meta.url).href;
    await img.decode();
    assert.equal(img.naturalWidth, 960);
    assert.equal(img.naturalHeight, 420);
    await artReady();
    // Em marcha, como o renderizador a manda (o quadro só anda com a torre andando): com a folha pintada da torre
    // (138125e) carregada antes por outro teste, a roda parada fica num quadro só.
    const paint = (frame) => { const c = canvas(), x = c.getContext('2d'); x.translate(128, 200); x.scale(2, 2); paintTower(x, { color: '#19b5a5', shape: 'square', up: false, moving: true, frame, dx: 0, dy: 0 }); return c; };
    assert.ok(opaque(paint(0)) > 12000, 'quadro cheio: ' + opaque(paint(0)));
    assert.notEqual(pixels(paint(0)).join(','), pixels(paint(1)).join(','), 'a roda gira');
  });

  it('a escada é levada por dois trabalhadores das folhas, em cada direção, na cor da facção', async () => {
    await artReady();
    const base = { color: '#19b5a5', shape: 'square', up: false, frame: 1, dx: 0, dy: 0, faction: 'lagash', dye: TEAL, moving: true };
    for (let dir = 0; dir < 8; dir++) {
      const c = canvas(), x = c.getContext('2d');
      x.translate(128, 200); x.scale(2, 2);
      paintLadder(x, { ...base, dir });
      assert.ok(countHue(c, 150, 200) > 150, dir + ': saiotes tingidos: ' + countHue(c, 150, 200));
      assert.ok(opaque(c) > 1500, dir + ': desenho cheio: ' + opaque(c));
    }
    assert.notEqual(ladderKey({ ...base, dir: 0 }), ladderKey({ ...base, dir: 1 }), 'a direção entra na chave');
    assert.notEqual(ladderKey({ ...base, moving: false }), ladderKey(base), 'parada e andando são desenhos diferentes');
  });

  it('botão e painel usam o desenho do engenho', async () => {
    await artReady();
    for (const type of ['ladder', 'siegeTower']) assert.ok(engineThumbnail(type).startsWith('data:image/png'), type);
  });
});

describe('Folhas: cidade com a folha da muralha', () => {
  it('inteira, danificada e arrasada são desenhos diferentes, com chaves diferentes', async () => {
    await artReady();
    assert.ok(hasExpansion('wall') && hasExpansion('gate'), 'folhas carregadas');
    const b = { type: 'city', size: 4 };
    const base = { complete: true, progress: 1, stage: 1, color: '#19b5a5', shape: 'square', irrigated: false, salt: 0, young: false, dmg: 0 };
    const variants = [base, { ...base, dmg: 2 }, { ...base, razed: true }];
    assert.equal(new Set(variants.map((o) => buildingKey(b, o))).size, 3, 'chaves');
    const painted = variants.map((o) => {
      const c = canvas(512, 420), x = c.getContext('2d');
      x.translate(256, 220);
      paintBuilding(x, b, o);
      assert.ok(opaque(c) > 20000, 'desenho cheio: ' + opaque(c));
      return pixels(c).join(',');
    });
    assert.equal(new Set(painted).size, 3, 'três desenhos');
  });
});

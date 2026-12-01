// Capítulo 8 (rodada 51): o campus pintado de Taiwan e da Coreia. Pede as folhas de art/coldwar e o arrozal de art/painted,
// por isso fica fora da página de teste publicada; o que não depende das folhas está em chips.test.js.

import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { loadColdwarArt, settlementMetrics, paintSettlement, settlementThumbnail } from '../src/render/coldwar-art.js';
import { setPaintedArchitectures, paintedBuildingReady } from '../src/render/painted-art.js';
import { paintBuilding } from '../src/render/sprites.js';

const canvas = (n = 400) => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };

describe('Capítulo 8: o campus pintado (rodada 51)', () => {
  it('as obras do capítulo têm os seis estados na mesma escala e a base inteira, sem o corte da faixa da folha', async () => {
    assert.ok((await loadColdwarArt(['settlement-space', 'settlement-space-services'])).every(Boolean));
    for (const type of ['center', 'house', 'workshop', 'storehouse', 'granary', 'market', 'tablethouse']) {
      const size = type === 'center' ? 3 : 2;
      const states = [{ complete: false, progress: 0.2 }, { complete: false, progress: 0.7 }, { complete: true }, { complete: true, dmg: 1 }, { complete: true, dmg: 2 }, { ruin: true }];
      const ms = states.map((o) => settlementMetrics(type, size, { ...o, spaceSettlement: true, chipSettlement: true }));
      assert.equal(new Set(ms.map((m) => m.row)).size, 6, type);
      assert.equal(new Set(ms.map((m) => m.k)).size, 1, type);
      assert.ok(ms.every((m) => m.c.img && m.c.w > 20 && m.c.h > 10), type);
    }
    // medido na folha de 1024 px: o laboratório pronto descia até 553 e a faixa de 1/6 parava em 511; a sede, até 529
    assert.ok(settlementMetrics('tablethouse', 2, { spaceSettlement: true, complete: true }).c.h >= 195);
    assert.ok(settlementMetrics('center', 3, { spaceSettlement: true, complete: true }).c.h >= 190);
    // o celeiro do capítulo 8 é o depósito baixo da folha de serviços, não o galpão do armazém
    const o = { spaceSettlement: true, chipSettlement: true, complete: true };
    assert.ok(settlementMetrics('granary', 2, o).s !== settlementMetrics('storehouse', 2, o).s);
  });

  it('o vidro toma a cor de cada lado, e no capítulo 7 a pintura fica como é', async () => {
    const d = await data(), f = d.factions;
    const draw = (o) => { const [c, x] = canvas(); x.translate(200, 230); assert.ok(paintSettlement(x, { type: 'center', size: 3 }, { spaceSettlement: true, complete: true, hideMarker: true, ...o })); return c.toDataURL(); };
    const tw = draw({ chipSettlement: true, color: f.taiwan.color, dye: f.taiwan.dye }), kr = draw({ chipSettlement: true, color: f.korea.color, dye: f.korea.dye });
    const us = draw({ color: f.usa.color, dye: f.usa.dye }), su = draw({ color: f.ussr.color, dye: f.ussr.dye });
    assert.ok(tw !== kr && tw !== us);
    assert.equal(us, su);
    const thumb = (chips) => settlementThumbnail('granary', 'industrial', f.taiwan.color, 'diamond', f.taiwan.dye, true, chips);
    assert.ok(thumb(true) && thumb(true) !== thumb(false));
  });

  it('o campo do capítulo 8 é o arrozal pintado, carregado à parte das folhas da facção', async () => {
    await setPaintedArchitectures(['industrial'], ['nihon-farm']);
    assert.ok(paintedBuildingReady('farm', 'nihon') && paintedBuildingReady('farm', 'industrial'));
    const draw = (o) => { const [c, x] = canvas(); x.translate(200, 200); paintBuilding(x, { type: 'farm', size: 2 }, { arch: 'industrial', complete: true, hideMarker: true, color: '#1d8a7a', shape: 'diamond', stage: 3, ...o }); return c.toDataURL(); };
    assert.ok(draw({ chipSettlement: true }) !== draw({}));
    await setPaintedArchitectures(['industrial']);
    assert.ok(!paintedBuildingReady('farm', 'nihon'));
  });
});

// Rodada 54: o primeiro quadro do mapa. As superfícies do rio e do relevo saem em passos curtos (prepareTerrain), atrás
// da tela de carregamento, com o mesmo chão de quando o primeiro desenho as fazia de uma vez; e a camada das trilhas, que
// é redesenhada a cada movimento da câmera, recorta só os tiles da vista.
import { describe, it, assert } from './harness.js';
import { data } from './helpers.js';
import { createGame } from '../src/core/state.js';
import { Terrain, prepareTerrain } from '../src/render/terrain.js';
import { SettlementTrails } from '../src/render/trails.js';
import { loadTerrainMaterials } from '../src/render/terrain-materials.js';
import { loadLandscapeArt } from '../src/render/landscape-art.js';
import { loadDetailArt } from '../src/render/detail-art.js';
import { loadRockArt } from '../src/render/rock-art.js';
import { loadGroundedArt } from '../src/render/grounded-art.js';

const artReady = () => Promise.all([loadTerrainMaterials(), loadLandscapeArt(), loadDetailArt(), loadRockArt(), loadGroundedArt()]);

describe('Primeiro quadro do mapa (rodada 54)', () => {
  it('prepareTerrain trabalha em passos curtos e dá o mesmo chão que o desenho feito de uma vez', async () => {
    await artReady();
    const d = await data();
    const a = createGame(d, 'lagash_umma', { seed: 3 }).s.map, b = createGame(d, 'lagash_umma', { seed: 3 }).s.map;
    assert.ok(a.hill && a.terrain.some((t, i) => t !== b.terrain[i]) === false, 'dois mapas iguais, com relevo');
    let steps = 0, longest = 0;
    for (;;) {
      const t0 = performance.now(), done = prepareTerrain(a, t0 + 5);
      longest = Math.max(longest, performance.now() - t0);
      if (done) break;
      steps++;
    }
    assert.above(steps, 20, 'as superfícies saem em muitos passos');
    assert.atMost(longest, 600, `um passo levou ${longest.toFixed(0)} ms (antes, as superfícies vinham inteiras no primeiro quadro)`);
    assert.ok(prepareTerrain(a, performance.now()), 'pronto fica pronto');
    // o mesmo pedaço do chão: um mapa preparado em passos, o outro com as superfícies feitas no próprio desenho
    const ta = new Terrain(), tb = new Terrain();
    ta.setMap(a); tb.setMap(b);
    for (const [i, j] of [[0, 1], [-1, 2]]) {
      const pa = ta.render(1, i, j).getContext('2d').getImageData(0, 0, 1024, 512).data;
      const pb = tb.render(1, i, j).getContext('2d').getImageData(0, 0, 1024, 512).data;
      let diff = 0;
      for (let k = 0; k < pa.length; k++) if (pa[k] !== pb[k]) diff++;
      assert.equal(diff, 0, `pedaço ${i},${j}: ${diff} bytes diferentes`);
    }
  });

  it('a camada das trilhas, redesenhada a cada movimento da câmera, não refaz o recorte do mapa inteiro', async () => {
    await artReady();
    const g = createGame(await data(), 'sp_sputnik', { seed: 3 });
    const c = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1);
    const trails = new SettlementTrails(), cv = document.createElement('canvas'); cv.width = 1366; cv.height = 768;
    const ctx = cv.getContext('2d'), cam = { x: (c.x - c.y) * 32 - 683, y: (c.x + c.y) * 16 - 384, zoom: 1, w: 1366, h: 768, dpr: 1 };
    trails.draw(ctx, cam, g, { pid: 1, revealAll: false }, 0, '');
    const times = [];
    for (let k = 1; k <= 3; k++) {
      cam.x += 48;
      const t0 = performance.now();
      trails.draw(ctx, cam, g, { pid: 1, revealAll: false }, 0, '');
      ctx.getImageData(0, 0, 1, 1);
      times.push(performance.now() - t0);
    }
    // 1,5 s por movimento antes da rodada 54 num Edge sem placa de vídeo (o caminho de todos os tiles secos com closePath)
    assert.atMost(Math.min(...times), 400, `camada das trilhas: ${times.map((t) => t.toFixed(0)).join(' ')} ms`);
  });
});

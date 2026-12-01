// Rodada 56: o chão urbano das cenas industrial e japonesa sai de uma cópia da folha já tingida, sem ctx.filter a cada
// desenho (a camada das trilhas redesenha pátios, calçadas e portas a cada movimento da câmera), com o mesmo resultado do
// desenho filtrado de antes, a menos de arredondamento.
import { describe, it, assert } from './harness.js';
import { loadGroundedArt, groundedInfo, paintGrounded, sceneLight, groundedTintReady } from '../src/render/grounded-art.js';

// O desenho de antes da rodada 56: a folha original com o ctx.filter da cena, na mesma conta de escala de paintGrounded.
function before(x, img, c, width, height, foot, theme) {
  const k = Math.min(width / c.w, height / c.h);
  x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.filter = sceneLight(theme).filter;
  x.drawImage(img, c.x, c.y, c.w, c.h, -c.w * k / 2, foot - c.h * k, c.w * k, c.h * k); x.restore();
}

describe('Chão urbano tingido uma vez (rodada 56)', () => {
  it('pátio, calçada e porta saem iguais ao desenho filtrado e sem ctx.filter', async () => {
    assert.ok((await loadGroundedArt()).every(Boolean));
    const img = new Image(); img.src = new URL('../art/painted/v42-urban-ground.png', import.meta.url); await img.decode();
    const cells = groundedInfo().find((s) => s.id === 'urban-ground').cells;
    const proto = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter');
    for (const theme of ['industrial', 'nihon']) {
      assert.ok(await groundedTintReady(theme), 'cópia tingida pronta para ' + theme);
      // os três usos de trails.js: o pátio de um prédio de 2, a calçada e a porta, cada um com o seu alfa
      const nihon = theme === 'nihon';
      for (const [index, width, height, foot, alpha] of [[nihon ? 5 : 1, 204.8, 102.4, 51.2, 0.72], [nihon ? 4 : 0, 25, 12.5, 5, 0.38], [nihon ? 7 : 2, 60, 30, 15, 1]]) {
        const W = 280, H = 160;
        const shot = (paint) => {
          const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
          x.translate(140.3, 120.6); x.scale(1.25, 1.25); x.globalAlpha = alpha; paint(x);
          const d = x.getImageData(0, 0, W, H).data; c.width = c.height = 1; return d;
        };
        let filtered = 0;
        const now = shot((x) => {
          Object.defineProperty(x, 'filter', { configurable: true, get() { return proto.get.call(this); }, set(v) { if (v && v !== 'none') filtered++; proto.set.call(this, v); } });
          assert.ok(paintGrounded(x, 'urban-ground', index, width, height, foot, theme));
        });
        const old = shot((x) => before(x, img, cells[index], width, height, foot, theme));
        let color = 0, alphaDiff = 0, ink = 0;
        for (let i = 0; i < now.length; i += 4) {
          if (old[i + 3] > 8) ink++;
          alphaDiff = Math.max(alphaDiff, Math.abs(now[i + 3] - old[i + 3]));
          for (let c = 0; c < 3; c++) color = Math.max(color, Math.abs(now[i + c] * now[i + 3] - old[i + c] * old[i + 3]) / 255);
        }
        const name = theme + ' ' + index;
        assert.equal(filtered, 0, name + ': nenhum desenho com ctx.filter');
        assert.above(ink, 30, name + ': o chão aparece (' + ink + ' pixels)');
        assert.atMost(alphaDiff, 2, name + ': o alfa é o mesmo (' + alphaDiff + ')');
        assert.atMost(color, 6, name + ': a cor difere só pelo arredondamento (' + color.toFixed(1) + ')');
      }
    }
  });
  it('sem tom de cena o chão urbano segue a folha original, sem cópia', async () => {
    assert.equal(sceneLight('').filter, 'none');
    assert.equal(await groundedTintReady(''), false);
  });
});

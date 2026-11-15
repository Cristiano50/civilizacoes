// Medição de desempenho (rodar com o jogo aberto, no console):
//   const b = await import('/tests/bench.js'); await b.bench(window.__app, 200)
// Cria N unidades militares (metade por lado) em combate no centro do mapa e mede:
//  - tempo de simulação por tick (média e pior caso);
//  - tempo de desenho por quadro (renderer.draw + minimapa), com a câmera sobre o combate.
// Os números dependem do hardware e do navegador; registre-os junto com a máquina usada.

import { createGame, addEntity, makeUnit } from '../src/core/state.js';
import { step } from '../src/core/sim.js';
import { updateFog } from '../src/core/systems.js';
import { enqueue } from '../src/core/sim.js';

export async function bench(app, n = 200, ticks = 600) {
  const g = createGame(app.data, 'lagash_umma', { seed: 2450 });
  for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = 'none';
  for (let p = 1; p <= 2; p++) g.s.players[p].explored.fill(1);
  const ids = { 1: [], 2: [] };
  for (let k = 0; k < n; k++) {
    const pid = (k % 2) + 1;
    const x = pid === 1 ? 44 + (k % 10) * 0.6 : 27 + (k % 10) * 0.6;
    const y = 30 + Math.floor(k / 20) * 0.9;
    const u = addEntity(g, makeUnit(g, 'spearman', pid, x, y));
    ids[pid].push(u.id);
  }
  updateFog(g);
  enqueue(g, { type: 'attackMove', player: 1, unitIds: ids[1], x: 28, y: 36 });
  enqueue(g, { type: 'attackMove', player: 2, unitIds: ids[2], x: 44, y: 36 });

  const simTimes = [];
  for (let i = 0; i < ticks; i++) {
    const t0 = performance.now();
    step(g);
    simTimes.push(performance.now() - t0);
    g.events.length = 0;
  }

  // desenho: usa o renderizador real com a câmera sobre o centro do mapa
  const prevG = app.g;
  app.g = g;
  app.renderer.cam.centerOn(36, 36);
  const drawTimes = [];
  for (let i = 0; i < 60; i++) {
    step(g); g.events.length = 0;
    const t0 = performance.now();
    app.renderer.draw(g, { ...app.view(), revealAll: false });
    app.minimap.draw(g, 1, app.renderer.cam, false);
    drawTimes.push(performance.now() - t0);
  }
  app.g = prevG;
  let units = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit') units++;
  const stat = (a) => ({ avg: +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(2), p95: +a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(2), max: +Math.max(...a).toFixed(2) });
  return {
    unitsAtStart: n, unitsAtEnd: units, ticks,
    simMsPerTick: stat(simTimes), drawMsPerFrame: stat(drawTimes),
    viewport: `${innerWidth}×${innerHeight} @${devicePixelRatio}x`, cores: navigator.hardwareConcurrency, ua: navigator.userAgent,
  };
}

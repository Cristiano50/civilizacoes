// Carga da simulação, sem desenho. Roda no Node (tools/run-load.mjs) ou no
// navegador (tests/carga.html). Não entra na suíte de regressão: o tempo depende
// da máquina. Com g.loadProfile o núcleo só conta tempo; o estado não muda.

import { createGame, addEntity, makeUnit, removeEntity } from '../src/core/state.js';
import { step } from '../src/core/sim.js';
import { updateFog } from '../src/core/systems.js';
import { enqueue } from '../src/core/sim.js';
import { isPassable } from '../src/core/pathfinding.js';
import '../src/ai/ai.js';

const BUDGET = {
  // Um tick cabe no quadro de 60 FPS junto com um desenho curto.
  frame60: 16.7,
  // 1× emite 10 ticks/s. Acima disso a partida atrasa mesmo sem desenhar.
  realtime1x: 100,
  // 3× emite 30 ticks/s.
  realtime3x: 33.3,
  // Folga combinada com o desenho no quadro que também simula.
  simComfort: 8,
};

export function emptyProfile() {
  return { phases: {}, paths: 0, scans: 0 };
}

function stat(samples) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const avg = samples.reduce((sum, v) => sum + v, 0) / samples.length;
  return {
    n: samples.length,
    avg: +avg.toFixed(3),
    p50: +at(0.5).toFixed(3),
    p95: +at(0.95).toFixed(3),
    max: +Math.max(...samples).toFixed(3),
  };
}

function verdict(sim) {
  if (sim.avg > BUDGET.realtime1x) return 'atrasa em 1×';
  if (sim.p95 > BUDGET.realtime3x) return 'trava em 3×';
  if (sim.p95 > BUDGET.frame60) return 'quebra 60 FPS no quadro do tick';
  if (sim.p95 > BUDGET.simComfort) return 'apertado: pouco resto para desenhar';
  return 'simulação folgada';
}

function countUnits(g) {
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && !e.dead && !e.aboard) n++;
  return n;
}

function clearUnits(g) {
  for (const e of [...g.s.entities.values()]) if (e.kind === 'unit') removeEntity(g, e);
}

function feed(g) {
  for (const p of g.s.players) if (p) p.resources.food = 500000;
}

function silence(g) {
  for (let i = 1; i < g.s.players.length; i++) {
    const p = g.s.players[i];
    if (p && !p.neutral) p.controller = 'none';
  }
}

function asAi(g) {
  for (let i = 1; i < g.s.players.length; i++) {
    const p = g.s.players[i];
    if (p && !p.neutral) p.controller = 'ai';
  }
}

// Grade compacta em terra livre. spacing < 0,9 força a separação (folga 0,45).
function blob(g, type, owner, n, cx, cy, spacing) {
  const map = g.s.map;
  const ids = [];
  const spanTiles = Math.ceil(Math.sqrt(n)) + 8;
  for (let row = -spanTiles; ids.length < n && row <= spanTiles; row++) {
    for (let col = -spanTiles; ids.length < n && col <= spanTiles; col++) {
      const x = cx + col * spacing;
      const y = cy + row * spacing;
      if (!isPassable(map, Math.floor(x), Math.floor(y), owner)) continue;
      ids.push(addEntity(g, makeUnit(g, type, owner, x, y)).id);
    }
  }
  if (ids.length < n) throw new Error(`couberam ${ids.length} de ${n} (${type}) em ${cx.toFixed(0)},${cy.toFixed(0)}`);
  return ids;
}

function clearing(map, tiles) {
  const side = Math.max(6, Math.ceil(Math.sqrt(tiles)) + 2);
  let best = null;
  let bestCount = -1;
  for (let y = 1; y < map.h - side; y += 2) {
    for (let x = 1; x < map.w - side; x += 2) {
      let count = 0;
      for (let dy = 0; dy < side && count + (side - dy) * side > bestCount; dy++) {
        for (let dx = 0; dx < side; dx++) if (isPassable(map, x + dx, y + dy)) count++;
      }
      if (count > bestCount) {
        bestCount = count;
        best = { x: x + side / 2, y: y + side / 2, count };
      }
    }
  }
  if (!best || best.count < Math.min(tiles, 16)) throw new Error('clareira insuficiente');
  return best;
}

function setupCombat(g, n, spacing, immortal) {
  silence(g);
  clearUnits(g);
  feed(g);
  const half = Math.floor(n / 2);
  const spot = clearing(g.s.map, n);
  const left = blob(g, 'spearman', 1, half, spot.x - 6, spot.y, spacing);
  const right = blob(g, 'spearman', 2, n - half, spot.x + 6, spot.y, spacing);
  if (immortal) {
    for (const id of [...left, ...right]) g.s.entities.get(id).hp = 1e7;
  }
  for (const p of g.s.players) if (p) p.explored.fill(1);
  updateFog(g);
  enqueue(g, { type: 'attackMove', player: 1, unitIds: left, x: spot.x + 4, y: spot.y });
  enqueue(g, { type: 'attackMove', player: 2, unitIds: right, x: spot.x - 4, y: spot.y });
}

function setupEconomy(g, n) {
  silence(g);
  clearUnits(g);
  feed(g);
  let node = null;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'node' && g.data.nodes[e.type].resource === 'wood') { node = e; break; }
  }
  if (!node) throw new Error('sem nó de madeira');
  const ids = blob(g, 'worker', 1, n, node.x + 3, node.y, 0.85);
  for (const p of g.s.players) if (p) p.explored.fill(1);
  updateFog(g);
  enqueue(g, { type: 'gather', player: 1, unitIds: ids, targetId: node.id });
}

export function scenarios() {
  const combat = (n, immortal = true) => ({
    id: immortal ? `combate-${n}` : `batalha-${n}`,
    kind: immortal ? 'combate' : 'batalha',
    scenario: 'lagash_umma',
    units: n,
    // 1 tick aplica a ordem. O resto entra na amostra, inclusive o primeiro caminho.
    warmup: 1,
    ticks: 160,
    setup: (g) => setupCombat(g, n, 0.62, immortal),
  });
  return [
    combat(80),
    combat(160),
    combat(240),
    combat(360),
    combat(480),
    combat(720),
    combat(240, false),
    {
      id: 'economia-240',
      kind: 'economia',
      scenario: 'lagash_umma',
      units: 240,
      warmup: 1,
      ticks: 160,
      setup: (g) => setupEconomy(g, 240),
    },
    {
      id: 'ia-2-cidades',
      kind: 'ia',
      scenario: 'lagash_umma',
      warmup: 1,
      ticks: 300,
      setup: (g) => { asAi(g); feed(g); },
    },
    {
      id: 'ia-10-cidades',
      kind: 'ia',
      scenario: 'free_10',
      warmup: 1,
      ticks: 600,
      setup: (g) => { asAi(g); feed(g); },
    },
  ];
}

export function runScenario(data, spec) {
  const g = createGame(data, spec.scenario, { seed: 2450, difficulty: 'normal' });
  spec.setup(g);
  g.loadProfile = emptyProfile();
  for (let i = 0; i < spec.warmup; i++) {
    step(g);
    g.events.length = 0;
    if (g.s.winner) break;
  }
  g.loadProfile = emptyProfile();
  const samples = [];
  const started = countUnits(g);
  for (let i = 0; i < spec.ticks && !g.s.winner; i++) {
    const t0 = performance.now();
    step(g);
    samples.push(performance.now() - t0);
    g.events.length = 0;
  }
  const measured = samples.length;
  const cadence = { fog: 5, periodic: 10, ai: 10 };
  const phases = {};
  const perCall = {};
  for (const [name, ms] of Object.entries(g.loadProfile.phases)) {
    phases[name] = +(ms / measured).toFixed(3);
    const every = cadence[name] || 1;
    perCall[name] = +(ms / Math.max(1, Math.ceil(measured / every))).toFixed(3);
  }
  const sim = stat(samples);
  return {
    id: spec.id,
    kind: spec.kind,
    scenario: spec.scenario,
    map: `${g.s.map.w}×${g.s.map.h}`,
    unitsAtStart: started,
    unitsAtEnd: countUnits(g),
    winner: g.s.winner,
    ticks: measured,
    sim,
    verdict: verdict(sim),
    phaseAvgMs: phases,
    phasePerCallMs: perCall,
    pathsPerTick: +(g.loadProfile.paths / measured).toFixed(2),
    scansPerTick: +(g.loadProfile.scans / measured).toFixed(1),
    bumpsPerTick: +((g.loadProfile.bumps || 0) / measured).toFixed(1),
  };
}

export function runAll(data, list = scenarios(), onEach) {
  const results = [];
  for (const spec of list) {
    const row = runScenario(data, spec);
    results.push(row);
    if (onEach) onEach(row);
  }
  return results;
}

export { BUDGET };

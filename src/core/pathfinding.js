// A* em grade com 8 direções, sem cortar quinas de obstáculos.
// O custo de cada passo considera o terreno (vau e pântano são mais lentos).

import { TERRAIN, TERRAIN_SPEED } from './constants.js';

let cache = null;

function buffers(n) {
  if (!cache || cache.n !== n) {
    cache = {
      n,
      g: new Float32Array(n),
      came: new Int32Array(n),
      stamp: new Uint32Array(n),
      closed: new Uint32Array(n),
      heap: new Int32Array(n * 8),
      heapF: new Float32Array(n * 8),
      gen: 0,
    };
  }
  cache.gen++;
  return cache;
}

// Água não se pisa; na cheia (world.flood, core/seasons.js) os vaus também ficam fechados. A crista de rocha do
// relevo (rodada 31) também não: o caminho passa pelos passos.
// Um portão (world.gate[i] = dono) só deixa passar as unidades do dono: para os outros é muralha.
// Um engenho encostado (world.scale[i] = dono; core/systems.js, updateScale) abre o tramo só para quem sobe (climb).
export function isPassable(world, x, y, pid = 0, climb = false) {
  if (x < 0 || y < 0 || x >= world.w || y >= world.h) return false;
  const i = y * world.w + x;
  const t = world.terrain[i];
  if (climb === 'naval') return (t === TERRAIN.WATER || (world.shallow && t === TERRAIN.FORD)) && world.occ[i] === 0;   // navios (core/navy.js) só navegam na água; na partida com eras (rodada 35), também pelos vaus dos rios e do lago
  if (t === TERRAIN.WATER || t === TERRAIN.ROCK || (world.flood && t === TERRAIN.FORD)) return false;
  if (world.occ[i] === 0) return true;
  if (pid <= 0) return false;
  return (!!world.gate && world.gate[i] === pid) || (climb && !!world.scale && world.scale[i] === pid);
}

const SQRT2 = Math.SQRT2;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// goal: { x0, y0, x1, y1, touch } — retângulo inclusivo em tiles.
// touch=true: basta chegar a um tile adjacente ao retângulo (ou dentro dele).
export function findPath(world, sx, sy, goal, maxNodes = 9000, pid = 0, climb = false) {
  const { w, h } = world;
  const n = w * h;
  if (maxNodes >= 9000) maxNodes = Math.max(maxNodes, Math.round(n * 0.75));   // mapas grandes do modo livre: a busca alcança três quartos do mapa (até 109 × 109, nada muda)
  const b = buffers(n);
  const gen = b.gen;
  const pad = goal.touch ? 1 : 0;
  const gx0 = goal.x0 - pad, gy0 = goal.y0 - pad, gx1 = goal.x1 + pad, gy1 = goal.y1 + pad;
  const heur = (x, y) => {
    const dx = x < gx0 ? gx0 - x : x > gx1 ? x - gx1 : 0;
    const dy = y < gy0 ? gy0 - y : y > gy1 ? y - gy1 : 0;
    return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
  };
  const isGoal = (x, y) => x >= gx0 && x <= gx1 && y >= gy0 && y <= gy1;

  sx = Math.max(0, Math.min(w - 1, sx));
  sy = Math.max(0, Math.min(h - 1, sy));
  const start = sy * w + sx;
  if (isGoal(sx, sy)) return [];

  let size = 0;
  const push = (node, f) => {
    let i = size++;
    b.heap[i] = node; b.heapF[i] = f;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (b.heapF[p] <= b.heapF[i]) break;
      [b.heap[p], b.heap[i]] = [b.heap[i], b.heap[p]];
      [b.heapF[p], b.heapF[i]] = [b.heapF[i], b.heapF[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = b.heap[0];
    size--;
    if (size > 0) {
      b.heap[0] = b.heap[size]; b.heapF[0] = b.heapF[size];
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < size && b.heapF[l] < b.heapF[m]) m = l;
        if (r < size && b.heapF[r] < b.heapF[m]) m = r;
        if (m === i) break;
        [b.heap[m], b.heap[i]] = [b.heap[i], b.heap[m]];
        [b.heapF[m], b.heapF[i]] = [b.heapF[i], b.heapF[m]];
        i = m;
      }
    }
    return top;
  };

  b.stamp[start] = gen; b.g[start] = 0; b.came[start] = -1;
  push(start, heur(sx, sy));
  let best = start, bestH = heur(sx, sy);
  let expanded = 0;
  let found = -1;

  while (size > 0 && expanded < maxNodes) {
    const cur = pop();
    if (b.closed[cur] === gen) continue;
    b.closed[cur] = gen;
    expanded++;
    const cx = cur % w, cy = (cur - cx) / w;
    if (isGoal(cx, cy) && cur !== start) { found = cur; break; }
    const hc = heur(cx, cy);
    if (hc < bestH) { bestH = hc; best = cur; }
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (!isPassable(world, nx, ny, pid, climb)) continue;
      if (d >= 4 && (!isPassable(world, cx + DIRS[d][0], cy, pid, climb) || !isPassable(world, cx, cy + DIRS[d][1], pid, climb))) continue;
      const ni = ny * w + nx;
      if (b.closed[ni] === gen) continue;
      const up = climb && world.scale && world.occ[ni] !== 0 && world.scale[ni] === pid ? world.climb[ni] / 100 : 1;   // subir custa tempo: o engenho só vale se encurtar o caminho
      const step = (d >= 4 ? SQRT2 : 1) / ((TERRAIN_SPEED[world.terrain[ni]] || 1) * up);
      const ng = b.g[cur] + step;
      if (b.stamp[ni] !== gen || ng < b.g[ni]) {
        b.stamp[ni] = gen; b.g[ni] = ng; b.came[ni] = cur;
        push(ni, ng + heur(nx, ny));
      }
    }
  }

  const end = found >= 0 ? found : best;
  if (end === start) return found >= 0 ? [] : null;
  const path = [];
  for (let c = end; c !== start && c !== -1; c = b.came[c]) path.push(c);
  path.reverse();
  const pts = path.map((i) => ({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 }));
  pts.partial = found < 0;
  return pts;
}

// O maior corpo d'água do mapa: o mar, e não um canal ou um trecho de rio cortado por um vau.
export function mainWater(m) {
  const seen = new Int32Array(m.w * m.h).fill(-1);
  let best = -1, bestN = 0, n = 0;
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] >= 0 || m.terrain[i] !== TERRAIN.WATER) continue;
    const q = [i]; seen[i] = n;
    for (let head = 0; head < q.length; head++) {
      const x = q[head] % m.w, y = (q[head] - x) / m.w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
        const j = ny * m.w + nx;
        if (seen[j] < 0 && m.terrain[j] === TERRAIN.WATER) { seen[j] = n; q.push(j); }
      }
    }
    if (q.length > bestN) { bestN = q.length; best = n; }
    n++;
  }
  return (i) => seen[i] === best;
}

// Tile livre mais próximo (busca em anéis); usado para desalojar unidades. No anel, fica com o
// mais perto de (x, y) e desempata pelo mais perto do centro do mapa: o resultado é o mesmo nas
// duas metades do mapa (rotação de 180°), o que a ordem de varredura não garantia.
export function nearestFreeTile(world, x, y, maxR = 12, pid = 0, climb = false) {
  const cx = world.w / 2, cy = world.h / 2;
  for (let r = 0; r <= maxR; r++) {
    let best = null, bestD = Infinity, bestM = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r || !isPassable(world, x + dx, y + dy, pid, climb)) continue;
        const d = dx * dx + dy * dy, m = Math.hypot(x + dx + 0.5 - cx, y + dy + 0.5 - cy);
        if (d < bestD || (d === bestD && m < bestM)) { best = { x: x + dx, y: y + dy }; bestD = d; bestM = m; }
      }
    }
    if (best) return best;
  }
  return null;
}

// Tiles de um traçado reto entre dois tiles (Bresenham, 8-conexo). Uma muralha assim não deixa
// brecha diagonal: o A* não corta quinas entre dois tiles bloqueados.
export function lineTiles(x0, y0, x1, y1) {
  const out = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    out.push({ x, y });
    if (x === x1 && y === y1) return out;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

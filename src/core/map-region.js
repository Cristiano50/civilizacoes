// Mapa de região (capítulo 2): uma planície com vários rios, o mar e várias cidades, sem a
// simetria do duelo entre duas cidades vizinhas. Os dados de data/scenarios.json trazem a forma
// (rios como polilinhas, profundidade do mar, pântanos), a semente só desloca as curvas e os
// recursos. É um modelo esquemático: a posição das cidades é a relativa, não a real (a própria
// Agade nunca foi localizada; ficha "Agade, a cidade que ninguém encontrou").
//
// O alto do mapa é o noroeste da Mesopotâmia e o canto de baixo é o Golfo: na projeção isométrica,
// a diagonal principal do mapa (de 0,0 até n,n) é a linha que vai das cidades do norte até o mar.

import { TERRAIN } from './constants.js';
import { createRng, nextFloat, nextInt, range } from './rng.js';
import { waterDistance } from './map.js';

// Pontos ao longo da polilinha, a cada `step` tiles.
function sampleLine(points, step = 0.3) {
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
  }
  out.push(points[points.length - 1]);
  return out;
}

export function generateRegionMap(t, seed) {
  const n = t.size, w = n, h = n;
  const rng = createRng(seed);
  const terrain = new Uint8Array(w * h);
  const idx = (x, y) => y * w + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const stamp = (cx, cy, r, fn) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (inside(x, y) && Math.hypot(x - cx, y - cy) <= r) fn(idx(x, y), x, y);
      }
    }
  };

  // Rios: cada ponto interno se desloca um pouco com a semente; a ordem das chamadas ao gerador
  // é fixa, então a mesma semente desenha o mesmo mapa.
  const rivers = (t.rivers || []).map((r) => {
    const pts = r.points.map(([x, y], i) => (i === 0 || i === r.points.length - 1 ? { x, y } : { x: x + range(rng, -r.jitter, r.jitter), y: y + range(rng, -r.jitter, r.jitter) }));
    return { ...r, samples: sampleLine(pts) };
  });
  const riverTile = new Uint8Array(w * h);   // o que é rio (Japão: a ilha com `keepRivers` não o cobre)
  for (const r of rivers) for (const p of r.samples) stamp(p.x, p.y, r.halfWidth, (i) => { terrain[i] = TERRAIN.WATER; riverTile[i] = 1; });

  // O mar: o canto de baixo, com a costa ondulada (a água do Golfo chegava mais ao norte que hoje).
  const sea = t.sea;
  if (sea) {
    const phase = range(rng, 0, 6.28);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x + y + sea.wobble * Math.sin((x - y) * 0.2 + phase) >= 2 * (n - 1) - sea.depth) terrain[idx(x, y)] = TERRAIN.WATER;
    }
  }

  // Vaus: trechos do rio que dão pé. Vêm depois do mar para que nenhum feche a saída do rio.
  for (const r of rivers) {
    for (const f of r.fords) {
      const p = r.samples[Math.round(f * (r.samples.length - 1))];
      stamp(p.x, p.y, r.halfWidth + 1.3, (i) => { if (terrain[i] === TERRAIN.WATER) terrain[i] = TERRAIN.FORD; });
    }
  }

  const starts = t.starts.map(([x, y]) => ({ x, y }));
  const cities = t.cities || [];

  // Canais curtos do rio até perto de cada capital: a cidade fica à beira da água que a sustenta.
  const allSamples = rivers.flatMap((r) => r.samples);
  for (const s of t.noStartCanal ? [] : starts) {   // capítulo 5: sem canal até a sede (a água do mapa é o canal de verdade)
    let best = null, bestD = Infinity;
    for (const p of allSamples) { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < bestD) { bestD = d; best = p; } }
    if (!best || bestD <= 5) continue;
    const steps = Math.ceil(bestD * 3);
    for (let k = 0; k <= steps; k++) {
      const x = best.x + (s.x - best.x) * k / steps, y = best.y + (s.y - best.y) * k / steps;
      if (Math.hypot(x - s.x, y - s.y) < 4.5) break;
      const i = idx(Math.round(x), Math.round(y));
      if (terrain[i] === TERRAIN.PLAIN) terrain[i] = TERRAIN.WATER;
    }
  }

  // Terra firme garantida em volta das capitais e das cidades, por mais que a semente mova o rio.
  for (const s of starts) stamp(s.x, s.y, 4, (i) => { terrain[i] = TERRAIN.PLAIN; });
  for (const c of cities) stamp(c.x, c.y, 4.5, (i) => { terrain[i] = TERRAIN.PLAIN; });

  // Ilhas (capítulo 4): um canal em volta separa a cidade da terra; `fords` são ângulos, em graus, com
  // trechos que dão pé. O canal encontra o mar e continua navegável; sem `islands`, nenhuma chamada a mais
  // ao gerador, e os mapas dos outros capítulos não mudam.
  // Sem `city`, a ilha é só um disco de terra em `x`, `y` (Japão: Tanegashima é comprida, feita de dois);
  // `channel: 0` não cava canal (a ilha já está no mar).
  for (const isl of t.islands || []) {
    const c = isl.city ? cities.find((k) => k.id === isl.city) : { x: isl.x, y: isl.y }, phase = range(rng, 0, 6.28);
    const shore = (a) => Math.sin(3 * a + phase) * 0.45 + Math.sin(7 * a + phase * 2) * 0.25;   // margem irregular
    stamp(c.x, c.y, isl.r + isl.channel + 1.2, (i, x, y) => {
      const d = Math.hypot(x - c.x, y - c.y) + shore(Math.atan2(y - c.y, x - c.x));
      if (d <= isl.r) { if (!(isl.keepRivers && riverTile[i])) terrain[i] = TERRAIN.PLAIN; }
      else if (d <= isl.r + isl.channel) terrain[i] = TERRAIN.WATER;
    });
    for (const deg of isl.fords || []) {
      const a = (deg * Math.PI) / 180;
      for (let k = isl.r - 1; k <= isl.r + isl.channel + 1.5; k += 0.3) {
        stamp(c.x + Math.cos(a) * k, c.y + Math.sin(a) * k, 1.1, (i) => { if (terrain[i] === TERRAIN.WATER) terrain[i] = TERRAIN.FORD; });
      }
    }
  }

  // Pântanos: manchas perto da foz e onde o cenário pedir.
  let dist = waterDistance(terrain, w, h);
  const keepClear = (x, y) => starts.some((s) => Math.hypot(s.x - x, s.y - y) <= 8) || cities.some((c) => Math.hypot(c.x - x, c.y - y) <= 7);
  for (const b of t.marsh || []) {
    let mx = b.x, my = b.y;
    for (let k = 0; k < b.steps; k++) {
      stamp(mx, my, 1.2, (i, x, y) => { if (terrain[i] === TERRAIN.PLAIN && !keepClear(x, y)) terrain[i] = TERRAIN.MARSH; });
      mx = Math.max(1, Math.min(w - 2, mx + nextInt(rng, 3) - 1));
      my = Math.max(1, Math.min(h - 2, my + nextInt(rng, 3) - 1));
    }
  }

  // Estepe longe da água.
  dist = waterDistance(terrain, w, h);
  for (let i = 0; i < w * h; i++) if (terrain[i] === TERRAIN.PLAIN && dist[i] > (t.steppeAt ?? 12)) terrain[i] = TERRAIN.STEPPE;

  // Deserto (capítulo 3): ao norte do primeiro rio, longe da água, a estepe vira areia. "Norte" é o
  // alto da tela: para cada coluna (x − y), a menor soma x + y do rio; acima dela e longe da água é deserto.
  if (t.desert) {
    const riverTop = new Map();
    for (const p of rivers[0].samples) { const u = Math.round(p.x - p.y), v = p.x + p.y; if (!riverTop.has(u) || v < riverTop.get(u)) riverTop.set(u, v); }
    const cols = [...riverTop.keys()].sort((a, b) => a - b);
    const topAt = (u) => {
      let best = cols[0];
      for (const c of cols) if (Math.abs(c - u) < Math.abs(best - u)) best = c;
      return riverTop.get(best);
    };
    const phase2 = range(rng, 0, 6.28);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = idx(x, y);
      if ((terrain[i] !== TERRAIN.STEPPE && terrain[i] !== TERRAIN.PLAIN) || keepClear(x, y)) continue;
      const wob = t.desert.wobble * Math.sin((x - y) * 0.31 + phase2) + t.desert.wobble * 0.5 * Math.sin((x + y) * 0.53 + phase2 * 2);
      if (x + y < topAt(x - y) && dist[i] + wob > t.desert.margin) terrain[i] = TERRAIN.DESERT;
    }
  }

  // Recursos: os mesmos conjuntos para as duas capitais, um punhado em volta de cada cidade e
  // bosques ribeirinhos. Nenhum nasce onde vão ficar o complexo, as cidades ou as primeiras obras.
  const nodes = [];
  const occupied = new Uint8Array(w * h);
  const free = (x, y) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && terrain[idx(x, y)] !== TERRAIN.WATER && terrain[idx(x, y)] !== TERRAIN.FORD && terrain[idx(x, y)] !== TERRAIN.DESERT && !occupied[idx(x, y)];
  // Árvores do cenário: sem a lista, 'tree' (e nenhuma chamada a mais ao gerador: os mapas do capítulo 2 não mudam).
  const tree = () => (t.trees ? t.trees[nextInt(rng, t.trees.length)] : 'tree');
  const reserved = (x, y) => starts.some((s) => Math.abs(s.x - x) <= 3 && Math.abs(s.y - y) <= 3) || cities.some((c) => Math.abs(c.x - x) <= 3 && Math.abs(c.y - y) <= 3);
  const place = (type, x, y) => {
    if (!free(x, y) || reserved(x, y)) return false;
    occupied[idx(x, y)] = 1;
    nodes.push({ type, x, y });
    return true;
  };
  const cluster = (type, cx, cy, count, spread) => {
    let placed = 0;
    for (let tries = 0; tries < count * 8 && placed < count; tries++) {
      if (place(type, Math.round(cx + range(rng, -spread, spread)), Math.round(cy + range(rng, -spread, spread)))) placed++;
    }
  };
  for (const s of starts) {
    const o = s.y > h / 2 ? -1 : 1;   // a segunda cidade usa as mesmas distâncias, do lado oposto
    cluster('palm', s.x - 5 * o, s.y + 1 * o, 6, 1.6);
    cluster(tree(), s.x + 6 * o, s.y - 4 * o, 14, 2.4);
    cluster(tree(), s.x + 3 * o, s.y + 7 * o, 10, 2.0);
    cluster('clay', s.x - 1 * o, s.y - 7 * o, 5, 1.4);
    cluster('clay', s.x + 7 * o, s.y + 4 * o, 4, 1.2);
    cluster(tree(), s.x - 9 * o, s.y + 8 * o, 10, 2.0);
  }
  for (const c of cities) {
    const a = range(rng, 0, 6.28);
    cluster('palm', c.x + Math.cos(a) * 7, c.y + Math.sin(a) * 7, 4, 1.4);
    cluster(tree(), c.x + Math.cos(a + 2.1) * 8, c.y + Math.sin(a + 2.1) * 8, 6, 1.8);
    cluster('clay', c.x + Math.cos(a + 4.2) * 7, c.y + Math.sin(a + 4.2) * 7, 3, 1.2);
  }
  for (let k = 0; k < (t.woods ?? 12); k++) {
    const p = allSamples[nextInt(rng, allSamples.length)];
    if (!p) break;
    const side = nextFloat(rng) < 0.5 ? -4 : 4;
    cluster(tree(), p.x + side, p.y - side * 0.6, 6 + nextInt(rng, 5), 1.8);
  }

  // Jazidas do cenário (capítulo 5: o carvão): montes de um tipo em volta de um ponto. Sem a lista, nenhuma
  // chamada a mais ao gerador, e os mapas dos outros capítulos não mudam.
  for (const dp of t.deposits || []) cluster(dp.type, dp.x, dp.y, dp.count, dp.spread ?? 1.6);

  const labels = (t.labels || []).map((l) => ({ ...l }));
  for (const c of cities) labels.push({ key: 'city.' + c.id, x: c.x + 2, y: c.y + 2, kind: 'city' });   // embaixo da quina da frente da muralha
  return { w, h, terrain, dist: waterDistance(terrain, w, h), starts, nodes, labels };
}

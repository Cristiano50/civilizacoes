// Mapa em anel (rodada 33; Parte 2 do multijogador, docs/MULTIJOGADOR.md): de 3 a 10 cidades.
//
// A planície é um disco cercado de montes (TERRAIN.ROCK): fora dele ninguém pisa nem constrói. No meio, um lago com uma
// ilha, a planície disputada (Gu'edena), com um vau raso de cada setor até ela. Do lago saem até os montes N rios em
// raios, um entre cada duas cidades, com vaus: são as divisas, como o rio do mapa de duas e os dois rios do de quatro.
// As cidades ficam num anel, em ângulos iguais: a primeira embaixo à direita, como nos outros mapas, e as seguintes em
// volta, no sentido dos ponteiros do relógio na tela. Cada cidade tem um canal do rio da esquerda até perto dela.
//
// Num tabuleiro quadrado só a meia-volta e o quarto de volta são simetrias exatas. Aqui cada setor é o primeiro girado
// de 360°/N: as formas (rios, lago, canal, pântanos, crista, colinas) são definidas em coordenadas contínuas e
// desenhadas de novo em cada setor, e cada recurso é posto em todos os setores de uma vez, ou em nenhum. As contagens
// saem iguais; formas e distâncias, iguais a menos do arredondamento para o tile, o que os testes conferem
// (tests/core.test.js, "Mapa em anel").
//
// A borda do mapa para o barco e a caravana (core/trade.js) é a orla do disco, map.rim: todas as cidades ficam à mesma
// distância dela. Num quadrado, a cidade voltada para um canto ficaria quase duas vezes mais longe da borda que a
// voltada para o meio de um lado.
//
// Quadro de cada setor: a para fora, na direção da cidade (a cidade fica em a = rs, b = 0); b de lado, para o setor
// seguinte. O rio da esquerda do setor fica em b < 0, o da direita em b > 0.

import { TERRAIN } from './constants.js';
import { createRng, nextFloat, nextInt, range } from './rng.js';
import { waterDistance } from './map.js';

// Geometria comum ao gerador, aos testes e à interface: centro, raio da orla, ilha e lago.
export function ringGeometry(n) {
  const c = (n - 1) / 2, R = n / 2 - 2;
  const ri = Math.max(4, Math.round(n * 0.05)), ro = ri + Math.max(4, Math.round(n * 0.045));
  return { c, R, ri, ro };
}

const FIRM = [TERRAIN.PLAIN, TERRAIN.STEPPE, TERRAIN.DESERT];
const LAND = [TERRAIN.PLAIN, TERRAIN.STEPPE, TERRAIN.MARSH, TERRAIN.DESERT];

export function generateMapRing(template, seed) {
  const N = template.players, n = template.size, w = n, h = n;
  const rng = createRng(seed);
  const terrain = new Uint8Array(w * h);
  const idx = (x, y) => y * w + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const { c, R, ri, ro } = ringGeometry(n);
  const half = Math.PI / N, step = 2 * half, tanH = Math.tan(half);
  const rs = (template.startAt || 0.64) * R;            // raio do anel das cidades
  const area = Math.PI * R * R / N / 2592;               // área de um setor, em metades do mapa de 72 com duas cidades
  const U = [], V = [];
  for (let k = 0; k < N; k++) { const f = Math.PI / 4 + k * step; U.push([Math.cos(f), Math.sin(f)]); V.push([-Math.sin(f), Math.cos(f)]); }
  const toMap = (k, a, b) => [c + a * U[k][0] + b * V[k][0], c + a * U[k][1] + b * V[k][1]];
  const tileOf = (k, a, b) => { const [x, y] = toMap(k, a, b); return [Math.round(x), Math.round(y)]; };
  const tile0 = (a, b) => { const [x, y] = tileOf(0, a, b); return inside(x, y) ? idx(x, y) : -1; };   // o tile do primeiro setor
  const radius = (x, y) => Math.hypot(x - c, y - c);
  const starts = []; for (let k = 0; k < N; k++) { const [x, y] = tileOf(k, rs, 0); starts.push({ x, y }); }

  // A orla: fora do disco, montes.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (radius(x, y) > R) terrain[idx(x, y)] = TERRAIN.ROCK;

  // Os rios dos raios. O meandro é o mesmo em todos (os rios são cópias giradas): sai reto do lago, cresce em 12 tiles e
  // fica sempre a mais de 10 tiles da cidade; os vaus ficam nas mesmas frações do comprimento.
  const rv = template.river, L = R - ro, gap = rs * Math.sin(half);
  const A = Math.max(0, Math.min(0.2 * gap * (rv.amp / 8), gap - 10));
  const fq = (2 * Math.PI * 1.6 / L) * (rv.freq / 0.15);
  const h2 = range(rng, 0.2, 0.5), k2 = range(rng, 1.8, 2.8), ph = nextFloat(rng) * 2 * Math.PI;
  const off = (t) => Math.min(1, Math.max(0, (t - ro) / 12)) * (A * Math.sin(fq * (t - ro) + ph) + A * h2 * Math.sin(fq * k2 * (t - ro)));
  const fords = (L >= 60 ? [...new Set([0.15, ...rv.fords, 0.85])].sort((p, q) => p - q) : rv.fords).map((f) => ro + f * L);
  const hw = rv.halfWidth;
  const spokes = []; for (let j = 0; j < N; j++) { const b = Math.PI / 4 + j * step + half; spokes.push([Math.cos(b), Math.sin(b)]); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy);
    if (d > R + 0.5 || d < ro - 1) continue;
    for (const [ux, uy] of spokes) {
      const t = dx * ux + dy * uy;
      if (t < ro - 1) continue;
      const s = dy * ux - dx * uy;   // de lado, para o setor seguinte
      if (Math.abs(s) > A + hw + 1 || Math.abs(s - off(t)) > hw) continue;
      terrain[idx(x, y)] = fords.some((tf) => Math.abs(t - tf) <= 1.5) ? TERRAIN.FORD : TERRAIN.WATER;
    }
  }
  // Os dois rios do primeiro setor no quadro dele: ponto do rio no raio t e o lado de dentro do setor, visto de cada um.
  const eL = [Math.cos(half), -Math.sin(half)], vL = [Math.sin(half), Math.cos(half)];
  const eR = [Math.cos(half), Math.sin(half)], vR = [-Math.sin(half), Math.cos(half)];
  const riverPt = (side, t, inward = 0) => side < 0
    ? { a: t * eL[0] + (off(t) + inward) * vL[0], b: t * eL[1] + (off(t) + inward) * vL[1] }
    : { a: t * eR[0] + (off(t) - inward) * vR[0], b: t * eR[1] + (off(t) - inward) * vR[1] };

  // O lago e a ilha; de cada setor, um vau raso até a ilha, no raio da cidade.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = radius(x, y), i = idx(x, y);
    if (d <= ri) terrain[i] = TERRAIN.PLAIN;
    else if (d <= ro) terrain[i] = TERRAIN.WATER;
  }
  const box = Math.ceil(ro + 2);
  for (let k = 0; k < N; k++) for (let y = Math.floor(c - box); y <= Math.ceil(c + box); y++) for (let x = Math.floor(c - box); x <= Math.ceil(c + box); x++) {
    if (!inside(x, y)) continue;
    const a = (x - c) * U[k][0] + (y - c) * U[k][1], b = (x - c) * V[k][0] + (y - c) * V[k][1];
    if (a >= ri - 1 && a <= ro + 1 && Math.abs(b) <= 1.1 && terrain[idx(x, y)] === TERRAIN.WATER) terrain[idx(x, y)] = TERRAIN.FORD;
  }

  // Desenha uma forma em todos os setores: chama fn para os tiles a até r de cada ponto (a, b), girado para o setor k.
  const each = (pts, r, fn) => {
    for (let k = 0; k < N; k++) for (const p of pts) {
      const [px, py] = toMap(k, p.a, p.b);
      for (let y = Math.floor(py - r); y <= Math.ceil(py + r); y++) for (let x = Math.floor(px - r); x <= Math.ceil(px + r); x++) {
        if (inside(x, y) && Math.hypot(x - px, y - py) <= r) fn(k, x, y);
      }
    }
  };
  // Pontos de uma linha quebrada a cada meio tile.
  const dense = (poly) => {
    const out = [];
    for (let i = 0; i + 1 < poly.length; i++) {
      const p = poly[i], q = poly[i + 1], m = Math.max(1, Math.ceil(Math.hypot(q.a - p.a, q.b - p.b) / 0.5));
      for (let j = 0; j < m; j++) out.push({ a: p.a + (q.a - p.a) * j / m, b: p.b + (q.b - p.b) * j / m });
    }
    out.push({ ...poly[poly.length - 1] });
    return out;
  };

  // O canal de cada cidade: do rio da esquerda até 4 tiles à frente dela, com dois vaus para não isolar a terra.
  if (template.canals) {
    const r0 = riverPt(-1, rs * Math.cos(half) - 2), end = { a: rs - 4, b: -2.5 };
    const mid = { a: (r0.a + end.a) / 2 + range(rng, -1.5, 1.5), b: (r0.b + end.b) / 2 };
    const pts = dense([r0, mid, end]);
    each(pts, 0.72, (k, x, y) => { const i = idx(x, y); if (LAND.includes(terrain[i]) && radius(x, y) > ro + 1) terrain[i] = TERRAIN.WATER; });
    const thirds = [pts[Math.round((pts.length - 1) / 3)], pts[Math.round(2 * (pts.length - 1) / 3)]];
    each(thirds, 1.6, (k, x, y) => { const i = idx(x, y); if (terrain[i] === TERRAIN.WATER && radius(x, y) > ro + 1) terrain[i] = TERRAIN.FORD; });
  }

  let dist = waterDistance(terrain, w, h);

  // Pântanos: manchas atrás da cidade e junto ao rio da direita, em todos os setores.
  const marsh = Math.max(template.marsh ? 1 : 0, Math.round((template.marsh || 0) * area)), spread = Math.max(2, Math.round(10 * Math.sqrt(area)));
  for (let m = 0; m < marsh; m++) {
    let a, b;
    if (m % 2 === 0) { a = Math.min(R - 5, rs + 4 + nextInt(rng, spread)); b = nextInt(rng, 13) - 6; }
    else { a = ro + 8 + nextInt(rng, Math.max(1, Math.round(rs - ro - 12))); b = Math.max(0, a * tanH - (A + hw + 4) - nextInt(rng, Math.max(1, Math.round(spread / 2)))); }
    const walk = [];
    for (let s = 0; s < 40; s++) { walk.push({ a, b }); a += nextInt(rng, 3) - 1; b += nextInt(rng, 3) - 1; }
    each(walk, 1.5, (k, x, y) => {
      const i = idx(x, y), st = starts[k];
      if (terrain[i] === TERRAIN.PLAIN && Math.hypot(x - st.x, y - st.y) > 7 && radius(x, y) > ro + 2 && radius(x, y) <= R - 1) terrain[i] = TERRAIN.MARSH;
    });
  }

  // Estepe longe da água (na estepe seca, já a seis tiles).
  const steppeAt = template.type === 'steppe' ? 6 : 15;
  for (let i = 0; i < w * h; i++) if (terrain[i] === TERRAIN.PLAIN && dist[i] > steppeAt) terrain[i] = TERRAIN.STEPPE;

  // Relevo (rodada 31, ficha "O alto e o passo"), só quando o cartão pede. A crista corta de través o caminho da cidade ao
  // lago, até 4 tiles da água; um passo no meio (dois, numa crista comprida), um passo junto a cada rio e uma colina do
  // lado de dentro de cada passo; a colina da ilha e os tells. Decidido no primeiro setor e desenhado em todos.
  const rel = template.relief;
  let hill = null, reserve = null, passes = null;
  if (rel) {
    hill = new Uint8Array(w * h); reserve = new Uint8Array(w * h); passes = [];
    const phalf = ((rel.pass || 3) - 1) / 2, hillR = rel.passHill || 1.8;
    const inWedge = (a, b) => a > 0 && Math.abs(Math.atan2(b, a)) < half;
    // A crista pode passar um pouco da divisa do setor: onde o rio faz a curva para o lado do vizinho, ela segue até a
    // água e o passo do rio nasce dos dois lados, e não só onde o meandro vem para dentro.
    const nearWedge = (a, b) => a > 0 && Math.abs(Math.atan2(b, a)) < half * 1.6;
    const okL = (a, b, need) => { const i = tile0(a, b); return i >= 0 && nearWedge(a, b) && Math.hypot(a, b) <= R - 2 && dist[i] >= need && Math.hypot(a - rs, b) > 8; };
    let ar = null;
    for (const df of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12, 0.16]) { const a = (rel.ridgeAt + df) * rs; if (okL(a, 0, 6) && rs - a > 9) { ar = a; break; } }
    const ph1 = nextFloat(rng) * 6.283, ph2 = nextFloat(rng) * 6.283;
    const wob = (t) => Math.max(-1, Math.min(1, Math.round(Math.sin(t * 0.42 + ph1) + 0.5 * Math.sin(t * 1.07 + ph2))));
    const at = (t) => ({ a: ar + wob(t), b: t });
    const steps = [], ends = {};
    if (ar !== null) {
      for (const sg of [1, -1]) {
        for (let t = sg === 1 ? 0 : -0.5; ; t += sg * 0.5) {
          const p = at(t);
          if (!okL(p.a, p.b, 4)) { const i = tile0(p.a, p.b); ends[sg] = { t: t - sg * 0.5, water: i >= 0 && nearWedge(p.a, p.b) && dist[i] < 4 }; break; }
          steps.push({ t, ...p });
        }
      }
    }
    const span = steps.length ? ends[1].t - ends[-1].t : 0;
    const mids = !steps.length ? [] : span >= 28 ? [ends[-1].t + span / 3, ends[-1].t + 2 * span / 3].map((m) => Math.round(m * 2) / 2) : [0];
    const inGap = (t) => mids.some((m) => Math.abs(t - m) <= phalf + 0.01);
    const orig = terrain.slice();
    each(steps.filter((s) => !inGap(s.t)), 0.75, (k, x, y) => {
      const i = idx(x, y), st = starts[k];
      if (LAND.includes(terrain[i]) && dist[i] >= 4 && radius(x, y) <= R - 2 && Math.hypot(x - st.x, y - st.y) > 8) terrain[i] = TERRAIN.ROCK;
    });
    // Os passos do primeiro setor: o do meio; o do rio, no primeiro tile a 2 da água seguindo a crista.
    const pass0 = mids.map((m) => ({ ...at(m), kind: 'mid' }));
    for (const sg of [1, -1]) {
      if (!steps.length || !ends[sg].water) continue;
      let t = ends[sg].t, prev = at(t), found = null;
      for (let i = 0; i < 16 && !found; i++) {
        t += sg * 0.5;
        const p = at(t), j = tile0(p.a, p.b);
        if (j < 0) { found = prev; break; }
        if (dist[j] <= 2) found = dist[j] >= 1 ? p : prev;
        prev = p;
      }
      pass0.push({ ...(found || prev), kind: 'river' });
    }
    // Em cada setor: abre o vão, reserva o passo (nenhum recurso nasce nele) e põe a colina a 3,5 tiles para dentro, ou
    // no chão firme mais perto disso.
    const firm = (x, y) => inside(x, y) && FIRM.includes(terrain[idx(x, y)]);
    for (let k = 0; k < N; k++) for (const p of pass0) {
      const [px, py] = toMap(k, p.a, p.b);
      for (let y = Math.floor(py - 3); y <= Math.ceil(py + 3); y++) for (let x = Math.floor(px - 3); x <= Math.ceil(px + 3); x++) {
        if (!inside(x, y)) continue;
        const d = Math.hypot(x - px, y - py), i = idx(x, y);
        if (d <= phalf + 0.6 && terrain[i] === TERRAIN.ROCK && radius(x, y) <= R) terrain[i] = orig[i];
        if (d <= phalf + 1.5) reserve[i] = 1;
      }
      const [tx, ty] = toMap(k, p.a + 3.5, p.b);
      let hx = Math.round(tx), hy = Math.round(ty);
      if (!firm(hx, hy)) {
        let best = null;
        for (let y = Math.floor(ty - 3); y <= Math.ceil(ty + 3); y++) for (let x = Math.floor(tx - 3); x <= Math.ceil(tx + 3); x++) {
          if (!firm(x, y) || (x - px) * U[k][0] + (y - py) * U[k][1] < 1.5) continue;
          const dd = Math.hypot(x - tx, y - ty);
          if (dd <= 3 && (!best || dd < best.d)) best = { x, y, d: dd };
        }
        if (best) { hx = best.x; hy = best.y; }
      }
      for (let y = Math.floor(hy - hillR); y <= Math.ceil(hy + hillR); y++) for (let x = Math.floor(hx - hillR); x <= Math.ceil(hx + hillR); x++) {
        if (firm(x, y) && Math.hypot(x - hx, y - hy) <= hillR) hill[idx(x, y)] = 1;
      }
      passes.push({ side: k + 1, kind: p.kind, x: Math.round(px), y: Math.round(py), inX: U[k][0], inY: U[k][1], hx, hy });
    }
    // A colina da ilha.
    const rI = Math.max(1.5, (ri + 1) * 0.45);
    for (let y = Math.floor(c - rI); y <= Math.ceil(c + rI); y++) for (let x = Math.floor(c - rI); x <= Math.ceil(c + rI); x++) {
      if (firm(x, y) && radius(x, y) <= rI) hill[idx(x, y)] = 1;
    }
    // Os tells: colinas soltas em cada setor, longe da cidade, da água, da pedra, dos passos e umas das outras.
    const tells = Math.max(1, Math.round((rel.tells || 2) * Math.sqrt(area) / 2));
    const hills0 = pass0.map((p) => ({ a: p.a + 3.5, b: p.b, r: hillR }));
    const clear0 = (a, b, r) => {
      const i = tile0(a, b), d0 = Math.hypot(a, b);
      if (i < 0 || !inWedge(a, b) || Math.abs(Math.atan2(b, a)) > half - (r + 3) / Math.max(1, d0) || dist[i] < r + 2 || d0 > R - r - 4 || d0 < ro + r + 3) return false;
      if (Math.hypot(a - rs, b) < 12 + r) return false;
      for (const q of hills0) if (Math.hypot(a - q.a, b - q.b) < r + q.r + 5) return false;
      for (const p of pass0) if (Math.hypot(a - p.a, b - p.b) < r + 4) return false;
      const [x0, y0] = tileOf(0, a, b);
      for (let y = Math.floor(y0 - r - 2); y <= Math.ceil(y0 + r + 2); y++) for (let x = Math.floor(x0 - r - 2); x <= Math.ceil(x0 + r + 2); x++) {
        if (inside(x, y) && terrain[idx(x, y)] === TERRAIN.ROCK && radius(x, y) <= R) return false;
      }
      return true;
    };
    for (let m = 0; m < tells; m++) {
      for (let tries = 0; tries < 80; tries++) {
        const r = 2 + nextFloat(rng) * 1.2, a = range(rng, ro + 6, R - 6), b = range(rng, -a * tanH, a * tanH);
        if (!clear0(a, b, r)) continue;
        hills0.push({ a, b, r });
        each([{ a, b }], r, (k, x, y) => { if (firm(x, y)) hill[idx(x, y)] = 1; });
        break;
      }
    }
  }

  dist = waterDistance(terrain, w, h);

  // Recursos: cada um em todos os setores ou em nenhum (o tile girado de cada setor livre e longe de toda cidade).
  const nodes = [];
  const occupied = reserve ? reserve.slice() : new Uint8Array(w * h);
  const free = (x, y) => inside(x, y) && radius(x, y) <= R - 1.5 && LAND.includes(terrain[idx(x, y)]) && !occupied[idx(x, y)];
  const nearStart = (x, y, r) => starts.some((p) => Math.abs(p.x - x) <= r && Math.abs(p.y - y) <= r);
  const place = (type, a, b) => {
    const ts = []; for (let k = 0; k < N; k++) ts.push(tileOf(k, a, b));
    if (new Set(ts.map(([x, y]) => idx(x, y))).size < N) return false;
    if (!ts.every(([x, y]) => free(x, y) && !nearStart(x, y, 3))) return false;
    for (const [x, y] of ts) { occupied[idx(x, y)] = 1; nodes.push({ type, x, y }); }
    return true;
  };
  const cluster = (type, a, b, count, sp) => {
    let placed = 0;
    for (let tries = 0; tries < count * 8 && placed < count; tries++) if (place(type, a + range(rng, -sp, sp), b + range(rng, -sp, sp))) placed++;
    return placed;
  };
  const wd = template.type === 'steppe' ? 0.55 : 1, cl = template.type === 'steppe' ? 1.5 : 1;
  // Perto da cidade: tamareiras junto ao canal, dois bosques, dois barreiros e um bosque mais longe.
  cluster('palm', rs - 3, -5, 6, 1.6);
  cluster('tree', rs + 4, 6, Math.round(14 * wd), 2.4);
  cluster('tree', rs - 5, 7, Math.round(10 * wd), 2.0);
  cluster('clay', rs - 7, 0, Math.round(5 * cl), 1.4);
  cluster('clay', rs + 6, -5, Math.round(4 * cl), 1.2);
  cluster('tree', rs + 8, -8, Math.round(10 * wd), 2.0);
  // A ilha: tamareira e barro de cada setor, num quarto do ângulo do setor para cada lado, longe do vau.
  const ia = ri * 0.55, ib = Math.tan(half / 2) * ia;
  cluster('palm', ia, ib, Math.max(1, Math.round(n / 144)), 0.8);
  cluster('clay', ia, -ib, 1, 0.6);
  // Bosques nas margens dos dois rios do setor, do lado de dentro, alternando o rio.
  const groves = Math.max(2, Math.round(2.5 * Math.sqrt(area)));
  for (let g = 0; g < groves; g++) {
    const p = riverPt(g % 2 === 0 ? -1 : 1, range(rng, ro + 6, R - 6), 4);
    cluster('tree', p.a, p.b, Math.round((7 + nextInt(rng, 5)) * wd), 1.8);
  }
  // Locais de expansão: um bosque com barreiro, ou com tamareiras perto da água, longe da cidade e do lago.
  const expansions = Math.max(1, Math.min(4, Math.round(1.5 * area)));
  for (let e = 0; e < expansions; e++) {
    for (let tries = 0; tries < 60; tries++) {
      const a = range(rng, ro + 8, R - 6), lim = Math.max(0, a * tanH - 6), b = range(rng, -lim, lim);
      if (Math.hypot(a - rs, b) < 14 || Math.hypot(a, b) < ro + 6 || Math.hypot(a, b) > R - 5) continue;
      const i = tile0(a, b);
      if (i < 0 || !LAND.includes(terrain[i])) continue;
      cluster('tree', a, b, Math.round((9 + nextInt(rng, 4)) * wd), 2.0);
      if (dist[i] <= 4) cluster('palm', a + 1, b + 3, 4, 1.4);
      else cluster('clay', a - 2, b + 3, Math.round(4 * cl), 1.3);
      break;
    }
  }

  const labels = (template.labels || []).map((l) => ({ ...l, x: Math.round(c), y: Math.round(c) }));
  return {
    w, h, terrain, dist, starts, nodes, labels, symmetry: N, ring: true,
    rim: { x: c, y: c, r: R }, guedena: { x: c, y: c, r: ri + 1 },
    ...(hill ? { hill, passes } : {}),
  };
}

// Geração de mapa por semente. O cenário histórico usa um modelo esquemático
// (rio central, canais até as cidades, planície fértil disputada no meio);
// o modo livre usa os mesmos parâmetros com semente aleatória e é rotulado
// como mapa procedural fictício.
//
// Simplificação de jogabilidade: o mapa é simétrico por rotação de 180° para
// que as duas cidades tenham condições equivalentes.

import {reserveReliefRoutes} from './relief.js';
import { TERRAIN } from './constants.js';
import { createRng, nextFloat, nextInt, range } from './rng.js';

export function generateMap(template, seed) {
  const n = template.size;
  const w = n, h = n;
  const rng = createRng(seed);
  const terrain = new Uint8Array(w * h);
  const idx = (x, y) => y * w + x;
  const c = (n - 1) / 2;

  // Rio principal: função ímpar em torno do centro garante a simetria. Tipo do mapa (modo livre): um
  // rio no meio, o de sempre; dois rios, com a terra entre eles no centro ('twoRivers'); estepe seca
  // ('steppe'); ou um lago com uma ilha no meio ('lakes').
  const rv = template.river;
  const h2 = range(rng, 0.2, 0.5), k2 = range(rng, 1.8, 2.8);
  const type = template.type || 'river';
  const off = type === 'twoRivers' ? Math.round(n * 0.17) : 0;
  const riverAt = (o) => (y) => c + o + rv.amp * Math.sin(rv.freq * (y - c)) + rv.amp * h2 * Math.sin(rv.freq * k2 * (y - c));
  const rivers = off ? [riverAt(-off), riverAt(off)] : [riverAt(0)];
  const riverX = rivers[rivers.length - 1];   // o rio do lado do primeiro jogador: dele saem os canais
  for (let y = 0; y < h; y++) {
    for (const rx of rivers) {
      const cx = rx(y);
      for (let x = 0; x < w; x++) {
        if (Math.abs(x - cx) <= rv.halfWidth) terrain[idx(x, y)] = TERRAIN.WATER;
      }
    }
  }
  for (const f of rv.fords) {
    const fy = Math.round(f * (h - 1));
    for (let y = fy - 1; y <= fy + 1; y++) {
      for (let x = 0; x < w; x++) if (terrain[idx(x, y)] === TERRAIN.WATER) terrain[idx(x, y)] = TERRAIN.FORD;
    }
  }

  const starts = template.starts.map(([x, y]) => ({ x, y }));

  // Canais: do rio até perto da cidade (lado do primeiro jogador; espelhado depois).
  if (template.canals) {
    const s = starts[0];
    const ty = s.y - 5;
    const tx = s.x - 2;
    let x = Math.round(riverX(ty)), y = ty;
    while (x < tx) {
      terrain[idx(x, y)] = TERRAIN.WATER;
      x++;
      if (nextFloat(rng) < 0.18 && y < s.y - 4) y++;
    }
    // Pontes/vaus no canal para que não isole regiões.
    const cx0 = Math.round(riverX(ty));
    for (const fx of [cx0 + 6, Math.round((cx0 + tx) / 2) + 3]) {
      for (let yy = 0; yy < h; yy++) if (terrain[idx(fx, yy)] === TERRAIN.WATER && Math.abs(yy - ty) < 4) terrain[idx(fx, yy)] = TERRAIN.FORD;
    }
  }

  // Ilha no lago ('lakes'): um lago no meio do mapa com uma ilha, a planície disputada, e uma passagem
  // rasa na diagonal de cada início (a do outro lado vem do espelhamento).
  let island = null;
  if (type === 'lakes') {
    const ri = Math.max(3, Math.round(n * 0.06)), ro = Math.round(n * 0.13);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - c, y - c), i = idx(x, y);
      if (d <= ri) terrain[i] = TERRAIN.PLAIN;
      else if (d <= ro) terrain[i] = TERRAIN.WATER;
      else if (d <= ro + 2 && terrain[i] === TERRAIN.PLAIN && nextFloat(rng) < 0.55) terrain[i] = TERRAIN.MARSH;
    }
    for (let t = ri - 1; t <= ro + 1; t += 0.5) for (const dd of [-0.6, 0, 0.6]) {
      const x = Math.round(c + (t + dd) * Math.SQRT1_2), y = Math.round(c + (t - dd) * Math.SQRT1_2);
      if (x >= 0 && y >= 0 && x < w && y < h && terrain[idx(x, y)] === TERRAIN.WATER) terrain[idx(x, y)] = TERRAIN.FORD;
    }
    island = { x: Math.round(c), y: Math.round(c), r: ri + 2 };
  }

  // Distância à água (para estepe e fertilidade).
  let dist = waterDistance(terrain, w, h);

  // Pântanos: manchas perto do canto do primeiro jogador (espelhadas).
  for (let m = 0; m < template.marsh; m++) {
    const ms = template.marshSpread || 10;   // nos mapas maiores do modo livre os pântanos se espalham mais (scaledTemplate)
    let mx = w - 4 - nextInt(rng, ms), my = h - 4 - nextInt(rng, ms);
    if (m % 2 === 1) { mx = Math.round(c + 8 + nextInt(rng, Math.round(ms * 0.8))); my = h - 6 - nextInt(rng, Math.round(ms / 2)); }
    for (let k = 0; k < 40; k++) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const px = mx + dx, py = my + dy;
        if (px >= 0 && py >= 0 && px < w && py < h && terrain[idx(px, py)] === TERRAIN.PLAIN) {
          if (Math.hypot(px - starts[0].x, py - starts[0].y) > 7) terrain[idx(px, py)] = TERRAIN.MARSH;
        }
      }
      mx += nextInt(rng, 3) - 1; my += nextInt(rng, 3) - 1;
      mx = Math.max(1, Math.min(w - 2, mx)); my = Math.max(1, Math.min(h - 2, my));
    }
  }

  // Estepe longe da água (na estepe seca, já a seis tiles).
  const steppeAt = type === 'steppe' ? 6 : 15;
  for (let i = 0; i < w * h; i++) {
    if (terrain[i] === TERRAIN.PLAIN && dist[i] > steppeAt) terrain[i] = TERRAIN.STEPPE;
  }

  // Relevo (rodada 31): só quando o cartão do modo livre pede (template.relief). Sem ele não há sorteio a mais e o mapa
  // sai o de antes, tile por tile.
  const relief = template.relief ? carveRelief(terrain, w, h, starts[0], c, template.relief, rng, false, island ? { x: c, y: c, r: island.r } : null) : null;

  // Espelhamento: metade "superior" do índice copia a inferior rotacionada.
  for (let i = 0; i < w * h; i++) {
    const j = w * h - 1 - i;
    if (i < j) {
      terrain[i] = terrain[j];
      if (relief) { relief.hill[i] = relief.hill[j]; relief.reserve[i] = relief.reserve[j] = relief.reserve[i] | relief.reserve[j]; }
    }
  }
  dist = waterDistance(terrain, w, h);

  // Recursos: gerados ao redor do primeiro jogador e no centro, depois espelhados. Nos passos do relevo não nasce
  // recurso: um bosque ali fecharia a passagem.
  const nodes = [];
  if(relief)reserveReliefRoutes(terrain,w,h,starts,relief.reserve,2);
  const occupied = relief ? relief.reserve.slice() : new Uint8Array(w * h);
  const free = (x, y) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && terrain[idx(x, y)] !== TERRAIN.WATER && terrain[idx(x, y)] !== TERRAIN.FORD && terrain[idx(x, y)] !== TERRAIN.ROCK && !occupied[idx(x, y)];
  const nearStart = (x, y, r) => starts.some((s) => Math.abs(s.x - x) <= r && Math.abs(s.y - y) <= r);
  const place = (type, x, y) => {
    const j = w * h - 1 - idx(x, y);
    const mx = j % w, my = Math.floor(j / w);
    if (!free(x, y) || !free(mx, my) || nearStart(x, y, 3) || nearStart(mx, my, 3)) return false;
    if (idx(x, y) === j) return false;
    occupied[idx(x, y)] = 1; occupied[j] = 1;
    nodes.push({ type, x, y }, { type, x: mx, y: my });
    return true;
  };
  const cluster = (type, cx, cy, count, spread) => {
    let placed = 0;
    for (let tries = 0; tries < count * 8 && placed < count; tries++) {
      const x = Math.round(cx + range(rng, -spread, spread));
      const y = Math.round(cy + range(rng, -spread, spread));
      if (place(type, x, y)) placed++;
    }
  };
  const s = starts[0];
  const wd = type === 'steppe' ? 0.55 : 1, cl = type === 'steppe' ? 1.5 : 1;   // estepe seca: menos madeira, mais barro
  // Perto da cidade: tamareiras, um bosque e um barreiro.
  cluster('palm', s.x - 5, s.y + 1, 6, 1.6);
  cluster('tree', s.x + 6, s.y - 4, Math.round(14 * wd), 2.4);
  cluster('tree', s.x + 3, s.y + 7, Math.round(10 * wd), 2.0);
  cluster('clay', s.x - 1, s.y - 7, Math.round(5 * cl), 1.4);
  cluster('clay', s.x + 7, s.y + 4, Math.round(4 * cl), 1.2);
  // Gu-edina (centro): tamareiras e barro em maior quantidade, junto ao rio. Num mapa maior a planície do
  // centro cresce junto (template.centerScale) e há mais bosques ao longo do rio, que é mais comprido.
  const ck = template.centerScale || 1;
  cluster('palm', c + Math.round(5 * ck), c + Math.round(3 * ck), Math.round(8 * ck), 2.2 * ck);
  cluster('clay', c + Math.round(4 * ck), c - Math.round(4 * ck), Math.round(6 * cl * ck), 1.6 * ck);
  // Bosques ribeirinhos ao longo do rio. Com dois rios, o rio de cada cidade passa perto dela: os bosques
  // ficam na margem de lá, e a margem da cidade, a mais fértil, fica livre para os campos (sem isso, numa
  // semente de 96 as duas IAs ficaram com 4 campos e sem comida a partida inteira).
  for (let k = 0; k < (template.groves || 6); k++) {
    const y = Math.round(range(rng, c + 6, h - 6));
    const x = Math.round(riverX(y) + (type === 'twoRivers' ? (riverX(y) < s.x ? -4 : 4) : nextFloat(rng) < 0.5 ? -4 : 4));
    cluster('tree', x, y, Math.round((7 + nextInt(rng, 5)) * wd), 1.8);
  }
  // Bosques mais distantes (madeira era escassa na planície aluvial).
  cluster('tree', s.x - 9, s.y + 8, Math.round(10 * wd), 2.0);
  // Locais de expansão (mapas maiores do modo livre): um bosque com barreiro, ou com tamareiras perto da
  // água, longe do início e do centro, na metade do primeiro jogador; o espelhamento dá o mesmo ao outro.
  const gr = template.guedena ? template.guedena.r : 7;
  for (let k = 0; k < (template.expansions || 0); k++) {
    for (let tries = 0; tries < 60; tries++) {
      const x = 4 + nextInt(rng, w - 8), y = Math.round(c + 4 + nextInt(rng, Math.max(1, Math.floor(h / 2) - 8)));
      if (Math.hypot(x - s.x, y - s.y) < 14 || Math.hypot(x - c, y - c) < gr + 6) continue;
      const i = idx(x, y);
      if (terrain[i] === TERRAIN.WATER || terrain[i] === TERRAIN.FORD || terrain[i] === TERRAIN.ROCK) continue;
      cluster('tree', x, y, Math.round((9 + nextInt(rng, 4)) * wd), 2.0);
      if (dist[i] <= 4) cluster('palm', x + 3, y + 1, 4, 1.4);
      else cluster('clay', x + 3, y - 2, Math.round(4 * cl), 1.3);
      break;
    }
  }

  const labels = (template.labels || []).map((l) => ({ ...l }));
  // Os passos do primeiro jogador e os do segundo, espelhados (o lado de dentro aponta para a cidade de cada um).
  const passes = relief ? [...relief.passes, ...relief.passes.map((p) => ({ ...p, side: 2, x: w - 1 - p.x, y: h - 1 - p.y, hx: w - 1 - p.hx, hy: h - 1 - p.hy, inX: -p.inX, inY: -p.inY }))] : null;
  return { w, h, terrain, dist, starts, nodes, labels, ...(island ? { guedena: island } : {}), ...(relief ? { hill: relief.hill, passes } : {}) };
}

// Quatro jogadores (rodada 30): o mapa é simétrico por rotação de 90° em volta do centro, para as quatro cidades terem
// condições equivalentes. O rio do modelo, que já é simétrico por meia-volta, gira um quarto de volta e vira o segundo
// rio: os dois se cruzam no centro e dividem o mapa em quatro quadrantes, uma cidade em cada, ligados pelos vaus. No
// encontro das águas fica um lago com uma ilha, a planície disputada, com um vau na diagonal de cada quadrante. Canais,
// pântanos, recursos e locais de expansão saem em volta da primeira cidade e giram para as outras três. Os inícios
// seguem a rotação: o primeiro no canto de baixo à direita, o segundo embaixo à esquerda, o terceiro em cima à
// esquerda (onde fica o segundo jogador no mapa de dois) e o quarto em cima à direita.
export function generateMap4(template, seed) {
  const n = template.size, w = n, h = n;
  const rng = createRng(seed);
  const terrain = new Uint8Array(w * h);
  const idx = (x, y) => y * w + x;
  const c = (n - 1) / 2;
  const rot = (x, y) => [n - 1 - y, x];   // um quarto de volta, em índices de tile
  const orbit = (x, y) => { const o = [[x, y]]; for (let k = 1; k < 4; k++) o.push(rot(o[k - 1][0], o[k - 1][1])); return o; };
  const set4 = (x, y, t) => { for (const [ox, oy] of orbit(x, y)) terrain[idx(ox, oy)] = t; };

  // Rio do modelo (vertical, ímpar em torno do centro) numa camada à parte, com os vaus nas frações dadas e nas
  // simétricas; depois cada tile dele vale para as quatro rotações. Vau ganha de água onde as camadas se cruzam.
  const rv = template.river;
  const h2 = range(rng, 0.2, 0.5), k2 = range(rng, 1.8, 2.8);
  const riverX = (y) => c + rv.amp * Math.sin(rv.freq * (y - c)) + rv.amp * h2 * Math.sin(rv.freq * k2 * (y - c));
  const layer = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cx = riverX(y);
    for (let x = 0; x < w; x++) if (Math.abs(x - cx) <= rv.halfWidth) layer[idx(x, y)] = TERRAIN.WATER;
  }
  const fracs = [...new Set(rv.fords.flatMap((f) => [f, 1 - f]))].filter((f) => Math.abs(f - 0.5) > 0.08);   // o vau do meio cairia no lago
  for (const f of fracs) {
    const fy = Math.round(f * (h - 1));
    for (let y = fy - 1; y <= fy + 1; y++) for (let x = 0; x < w; x++) if (layer[idx(x, y)] === TERRAIN.WATER) layer[idx(x, y)] = TERRAIN.FORD;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = layer[idx(x, y)];
    if (!v) continue;
    for (const [ox, oy] of orbit(x, y)) { const i = idx(ox, oy); if (terrain[i] !== TERRAIN.FORD) terrain[i] = v; }
  }

  const s0 = template.starts[0];
  const starts = orbit(s0[0], s0[1]).map(([x, y]) => ({ x, y }));
  const s = starts[0];

  // Canais: do rio até perto da primeira cidade, como no mapa de dois, girados para as outras.
  if (template.canals) {
    const ty = s.y - 5, tx = s.x - 2;
    let x = Math.round(riverX(ty)), y = ty;
    while (x < tx) {
      set4(x, y, TERRAIN.WATER);
      x++;
      if (nextFloat(rng) < 0.18 && y < s.y - 4) y++;
    }
    const cx0 = Math.round(riverX(ty));
    for (const fx of [cx0 + 6, Math.round((cx0 + tx) / 2) + 3]) {
      for (let yy = 0; yy < h; yy++) if (terrain[idx(fx, yy)] === TERRAIN.WATER && Math.abs(yy - ty) < 4) set4(fx, yy, TERRAIN.FORD);
    }
  }

  // Lago no encontro dos rios e a ilha no meio dele, com um vau raso na diagonal de cada quadrante.
  const ck = template.centerScale || 1;
  const ri = Math.max(4, Math.round(n * 0.05)), ro = ri + Math.max(4, Math.round(n * 0.045));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - c, y - c), i = idx(x, y);
    if (d <= ri) terrain[i] = TERRAIN.PLAIN;
    else if (d <= ro) terrain[i] = TERRAIN.WATER;
  }
  for (let t = ri - 1; t <= ro + 1; t += 0.5) for (const dd of [-0.6, 0, 0.6]) {
    const x = Math.round(c + (t + dd) * Math.SQRT1_2), y = Math.round(c + (t - dd) * Math.SQRT1_2);
    if (x >= 0 && y >= 0 && x < w && y < h && terrain[idx(x, y)] === TERRAIN.WATER) set4(x, y, TERRAIN.FORD);
  }

  let dist = waterDistance(terrain, w, h);

  // Pântanos perto do canto da primeira cidade, girados.
  for (let m = 0; m < template.marsh; m++) {
    const ms = template.marshSpread || 10;
    let mx = w - 4 - nextInt(rng, ms), my = h - 4 - nextInt(rng, ms);
    if (m % 2 === 1) { mx = Math.round(c + ro + 4 + nextInt(rng, Math.round(ms * 0.8))); my = h - 6 - nextInt(rng, Math.round(ms / 2)); }
    for (let k = 0; k < 40; k++) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const px = mx + dx, py = my + dy;
        if (px >= 0 && py >= 0 && px < w && py < h && terrain[idx(px, py)] === TERRAIN.PLAIN && Math.hypot(px - s.x, py - s.y) > 7 && Math.hypot(px - c, py - c) > ro + 2) set4(px, py, TERRAIN.MARSH);
      }
      mx += nextInt(rng, 3) - 1; my += nextInt(rng, 3) - 1;
      mx = Math.max(1, Math.min(w - 2, mx)); my = Math.max(1, Math.min(h - 2, my));
    }
  }

  const steppeAt = template.type === 'steppe' ? 6 : 15;
  for (let i = 0; i < w * h; i++) if (terrain[i] === TERRAIN.PLAIN && dist[i] > steppeAt) terrain[i] = TERRAIN.STEPPE;
  dist = waterDistance(terrain, w, h);

  // Relevo (rodada 31), só quando o cartão pede: desenhado no quadrante da primeira cidade e girado para os outros três.
  const relief = template.relief ? carveRelief(terrain, w, h, s, c, template.relief, rng, true, { x: c, y: c, r: ri }) : null;
  if (relief) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!(x > c && y > c)) continue;
      const i = idx(x, y), rock = terrain[i] === TERRAIN.ROCK, o = orbit(x, y);
      const rv = o.reduce((v, [ox, oy]) => v | relief.reserve[idx(ox, oy)], 0);   // a reserva de qualquer imagem vale para as quatro
      for (const [ox, oy] of o) { const j = idx(ox, oy); if (rock) terrain[j] = TERRAIN.ROCK; relief.hill[j] = relief.hill[i]; relief.reserve[j] = rv; }
    }
  }

  // Recursos em volta da primeira cidade e na ilha, cada um nas quatro rotações; nos passos do relevo, nenhum.
  const nodes = [];
  if(relief)reserveReliefRoutes(terrain,w,h,starts,relief.reserve,4);
  const occupied = relief ? relief.reserve.slice() : new Uint8Array(w * h);
  const free = (x, y) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1 && terrain[idx(x, y)] !== TERRAIN.WATER && terrain[idx(x, y)] !== TERRAIN.FORD && terrain[idx(x, y)] !== TERRAIN.ROCK && !occupied[idx(x, y)];
  const nearStart = (x, y, r) => starts.some((p) => Math.abs(p.x - x) <= r && Math.abs(p.y - y) <= r);
  const place = (type, x, y) => {
    const o = orbit(x, y);
    if (new Set(o.map(([ox, oy]) => idx(ox, oy))).size < 4) return false;   // o próprio centro
    if (!o.every(([ox, oy]) => free(ox, oy) && !nearStart(ox, oy, 3))) return false;
    for (const [ox, oy] of o) { occupied[idx(ox, oy)] = 1; nodes.push({ type, x: ox, y: oy }); }
    return true;
  };
  const cluster = (type, cx, cy, count, spread) => {
    let placed = 0;
    for (let tries = 0; tries < count * 8 && placed < count; tries++) {
      if (place(type, Math.round(cx + range(rng, -spread, spread)), Math.round(cy + range(rng, -spread, spread)))) placed++;
    }
  };
  const wd = template.type === 'steppe' ? 0.55 : 1, cl = template.type === 'steppe' ? 1.5 : 1;
  cluster('palm', s.x - 5, s.y + 1, 6, 1.6);
  cluster('tree', s.x + 6, s.y - 4, Math.round(14 * wd), 2.4);
  cluster('tree', s.x + 3, s.y + 7, Math.round(10 * wd), 2.0);
  cluster('clay', s.x - 1, s.y - 7, Math.round(5 * cl), 1.4);
  cluster('clay', s.x + 7, s.y + 4, Math.round(4 * cl), 1.2);
  // A ilha: tamareiras e barro, como a planície disputada do mapa de dois (cada grupo sai quatro vezes).
  // Pouco: a ilha é pequena e é lá que as fazendas contam para o domínio.
  cluster('palm', c + ri * 0.45, c + ri * 0.2, Math.max(1, Math.round(ck)), ri * 0.3);
  cluster('clay', c + ri * 0.2, c - ri * 0.5, Math.max(1, Math.round(0.6 * cl * ck)), ri * 0.25);
  // Bosques nas margens do rio que passa a oeste da primeira cidade (os giros dão os das outras margens).
  for (let k = 0; k < Math.round((template.groves || 6) / 2); k++) {
    const y = Math.round(range(rng, c + ro + 4, h - 6));
    cluster('tree', Math.round(riverX(y) + (nextFloat(rng) < 0.5 ? -4 : 4)), y, Math.round((7 + nextInt(rng, 5)) * wd), 1.8);
  }
  cluster('tree', s.x - 9, s.y + 8, Math.round(10 * wd), 2.0);
  // Locais de expansão no quadrante da primeira cidade, longe dela e do lago.
  for (let k = 0; k < Math.max(1, Math.round((template.expansions || 0) / 2)); k++) {
    for (let tries = 0; tries < 60; tries++) {
      const x = Math.round(c + 4 + nextInt(rng, Math.max(1, Math.floor(w / 2) - 8))), y = Math.round(c + 4 + nextInt(rng, Math.max(1, Math.floor(h / 2) - 8)));
      if (Math.hypot(x - s.x, y - s.y) < 14 || Math.hypot(x - c, y - c) < ro + 6) continue;
      const i = idx(x, y);
      if (terrain[i] === TERRAIN.WATER || terrain[i] === TERRAIN.FORD || terrain[i] === TERRAIN.ROCK) continue;
      cluster('tree', x, y, Math.round((9 + nextInt(rng, 4)) * wd), 2.0);
      if (dist[i] <= 4) cluster('palm', x + 3, y + 1, 4, 1.4);
      else cluster('clay', x + 3, y - 2, Math.round(4 * cl), 1.3);
      break;
    }
  }

  const labels = (template.labels || []).map((l) => ({ ...l, x: Math.round(c), y: Math.round(c) }));
  // Os passos da primeira cidade e, girados, os das outras três (o lado de dentro gira junto).
  let passes = null;
  if (relief) {
    passes = [];
    for (let k = 0; k < 4; k++) for (const p of relief.passes) {
      let { x, y, hx, hy, inX, inY } = p;
      for (let r = 0; r < k; r++) { [x, y] = rot(x, y); [hx, hy] = rot(hx, hy); [inX, inY] = [-inY, inX]; }
      passes.push({ ...p, side: k + 1, x, y, hx, hy, inX, inY });
    }
  }
  return { w, h, terrain, dist, starts, nodes, labels, symmetry: 4, guedena: { x: c, y: c, r: ri + 1 }, ...(relief ? { hill: relief.hill, passes } : {}) };
}

// Relevo (rodada 31; ficha "O alto e o passo", h.highGround). Desenhado na metade de baixo do mapa de dois (o
// espelhamento dá a outra) ou no quadrante da primeira cidade no de quatro (os giros dão os outros três):
// - a crista de rocha (TERRAIN.ROCK) corta o caminho entre a cidade e o centro. Nasce no meio desse caminho e cresce
//   para os dois lados até ficar a 4 tiles da água, deixando entre a ponta e a margem o passo do rio, de 3 tiles, ou
//   até a borda do mapa. No mapa de dois corre de leste a oeste, do rio até a borda; no de quatro, de través da
//   diagonal da cidade ao centro, de um rio ao outro. Tem um passo no meio, dois a partir de 128 tiles;
// - cada passo tem uma colina do lado de dentro, a 3,5 tiles dele, de onde a cidade o vigia;
// - há uma colina no centro (na ilha, quando há ilha; senão perto de Gu'edena, e o espelhamento dá a da outra margem)
//   e colinas soltas, os tells, longe das cidades, da água, da crista e umas das outras.
// Devolve a camada das colinas (1 = colina), os tiles reservados (nos passos não nasce recurso) e os passos, com o
// centro, o vetor para o lado de dentro e a colina de cada um.
function carveRelief(terrain, w, h, s, c, rel, rng, four, island) {
  const idx = (x, y) => y * w + x;
  const hill = new Uint8Array(w * h), reserve = new Uint8Array(w * h), passes = [];
  const region = four ? (x, y) => x > c && y > c : (x, y) => y > c;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
  const dist = waterDistance(terrain, w, h);
  const k = w / 72, pw = rel.pass || 3, half = (pw - 1) / 2;
  // Onde a crista nasce: no caminho da cidade ao centro, a ridgeAt dele; se ali a água está perto (um meandro largo),
  // o ponto anda um pouco por esse caminho, para dentro ou para fora, até achar terra livre.
  const free0 = (p) => inside(p.x, p.y) && region(p.x, p.y) && dist[idx(p.x, p.y)] >= 6 && Math.hypot(p.x - s.x, p.y - s.y) > 9;
  const shifts = [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12, 0.16];
  let dir, seed = null;
  if (four) {
    dir = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };
    for (const df of shifts) { const f = rel.ridgeAt + df, p = { x: Math.round(c + f * (s.x - c)), y: Math.round(c + f * (s.y - c)) }; if (free0(p)) { seed = p; break; } }
  } else {
    dir = { x: 1, y: 0 };
    for (const df of shifts) {
      const yR = Math.round(s.y - (rel.ridgeAt + df) * (s.y - c));
      let bank = -1;   // a margem do rio do lado da cidade, na altura da crista
      for (let y = yR - 1; y <= yR + 1; y++) for (let x = 0; x < s.x; x++) { const t = terrain[idx(x, y)]; if (t === TERRAIN.WATER || t === TERRAIN.FORD) bank = Math.max(bank, x); }
      const p = { x: Math.round((bank + w - 1) / 2), y: yR };
      if (free0(p)) { seed = p; break; }
    }
  }
  seed ||= { x: s.x, y: s.y };   // nenhum lugar: sem crista (ok() recusa o ponto colado na cidade)
  const perp = { x: -dir.y, y: dir.x };
  const inward = perp.x * (s.x - seed.x) + perp.y * (s.y - seed.y) > 0 ? 1 : -1;   // o lado da cidade
  const inX = perp.x * inward, inY = perp.y * inward;
  const ph1 = nextFloat(rng) * 6.283, ph2 = nextFloat(rng) * 6.283;
  const wob = (t) => Math.max(-1, Math.min(1, Math.round(Math.sin(t * 0.42 + ph1) + 0.5 * Math.sin(t * 1.07 + ph2))));
  const at = (t) => { const o = wob(t); return { x: Math.round(seed.x + dir.x * t + perp.x * o), y: Math.round(seed.y + dir.y * t + perp.y * o) }; };
  const ok = (x, y) => inside(x, y) && region(x, y) && dist[idx(x, y)] >= 4 && Math.hypot(x - s.x, y - s.y) > 8;
  // A crista, passo a passo para os dois lados (meio tile por vez na diagonal, para não deixar fresta); o fim de cada
  // lado diz se ali há passo junto à água. A segunda fileira de pedra fica ao sul (crista de leste a oeste) ou a leste
  // (crista diagonal): a escada de pedra fica cheia.
  const dt = four ? 0.5 : 1, thick = four ? [1, 0] : [0, 1];
  const steps = [], ends = {};
  if (ok(seed.x, seed.y)) {
    for (const sg of [1, -1]) {
      for (let t = sg === 1 ? 0 : -dt; ; t += sg * dt) {
        const p = at(t);
        if (!ok(p.x, p.y)) { ends[sg] = { t: t - sg * dt, water: inside(p.x, p.y) && region(p.x, p.y) && dist[idx(p.x, p.y)] < 4 }; break; }
        steps.push({ t, p });
      }
    }
  }
  const mids = !steps.length ? [] : k >= 1.5 ? [ends[-1].t + (ends[1].t - ends[-1].t) / 3, ends[-1].t + 2 * (ends[1].t - ends[-1].t) / 3].map((m) => Math.round(m / dt) * dt) : [0];
  const gap = (t) => mids.some((m) => Math.abs(t - m) <= half + 0.01);
  const orig = terrain.slice();   // o chão de antes da pedra: o vão do passo volta a ele se a segunda fileira o tocar
  for (const { t, p } of steps) {
    if (gap(t)) continue;
    for (const [x, y] of [[p.x, p.y], [p.x + thick[0], p.y + thick[1]]]) {
      if (!ok(x, y)) continue;
      const i = idx(x, y), t0 = terrain[i];
      if (t0 === TERRAIN.PLAIN || t0 === TERRAIN.STEPPE || t0 === TERRAIN.MARSH || t0 === TERRAIN.DESERT) terrain[i] = TERRAIN.ROCK;
    }
  }
  const stamp = (cx, cy, r) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if (!inside(x, y) || !region(x, y) || Math.hypot(x - cx, y - cy) > r) continue;
      const t0 = terrain[idx(x, y)];
      if (t0 === TERRAIN.PLAIN || t0 === TERRAIN.STEPPE || t0 === TERRAIN.DESERT) hill[idx(x, y)] = 1;   // colina não nasce na água, na pedra nem no pântano
    }
  };
  const addPass = (p, kind) => {
    for (let y = p.y - 2; y <= p.y + 2; y++) for (let x = p.x - 2; x <= p.x + 2; x++) {   // o vão inteiro livre de pedra
      if (inside(x, y) && region(x, y) && Math.hypot(x - p.x, y - p.y) <= half + 0.6 && terrain[idx(x, y)] === TERRAIN.ROCK) terrain[idx(x, y)] = orig[idx(x, y)];
    }
    // a colina do passo: a 3,5 tiles para dentro, ou no chão firme mais perto disso (pântano, canal e pedra não servem)
    const tx = p.x + inX * 3.5, ty = p.y + inY * 3.5, firm = (x, y) => inside(x, y) && region(x, y) && [TERRAIN.PLAIN, TERRAIN.STEPPE, TERRAIN.DESERT].includes(terrain[idx(x, y)]);
    let hx = Math.round(tx), hy = Math.round(ty);
    if (!firm(hx, hy)) {
      let best = null;
      for (let y = Math.floor(ty - 3); y <= Math.ceil(ty + 3); y++) for (let x = Math.floor(tx - 3); x <= Math.ceil(tx + 3); x++) {
        if (!firm(x, y) || (x - p.x) * inX + (y - p.y) * inY < 1.5) continue;   // do lado de dentro
        const dd = Math.hypot(x - tx, y - ty);
        if (dd <= 3 && (!best || dd < best.d)) best = { x, y, d: dd };
      }
      if (best) { hx = best.x; hy = best.y; }
    }
    passes.push({ side: 1, kind, x: p.x, y: p.y, inX, inY, hx, hy });
    stamp(hx, hy, rel.passHill || 1.8);
    // o vão fica sem recurso; o passo junto à borda da metade (ou do quadrante) reserva também o lado de lá, e quem
    // chama junta as reservas de todas as imagens do espelho ou do giro
    const R = half + 1.5;
    for (let y = Math.floor(p.y - R); y <= Math.ceil(p.y + R); y++) for (let x = Math.floor(p.x - R); x <= Math.ceil(p.x + R); x++) if (inside(x, y) && Math.hypot(x - p.x, y - p.y) <= R) reserve[idx(x, y)] = 1;
  };
  for (const m of mids) addPass(at(m), 'mid');
  // O passo do rio: o meio do vão entre a ponta da crista e a água (o primeiro tile a 2 da água, seguindo a crista).
  const riverPass = (sg) => {
    let t = ends[sg].t, prev = at(t);
    for (let i = 0; i < 16; i++) {
      t += sg * dt;
      const p = at(t);
      if (!inside(p.x, p.y)) return prev;
      const d = dist[idx(p.x, p.y)];
      if (d <= 2) return d >= 1 ? p : prev;
      prev = p;
    }
    return prev;
  };
  if (steps.length) for (const sg of [1, -1]) if (ends[sg].water) addPass(riverPass(sg), 'river');
  // A colina do centro.
  const hills = passes.map((p) => ({ x: p.hx, y: p.hy, r: rel.passHill || 1.8 }));
  const clearOf = (x, y, r) => {
    if (!inside(x, y) || !region(x, y) || dist[idx(x, y)] < r + 2) return false;
    if (four ? x - r <= c + 0.5 || y - r <= c + 0.5 : y - r <= c + 0.5) return false;   // inteira na metade (ou no quadrante): o espelho não a corta
    if (x - r < 3 || y - r < 3 || x + r > w - 4 || y + r > h - 4) return false;
    for (const q of hills) if (Math.hypot(x - q.x, y - q.y) < r + q.r + 5) return false;
    for (const p of passes) if (Math.hypot(x - p.x, y - p.y) < r + 4) return false;
    for (let yy = Math.floor(y - r - 2); yy <= Math.ceil(y + r + 2); yy++) for (let xx = Math.floor(x - r - 2); xx <= Math.ceil(x + r + 2); xx++) if (inside(xx, yy) && terrain[idx(xx, yy)] === TERRAIN.ROCK) return false;
    return true;
  };
  if (island) {
    const r = Math.max(1.5, island.r * 0.45);
    stamp(island.x, island.y, r);
    hills.push({ x: island.x, y: island.y, r });
  } else if (rel.center) {
    const r = 2.2 * Math.min(1.5, k), tx = c + 0.1 * w, ty = c + 0.05 * w;
    let best = null;
    for (let y = Math.floor(ty - 8); y <= ty + 8; y++) for (let x = Math.floor(tx - 8); x <= tx + 8; x++) {
      if (!clearOf(x, y, r)) continue;
      const d = Math.hypot(x - tx, y - ty);
      if (!best || d < best.d) best = { x, y, d };
    }
    if (best) { stamp(best.x, best.y, r); hills.push({ x: best.x, y: best.y, r }); }
  }
  // Os tells: colinas soltas pela região.
  const tells = four ? Math.max(1, Math.round((rel.tells || 2) * k / 2)) : Math.round((rel.tells || 2) * k);
  const x0 = four ? Math.ceil(c) : 0, y0 = Math.ceil(c);
  for (let n = 0; n < tells; n++) {
    for (let tries = 0; tries < 80; tries++) {
      const r = 2 + nextFloat(rng) * 1.2;
      const x = x0 + nextInt(rng, w - x0), y = y0 + nextInt(rng, h - y0);
      if (!clearOf(x, y, r) || Math.hypot(x - s.x, y - s.y) < 12 + r) continue;
      if (!four && Math.hypot(x - (w - 1 - s.x), y - (h - 1 - s.y)) < 12 + r) continue;
      stamp(x, y, r);
      hills.push({ x, y, r });
      break;
    }
  }
  return { hill, reserve, passes };
}

export function waterDistance(terrain, w, h) {
  const dist = new Int16Array(w * h).fill(9999);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  for (let i = 0; i < w * h; i++) {
    if (terrain[i] === TERRAIN.WATER || terrain[i] === TERRAIN.FORD) { dist[i] = 0; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w, y = (i - x) / w;
    const d = dist[i] + 1;
    if (x > 0 && dist[i - 1] > d) { dist[i - 1] = d; queue[tail++] = i - 1; }
    if (x < w - 1 && dist[i + 1] > d) { dist[i + 1] = d; queue[tail++] = i + 1; }
    if (y > 0 && dist[i - w] > d) { dist[i - w] = d; queue[tail++] = i - w; }
    if (y < h - 1 && dist[i + w] > d) { dist[i + w] = d; queue[tail++] = i + w; }
  }
  return dist;
}

// Modo livre num mapa maior: o mesmo modelo com as coordenadas esticadas a partir do centro, o rio com a
// mesma forma, mais dois vaus a partir de 128 tiles, pântanos na proporção da área, o centro e os bosques
// do rio na proporção do lado e locais de expansão por lado (generateMap, template.expansions). O que fica
// perto de cada cidade não muda: a abertura é a mesma em todos os tamanhos. O tamanho do modelo devolve o
// próprio modelo.
export function scaledTemplate(t, n) {
  if (!n || n === t.size) return t;
  const k = n / t.size, c0 = (t.size - 1) / 2, c = (n - 1) / 2, f = (n - 1) / (t.size - 1);
  const sc = (v) => Math.round(c + (v - c0) * f);   // índice de tile: o tile i espelha o n − 1 − i
  const sp = (v) => Math.round(v * k);                // ponto no plano contínuo (o centro de Gu'edena): espelha em n − v
  const fords = t.river && n >= 128 ? [...new Set([0.15, ...t.river.fords, 0.85])].sort((a, b) => a - b) : t.river && t.river.fords;
  return {
    ...t, size: n,
    starts: t.starts.map(([x, y]) => [sc(x), sc(y)]),
    guedena: t.guedena ? { x: sp(t.guedena.x), y: sp(t.guedena.y), r: Math.round(t.guedena.r * k) } : t.guedena,
    labels: (t.labels || []).map((l) => ({ ...l, x: sc(l.x), y: sc(l.y) })),
    river: t.river ? { ...t.river, amp: t.river.amp * k, freq: t.river.freq / k, fords } : t.river,
    marsh: Math.round((t.marsh || 0) * k * k),
    marshSpread: Math.round(10 * k),
    centerScale: k,
    groves: Math.round(6 * k),
    expansions: Math.max(0, Math.round((k - 1) * 6)),
  };
}

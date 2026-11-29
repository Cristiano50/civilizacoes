// Eras da partida livre e do multijogador (rodada 35; Parte 4 de docs/MULTIJOGADOR.md, data/eras.json).
//
// Cada jogador está numa era (p.era, de 1 a 6; a 6 desde a rodada 38) e avança pesquisando a próxima no centro da
// cidade: as pesquisas era2 a era6 (data/techs.json) têm o efeito { type: 'era', value } (core/systems.js). A partida com eras guarda em
// g.s.eras a era inicial e a última possível; sem o campo, a partida é a de antes, sem eras, e nada aqui muda nela.
//
// Os dados da partida com eras são os do capítulo 1 com três mudanças, feitas uma vez por partida (dataForEras):
// cada coisa listada em data/eras.json ganha a faixa de eras em que existe (def.era = [primeira, última]) e perde a
// marca de capítulo (o arcabuz do Japão e a nau do Índico entram no mapa da Suméria); o que não está listado fica de
// fora (off); e o bloco overlay troca nome, descrição, ficha, custo e requisitos do que vem de outra região. A faixa
// vale por jogador (eraState): duas cidades na mesma partida podem estar em eras diferentes.
//
// Nada aqui usa texto: as chaves ficam em data/locales.

import { addEntity, makeBuilding, makeUnit, emit } from './state.js';
import { TERRAIN_BUILDABLE } from './constants.js';   // também os veios de carvão da era 6 (coalSeams)

const TABLES = ['units', 'buildings', 'techs'];
const memo = new WeakMap();

// Os dados da partida com eras (memorizados por objeto de dados, como core/chapters.js).
export function dataForEras(data) {
  if (memo.has(data)) return memo.get(data);
  const E = data.eras;
  if (!E) return data;
  const out = { ...data };
  for (const t of TABLES) {
    const range = (E.items && E.items[t]) || {}, over = (E.overlay && E.overlay[t]) || {};
    const copy = {};
    for (const [id, def] of Object.entries(data[t] || {})) {
      const r = range[id];
      copy[id] = r ? { ...def, ...(over[id] || {}), chapter: 0, off: false, era: r } : { ...def, off: true };
    }
    out[t] = copy;
  }
  if (data.trade && data.trade.routes) {
    const range = (E.items && E.items.routes) || {}, routes = {};
    for (const [id, def] of Object.entries(data.trade.routes)) {
      const r = range[id];
      routes[id] = r ? { ...def, chapter: 0, off: false, era: r } : { ...def, off: true };
    }
    out.trade = { ...data.trade, routes };
  }
  memo.set(data, out);
  return out;
}

export function erasOn(g) { return !!(g && g.s && g.s.eras); }

// A era de um jogador; fora da partida com eras, 1.
export function eraOf(g, pid) {
  const p = g.s.players[pid];
  return (p && p.era) || 1;
}

// A última era da partida (data/eras.json, max, ou a escolhida no cartão).
export function eraMax(g) { return g.s.eras ? g.s.eras.max : 1; }

// A definição de uma era (data/eras.json).
export function eraDef(data, n) {
  return ((data.eras && data.eras.eras) || []).find((e) => e.n === n) || null;
}

// Uma coisa na era do jogador: 'on' (existe), 'next' (é da era seguinte: aparece travada, com o motivo) ou 'off'
// (velha demais, futura demais ou além da última era da partida). Fora da partida com eras, 'on'. A pesquisa de avanço
// só aparece na era em que se pesquisa.
export function eraState(g, pid, def) {
  if (!g.s.eras || !def || !def.era) return 'on';
  const e = eraOf(g, pid), [a, b] = def.era;
  if (a > g.s.eras.max || e > b) return 'off';
  if (def.advancement && def.effects && def.effects.some((ef) => ef.type === 'era' && ef.value > g.s.eras.max)) return 'off';
  if (e >= a) return 'on';
  return a === e + 1 && !def.advancement ? 'next' : 'off';
}

// A pesquisa que leva da era do jogador à seguinte (null na última).
export function nextEraTech(g, pid) {
  if (!g.s.eras) return null;
  const e = eraOf(g, pid);
  if (e >= g.s.eras.max) return null;
  const def = eraDef(g.data, e + 1);
  return def ? def.advance : null;
}

// Opções do cartão (opts.era, opts.eraMax) → o campo da partida, ou null (partida sem eras). A era inicial vai de 1
// à última; a última, da inicial ao máximo dos dados. Era 1 até a 1 é a partida de antes.
export function erasOption(data, opts) {
  const max = (data.eras && data.eras.max) || 1;
  const start = Math.max(1, Math.min(max, Math.round(Number(opts && opts.era) || 0)));
  const last = Math.max(start, Math.min(max, Math.round(Number(opts && opts.eraMax) || max)));
  if (!opts || !opts.era || (start === 1 && last === 1)) return null;
  return { start, max: last };
}

// Missão com a era fixa (rodada 48; capítulo 6, a Frente Ocidental): scenario.eras = { start, max }. A partida usa as
// regras das eras, sem o cartão da partida livre, com os blocos do capítulo por cima dos dados (core/state.js) e o
// começo do próprio cenário: applyEraStart só põe a era de cada um e as técnicas das eras de antes (fixed).
export function scenarioEras(scn) {
  if (!scn || !scn.eras) return null;
  const start = scn.eras.start, max = Math.max(start, scn.eras.max || start);
  return { start, max, fixed: true };
}

// O começo numa era depois da 1 (chamado por createGame, depois das obras e soldados do cenário): todas as técnicas
// das eras anteriores, menos as dos ramos que se excluem; os recursos, os trabalhadores, as obras e os soldados da era
// (data/eras.json, start). Na era 1, só a marca da era. As obras ficam em volta do centro, a do cais junto à água,
// e todos os lugares são escolhidos no quadro de cada cidade (para fora, do centro do mapa até ela): nos mapas de
// duas, de quatro e no anel, cada cidade recebe as obras na mesma posição em relação a si, a menos do arredondamento.
export function applyEraStart(g, map) {
  const n = g.s.eras.start, E = g.data.eras;
  const humans = g.s.players.filter((p) => p && !p.neutral);
  for (const p of humans) p.era = n;
  if (n <= 1) return;
  const st = (eraDef(g.data, n) || {}).start || {};
  const grant = Object.entries(E.items.techs).filter(([id, r]) => r[0] < n && g.data.techs[id] && !(g.data.techs[id].excludes || []).length).map(([id]) => id);
  const m = g.s.map, mid = m.rim ? { x: m.rim.x, y: m.rim.y } : { x: (m.w - 1) / 2, y: (m.h - 1) / 2 };
  for (const p of humans) {
    for (const id of grant) {
      p.techs[id] = true;
      for (const ef of g.data.techs[id].effects || []) if (ef.type === 'stage') p.stage = Math.max(p.stage, ef.value);
    }
    if (!g.s.eras.fixed) for (const [r, v] of Object.entries(st.resources || {})) p.resources[r] = v;
  }
  if (g.s.eras.fixed) return;   // missão com a era fixa (rodada 48): os recursos, as obras e os soldados são os do cenário
  // O quadro de cada cidade: os mesmos pontos, girados para ela. Cada lugar só serve se servir em todas as cidades ao
  // mesmo tempo (o recurso arredondado que fecha um ponto numa cidade o fecha para todas); só sem nenhum lugar comum a
  // obra procura o primeiro que sirva na própria cidade.
  const frames = humans.map((p) => {
    const at = map.starts[p.id - 1], ux = at.x - mid.x, uy = at.y - mid.y, l = Math.hypot(ux, uy) || 1;
    return { pid: p.id, c: { x: at.x, y: at.y }, spots: framedOffsets(ux / l, uy / l, 18) };
  });
  const count = frames.length ? frames[0].spots.length : 0;
  for (const type of st.buildings || []) {
    const def = g.data.buildings[type], half = (def.size - 1) / 2, water = !!def.needsWater;
    const at = (f, k) => ({ x: Math.round(f.c.x + f.spots[k].dx - half), y: Math.round(f.c.y + f.spots[k].dy - half) });
    const fits = (f, k) => Math.hypot(f.spots[k].dx, f.spots[k].dy) >= 3 + half && (() => { const s = at(f, k); return roomFor(m, s.x, s.y, def.size, water); })();
    let common = -1;
    for (let k = 0; k < count && common < 0; k++) if (frames.every((f) => fits(f, k))) common = k;
    for (const f of frames) {
      let k = common;
      if (k < 0) for (let j = 0; j < count && k < 0; j++) if (fits(f, j)) k = j;
      if (k >= 0) { const s = at(f, k); addEntity(g, makeBuilding(g, type, f.pid, s.x, s.y, true)); }
    }
  }
  const tileAt = (f, k) => ({ x: Math.round(f.c.x + f.spots[k].dx), y: Math.round(f.c.y + f.spots[k].dy) });
  const free = (f, k) => {
    if (Math.hypot(f.spots[k].dx, f.spots[k].dy) < 3) return false;
    const { x, y } = tileAt(f, k), j = y * m.w + x;
    return x >= 1 && y >= 1 && x < m.w - 1 && y < m.h - 1 && !m.occ[j] && m.terrain[j] !== 1 && m.terrain[j] !== 6;
  };
  const workers = (pid) => [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === pid && e.type === 'worker').length;
  const add = { worker: Math.max(0, (st.workers || 0) - Math.min(...frames.map((f) => workers(f.pid)))), ...(st.units || {}) };
  let k = 0;
  for (const [type, num] of Object.entries(add)) {
    for (let i = 0; i < num; i++) {
      while (k < count && !frames.every((f) => free(f, k))) k++;
      if (k >= count) break;
      for (const f of frames) { const t = tileAt(f, k); addEntity(g, makeUnit(g, type, f.pid, t.x + 0.5, t.y + 0.5)); }
      k++;
    }
  }
}

// Veios de carvão (rodada 38; data/eras.json, coal): nas partidas que podem chegar à era 6, cada cidade ganha os mesmos
// veios no quadro dela, de `from` a `to` tiles do início: o primeiro no primeiro ponto, servindo em todas as cidades ao
// mesmo tempo, em volta do qual cabem `count` veios a até `spread` tiles dele (no mapa pequeno, o que tem mais), como
// as obras do começo da era. Sem sorteio: o gerador do mapa
// não muda, e a partida que não chega à era 6 não tem veio nenhum. O chão tem de ser de construir, fora dos recursos,
// dos passos do relevo e de 3 tiles em volta de cada início. Devolve os nós novos, { type, x, y }.
// Os poços de petróleo da era 7 (rodada 40) usam a mesma conta com o bloco `oil` (C) e os veios já postos (prior), que
// ficam ocupados; sem esses dois argumentos, os veios saem iguais aos de antes.
export function coalSeams(map, data, C = (data.eras && data.eras.coal) || {}, prior = []) {
  const type = C.node || 'coalSeam', count = C.count || 5, from = C.from || 9, to = C.to || 13, spread = C.spread || 2.2;
  if (!data.nodes || !data.nodes[type]) return [];
  const w = map.w, h = map.h, taken = new Uint8Array(w * h);
  for (const nd of map.nodes) taken[nd.y * w + nd.x] = 1;
  for (const nd of prior) taken[nd.y * w + nd.x] = 1;
  for (const p of map.passes || []) for (let y = p.y - 2; y <= p.y + 2; y++) for (let x = p.x - 2; x <= p.x + 2; x++) if (x >= 0 && y >= 0 && x < w && y < h) taken[y * w + x] = 1;
  for (const s of map.starts) for (let y = s.y - 3; y <= s.y + 3; y++) for (let x = s.x - 3; x <= s.x + 3; x++) if (x >= 0 && y >= 0 && x < w && y < h) taken[y * w + x] = 1;
  const mid = map.rim ? { x: map.rim.x, y: map.rim.y } : { x: (w - 1) / 2, y: (h - 1) / 2 };
  const frames = map.starts.map((at) => {
    const ux = at.x - mid.x, uy = at.y - mid.y, l = Math.hypot(ux, uy) || 1;
    return { c: at, spots: framedOffsets(ux / l, uy / l, to).filter((s) => Math.hypot(s.dx, s.dy) >= from) };
  });
  const count0 = frames.length ? frames[0].spots.length : 0;
  const tileAt = (f, k) => ({ x: Math.round(f.c.x + f.spots[k].dx), y: Math.round(f.c.y + f.spots[k].dy) });
  const free = (f, k) => {
    const { x, y } = tileAt(f, k), i = y * w + x;
    return x >= 2 && y >= 2 && x < w - 2 && y < h - 2 && !taken[i] && TERRAIN_BUILDABLE[map.terrain[i]] && (!map.rim || Math.hypot(x - map.rim.x, y - map.rim.y) < map.rim.r - 3);
  };
  const out = [];
  const take = (f, k) => { const t = tileAt(f, k); taken[t.y * w + t.x] = 1; out.push({ type, x: t.x, y: t.y }); };
  // O veio em volta de um primeiro ponto: os pontos a até `spread` dele que servem em todas as cidades, sem dois no
  // mesmo tile. Fica o primeiro ponto em que cabe o veio inteiro (no mapa pequeno, o de mais pontos).
  const same = (f, a, b) => { const p = tileAt(f, a), q = tileAt(f, b); return p.x === q.x && p.y === q.y; };
  const cluster = (frs, anchor) => {
    const ks = [anchor], s0 = frs[0].spots[anchor];
    for (let k = 0; k < frs[0].spots.length && ks.length < count; k++) {
      if (k === anchor || Math.hypot(frs[0].spots[k].dx - s0.dx, frs[0].spots[k].dy - s0.dy) > spread) continue;
      if (!frs.every((f) => free(f, k)) || ks.some((j) => frs.some((f) => same(f, j, k)))) continue;
      ks.push(k);
    }
    return ks;
  };
  const bestCluster = (frs) => {
    let best = null;
    for (let k = 0; k < frs[0].spots.length; k++) {
      if (!frs.every((f) => free(f, k))) continue;
      const ks = cluster(frs, k);
      if (!best || ks.length > best.length) best = ks;
      if (ks.length >= count) break;
    }
    return best;
  };
  const common = count0 ? bestCluster(frames) : null;
  if (common) {
    for (const k of common) for (const f of frames) take(f, k);
    return out;
  }
  // Nenhum ponto comum: cada cidade procura os seus, na mesma ordem.
  for (const f of frames) {
    const ks = f.spots.length ? bestCluster([f]) : null;
    for (const k of ks || []) take(f, k);
  }
  return out;
}

// Era 10 (rodada 44; data/eras.json, uranium): as minas de urânio. A partida que começa na era 10 as tem desde o
// começo (createGame). Na que só pode chegar a ela, entram quando a primeira cidade chega (core/systems.js, na
// pesquisa da era), pela mesma conta dos veios, fora dos tiles ocupados naquela hora: construções, recursos, campos,
// trilhos, trincheiras, arame e unidades. Até lá, o mapa e a partida são os da partida que para na era 9: as minas
// postas desde o começo ocupavam tiles e mudavam a ordem das entidades, e as partidas das eras 7 a 9 entre IAs, que
// não sobem à 10, iam por outro caminho (medido: uma de quatro cidades da era 9 de 28,2 a 40 min).
export function placeUranium(g) {
  const s = g.s, C = g.data.eras && g.data.eras.uranium;
  if (!s.eras || s.eras.uranium || !C || s.eras.max < C.era) return [];
  s.eras.uranium = true;
  const m = s.map, prior = [];
  for (let i = 0; i < m.w * m.h; i++) if (m.occ[i] || m.walk[i] || (m.rail && m.rail[i]) || (m.cover && m.cover[i])) prior.push({ x: i % m.w, y: Math.floor(i / m.w) });
  for (const e of s.entities.values()) if (e.kind === 'unit' && !e.aboard) prior.push({ x: Math.floor(e.x), y: Math.floor(e.y) });
  const map = { w: m.w, h: m.h, terrain: m.terrain, starts: m.starts, passes: m.passes, rim: m.rim, nodes: [] };
  const mines = coalSeams(map, g.data, C, prior).map((nd) => addEntity(g, { kind: 'node', type: nd.type, owner: 0, x: nd.x, y: nd.y, amount: g.data.nodes[nd.type].amount }));
  if (mines.length) emit(g, { type: 'notify', player: 0, key: 'msg.uraniumFound', level: 'info', forAll: true });
  return mines;
}

// Pontos em volta da cidade até o raio r: anéis a cada meio tile, cada um com pontos a cerca de 1 tile um do outro,
// a partir da direção (ux, uy) de fora. Os pontos são os mesmos no quadro de cada cidade e só depois são girados para o
// mapa: a cidade girada recebe o mesmo ponto, a menos do arredondamento para o tile (uma grade de deslocamentos inteiros
// não gira junto, e a mesma obra saía até 2 tiles mais perto ou mais longe do centro numa cidade que na outra: medido).
export function framedOffsets(ux, uy, r) {
  const out = [];
  for (let d = 2; d <= r; d += 0.5) {
    const n = Math.max(8, Math.round(2 * Math.PI * d));
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n, a = d * Math.cos(t), b = d * Math.sin(t);
      out.push({ dx: a * ux - b * uy, dy: a * uy + b * ux });
    }
  }
  return out;
}

// Cabe uma obra de lado `size` em (x, y)? Chão de construir, sem nada em volta (margem de 1) e, para o cais, encostada
// na água.
export function roomFor(m, x, y, size, water) {
  let wet = !water;
  for (let ty = y - 1; ty <= y + size; ty++) for (let tx = x - 1; tx <= x + size; tx++) {
    if (tx < 1 || ty < 1 || tx >= m.w - 1 || ty >= m.h - 1) return false;
    const i = ty * m.w + tx, inside = tx >= x && ty >= y && tx < x + size && ty < y + size;
    if (inside) {
      if (m.occ[i] || (m.walk && m.walk[i]) || !TERRAIN_BUILDABLE[m.terrain[i]]) return false;
      if (m.dist[i] <= 1) wet = true;
    } else if (m.occ[i] && !water) return false;
  }
  return wet;
}

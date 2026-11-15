// Comércio por rotas (data/trade.json). Uma construção com `trade` — o Cais, o Mercado — escolhe
// um destino; o portador (`carrier`: barco de junco pela água, caravana de burros por terra)
// leva a carga de ida até a borda do mapa mais próxima, passa um tempo no estrangeiro (a viagem
// além do mapa é abstrata) e volta com a mercadoria. O portador é visível e pode ser retido:
// soldados rivais junto a ele o param e, passados alguns segundos seguidos, ficam com a carga.
// Na rota de Elam por barco a carga pode ser saqueada no destino. O cobre só entra por aqui.
//
// Estado: na construção, `route` (destino escolhido ou null), `boatId` (o portador em viagem,
// barco ou caravana) e `lastTrip` (tick da última chegada); no portador, `trade`: { quay, route,
// state: out|abroad|back, cargo, path, idx, timer, heldFor, held, raided, waiting }. O portador
// só existe durante a viagem: nasce na partida e some na chegada (parado, é a construção que o
// desenha) — assim uma construção sem rota não cria entidade nenhuma e não muda a ordem de
// criação das demais. `abroad` marca o portador fora do mapa (não se desenha nem enxerga). A
// caravana segue um caminho por terra (busca em largura sobre tiles passáveis, 4 vizinhos) e,
// quando um tile do caminho fecha (cheia nos vaus, obra), espera parada até ele abrir.

import { DT, TERRAIN } from './constants.js';
import { addEntity, removeEntity, makeUnit, center, emit } from './state.js';
import { canAfford, pay, tradeMult, boatSpeedMult, inChapter, trainSpeedMult, trainStopMult } from './rules.js';
import { isPassable, findPath } from './pathfinding.js';
import { boatsAground, droughtBoatMult } from './seasons.js';
import { seaClosed } from './navy.js';
import { nextFloat } from './rng.js';
import { inTruce } from './diplomacy.js';
import { cityEntities } from './provinces.js';
import { allied, hostile } from './teams.js';
import { eraState } from './eras.js';
import { relation, embassyOf } from './relations.js';

// Classes de unidade que só viajam pelo comércio: sem ordens, sem combate, retidas e não atacadas.
export const CARRIER_CLASSES = ['boat', 'caravan', 'train'];   // o trem é do capítulo 5
export function isCarrierClass(cls) { return CARRIER_CLASSES.includes(cls); }

export function isBoat(g, e) {
  return !!e && e.kind === 'unit' && g.data.units[e.type].class === 'boat';
}

export function isCarrierUnit(g, e) {
  return !!e && e.kind === 'unit' && isCarrierClass(g.data.units[e.type].class);
}

export function routeDef(g, id) {
  if (typeof id === 'string' && id.startsWith('embassy:')) return allyRouteDef(g, Number(id.slice(8)));
  return (id && g.data.trade && g.data.trade.routes[id]) || null;
}

// Diplomacia entre várias cidades (rodada 36, core/relations.js): a rota do Mercado até a própria embaixada na cidade
// aliada, 'embassy:<anfitrião>', feita do modelo 'embassy' de data/trade.json com o nome da cidade.
function allyRouteDef(g, host) {
  const tpl = g.data.trade && g.data.trade.routes.embassy, p = g.s.players[host];
  return tpl && p ? { ...tpl, host, nameKey: 'route.embassy.' + p.faction } : null;
}
export function isAllyRoute(id) { return typeof id === 'string' && id.startsWith('embassy:'); }

export function routesOf(g, b) {
  const def = g.data.buildings[b.type];
  const faction = g.s.players[b.owner] ? g.s.players[b.owner].faction : null;
  const out = def && def.trade ? def.trade.routes.filter((id) => { const r = g.data.trade.routes[id]; return inChapter(g, r) && (!r.factions || r.factions.includes(faction)) && (!r.network || !!g.s.network) && eraState(g, b.owner, r) === 'on'; }) : [];   // rotas de um capítulo só (Magan e Meluhha, no 2) ou de uma facção (a peregrinação do mansa); na partida com eras, as da era do dono (data/eras.json)
  // Diplomacia entre várias cidades (rodada 36): o Mercado ganha uma rota por embaixada própria em cidade aliada.
  const tpl = g.data.trade && g.data.trade.routes.embassy;
  if (g.s.relations && def && def.trade && def.trade.carrier === 'caravan' && tpl && inChapter(g, tpl) && eraState(g, b.owner, tpl) === 'on') {
    for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'embassy' && e.owner === b.owner && e.host && relation(g, b.owner, e.host) === 'alliance') out.push('embassy:' + e.host);
  }
  return out;
}

// Classe de portador de uma unidade em viagem: 'boat', 'caravan' ou 'train' (capítulo 5).
function carrierClassOf(g, u) {
  const c = g.data.units[u.type].class;
  return c === 'caravan' || c === 'train' ? c : 'boat';
}

// Portador de uma construção de comércio: 'boat' (Cais), 'caravan' (Mercado) ou 'train' (Estação, capítulo 5).
export function carrierOf(g, b) {
  const def = g.data.buildings[b.type];
  return def && def.trade && def.trade.carrier ? def.trade.carrier : 'boat';
}

// Tipo de unidade do portador: a primeira unidade dos dados com a classe do portador.
function carrierUnitType(g, carrier) {
  for (const [id, u] of Object.entries(g.data.units)) if (u.class === carrier) return id;
  return null;
}

export function boatOf(g, b) {
  const u = b.boatId ? g.s.entities.get(b.boatId) : null;
  return u && !u.dead && isCarrierUnit(g, u) ? u : null;
}
export { boatOf as carrierUnitOf };

function isWater(m, x, y) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return false;
  const t = m.terrain[y * m.w + x];
  return t === TERRAIN.WATER || t === TERRAIN.FORD;
}

// Tile de água encostado no cais, o mais perto do centro dele: onde o barco atraca. Empates
// são desfeitos pela distância ao centro do mapa, para que os dois lados do mapa (rotação de
// 180°) tenham o mesmo ponto de partida e a mesma duração de viagem.
export function quayWaterTile(g, b) {
  return adjacentTile(g, b, (m, x, y) => isWater(m, x, y));
}

// Tile de terra passável encostado ao mercado, pelo mesmo critério: de onde a caravana parte.
export function landStartTile(g, b) {
  return adjacentTile(g, b, (m, x, y) => isPassable(m, x, y, b.owner));
}

function adjacentTile(g, b, test) {
  const m = g.s.map, c = center(b), mx = m.w / 2, my = m.h / 2;
  let best = null, bestD = Infinity, bestM = Infinity;
  for (let y = b.y - 1; y <= b.y + b.size; y++) {
    for (let x = b.x - 1; x <= b.x + b.size; x++) {
      if (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size) continue;
      if (!test(m, x, y)) continue;
      const d = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y), dm = Math.hypot(x + 0.5 - mx, y + 0.5 - my);
      if (d < bestD - 1e-9 || (Math.abs(d - bestD) < 1e-9 && dm < bestM)) { bestD = d; bestM = dm; best = { x, y }; }
    }
  }
  return best;
}

// Caminho pela água do cais até a borda do mapa mais próxima (busca em largura, 8 vizinhos:
// num meandro apertado, duas fileiras do rio podem se tocar só pela diagonal). Null quando a
// água do cais não leva a borda nenhuma. A ordem dos vizinhos é espelhada para a metade de
// baixo do mapa: num mapa simétrico por rotação de 180°, dois cais espelhados ganham caminhos
// espelhados (o barco enxerga os mesmos tiles de cada lado, e as duas IAs decidem igual).
const WATER_DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const LAND_DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
export function seaPath(g, b) {
  return edgePath(g, quayWaterTile(g, b), WATER_DIRS, (m, x, y) => isWater(m, x, y));
}

// Diplomacia entre várias cidades (rodada 36): por terra, do Mercado até encostar na embaixada do dono na cidade aliada
// (A* com os portões do dono abertos). O caminho leva `dest`, a embaixada, onde a caravana para à vista durante a estada.
function embassyPath(g, b, host) {
  const emb = embassyOf(g, b.owner, host), start = landStartTile(g, b);
  if (!emb || !start) return null;
  const pts = findPath(g.s.map, start.x, start.y, { x0: emb.x, y0: emb.y, x1: emb.x + emb.size - 1, y1: emb.y + emb.size - 1, touch: true }, 9000, b.owner);
  if (!pts || pts.partial) return null;
  const path = [{ x: start.x + 0.5, y: start.y + 0.5 }, ...pts];
  path.dest = emb.id;
  return path;
}

// O que a viagem traz de volta: o `get` da rota; na rota da embaixada, o cobre cresce com o caminho (perTile por tile).
export function routeYield(g, b, routeId) {
  const route = routeDef(g, routeId);
  if (!route) return null;
  if (!route.ally) return route.get;
  const path = carrierPath(g, b, routeId);
  return path ? { copper: Math.round(route.get.copper + route.perTile * pathLength(path)) } : { ...route.get };
}

// Caminho por terra do mercado até a borda do mapa mais próxima (4 vizinhos: a caravana não
// corta quinas de construções). Null quando não há saída — cercado por água, cheia nos vaus.
export function landPath(g, b) {
  return edgePath(g, landStartTile(g, b), LAND_DIRS, (m, x, y) => isPassable(m, x, y, b.owner));   // portões próprios abrem caminho
}

export function carrierPath(g, b, routeId = b.route) {
  const c = carrierOf(g, b);
  if (c === 'train') return railPath(g, b, routeId);
  if (isAllyRoute(routeId)) return c === 'caravan' ? embassyPath(g, b, Number(routeId.slice(8))) : null;
  return c === 'caravan' ? landPath(g, b) : seaPath(g, b);
}

// Trem (capítulo 5): segue os trilhos prontos (map.rail, 8 vizinhos) da estação até o destino da rota —
// `to` é o tipo da cidade (`city.kind`, como 'port'), alcançada a 1 tile do trilho, ou 'edge', a borda do
// mapa (o resto da viagem é abstrato, como o do barco). Primeiro só por trilhos próprios; sem caminho, por
// quaisquer trilhos, e os tiles alheios pagam pedágio ao dono (railTolls). O caminho leva `dest`: o id da
// cidade de chegada (null na borda).
const RAIL_DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export function railPath(g, b, routeId = b.route) {
  const m = g.s.map;
  if (!m.rail || !b) return null;
  const route = routeDef(g, routeId), to = (route && route.to) || 'edge', w = m.w, h = m.h;
  let goal = null;
  if (to !== 'edge') {
    goal = new Map();
    for (const c of cityEntities(g)) {
      if (c.city.kind !== to) continue;
      for (let y = c.y - 1; y <= c.y + c.size; y++) for (let x = c.x - 1; x <= c.x + c.size; x++) {
        const i = y * w + x;
        if (x >= 0 && y >= 0 && x < w && y < h && !goal.has(i)) goal.set(i, c.id);
      }
    }
  }
  const isGoal = (i, x, y) => (goal ? goal.has(i) : railEdge(m, x, y));   // a borda: o trilho não vai à primeira fileira (rules.placementStatus)
  for (const any of g.s.eras ? [false] : [false, true]) {   // era 6 (rodada 38): só pelos trilhos próprios, sem pedágio (o mapa livre não tem libras)
    const ok = (i) => m.rail[i] !== 0 && (any || m.rail[i] === b.owner);
    const came = new Int32Array(w * h).fill(-1), queue = [];
    for (let y = b.y - 1; y <= b.y + b.size; y++) for (let x = b.x - 1; x <= b.x + b.size; x++) {   // trilhos encostados na estação, numa ordem fixa
      if (x < 0 || y < 0 || x >= w || y >= h || (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size)) continue;
      const i = y * w + x;
      if (!ok(i) || came[i] !== -1) continue;
      came[i] = i;
      queue.push(i);
    }
    let found = -1;
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head], x = i % w, y = (i - x) / w;
      if (isGoal(i, x, y)) { found = i; break; }
      for (const [dx, dy] of RAIL_DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (dx && dy && (ok(y * w + nx) || ok(ny * w + x))) continue;   // na quina em L o trem segue o desenho dos trilhos (pelos lados), sem cortar o canto
        const j = ny * w + nx;
        if (came[j] !== -1 || !ok(j)) continue;
        came[j] = i;
        queue.push(j);
      }
    }
    if (found < 0) continue;
    const out = [];
    for (let i = found; ; i = came[i]) { out.push({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 }); if (came[i] === i) break; }
    out.reverse();
    out.dest = goal ? goal.get(found) : null;
    return out;
  }
  return null;
}

// A borda para o trilho: a segunda fileira do quadrado (o trilho não vai à primeira) ou, no mapa em anel da era 6
// (rodada 38), a faixa de 2,5 tiles antes da orla de montes, onde ainda há chão de construir.
export function railEdge(m, x, y) {
  return m.rim ? Math.hypot(x - m.rim.x, y - m.rim.y) >= m.rim.r - 2.5 : x <= 1 || y <= 1 || x >= m.w - 2 || y >= m.h - 2;
}

// Pedágio de uma viagem (ida e volta) pelos trilhos alheios do caminho, por dono: { pid: libras }.
// Ficha "O pedágio de Simpasture": a S&DR cobrava a tarifa cheia do carvão que seguia para a Clarence.
export function railTolls(g, pid, path) {
  const m = g.s.map, per = (g.data.trade.train && g.data.trade.train.toll) || 0, out = {};
  if (!path || !m.rail || !per) return out;
  for (const pt of path) {
    const o = m.rail[Math.floor(pt.y) * m.w + Math.floor(pt.x)];
    if (o && o !== pid) out[o] = (out[o] || 0) + 2 * per;
  }
  for (const k of Object.keys(out)) out[k] = Math.ceil(out[k]);
  return out;
}

// A borda do mapa: a primeira e a última fileira do quadrado ou, no mapa em anel (rodada 33), o último tile antes da orla
// de montes, à mesma distância de todas as cidades (core/map-ring.js).
export function atEdge(m, x, y) {
  return m.rim ? Math.hypot(x - m.rim.x, y - m.rim.y) >= m.rim.r - 1 : x === 0 || y === 0 || x === m.w - 1 || y === m.h - 1;
}

// No anel (rodada 33), o caminho mais curto de verdade até a orla: 8 vizinhos, a diagonal valendo √2 (o portador anda
// pela distância de verdade, followPath). Com a busca em largura, a caravana (4 vizinhos) da cidade voltada para uma
// diagonal andava até 41% mais que a da voltada para um eixo, e o barco (8 vizinhos) o contrário; nos mapas de duas e
// de quatro cidades todas olham para uma diagonal, e a busca de antes fica. A caravana não corta a quina de uma obra:
// a diagonal só passa com os dois lados livres. O barco segue podendo passar pela diagonal (meandro apertado).
function edgePathRing(g, start, test, corners) {
  const m = g.s.map, w = m.w, h = m.h;
  const ok = (x, y) => x >= 0 && y >= 0 && x < w && y < h && test(m, x, y);
  const dist = new Float64Array(w * h).fill(Infinity), came = new Int32Array(w * h).fill(-1);
  const s0 = start.y * w + start.x, heap = [];
  const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < heap.length && less(heap[l], heap[s])) s = l; if (r < heap.length && less(heap[r], heap[s])) s = r; if (s === i) break; [heap[i], heap[s]] = [heap[s], heap[i]]; i = s; } } return top; };
  dist[s0] = 0; came[s0] = s0; push([0, s0]);
  let found = -1;
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const x = i % w, y = (i - x) / w;
    if (atEdge(m, x, y)) { found = i; break; }
    for (const [dx, dy] of WATER_DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!ok(nx, ny)) continue;
      if (dx && dy && corners && (!ok(x + dx, y) || !ok(x, y + dy))) continue;
      const j = ny * w + nx, nd = d + (dx && dy ? Math.SQRT2 : 1);
      if (nd < dist[j]) { dist[j] = nd; came[j] = i; push([nd, j]); }
    }
  }
  if (found < 0) return null;
  const out = [];
  for (let i = found; came[i] !== i; i = came[i]) out.push({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
  out.push({ x: start.x + 0.5, y: start.y + 0.5 });
  out.reverse();
  return out;
}

// Comprimento de um caminho em tiles, pela distância de verdade entre os pontos.
export function pathLength(path) {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return s;
}

function edgePath(g, start, dirsBase, test) {
  const m = g.s.map;
  if (!start) return null;
  if (m.rim) return edgePathRing(g, start, test, dirsBase === LAND_DIRS);
  const w = m.w, h = m.h;
  const dirs = start.y >= h / 2 ? dirsBase.map(([dx, dy]) => [-dx, -dy]) : dirsBase;
  const came = new Int32Array(w * h).fill(-1);
  const queue = [start.y * w + start.x];
  came[queue[0]] = queue[0];
  let found = -1;
  for (let head = 0; head < queue.length && found < 0; head++) {
    const i = queue[head], x = i % w, y = (i - x) / w;
    if (atEdge(m, x, y)) { found = i; break; }
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (!test(m, nx, ny)) continue;
      const j = ny * w + nx;
      if (came[j] !== -1) continue;
      came[j] = i;
      queue.push(j);
    }
  }
  if (found < 0) return null;
  const out = [];
  for (let i = found; came[i] !== i; i = came[i]) out.push({ x: (i % w) + 0.5, y: Math.floor(i / w) + 0.5 });
  out.push({ x: start.x + 0.5, y: start.y + 0.5 });
  out.reverse();
  return out;
}

// Velocidade do portador (tiles/s): o barco com Betume e o mercador-chefe; a caravana a sua.
function carrierSpeed(g, pid, carrier) {
  const data = g.data.trade;
  if (carrier === 'train') return data.train.speed * trainSpeedMult(g, pid);   // capítulo 5: cavalos, depois a locomotiva
  const slow = (g.data.units[carrierUnitType(g, carrier)] || {}).carrierSpeedMult;   // capítulo 5: a barcaça e a carroça andam mais devagar
  if (slow) return (carrier === 'caravan' ? (data.caravan ? data.caravan.speed : 1.5) : data.boat.speed) * slow * boatSpeedMult(g, pid);
  if (carrier === 'caravan') return (data.caravan ? data.caravan.speed : 1.5) * boatSpeedMult(g, pid);
  return data.boat.speed * boatSpeedMult(g, pid) * droughtBoatMult(g);   // seca seguida: rio baixo
}

function carrierTurnaround(g, carrier) {
  const data = g.data.trade;
  if (carrier === 'train') return data.train.turnaround;
  return carrier === 'caravan' && data.caravan ? data.caravan.turnaround : data.boat.turnaround;
}

// Duração aproximada de uma viagem (s): ida e volta até a borda, mais a estada no destino.
export function tripTime(g, b, routeId) {
  const route = routeDef(g, routeId), path = carrierPath(g, b, routeId);
  if (!route || !path) return null;
  const carrier = carrierOf(g, b);
  const len = g.s.map.rim ? pathLength(path) : path.length - 1;   // no anel, a distância de verdade (rodada 33)
  return Math.round(2 * len / carrierSpeed(g, b.owner, carrier) + route.away * (carrier === 'train' ? trainStopMult(g, b.owner) : 1) + carrierTurnaround(g, carrier));
}

// Tile de água onde o barco atracado seria desenhado (ver quayWaterTile); exportado para a
// interface e os testes.
export { quayWaterTile as dockTile };

// Soldado rival mais perto de um ponto, até `radius` (nenhum na trégua: ninguém retém portadores).
export function blockerNear(g, pid, x, y, radius) {
  if (inTruce(g)) return null;
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || allied(g, e.owner, pid) || e.owner === 0 || e.abroad) continue;   // o soldado aliado (rodada 33) não fecha o cais nem retém o barco
    if (g.s.relations && !hostile(g, e.owner, pid)) continue;   // nem o de uma cidade em paz (rodada 36)
    const cls = g.data.units[e.type].class;
    if (cls === 'civilian' || cls === 'siege' || isCarrierClass(cls)) continue;
    const d = Math.hypot(e.x - x, e.y - y);
    if (d <= radius && d < bestD) { bestD = d; best = e; }
  }
  return best;
}

// Validade de escolher uma rota numa construção de comércio (interface e IA usam os mesmos motivos).
export function routeStatus(g, pid, b, id) {
  if (!b || b.kind !== 'building' || b.owner !== pid || !b.complete || !routesOf(g, b).includes(id) || !routeDef(g, id)) return { ok: false, reasons: [{ key: 'why.badRoute' }] };
  if (b.route === id) return { ok: false, active: true, reasons: [{ key: 'why.routeActive' }] };
  const reasons = [];
  const once = routeDef(g, id).once;
  if (once && g.s.players[pid].techs[once]) reasons.push({ key: 'why.routeDone' });
  if (!carrierPath(g, b, id)) reasons.push({ key: carrierOf(g, b) === 'train' ? 'why.noRailRoute' : carrierOf(g, b) === 'caravan' ? 'why.noLandRoute' : 'why.noSeaRoute' });
  if (carrierOf(g, b) === 'boat' && boatsAground(g)) reasons.push({ key: 'why.riverLow' });
  if (carrierOf(g, b) === 'boat' && seaClosed(g)) reasons.push({ key: 'why.seaClosed' });
  return { ok: reasons.length === 0, reasons };
}

// Fase do portador de uma construção, para a interface: 'docked' quando não há viagem.
export function boatState(u) {
  const T = u && u.trade;
  if (!T) return 'docked';
  return T.held ? 'held' : T.waiting ? 'waiting' : T.state;
}

// ------------------------------------------------------------------ cais e mercado

// A cada tick, na construção pronta sem portador fora: decide a partida da próxima viagem.
export function updateQuay(g, b) {
  if (!g.data.trade || !b.complete) return;
  if (boatOf(g, b)) return;                       // viagem em curso
  b.boatId = null;
  if (!b.route) { b.tradeBlocked = false; if (b.aground) b.aground = false; return; }
  const route = routeDef(g, b.route);
  if (!route) { b.route = null; return; }
  const carrier = carrierOf(g, b);
  if (g.s.tick - (b.lastTrip || 0) < carrierTurnaround(g, carrier) * 10) return;   // descarga e carga
  if (carrier === 'boat' && (boatsAground(g) || seaClosed(g))) {    // último ano de seca: o barco fica no cais, a rota continua escolhida
    if (!b.aground) { b.aground = true; const at = center(b); emit(g, { type: 'notify', player: b.owner, key: seaClosed(g) ? 'msg.portsClosed' : 'msg.boatsAground', level: 'warn', x: at.x, y: at.y }); }
    return;
  }
  if (b.aground) b.aground = false;
  const p = g.s.players[b.owner];
  if (!canAfford(p, route.give)) return;          // espera juntar a carga de ida
  const c = center(b);
  if ((p.siege && p.siege.active) || blockerNear(g, b.owner, c.x, c.y, g.data.trade.block.quayRadius)) {   // cidade sitiada: nenhuma rota parte
    if (!b.tradeBlocked) { b.tradeBlocked = true; emit(g, { type: 'notify', player: b.owner, key: 'msg.tradeBlocked', level: 'warn', x: c.x, y: c.y }); }
    return;
  }
  b.tradeBlocked = false;
  const path = carrierPath(g, b, b.route);
  if (!path) {
    if (!b.noSea) { b.noSea = true; emit(g, { type: 'notify', player: b.owner, key: carrier === 'train' ? 'msg.noRailRoute' : carrier === 'caravan' ? 'msg.noLandRoute' : 'msg.noSeaRoute', level: 'warn', x: c.x, y: c.y }); }
    return;
  }
  const type = carrierUnitType(g, carrier);
  if (!type) return;
  // Capítulo 5: pelos trilhos alheios, o pedágio sai junto com a carga (railTolls).
  const tolls = carrier === 'train' ? railTolls(g, b.owner, path) : null;
  const tollSum = tolls ? Object.values(tolls).reduce((a, v) => a + v, 0) : 0;
  if (tollSum && !canAfford(p, { ...route.give, pounds: (route.give.pounds || 0) + tollSum })) return;
  pay(p, route.give);
  for (const [o, v] of Object.entries(tolls || {})) {
    p.resources.pounds -= v;
    p.stats.tollsOut = (p.stats.tollsOut || 0) + v;
    const op = g.s.players[o];
    if (op) { op.resources.pounds = (op.resources.pounds || 0) + v; op.stats.tollsIn = (op.stats.tollsIn || 0) + v; }
  }
  if (route.absent) p.absent = true;   // capítulo 3: o rei parte em peregrinação
  const unit = addEntity(g, makeUnit(g, type, b.owner, path[0].x, path[0].y));
  unit.trade = { quay: b.id, route: b.route, state: 'out', cargo: { ...route.give }, path, idx: 1, timer: 0, heldFor: 0, held: false, raided: false, waiting: false, sent: g.s.tick };
  if (path.dest) unit.trade.dest = path.dest;   // capítulo 5: a cidade de chegada do trem
  b.boatId = unit.id;
  emit(g, { type: 'notify', player: b.owner, key: carrier === 'train' ? 'msg.trainLeft' : carrier === 'caravan' ? 'msg.caravanLeft' : 'msg.boatSailed', params: { route: route.nameKey, cargo: unit.trade.cargo }, level: 'info', quiet: true });
}

// ------------------------------------------------------------------ barco e caravana

export function updateBoat(g, u) {
  const T = u.trade;
  const quay = T ? g.s.entities.get(T.quay) : null;
  if (!T || !quay || quay.dead || quay.owner !== u.owner) {   // construção perdida: o portador some
    if (T && routeDef(g, T.route) && routeDef(g, T.route).absent) g.s.players[u.owner].absent = false;
    removeEntity(g, u);
    return;
  }
  const data = g.data.trade;
  const carrier = carrierClassOf(g, u);
  // Rota da embaixada (rodada 36): aliança desfeita ou embaixada caída, a caravana volta com o que levava.
  if (isAllyRoute(T.route) && T.state !== 'back') {
    const emb = T.dest ? g.s.entities.get(T.dest) : null;
    if (!emb || emb.dead || relation(g, u.owner, Number(T.route.slice(8))) !== 'alliance') {
      u.abroad = false;
      T.state = 'back'; T.path = T.path.slice(0, Math.max(1, T.idx)).reverse(); T.idx = 1; T.timer = 0;
    }
  }
  switch (T.state) {
    case 'out':
    case 'back': {
      const blocker = carrier === 'train' ? null : blockerNear(g, u.owner, u.x, u.y, data.block.radius);   // o trem não é retido
      if (blocker) {
        T.heldFor += DT;
        if (!T.held) { T.held = true; emit(g, { type: 'notify', player: u.owner, key: carrier === 'caravan' ? 'msg.caravanHeld' : 'msg.boatHeld', level: 'warn', x: u.x, y: u.y }); }
        if (T.cargo && T.heldFor >= data.block.seizeAfter) seize(g, u, blocker.owner);
        return;
      }
      T.held = false; T.heldFor = 0;
      if (carrier === 'caravan' && T.idx < T.path.length) {
        // Caminho fechado adiante (vau na cheia, obra): a caravana espera parada.
        const wp = T.path[T.idx];
        if (!isPassable(g.s.map, Math.floor(wp.x), Math.floor(wp.y), u.owner)) {
          if (!T.waiting) { T.waiting = true; emit(g, { type: 'notify', player: u.owner, key: 'msg.caravanWaiting', level: 'warn', quiet: true, x: u.x, y: u.y }); }
          return;
        }
        T.waiting = false;
      }
      if (!followPath(u, carrierSpeed(g, u.owner, carrier))) return;
      if (T.state === 'out') { T.state = 'abroad'; T.timer = 0; if (!T.dest) u.abroad = true; arrive(g, u); return; }   // o trem que para numa cidade do mapa continua à vista
      deliver(g, u, quay);
      return;
    }
    case 'abroad': {
      T.timer += DT;
      const route = routeDef(g, T.route);
      if (T.timer < (route ? route.away * (carrier === 'train' ? trainStopMult(g, u.owner) : 1) : 30)) return;
      u.abroad = false;
      // A troca acontece lá: a carga de ida vira a de volta — salvo saque no destino (Elam).
      if (route && route.raid && nextFloat(g.s.rng) < route.raid) { T.cargo = null; T.raided = true; }
      else if (route) {
        const mult = tradeMult(g, u.owner);
        T.cargo = {};
        const price = route.price ? (T.price ?? 1) : 1;   // capítulo 5: o preço que o porto pagava na chegada
        if (route.ally) T.cargo.copper = Math.round((route.get.copper + route.perTile * pathLength(T.path)) * mult);   // rodada 36: mais cobre quanto mais longe
        else for (const r of Object.keys(route.get)) T.cargo[r] = Math.round(route.get[r] * mult * price);
      } else T.cargo = null;
      T.state = 'back'; T.path = T.path.slice().reverse(); T.idx = 1; T.timer = 0;
      return;
    }
    default: removeEntity(g, u);
  }
}

// Chegada ao destino: a carga de ida sai do jogo e conta como exportada (stats.exported; a vitória do
// capítulo 5 lê). Na rota com `price`, o porto de chegada (T.dest) paga pelo preço de agora, que baixa
// com a carga entregue (data/trade.json, train.price; volta devagar em core/provinces.js). Ficha "O
// carvão em Stockton": de 18 para 8 xelins e meio a tonelada em pouco mais de um ano.
function arrive(g, u) {
  const T = u.trade, p = g.s.players[u.owner], route = routeDef(g, T.route);
  if (!route || !T.cargo) return;
  const st = (p.stats.exported ||= {});
  for (const r of Object.keys(T.cargo)) st[r] = (st[r] || 0) + T.cargo[r];
  if (!route.price) return;
  const city = T.dest ? g.s.entities.get(T.dest) : null, P = g.data.trade.train && g.data.trade.train.price;
  if (!city || !city.city || !P) return;
  const pr = (city.city.price ||= {}), v = pr[route.price] ?? 1;
  T.price = v;
  pr[route.price] = Math.max(P.min, v - P.swing * (T.cargo[route.price] || 0) / 100);
}

// Avança pelos pontos do caminho; true ao chegar ao fim.
function followPath(u, speed) {
  const T = u.trade;
  let budget = speed * DT;
  while (budget > 0 && T.idx < T.path.length) {
    const wp = T.path[T.idx], dx = wp.x - u.x, dy = wp.y - u.y, d = Math.hypot(dx, dy);
    if (d > 1e-3) u.face = dx - dy >= 0 ? 1 : -1;
    if (d <= budget) { u.x = wp.x; u.y = wp.y; budget -= d; T.idx++; }
    else { u.x += (dx / d) * budget; u.y += (dy / d) * budget; budget = 0; }
  }
  return T.idx >= T.path.length;
}

// Carga apreendida por quem reteve o portador: passa aos estoques dele; o portador volta vazio.
function seize(g, u, captor) {
  const T = u.trade, victim = g.s.players[u.owner], cp = g.s.players[captor];
  const cargo = T.cargo;
  if (cp) {
    for (const r of Object.keys(cargo)) cp.resources[r] += cargo[r];
    cp.stats.seized = (cp.stats.seized || 0) + 1;
    emit(g, { type: 'notify', player: captor, key: 'msg.cargoTaken', params: { cargo }, level: 'good', x: u.x, y: u.y });
    emit(g, { type: 'seized', player: captor, from: u.owner, route: T.route, cargo });
  }
  victim.stats.plundered = (victim.stats.plundered || 0) + 1;
  emit(g, { type: 'notify', player: u.owner, key: 'msg.cargoSeized', params: { cargo }, level: 'warn', x: u.x, y: u.y });
  emit(g, { type: 'plundered', player: u.owner, route: T.route, how: 'seized', by: captor });
  T.cargo = null; T.raided = false; T.held = false; T.heldFor = 0;
  if (T.state === 'out') { T.path = T.path.slice(0, T.idx).reverse(); T.idx = 1; T.state = 'back'; }
}

// Chegada: descarrega (ou registra o saque) e para — o portador some até a próxima partida.
function deliver(g, u, quay) {
  const T = u.trade, p = g.s.players[u.owner], c = center(quay);
  const route = routeDef(g, T.route);
  if (T.cargo) {
    for (const r of Object.keys(T.cargo)) {
      p.resources[r] += T.cargo[r];
      p.stats.imported[r] = (p.stats.imported[r] || 0) + T.cargo[r];
    }
    p.stats.traded++;
    emit(g, { type: 'notify', player: u.owner, key: { train: 'msg.trainDone', caravan: 'msg.caravanDone' }[carrierClassOf(g, u)] || 'msg.tradeDone', params: { cargo: T.cargo, route: route ? route.nameKey : '' }, level: 'info', quiet: true, x: c.x, y: c.y });
    emit(g, { type: 'trade', player: u.owner, route: T.route, cargo: T.cargo });
  } else if (T.raided) {
    p.stats.plundered = (p.stats.plundered || 0) + 1;
    emit(g, { type: 'notify', player: u.owner, key: 'msg.cargoRaided', params: { route: route ? route.nameKey : '' }, level: 'warn', x: c.x, y: c.y });
    emit(g, { type: 'plundered', player: u.owner, route: T.route, how: 'raid' });
  }
  if (route && route.absent) p.absent = false;
  if (route && route.once) {   // a peregrinação volta uma vez só, com o que trouxe (data/trade.json)
    p.techs[route.once] = true;
    quay.route = null;
    if (route.loyalty) for (const b of g.s.provinces ? cityEntities(g) : []) if (b.owner === u.owner) b.city.loyalty = Math.min(g.data.provinces.loyalty.max, b.city.loyalty + route.loyalty);
    emit(g, { type: 'notify', player: u.owner, key: route.returnKey || 'msg.tradeDone', params: { route: route.nameKey }, level: 'good', x: c.x, y: c.y });
  }
  quay.lastTrip = g.s.tick;
  quay.boatId = null;
  removeEntity(g, u);
}

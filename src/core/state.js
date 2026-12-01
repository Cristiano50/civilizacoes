// Estado da partida e operações básicas sobre entidades.
// Um "game" é { s: estado serializável, data: conteúdo carregado, events: [] }.

import { SAVE_VERSION, GAIA, TERRAIN, RESOURCES, GATHERED } from './constants.js';
import { isPassable, nearestFreeTile } from './pathfinding.js';
import { generateMap, generateMap4, scaledTemplate } from './map.js';
import { generateMapRing } from './map-ring.js';
import { tuneTemplate } from './map-library.js';
import { enrichRelief } from './relief.js';
import { tacticalRelief } from './tactical-relief.js';
import { generateRegionMap } from './map-region.js';
import { teamPlan } from './teams.js';
import { setupProvinces, applyScenarioStart, placeWorks } from './provinces.js';
import { setupNetwork } from './network.js';
import { dataForChapter } from './chapters.js';
import { hashString } from './rng.js';
import { resolveConduct } from './conducts.js';
import { dataForEras, erasOption, scenarioEras, applyEraStart, coalSeams, roomFor } from './eras.js';
import { freshSpace } from './space.js';
import { freshChips, freshMarket } from './chips.js';
import { relationsOption, setupRelations } from './relations.js';
import { civsOption } from './civs.js';

// Estado diplomático entre as duas cidades (core/diplomacy.js): trégua, tributo, fronteira
// jurada, propostas em viagem ou à espera, juramentos rompidos, desconfiança e dívidas.
export function defaultDiplomacy() {
  return { truceUntil: 0, truceEnded: 0, treaty: null, tribute: null, proposals: [], nextId: 1, broken: {}, distrust: {}, cooldown: {}, debts: {}, sworn: {}, truces: 0 };
}

export function createGame(baseData, scenarioId, opts = {}) {
  const scn = baseData.scenarios[scenarioId];
  if (!scn) throw new Error(`Cenário desconhecido: ${scenarioId}`);
  // Eras (rodada 35; core/eras.js): só a partida livre do capítulo 1 e as salas do multijogador, com opts.era.
  // Capítulo 6 (rodada 48): a missão com a era fixa no cenário (core/eras.js, scenarioEras), com os nomes do capítulo.
  const eras = scenarioEras(scn) || (scn.mode === 'alternative' && scn.chapter === 1 && scn.map && scn.map.kind === 'procedural' ? erasOption(baseData, opts) : null);
  const data = dataForChapter(eras ? dataForEras(baseData) : baseData, scn.chapter, scn.region);   // do capítulo 3 em diante, os nomes da região
  const seed = (opts.seed ?? scn.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
  // Variante de mapa (modo livre): sobrepõe rio e pântanos ao modelo do cenário.
  let variant = opts.map && scn.mapVariants && scn.mapVariants[opts.map] ? { ...scn.map, ...scn.mapVariants[opts.map] } : scn.map;
  if (variant.relief && opts.relief !== 'hills') variant = { ...variant, relief: null };   // cristas com passos quando o cartão pede; colinas transitáveis são acrescentadas abaixo
  const size = Math.max(opts.size || 0, scn.map.minSize || 0);   // quatro jogadores (rodada 30): no mínimo o Grande
  if (size && scn.map.kind === 'procedural') variant = variant.ring ? { ...variant, size } : scaledTemplate(variant, size);   // modo livre: mapa médio, grande ou enorme (core/map.js); o anel desenha tudo a partir do tamanho
  // Rodada 55 (core/map-library.js): os ajustes do mapa escolhido no ambiente de mapas e, nos mapas criados, a semente do
  // desenho, separada da semente da partida; sem eles o mapa sai como antes, da semente da partida.
  if (opts.mapTune && scn.map.kind === 'procedural') variant = tuneTemplate(variant, opts.mapTune);
  const mapSeed = scn.map.kind === 'procedural' && Number.isFinite(opts.mapSeed) ? opts.mapSeed >>> 0 : seed;
  const map = variant.rivers ? generateRegionMap(variant, mapSeed) : variant.ring ? generateMapRing(variant, mapSeed) : variant.players === 4 ? generateMap4(variant, mapSeed) : generateMap(variant, mapSeed);   // capítulo 2: região com vários rios e o mar; quatro jogadores: simetria de 90°; de 3 a 10 (rodada 33): o anel
  if(opts.relief==='tactical'&&scn.mode==='alternative'&&scn.map.kind==='procedural')tacticalRelief(map,mapSeed);
  else if(opts.relief!=='flat')enrichRelief(map,mapSeed,variant,scn.map.kind==='procedural');
  // Era 6 (rodada 38; core/eras.js): só a partida que pode chegar a ela tem os veios de carvão e a grade dos trilhos.
  const steam = !!eras && eras.max >= 6;
  // Capítulo 7 (rodada 49): a corrida espacial não usa carvão nem urânio; o mapa fica com as jazidas do cenário e os poços
  // de petróleo das eras.
  const race = !!scn.space || !!scn.chips;   // capítulo 8 (rodada 50): a corrida dos chips também fica sem carvão, urânio e petróleo
  const coal = steam && !race ? coalSeams(map, data) : [];
  // Era 7 (rodada 40): os poços de petróleo, postos depois dos veios e fora deles, só na partida que pode chegar a ela.
  const oil = !!eras && eras.max >= 7 && data.eras.oil && !scn.chips ? coalSeams(map, data, data.eras.oil, coal) : [];
  // Era 8 (rodada 41): na partida que pode chegar a ela, os mesmos poços com mais petróleo (data/eras.json, oil.amountByMax).
  const oilBy = (data.eras && data.eras.oil && data.eras.oil.amountByMax) || {};
  const oilAmount = eras ? Object.keys(oilBy).map(Number).filter((k) => k <= eras.max).sort((a, b) => b - a).map((k) => oilBy[k])[0] : undefined;
  if (oilAmount) for (const nd of oil) nd.amount = oilAmount;
  // Era 10 (rodada 44): as minas de urânio, postas depois dos veios e dos poços e fora deles, na partida que começa nela;
  // na que só pode chegar a ela, quando a primeira cidade chega (core/eras.js, placeUranium).
  const atomStart = !!eras && !!data.eras.uranium && eras.start >= data.eras.uranium.era;
  const uranium = atomStart && !race ? coalSeams(map, data, data.eras.uranium, [...coal, ...oil]) : [];
  if (atomStart) eras.uranium = true;   // as minas já estão: placeUranium não as põe de novo
  const nodes = steam ? [...map.nodes, ...coal, ...oil, ...uranium] : map.nodes;
  const s = {
    version: SAVE_VERSION,
    scenarioId,
    mode: scn.mode,
    seed,
    difficulty: opts.difficulty || 'normal',
    tick: 0,
    rng: { s: hashString('sim:' + seed) },
    nextId: 1,
    map: {
      w: map.w, h: map.h, terrain: map.terrain, dist: map.dist,
      labels: map.labels, starts: map.starts, kind: scn.map.kind,
      guedena: map.guedena ? { ...map.guedena } : variant.guedena ? { ...variant.guedena } : null,   // planície disputada (x, y, r); a ilha do lago tem a sua
      version: 0,                                                 // sobe a cada canal escavado e na cheia
      occVersion: 0,                                              // sobe a cada construção ou recurso que entra ou sai e na cheia: invalida destinos inalcançáveis
      occ: new Int32Array(map.w * map.h),
      walk: new Int32Array(map.w * map.h),   // construção pisável (campo) em cada tile (rodada 33): não ocupa o caminho, mas impede outra obra em cima
      gate: new Int16Array(map.w * map.h),   // dono do portão em cada tile (0 = nenhum): só ele passa (pathfinding.isPassable)
      scale: new Int16Array(map.w * map.h),  // dono do engenho encostado a cada tile de muralha (0 = nenhum): a infantaria dele passa (systems.updateScale)
      climb: new Uint8Array(map.w * map.h),  // passo de quem sobe por esse tile, em % (data/units.json, bloco scale)
      ...(scn.chapter === 5 || steam ? { rail: new Uint8Array(map.w * map.h) } : {}),   // capítulo 5 e era 6: trilhos prontos, com o dono de cada tile (0 = nenhum; core/trade.js railPath)
      ...(eras && eras.max >= 8 ? { cover: new Uint8Array(map.w * map.h) } : {}),   // era 8 (rodada 41): 1 trincheira, 2 arame farpado em cada tile (setOcc); não vai ao salvamento
      riverDist: map.dist.slice(),   // distância à água de origem (rio e canais do modelo): é ela que alaga (core/seasons.js)
      flood: false,                  // cheia em vigor: vaus fechados
      ...(map.hill ? { hill: map.hill, passes: map.passes } : {}),   // relevo (rodada 31): colinas (1 = colina) e os passos das cristas, com a colina de cada um
      ...(map.rim ? { rim: map.rim, symmetry: map.symmetry } : {}),   // mapa em anel (rodada 33): a orla do disco é a borda; N setores girados
      ...(eras ? { shallow: true } : {}),   // partida com eras (rodada 35): os navios passam pelos vaus (pathfinding.isPassable)
    },
    ...(eras ? { eras } : {}),   // eras (rodada 35): { start, max } — core/eras.js
    season: null,           // fase do ano em vigor (core/seasons.js)
    guedena: null,          // { owner, counts, held } — preenchido pela simulação
    diplomacy: defaultDiplomacy(),
    entities: new Map(),
    players: [null],
    winner: null,
    victoryType: null,
    commandLog: [],
  };
  const g = { s, data, events: [] };

  // Civilizações (rodada 37; core/civs.js): a facção de cada vaga, com a civilização dela; sem governante para ninguém.
  const civs = civsOption(baseData, scn, opts);
  scn.players.forEach((p, i) => {
    const id = i + 1;
    s.players.push(createPlayer(g, id, civs ? { ...p, faction: civs[i].faction, ruler: null } : p, scn, civs ? { ...opts, rulers: [] } : opts));
    if (civs) s.players[id].civ = civs[i].civ;
  });
  if (civs) s.civs = true;
  // Transição de perspectiva: o humano conduz outro jogador do cenário (2 = Umma); quem era
  // o humano passa ao controlador que aquele jogador tinha (a IA). O resto não muda: as duas
  // cidades seguem as mesmas regras, cada uma com o governante da missão.
  const persp = opts.perspective || 1;
  const human = s.players.findIndex((p) => p && p.controller === 'human');
  if (human > 0 && persp !== human && s.players[persp]) {
    s.players[human].controller = s.players[persp].controller;
    s.players[persp].controller = 'human';
  }
  // Equipes (rodada 30; de 3 a 10 cidades, rodada 33): todos contra todos é o padrão, cada um a própria equipe; nos
  // outros modos os aliados ficam lado a lado (core/teams.js, teamPlan). No mapa de quatro, 'duo' junta 1 e 2 contra 3 e 4.
  const plan = opts.teams ? teamPlan(scn.players.length, opts.teams) : null;
  if (plan) plan.forEach((t, i) => { s.players[i + 1].team = t; });
  // Conduta da IA (rodada 29; data/conducts.json): a partida livre passa opts.conduct, o id de uma conduta ou
  // 'random' (sorteada pela semente, um sorteio por jogador da IA). Sem ela, a IA das campanhas.
  if (opts.conduct) for (const p of s.players) if (p && p.controller === 'ai') { const c = resolveConduct(data, opts.conduct, seed, p.id); if (c) p.conduct = c; }

  for (const nd of nodes) {
    addEntity(g, { kind: 'node', type: nd.type, owner: GAIA, x: nd.x, y: nd.y, amount: nd.amount ?? data.nodes[nd.type].amount });
  }

  scn.players.forEach((p, i) => {
    const id = i + 1;
    const st = map.starts[i];
    const center = addEntity(g, makeBuilding(g, 'center', id, st.x - 1, st.y - 1, true));
    // Trabalhadores iniciais do lado de fora do mapa, espelhados como o próprio mapa (com quatro, girados).
    const o = st.y > map.h / 2 ? 1 : -1;
    for (let k = 0; k < scn.start.workers; k++) {
      let dx = o * (k % 2 ? 2 : -2), dy = o * (2 + (k >> 1));
      if (map.starts.length === 4) { dx = k % 2 ? 2 : -2; dy = 2 + (k >> 1); for (let r = 0; r < i; r++) [dx, dy] = [-dy, dx]; }
      if (map.rim) {   // anel: para fora, na direção da cidade, e para os lados
        const ux = st.x - map.rim.x, uy = st.y - map.rim.y, l = Math.hypot(ux, uy) || 1, side = k % 2 ? 2 : -2, out = 2 + (k >> 1);
        dx = Math.round((side * -uy + out * ux) / l); dy = Math.round((side * ux + out * uy) / l);
      }
      const pos = nearestFreeTile(s.map, st.x + dx, st.y + dy);
      addEntity(g, makeUnit(g, 'worker', id, pos.x + 0.5, pos.y + 0.5));
    }
    center.rally = null;
  });
  // Capítulo 2: as cidades da região e o jogador neutro que guarda as independentes; depois,
  // o que cada lado já tem no começo (scenario.start: técnicas, obras, soldados).
  if (variant.cities) {
    const nid = s.players.length;
    s.players.push({ ...createPlayer(g, nid, { faction: scn.neutralFaction || data.provinces.neutralFaction, controller: 'none' }, scn, opts), neutral: true });
    setupProvinces(g, variant, nid);
  }
  applyScenarioStart(g, scn, map);
  if (eras) applyEraStart(g, map);   // a era de cada um e, depois da 1, o que a cidade já tem nela
  if (variant.works) placeWorks(g, variant.works);   // capítulo 6 (rodada 48): as linhas de trincheira e de arame que já existiam
  if (variant.sites) placeSites(g, variant.sites);   // capítulo 7 (rodada 49): as estações terrenas que já existiam
  if (scn.space) for (const p of s.players) if (p && !p.neutral) p.space = freshSpace();   // a corrida espacial (core/space.js)
  if (scn.chips) { for (const p of s.players) if (p && !p.neutral) p.chips = freshChips(); s.chips = freshMarket(); }   // capítulo 8 (rodada 50): a corrida dos chips (core/chips.js)
  // Diplomacia entre várias cidades (rodada 36, core/relations.js): na partida livre do capítulo 1 com três cidades ou
  // mais, quando o cartão pede (opts.diplomacy 'free'); depois das obras do começo, para as embaixadas não tomarem o lugar delas.
  if (scn.mode === 'alternative' && scn.chapter === 1 && scn.map && scn.map.kind === 'procedural' && relationsOption(opts, scn.players.length)) setupRelations(g);
  setupNetwork(g, scn);   // capítulo 3: estradas e mercadores
  return g;
}

// Capítulo 7 (rodada 49): obras prontas em pontos do mapa (map.sites: { type, owner, x, y }), como a estação terrena do
// outro lado do oceano. Se o ponto exato não cabe, a primeira vaga em anéis de até 6 tiles em volta dele.
export function placeSites(g, sites) {
  const m = g.s.map;
  for (const st of sites) {
    const def = g.data.buildings[st.type], size = def.size, water = !!def.needsWater;
    let at = null;
    for (let r = 0; r <= 6 && !at; r++) for (let dy = -r; dy <= r && !at; dy++) for (let dx = -r; dx <= r && !at; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = Math.round(st.x) + dx, y = Math.round(st.y) + dy;
      if (roomFor(m, x, y, size, water)) at = { x, y };
    }
    if (at) addEntity(g, makeBuilding(g, st.type, st.owner, at.x, at.y, true));
  }
}

function createPlayer(g, id, p, scn, opts = {}) {
  const n = g.s.map.w * g.s.map.h;
  return {
    id,
    faction: p.faction,
    controller: p.controller,
    ruler: pickRuler(g.data, p, (opts.rulers || [])[id - 1]),   // governante da partida (data/rulers.json): o da missão ou o escolhido no modo livre
    aiLevel: p.aiLevel || undefined,  // nível próprio da IA, quando a missão o fixa
    resources: { ...Object.fromEntries(RESOURCES.map((r) => [r, 0])), ...scn.start.resources, ...(p.resources || {}) },   // cobre começa em zero: só vem pelo Cais; p.resources: o que a missão dá só a este lado
    techs: {},
    legacyTechs: [],      // técnicas herdadas da missão anterior (custo e tempo menores; core/progress.js)
    decrees: {},          // grupo → { id, since (tick) }
    posts: {},            // cargo (data/people.json) → { person (id ou null), since (tick) }
    contact: false,       // já avistou uma construção rival (difusão por contato)
    stage: 1,
    explored: scn.reveal ? new Uint8Array(n).fill(1) : new Uint8Array(n),   // capítulo 5: as companhias conheciam o terreno (levantamentos para os trilhos)
    visible: new Uint8Array(n),
    seen: new Set(),
    defeated: false,
    hungry: false,
    upkeepTimer: 0,
    monumentHold: 0,
    stats: {
      gathered: { ...Object.fromEntries(GATHERED.map((r) => [r, 0])), ...(g.s.map.rail && g.s.eras ? { coal: 0 } : {}), ...(g.s.eras && g.s.eras.max >= 7 ? { oil: 0 } : {}), ...(g.s.eras && g.s.eras.max >= 10 ? { uranium: 0 } : {}) }, imported: { wood: 0, copper: 0 }, exported: {},   // era 6 (rodada 38): o carvão dos veios também conta; era 7 (rodada 40), o petróleo dos poços
      trained: 0, lost: 0, killed: 0, traded: 0, seized: 0, plundered: 0, tributePaid: 0, tributeReceived: 0, oathsBroken: 0, repelled: 0, counterAttacks: 0, breaches: 0,
    },
  };
}

export function makeUnit(g, type, owner, x, y) {
  const def = g.data.units[type];
  const u = { kind: 'unit', type, owner, x, y, hp: def.hp, order: null, path: null, pathIdx: 0, carry: null, cd: 0, idleT: 0 };
  if (def.class === 'ship') u.ship = true;   // navega só na água (core/navy.js)
  return u;
}

export function makeBuilding(g, type, owner, x, y, complete = false) {
  const def = g.data.buildings[type];
  const b = {
    kind: 'building', type, owner, x, y, size: def.size,
    hp: complete ? def.hp : Math.max(1, Math.round(def.hp * 0.1)),
    complete, progress: complete ? def.buildTime : 0,
    queue: [], rally: null,
  };
  if (def.farm) b.salt = 0;   // salinização acumulada (0–1)
  if (def.trade) { b.route = null; b.boatId = null; }   // cais: destino escolhido e o barco dele (core/trade.js)
  return b;
}

export function addEntity(g, e) {
  e.id = g.s.nextId++;
  g.s.entities.set(e.id, e);
  setOcc(g, e, e.id);
  return e;
}

export function removeEntity(g, e) {
  setOcc(g, e, 0);
  if (e.lean) releaseScale(g, e);
  g.s.entities.delete(e.id);
  e.dead = true;
}

export function blocksTiles(g, e) {
  if (e.kind === 'node') return true;
  if (e.kind === 'building') return !g.data.buildings[e.type].walkable;
  return false;
}

export function setOcc(g, e, val) {
  // Construção pisável (campo, rodada 33): marcada à parte em map.walk, para a obra nova não procurar campo entidade por
  // entidade (rules.placementStatus e a IA, em cada tile candidato). Não muda o caminho nem occVersion.
  if (e.kind === 'building' && g.data.buildings[e.type].walkable) {
    const { w, walk, cover } = g.s.map, def = g.data.buildings[e.type];
    const mark = cover && (def.trench ? 1 : def.slow ? 2 : 0);   // era 8 (rodada 41): a trincheira e o arame (rules.moveSpeed, systems.attackDamage)
    if (walk) for (let y = e.y; y < e.y + e.size; y++) for (let x = e.x; x < e.x + e.size; x++) {
      const i = y * w + x;
      if (val) { walk[i] = val; if (mark) cover[i] = mark; } else if (walk[i] === e.id) { walk[i] = 0; if (mark) cover[i] = 0; }
    }
    return;
  }
  if (!blocksTiles(g, e)) return;
  g.s.map.occVersion = (g.s.map.occVersion || 0) + 1;
  const { w, occ, gate } = g.s.map;
  const size = e.kind === 'building' ? e.size : 1;
  const isGate = !!gate && e.kind === 'building' && !!g.data.buildings[e.type].gate;   // portão: passagem só para o dono
  for (let y = e.y; y < e.y + size; y++) for (let x = e.x; x < e.x + size; x++) { occ[y * w + x] = val; if (isGate) gate[y * w + x] = val ? e.owner : 0; }
}

export function rebuildOcc(g) {
  g.s.map.occ.fill(0);
  if (g.s.map.walk) g.s.map.walk.fill(0);
  if (g.s.map.cover) g.s.map.cover.fill(0);
  if (g.s.map.gate) g.s.map.gate.fill(0);
  if (g.s.map.scale) { g.s.map.scale.fill(0); g.s.map.climb.fill(0); }
  for (const e of g.s.entities.values()) { setOcc(g, e, e.id); if (e.lean) markScale(g, e, true); }
}

// Engenho encostado a um tramo (u.lean = { i: tile, x, y: onde ficou o pé }; systems.updateScale):
// marca ou desmarca o tile para a infantaria do dono. A grade não vai para o salvamento (rebuildOcc).
export function markScale(g, u, on) {
  const m = g.s.map;
  if (!m.scale) return;
  m.scale[u.lean.i] = on ? u.owner : 0;
  m.climb[u.lean.i] = on ? g.data.units[u.type].scale.climb : 0;
  m.occVersion = (m.occVersion || 0) + 1;
}

// O engenho deixa o tramo (ordem nova, queda dele ou do tramo): o tile se fecha, o engenho volta
// ao pé e quem estava subindo desce para o tile livre mais próximo (ordem de criação: determinista).
export function releaseScale(g, u) {
  if (!u.lean) return;
  const m = g.s.map, { i, x, y } = u.lean;
  markScale(g, u, false);
  delete u.lean;
  if (m.occ[i] === 0) return;   // o tramo caiu: o tile já está livre
  const tx = i % m.w, ty = (i - tx) / m.w;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || Math.floor(e.x) !== tx || Math.floor(e.y) !== ty) continue;
    if (e === u && isPassable(m, Math.floor(x), Math.floor(y), u.owner)) { u.x = x; u.y = y; continue; }
    const t = nearestFreeTile(m, tx, ty, 6, e.owner);
    if (t) { e.x = t.x + 0.5; e.y = t.y + 0.5; e.path = null; e.pathKey = null; }
  }
}

export function entitySize(e) {
  return e.kind === 'building' ? e.size : e.kind === 'node' ? 1 : 0;
}

export function center(e) {
  if (e.kind === 'unit') return { x: e.x, y: e.y };
  const sz = entitySize(e);
  return { x: e.x + sz / 2, y: e.y + sz / 2 };
}

// Distância de um ponto à borda da entidade (0 se estiver dentro).
export function distTo(px, py, e) {
  if (e.kind === 'unit') return Math.hypot(px - e.x, py - e.y);
  const sz = entitySize(e);
  const dx = Math.max(e.x - px, 0, px - (e.x + sz));
  const dy = Math.max(e.y - py, 0, py - (e.y + sz));
  return Math.hypot(dx, dy);
}

export function tileOf(v) { return Math.floor(v); }

export function terrainAt(g, x, y) {
  const m = g.s.map;
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return TERRAIN.WATER;
  return m.terrain[y * m.w + x];
}

// O jogador humano da partida (1 quando não há nenhum: partidas de teste e IA × IA).
export function humanPid(g) {
  const i = g.s.players.findIndex((p) => p && p.controller === 'human');
  return i > 0 ? i : 1;
}

export function playerEntities(g, pid, kind) {
  const out = [];
  for (const e of g.s.entities.values()) if (e.owner === pid && (!kind || e.kind === kind)) out.push(e);
  return out;
}

export function emit(g, ev) {
  g.events.push(ev);
}

export function gameTime(g) {
  return g.s.tick / 10;
}

// Governante da partida: o escolhido no modo livre (opts.rulers, um por jogador) ou o da missão
// (data/scenarios.json), desde que seja da facção do jogador; senão, nenhum.
function pickRuler(data, p, chosen) {
  const id = chosen || p.ruler || null;
  const r = id && data.rulers ? data.rulers.rulers[id] : null;
  return r && r.faction === p.faction ? id : null;
}

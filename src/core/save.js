// Salvamento versionado. O formato é JSON; grades são compactadas em RLE.
// Dados derivados (ocupação, visibilidade, distância à água) são recalculados.

import { SAVE_VERSION, RESOURCES } from './constants.js';
import { waterDistance } from './map.js';
import { rebuildOcc, defaultDiplomacy } from './state.js';
import { updateFog } from './systems.js';
import { hashString } from './rng.js';
import { dataForChapter } from './chapters.js';
import { dataForEras } from './eras.js';
import { markRoads } from './network.js';

// Migrações: chave = versão de origem; função converte o objeto para versão+1.
const MIGRATIONS = {
  // 1 → 2: jogadores ganham decretos (nenhum em vigor) e a marca de contato com o rival.
  1: (obj) => {
    for (const p of obj.players) { p.decrees = p.decrees || {}; p.contact = !!p.contact; }
    obj.version = 2;
    return obj;
  },
  // 2 → 3: estado diplomático (sem acordos em vigor) e contadores de tributo por jogador.
  2: (obj) => {
    obj.diplomacy = obj.diplomacy || defaultDiplomacy();
    for (const p of obj.players) { p.stats.tributePaid ||= 0; p.stats.tributeReceived ||= 0; p.stats.oathsBroken ||= 0; }
    obj.version = 3;
    return obj;
  },
  // 3 → 4: cobre (zero em estoque) e rotas do cais: a troca ligada vira a rota das montanhas
  // (comida por madeira, a mesma de antes); o barco nasce na primeira partida.
  3: (obj) => {
    for (const p of obj.players) {
      p.resources.copper ||= 0;
      p.stats.imported ||= { wood: 0, copper: 0 };
      p.stats.seized ||= 0; p.stats.plundered ||= 0;
    }
    for (const e of obj.entities) {
      if (e.kind !== 'building' || e.type !== 'quay') continue;
      e.route = e.tradeOff ? null : 'mountains';
      e.boatId = null;
      delete e.tradeOff; delete e.tradeTimer;
    }
    obj.version = 4;
    return obj;
  },
  // 4 → 5: estações. A fase em vigor é recalculada do relógio no primeiro tick; a distância ao
  // rio de origem não existe no arquivo antigo e passa a ser a distância à água de agora
  // (canais escavados antes contam como rio: aproximação, só para partidas antigas).
  4: (obj) => {
    obj.season = null;
    obj.version = 5;
    return obj;
  },
};

export function rleEncode(arr) {
  const out = [];
  let prev = arr[0], count = 0;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === prev) count++;
    else { out.push(prev + ':' + count); prev = arr[i]; count = 1; }
  }
  out.push(prev + ':' + count);
  return out.join(',');
}

export function rleDecode(str, n, Type = Uint8Array) {
  const arr = new Type(n);
  let i = 0;
  for (const part of str.split(',')) {
    const [v, c] = part.split(':').map(Number);
    arr.fill(v, i, i + c);
    i += c;
  }
  if (i !== n) throw new Error('save: grade com tamanho inválido');
  return arr;
}

// Caminhos em andamento também são salvos, para que carregar e continuar
// produza exatamente a mesma simulação que não ter salvo.
function cloneEntity(e) {
  return JSON.parse(JSON.stringify(e));
}

export function toSaveObject(g) {
  const s = g.s;
  return {
    format: 'civ-legado-save',
    version: SAVE_VERSION,
    scenarioId: s.scenarioId,
    valley: !!s.valley,
    mode: s.mode,
    seed: s.seed,
    difficulty: s.difficulty,
    tick: s.tick,
    rng: { ...s.rng },
    nextId: s.nextId,
    winner: s.winner,
    victoryType: s.victoryType,
    map: { w: s.map.w, h: s.map.h, kind: s.map.kind, labels: s.map.labels, starts: s.map.starts, guedena: s.map.guedena || null, terrain: rleEncode(s.map.terrain), riverDist: rleEncode(s.map.riverDist || s.map.dist), occVersion: s.map.occVersion || 0, ...(s.map.rail ? { rail: rleEncode(s.map.rail) } : {}), ...(s.map.hill ? { hill: rleEncode(s.map.hill), passes: s.map.passes || [] } : {}), ...(s.map.rim ? { rim: s.map.rim, symmetry: s.map.symmetry } : {}), ...(s.map.shallow ? { shallow: true } : {}) },
    season: s.season ? { ...s.season } : null,
    floodWarningYear: s.floodWarningYear || 0,
    guedena: s.guedena ? JSON.parse(JSON.stringify(s.guedena)) : null,
    diplomacy: JSON.parse(JSON.stringify(s.diplomacy || defaultDiplomacy())),
    players: s.players.slice(1).map((p) => ({
      ...p,
      explored: rleEncode(p.explored),
      visible: rleEncode(p.visible),
      seen: [...p.seen],
      resources: { ...p.resources },
      techs: { ...p.techs },
      stats: JSON.parse(JSON.stringify(p.stats)),
    })),
    entities: [...s.entities.values()].map(cloneEntity),
    ...(s.projectiles?.length ? {projectiles:JSON.parse(JSON.stringify(s.projectiles))} : {}),
    ...(s.gas?.length ? { gas: JSON.parse(JSON.stringify(s.gas)) } : {}),   // era 8 (rodada 41): as nuvens de gás (systems.updateGas)
    ai: s.ai ? JSON.parse(JSON.stringify(s.ai)) : {},
    campaign: s.campaign ? JSON.parse(JSON.stringify(s.campaign)) : null,
    pending: JSON.parse(JSON.stringify(g.pending || [])),
    ...(s.network ? { network: JSON.parse(JSON.stringify(s.network)) } : {}),   // capítulo 3: estradas e mercadores
    ...(s.provinces ? { provinces: JSON.parse(JSON.stringify(s.provinces)) } : {}),   // capítulo 2: as cidades (as demais partidas não ganham o campo)
    ...(s.visit ? { visit: { ...s.visit } } : {}),   // Japão: o navio de fora ancorado (rules.visitFor)
    ...(s.eras ? { eras: { ...s.eras } } : {}),   // eras (rodada 35): a inicial e a última (core/eras.js); a de cada um vai no jogador
    ...(s.relations ? { relations: JSON.parse(JSON.stringify(s.relations)) } : {}),   // diplomacia entre várias cidades (rodada 36, core/relations.js)
    ...(s.chips ? { chips: JSON.parse(JSON.stringify(s.chips)) } : {}),   // capítulo 8 (rodada 50, core/chips.js): a encomenda aberta, as entregues e os choques
    ...(s.civs ? { civs: true } : {}),   // civilizações (rodada 37, core/civs.js): a de cada um vai no jogador
  };
}

export function serialize(g) {
  return JSON.stringify(toSaveObject(g));
}

export function migrate(obj) {
  if (obj.format !== 'civ-legado-save') throw new Error('save: arquivo não reconhecido');
  while (obj.version < SAVE_VERSION) {
    const m = MIGRATIONS[obj.version];
    if (!m) throw new Error(`save: sem migração da versão ${obj.version}`);
    obj = m(obj);
  }
  if (obj.version > SAVE_VERSION) throw new Error('save: versão mais nova que o jogo');
  return obj;
}

export function deserialize(data, json) {
  const obj = migrate(typeof json === 'string' ? JSON.parse(json) : json);
  const n = obj.map.w * obj.map.h;
  const terrain = rleDecode(obj.map.terrain, n);
  const s = {
    version: SAVE_VERSION,
    scenarioId: obj.scenarioId,
    valley: !!obj.valley,
    mode: obj.mode,
    seed: obj.seed,
    difficulty: obj.difficulty,
    tick: obj.tick,
    rng: { ...obj.rng },
    nextId: obj.nextId,
    winner: obj.winner,
    victoryType: obj.victoryType,
    map: {
      w: obj.map.w, h: obj.map.h, kind: obj.map.kind, labels: obj.map.labels, starts: obj.map.starts,
      guedena: obj.map.guedena || null, version: 0, occVersion: 0,
      terrain, dist: waterDistance(terrain, obj.map.w, obj.map.h), occ: new Int32Array(n), walk: new Int32Array(n), gate: new Int16Array(n), scale: new Int16Array(n), climb: new Uint8Array(n),
      riverDist: obj.map.riverDist ? rleDecode(obj.map.riverDist, n, Int16Array) : waterDistance(terrain, obj.map.w, obj.map.h),
      flood: !!(obj.season && obj.season.flood),
      ...(obj.map.rail ? { rail: rleDecode(obj.map.rail, n) } : {}),   // capítulo 5: trilhos prontos
      ...(obj.map.hill ? { hill: rleDecode(obj.map.hill, n), passes: obj.map.passes || [] } : {}),   // relevo (rodada 31)
      ...(obj.map.rim ? { rim: obj.map.rim, symmetry: obj.map.symmetry } : {}),   // mapa em anel (rodada 33)
      ...(obj.map.shallow ? { shallow: true } : {}),   // eras (rodada 35): navios nos vaus
      ...(obj.eras && obj.eras.max >= 8 ? { cover: new Uint8Array(n) } : {}),   // era 8 (rodada 41): trincheira e arame, refeitos por rebuildOcc
    },
    season: obj.season || null,
    floodWarningYear: obj.floodWarningYear || 0,
    guedena: obj.guedena || null,
    diplomacy: obj.diplomacy || defaultDiplomacy(),
    entities: new Map(),
    ...(obj.projectiles ? {projectiles:obj.projectiles} : {}),
    ...(obj.gas ? { gas: obj.gas } : {}),
    players: [null],
    ai: obj.ai || {},
    campaign: obj.campaign || null,
    commandLog: [],
    ...(obj.network ? { network: obj.network } : {}),
    ...(obj.provinces ? { provinces: obj.provinces } : {}),
    ...(obj.visit ? { visit: { ...obj.visit } } : {}),
    ...(obj.eras ? { eras: { ...obj.eras } } : {}),
    ...(obj.relations ? { relations: obj.relations } : {}),
    ...(obj.chips ? { chips: obj.chips } : {}),
    ...(obj.civs ? { civs: true } : {}),
  };
  for (const p of obj.players) {
    s.players.push({
      ...p,
      resources: { ...Object.fromEntries(RESOURCES.map((r) => [r, 0])), ...p.resources },   // recursos novos (capítulo 5) começam em zero num arquivo antigo
      decrees: p.decrees || {},
      posts: p.posts || {},
      legacyTechs: p.legacyTechs || [],
      contact: !!p.contact,
      explored: rleDecode(p.explored, n),
      visible: p.visible ? rleDecode(p.visible, n) : new Uint8Array(n),
      seen: new Set(p.seen),
    });
  }
  const recomputeFog = !obj.players[0].visible;
  for (const e of obj.entities) {
    const ent = JSON.parse(JSON.stringify(e));
    s.entities.set(ent.id, ent);
  }
  const scnOf = data.scenarios[obj.scenarioId] || {};   // capítulo 6 (rodada 48): as eras com os nomes do capítulo por cima
  const g = { s, data: dataForChapter(s.eras ? dataForEras(data) : data, scnOf.chapter, scnOf.region), events: [], pending: obj.pending || [] };
  rebuildOcc(g);
  if (s.network) markRoads(g);
  g.s.map.occVersion = obj.map.occVersion || 0;   // a reconstrução da ocupação subiu o contador: volta ao valor salvo (determinismo)
  if (recomputeFog) updateFog(g);
  return g;
}

// Impressão digital do estado relevante (usada em testes de determinismo).
export function stateHash(g) {
  const o = toSaveObject(g);
  for (const p of o.players) delete p.lastAlert;
  return hashString(JSON.stringify(o)).toString(16);
}


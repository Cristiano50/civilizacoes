// Regras puras: custos, população, pré-requisitos, modificadores e fertilidade.
// Funções sem efeitos colaterais (exceto pay/refund), fáceis de testar.

import { RESOURCES, TERRAIN, TERRAIN_BUILDABLE, HUNGER_PENALTY, SALT_YIELD, GUEDENA_FERTILITY, GUEDENA_BONUS } from './constants.js';
import { farmSeasonMult, farmWaterDist, droughtFoodPrice } from './seasons.js';
import { hostile } from './teams.js';
import { eraState } from './eras.js';
import { lotCostMult } from './chips.js';

// Quem domina Gu'edena (mais fazendas prontas na planície) colhe mais em todos os campos.
const GUEDENA_EFFECT = { type: 'gatherMult', resource: 'farm', add: GUEDENA_BONUS };

// Difusão por contato: tecnologia que o rival já tem e que se "conhece" por contato
// custa e demora menos (DESIGN.md §7).
const CONTACT_COST_MULT = 0.8, CONTACT_TIME_MULT = 0.75;

export function countBuildings(g, pid, type, completeOnly = false) {
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.owner === pid && e.type === type && (!completeOnly || e.complete)) n++;
  }
  return n;
}

export function getCost(g, pid, kind, type) {
  const def = kind === 'building' ? g.data.buildings[type] : kind === 'unit' ? g.data.units[type]
    : kind === 'decree' ? g.data.decrees.decrees[type] : kind === 'post' ? g.data.people.posts[type] : g.data.techs[type];
  const base = def.cost || {};
  let mult = 1;
  if (kind === 'building' && def.costGrowth) {
    // Diques e decretos mudam quantas vêm sem acréscimo e quanto cada extra encarece.
    const free = def.costGrowth.freeCount + sumAdd(g, pid, (ef) => ef.type === 'costGrowthFree' && ef.building === type);
    const extra = countBuildings(g, pid, type) - free;
    if (extra > 0) mult += extra * def.costGrowth.perExtra * prodMult(g, pid, (ef) => ef.type === 'costGrowthMult' && ef.building === type);
  }
  if (kind === 'building') mult *= prodMult(g, pid, (ef) => ef.type === 'buildingCostMult' && (ef.building === type || ef.building === 'all'));
  if (kind === 'unit') mult *= prodMult(g, pid, (ef) => ef.type === 'unitCostMult' && ef.unit === type);
  if (kind === 'tech' && (knownByContact(g, pid, type) || knownByLegacy(g, pid, type))) mult *= CONTACT_COST_MULT;
  if (kind === 'decree') mult *= prodMult(g, pid, (ef) => ef.type === 'decreeCostMult' && (!ef.group || ef.group === def.group));   // com grupo (o sanga): só os decretos daquele grupo
  const out = {};
  // Um recurso só pode sair mais barato por tipo de coisa (Olaria: o barro das construções).
  // Capítulo 8 (rodada 50, core/chips.js): o lote encarece na restrição de materiais e gasta menos água com a reciclagem.
  for (const r of RESOURCES) if (base[r]) out[r] = Math.round(base[r] * mult * prodMult(g, pid, (ef) => ef.type === 'costResMult' && ef.kind === kind && ef.resource === r) * (kind === 'unit' ? lotCostMult(g, pid, type, r) : 1));
  return out;
}

export function canAfford(player, cost) {
  return RESOURCES.every((r) => (player.resources[r] || 0) >= (cost[r] || 0));
}

export function missing(player, cost) {
  const out = {};
  for (const r of RESOURCES) {
    const m = (cost[r] || 0) - (player.resources[r] || 0);
    if (m > 0) out[r] = Math.ceil(m);
  }
  return out;
}

export function pay(player, cost) {
  for (const r of RESOURCES) player.resources[r] -= cost[r] || 0;
}

export function refund(player, cost, frac = 1) {
  for (const r of RESOURCES) player.resources[r] += Math.floor((cost[r] || 0) * frac);
}

export function popUsed(g, pid) {
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.owner !== pid) continue;
    if (e.kind === 'unit') n += g.data.units[e.type].pop;
    else if (e.kind === 'building') {
      for (const q of e.queue) if (q.kind === 'unit') n += g.data.units[q.type].pop;
      const def = g.data.buildings[e.type];
      if (def.hands && e.complete) n += millHands(g, pid, def);   // capítulo 5: os braços de cada fábrica pronta
    }
  }
  return n;
}

export function popCap(g, pid) {
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.owner === pid && e.complete) n += g.data.buildings[e.type].popCap || 0;
  }
  // Avanços e decretos podem abrigar mais gente (Realeza de Kish: +10).
  return Math.min(n + sumAdd(g, pid, (ef) => ef.type === 'popCapAdd'), 100);
}

// Formação cerrada: ataque extra de um soldado com `allies` companheiros do mesmo tipo a até
// `radius` tiles (efeito formationBonus, por técnica). Zero sem a técnica.
export function formationBonus(g, a) {
  let add = 0;
  for (const ef of effects(g, a.owner)) {
    if (ef.type !== 'formationBonus' || ef.unit !== a.type) continue;
    let n = 0;
    for (const e of g.s.entities.values()) {
      if (e === a || e.kind !== 'unit' || e.aboard || e.owner !== a.owner || e.type !== ef.unit) continue;
      if (Math.hypot(e.x - a.x, e.y - a.y) <= ef.radius) n++;
    }
    if (n >= ef.allies) add += ef.attack;
  }
  return add;
}

export function unitCount(g, pid) {
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && e.owner === pid) n++;
  return n;
}

// Efeitos ativos de um jogador: tecnologias pesquisadas e decretos em vigor (mesmos tipos).
// A lista fica guardada por jogador fora do estado salvo (g._fx) e só é refeita quando muda o que a forma (rodada 35):
// as técnicas (quantas e a última; o jogo só as soma), cada decreto e cada cargo (com a pessoa), o governante, o domínio
// de Gu'edena e a cerveja. É a mesma lista, na mesma ordem: só deixa de ser montada a cada chamada. Começando numa era
// tardia, a cidade já tem umas 30 técnicas, e montar a lista para cada unidade em cada passo levava 28% do tempo (medido).
function effects(g, pid) {
  const p = g.s.players[pid];
  const fx = g._fx || (g._fx = []);
  let n = 0, last = null;
  for (const k in p.techs) { n++; last = k; }
  const gd = !!(g.s.guedena && g.s.guedena.owner === pid), beer = p.beerUntil > g.s.tick;
  const c = fx[pid];
  if (c && c.p === p && c.techs === p.techs && c.n === n && c.last === last && c.gd === gd && c.beer === beer && c.ruler === p.ruler && c.data === g.data && sameMarks(c.dec, p.decrees, 'id') && sameMarks(c.posts, p.posts, 'person')) return c.list;
  const out = buildEffects(g, pid, p);
  fx[pid] = { p, techs: p.techs, n, last, gd, beer, ruler: p.ruler, data: g.data, dec: marksOf(p.decrees, 'id'), posts: marksOf(p.posts, 'person'), list: out };
  return out;
}

// Marcas de um mapa de decretos ou de cargos: chave, objeto e o campo que conta (o decreto em vigor, a pessoa no cargo).
function marksOf(o, field) {
  const out = [];
  for (const k in o || {}) out.push(k, o[k], o[k] && o[k][field]);
  return out;
}
function sameMarks(a, o, field) {
  let i = 0;
  for (const k in o || {}) {
    if (a[i] !== k || a[i + 1] !== o[k] || a[i + 2] !== (o[k] && o[k][field])) return false;
    i += 3;
  }
  return i === a.length;
}

function buildEffects(g, pid, p) {
  const out = [];
  for (const t of Object.keys(p.techs)) out.push(...(g.data.techs[t].effects || []));
  const decrees = g.data.decrees ? g.data.decrees.decrees : {};
  for (const grp of Object.keys(p.decrees || {})) {
    const d = decrees[p.decrees[grp].id];
    if (d) out.push(...(d.effects || []));
  }
  // Governante da partida: vantagem situacional pequena, com ficha (data/rulers.json).
  const ruler = p.ruler && g.data.rulers ? g.data.rulers.rulers[p.ruler] : null;
  if (ruler) out.push(...(ruler.effects || []));
  // Cargos (data/people.json): os efeitos do ofício valem enquanto a pessoa está nele; a
  // construção caída afasta a pessoa (core/systems.lapsePosts), então não há conferência aqui.
  if (g.data.people) {
    for (const [id, st] of Object.entries(p.posts || {})) {
      const def = st.person ? g.data.people.posts[id] : null;
      if (def) out.push(...(def.effects || []));
    }
  }
  if (g.s.guedena && g.s.guedena.owner === pid) out.push(GUEDENA_EFFECT);
  // Rações de cerveja (Cervejaria, core/systems.js): valem enquanto a última leva dura.
  if (p.beerUntil > g.s.tick) { const brew = beerDef(g); if (brew) out.push(...(brew.effects || [])); }
  return out;
}

// A construção que faz cerveja (data/buildings.json, campo `beer`), se houver.
function beerDef(g) {
  for (const b of Object.values(g.data.buildings)) if (b.beer) return b.beer;
  return null;
}

export function saltMult(g, pid) { return prodMult(g, pid, (ef) => ef.type === 'saltMult'); }

// Efeitos sobre as cidades submetidas (core/provinces.js). `gov`: o efeito pode valer só para um
// tipo de governador (Filhos e filhas do rei).
export function provinceEffect(g, pid, type, base, gov) {
  let v = base;
  for (const ef of effects(g, pid)) {
    if (ef.type !== type || (ef.gov && ef.gov !== gov)) continue;
    if (ef.mult !== undefined) v *= ef.mult; else v += ef.add || 0;
  }
  return v;
}

// Texto da condição de vitória; a cadeia tem outro nome em alguns cenários (scenario.network.chainKey).
export function vicKey(scn, v, part) {
  return ((scn.victoryKeys && scn.victoryKeys[v]) || (v === 'chain' && scn.network?.chainKey) || (v === 'empire' && scn.empire?.key) || (v === 'cargo' && scn.cargo?.key) || 'vic.' + v) + '.' + part;
}

// Conteúdo de alguns capítulos (data/techs.json, units.json, trade.json: campo `chapter`, um número
// ou uma lista): sem o campo, vale em todos. O capítulo vem do cenário da partida.
export function inChapter(g, def) {
  if (def && def.off) return false;   // fora desta região do capítulo (core/chapters.js)
  if (!def || !def.chapter) return true;
  const scn = g.data.scenarios[g.s.scenarioId];
  const ch = (scn && scn.chapter) || 1;
  return Array.isArray(def.chapter) ? def.chapter.includes(ch) : def.chapter === ch;
}

// Capítulo 7 (rodada 49): na corrida espacial, a carga ou a obra que pede uma técnica desligada na missão (techsOff)
// some, em vez de aparecer travada: o foguete lunar não aparece na missão do Sputnik.
export function offInMission(g, def) {
  const scn = g.data.scenarios[g.s.scenarioId];
  if (!scn || !(scn.space || scn.chips) || !def || !Array.isArray(def.requires)) return false;   // capítulo 8 (rodada 50): o lote de outro nó some
  const off = scn.techsOff || [];
  return def.requires.some((r) => off.includes(r));
}

// Vida máxima de uma construção: a cidade sem muralha aguenta menos (core/provinces.js).
export function maxHpOf(g, b) {
  const base = g.data.buildings[b.type].hp;
  return b.city && b.city.razed ? Math.round(base * g.data.provinces.raze.hpMult) : base;
}

function sumAdd(g, pid, test) {
  let v = 0;
  for (const ef of effects(g, pid)) if (test(ef)) v += ef.add || 0;
  return v;
}

function prodMult(g, pid, test) {
  let v = 1;
  for (const ef of effects(g, pid)) if (test(ef)) v *= ef.mult ?? 1;
  return v;
}

// Trocas do Cais: técnicas e decretos, mais a lã (Tecelagem: por curral pronto, até um máximo).
export function tradeMult(g, pid) {
  let m = 1 + sumAdd(g, pid, (ef) => ef.type === 'tradeMult');
  for (const ef of effects(g, pid)) if (ef.type === 'tradePerBuilding') m += ef.add * Math.min(ef.max ?? Infinity, countBuildings(g, pid, ef.building, true));
  return m;
}
export function upkeepMult(g, pid) { return prodMult(g, pid, (ef) => ef.type === 'upkeepMult'); }
export function irrigationReach(g, pid) { return sumAdd(g, pid, (ef) => ef.type === 'irrigationReach'); }
export function boatSpeedMult(g, pid) { return prodMult(g, pid, (ef) => ef.type === 'boatSpeedMult'); }
// Capítulo 5: o trem (locomotiva, escape de vapor, caldeira de tubos), a parada nas pontas (embarcadouros,
// telégrafo), as fábricas (`part`: 'out' o fio que sai, 'coal' o carvão que gastam), os braços de cada
// fábrica (Lei das Fábricas de 1833) e o trilho no pântano (Chat Moss).
export function trainSpeedMult(g, pid) { return prodMult(g, pid, (ef) => ef.type === 'trainSpeedMult'); }
export function trainStopMult(g, pid) { return prodMult(g, pid, (ef) => ef.type === 'trainStopMult'); }
export function millMult(g, pid, part) { return prodMult(g, pid, (ef) => ef.type === 'millMult' && ef.part === part); }
export function millHands(g, pid, def) { return (def.hands || 0) + sumAdd(g, pid, (ef) => ef.type === 'millHands'); }
export function railOnMarsh(g, pid) { return effects(g, pid).some((ef) => ef.type === 'railOnMarsh'); }

// Carga da vitória do capítulo 5 (scenario.cargo): o que o jogador já exportou (ou importou) do recurso pedido.
export function cargoOf(g, pid) {
  const cg = (g.data.scenarios[g.s.scenarioId] || {}).cargo, st = g.s.players[pid].stats;
  if (!cg) return 0;
  return Math.floor(((cg.kind === 'import' ? st.imported : st.exported) || {})[cg.res] || 0);
}
// Tempo de obra de um tipo de construção com as técnicas que o encurtam (Betume: canais).
export function buildTimeOf(g, pid, type) { return g.data.buildings[type].buildTime * prodMult(g, pid, (ef) => ef.type === 'buildTimeMult' && ef.building === type); }
// Rendimento extra dos campos de outro tipo (Redes de pesca, Tecelagem), por tipo de campo.
export function workYieldMult(g, pid, kind) { return 1 + sumAdd(g, pid, (ef) => ef.type === 'workYieldMult' && ef.work === kind); }

export function unitStat(g, pid, type, stat) {
  let v = g.data.units[type][stat];
  for (const ef of effects(g, pid)) {
    if (ef.type === 'unitStat' && ef.unit === type && ef.stat === stat) v += ef.add;
  }
  return v;
}

export function gatherMult(g, pid, res) {
  let m = 1;
  for (const ef of effects(g, pid)) {
    if (ef.type === 'gatherMult' && (ef.resource === 'all' || ef.resource === res)) m += ef.add;
    if (ef.type === 'seasonGather' && g.s.season && g.s.season.id === ef.phase) m += ef.add;   // Festa do malte: só na sua fase do ano
  }
  if ((res === 'food' || res === 'farm') && besieged(g, pid)) m *= g.data.combat.siege.foodMult;   // cidade sitiada: quem sai aos campos traz menos
  if (g.s.players[pid].hungry) m *= HUNGER_PENALTY;
  return m;
}

export function hasIrrigation(g, pid) {
  return effects(g, pid).some((e) => e.type === 'irrigation');
}

// Fertilidade de um tile: depende da distância à água; irrigação estende o alcance, e os
// Canais maiores (reach) estendem ainda mais.
export function fertilityAt(distToWater, irrigated, terrain, reach = 0) {
  if (terrain === TERRAIN.STEPPE) return irrigated ? 0.45 : 0.25;
  const d = distToWater;
  if (!irrigated) return d <= 3 ? 1.0 : d <= 6 ? 0.6 : 0.3;
  return d <= 5 + reach ? 1.2 : d <= 9 + reach ? 0.9 : 0.5;
}

// Gu'edena: círculo de tiles (x, y, r) do cenário; a planície disputada.
export function inGuedena(map, x, y) {
  const r = map.guedena;
  return !!r && Math.hypot(x - r.x, y - r.y) <= r.r;
}

// Irrigação e alcance de um jogador, calculados uma vez para muitos tiles.
export function fertilityContext(g, pid) {
  return { irr: hasIrrigation(g, pid), reach: irrigationReach(g, pid) };
}

// Fertilidade de um tile para um jogador: distância à água, irrigação, alcance e o piso
// aluvial da planície de Gu'edena (só em planície).
export function tileFertility(m, x, y, fc) {
  const i = y * m.w + x;
  let f = fertilityAt(m.dist[i], fc.irr, m.terrain[i], fc.reach);
  if (m.terrain[i] === TERRAIN.PLAIN && inGuedena(m, x, y)) f = Math.max(f, GUEDENA_FERTILITY);
  return f;
}

// Fertilidade de um campo. Os campos de outro tipo (data/buildings.json, `work`) têm a sua
// regra: o curral rende um valor fixo, um pouco mais na estepe; o pesqueiro, mais junto ao
// pântano; o palmeiral depende da distância à água (perto, longe, além).
export function farmFertility(g, b) {
  const m = g.s.map, wk = g.data.buildings[b.type].work;
  if (wk) {
    if (wk.kind === 'pasture') {
      let steppe = 0;
      for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) if (m.terrain[y * m.w + x] === TERRAIN.STEPPE) steppe++;
      return wk.base + (wk.steppeBonus || 0) * steppe / (b.size * b.size);
    }
    if (wk.kind === 'fishery') return wk.base + (marshAdjacent(m, b) ? wk.marshBonus || 0 : 0);
    if (wk.kind === 'orchard') {
      const d = farmWaterDist(m, b);
      return wk.base * (d <= wk.waterNear ? 1 : d <= wk.waterFar ? wk.farMult : wk.beyondMult);
    }
    return wk.base;
  }
  const fc = fertilityContext(g, b.owner);
  let sum = 0;
  for (let y = b.y; y < b.y + b.size; y++) for (let x = b.x; x < b.x + b.size; x++) sum += tileFertility(m, x, y, fc);
  return sum / (b.size * b.size);
}

function marshAdjacent(m, b) {
  for (let y = b.y - 1; y <= b.y + b.size; y++) {
    for (let x = b.x - 1; x <= b.x + b.size; x++) {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      if (m.terrain[y * m.w + x] === TERRAIN.MARSH) return true;
    }
  }
  return false;
}

// Palmeiras jovens: fração da safra (0–1) pelo tempo desde a conclusão; 1 sem amadurecimento
// ou para campos que já nasceram prontos (cenas de teste). null para os outros campos.
export function orchardMaturity(g, b) {
  const wk = g.data.buildings[b.type].work;
  if (!wk || !wk.mature) return null;
  if (b.since === undefined) return 1;
  return Math.min(1, Math.max(0, (g.s.tick - b.since) / 10 / wk.mature));
}

// Rendimento efetivo: fertilidade menos a perda por salinização do campo (0–50%; os campos
// de outro tipo não salinizam), vezes a estação do ano (core/seasons.js: colheita, campo
// alagado, verão longe da água), vezes as técnicas do tipo e a maturidade das palmeiras.
export function farmYield(g, b) {
  const wk = g.data.buildings[b.type].work;
  if (!wk) return farmFertility(g, b) * (1 - SALT_YIELD * (b.salt || 0)) * seasonMultOf(g, b) * (b.smoke ?? 1);   // capítulo 5: fumaça das fábricas (mills.updateIndustry, chamado por systems.runSystems)
  return farmFertility(g, b) * seasonMultOf(g, b) * workYieldMult(g, b.owner, wk.kind) * (orchardMaturity(g, b) ?? 1) * (b.smoke ?? 1);
}

// Multiplicador da estação para um campo, com o alcance da irrigação do dono (no verão,
// Canais maiores regam campos mais longe da água).
export function seasonMultOf(g, b) {
  return farmSeasonMult(g, b, irrigationReach(g, b.owner));
}

// Fazendas prontas de cada jogador dentro de Gu'edena (pelo tile central da fazenda).
export function guedenaCounts(g) {
  const m = g.s.map, counts = {};
  if (!m.guedena) return counts;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.type !== 'farm' || !e.complete) continue;
    if (inGuedena(m, Math.floor(e.x + e.size / 2), Math.floor(e.y + e.size / 2))) counts[e.owner] = (counts[e.owner] || 0) + 1;
  }
  return counts;
}

export function hasTradeContact(g, pid) {
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.owner === pid && e.complete && g.data.buildings[e.type].trade) return true;   // Cais ou Mercado pronto
  }
  return false;
}

// Difusão por contato (v1): uma tecnologia que outro jogador já tem fica "conhecida" quando
// há contato — um Cais pronto ou uma construção rival avistada — e sai mais barata e rápida.
export function knownByContact(g, pid, techId) {
  const p = g.s.players[pid];
  if (!p || p.techs[techId]) return false;
  let rivalHas = false;
  for (let i = 1; i < g.s.players.length; i++) if (i !== pid && g.s.players[i].techs[techId]) { rivalHas = true; break; }
  return rivalHas && (!!p.contact || hasTradeContact(g, pid));
}

export function researchTimeMult(g, pid, techId) {
  return prodMult(g, pid, (ef) => ef.type === 'researchTimeMult') * (knownByContact(g, pid, techId) || knownByLegacy(g, pid, techId) ? CONTACT_TIME_MULT : 1);
}

// Herança da campanha (core/progress.js): técnica que a cidade do jogador já dominou na
// missão anterior sai com o mesmo desconto da difusão por contato.
export function knownByLegacy(g, pid, techId) {
  const p = g.s.players[pid];
  return !!p && !p.techs[techId] && Array.isArray(p.legacyTechs) && p.legacyTechs.includes(techId);
}

// ----------------------------------------------------------------- decretos

export function decreeCooldown(g, pid) {
  return (g.data.decrees ? g.data.decrees.switchCooldown : 120) * prodMult(g, pid, (ef) => ef.type === 'decreeCooldownMult');
}

// Um grupo abre na sua fase ou por tecnologia ("Decretos escritos" abre o grupo do governo);
// um grupo ligado a uma construção (Culto e festas: o Santuário) exige a construção pronta.
export function decreeGroupOpen(g, pid, groupId) {
  const grp = g.data.decrees.groups[groupId];
  if (!inChapter(g, grp)) return false;
  if (grp.building && countBuildings(g, pid, grp.building, true) === 0) return false;
  return g.s.players[pid].stage >= grp.stage || effects(g, pid).some((ef) => ef.type === 'decreeGroup' && ef.group === groupId);
}

export function activeDecree(g, pid, groupId) {
  const a = (g.s.players[pid].decrees || {})[groupId];
  return a ? a.id : null;
}

export function decreeStatus(g, pid, id) {
  const def = g.data.decrees && g.data.decrees.decrees[id];
  if (!def) return { ok: false, reasons: [{ key: 'why.badDecree' }] };
  const p = g.s.players[pid];
  const grp = g.data.decrees.groups[def.group];
  if (!inChapter(g, grp)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };
  const cur = (p.decrees || {})[def.group];
  if (cur && cur.id === id) return { ok: false, active: true, reasons: [{ key: 'why.decreeActive' }] };
  const reasons = [];
  if (grp.building && countBuildings(g, pid, grp.building, true) === 0) reasons.push({ key: 'why.decreeBuilding', params: { bld: g.data.buildings[grp.building].nameKey } });
  else if (!decreeGroupOpen(g, pid, def.group)) reasons.push({ key: 'why.decreeStage', params: { stage: grp.stage } });
  if (cur) {
    const left = decreeCooldown(g, pid) - (g.s.tick - cur.since) / 10;
    if (left > 0) reasons.push({ key: 'why.decreeCooldown', params: { s: Math.ceil(left) } });
  }
  const cost = getCost(g, pid, 'decree', id);
  if (!canAfford(p, cost)) reasons.push({ key: 'why.needRes', params: { missing: missing(p, cost) } });
  return { ok: reasons.length === 0, reasons };
}

// Verifica requisitos de tecnologia/avanço. Retorna motivos traduzíveis.
export function techStatus(g, pid, techId) {
  const t = g.data.techs[techId];
  if (t && t.factions && !t.factions.includes(g.s.players[pid].faction)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // o cartaz é português
  const p = g.s.players[pid];
  const reasons = [];
  if (!inChapter(g, t) || ((g.data.scenarios[g.s.scenarioId] || {}).techsOff || []).includes(techId)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // techsOff: o que a época da missão ainda não tem
  const es = eraState(g, pid, t);   // partida com eras (core/eras.js): a técnica de outra era some, mesmo feita; a da seguinte fica travada
  if (es === 'off') return { ok: false, hidden: true, done: !!p.techs[techId], reasons: [{ key: 'why.otherEra' }] };
  if (p.techs[techId]) return { ok: false, done: true, reasons: [{ key: 'why.done' }] };
  if (isResearching(g, pid, techId)) return { ok: false, busy: true, reasons: [{ key: 'why.inProgress' }] };
  const req = t.requires || {};
  if (es === 'next') reasons.push({ key: 'why.needEra', params: { n: t.era[0], era: 'era.' + t.era[0] } });
  for (const r of req.techs || []) if (!p.techs[r]) reasons.push({ key: 'why.needTech', params: { tech: g.data.techs[r].nameKey } });
  // Ramos excludentes da rede: o outro ramo pesquisado (ou em pesquisa) fecha este.
  for (const x of t.excludes || []) if (p.techs[x] || isResearching(g, pid, x)) reasons.push({ key: 'why.excluded', params: { tech: g.data.techs[x].nameKey } });
  if (req.population && popUsed(g, pid) < req.population) reasons.push({ key: 'why.needPop', params: { n: req.population } });
  for (const b of req.buildings || []) if (countBuildings(g, pid, b, true) === 0) reasons.push({ key: 'why.needBuilding', params: { bld: g.data.buildings[b].nameKey } });
  if (req.tradeContact && !hasTradeContact(g, pid)) reasons.push({ key: 'why.needTrade' });
  if (req.visit && !visitFor(g, pid)) reasons.push({ key: 'why.needVisit' });
  if (req.event && !(g.s.provinces && g.s.provinces.script.includes(req.event))) reasons.push({ key: 'why.needEvent', params: { ev: 'evname.' + req.event } });   // capítulo 5: a Rocket só depois de Rainhill
  const cost = getCost(g, pid, 'tech', techId);
  if (!canAfford(p, cost)) reasons.push(...needRes(p, cost));
  return { ok: reasons.length === 0, reasons };
}

// Motivo "faltam recursos"; quando falta cobre, diz de onde ele vem (só das rotas do Cais).
function needRes(p, cost) {
  const m = missing(p, cost);
  const out = [{ key: 'why.needRes', params: { missing: m } }];
  if (m.copper) out.push({ key: 'why.copperImport' });
  return out;
}

// Caixa laqueada (Japão): o arcabuz dispara na chuva, devagar (systems.gunState).
export function rainFire(g, pid) { return effects(g, pid).some((e) => e.type === 'rainFire'); }

// Navio de fora ancorado (Japão, core/provinces.js: roteiro `visit`): negocia com quem tem a cidade da visita.
export function visitFor(g, pid) {
  const v = g.s.visit;
  if (!v || g.s.tick >= v.until) return false;
  for (const e of g.s.entities.values()) if (e.city && e.city.id === v.city) return e.owner === pid;
  return false;
}

export function isResearching(g, pid, techId) {
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.owner === pid && e.queue.some((q) => q.kind === 'tech' && q.type === techId)) return true;
  }
  return false;
}

export function unitStatus(g, pid, type) {
  const def = g.data.units[type];
  const p = g.s.players[pid];
  const reasons = [];
  if (!inChapter(g, def)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };
  if (offInMission(g, def)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // capítulo 7: a carga de outra missão some
  const es = eraState(g, pid, def);   // partida com eras: a unidade velha não se treina mais; a da era seguinte fica travada
  if (es === 'off') return { ok: false, hidden: true, reasons: [{ key: 'why.otherEra' }] };
  if (es === 'next') reasons.push({ key: 'why.needEra', params: { n: def.era[0], era: 'era.' + def.era[0] } });
  for (const r of def.requires || []) if (!p.techs[r]) reasons.push({ key: 'why.needTech', params: { tech: g.data.techs[r].nameKey } });
  if (popUsed(g, pid) + def.pop > popCap(g, pid)) reasons.push({ key: 'why.needHouses' });
  if (def.payload === 'moon' && p.space && p.space.voyage) reasons.push({ key: 'why.voyage' });   // capítulo 7: uma viagem à Lua por vez
  const cost = getCost(g, pid, 'unit', type);
  if (!canAfford(p, cost)) reasons.push({ key: 'why.needRes', params: { missing: missing(p, cost) } });
  return { ok: reasons.length === 0, reasons };
}

export function buildingStatus(g, pid, type) {
  const def = g.data.buildings[type];
  if (type === 'monument' && !(g.data.scenarios[g.s.scenarioId].victory || []).includes('monument')) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };
  if (!inChapter(g, def) || (def.needsNetwork && !g.s.network)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // o Porto de pirogas só serve com a rede
  if (def.factions && !def.factions.includes(g.s.players[pid].faction)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // capítulo 5: o canal não assenta trilhos
  if (offInMission(g, def)) return { ok: false, hidden: true, reasons: [{ key: 'why.otherChapter' }] };   // capítulo 7: a estação terrena some na missão do Sputnik
  const es = eraState(g, pid, def);   // partida com eras: a obra de outra era some; a da seguinte fica travada
  if (es === 'off') return { ok: false, hidden: true, reasons: [{ key: 'why.otherEra' }] };
  const p = g.s.players[pid];
  const reasons = [];
  if (es === 'next') reasons.push({ key: 'why.needEra', params: { n: def.era[0], era: 'era.' + def.era[0] } });
  if (def.buildable === false) reasons.push({ key: 'why.notBuildable' });
  for (const r of def.requires || []) if (!p.techs[r]) reasons.push({ key: 'why.needTech', params: { tech: g.data.techs[r].nameKey } });
  if (def.maxCount && countBuildings(g, pid, type) >= def.maxCount) reasons.push({ key: 'why.maxCount', params: { n: def.maxCount } });
  const cost = getCost(g, pid, 'building', type);
  if (!canAfford(p, cost)) reasons.push(...needRes(p, cost));
  return { ok: reasons.length === 0, reasons };
}

// Validade de posicionamento (terreno, ocupação, exploração, água para cais).
export function placementStatus(g, pid, type, x, y) {
  const def = g.data.buildings[type];
  const m = g.s.map;
  const p = g.s.players[pid];
  const sz = def.size;
  if (def.unrail) return m.rail && x >= 0 && y >= 0 && x < m.w && y < m.h && m.rail[y * m.w + x] === pid ? { ok: true } : { ok: false, key: 'why.notYourRail' };   // capítulo 5: tirar trilho
  if (x < 1 || y < 1 || x + sz > m.w - 1 || y + sz > m.h - 1) return { ok: false, key: 'why.placeEdge' };
  let nearWater = false, waterDist = Infinity;
  for (let ty = y; ty < y + sz; ty++) {
    for (let tx = x; tx < x + sz; tx++) {
      const i = ty * m.w + tx;
      if (!p.explored[i]) return { ok: false, key: 'why.placeUnexplored' };
      const tt = m.terrain[i];   // capítulo 5: o trilho passa o vau numa ponte e o pântano com os trilhos flutuantes
      if (!TERRAIN_BUILDABLE[tt] && !(def.track && (tt === TERRAIN.FORD || (tt === TERRAIN.MARSH && railOnMarsh(g, pid))))) return { ok: false, key: def.track && tt === TERRAIN.MARSH ? 'why.placeMarshRail' : 'why.placeTerrain' };
      if (m.occ[i] !== 0) return { ok: false, key: 'why.placeBlocked' };
      if (m.road && m.road[i]) return { ok: false, key: 'why.placeRoad' };
      if (m.rail && m.rail[i]) return { ok: false, key: 'why.placeRail' };   // trilho pronto não sai do lugar
      if (m.dist[i] <= 1) nearWater = true;
      waterDist = Math.min(waterDist, m.dist[i]);
    }
  }
  // Palmeiral: água a alguns tiles (as palmeiras precisam dela, mas não à beira).
  if (def.waterWithin && waterDist > def.waterWithin) return { ok: false, key: 'why.placeWaterNear', params: { n: def.waterWithin } };
  // Não sobrepor fazendas (que não bloqueiam caminho): pela grade dos campos (map.walk, rodada 33), tile por tile; sem ela,
  // entidade por entidade, como antes.
  if (m.walk) {
    for (let ty = y; ty < y + sz; ty++) for (let tx = x; tx < x + sz; tx++) if (m.walk[ty * m.w + tx]) return { ok: false, key: 'why.placeBlocked' };
  } else for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && g.data.buildings[e.type].walkable) {
      if (x < e.x + e.size && x + sz > e.x && y < e.y + e.size && y + sz > e.y) return { ok: false, key: 'why.placeBlocked' };
    }
  }
  if (def.needsWater && !nearWater) return { ok: false, key: 'why.placeNeedsWater' };
  // Fronteira jurada: quem não domina Gu'edena não planta na planície até o fim do prazo.
  const dp = g.s.diplomacy;
  if (def.farm && dp && dp.treaty && dp.treaty.owner !== pid && inGuedena(m, Math.floor(x + sz / 2), Math.floor(y + sz / 2))) return { ok: false, key: 'why.treatyBorder' };
  return { ok: true };
}

// ---------------------------------------------------------------- cargos (data/people.json)

// Um ofício por construção, com a pessoa documentada da cidade; nomear ocupa uma das vagas da
// fase e paga o custo do cargo; afastar (ou perder a construção) libera a vaga, e o cargo só
// pode ser preenchido de novo depois do intervalo. Estado: p.posts[id] = { person|null, since }.
export function postHolderId(g, pid, id) {
  const def = g.data.people ? g.data.people.posts[id] : null;
  // Civilizações (rodada 37): na facção sem pessoa documentada para o cargo, alguém sem nome nas fontes, com o mesmo efeito.
  return def ? def.holders[g.s.players[pid].faction] || (g.s.civs && def.anon) || null : null;
}

export function activePost(g, pid, id) {
  const st = (g.s.players[pid].posts || {})[id];
  return st && st.person ? st : null;
}

export function postsHeld(g, pid) {
  let n = 0;
  for (const st of Object.values(g.s.players[pid].posts || {})) if (st.person) n++;
  return n;
}

export function postSlots(g, pid) {
  if (!g.data.people) return 0;
  const by = g.data.people.slotsByStage;
  return by[String(Math.min(g.s.players[pid].stage, 3))] ?? 0;
}

export function postCooldown(g) {
  return g.data.people ? g.data.people.switchCooldown : 90;
}

export function appointStatus(g, pid, id) {
  const def = g.data.people ? g.data.people.posts[id] : null;
  const person = def ? postHolderId(g, pid, id) : null;
  if (!def || !person) return { ok: false, reasons: [{ key: 'why.badPost' }] };
  const p = g.s.players[pid];
  const cur = (p.posts || {})[id];
  if (cur && cur.person) return { ok: false, active: true, reasons: [{ key: 'why.postActive' }] };
  const reasons = [];
  if (countBuildings(g, pid, def.building, true) === 0) reasons.push({ key: 'why.postBuilding', params: { bld: g.data.buildings[def.building].nameKey } });
  const pe = g.data.people.people[person];
  if (pe.ruler && p.ruler === pe.ruler) reasons.push({ key: 'why.postRuler' });   // Il: sanga de Zabalam só quando não governa Umma
  if (postsHeld(g, pid) >= postSlots(g, pid)) reasons.push({ key: 'why.postSlots', params: { n: postSlots(g, pid) } });
  if (cur) {
    const left = postCooldown(g) - (g.s.tick - cur.since) / 10;
    if (left > 0) reasons.push({ key: 'why.postCooldown', params: { s: Math.ceil(left) } });
  }
  const cost = getCost(g, pid, 'post', id);
  if (!canAfford(p, cost)) reasons.push({ key: 'why.needRes', params: { missing: missing(p, cost) } });
  return { ok: reasons.length === 0, reasons };
}

export function dismissStatus(g, pid, id) {
  if (!g.data.people || !g.data.people.posts[id]) return { ok: false, reasons: [{ key: 'why.badPost' }] };
  if (!activePost(g, pid, id)) return { ok: false, reasons: [{ key: 'why.postVacant' }] };
  return { ok: true, reasons: [] };
}

// ---------------------------------------------------------------- mercado (data/buildings.json, bloco `market`)

// Trocas no Mercado: um lote de um recurso vira `lot × rate × tradeMult × preço(dá) / preço(recebe)`
// do outro. Os preços são do jogador (`p.market`, 1 = normal): cada troca baixa o do recurso dado
// e sobe o do recebido (`swing`, entre `min` e `max`), e `systems.updateMarketPrices` os traz de
// volta a 1 com o tempo. O cobre não entra: só vem de fora (core/trade.js).
export function marketType(g) {
  for (const [id, b] of Object.entries(g.data.buildings)) if (b.market) return id;
  return null;
}

export function marketDef(g) {
  const id = marketType(g);
  return id ? g.data.buildings[id].market : null;
}

export function marketPrices(g, pid) {
  const def = marketDef(g), p = g.s.players[pid], out = {};
  for (const r of def ? def.resources : []) out[r] = (p.market && p.market[r]) || 1;
  if (out.food) out.food *= droughtFoodPrice(g);   // seca seguida: o grão encarece (só no preço de agora, não no histórico do jogador)
  return out;
}

export function exchangeAmount(g, pid, give, get) {
  const def = marketDef(g);
  if (!def || give === get) return 0;
  const pr = marketPrices(g, pid);
  const val = (r) => (def.value && def.value[r]) || 1;   // Japão: um de salitre ou de prata vale mais que um de comida
  return Math.round(def.lot * def.rate * tradeMult(g, pid) * (pr[give] || 1) * val(give) / ((pr[get] || 1) * val(get)));
}

export function exchangeStatus(g, pid, give, get) {
  const def = marketDef(g), p = g.s.players[pid];
  if (!def || !def.resources.includes(give) || !def.resources.includes(get) || give === get) return { ok: false, reasons: [{ key: 'why.badExchange' }] };
  const reasons = [];
  if (countBuildings(g, pid, marketType(g), true) === 0) reasons.push({ key: 'why.marketBuilding' });
  if ((p.resources[give] || 0) < def.lot) reasons.push({ key: 'why.needRes', params: { missing: { [give]: Math.ceil(def.lot - (p.resources[give] || 0)) } } });
  return { ok: reasons.length === 0, reasons };
}

// ------------------------------------------------- formação em linha (data/combat.json)

export function formationDef(g) { return g.data.combat ? g.data.combat.formation : null; }

// Quem pode formar: as classes listadas (infantaria e carros; trabalhadores, não).
export function canForm(g, u) {
  const f = formationDef(g);
  return !!f && u.kind === 'unit' && f.classes.includes(g.data.units[u.type].class);
}

// Velocidade de deslocamento: em formação, o passo de marcha, igual para todos os tipos (as
// fileiras não se desfazem porque o carro corre à frente).
export function moveSpeed(g, u) {
  const v = unitStat(g, u.owner, u.type, 'speed');
  const f = formationDef(g);
  const base = f && u.stance === 'line' ? Math.min(v, f.pace) : v;
  // Era 8 (rodada 41; ficha "O arame farpado"): no arame do rival, quem anda no chão vai devagar; o tanque passa por cima,
  // e quem voa nem o vê. Só nas partidas que podem chegar à era 8 (map.cover: 1 trincheira, 2 arame).
  const m = g.s.map;
  if (m.cover && m.walk) {
    const i = Math.floor(u.y) * m.w + Math.floor(u.x), id = m.walk[i];
    if (id && m.cover[i] === 2) {
      const def = g.data.units[u.type], w = g.s.entities.get(id);
      if (!def.air && !def.crushesWire && w && w.complete && hostile(g, u.owner, w.owner)) return base * (g.data.buildings[w.type].slow || 0.35);
    }
  }
  return base;
}

// Era 8 (rodada 41; ficha "A defesa aérea de Londres"): a camada do ar. Quem voa (data/units.json, `air`) passa por cima de
// muralhas, água e relevo; do chão, só quem tem `hitsAir` (o fuzil e a metralhadora) o alcança; o dirigível e o
// bombardeiro só atacam o chão (`hitsGround`, que vale para quem voa), e o caça ataca os dois. `a` pode ser o retrato
// de quem atirou (core/systems.js, disparos em voo), sem `kind`.
export function isAir(g, e) {
  if (!e || (e.kind && e.kind !== 'unit')) return false;
  const def = g.data.units[e.type];
  return !!(def && def.air);
}

export function canTarget(g, a, t) {
  const da = g.data.units[a.type];
  if (!da) return true;
  if (da.onlyShips) return !!(t && t.kind === 'unit' && t.ship);   // era 10 (rodada 44): o submarino só ataca navios
  if (isAir(g, t)) return !!da.hitsAir;
  return da.hitsGround !== false;   // era 9 (rodada 43): o canhão antiaéreo, no chão, também tem `hitsGround: false`
}

// Muro de escudos: armadura extra de um soldado em formação com `allies` companheiros também
// em formação a até `radius` tiles — só as classes com escudo (ficha "A falange da Estela").
// Contra-unidades (rodada 27; data/units.json bonus e bonusLoose): contra quem esta unidade é forte e quem é forte
// contra ela, só entre as unidades do capítulo, sem engenhos. loose: o bônus só vale fora do muro de escudos.
export function counterInfo(g, type) {
  const units = g.data.units, me = units[type] || {}, strong = [], weak = [];
  const here = (t) => !!units[t] && inChapter(g, units[t]) && units[t].class !== 'siege';
  for (const [t, m] of Object.entries(me.bonus || {})) if (here(t) && m > 1) strong.push({ type: t, mult: m });
  for (const [t, m] of Object.entries(me.bonusLoose || {})) if (here(t) && m > 1) strong.push({ type: t, mult: m, loose: true });
  for (const [t, d] of Object.entries(units)) {
    if (t === type || !here(t)) continue;
    const m = (d.bonus || {})[type] || 0, ml = (d.bonusLoose || {})[type] || 0;
    if (m > 1) weak.push({ type: t, mult: m });
    else if (ml > 1) weak.push({ type: t, mult: ml, loose: true });
  }
  return { strong, weak };
}

// Relevo (rodada 31; ficha "O alto e o passo"; data/combat.json, bloco relief). Quem está na colina (map.hill, o tile
// da unidade ou o do meio da construção) enxerga `sight` tiles a mais; quem atira de lá, com alcance de `minRange` ou
// mais, alcança `range` a mais quem está embaixo; o golpe de cima para baixo vale `downhill` e o de baixo para cima,
// `uphill`. Sem colinas no mapa (todos os mapas fora do modo livre com relevo), nada muda.
export function reliefDef(g) {
  return g.s.map.hill && g.data.combat && g.data.combat.relief ? g.data.combat.relief : null;
}

export function onHill(g, e) {
  const m = g.s.map;
  if (!m.hill || !e) return false;
  const half = e.kind === 'building' ? (g.data.buildings[e.type].size || 1) / 2 : 0;
  const x = Math.floor(e.x + half), y = Math.floor(e.y + half);
  return x >= 0 && y >= 0 && x < m.w && y < m.h && m.hill[y * m.w + x] === 1;
}

export function hillSight(g, e) {
  const r = reliefDef(g);
  return r && onHill(g, e) ? r.sight : 0;
}

export function hillRange(g, a, t, base) {
  const r = reliefDef(g);
  return r && base >= r.minRange && onHill(g, a) && !onHill(g, t) ? r.range : 0;
}

export function hillMult(g, a, t) {
  const r = reliefDef(g);
  if (!r) return 1;
  const up = onHill(g, a), them = onHill(g, t);
  return up && !them ? r.downhill : !up && them ? r.uphill : 1;
}

export function shieldWall(g, u) {
  const f = formationDef(g);
  if (!f || !f.shieldWall || u.stance !== 'line') return 0;
  const sw = f.shieldWall;
  if (!sw.classes.includes(g.data.units[u.type].class)) return 0;
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e === u || e.kind !== 'unit' || e.owner !== u.owner || e.stance !== 'line' || !sw.classes.includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - u.x, e.y - u.y) <= sw.radius && ++n >= sw.allies) return sw.armor;
  }
  return 0;
}

// Dano extra de um tipo de unidade contra um tipo de alvo dado por técnicas (efeito unitBonus:
// Trabalho de sapa dobra o dano dos lanceiros a muralhas e portões). Multiplica o `bonus` fixo
// da unidade em data/units.json (trabalhadores ×3 contra muralhas: sapadores).
export function bonusMult(g, pid, unitType, targetType) {
  let m = 1;
  for (const ef of effects(g, pid)) if (ef.type === 'unitBonus' && ef.unit === unitType && ef.target === targetType) m *= ef.mult;
  return m;
}

// ------------------------------------------------- reparo e cerco (data/combat.json)

// Escada e torre (data/units.json, classe siege; data/combat.json, bloco scale).
export function isEngine(g, u) { return g.data.units[u.type].class === 'siege'; }
// Quem sobe pelo engenho (a infantaria): carros e trabalhadores seguem precisando de brecha.
// Modo de caminho da unidade: 'naval' para navios; para a infantaria, se sobe nos engenhos encostados.
export function pathMode(g, u) { return u.ship ? 'naval' : canClimb(g, u); }
export function canClimb(g, u) { const sc = g.data.combat && g.data.combat.scale; return !!sc && sc.classes.includes(g.data.units[u.type].class); }
// Tramo de muralha rival pronto: o portão não recebe engenho.
export function canScale(g, pid, t) { return !!t && t.kind === 'building' && hostile(g, pid, t.owner) && !!t.complete && !!g.data.buildings[t.type].wall && !g.data.buildings[t.type].gate; }
// O tramo livre mais perto de t (ele mesmo primeiro), a até 6 tiles, fora dos reservados em `taken`.
export function freeWallNear(g, pid, t, taken = null) {
  const m = g.s.map;
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (!canScale(g, pid, e) || m.scale[e.y * m.w + e.x] || (taken && taken.has(e.id))) continue;
    const d = Math.hypot(e.x - t.x, e.y - t.y);
    if (d <= 6 && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

export function repairDef(g) { return g.data.combat ? g.data.combat.repair || null : null; }

// Construção pronta e danificada: é o que os trabalhadores podem consertar.
export function needsRepair(g, b) {
  return !!repairDef(g) && b.kind === 'building' && b.complete && b.hp < maxHpOf(g, b);
}

// Custo de recuperar a vida inteira: uma fração do preço da obra. O Complexo do templo, que não
// se constrói, tem `repairCost` em data/buildings.json.
export function repairFullCost(g, b) {
  const def = g.data.buildings[b.type], base = def.repairCost || def.cost || {}, frac = repairDef(g).costFrac, out = {};
  for (const r of Object.keys(base)) out[r] = base[r] * frac;
  return out;
}

// Quanto falta pagar para deixar a construção inteira, arredondado para cima (botão Reparar).
export function repairCostNow(g, b) {
  const full = repairFullCost(g, b), gap = 1 - b.hp / maxHpOf(g, b), out = {};
  for (const r of Object.keys(full)) out[r] = Math.ceil(full[r] * gap);
  return out;
}

// Cidade sitiada (systems.updateSieges): a coleta de alimento cai, as rotas não partem e, sem
// comida, a população morre de fome.
export function besieged(g, pid) {
  const sg = g.s.players[pid].siege;
  return !!(sg && sg.active);
}

// Sistema reutilizável de campanhas: objetivos e eventos definidos em
// data/campaigns.json e avaliados aqui de forma determinística.
// Eventos têm "kind": historical (documentado, com fontes), simulated (gerado
// pela partida) ou context (explicação). A interface mostra essa distinção.
// Missões "sequential" (o tutorial) avaliam um objetivo por vez, na ordem; ao
// começar, um objetivo pode trazer tropas rivais ("spawn"), criadas aqui dentro do tick.

import { emit, addEntity, makeUnit, center } from './state.js';
import { countBuildings, popUsed, isResearching } from './rules.js';
import { nearestFreeTile } from './pathfinding.js';
import { applyLegacy } from './progress.js';
import { announceIndex } from './seasons.js';
import { citiesHeld, cityEntities, cityById, applyChapterLegacy } from './provinces.js';
import { chainHeld } from './network.js';
import { chipYield } from './chips.js';

// opts.player: o jogador humano (2 na transição de perspectiva); opts.legacy: o que esta
// missão herda da anterior (core/progress.js) — prev alimenta os eventos "da missão anterior".
export function startCampaign(g, campaignId, missionId, opts = {}) {
  const camp = g.data.campaigns[campaignId];
  const mission = camp.missions.find((m) => m.id === missionId) || camp.missions[0];
  const player = opts.player || 1;
  g.s.campaign = {
    campaignId,
    missionId: mission.id,
    player,
    objectives: Object.fromEntries(mission.objectives.map((o) => [o.id, 'active'])),
    fired: [],
    flags: { hungerSeen: false, attacked: false, proposals: {}, routes: {}, plundered: false, seized: false },
    spawned: {},
    prev: opts.legacy ? opts.legacy.prev : null,
    legacy: opts.legacy ? { from: opts.legacy.from, techs: opts.legacy.techs, bonuses: opts.legacy.bonuses } : null,
    chapterPrev: opts.chapter || null,   // o que o capítulo anterior deixou nesta missão (core/progress.js)
  };
  if (opts.legacy) applyLegacy(g, player, opts.legacy);
  if (opts.chapter) applyChapterLegacy(g, opts.chapter);
  if (mission.sequential) beginObjective(g, mission.objectives[0]);
}

// Parâmetros dos textos da missão: quem o jogador conduz, o rival e o governante (chaves de
// texto, traduzidas pelo i18n), para que os mesmos textos sirvam às duas perspectivas.
export function campaignParams(g, pid) {
  const s = g.s, me = s.players[pid], rival = s.players[rivalOf(g, pid)];
  const rulerName = (p) => (p && p.ruler && g.data.rulers ? g.data.rulers.rulers[p.ruler].nameKey : '');
  return {
    you: me ? g.data.factions[me.faction].nameKey : '',
    rival: rival ? g.data.factions[rival.faction].nameKey : '',
    ruler: rulerName(me), ruler2: rulerName(rival),
  };
}

export function currentMission(g) {
  const c = g.s.campaign;
  if (!c) return null;
  return g.data.campaigns[c.campaignId].missions.find((m) => m.id === c.missionId);
}

// Objetivo em andamento de uma missão sequencial (null quando todos terminaram).
export function currentObjective(g) {
  const m = currentMission(g);
  if (!m || !m.sequential) return null;
  return m.objectives.find((o) => g.s.campaign.objectives[o.id] === 'active') || null;
}

// Tropas que o objetivo traz ao começar: surgem no ponto "at" e avançam atacando até o
// Complexo do templo do jogador. Os ids ficam salvos para não repetir após carregar.
function beginObjective(g, o) {
  const c = g.s.campaign;
  if (!o || !o.spawn || c.spawned[o.id]) return;
  const sp = o.spawn;
  const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === c.player);
  const ids = [];
  for (let k = 0; k < sp.count; k++) {
    const t = nearestFreeTile(g.s.map, sp.at[0] + (k % 2), sp.at[1] + (k >> 1), 6);
    if (!t) continue;
    const u = addEntity(g, makeUnit(g, sp.unit, sp.owner, t.x + 0.5, t.y + 0.5));
    if (home) { const hc = center(home); u.order = { type: 'attackMove', x: hc.x, y: hc.y }; }
    ids.push(u.id);
  }
  c.spawned[o.id] = ids;
}

function regionExplored(g, pid, r) {
  const p = g.s.players[pid];
  const { w } = g.s.map;
  let seen = 0, total = 0;
  for (let y = r.y - r.r; y <= r.y + r.r; y++) for (let x = r.x - r.r; x <= r.x + r.r; x++) {
    if ((x - r.x) ** 2 + (y - r.y) ** 2 > r.r * r.r) continue;
    total++;
    if (p.explored[y * w + x]) seen++;
  }
  return total > 0 && seen / total >= 0.6;
}

// Retorna 'done' | 'failed' | 'active'. "atEnd" avalia objetivos de manutenção.
function evalObjective(g, o, pid, atEnd) {
  const s = g.s;
  const p = s.players[pid];
  const c = s.campaign;
  switch (o.type) {
    case 'victory': return s.winner === pid && (!o.victoryType || s.victoryType === o.victoryType) ? 'done' : s.winner ? 'failed' : 'active';
    case 'survive': return p.defeated ? 'failed' : atEnd ? 'done' : 'active';
    case 'research': return p.techs[o.tech] ? 'done' : 'active';
    case 'buildCount': return countBuildings(g, pid, o.building, true) >= o.count ? 'done' : 'active';
    case 'tradeCount': return p.stats.traded >= o.count ? 'done' : 'active';
    case 'imported': return ((p.stats.imported || {})[o.res] || 0) >= o.amount ? 'done' : 'active';
    // Capítulo 5: carga exportada, trilhos assentados, fio fiado.
    case 'exported': return ((p.stats.exported || {})[o.res] || 0) >= o.amount ? 'done' : 'active';
    case 'rails': return (p.stats.rails || 0) >= o.count ? 'done' : 'active';
    case 'produced': return ((p.stats.produced || {})[o.res] || 0) >= o.amount ? 'done' : 'active';
    case 'population': return popUsed(g, pid) >= o.count ? 'done' : 'active';
    case 'explore': return regionExplored(g, pid, o.region) ? 'done' : 'active';
    case 'noHunger': return c.flags.hungerSeen ? 'failed' : atEnd ? 'done' : 'active';
    case 'maxCivilianLosses': return (p.stats.lostCivilians || 0) > o.max ? 'failed' : atEnd ? 'done' : 'active';
    case 'gathering': return countUnits(g, pid, (u) => u.order && u.order.type === 'gather' && u.order.res === o.res) >= (o.count || 1) ? 'done' : 'active';
    case 'unitCount': return countUnits(g, pid, (u) => u.type === o.unit) >= o.count ? 'done' : 'active';
    case 'researchStarted': return p.techs[o.tech] || isResearching(g, pid, o.tech) ? 'done' : 'active';
    case 'decreeCount': return Object.keys(p.decrees || {}).length >= (o.count || 1) ? 'done' : 'active';
    case 'decreeId': return Object.values(p.decrees || {}).some((x) => x.id === o.decree) ? 'done' : 'active';
    case 'guedenaHold': return s.guedena && (s.guedena.held[pid] || 0) >= (o.seconds || 180) ? 'done' : 'active';
    case 'treatySworn': return s.diplomacy && (s.diplomacy.sworn[pid] || 0) > 0 ? 'done' : 'active';
    case 'tributeReceived': return (p.stats.tributeReceived || 0) >= (o.amount || 1) ? 'done' : 'active';
    // Capítulo 2: cidades submetidas (core/provinces.js). `after`: só conta depois do evento do cenário.
    case 'cityCount': {
      if (o.after && !(c.flags.script && c.flags.script[o.after])) return 'active';
      return citiesHeld(g, pid) >= o.count ? 'done' : 'active';
    }
    case 'cityCountEnd': return p.defeated ? 'failed' : atEnd ? (citiesHeld(g, pid) >= o.count ? 'done' : 'failed') : 'active';
    case 'cityTaken': return c.flags.cities && c.flags.cities['taken:' + o.city] ? 'done' : 'active';
    // Capítulo 3: alianças, pedágios, a cadeia do sal ao ouro e cidades mantidas até o fim.
    case 'pacts': return (p.stats.pacts || 0) >= o.count ? 'done' : 'active';
    case 'landings': return (p.stats.landings || 0) >= (o.count || 1) ? 'done' : 'active';
    // Capítulo 6 (rodada 48): soldados que desceram de um transporte (o caminhão da Voie Sacrée; core/navy.js, disembark).
    case 'landed': return (p.stats.landed || 0) >= (o.count || 1) ? 'done' : 'active';
    // Capítulo 7 (rodada 49, core/space.js): cargas que chegaram, tempo de transmissão e o pouso na Lua.
    case 'spaceLaunch': return ((p.space && p.space.okBy[o.payload]) || 0) >= (o.count || 1) ? 'done' : 'active';
    case 'spaceLink': return ((p.space && p.space.link) || 0) >= o.seconds ? 'done' : 'active';
    case 'spaceMoon': return p.space && p.space.landed ? 'done' : 'active';
    // Capítulo 8 (rodada 50, core/chips.js): encomendas entregues, lotes feitos e o rendimento de um nó já produzido.
    case 'chipsWins': return ((p.chips && p.chips.wins) || 0) >= (o.count || 1) ? 'done' : 'active';
    case 'chipsLots': return ((p.chips && p.chips.lots) || 0) >= (o.count || 1) ? 'done' : 'active';
    case 'chipsYield': return p.chips && (p.chips.byUnit[o.unit] || 0) > 0 && chipYield(g, pid, o.unit) >= o.min - 1e-9 ? 'done' : 'active';
    case 'tolls': return ((p.stats.tollGoods || {})[o.good] || 0) >= o.amount ? 'done' : 'active';
    case 'chain': return c.flags.chain || chainHeld(g, pid) ? 'done' : 'active';
    case 'cityHeldEnd': { const b = cityById(g, o.city); return p.defeated ? 'failed' : atEnd ? (b && b.owner === pid ? 'done' : 'failed') : 'active'; }
    case 'governors': return cityEntities(g).filter((b) => b.owner === pid && b.city.gov === o.kind).length >= o.count ? 'done' : 'active';
    case 'razedCount': return (p.stats.razed || 0) >= o.count ? 'done' : 'active';
    case 'battles': return (p.stats.citiesTaken || 0) + (p.stats.repelled || 0) >= o.count ? 'done' : 'active';
    case 'armySize': return countUnits(g, pid, (u) => !['civilian', 'siege', 'boat', 'caravan', 'train'].includes(g.data.units[u.type].class)) >= o.count ? 'done' : 'active';
    case 'routes': return (o.routes || []).every((r) => c.flags.routes && c.flags.routes[r]) ? 'done' : 'active';
    case 'unitInRegion': return countUnits(g, pid, (u) => !['civilian', 'boat', 'caravan', 'train'].includes(g.data.units[u.type].class) && Math.hypot(u.x - o.region.x, u.y - o.region.y) <= o.region.r) > 0 ? 'done' : 'active';
    case 'defeatSpawned': {
      const ids = (c.spawned && c.spawned[o.id]) || [];
      return ids.length && ids.every((id) => !s.entities.has(id)) ? 'done' : 'active';
    }
    default: return 'active';
  }
}

export function countUnits(g, pid, test) {
  let n = 0;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && e.owner === pid && test(e)) n++;
  return n;
}

function triggerMet(g, tr, pid) {
  const s = g.s;
  const c = s.campaign;
  switch (tr.type) {
    case 'time': return s.tick / 10 >= tr.t;
    case 'objective': return c.objectives[tr.id] === 'done';
    case 'tech': return !!s.players[tr.player === 'rival' ? rivalOf(g, pid) : pid].techs[tr.tech];
    case 'attacked': return c.flags.attacked;
    case 'decree': return Object.keys(s.players[pid].decrees || {}).length > 0;
    case 'truce': return !!s.diplomacy && s.diplomacy.truces > 0;
    case 'treaty': return !!s.diplomacy && (s.diplomacy.sworn[pid] || 0) > 0;
    case 'broken': return !!s.diplomacy && (s.diplomacy.broken[pid] || 0) > 0;
    case 'proposal': return !!(c.flags.proposals && c.flags.proposals[tr.kind || 'any']);
    case 'trade': return !!(c.flags.routes && c.flags.routes[tr.route || 'any']);   // viagem concluída (por rota)
    case 'plundered': return !!c.flags.plundered;                                      // carga do jogador apreendida ou saqueada
    case 'seized': return !!c.flags.seized;                                            // o jogador apreendeu carga rival
    case 'explored': return regionExplored(g, pid, tr.region);
    case 'season': {
      // Fase do ano em vigor (core/seasons.js): dispara na primeira vez em que a fase chega,
      // a partir do ano pedido (1 se omitido).
      const se = s.season;
      return !!se && se.id === tr.phase && se.year >= (tr.year || 1);
    }
    case 'climate': {
      // Clima do ano em vigor (core/seasons.js), já anunciado (do inverno em diante).
      const se = s.season;
      return !!se && se.climate === tr.kind && (se.streak || 1) >= (tr.streak || 1) && se.year >= (tr.year || 1) && se.index >= announceIndex(g.data.seasons);
    }
    case 'city': return !!(c.flags.cities && c.flags.cities[tr.action + ':' + (tr.city || 'any')]);   // capítulo 2: cidade tomada, perdida, em revolta, com governador, sem muralha
    case 'script': return !!(c.flags.script && c.flags.script[tr.id]);
    case 'space': {   // capítulo 7 (rodada 49, core/space.js): lançamentos, falhas, transmissão e viagem, do jogador ou do rival
      const sp = s.players[tr.player === 'rival' ? rivalOf(g, pid) : pid].space;
      if (!sp) return false;
      if (tr.what === 'launch') return sp.launches >= (tr.count || 1);
      if (tr.what === 'fail') return sp.fails >= (tr.count || 1);
      if (tr.what === 'ok') return (sp.okBy[tr.payload] || 0) >= (tr.count || 1);
      if (tr.what === 'link') return sp.link >= (tr.seconds || 1);
      if (tr.what === 'voyage') return sp.voyages >= 1;
      if (tr.what === 'abort') return sp.aborts >= 1;
      return false;
    }
    case 'chips': {   // capítulo 8 (rodada 50, core/chips.js): lotes, lotes perdidos, encomendas e choques, do jogador ou do rival
      if (tr.what === 'shock') return !!(s.chips && s.chips.shocks[tr.id]);
      if (tr.what === 'contract') return !!(s.chips && s.chips.n + (s.chips.open ? 1 : 0) >= (tr.count || 1));   // abertas até agora
      const ch = s.players[tr.player === 'rival' ? rivalOf(g, pid) : pid].chips;
      if (!ch) return false;
      if (tr.what === 'lot') return ch.lots >= (tr.count || 1);
      if (tr.what === 'scrap') return ch.scraps >= (tr.count || 1);
      if (tr.what === 'won') return ch.wins >= (tr.count || 1);
      return false;
    }
    case 'chapterPrev': return !!c.chapterPrev && s.tick / 10 >= (tr.t || 0);
    case 'end': return !!s.winner;
    case 'prev': {
      // Resultado da missão anterior (core/progress.js): vitória e tipo, ou derrota, e se o
      // jogador mudou de cidade; `t` adia o aviso para depois da abertura.
      const pv = c.prev;
      if (!pv) return false;
      if (tr.won !== undefined && pv.won !== tr.won) return false;
      if (tr.victoryType && pv.victoryType !== tr.victoryType) return false;
      if (tr.switched !== undefined && !!pv.switched !== tr.switched) return false;
      return s.tick / 10 >= (tr.t || 0);
    }
    default: return false;
  }
}

export function rivalOf(g, pid) {
  for (let i = 1; i < g.s.players.length; i++) if (i !== pid) return i;
  return pid === 1 ? 2 : 1;
}

export function updateCampaign(g, force = false) {
  const s = g.s;
  const c = s.campaign;
  if (!c || (!force && s.tick % 10 !== 0)) return;
  const mission = currentMission(g);
  const pid = c.player;
  const p = s.players[pid];
  if (p.hungry) c.flags.hungerSeen = true;
  for (const ev of g.events) {
    if (ev.type === 'notify' && ev.key === 'msg.underAttack' && ev.player === pid) c.flags.attacked = true;
    if (ev.type === 'proposal' && ev.player === pid) { const f = (c.flags.proposals ||= {}); f[ev.kind] = true; f.any = true; }
    if (ev.type === 'trade' && ev.player === pid) { const f = (c.flags.routes ||= {}); f[ev.route] = true; f.any = true; }
    if (ev.type === 'plundered' && ev.player === pid) c.flags.plundered = true;
    if (ev.type === 'seized' && ev.player === pid) c.flags.seized = true;
  }
  const atEnd = !!s.winner;
  // Na missão sequencial só o objetivo atual é avaliado; ao concluí-lo, o seguinte começa no mesmo tick.
  for (const o of mission.sequential ? [currentObjective(g)] : mission.objectives) {
    if (!o || c.objectives[o.id] !== 'active') continue;
    const st = evalObjective(g, o, pid, atEnd);
    if (st !== 'active') {
      c.objectives[o.id] = st;
      emit(g, { type: 'objective', player: pid, id: o.id, status: st, textKey: o.textKey });
      if (mission.sequential) beginObjective(g, currentObjective(g));
    }
  }
  for (const ev of mission.events) {
    if (c.fired.includes(ev.id)) continue;
    if (triggerMet(g, ev.trigger, pid)) {
      c.fired.push(ev.id);
      emit(g, { type: 'campaignEvent', player: pid, id: ev.id });
    }
  }
}

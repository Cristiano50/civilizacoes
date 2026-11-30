import {nearestNavalSpace} from './naval-space.js';
// Cidades submetidas (data/provinces.json, capítulo 2). Sargon derrubava as muralhas das cidades
// que vencia e punha "cidadãos de Agade" nos governos; depois delas vinha a revolta (fichas "Da
// cidade ao reino", "Cidadãos de Agade nos governos", "Ensis que ficaram" e "A grande revolta").
//
// A cidade é uma construção com o campo `city`: { id, loyalty, gov, razed, tributeT, garrison,
// revolted, warned, govSince, since }. Tomada quando a vida chega a zero (systems.dealDamage),
// muda de dono em vez de cair. Paga tributo ao dono, abriga gente e perde lealdade com o tempo;
// soldados de guarnição a seguram. Sem lealdade, volta a ser independente, com rebeldes.
//
// As cidades independentes pertencem a um terceiro jogador sem controlador (s.provinces.neutral),
// marcado `neutral`: não vence, não perde, não come e não negocia. Só o capítulo 2 tem cidades:
// sem `map.cities` no cenário, s.provinces fica ausente e nada aqui roda.

import { addEntity, makeUnit, makeBuilding, center, emit, removeEntity } from './state.js';
import { canAfford, missing, pay, provinceEffect, maxHpOf } from './rules.js';
import { nearestFreeTile , mainWater } from './pathfinding.js';
import { TERRAIN, TERRAIN_BUILDABLE } from './constants.js';
import { currentSeason } from './seasons.js';

const NOT_SOLDIERS = ['civilian', 'siege', 'boat', 'caravan', 'train'];

export function provincesDef(g) { return g.data.provinces || null; }
export function isNeutral(g, pid) { const pr = g.s.provinces; return !!pr && pr.neutral === pid; }

// As cidades do mapa, na ordem do cenário (determinista).
export function cityEntities(g) {
  const pr = g.s.provinces;
  if (!pr) return [];
  const out = [];
  for (const id of pr.ids) { const e = g.s.entities.get(id); if (e) out.push(e); }
  return out;
}
export function cityById(g, id) { return cityEntities(g).find((b) => b.city.id === id) || null; }
export function citiesHeld(g, pid) { let n = 0; for (const b of cityEntities(g)) if (b.owner === pid) n++; return n; }

// Quantas cidades valem o domínio: as do cenário (scenario.empire.need), ou todas.
export function empireNeed(g) {
  const pr = g.s.provinces;
  if (!pr) return Infinity;
  const e = g.data.scenarios[g.s.scenarioId].empire;
  return (e && e.need) || pr.ids.length;
}

export function hasEmpireVictory(g) {
  return !!g.s.provinces && (g.data.scenarios[g.s.scenarioId].victory || []).includes('empire');
}

// Soldados do dono e soldados inimigos em volta da cidade. Engenhos e trabalhadores não contam.
export function soldiersNear(g, b, radius = provincesDef(g).loyalty.radius) {
  const c = center(b);
  let own = 0, enemy = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || NOT_SOLDIERS.includes(g.data.units[e.type].class)) continue;
    if (Math.hypot(e.x - c.x, e.y - c.y) > radius) continue;
    if (e.owner === b.owner) own++; else enemy++;
  }
  return { own, enemy };
}

export function cityMaxHp(g, b) { return maxHpOf(g, b); }

function governorDef(g, b) {
  const P = provincesDef(g);
  return (b.city.gov && P.governors[b.city.gov]) || P.noGovernor;
}

// Lealdade perdida por segundo com a situação de agora (a guarnição entra à parte).
export function loyaltyDecay(g, b) {
  const P = provincesDef(g), L = P.loyalty, gov = governorDef(g, b);
  const owner = g.s.players[b.owner];
  const season = currentSeason(g);
  const dry = !!season && season.climate === 'dry';
  const noSalt = b.city.noSalt && g.data.network ? g.data.network.saltUse.decayMult : 1;   // capítulo 3: cidade sem sal
  const away = owner && owner.absent ? L.absentMult || 1 : 1;                              // capítulo 3: o rei em peregrinação
  return L.decay * gov.decayMult * provinceEffect(g, b.owner, 'loyaltyDecayMult', 1, b.city.gov) * (owner && owner.hungry ? L.hungryMult : 1) * (dry ? L.droughtMult : 1) * noSalt * away;
}

// Tributo de uma remessa com a lealdade de agora, por recurso, arredondado para baixo.
export function tributeNow(g, b) {
  const P = provincesDef(g), T = P.tribute, gov = governorDef(g, b);
  const frac = T.minFrac + (1 - T.minFrac) * b.city.loyalty / 100;
  const mult = gov.tributeMult * frac * provinceEffect(g, b.owner, 'tributeMult', 1, b.city.gov);
  const out = {};
  for (const [r, n] of Object.entries(b.city.tribute || T.amount)) out[r] = Math.floor(n * mult);   // capítulo 3: cada cidade paga o que tem (ouro, sal, cobre)
  return out;
}

// Marca na campanha o que aconteceu com uma cidade (eventos e objetivos da missão), direto no
// estado: os eventos da simulação podem não chegar ao tick em que a campanha se atualiza.
export function flagCity(g, pid, action, id) {
  const c = g.s.campaign;
  if (!c || pid !== c.player) return;
  const f = (c.flags.cities ||= {});
  f[action + ':' + id] = true;
  f[action + ':any'] = true;
}

// O soldado das guarnições, das revoltas e do reforço das independentes: o lanceiro, ou o do cenário (capítulo 6: o
// fuzileiro, rodada 48).
export function garrisonUnit(g) { return (g.data.scenarios[g.s.scenarioId] || {}).garrisonUnit || 'spearman'; }

// Capítulo 6 (rodada 48): na frente não há lealdade nem revolta; a vila muda de dono só pela força (scenario.front).
export function frontCities(g) { return !!(g.data.scenarios[g.s.scenarioId] || {}).front; }

function spawnAround(g, type, owner, b, n) {
  const c = center(b), out = [];
  for (let k = 0; k < n; k++) {   // em volta da cidade, um a cada ângulo
    const a = (k / Math.max(1, n)) * Math.PI * 2;
    const t = nearestFreeTile(g.s.map, Math.floor(c.x + Math.cos(a) * 4), Math.floor(c.y + Math.sin(a) * 4), 7, owner);
    if (t) out.push(addEntity(g, makeUnit(g, type, owner, t.x + 0.5, t.y + 0.5)));
  }
  return out;
}

function notifyCity(g, pid, key, b, level, extra = {}) {
  const c = center(b);
  emit(g, { type: 'notify', player: pid, key, params: { city: 'city.' + b.city.id, ...(extra.params || {}) }, level, x: c.x, y: c.y, ...(extra.forAll ? { forAll: true } : {}) });
}

// Vida da cidade a zero: muda de dono. A guarnição independente se rende; soldados de outro
// jogador seguem onde estão. As técnicas e os recursos do antigo dono não mudam.
export function captureCity(g, b, a) {
  const P = provincesDef(g), pr = g.s.provinces, c = b.city;
  const from = b.owner, by = a.owner;
  b.owner = by;
  b.hp = Math.round(cityMaxHp(g, b) * P.capture.hpFrac);
  b.queue = [];
  b.rally = null;
  c.loyalty = by === pr.neutral ? 100 : P.capture.loyalty;
  c.gov = null;
  c.govSince = null;
  c.tributeT = 0;
  c.warned = false;
  c.since = g.s.tick;
  if (from === pr.neutral) {
    const sc = center(b);
    for (const e of [...g.s.entities.values()]) {
      if (e.kind === 'unit' && e.owner === from && Math.hypot(e.x - sc.x, e.y - sc.y) <= P.loyalty.radius + 3) removeEntity(g, e);   // a guarnição se rende
    }
  }
  const taker = g.s.players[by], lost = g.s.players[from];
  if (taker) taker.stats.citiesTaken = (taker.stats.citiesTaken || 0) + 1;
  if (lost) lost.stats.citiesLost = (lost.stats.citiesLost || 0) + 1;
  flagCity(g, by, 'taken', c.id);
  flagCity(g, from, 'lost', c.id);
  if (by !== pr.neutral) notifyCity(g, by, 'msg.cityTaken', b, 'good');
  if (from !== pr.neutral) notifyCity(g, from, 'msg.cityLost', b, 'warn');
  emit(g, { type: 'city', action: 'taken', city: c.id, by, from });
}

// Sem lealdade (ou por ordem do cenário), a cidade se levanta: `to` passa a ser o dono e `n`
// rebeldes saem à rua. Com a muralha derrubada, levanta-se com menos gente.
export function revoltCity(g, b, to, n) {
  const P = provincesDef(g), pr = g.s.provinces, c = b.city;
  const from = b.owner;
  const rebels = Math.max(1, Math.round(n * (c.razed ? P.raze.rebelsMult : 1)));
  b.owner = to;
  b.queue = [];
  b.rally = null;
  c.gov = to === pr.neutral ? null : 'local';
  c.govSince = null;
  c.loyalty = to === pr.neutral ? 100 : P.capture.loyalty;
  c.tributeT = 0;
  c.warned = false;
  c.since = g.s.tick;
  c.garrison = rebels;
  c.revolted = (c.revolted || 0) + 1;
  spawnAround(g, garrisonUnit(g), to, b, rebels);
  const lost = g.s.players[from], front = frontCities(g);   // capítulo 6 (rodada 48): o roteiro toma a vila ou o forte, sem revolta
  if (lost) lost.stats.citiesLost = (lost.stats.citiesLost || 0) + 1;
  if (lost && !front) lost.stats.revolts = (lost.stats.revolts || 0) + 1;
  flagCity(g, from, front ? 'lost' : 'revolt', c.id);
  if (front) flagCity(g, to, 'taken', c.id);
  notifyCity(g, from, front ? 'msg.cityLost' : 'msg.cityRevolt', b, 'warn');
  if (to !== pr.neutral && g.s.players[to]) notifyCity(g, to, front ? 'msg.cityTaken' : 'msg.cityJoined', b, 'good');
  emit(g, { type: 'city', action: 'revolt', city: c.id, by: to, from });
}

export function governorStatus(g, pid, b, kind) {
  const P = provincesDef(g), def = P && P.governors[kind];
  if (frontCities(g)) return { ok: false, hidden: true, reasons: [] };   // capítulo 6 (rodada 48): a vila da frente não tem governador
  if (!def || !b || !b.city || b.owner !== pid) return { ok: false, reasons: [{ key: 'why.notYourCity' }] };
  const c = b.city;
  if (c.gov === kind) return { ok: false, active: true, reasons: [{ key: 'why.govActive' }] };
  const reasons = [];
  if (c.govSince !== null && c.govSince !== undefined) {
    const left = P.governorCooldown - (g.s.tick - c.govSince) / 10;
    if (left > 0) reasons.push({ key: 'why.govCooldown', params: { s: Math.ceil(left) } });
  }
  if (!canAfford(g.s.players[pid], def.cost || {})) reasons.push({ key: 'why.needRes', params: { missing: missing(g.s.players[pid], def.cost || {}) } });
  return { ok: reasons.length === 0, reasons };
}

export function setGovernor(g, pid, b, kind) {
  const P = provincesDef(g), def = P.governors[kind], c = b.city;
  pay(g.s.players[pid], def.cost || {});
  const first = !c.gov;
  c.gov = kind;
  c.govSince = g.s.tick;
  if (first && def.loyalty) c.loyalty = Math.max(0, Math.min(P.loyalty.max, c.loyalty + def.loyalty));
  const st = g.s.players[pid].stats;
  st.governors = (st.governors || 0) + 1;
  flagCity(g, pid, 'gov_' + kind, c.id);
  emit(g, { type: 'city', action: 'governor', city: c.id, by: pid, kind });
}

// Aliança com uma cidade independente (capítulo 3, `scenario.pacts`): em vez do cerco, um acordo pago.
// A guarnição passa para o aliado. Cada acordo encarece o seguinte. Ficha "A coalizão de Mari Jata".
export function pactCost(g, pid) {
  const P = provincesDef(g), n = g.s.players[pid].stats.pacts || 0, out = {};
  const mult = provinceEffect(g, pid, 'pactCostMult', 1);   // Mari Jata: a coalição custa menos
  for (const [r, v] of Object.entries((g.data.scenarios[g.s.scenarioId] || {}).pactCost || P.pact.cost)) out[r] = Math.round(v * (1 + P.pact.growth * n) * mult);
  return out;
}

export function pactStatus(g, pid, b) {
  const P = provincesDef(g), pr = g.s.provinces;
  if (!P || !pr || !P.pact || !g.data.scenarios[g.s.scenarioId].pacts) return { ok: false, hidden: true, reasons: [] };
  if (!b || !b.city || b.owner !== pr.neutral) return { ok: false, hidden: true, reasons: [] };
  const reasons = [], p = g.s.players[pid], cost = pactCost(g, pid), m = g.s.map;
  if (b.city.noPact) return { ok: false, reasons: [{ key: 'why.pactRefused' }] };
  if (p.controller === 'human' && !p.explored[(b.y + 1) * m.w + b.x + 1]) reasons.push({ key: 'why.pactUnknown' });   // a IA conhece as cidades da região
  if ((g.s.tick - (b.hitT ?? -1e9)) / 10 < P.pact.quiet) reasons.push({ key: 'why.pactFighting' });
  if (!canAfford(p, cost)) reasons.push({ key: 'why.needRes', params: { missing: missing(p, cost) } });
  return { ok: reasons.length === 0, reasons };
}

export function makePact(g, pid, b) {
  const P = provincesDef(g), pr = g.s.provinces, c = b.city, cost = pactCost(g, pid);
  pay(g.s.players[pid], cost);
  const hc = center(b);
  for (const e of g.s.entities.values()) {
    if (e.kind === 'unit' && e.owner === pr.neutral && !e.net && !e.raider && Math.hypot(e.x - hc.x, e.y - hc.y) <= P.loyalty.radius + 3) e.owner = pid;   // a guarnição vira aliada
  }
  b.owner = pid;
  b.queue = [];
  c.gov = 'local';
  c.govSince = null;
  c.loyalty = P.pact.loyalty;
  c.tributeT = 0;
  c.warned = false;
  c.since = g.s.tick;
  const st = g.s.players[pid].stats;
  st.pacts = (st.pacts || 0) + 1;
  st.citiesTaken = (st.citiesTaken || 0) + 1;
  flagCity(g, pid, 'pact', c.id);
  flagCity(g, pid, 'taken', c.id);
  notifyCity(g, pid, 'msg.cityPact', b, 'good');
  emit(g, { type: 'city', action: 'pact', city: c.id, by: pid });
}

export function razeStatus(g, pid, b) {
  const P = provincesDef(g);
  if (frontCities(g)) return { ok: false, hidden: true, reasons: [] };   // capítulo 6 (rodada 48): nem muralha a derrubar
  if (!P || !b || !b.city || b.owner !== pid) return { ok: false, reasons: [{ key: 'why.notYourCity' }] };
  if (b.city.razed) return { ok: false, active: true, reasons: [{ key: 'why.alreadyRazed' }] };
  if (!canAfford(g.s.players[pid], P.raze.cost)) return { ok: false, reasons: [{ key: 'why.needRes', params: { missing: missing(g.s.players[pid], P.raze.cost) } }] };
  return { ok: true, reasons: [] };
}

export function razeCity(g, pid, b) {
  const P = provincesDef(g), c = b.city;
  pay(g.s.players[pid], P.raze.cost);
  c.razed = true;
  b.hp = Math.min(b.hp, cityMaxHp(g, b));
  c.loyalty = Math.max(0, c.loyalty + P.raze.loyalty);
  const st = g.s.players[pid].stats;
  st.razed = (st.razed || 0) + 1;
  flagCity(g, pid, 'razed', c.id);
  notifyCity(g, pid, 'msg.cityRazed', b, 'info');
  emit(g, { type: 'city', action: 'razed', city: c.id, by: pid });
}

// Incursão do roteiro (capítulo 3): cavaleiros de um terceiro povo, sem Estado no mapa, avançam
// até a cidade pedida; pertencem ao jogador neutro e, sem controlador, seguem a ordem que tiverem.
function runRaid(g, pr, r) {
  const target = cityById(g, r.target);
  if (!target) return;
  const tc = center(target);
  for (let k = 0; k < r.count; k++) {
    const t = nearestFreeTile(g.s.map, r.at[0] + (k % 3), r.at[1] + (k >> 1), 8, pr.neutral);
    if (!t) continue;
    const u = addEntity(g, makeUnit(g, r.unit, r.owner || pr.neutral, t.x + 0.5, t.y + 0.5));
    u.order = { type: 'attackMove', x: tc.x, y: tc.y };
    u.raider = true;
  }
}

// Frota do roteiro (capítulo 4): chega pelo mar; com `stay`, vai embora no prazo (core/navy.js).
function runFleet(g, f) {
  for (let k = 0; k < f.count; k++) {
    const t = nearestNavalSpace(g, f.at[0] + (k % 3) * 2, f.at[1] + (k >> 1) * 2, 14, f.owner);
    if (!t) continue;
    const u = addEntity(g, makeUnit(g, f.unit, f.owner, t.x + 0.5, t.y + 0.5));
    if (f.stay) u.expires = g.s.tick + f.stay * 10;
    if (f.goTo) u.order = { type: 'attackMove', x: f.goTo[0], y: f.goTo[1] };
  }
}

// Reforço do roteiro (Japão: o exército de Oda chega a Nagashino): tropas por terra perto de `at`, para
// `owner`; com `goTo`, já marcham.
function runArmy(g, a) {
  let k = 0;
  for (const [type, n] of Object.entries(a.units)) for (let i = 0; i < n; i++, k++) {
    const t = nearestFreeTile(g.s.map, Math.floor(a.at[0] + (k % 4)), Math.floor(a.at[1] + Math.floor(k / 4)), 10, a.owner);
    if (!t) continue;
    const u = addEntity(g, makeUnit(g, type, a.owner, t.x + 0.5, t.y + 0.5));
    if (a.goTo) u.order = { type: 'attackMove', x: a.goTo[0], y: a.goTo[1] };
  }
}

// Navio de fora (Japão: o junco com os portugueses em 1543): ancora perto de `at` por `stay` segundos;
// enquanto está ali, quem tem a cidade da visita pode negociar com ele (rules.visitFor).
function runVisit(g, pr, v) {
  const t = nearestNavalSpace(g, v.at[0], v.at[1], 14, pr.neutral);
  if (t) {
    const u = addEntity(g, makeUnit(g, v.unit, pr.neutral, t.x + 0.5, t.y + 0.5));
    u.expires = g.s.tick + v.stay * 10;
  }
  g.s.visit = { id: v.id, city: v.city, until: g.s.tick + v.stay * 10 };
}

function runScript(g, pr, P) {
  const scn = g.data.scenarios[g.s.scenarioId];
  const t = g.s.tick / 10;
  for (const a of scn.script || []) {
    if (t < a.at) continue;
    const again = pr.script.includes(a.id);
    // Capítulo 6 (rodada 48): o passo com `every` volta a cada `every` s até `until`; com `whileCity`, só enquanto a
    // cidade dada for do dono dado (o reforço pela Voie Sacrée chega enquanto Verdun resiste). O próximo fica salvo.
    if (a.every) {
      const next = (pr.next ||= {});
      if (t < (next[a.id] ?? a.at) || (a.until && t > a.until)) continue;
      next[a.id] = (next[a.id] ?? a.at) + a.every;
      const wc = a.whileCity && cityById(g, a.whileCity.city);
      if (a.whileCity && (!wc || wc.owner !== a.whileCity.owner)) continue;
      if (again) {   // das outras vezes, só o reforço e o aviso curto; a primeira segue como os outros passos
        if (a.army) runArmy(g, a.army);
        if (a.againKey) emit(g, { type: 'notify', player: a.army ? a.army.owner : 0, key: a.againKey, level: 'info', ...(a.army ? {} : { forAll: true }) });
        continue;
      }
      pr.script.push(a.id);
    } else if (again) continue;
    else pr.script.push(a.id);
    if (a.raid) runRaid(g, pr, a.raid);
    if (a.fleet) runFleet(g, a.fleet);
    if (a.army) runArmy(g, a.army);
    if (a.visit) runVisit(g, pr, { id: a.id, ...a.visit });
    if (a.grantTech) for (const p of g.s.players) if (p && !p.neutral) p.techs[a.grantTech] = true;   // capítulo 5: a Lei das Fábricas vale para todos
    const to = a.to === 'neutral' ? pr.neutral : a.to, from = a.from === 'neutral' ? pr.neutral : a.from;
    for (const b of cityEntities(g)) {
      if (!a.cities || b.owner !== from || !a.cities.includes(b.city.id)) continue;
      revoltCity(g, b, to, a.rebels || P.revolt.rebels);
    }
    const c = g.s.campaign;
    if (c) (c.flags.script ||= {})[a.id] = true;
    if (a.notifyKey) emit(g, { type: 'notify', player: 0, key: a.notifyKey, level: 'warn', forAll: true });
    emit(g, { type: 'city', action: 'script', id: a.id });
  }
}

function updateIndependent(g, b, P) {
  // A cidade independente volta a armar gente devagar, se ninguém a ataca.
  const c = b.city, t = g.s.tick / 10;
  // A guarnição que foi atrás de alguém volta para a cidade (sem controlador, ninguém a chama).
  if (t % 20 === 0) {
    const hc = center(b);
    for (const e of g.s.entities.values()) {
      if (e.kind !== 'unit' || e.aboard || e.owner !== b.owner || e.order || e.net || Math.hypot(e.x - hc.x, e.y - hc.y) <= P.loyalty.radius) continue;
      const home = cityEntities(g).filter((o) => o.owner === b.owner).sort((x, y) => Math.hypot(center(x).x - e.x, center(x).y - e.y) - Math.hypot(center(y).x - e.x, center(y).y - e.y))[0];
      if (home === b) e.order = { type: 'attackMove', x: hc.x + 3, y: hc.y + 3 };
    }
  }
  if (!c.garrison || t % P.independent.regenEvery !== 0) return;
  const near = soldiersNear(g, b);
  if (near.enemy === 0 && near.own < c.garrison) spawnAround(g, garrisonUnit(g), b.owner, b, 1);
}

// Capítulo 5: a mina (ou a vila) com contrato manda o que produz pelos trilhos do dono — só chega se um trilho
// dele encostado na cidade levar, por trilhos dele, a uma estação dele (railLinked). Não há lealdade a perder
// nem revolta; sem a ligação, avisa uma vez e nada chega até ela voltar.
function updateContract(g, b, P) {
  const c = b.city;
  c.tributeT += 1;
  if (c.tributeT < P.tribute.every) return;
  c.tributeT = 0;
  if (!railLinked(g, b, b.owner)) {
    if (!c.unserved) { c.unserved = true; notifyCity(g, b.owner, 'msg.cityNoRail', b, 'warn'); }
    return;
  }
  c.unserved = false;
  const p = g.s.players[b.owner];
  let total = 0;
  for (const [r, n] of Object.entries(c.tribute || {})) { p.resources[r] = (p.resources[r] || 0) + n; total += n; }
  p.stats.cityTribute = (p.stats.cityTribute || 0) + total;
}

// Trilho do dono encostado na cidade que, por trilhos dele (8 vizinhos), chega a uma estação pronta dele.
export function railLinked(g, b, pid) {
  const m = g.s.map, w = m.w, h = m.h;
  if (!m.rail) return false;
  const near = new Uint8Array(w * h);
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.owner !== pid || !e.complete) continue;
    const def = g.data.buildings[e.type];
    if (!def.trade || def.trade.carrier !== 'train') continue;
    for (let y = e.y - 1; y <= e.y + e.size; y++) for (let x = e.x - 1; x <= e.x + e.size; x++) if (x >= 0 && y >= 0 && x < w && y < h) near[y * w + x] = 1;
  }
  const seen = new Uint8Array(w * h), queue = [];
  for (let y = b.y - 1; y <= b.y + b.size; y++) for (let x = b.x - 1; x <= b.x + b.size; x++) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const i = y * w + x;
    if (m.rail[i] === pid && !seen[i]) { seen[i] = 1; queue.push(i); }
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head], x = i % w, y = (i - x) / w;
    if (near[i]) return true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!seen[j] && m.rail[j] === pid) { seen[j] = 1; queue.push(j); }
    }
  }
  return false;
}

function updateHeld(g, b, P) {
  if (g.s.map.rail && !g.s.eras) { updateContract(g, b, P); return; }   // capítulo 5; o capítulo 6 tem a grade dos trilhos das eras e vilas comuns
  const c = b.city, L = P.loyalty, pr = g.s.provinces;
  const near = soldiersNear(g, b);
  if (frontCities(g)) c.loyalty = L.max;   // capítulo 6 (rodada 48): sem lealdade a perder nem revolta
  else {
    let drift = -loyaltyDecay(g, b);
    if (near.own >= L.garrisonMin) drift += L.garrisonGain;
    c.loyalty = Math.max(0, Math.min(L.max, c.loyalty + drift));
    if (c.loyalty <= 0) { revoltCity(g, b, pr.neutral, P.revolt.rebels); return; }
    if (c.loyalty <= L.warnAt && !c.warned) { c.warned = true; notifyCity(g, b.owner, 'msg.cityUnrest', b, 'warn'); }
    else if (c.loyalty > L.warnAt + 10 && c.warned) c.warned = false;
  }
  c.tributeT += 1;
  if (c.tributeT >= P.tribute.every) {
    c.tributeT = 0;
    const p = g.s.players[b.owner];
    if (g.s.network && (g.data.scenarios[g.s.scenarioId].extraResources || []).includes('salt')) {   // capítulo 3: cada cidade consome sal; sem sal, a lealdade cai mais depressa
      const use = g.data.network.saltUse.perCity;
      if ((p.resources.salt || 0) >= use) { p.resources.salt -= use; if (c.noSalt) c.noSalt = false; }
      else if (!c.noSalt) { c.noSalt = true; notifyCity(g, b.owner, 'msg.cityNoSalt', b, 'warn'); }
    }
    if (near.enemy > 0) return;   // cidade sob ataque não manda remessa
    let total = 0;
    for (const [r, n] of Object.entries(tributeNow(g, b))) { p.resources[r] = (p.resources[r] || 0) + n; total += n; }
    p.stats.cityTribute = (p.stats.cityTribute || 0) + total;
  }
}

function updateEmpire(g, pr, P) {
  if (!hasEmpireVictory(g)) return;
  const rule = g.data.scenarios[g.s.scenarioId].empire;
  if (rule && rule.after && (typeof rule.after === 'number' ? g.s.tick / 10 < rule.after : !pr.script.includes(rule.after))) return;   // o domínio só conta depois do evento do roteiro (a grande revolta) ou de um tempo mínimo (capítulo 4)
  const need = empireNeed(g);
  for (let pid = 1; pid < g.s.players.length; pid++) {
    const p = g.s.players[pid];
    if (p.neutral || p.defeated) continue;
    if (rule && rule.only && !rule.only.includes(pid)) continue;   // capítulo 6 (rodada 48): em Amiens, só quem ataca vence pelas vilas
    if (citiesHeld(g, pid) >= need) {
      if (!p.empireHold) emit(g, { type: 'notify', player: 0, key: 'msg.empireStarted', params: { faction: g.data.factions[p.faction].nameKey, s: P.empire.hold }, level: 'warn', forAll: true });
      p.empireHold = (p.empireHold || 0) + 1;
    } else if (p.empireHold) {
      emit(g, { type: 'notify', player: 0, key: 'msg.empireBroken', params: { faction: g.data.factions[p.faction].nameKey }, level: 'info', forAll: true });
      p.empireHold = 0;
    }
  }
}

// Capítulo 5: o preço pago no porto (city.price, por recurso; core/trade.js baixa a cada carga entregue) sobe
// `recover` por segundo até 1.
function recoverPrice(g, b) {
  const P = g.data.trade && g.data.trade.train && g.data.trade.train.price;
  if (!P) return;
  for (const r of Object.keys(b.city.price)) b.city.price[r] = Math.min(1, b.city.price[r] + P.recover);
}

// Uma vez por segundo de jogo (systems.runSystems).
export function updateProvinces(g) {
  const pr = g.s.provinces;
  if (!pr || g.s.winner) return;
  const P = provincesDef(g);
  runScript(g, pr, P);
  for (const b of cityEntities(g)) {
    if (b.owner === pr.neutral) updateIndependent(g, b, P);
    else updateHeld(g, b, P);
    if (b.city.price) recoverPrice(g, b);   // capítulo 5: o preço no porto volta devagar
  }
  updateEmpire(g, pr, P);
}

// Montagem da partida: lugar livre perto de um ponto, em espiral (determinista).
function freeSpot(g, cx, cy, size, minR = 4) {
  const m = g.s.map;
  const free = (x, y) => {
    for (let ty = y - 1; ty <= y + size; ty++) for (let tx = x - 1; tx <= x + size; tx++) {
      if (tx < 1 || ty < 1 || tx >= m.w - 1 || ty >= m.h - 1) return false;
      if (m.occ[ty * m.w + tx]) return false;
      // Rodada 51: o chão de uma obra pisável também conta. Desde a rodada 33 os campos ficam em map.walk e não em
      // map.occ, e a largada dos capítulos 2 a 8 punha os campos uns sobre os outros, e casas e bases sobre eles.
      if (tx >= x && ty >= y && tx < x + size && ty < y + size && (!TERRAIN_BUILDABLE[m.terrain[ty * m.w + tx]] || (m.walk && m.walk[ty * m.w + tx]))) return false;
    }
    return true;
  };
  for (let r = minR; r < 22; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = Math.round(cx + dx - size / 2), y = Math.round(cy + dy - size / 2);
      if (free(x, y)) return { x, y };
    }
  }
  return null;
}

// As cidades da região e o jogador neutro que guarda as independentes (chamada por createGame).
export function setupProvinces(g, tpl, neutralId) {
  const s = g.s, P = provincesDef(g);
  s.provinces = { neutral: neutralId, ids: [], script: [] };
  for (const def of tpl.cities) {
    const owner = def.owner || neutralId;
    const size = g.data.buildings[P.building].size;
    const b = addEntity(g, makeBuilding(g, P.building, owner, def.x - size / 2, def.y - size / 2, true));
    b.city = { id: def.id, loyalty: owner === neutralId ? 100 : (def.loyalty ?? P.loyalty.start), gov: owner === neutralId ? null : (def.gov || 'local'), razed: !!def.razed, tributeT: 0, garrison: def.garrison || 0, revolted: 0, warned: false, govSince: null, since: 0 };
    if (def.tribute) b.city.tribute = { ...def.tribute };   // capítulo 3: o que esta cidade paga
    if (def.noPact) b.city.noPact = true;
    if (def.kind) b.city.kind = def.kind;   // capítulo 5: 'colliery' (mina), 'port' (porto), 'town' (vila)
    s.provinces.ids.push(b.id);
    if (def.garrison) spawnAround(g, garrisonUnit(g), owner, b, def.garrison);
  }
}

// O ponto de partida do capítulo 2: um século depois da primeira cidade, cada lado já tem escrita,
// irrigação e as obras de uma cidade formada (scenario.start: techs, buildings, units).
// Lugar livre encostado na água, o mais perto possível de (cx, cy): o estaleiro do começo da partida.
function coastSpot(g, cx, cy, size) {
  const m = g.s.map, main = g.data.scenarios[g.s.scenarioId].navy ? mainWater(m) : null;   // no capítulo 4 o estaleiro precisa do mar aberto
  for (let r = 2; r < 30; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = Math.round(cx + dx - size / 2), y = Math.round(cy + dy - size / 2);
      let ok = x >= 1 && y >= 1 && x + size < m.w - 1 && y + size < m.h - 1, wet = false;
      for (let ty = y; ok && ty < y + size; ty++) for (let tx = x; ok && tx < x + size; tx++) {
        const i = ty * m.w + tx;
        if (m.occ[i] || (m.walk && m.walk[i]) || !TERRAIN_BUILDABLE[m.terrain[i]] || (m.road && m.road[i])) ok = false;   // map.walk: os campos (rodada 51)
        if (!main) { if (m.dist[i] <= 1) wet = true; continue; }
        if (m.dist[i] <= 1) { if (touchesSea(m, tx, ty, main)) wet = true; else if (touchesPuddle(m, tx, ty, main)) ok = false; }
      }
      if (ok && wet) return { x, y };
    }
  }
  return null;
}

function touchesPuddle(m, x, y, main) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
    const i = ny * m.w + nx;
    if ((m.terrain[i] === TERRAIN.WATER || m.terrain[i] === TERRAIN.FORD) && !main(i)) return true;
  }
  return false;
}

// O canto toca o mar aberto e nenhum retalho de água: o navio sairia pelo retalho mais perto do centro.
function touchesSea(m, x, y, main) {
  let sea = false;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
    const i = ny * m.w + nx;
    if (m.terrain[i] !== TERRAIN.WATER && m.terrain[i] !== TERRAIN.FORD) continue;
    if (!main(i)) return false;
    sea = true;
  }
  return sea;
}

function ownQuay(g, pid) {
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'quay' && e.owner === pid) return e;
  return null;
}

export function applyScenarioStart(g, scn, map) {
  const st = scn.start;
  if (!st || (!st.techs && !st.buildings && !st.units && !scn.players.some((pl) => pl.buildings))) return;
  scn.players.forEach((pl, i) => {
    const pid = i + 1, p = g.s.players[pid], at = map.starts[i];
    for (const id of [...(st.techs || []), ...(pl.techs || [])]) {
      p.techs[id] = true;
      for (const ef of g.data.techs[id].effects || []) if (ef.type === 'stage') p.stage = Math.max(p.stage, ef.value);
    }
    for (const type of [...(st.buildings || []), ...(pl.buildings || [])]) {   // pl.buildings: as obras de um lado só (capítulo 5: os cais do canal)
      const def = g.data.buildings[type], spot = def.needsWater ? coastSpot(g, at.x, at.y, def.size) : freeSpot(g, at.x, at.y, def.size, 4);
      if (spot) addEntity(g, makeBuilding(g, type, pid, spot.x, spot.y, true));
    }
    for (const [type, n] of Object.entries({ ...(st.units || {}), ...(pl.units || {}) })) {   // pl.units: a tropa própria de um lado (Nagashino)
      const ship = g.data.units[type].class === 'ship';
      const from = ship ? (ownQuay(g, pid) || at) : at;   // navios nascem na água, junto ao Estaleiro
      for (let k = 0; k < n; k++) {
        const t = ship?nearestNavalSpace(g,from.x+3+(k%4),from.y+3+(k>>2),24,pid):nearestFreeTile(g.s.map,from.x+3+(k%4),from.y+3+(k>>2),9,pid);
        if (t) addEntity(g, makeUnit(g, type, pid, t.x + 0.5, t.y + 0.5));
      }
    }
  });
  // Quem nasceu onde uma obra acabou de ficar pronta vai para o tile livre mais próximo.
  const m = g.s.map;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.ship || !m.occ[Math.floor(e.y) * m.w + Math.floor(e.x)]) continue;
    const t = nearestFreeTile(m, Math.floor(e.x), Math.floor(e.y), 8, e.owner);
    if (t) { e.x = t.x + 0.5; e.y = t.y + 0.5; }
  }
}

// Capítulo 6 (rodada 48): as linhas que já existiam no começo (map.works): trincheira ou arame de um dono, prontos,
// tile a tile ao longo de cada polilinha `line`, só no chão de construir e livre. `gap`: a cada tantos tiles, uma
// passagem (o último tile de cada trecho fica de fora).
export function placeWorks(g, works) {
  const m = g.s.map;
  for (const wk of works) {
    if (!g.data.buildings[wk.type]) continue;
    const pts = wk.line;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = i ? 1 : 0; k <= n; k++) {
        if (wk.gap && k % wk.gap === wk.gap - 1) continue;
        const x = Math.round(x0 + (x1 - x0) * k / n), y = Math.round(y0 + (y1 - y0) * k / n);
        if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) continue;
        const j = y * m.w + x;
        if (m.occ[j] || m.walk[j] || !TERRAIN_BUILDABLE[m.terrain[j]]) continue;
        addEntity(g, makeBuilding(g, wk.type, wk.owner, x, y, true));
      }
    }
  }
}

// A cidade que o jogador conduziu no capítulo anterior resiste mais (simulação; core/progress.js).
export function applyChapterLegacy(g, ch) {
  const P = provincesDef(g), b = cityById(g, ch.city);
  if (!P || !b || !ch.garrison) return;
  b.city.garrison = (b.city.garrison || 0) + ch.garrison;
  spawnAround(g, garrisonUnit(g), b.owner, b, ch.garrison);
}

import {gunState} from './gun-state.js';
import {navalSpaceFree,nearestNavalSpace} from './naval-space.js';
// Sistemas executados a cada tick: comportamento de unidades, produção,
// construção, combate, neblina, abastecimento, comércio e vitória.

import { DT, TERRAIN, TERRAIN_SPEED, UPKEEP_INTERVAL, AUTO_AGGRO_RADIUS, HUNGER_PENALTY, SALT_RATE, SALT_RECOVER } from './constants.js';
import { findPath, isPassable, nearestFreeTile } from './pathfinding.js';
import { addEntity, removeEntity, makeUnit, center, distTo, emit, entitySize, markScale, releaseScale } from './state.js';
import { unitStat, gatherMult, farmYield, upkeepMult, saltMult, guedenaCounts, buildTimeOf, formationBonus, countBuildings, moveSpeed, shieldWall, formationDef, bonusMult, needsRepair, repairDef, repairFullCost, isAir, canTarget } from './rules.js';
import { waterDistance } from './map.js';
import { canClimb, pathMode, canScale, freeWallNear, maxHpOf, cargoOf, hillSight, hillRange, hillMult } from './rules.js';
import { updateNavy, navyDef, seatsFree, embark, disembark, sinkCargo, isTransport } from './navy.js';
import { updateDiplomacy, inTruce } from './diplomacy.js';
import { updateQuay, updateBoat, isCarrierClass } from './trade.js';
import { updateNetwork, updateMerchant, hasChainVictory, networkDef } from './network.js';
import { updateSeasons, farmFlooded, saltSeasonMult, leachRate, currentSeason } from './seasons.js';
import { updateProvinces, captureCity, hasEmpireVictory, provincesDef } from './provinces.js';
import { hostile, allied, teamOf, teamsOn, allAllied } from './teams.js';
import { updateRelations, relation } from './relations.js';
import { updateIndustry } from './mills.js';
import { placeUranium } from './eras.js';
import { spaceDef, resolveLaunch, readyToLaunch, updateSpace, spaceWinner, footprints } from './space.js';
import { chipsDef, resolveLot, fabHeld, updateChips, chipsWinner, waterMult } from './chips.js';

const REACH = 0.95;

// ---------------------------------------------------------------- movimento

function rectGoal(e, touch) {
  if (e.kind === 'unit') {
    const tx = Math.floor(e.x), ty = Math.floor(e.y);
    return { x0: tx, y0: ty, x1: tx, y1: ty, touch: true };
  }
  const sz = entitySize(e);
  return { x0: e.x, y0: e.y, x1: e.x + sz - 1, y1: e.y + sz - 1, touch };
}

function pointGoal(x, y, map) {
  const tx = Math.floor(x), ty = Math.floor(y);
  return { x0: tx, y0: ty, x1: tx, y1: ty, touch: !isPassable(map, tx, ty) };
}

// Último trecho em linha reta até a borda do alvo: o A* para no tile vizinho,
// mas a unidade pode estar num canto desse tile, fora do alcance.
function nudge(g, u, t) {
  let px, py;
  if (t.kind === 'unit') { px = t.x; py = t.y; } else {
    const sz = entitySize(t);
    px = Math.max(t.x, Math.min(t.x + sz, u.x));
    py = Math.max(t.y, Math.min(t.y + sz, u.y));
  }
  const dx = px - u.x, dy = py - u.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.1) return;
  const stepLen = Math.min(d - 0.08, moveSpeed(g, u) * DT);
  if (isAir(g, u)) { u.x += (dx / d) * stepLen; u.y += (dy / d) * stepLen; return; }   // era 8 (rodada 41): no ar, nada no caminho
  tryShift(g.s.map, u, (dx / d) * stepLen, (dy / d) * stepLen);
}

// Move até tocar a entidade-alvo. Retorna 'moving' | 'failed'.
function approach(g, u, t, key, repathDelay = 0) {
  const r = moveTo(g, u, rectGoal(t, true), key, repathDelay);
  if (r === 'arrived') { nudge(g, u, t); return 'moving'; }
  return r;
}

// Era 8 (rodada 41; ficha "A guerra no ar"): quem voa vai em linha reta ao ponto do alvo mais perto de si, por cima de
// muralhas, água e relevo, sem busca de caminho; o caminho guardado é só esse ponto, para o desenho saber que anda.
function flyTo(g, u, goal) {
  const m = g.s.map;
  const tx = Math.max(0.5, Math.min(m.w - 0.5, Math.max(goal.x0 + 0.5, Math.min(goal.x1 + 0.5, u.x))));
  const ty = Math.max(0.5, Math.min(m.h - 0.5, Math.max(goal.y0 + 0.5, Math.min(goal.y1 + 0.5, u.y))));
  const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy), step = moveSpeed(g, u) * DT;
  u.stuck = 0;
  if (Math.abs(dx - dy) > 0.01) u.face = dx - dy >= 0 ? 1 : -1;
  if (d <= Math.max(step, 0.05)) { u.x = tx; u.y = ty; u.path = null; return 'arrived'; }
  u.x += (dx / d) * step; u.y += (dy / d) * step;
  u.path = [{ x: tx, y: ty }]; u.pathIdx = 0;
  return 'moving';
}

// Retorna 'moving' | 'arrived' | 'failed'.
function moveTo(g, u, goal, key, repathDelay = 0) {
  if (isAir(g, u)) return flyTo(g, u, goal);
  const s = g.s;
  if (u.pathKey !== key || !u.path) {
    if (u.path && u.pathKey && repathDelay && s.tick - (u.pathTick || 0) < repathDelay) {
      // mantém o caminho atual por alguns ticks (perseguição)
    } else {
      // Destino dado como inalcançável há menos de 10 s, sem mudança nas construções nem na cheia
      // (map.occVersion): falha sem repetir a busca. Ondas barradas por muralhas pediam dezenas de
      // buscas pelo mapa inteiro por segundo (medido: 13 ms por tick na partida 2450).
      const occV = s.map.occVersion || 0;
      if (u.noPath && u.noPath.key === key && u.noPath.occ === occV && s.tick < u.noPath.until) { u.path = null; u.stuck = 4; return 'failed'; }
      if (g.loadProfile) g.loadProfile.paths++;
      const p = findPath(s.map, Math.floor(u.x), Math.floor(u.y), goal, 9000, u.owner, pathMode(g, u));   // portões próprios contam como passagem; a infantaria sobe pelos engenhos encostados
      u.pathKey = key;
      u.pathTick = s.tick;
      if (p === null) { u.path = null; return giveUp(g, u, key) ? 'failed' : 'moving'; }
      u.path = p;
      u.pathPartial = !!p.partial;
      u.pathIdx = 0;
    }
  }
  const r = followPath(g, u);
  if (r === 'end') {
    const partial = u.pathPartial;
    u.path = null;
    if (partial) return giveUp(g, u, key) ? 'failed' : 'moving';
    return 'arrived';
  }
  return 'moving';
}

// Mais uma tentativa sem chegar: na quarta desiste e anota o destino como inalcançável por 10 s.
function giveUp(g, u, key) {
  u.stuck = (u.stuck || 0) + 1;
  if (u.stuck <= 3) return false;
  u.noPath = { key, occ: g.s.map.occVersion || 0, until: g.s.tick + 100 };
  return true;
}

function followPath(g, u) {
  const m = g.s.map;
  const here = Math.floor(u.y) * m.w + Math.floor(u.x), tile = m.terrain[here], climb = pathMode(g, u);
  let budget = moveSpeed(g, u) * (TERRAIN_SPEED[tile] || 1) * DT;   // em formação, o passo de marcha (rules.moveSpeed)
  if (m.scale && m.occ[here] !== 0 && m.scale[here] === u.owner) budget *= m.climb[here] / 100;   // subindo pelo engenho
  const path = u.path;
  while (budget > 0 && u.pathIdx < path.length) {
    const wp = path[u.pathIdx];
    // O caminho pode ter ficado obsoleto (nova construção no trajeto): recalcula.
    if (!isPassable(m, Math.floor(wp.x), Math.floor(wp.y), u.owner, climb)) { u.path = null; return 'moving'; }
    const dx = wp.x - u.x, dy = wp.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.001) u.face = dx - dy >= 0 ? 1 : -1;
    if (d <= budget) {
      u.x = wp.x; u.y = wp.y; budget -= d; u.pathIdx++;
    } else {
      u.x += (dx / d) * budget; u.y += (dy / d) * budget; budget = 0;
    }
  }
  return u.pathIdx >= path.length ? 'end' : 'moving';
}

function faceTo(u, t) {
  const c = center(t);
  const dx = c.x - u.x, dy = c.y - u.y;
  if (Math.abs(dx - dy) > 0.01) u.face = dx - dy >= 0 ? 1 : -1;
}

// ------------------------------------------------------------------ buscas

export function isVisibleTo(g, pid, e) {
  const p = g.s.players[pid];
  const m = g.s.map;
  if (e.kind === 'unit') {
    if (p.visible[Math.floor(e.y) * m.w + Math.floor(e.x)] !== 1) return false;
    const st = g.data.units[e.type].stealth;
    return !st || !hostile(g, pid, e.owner) || detects(g, pid, e, st);
  }
  const sz = entitySize(e);
  for (let y = e.y; y < e.y + sz; y++) for (let x = e.x; x < e.x + sz; x++) if (p.visible[y * m.w + x]) return true;
  return false;
}

// Era 10 (rodada 44; ficha "O submarino nuclear"): a unidade com `stealth` (data/units.json) só aparece ao inimigo com
// uma unidade dele, ou de um aliado dele, a até `stealth` tiles, com uma que tenha `sonar` a até esse alcance, ou por
// 3 s depois de cada disparo. Sem estado: conta-se na hora, e só para quem tem `stealth`, que é pouca gente.
export function detects(g, pid, e, radius) {
  if (e.atkT != null && g.s.tick - e.atkT < 30) return true;
  for (const o of g.s.entities.values()) {
    if (o.kind !== 'unit' || o.aboard || o.abroad || !g.s.players[o.owner] || g.s.players[o.owner].neutral || hostile(g, pid, o.owner)) continue;
    const d = Math.hypot(o.x - e.x, o.y - e.y), sonar = g.data.units[o.type].sonar || 0;
    if (d <= radius || d <= sonar) return true;
  }
  return false;
}

export function findEnemyNear(g, u, radius, unitsFirst = true) {
  if (g.loadProfile) g.loadProfile.scans++;
  let best = null, bestD = Infinity, bestPri = 9;
  const truce = inTruce(g);
  if (truce && !g.s.provinces) return null;   // juramento em vigor: ninguém adquire alvo rival por conta própria
  for (const e of g.s.entities.values()) {
    if (!hostile(g, u.owner, e.owner) || e.kind === 'node' || e.aboard) continue;   // nem o próprio, nem aliado (rodada 30), nem a natureza
    if (truce && !g.s.players[e.owner].neutral && !g.s.players[u.owner].neutral) continue;   // o juramento é entre os dois reis: as cidades independentes ficam de fora
    if (e.kind === 'unit' && isCarrierClass(g.data.units[e.type].class)) continue;   // barcos e caravanas não são alvo: são retidos (core/trade.js)
    const d = distTo(u.x, u.y, e);
    if (d > radius) continue;
    if (!isVisibleTo(g, u.owner, e)) continue;
    if (e.ship && !u.ship && unitStat(g, u.owner, u.type, 'range') < 2) continue;   // a lança não alcança o navio
    if (!canTarget(g, u, e)) continue;   // era 8 (rodada 41): do chão, só o fuzil e a metralhadora alcançam quem voa; a bomba só cai no chão
    if (u.ship && !e.ship && d > unitStat(g, u.owner, u.type, 'range') + 1) continue;   // de bordo, só o que está ao alcance
    const pri = !unitsFirst ? 0 : e.kind === 'unit' ? (g.data.units[e.type].class === 'civilian' ? 1 : 0) : 2;
    if (pri < bestPri || (pri === bestPri && d < bestD)) { best = e; bestD = d; bestPri = pri; }
  }
  return best;
}

export function nearestDropoff(g, pid, res, x, y) {
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.owner !== pid || !e.complete) continue;
    const def = g.data.buildings[e.type];
    if (!def.dropoff || !def.dropoff.includes(res)) continue;
    const d = distTo(x, y, e);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}

export function nearestNode(g, res, x, y, maxD = 12, pid = null) {
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'node' || g.data.nodes[e.type].resource !== res || e.amount <= 0) continue;
    if (pid && !g.s.players[pid].explored[e.y * g.s.map.w + e.x]) continue;
    const d = Math.hypot(e.x + 0.5 - x, e.y + 0.5 - y);
    if (d <= maxD && (d < bestD || (d === bestD && nearerMiddle(g, e.x + 0.5, e.y + 0.5, best.x + 0.5, best.y + 0.5)))) { bestD = d; best = e; }
  }
  return best;
}

// Desempate entre distâncias iguais: o ponto mais perto do centro do mapa. Ao contrário da
// ordem de criação, vale igual para as duas metades do mapa (rotação de 180°).
export function nearerMiddle(g, ax, ay, bx, by) {
  const cx = g.s.map.w / 2, cy = g.s.map.h / 2;
  return Math.hypot(ax - cx, ay - cy) < Math.hypot(bx - cx, by - cy);
}

// ----------------------------------------------------------------- combate

// Formação em linha (data/combat.json): parado ou em avanço, o soldado em formação só adquire
// alvos a `hold` tiles e, se saiu do posto para bater, larga a perseguição a essa distância dele.
function holdRadius(g, u, r) { const f = formationDef(g); return f && u.stance === 'line' ? Math.min(r, f.hold) : r; }
function leash(g, u) { const f = formationDef(g); return f && u.stance === 'line' ? f.hold : 10; }
// Em formação, quem foi empurrado do posto (separação, passagem de outros) volta a ele devagar.
function dressRanks(g, u) {
  const dx = u.post.x - u.x, dy = u.post.y - u.y, d = Math.hypot(dx, dy);
  if (d < 0.05) return;
  const step = Math.min(d, moveSpeed(g, u) * DT * 0.5);
  tryShift(g.s.map, u, (dx / d) * step, (dy / d) * step);
}

// Reage e procura inimigo por conta própria: só soldados. Trabalhadores lutam por ordem; engenhos não lutam.
function fights(def) { return def.class !== 'civilian' && def.class !== 'siege' && !def.unarmed; }   // era 9 (rodada 43): o avião de transporte e o porta-aviões (`unarmed`) não procuram briga

// Era 8 (rodada 41; ficha "A guerra de trincheiras"): a infantaria dentro de uma trincheira pronta do próprio lado (ou de
// um aliado) ganha a armadura dela contra todo golpe. Só nas partidas que podem chegar à era 8 (map.cover).
function trenchArmor(g, t) {
  const m = g.s.map;
  if (!m.cover || !m.walk) return 0;
  const i = Math.floor(t.y) * m.w + Math.floor(t.x);
  if (m.cover[i] !== 1 || g.data.units[t.type].class !== 'infantry') return 0;
  const tr = g.s.entities.get(m.walk[i]);
  return tr && tr.complete && !hostile(g, t.owner, tr.owner) ? g.data.buildings[tr.type].cover || 0 : 0;
}

function attackDamage(g, a, t) {
  const pid = a.owner;
  let atk = unitStat(g, pid, a.type, 'attack') + formationBonus(g, a);   // Formação cerrada: companheiros perto
  const def = g.data.units[a.type], wall = t.kind === 'unit' ? shieldWall(g, t) : 0;   // muro de escudos da formação
  if (def.bonus && def.bonus[t.type]) atk *= def.bonus[t.type];
  if (def.vsBuildings && t.kind === 'building') atk *= def.vsBuildings;   // era 6 (rodada 38): o canhão raiado contra muralhas e casas
  // Contra-unidades (rodada 27; data/combat.json counters): o atirador fere mais o lanceiro fora do muro de escudos.
  if (def.bonusLoose && def.bonusLoose[t.type] && !wall) atk *= def.bonusLoose[t.type];
  atk *= bonusMult(g, pid, a.type, t.type);   // Trabalho de sapa (data/techs.json)
  const armor = t.kind === 'unit' ? unitStat(g, t.owner, t.type, 'armor') + wall + trenchArmor(g, t) : g.data.buildings[t.type].armor;
  const dmg = Math.max(1, Math.round((atk - armor) * hillMult(g, a, t) * 10) / 10);   // relevo (rodada 31): o golpe de cima vale mais
  return dmg;
}
// Arcabuz de mecha (Japão; ficha "O arcabuz"): sem salitre no estoque ele não dispara ('dry'); na chuva a
// mecha e a escorva molham ('wet'), a menos que a Caixa laqueada o deixe disparar devagar ('slow'). Sem
// disparo, o arcabuzeiro luta de perto com o bloco `melee` de data/units.json.


function meleeDamage(g, a, t, m) {
  const armor = t.kind === 'unit' ? unitStat(g, t.owner, t.type, 'armor') + shieldWall(g, t) : g.data.buildings[t.type].armor;
  return Math.max(1, Math.round((m.attack - armor) * hillMult(g, a, t) * 10) / 10);
}

function dealDamage(g, a, t, damage = null) {
  const dmg = damage ?? attackDamage(g,a,t);
  t.hp -= dmg;
  t.hitT = g.s.tick;
  if(['worker','spearman','wagon','archer','slinger'].includes(a.type)||['worker','spearman','wagon','archer','slinger'].includes(t.type)){const c=center(t);emit(g,{type:'meleeCombatHit',attacker:a.id,attackerType:a.type,target:t.id,targetType:t.type,targetKind:t.kind,x:c.x,y:c.y,fromX:a.x,fromY:a.y,amount:dmg});}
  const victim = g.s.players[t.owner];
  if (victim && t.kind === 'building') victim.hitBy = { tick: g.s.tick, attacker: a.id, building: t.id };   // a IA acode à muralha atingida (ai.js, seção 8a)
  if (victim && g.s.tick - (victim.lastAlert || -9999) > 150) {
    victim.lastAlert = g.s.tick;
    const c = center(t);
    emit(g, { type: 'notify', player: t.owner, key: 'msg.underAttack', level: 'warn', x: c.x, y: c.y });
  }
  if (t.kind === 'unit' && fights(g.data.units[t.type]) && canTarget(g, t, a)) {   // era 8 (rodada 41): o bombardeado sem fuzil não persegue o avião
    const to = t.order;
    if (!to) t.order = { type: 'attack', target: a.id, auto: true, home: { x: t.x, y: t.y } };
    else if (to.type === 'attack' && !to.riposte && (!g.data.combat || g.data.combat.riposte !== false)) {
      // Atingido enquanto derruba uma construção: responde ao agressor e depois volta à obra
      // (ficha "A perseguição de Ur-Lumma"). Quem já luta com uma unidade termina essa luta.
      const cur = g.s.entities.get(to.target);
      if (cur && cur.kind === 'building') { t.order = { type: 'attack', target: a.id, riposte: true, resume: to }; t.path = null; t.pathKey = null; }
    }
  }
  if (t.hp <= 0) { if (t.city) captureCity(g, t, a); else kill(g, t, a); }   // cidade: muda de dono em vez de cair
}

function kill(g, t, a) {
  if (t.kind === 'unit' && isTransport(g, t)) sinkCargo(g, t, a);   // capítulo 4: quem está a bordo vai junto; era 7 (rodada 40), também no caminhão
  removeEntity(g, t);
  const victim = g.s.players[t.owner];
  if (victim) {
    victim.stats.lost++;
    if (t.kind === 'unit' && g.data.units[t.type].class === 'civilian') victim.stats.lostCivilians = (victim.stats.lostCivilians || 0) + 1;
  }
  if (a && g.s.players[a.owner]) g.s.players[a.owner].stats.killed++;
  const c = center(t);
  // id, entityType e face servem à apresentação (queda, ruína); não mudam a simulação
  emit(g, { type: 'death', kind: t.kind, owner: t.owner, x: c.x, y: c.y, id: t.id, entityType: t.type, face: t.face || 1 });
  if (t.kind === 'building') {
    emit(g, { type: 'notify', player: t.owner, key: 'msg.buildingLost', params: { bld: g.data.buildings[t.type].nameKey }, level: 'warn', quiet: !!g.data.buildings[t.type].wall, x: c.x, y: c.y });
    if (g.data.buildings[t.type].wall && a && a.owner !== t.owner && g.s.players[a.owner]) {
      // Brecha aberta numa muralha ou portão rival (ficha "Cerco e brecha")
      g.s.players[a.owner].stats.breaches = (g.s.players[a.owner].stats.breaches || 0) + 1;
      emit(g, { type: 'notify', player: a.owner, key: 'msg.breach', level: 'good', quiet: true, x: c.x, y: c.y });
    }
    const boat = t.boatId ? g.s.entities.get(t.boatId) : null;   // cais destruído: o barco dele some com a carga
    if (boat && !boat.dead) removeEntity(g, boat);
    lapsePosts(g, t.owner, t.type);   // cargo ligado à construção caída (data/people.json)
  }
}

// Cerco (ficha "Cerco e brecha"): a unidade cujo caminho está fechado por uma construção rival
// encostada (muralha, portão, qualquer obra) ataca-a e, aberta a brecha, retoma a ordem (resume).
function blockingBuilding(g, u) {
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || !hostile(g, u.owner, e.owner)) continue;
    const d = distTo(u.x, u.y, e);
    if (d <= 1.6 && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

function breach(g, u, o) {
  if (inTruce(g)) return false;
  // Sem brecha possível há menos de 10 s, com as mesmas construções: não procura de novo (a IA
  // reemitia o avanço a cada segundo e cada tentativa custava até seis buscas pelo mapa inteiro:
  // 7 ms por tick medidos na partida 2450).
  const occV = g.s.map.occVersion || 0;
  if (u.noBreach && u.noBreach.occ === occV && g.s.tick < u.noBreach.until) return false;
  const b = blockingBuilding(g, u) || breachPoint(g, u, o);
  if (!b || (o.type === 'attack' && o.target === b.id)) { u.noBreach = { occ: occV, until: g.s.tick + 100 }; return false; }
  u.order = { type: 'attack', target: b.id, breach: true, resume: o };
  u.path = null; u.pathKey = null; u.stuck = 0;
  return true;
}

// Fechado longe de qualquer construção (a margem do rio, com o vau murado adiante): a muralha ou o
// portão rival alcançável que mais encurta o caminho até o destino da ordem (até seis candidatos,
// um A* cada; só acontece quando um caminho falha, e a ordem retomada segue pela brecha).
export function breachPoint(g, u, o, accept = null) {
  let goal = null;
  if (o.type === 'attack') { const t = g.s.entities.get(o.target); if (t) goal = center(t); }
  else if (o.x !== undefined) goal = { x: o.x, y: o.y };
  if (!goal) return null;
  const cands = [];
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || !hostile(g, u.owner, e.owner) || !g.data.buildings[e.type].wall) continue;
    if (accept && !accept(e)) continue;
    const c = center(e);
    cands.push({ e, cost: Math.hypot(c.x - u.x, c.y - u.y) + Math.hypot(goal.x - c.x, goal.y - c.y) - (g.data.buildings[e.type].gate ? 3 : 0) });   // o portão, mais fraco, vale um desvio curto
  }
  cands.sort((p, q) => p.cost - q.cost || p.e.id - q.e.id);
  for (const { e } of cands.slice(0, 6)) {
    const p = findPath(g.s.map, Math.floor(u.x), Math.floor(u.y), rectGoal(e, true), 9000, u.owner);
    if (p && !p.partial) return e;
  }
  return null;
}

// Obra concluída que fechou alguém num bolsão (muralha entre o rio e as árvores; casas junto a um
// bosque): a unidade do dono encostada à obra sai para o tile pisável mais próximo fora do bolsão.
// Bolsão = região alcançável com menos de 12 tiles a partir do tile da unidade (medido: a IA
// emparedava o próprio construtor e depois o escolhia, preso, para todas as obras seguintes).
function freeEnclosed(g, b) {
  const m = g.s.map;
  for (const u of g.s.entities.values()) {
    if (u.kind !== 'unit' || u.aboard || isCarrierClass(g.data.units[u.type].class) || distTo(u.x, u.y, b) > 1.6) continue;
    const tx = Math.floor(u.x), ty = Math.floor(u.y);
    const pocket = smallRegion(m, tx, ty, u.owner, 12);
    if (!pocket) continue;
    const out = nearestOutside(m, tx, ty, pocket, u.owner);
    if (out) { u.x = out.x + 0.5; u.y = out.y + 0.5; u.path = null; u.pathKey = null; }
  }
}

function smallRegion(m, sx, sy, pid, limit) {
  const seen = new Set([sy * m.w + sx]), stack = [[sx, sy]];
  while (stack.length) {
    const [x, y] = stack.pop();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (!isPassable(m, nx, ny, pid)) continue;
      if (dx && dy && (!isPassable(m, x + dx, y, pid) || !isPassable(m, x, y + dy, pid))) continue;   // sem cortar quinas, como o A*
      const k = ny * m.w + nx;
      if (seen.has(k)) continue;
      seen.add(k);
      if (seen.size >= limit) return null;
      stack.push([nx, ny]);
    }
  }
  return seen;
}

function nearestOutside(m, x, y, pocket, pid) {
  for (let r = 1; r <= 6; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const nx = x + dx, ny = y + dy;
      if (isPassable(m, nx, ny, pid) && !pocket.has(ny * m.w + nx) && smallRegion(m, nx, ny, pid, 12) === null) return { x: nx, y: ny };
    }
  }
  return null;
}

// Muralha: o construtor que acabou um tramo segue ao tramo vizinho ainda por erguer.
function nextWallSite(g, u, flag = 'wall') {   // capítulo 5: 'track', o canteiro de trilho
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.owner !== u.owner || e.complete || !g.data.buildings[e.type][flag]) continue;
    const d = distTo(u.x, u.y, e);
    if (d <= 3 && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

// ---------------------------------------------------------------- unidades

function updateUnit(g, u) {
  const def = g.data.units[u.type];
  if (isCarrierClass(def.class)) return u.net ? updateMerchant(g, u) : updateBoat(g, u);   // barco do cais e caravana do mercado: só viajam (core/trade.js), não recebem ordens
  if (u.cd > 0) u.cd = Math.max(0, u.cd - DT);
  const o = u.order;
  if (u.lean && !(o && o.type === 'scale' && o.up)) releaseScale(g, u);   // ordem nova: o engenho deixa o tramo
  if (!o) {
    if (fights(def) && (g.s.tick + u.id) % 5 === 0) {
      const e = findEnemyNear(g, u, holdRadius(g, u, AUTO_AGGRO_RADIUS));   // em formação, só perto do posto
      if (e) u.order = { type: 'attack', target: e.id, auto: true, home: u.post || { x: u.x, y: u.y } };
    }
    if (u.stance === 'line' && u.post) dressRanks(g, u);
    return;
  }
  switch (o.type) {
    case 'move':
    case 'attackMove': {
      if (o.type === 'attackMove' && (g.s.tick + u.id) % 5 === 0) {
        const e = findEnemyNear(g, u, holdRadius(g, u, unitStat(g, u.owner, u.type, 'sight')));
        // Voltando ao posto da formação (o.post), o combate que encontra fica preso ao posto.
        if (e && !(isWallEntity(g, e) && engineUpNear(g, u))) { u.order = { type: 'attack', target: e.id, resume: o, ...(o.post ? { auto: true, home: { x: o.x, y: o.y } } : {}) }; u.path = null; return; }
      }
      const r = moveTo(g, u, pointGoal(o.x, o.y, g.s.map), `pt:${o.x},${o.y}`);
      if (r === 'arrived' && u.stance === 'line') u.post = { x: o.x, y: o.y };   // posto da formação: a fileira se recompõe nele
      if (r === 'failed' && fights(def) && breach(g, u, o)) return;   // muralha no caminho: abre brecha e segue
      if (r !== 'moving') { u.order = null; u.stuck = 0; }
      return;
    }
    case 'attack': return updateAttack(g, u, o);
    case 'board': return updateBoard(g, u, o);
    case 'land': return updateLand(g, u, o);
    case 'gather': return updateGather(g, u, o, def);
    case 'build': return updateBuild(g, u, o, def);
    case 'repair': return updateRepair(g, u, o);
    case 'scale': return updateScale(g, u, o, def);
    default: u.order = null;
  }
}

const isWallEntity = (g, e) => !!e && e.kind === 'building' && !!g.data.buildings[e.type].wall;

// Engenho do mesmo dono já encostado aqui perto: quem sobe não fica batendo no muro, o avanço segue
// por cima. (Medido: 54 engenhos encostados pela IA levaram 5 soldados, porque o avanço adquiria o
// tramo à vista e seguia batendo nele.)
function engineUpNear(g, u) {
  if (!canClimb(g, u)) return false;
  const R = g.data.combat.scale.freeRadius;
  for (const e of g.s.entities.values()) if (e.kind === 'unit' && e.owner === u.owner && e.lean && Math.hypot(e.x - u.x, e.y - u.y) <= R) return true;
  return false;
}

// Escada de assalto e torre de cerco (data/units.json, bloco `scale`; fichas "Escadas de assalto"
// e "Torres de cerco"): o engenho vai ao tramo rival, leva `setup` segundos para encostar e fica
// sobre o tile do muro (u.lean guarda o tile e o pé). Enquanto estiver de pé, a infantaria do dono
// passa por ali (state.markScale, pathfinding.isPassable); cai com o engenho, com o tramo ou com ordem nova.
function updateScale(g, u, o, def) {
  const t = g.s.entities.get(o.target);
  if (o.up) { if (!t) { releaseScale(g, u); u.order = null; } return; }
  if (!canScale(g, u.owner, t)) { u.order = null; return; }
  const m = g.s.map;
  if (m.scale[t.y * m.w + t.x]) {   // outro engenho chegou antes: vai ao tramo livre mais perto
    const alt = freeWallNear(g, u.owner, t);
    if (!alt) { u.order = null; return; }
    o.target = alt.id; o.t = 0; u.path = null; u.pathKey = null;
    return;
  }
  if (distTo(u.x, u.y, t) <= REACH) {
    u.path = null;
    if (inTruce(g)) return;   // juramento em vigor: o engenho espera ao pé do muro
    o.t = (o.t || 0) + DT;
    u.workT = g.s.tick;
    if (o.t >= def.scale.setup - 1e-9) raiseEngine(g, u, o, t);
    return;
  }
  if (approach(g, u, t, `b:${t.id}`) === 'failed') {
    u.order = null; u.stuck = 0;
    emit(g, { type: 'notify', player: u.owner, key: 'msg.scaleNoPath', level: 'warn', quiet: true, x: u.x, y: u.y });
  }
}

function raiseEngine(g, u, o, t) {
  const m = g.s.map, p = g.s.players[u.owner], victim = g.s.players[t.owner];
  u.lean = { i: t.y * m.w + t.x, x: u.x, y: u.y };
  u.x = t.x + 0.5; u.y = t.y + 0.5; u.path = null; u.pathKey = null;
  o.up = true;
  markScale(g, u, true);
  p.stats.scaled = (p.stats.scaled || 0) + 1;
  emit(g, { type: 'notify', player: u.owner, key: 'msg.scaleUp', level: 'good', quiet: true, x: u.x, y: u.y });
  if (victim) {
    victim.hitBy = { tick: g.s.tick, attacker: u.id, building: t.id };   // a IA acode como à muralha atingida (ai.js, seção 8a)
    emit(g, { type: 'notify', player: t.owner, key: 'msg.ladderUp', level: 'warn', x: u.x, y: u.y });
  }
  // Quem batia no muro ali perto, por brecha ou pelo avanço, larga o tramo e sobe (retoma a ordem que tinha).
  const R = g.data.combat.scale.freeRadius;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.owner !== u.owner || !canClimb(g, e) || !e.order || e.order.type !== 'attack' || !e.order.resume || !isWallEntity(g, g.s.entities.get(e.order.target))) continue;
    if (Math.hypot(e.x - u.x, e.y - u.y) > R) continue;
    e.order = e.order.resume; e.path = null; e.pathKey = null; e.stuck = 0;
  }
}

// Embarque (core/navy.js): o soldado vai à beira-mar mais perto do navio e sobe quando está ao alcance.
// Com o navio a caminho, espera na praia; navio parado e longe demais desfaz a ordem, com aviso.
function updateBoard(g, u, o) {
  const t = g.s.entities.get(o.target);
  if (!t || t.owner !== u.owner || !isTransport(g, t) || seatsFree(g, t) <= 0) { u.order = null; u.path = null; return; }
  if (Math.hypot(t.x - u.x, t.y - u.y) <= navyDef(g).boardReach) { embark(g, u, t); return; }
  const r = moveTo(g, u, pointGoal(t.x, t.y, g.s.map), `ship:${t.id}:${Math.floor(t.x)},${Math.floor(t.y)}`, 8);
  if (r === 'failed' && !t.order) {
    u.order = null; u.path = null; u.stuck = 0;
    emit(g, { type: 'notify', player: u.owner, key: 'msg.noBoarding', level: 'warn', quiet: true, x: u.x, y: u.y });
  }
}

// Desembarque: o navio vai ao ponto de água pedido e desce um a bordo por vez no tile de terra mais perto.
function updateLand(g, u, o) {
  if (!u.cargo || !u.cargo.length) { u.order = null; return; }
  const D = navyDef(g);
  if (!o.unloading) {
    if (moveTo(g, u, pointGoal(o.x, o.y, g.s.map), `pt:${o.x},${o.y}`) === 'moving') return;
    o.unloading = true; o.nextAt = g.s.tick; u.path = null; u.stuck = 0;
  }
  if (g.s.tick < o.nextAt) return;
  // Era 9 (rodada 43): do porta-aviões, o avião decola do tile do navio, sobre a água.
  // Era 10 (rodada 44): o helicóptero de carga (`landRadius` em data/units.json) põe os soldados bem perto dele.
  const t = o.launch ? { x: Math.floor(u.x), y: Math.floor(u.y) } : nearestFreeTile(g.s.map, Math.floor(u.x), Math.floor(u.y), g.data.units[u.type].landRadius || D.landRadius, u.owner);
  if (!t) {
    u.order = null;
    emit(g, { type: 'notify', player: u.owner, key: 'msg.noLanding', level: 'warn', quiet: true, x: u.x, y: u.y });
    return;
  }
  if (!o.counted) { o.counted = true; const p = g.s.players[u.owner]; p.stats.landings = (p.stats.landings || 0) + 1; }
  disembark(g, u, t, o.gx === undefined ? null : { type: 'attackMove', x: o.gx, y: o.gy });
  o.nextAt = g.s.tick + D.unloadTicks;
  if (!u.cargo || !u.cargo.length) u.order = null;
}

function updateAttack(g, u, o) {
  const t = g.s.entities.get(o.target);
  const endAttack = () => {
    u.order = o.resume || null; u.path = null; u.pathKey = null;
    // Em formação, quem saiu do posto para bater volta a ele (e bate no que encontrar a caminho).
    const back = u.post || o.home;
    if (!u.order && o.auto && o.home && u.stance === 'line' && Math.hypot(u.x - back.x, u.y - back.y) > 0.3) u.order = { type: 'attackMove', x: back.x, y: back.y, post: true };
  };
  if (!t || allied(g, u.owner, t.owner) || (g.s.relations && t.owner && !hostile(g, u.owner, t.owner)) || t.aboard) return endAttack();   // aliado (rodada 30) não é alvo; com a diplomacia entre várias cidades, quem está em paz também não
  if (t.kind === 'unit' && !isVisibleTo(g, u.owner, t)) return endAttack();
  if (!canTarget(g, u, t)) return endAttack();   // era 8 (rodada 41): quem não alcança o alto (ou o chão) desiste
  const gun = g.data.units[u.type].matchlock ? gunState(g, u) : null;
  const melee = gun === 'dry' || gun === 'wet' ? g.data.units[u.type].melee : null;
  const base = melee ? melee.range : unitStat(g, u.owner, u.type, 'range');
  const range = base + (melee ? 0 : hillRange(g, u, t, base));   // relevo (rodada 31): da colina, quem atira alcança mais quem está embaixo
  const d = distTo(u.x, u.y, t) - (t.kind === 'unit' ? 0.3 : 0);
  if (d <= range) {
    u.path = null;
    faceTo(u, t);
    if (u.cd <= 0 && melee) {
      const p = g.s.players[u.owner];
      if (gun === 'dry' && g.s.tick - (p.dryWarnAt ?? -1e9) >= 300) {   // um aviso a cada 30 s
        p.dryWarnAt = g.s.tick;
        emit(g, { type: 'notify', player: u.owner, key: 'msg.noPowder', level: 'warn', x: u.x, y: u.y });
      }
      dealDamage(g, u, t, meleeDamage(g, u, t, melee));
      u.cd = melee.cooldown;
      u.gunAttack = {tick:g.s.tick,mode:"melee",duration:u.cd};
      u.atkT = g.s.tick;
      return;
    }
    if (u.cd <= 0) {
      const shot=g.data.units[u.type].shot;   // arqueiro e fundeiro: preparo, voo e dano na chegada
      if (gun) {   // cada disparo gasta salitre do estoque
        const p = g.s.players[u.owner], pw = g.data.units[u.type].powder;
        p.resources.saltpeter -= pw;
        p.stats.powder = (p.stats.powder || 0) + pw;
      }
      if(shot) {
        const c=center(t);
        (g.s.projectiles ||= []).push({attacker:{id:u.id,owner:u.owner,type:u.type,x:u.x,y:u.y},target:t.id,owner:t.owner,damage:attackDamage(g,u,t),release:g.s.tick+shot.release,impact:g.s.tick+shot.impact,effect:shot.effect,x1:c.x,y1:c.y});
      } else dealDamage(g, u, t);
      u.cd = unitStat(g, u.owner, u.type, 'cooldown') * (gun === 'slow' ? 2 : 1);
      if(gun)u.gunAttack={tick:g.s.tick,mode:'shot',duration:u.cd};
      u.atkT = g.s.tick;
    }
    return;
  }
  if (o.auto && o.home && Math.hypot(u.x - o.home.x, u.y - o.home.y) > leash(g, u)) return endAttack();
  const key = t.kind === 'unit' ? `u:${t.id}:${Math.floor(t.x)},${Math.floor(t.y)}` : `b:${t.id}`;
  if (approach(g, u, t, key, 5) === 'failed') { if (!u.ship && !o.breach && breach(g, u, o)) return; endAttack(); }   // alvo atrás de muralha: brecha primeiro
}

function updateGather(g, u, o, def) {
  const p = g.s.players[u.owner];
  const cap = def.carry;
  if (u.carry && u.carry.res !== o.res) u.carry = null;
  if (o.phase === 'drop' || (u.carry && u.carry.amt >= cap - 1e-6)) {
    o.phase = 'drop';
    if (!u.carry) { o.phase = 'gather'; return; }
    const drop = nearestDropoff(g, u.owner, u.carry.res, u.x, u.y);
    if (!drop) {
      u.order = null;
      emit(g, { type: 'notify', player: u.owner, key: 'msg.needDropoff', params: { res: 'res.' + u.carry.res }, level: 'warn' });
      return;
    }
    if (distTo(u.x, u.y, drop) <= REACH) {
      const amt = Math.floor(u.carry.amt * 100) / 100;
      p.resources[u.carry.res] += amt;
      p.stats.gathered[u.carry.res] = (p.stats.gathered[u.carry.res] || 0) + amt;   // capítulo 7 (rodada 49): o ferro colhido não estava na conta e virava NaN, que o salvamento lia como 0
      emit(g,{type:'resourceDelivered',id:u.id,owner:u.owner,res:u.carry.res,amount:amt,x:u.x,y:u.y,drop:drop.id});
      u.carry = null;
      u.path = null;
      o.phase = 'gather';
      if (!o.target) u.order = null;
      return;
    }
    if (approach(g, u, drop, `d:${drop.id}`) === 'failed') u.order = null;
    return;
  }

  let t = o.target ? g.s.entities.get(o.target) : null;
  if (!t || (t.kind === 'node' && t.amount <= 0)) {
    const ref = o.last || { x: u.x, y: u.y };
    const repl = o.res === 'food' && t === undefined && o.wasFarm ? null : nearestNode(g, o.res, ref.x, ref.y, 10, u.owner);
    if (repl) { o.target = repl.id; t = repl; u.path = null; }
    else {
      o.target = null;
      if (u.carry && u.carry.amt > 0) { o.phase = 'drop'; return; }
      u.order = null;
      return;
    }
  }

  if (t.kind === 'building') {
    o.wasFarm = true;
    const inside = u.x >= t.x && u.x < t.x + t.size && u.y >= t.y && u.y < t.y + t.size;
    if (!inside) {
      const r = moveTo(g, u, rectGoal(t, false), `f:${t.id}`);
      if (r === 'failed') u.order = null;
      return;
    }
    u.path = null;
    const share = Math.max(1, (g._farmers && g._farmers.get(t.id)) || 1);
    const rate = def.gatherRate.farm * farmYield(g, t) * gatherMult(g, u.owner, 'farm') / share;
    addCarry(u, 'food', rate * DT);
    u.workT = g.s.tick;
    return;
  }

  if (distTo(u.x, u.y, t) <= REACH) {
    u.path = null;
    faceTo(u, t);
    const rate = def.gatherRate[o.res] * gatherMult(g, u.owner, o.res);
    const amt = Math.min(rate * DT, t.amount);
    t.amount -= amt;
    addCarry(u, o.res, amt);
    u.workT = g.s.tick;
    o.last = { x: t.x + 0.5, y: t.y + 0.5 };
    if (t.amount <= 1e-6) removeEntity(g, t);
    return;
  }
  if (approach(g, u, t, `n:${t.id}`) === 'failed') {
    // recurso inalcançável: tenta outro próximo
    o.target = null; o.last = { x: u.x, y: u.y }; u.stuck = 0;
  }
}

function addCarry(u, res, amt) {
  if (!u.carry || u.carry.res !== res) u.carry = { res, amt: 0 };
  u.carry.amt += amt;
}

function updateBuild(g, u, o, def) {
  const t = g.s.entities.get(o.target);
  if (!t || t.owner !== u.owner) {
    // Trilho: o canteiro some ao ficar pronto (layRail); quem trabalhava nele segue ao próximo canteiro de trilho ali perto.
    const next = o.track ? nextWallSite(g, u, 'track') : null;
    u.order = next ? { type: 'build', target: next.id, track: true } : null;
    if (next) u.path = null;
    return;
  }
  if (!o.track && g.data.buildings[t.type].track) o.track = true;
  if (t.complete) {
    // Muralha: segue para o tramo vizinho ainda por erguer (o traçado é uma linha de canteiros).
    const next = g.data.buildings[t.type].wall ? nextWallSite(g, u) : null;
    u.order = next ? { type: 'build', target: next.id } : g.data.buildings[t.type].farm ? { type: 'gather', target: t.id, res: 'food' } : null;
    u.path = null;
    return;
  }
  if (distTo(u.x, u.y, t) <= REACH) {
    u.path = null;
    faceTo(u, t);
    const bdef = g.data.buildings[t.type];
    const p = g.s.players[u.owner];
    const dp = unitStat(g, u.owner, u.type, 'buildRate') * DT * (p.hungry ? HUNGER_PENALTY : 1);
    t.progress += dp;
    t.hp = Math.min(bdef.hp, t.hp + (bdef.hp * 0.9 * dp) / bdef.buildTime);
    u.workT = g.s.tick;
    if (t.progress >= buildTimeOf(g, t.owner, t.type)) completeBuilding(g, t);   // Betume encurta os canais
    return;
  }
  if (approach(g, u, t, `c:${t.id}`) === 'failed') u.order = null;
}

// Reparo (data/combat.json, bloco repair; ficha "Refazer a muralha"): o trabalhador encostado
// conserta a construção própria e paga, conforme a vida recuperada, uma fração do preço da obra;
// leva `timeMult` vezes o tempo de obra. A construção atingida há menos de `quiet` segundos não se
// conserta: quem está atrás da muralha espera o assalto parar. Acabado um tramo, segue ao vizinho.
function updateRepair(g, u, o) {
  const t = g.s.entities.get(o.target), rp = repairDef(g);
  if (!t || t.owner !== u.owner || !rp || !needsRepair(g, t)) {
    const next = t && g.data.buildings[t.type].wall ? nextRepairSite(g, u) : null;
    u.order = next ? { type: 'repair', target: next.id } : null;
    u.path = null;
    return;
  }
  if (distTo(u.x, u.y, t) > REACH) {
    if (approach(g, u, t, `r:${t.id}`) === 'failed') u.order = null;
    return;
  }
  u.path = null;
  faceTo(u, t);
  if (g.s.tick - (t.hitT ?? -1e9) < rp.quiet * 10) return;   // sob ataque: espera
  const p = g.s.players[u.owner], maxHp = maxHpOf(g, t);
  const dp = unitStat(g, u.owner, u.type, 'buildRate') * DT * (p.hungry ? HUNGER_PENALTY : 1);
  const gap = maxHp - t.hp, dh = Math.min(gap, (maxHp * dp) / (buildTimeOf(g, t.owner, t.type) * rp.timeMult));
  const full = repairFullCost(g, t), share = dh / maxHp;
  for (const r of Object.keys(full)) {
    if ((p.resources[r] || 0) < full[r] * share) {
      u.order = null;
      emit(g, { type: 'notify', player: u.owner, key: 'msg.repairNoRes', level: 'warn', quiet: true });
      return;
    }
  }
  for (const r of Object.keys(full)) p.resources[r] -= full[r] * share;
  t.hp = dh === gap ? maxHp : t.hp + dh;
  if(dh===gap)emit(g,{type:'buildingRepaired',id:t.id,worker:u.id,owner:t.owner,x:t.x,y:t.y,size:t.size});
  p.stats.repaired = (p.stats.repaired || 0) + dh;
  u.workT = g.s.tick;
}

function nextRepairSite(g, u) {
  let best = null, bestD = Infinity;
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || e.owner !== u.owner || !g.data.buildings[e.type].wall || !needsRepair(g, e)) continue;
    const d = distTo(u.x, u.y, e);
    if (d <= 3 && d < bestD) { best = e; bestD = d; }
  }
  return best;
}

function completeBuilding(g, b) {
  emit(g,{type:'buildingCompleted',id:b.id,owner:b.owner,x:b.x,y:b.y,size:b.size,building:b.type});
  if (g.data.buildings[b.type].canal) { digCanal(g, b); return; }
  if (g.data.buildings[b.type].track) { layRail(g, b); return; }
  b.complete = true;
  b.progress = g.data.buildings[b.type].buildTime;
  freeEnclosed(g, b);   // quem ficou emparedado pela obra sai do bolsão
  b.since = g.s.tick;   // palmeiras jovens amadurecem a partir daqui (rules.orchardMaturity)
  const c = center(b);
  if (!g.data.buildings[b.type].wall && !g.data.buildings[b.type].line) emit(g, { type: 'notify', player: b.owner, key: 'msg.buildComplete', params: { bld: g.data.buildings[b.type].nameKey }, level: 'good', x: c.x, y: c.y });   // muralha, trincheira e arame (era 8, rodada 41): sem aviso por tramo
}

// Trilho pronto (capítulo 5): o canteiro some e o tile ganha o trilho do dono (map.rail), que não bloqueia a
// passagem nem sai do lugar. O mapa ganha uma versão nova, para o desenho dos trilhos se refazer.
function layRail(g, b) {
  const m = g.s.map, i = b.y * m.w + b.x;
  removeEntity(g, b);
  if (!m.rail) m.rail = new Uint8Array(m.w * m.h);
  m.rail[i] = b.owner;
  m.version = (m.version || 0) + 1;
  const st = g.s.players[b.owner].stats;
  st.rails = (st.rails || 0) + 1;
  emit(g, { type: 'railLaid', owner: b.owner, x: b.x, y: b.y });
}

// Canal escavado: o canteiro some e o tile vira água. A distância à água (fertilidade) é
// recalculada e o mapa ganha uma versão nova, para o desenho e as trilhas se refazerem.
function digCanal(g, b) {
  const m = g.s.map, i = b.y * m.w + b.x;
  removeEntity(g, b);
  m.terrain[i] = TERRAIN.WATER;
  m.dist = waterDistance(m.terrain, m.w, m.h);
  m.version = (m.version || 0) + 1;
  const p = g.s.players[b.owner];
  p.stats.canals = (p.stats.canals || 0) + 1;
  emit(g, { type: 'notify', player: b.owner, key: 'msg.canalDug', level: 'good', quiet: true, x: b.x + 0.5, y: b.y + 0.5 });
}

// Gu'edena: quem tem mais fazendas prontas na planície a domina; o domínio dá bônus
// (rules.effects) e conta tempo para os objetivos. Avaliado a cada segundo.
function updateGuedena(g) {
  const s = g.s;
  if (!s.map.guedena) return;
  const counts = guedenaCounts(g);
  let owner = 0, best = 0, tie = false;
  for (const pid of Object.keys(counts)) {
    const n = counts[pid];
    if (n > best) { best = n; owner = Number(pid); tie = false; } else if (n === best && n > 0) tie = true;
  }
  if (tie) owner = 0;
  const gd = s.guedena || (s.guedena = { owner: 0, counts: {}, held: {} });
  if (owner !== gd.owner) {
    gd.owner = owner;
    // Com três cidades ou mais (rodadas 30 e 33), o aviso diz quem domina, e o domínio do aliado é bom para a aliança.
    const many = s.players.filter((p) => p && !p.neutral).length > 2, params = owner ? { f: g.data.factions[s.players[owner].faction].nameKey } : undefined;
    for (let pid = 1; pid < s.players.length; pid++) {
      const ally = owner && owner !== pid && allied(g, owner, pid);
      emit(g, { type: 'notify', player: pid, key: owner === 0 ? 'msg.guedenaContested' : owner === pid ? 'msg.guedenaYours' : ally ? 'msg.guedenaAlly' : many ? 'msg.guedenaHeld' : 'msg.guedenaRival', ...(params ? { params } : {}), level: owner === pid || ally ? 'good' : 'warn' });
    }
  }
  gd.counts = counts;
  if (owner) gd.held[owner] = (gd.held[owner] || 0) + 1;
}

// ---------------------------------------------------------------- produção

function spawnUnit(g, b, type) {
  const rally = b.rally, naval=g.data.units[type].class==='ship';
  const ref = rally || { x: b.x + b.size + 0.5, y: b.y + b.size + 0.5 };
  let best = null, bestD = Infinity;
  for (let y = b.y - 1; y <= b.y + b.size; y++) {
    for (let x = b.x - 1; x <= b.x + b.size; x++) {
      if (x >= b.x && x < b.x + b.size && y >= b.y && y < b.y + b.size) continue;
      if(naval?!navalSpaceFree(g,x,y,b.owner):!isPassable(g.s.map,x,y,0,false))continue;
      const d = Math.hypot(x + 0.5 - ref.x, y + 0.5 - ref.y);
      if (d < bestD) { bestD = d; best = { x, y }; }
    }
  }
  if(!best)best=naval?nearestNavalSpace(g,b.x,b.y,20,b.owner):nearestFreeTile(g.s.map,b.x,b.y,20,0,false);
  if (!best) return null;
  const u = addEntity(g, makeUnit(g, type, b.owner, best.x + 0.5, best.y + 0.5));
  g.s.players[b.owner].stats.trained++;
  if (rally) {
    const t = rally.targetId ? g.s.entities.get(rally.targetId) : null;
    if (t && t.kind === 'node' && g.data.units[type].gatherRate) u.order = { type: 'gather', target: t.id, res: g.data.nodes[t.type].resource };
    else if (t && t.kind === 'building' && t.owner === b.owner && g.data.buildings[t.type].farm && g.data.units[type].gatherRate) u.order = { type: 'gather', target: t.id, res: 'food' };
    else u.order = { type: 'move', x: rally.x, y: rally.y };
  }
  return u;
}

function updateBuilding(g, b) {
  if (!b.complete) return;
  const p = g.s.players[b.owner];
  const yields = g.data.buildings[b.type].yields;   // Japão: a casa do salitre rende devagar, sem trabalhador
  // Capítulo 8 (rodada 50, core/chips.js): o reservatório enche com as chuvas e os tufões e seca na estiagem.
  if (yields && p) for (const [r, v] of Object.entries(yields)) p.resources[r] = (p.resources[r] || 0) + v * DT * (r === 'water' && chipsDef(g) ? waterMult(g, b.owner) : 1);
  if (g.data.buildings[b.type].farm) {
    if (g.data.buildings[b.type].work) return;   // palmeiral, curral e pesqueiro não salinizam (rules.farmYield)
    // Salinização: campo irrigado trabalhado sem pausa acumula sal (mais depressa no verão);
    // em pousio, recupera. A cheia lava o sal do campo que alagou (core/seasons.js).
    const worked = ((g._farmers && g._farmers.get(b.id)) || 0) > 0;
    if (farmFlooded(g, b)) b.salt = Math.max(0, (b.salt || 0) - leachRate(g) * DT);
    else if (worked && p.techs.irrigation) b.salt = Math.min(1, (b.salt || 0) + SALT_RATE * DT * saltMult(g, b.owner) * saltSeasonMult(g));
    else if (b.salt) b.salt = Math.max(0, b.salt - SALT_RECOVER * DT);
    return;
  }
  if (b.queue.length) {
    const q = b.queue[0];
    // Capítulo 8 (rodada 50, core/chips.js): o lote da Fábrica de chips não anda com a sala limpa parada (lote perdido) nem
    // com as fábricas do lado paradas por um terremoto.
    const lot = q.kind === 'unit' && g.data.units[q.type].lot && chipsDef(g);
    if (!(lot && fabHeld(g, b))) q.remaining -= DT * (p.hungry ? HUNGER_PENALTY : 1) * (q.kind === 'unit' ? reactorMult(g, b, p) : 1);
    // Capítulo 7 (rodada 49, core/space.js): a carga da corrida espacial sobe e pode falhar; a lunar espera a viagem anterior.
    const payload = q.kind === 'unit' && g.data.units[q.type].payload && spaceDef(g);
    if (q.remaining <= 0 && payload && !readyToLaunch(g, b.owner, q.type)) q.remaining = 0;
    else if (q.remaining <= 0) {
      b.queue.shift();
      const orbit = q.kind === 'unit' && g.data.units[q.type].orbit;
      if (payload) {
        resolveLaunch(g, b, q.type);
        p.stats.trained++;
      } else if (lot) {   // capítulo 8: o lote rende chips bons, vende e conta para a encomenda aberta
        resolveLot(g, b, q.type);
        p.stats.trained++;
      } else if (orbit) {   // era 10 (rodada 44; ficha "O satélite"): o satélite não entra no mapa; dá ao dono a visão do mapa inteiro
        p.satUntil = Math.max(p.satUntil || 0, g.s.tick) + Math.round(orbit * 10);
        p.stats.trained++;
        emit(g, { type: 'notify', player: b.owner, key: 'msg.satellite', params: { s: orbit }, level: 'good' });
        emit(g, { type: 'launch', player: b.owner, x: b.x + entitySize(b) / 2, y: b.y + entitySize(b) / 2, id: b.id });   // para o desenho: o foguete sobe da base
      } else if (q.kind === 'unit') {
        spawnUnit(g, b, q.type);
        emit(g, { type: 'notify', player: b.owner, key: 'msg.unitReady', params: { unit: g.data.units[q.type].nameKey }, level: 'info', quiet: true });
      } else {
        p.techs[q.type] = true;
        for (const ef of g.data.techs[q.type].effects || []) if (ef.type === 'stage') p.stage = ef.value;
        for (const ef of g.data.techs[q.type].effects || []) if (ef.type === 'era' && ef.value > (p.era || 1)) {   // partida com eras (rodada 35, core/eras.js): a cidade entra na era seguinte
          p.era = ef.value;
          if (g.data.eras && g.data.eras.uranium && ef.value >= g.data.eras.uranium.era) placeUranium(g);   // era 10 (rodada 44): as minas entram com a primeira cidade que chega
          emit(g, { type: 'era', player: b.owner, era: ef.value });
          for (const o of g.s.players) if (o && !o.neutral) emit(g, { type: 'notify', player: o.id, key: o.id === b.owner ? 'msg.eraUp' : 'msg.eraRival', params: { n: ef.value, era: 'era.' + ef.value, f: 'fac.' + p.faction }, level: o.id === b.owner ? 'good' : 'info' });
        }
        for (const ef of g.data.techs[q.type].effects || []) {   // Japão: os dois arcabuzes comprados vêm com quem os usa e com pólvora
          if (ef.type === 'grantUnits') for (let k = 0; k < ef.count; k++) spawnUnit(g, b, ef.unit);
          if (ef.type === 'grantResource') p.resources[ef.resource] = (p.resources[ef.resource] || 0) + ef.amount;
        }
        emit(g, { type: 'notify', player: b.owner, key: 'msg.researchDone', params: { tech: g.data.techs[q.type].nameKey }, level: 'good', tech: q.type });
      }
    }
  }
  if (g.data.buildings[b.type].trade) updateQuay(g, b);   // rotas e barco (core/trade.js)
  if (g.data.buildings[b.type].beer) updateBrewery(g, b, g.data.buildings[b.type].beer, p);
  if (g.data.buildings[b.type].market) updateMarketPrices(g, b, p);   // preços do mercado voltam ao normal
  if (g.data.buildings[b.type].reactor) updateReactor(g, b, g.data.buildings[b.type].reactor, p);
}

// Era 10 (rodada 44; ficha "A energia nuclear"): a Usina nuclear pronta queima `uranium` a cada `every` s; enquanto tem
// urânio, `p.reactorUntil` fica à frente do relógio, e as construções de `buildings` treinam `trainMult` vezes mais
// depressa (reactorMult, no começo da fila). Sem urânio, para, com o aviso, e volta sozinha quando ele chega.
function updateReactor(g, b, R, p) {
  b.reactorTick = (b.reactorTick || 0) + 1;
  if (b.reactorTick < R.every * 10) return;
  b.reactorTick = 0;
  const was = (p.reactorUntil || 0) > g.s.tick;
  if ((p.resources.uranium || 0) < R.uranium) {
    if (b.reactorOn) { b.reactorOn = false; emit(g, { type: 'notify', player: b.owner, key: 'msg.reactorStop', level: 'warn' }); }
    return;
  }
  p.resources.uranium -= R.uranium;
  p.reactorUntil = g.s.tick + R.every * 10 + 1;
  if (!was || !b.reactorOn) { b.reactorOn = true; emit(g, { type: 'notify', player: b.owner, key: 'msg.reactorOn', level: 'good', quiet: true }); }
}

// O passo da fila de unidades: com a usina ligada, as construções dela treinam mais depressa.
export function reactorMult(g, b, p) {
  if (!p || (p.reactorUntil || 0) <= g.s.tick) return 1;
  const R = reactorDef(g);
  return R && R.buildings.includes(b.type) ? R.trainMult : 1;
}
function reactorDef(g) {
  if (g._reactorDef === undefined) g._reactorDef = (Object.values(g.data.buildings).find((d) => d.reactor) || {}).reactor || null;
  return g._reactorDef;
}

// Cervejaria: a cada `every` s, com `minFood` ou mais em estoque, consome `food` de alimento e
// mantém as rações de cerveja (efeitos em rules.effects) por `lasts` s. Sem estoque, para.
function updateBrewery(g, b, beer, p) {
  b.brewTick = (b.brewTick || 0) + 1;
  if (b.brewTick < beer.every * 10) return;
  b.brewTick = 0;
  if (p.resources.food < beer.minFood) return;
  p.resources.food -= beer.food;
  p.stats.brewed = (p.stats.brewed || 0) + beer.food;
  const had = (p.beerUntil || 0) > g.s.tick;
  p.beerUntil = g.s.tick + Math.round(beer.lasts * 10);
  if (!had) emit(g, { type: 'notify', player: b.owner, key: 'msg.beer', level: 'good', quiet: true });
}

// ----------------------------------------------------------- separação

// Empurra quem se sobrepõe. A grade não muda o resultado do laço duplo: a célula tem o
// tamanho da folga, cada unidade só olha as nove em volta, e os pares seguem a ordem
// crescente do índice. Quem é empurrado troca de célula na hora — um empurrão pode
// aproximá-lo de alguém que ainda não entrou na lista. Terra e navio não se tocam, então
// cada grupo corre com a própria folga. `g.separatePairs` força o laço antigo.
// `g.separateTree` força a quadtree de conferência (não é o caminho do jogo).
function separate(g, units) {
  if (units.length < 2) return;
  if (g.separatePairs) { separatePairs(g, units); return; }
  if (g.separateTree) {
    const land = [];
    const sea = [];
    for (let i = 0; i < units.length; i++) (units[i].ship ? sea : land).push(units[i]);
    if (land.length > 1) separateQuad(g, land, 0.45);
    if (sea.length > 1) separateQuad(g, sea, 1.15);
    return;
  }
  const land = [];
  const sea = [];
  for (let i = 0; i < units.length; i++) (units[i].ship ? sea : land).push(units[i]);
  if (land.length > 1) separateNear(g, land, 0.45);
  if (sea.length > 1) separateNear(g, sea, 1.15);
}

function separatePairs(g, units) {
  const map = g.s.map;
  const prof = g.loadProfile;
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      if (!!a.ship !== !!b.ship) continue;
      if (prof) prof.bumps = (prof.bumps || 0) + 1;
      const gap = a.ship && b.ship ? 1.15 : 0.45;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) > gap || Math.abs(dy) > gap) continue;
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const push = (gap - d) * 0.25;
      const nx = d > 1e-4 ? dx / d : ((a.id * 7 + b.id) % 3) - 1 || 0.7;
      const ny = d > 1e-4 ? dy / d : ((a.id + b.id * 5) % 3) - 1 || -0.7;
      tryShift(map, a, -nx * push, -ny * push);
      tryShift(map, b, nx * push, ny * push);
    }
  }
}

const GRID_STRIDE = 16384;

function separateNear(g, units, gap) {
  const map = g.s.map;
  const n = units.length;
  const prof = g.loadProfile;
  const cells = new Map();
  const where = new Int32Array(n);
  const keyOf = (x, y) => (Math.floor(x / gap) + 8192) * GRID_STRIDE + (Math.floor(y / gap) + 8192);
  const listFor = (key) => {
    let list = cells.get(key);
    if (!list) { list = []; cells.set(key, list); }
    return list;
  };
  for (let i = 0; i < n; i++) {
    const key = keyOf(units[i].x, units[i].y);
    listFor(key).push(i);
    where[i] = key;
  }
  const relocate = (idx) => {
    const u = units[idx];
    const key = keyOf(u.x, u.y);
    if (key === where[idx]) return;
    const old = cells.get(where[idx]);
    old.splice(old.indexOf(idx), 1);
    if (!old.length) cells.delete(where[idx]);
    listFor(key).push(idx);
    where[idx] = key;
  };
  const mark = new Int32Array(n);
  let stamp = 1;
  const cand = [];
  for (let i = 0; i < n; i++) {
    const a = units[i];
    let ax = Math.floor(a.x / gap), ay = Math.floor(a.y / gap);
    cand.length = 0;
    if (++stamp === 0x7fffffff) { mark.fill(0); stamp = 1; }
    const take = (cx, cy, after) => {
      const list = cells.get((cx + 8192) * GRID_STRIDE + (cy + 8192));
      if (!list) return;
      for (let k = 0; k < list.length; k++) {
        const idx = list[k];
        if (idx <= after || mark[idx] === stamp) continue;
        mark[idx] = stamp;
        cand.push(idx);
      }
    };
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) take(ax + dx, ay + dy, i);
    cand.sort((p, q) => p - q);
    for (let p = 0; p < cand.length; p++) {
      const j = cand[p];
      const b = units[j];
      if (prof) prof.bumps = (prof.bumps || 0) + 1;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) > gap || Math.abs(dy) > gap) continue;
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const push = (gap - d) * 0.25;
      const nx = d > 1e-4 ? dx / d : ((a.id * 7 + b.id) % 3) - 1 || 0.7;
      const ny = d > 1e-4 ? dy / d : ((a.id + b.id * 5) % 3) - 1 || -0.7;
      const ax0 = a.x, ay0 = a.y, bx0 = b.x, by0 = b.y;
      tryShift(map, a, -nx * push, -ny * push);
      tryShift(map, b, nx * push, ny * push);
      const movedA = a.x !== ax0 || a.y !== ay0;
      const nax = Math.floor(a.x / gap), nay = Math.floor(a.y / gap);
      if (movedA && (nax !== ax || nay !== ay)) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const cx = nax + dx, cy = nay + dy;
          if (Math.abs(cx - ax) <= 1 && Math.abs(cy - ay) <= 1) continue;
          const list = cells.get((cx + 8192) * GRID_STRIDE + (cy + 8192));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const idx = list[k];
            if (idx <= j || mark[idx] === stamp) continue;
            mark[idx] = stamp;
            let lo = p + 1, hi = cand.length;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (cand[mid] < idx) lo = mid + 1;
              else hi = mid;
            }
            cand.splice(lo, 0, idx);
          }
        }
        ax = nax;
        ay = nay;
      }
      if (movedA) relocate(i);
      if (b.x !== bx0 || b.y !== by0) relocate(j);
    }
  }
}

// Quadtree de pontos, só para conferência (`g.separateTree`, `node tools/run-quad.mjs`).
// A consulta é o retângulo das nove células da grade, não o quadrado justo da folga:
// um empurrão pequeno, sem trocar de célula, aproxima corpos que estavam um pouco
// além da folga, e o laço antigo ainda os vê. A árvore fica mais lenta que a grade.
function separateQuad(g, units, gap) {
  const map = g.s.map;
  const n = units.length;
  const prof = g.loadProfile;
  const where = new Array(n);
  const root = { x0: 0, y0: 0, x1: map.w, y1: map.h, depth: 0, idx: [], kids: null };
  const childAt = (node, x, y) => {
    const east = x >= (node.x0 + node.x1) / 2 ? 1 : 0;
    const south = y >= (node.y0 + node.y1) / 2 ? 2 : 0;
    return node.kids[south + east];
  };
  const insert = (node, idx) => {
    const u = units[idx];
    if (node.kids) { insert(childAt(node, u.x, u.y), idx); return; }
    node.idx.push(idx);
    where[idx] = node;
    const w = node.x1 - node.x0;
    if (node.idx.length <= 8 || node.depth >= 16 || w <= gap) return;
    const mx = (node.x0 + node.x1) / 2, my = (node.y0 + node.y1) / 2, d = node.depth + 1;
    const own = node.idx;
    node.idx = [];
    node.kids = [
      { x0: node.x0, y0: node.y0, x1: mx, y1: my, depth: d, idx: [], kids: null },
      { x0: mx, y0: node.y0, x1: node.x1, y1: my, depth: d, idx: [], kids: null },
      { x0: node.x0, y0: my, x1: mx, y1: node.y1, depth: d, idx: [], kids: null },
      { x0: mx, y0: my, x1: node.x1, y1: node.y1, depth: d, idx: [], kids: null },
    ];
    for (let k = 0; k < own.length; k++) insert(node, own[k]);
  };
  const pull = (idx) => {
    const leaf = where[idx];
    const list = leaf.idx;
    const at = list.indexOf(idx);
    if (at >= 0) list.splice(at, 1);
  };
  for (let i = 0; i < n; i++) insert(root, i);
  const mark = new Int32Array(n);
  let stamp = 1;
  const cand = [];
  const take = (node, x0, y0, x1, y1, after) => {
    if (node.x1 < x0 || node.x0 > x1 || node.y1 < y0 || node.y0 > y1) return;
    if (node.kids) {
      take(node.kids[0], x0, y0, x1, y1, after);
      take(node.kids[1], x0, y0, x1, y1, after);
      take(node.kids[2], x0, y0, x1, y1, after);
      take(node.kids[3], x0, y0, x1, y1, after);
      return;
    }
    const list = node.idx;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k];
      if (idx <= after || mark[idx] === stamp) continue;
      mark[idx] = stamp;
      cand.push(idx);
    }
  };
  for (let i = 0; i < n; i++) {
    const a = units[i];
    let ax = Math.floor(a.x / gap), ay = Math.floor(a.y / gap);
    cand.length = 0;
    if (++stamp === 0x7fffffff) { mark.fill(0); stamp = 1; }
    take(root, (ax - 1) * gap, (ay - 1) * gap, (ax + 2) * gap, (ay + 2) * gap, i);
    cand.sort((p, q) => p - q);
    for (let p = 0; p < cand.length; p++) {
      const j = cand[p];
      const b = units[j];
      if (prof) prof.bumps = (prof.bumps || 0) + 1;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) > gap || Math.abs(dy) > gap) continue;
      const d = Math.hypot(dx, dy);
      if (d >= gap) continue;
      const push = (gap - d) * 0.25;
      const nx = d > 1e-4 ? dx / d : ((a.id * 7 + b.id) % 3) - 1 || 0.7;
      const ny = d > 1e-4 ? dy / d : ((a.id + b.id * 5) % 3) - 1 || -0.7;
      const ax0 = a.x, ay0 = a.y, bx0 = b.x, by0 = b.y;
      tryShift(map, a, -nx * push, -ny * push);
      tryShift(map, b, nx * push, ny * push);
      const movedA = a.x !== ax0 || a.y !== ay0;
      const nax = Math.floor(a.x / gap), nay = Math.floor(a.y / gap);
      if (movedA && (nax !== ax || nay !== ay)) {
        const oldLen = cand.length;
        take(root, (nax - 1) * gap, (nay - 1) * gap, (nax + 2) * gap, (nay + 2) * gap, j);
        if (cand.length > oldLen) {
          const extra = cand.splice(oldLen).sort((p0, q0) => p0 - q0);
          const tail = cand.splice(p + 1);
          let ia = 0, ib = 0;
          while (ia < tail.length && ib < extra.length) {
            if (tail[ia] < extra[ib]) cand.push(tail[ia++]);
            else if (extra[ib] < tail[ia]) cand.push(extra[ib++]);
            else { cand.push(tail[ia++]); ib++; }
          }
          while (ia < tail.length) cand.push(tail[ia++]);
          while (ib < extra.length) cand.push(extra[ib++]);
        }
        ax = nax;
        ay = nay;
      }
      if (movedA) { pull(i); insert(root, i); }
      if (b.x !== bx0 || b.y !== by0) { pull(j); insert(root, j); }
    }
  }
}

function tryShift(map, u, dx, dy) {
  const nx = u.x + dx, ny = u.y + dy;
  if (isPassable(map, Math.floor(nx), Math.floor(ny), u.owner, u.ship ? 'naval' : false)) { u.x = nx; u.y = ny; }
}

// ------------------------------------------------------------------- névoa

export function updateFog(g) {
  const s = g.s;
  const { w, h } = s.map;
  for (let pid = 1; pid < s.players.length; pid++) s.players[pid].visible.fill(0);
  for (const e of s.entities.values()) {
    if (e.owner === 0 || e.abroad) continue;   // barco fora do mapa não enxerga
    const p = s.players[e.owner];
    let r;
    if (e.kind === 'unit') r = unitStat(g, e.owner, e.type, 'sight') + hillSight(g, e);   // relevo (rodada 31): da colina se vê mais longe
    else r = e.complete ? g.data.buildings[e.type].sight + hillSight(g, e) : 2;
    const c = center(e);
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(c.x - r)), x1 = Math.min(w - 1, Math.ceil(c.x + r));
    const y0 = Math.max(0, Math.floor(c.y - r)), y1 = Math.min(h - 1, Math.ceil(c.y + r));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y;
        if (dx * dx + dy * dy <= r2) { const i = y * w + x; p.visible[i] = 1; p.explored[i] = 1; }
      }
    }
  }
  // Era 10 (rodada 44; ficha "O satélite"): com o satélite em órbita (`satUntil`, do treino na Base de lançamento), o
  // dono vê o mapa inteiro; o submarino segue escondido (isVisibleTo).
  if (s.eras && s.eras.max >= 10) {
    for (let pid = 1; pid < s.players.length; pid++) {
      const p = s.players[pid];
      if (p && (p.satUntil || 0) > s.tick) { p.visible.fill(1); p.explored.fill(1); }
    }
  }
  // Capítulo 7 (rodada 49, core/space.js): cada satélite da corrida espacial mostra só a área que cobre agora.
  if (spaceDef(g)) {
    for (let pid = 1; pid < s.players.length; pid++) {
      const p = s.players[pid];
      if (!p || p.neutral || !p.space) continue;
      for (const c of footprints(g, pid)) {
        const r2 = c.r * c.r, x0 = Math.max(0, Math.floor(c.x - c.r)), x1 = Math.min(w - 1, Math.ceil(c.x + c.r));
        const y0 = Math.max(0, Math.floor(c.y - c.r)), y1 = Math.min(h - 1, Math.ceil(c.y + c.r));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y;
          if (dx * dx + dy * dy <= r2) { const i = y * w + x; p.visible[i] = 1; p.explored[i] = 1; }
        }
      }
    }
  }
  // Era 9 (rodada 43; ficha "O radar"): a Estação de radar pronta revela o tile de cada avião de outro dono a até
  // `airSight` tiles dela, mesmo sob a névoa; o chão em volta continua escuro.
  if (s.eras && s.eras.max >= 9) {
    for (const r of s.entities.values()) {
      if (r.kind !== 'building' || !r.complete || !r.owner || !g.data.buildings[r.type].airSight) continue;
      const p = s.players[r.owner], c = center(r), R = g.data.buildings[r.type].airSight;
      for (const e of s.entities.values()) {
        if (e.kind !== 'unit' || e.abroad || e.owner === r.owner || !g.data.units[e.type].air || Math.hypot(e.x - c.x, e.y - c.y) > R) continue;
        const i = Math.floor(e.y) * w + Math.floor(e.x);
        p.visible[i] = 1; p.explored[i] = 1;
      }
    }
  }
  // Diplomacia entre várias cidades (rodada 36, core/relations.js): pela embaixada, o hóspede vê o que o anfitrião vê,
  // enquanto são aliados; de um lado só (cada um precisa da sua embaixada na cidade do outro). Copia-se a visão própria do
  // anfitrião, de antes das cópias, para a ordem das embaixadas não mudar nada.
  if (s.relations) {
    const links = [];
    for (const e of s.entities.values()) if (e.kind === 'building' && e.type === 'embassy' && e.complete && e.host && s.players[e.host] && relation(g, e.owner, e.host) === 'alliance') links.push(e);
    if (links.length) {
      // Os tiles que cada anfitrião vê, listados uma vez: a cópia passa só por eles, e não pelo mapa inteiro a cada
      // embaixada (com oito cidades e dez alianças, umas 20 voltas de 37 mil tiles a cada meio segundo).
      const seenBy = new Map(), n = w * h;
      for (const e of links) {
        if (seenBy.has(e.host)) continue;
        const v = s.players[e.host].visible, list = [];
        for (let i = 0; i < n; i++) if (v[i]) list.push(i);
        seenBy.set(e.host, list);
      }
      for (const e of links) {
        const p = s.players[e.owner];
        for (const i of seenBy.get(e.host)) { p.visible[i] = 1; p.explored[i] = 1; }
      }
    }
  } else if (teamsOn(g)) {   // equipes (rodada 30): aliados veem o que o outro vê
    const byTeam = new Map();
    for (let pid = 1; pid < s.players.length; pid++) { const p = s.players[pid]; if (!p.neutral) { const t = teamOf(g, pid); if (!byTeam.has(t)) byTeam.set(t, []); byTeam.get(t).push(p); } }
    for (const team of byTeam.values()) {
      if (team.length < 2) continue;
      const n = w * h;
      for (let i = 0; i < n; i++) {
        let v = 0;
        for (const p of team) v |= p.visible[i];
        if (v) for (const p of team) { p.visible[i] = 1; p.explored[i] = 1; }
      }
    }
  }
  for (const e of s.entities.values()) {
    if (e.kind !== 'building') continue;
    for (let pid = 1; pid < s.players.length; pid++) {
      if (pid !== e.owner && !s.players[pid].seen.has(e.id) && isVisibleTo(g, pid, e)) {
        s.players[pid].seen.add(e.id);
        if (e.owner !== 0) s.players[pid].contact = true;   // construção rival avistada: contato (difusão)
      }
    }
  }
}

// --------------------------------------------------------- abastecimento

function updateUpkeep(g) {
  const s = g.s;
  for (let pid = 1; pid < s.players.length; pid++) {
    const p = s.players[pid];
    if (p.defeated || p.neutral) continue;   // as cidades independentes não comem do celeiro de ninguém
    p.upkeepTimer += DT;
    if (p.upkeepTimer < UPKEEP_INTERVAL) continue;
    p.upkeepTimer = 0;
    let need = 0;
    for (const e of s.entities.values()) if (e.kind === 'unit' && e.owner === pid) need += g.data.units[e.type].upkeep;
    need = Math.round(need * upkeepMult(g, pid));   // rações maiores ou casa do governante comem mais
    p.lastUpkeep = need;
    if (p.resources.food >= need) {
      p.resources.food -= need;
      if (p.hungry) emit(g, { type: 'notify', player: pid, key: 'msg.fed', level: 'good' });
      p.hungry = false;
    } else {
      p.resources.food = 0;
      p.hungry = true;
      emit(g, { type: 'notify', player: pid, key: 'msg.needFood', level: 'warn' });
    }
  }
}

// ---------------------------------------------------------------- vitória

function updateVictory(g) {
  const s = g.s;
  if (s.winner) return;
  const alive = [], holders = [], fallen = [];
  for (let pid = 1; pid < s.players.length; pid++) {
    const p = s.players[pid];
    if (p.defeated || p.neutral) continue;   // o jogador das cidades independentes não vence nem perde
    let hasCenter = false;
    let monument = null;
    for (const e of s.entities.values()) {
      if (e.owner !== pid || e.kind !== 'building') continue;
      if (e.type === 'center') hasCenter = true;
      if (e.type === 'monument' && e.complete && (g.data.scenarios[s.scenarioId].victory || []).includes('monument')) monument = e;
    }
    if (!hasCenter) {
      p.defeated = true;
      emit(g, { type: 'defeated', player: pid });
      fallen.push(pid);
      continue;
    }
    alive.push(pid);
    if (monument) {
      if (p.monumentHold === 0) emit(g, { type: 'notify', player: 0, key: 'msg.monumentStarted', params: { faction: g.data.factions[p.faction].nameKey }, level: 'warn', forAll: true });
      p.monumentHold += 1;
      if (p.monumentHold >= g.data.buildings.monument.victoryHold) holders.push(pid);
    } else {
      p.monumentHold = 0;
    }
  }
  // Fronteira jurada cumprida: a planície continuou de quem a dominava até o fim do prazo.
  const dp = s.diplomacy;
  if (dp && dp.treaty && s.tick >= dp.treaty.until && s.guedena && s.guedena.owner === dp.treaty.owner && alive.includes(dp.treaty.owner)) {
    s.winner = dp.treaty.owner; s.victoryType = 'treaty';
  }
  // Dois templos que completam o prazo no mesmo instante não dão vitória a ninguém (antes,
  // vencia quem vinha primeiro na lista): a partida segue até um deles cair.
  // Equipes (rodada 30): templos de aliados que completam o prazo juntos valem para a equipe; vence o primeiro deles.
  if (!s.winner && holders.length >= 1 && allAllied(g, holders)) { s.winner = holders[0]; s.victoryType = 'monument'; }   // com a diplomacia entre várias cidades (rodada 36), aliados dois a dois
  // Conquista: só resta uma equipe (com dois jogadores, só resta um). Vence o primeiro jogador vivo dela.
  if (!s.winner && alive.length >= 1 && allAllied(g, alive)) { s.winner = alive[0]; s.victoryType = 'conquest'; }   // a aliança que sobra vence junta
  // Quatro jogadores (rodada 30): quem perdeu a sede sai da partida, que segue; o que era dele se desfaz.
  if (!s.winner && fallen.length) {
    for (const pid of fallen) {
      for (const e of [...s.entities.values()]) if (e.owner === pid) removeEntity(g, e);
      emit(g, { type: 'notify', player: 0, key: 'msg.playerOut', params: { f: g.data.factions[s.players[pid].faction].nameKey }, level: 'warn', forAll: true });
    }
  }
  // Capítulo 2: quem manteve as cidades pelo prazo (core/provinces.js) e quem resistiu aos anos pedidos.
  if (!s.winner && hasEmpireVictory(g)) {
    const hold = provincesDef(g).empire.hold, done = alive.filter((pid) => (s.players[pid].empireHold || 0) >= hold);
    if (done.length === 1) { s.winner = done[0]; s.victoryType = 'empire'; }
  }
  // Capítulo 3: quem manteve ligadas a mina de sal e as terras do ouro pelo prazo (core/network.js).
  if (!s.winner && hasChainVictory(g)) {
    const hold = networkDef(g).chainHold, done = alive.filter((pid) => (s.players[pid].chainHold || 0) >= hold);
    if (done.length === 1) { s.winner = done[0]; s.victoryType = 'chain'; }
  }
  const surv = g.data.scenarios[s.scenarioId].survive;
  if (!s.winner && surv && alive.includes(surv.player)) {
    // Capítulo 6 (rodada 48): o prazo em segundos de partida (survive.seconds), porque o ano do jogo não diz nada numa
    // batalha de dias ou de meses; sem ele, os anos de antes.
    const season = surv.seconds ? null : currentSeason(g);
    if (surv.seconds ? s.tick / 10 >= surv.seconds : season && season.year > surv.years) { s.winner = surv.player; s.victoryType = 'survive'; }
  }
  // Capítulo 5: quem entregou primeiro a carga pedida (core/trade.js conta stats.exported e stats.imported); no
  // fim do prazo (cargo.limit, em segundos), quem entregou mais. Empate segue a partida.
  const cg = g.data.scenarios[s.scenarioId].cargo;
  if (!s.winner && cg && (g.data.scenarios[s.scenarioId].victory || []).includes('cargo') && alive.length) {
    const amt = alive.map((pid) => cargoOf(g, pid)), best = Math.max(...amt), lead = alive.filter((pid, k) => amt[k] === best);
    if (lead.length === 1 && (best >= cg.amount || (cg.limit && s.tick / 10 >= cg.limit))) { s.winner = lead[0]; s.victoryType = 'cargo'; }
  }
  // Capítulo 7 (rodada 49, core/space.js): quem chegou primeiro à meta da corrida espacial.
  if (!s.winner && spaceDef(g) && (g.data.scenarios[s.scenarioId].victory || []).includes('space') && alive.length) {
    const first = spaceWinner(g, alive);
    if (first) { s.winner = first; s.victoryType = 'space'; }
  }
  // Capítulo 8 (rodada 50, core/chips.js): quem entregou primeiro as encomendas da meta.
  if (!s.winner && chipsDef(g) && (g.data.scenarios[s.scenarioId].victory || []).includes('chips') && alive.length) {
    const first = chipsWinner(g, alive);
    if (first) { s.winner = first; s.victoryType = 'chips'; }
  }
  if (s.winner) emit(g, { type: 'victory', player: s.winner, victoryType: s.victoryType });
}


// ---------------------------------------------------------------- tick

// Sondagem opcional (tests/load.js). Sem g.loadProfile o passo não muda.
function span(g, name, fn) {
  const prof = g.loadProfile;
  if (!prof) return fn();
  const t0 = performance.now();
  const out = fn();
  prof.phases[name] = (prof.phases[name] || 0) + (performance.now() - t0);
  return out;
}

// Disparos são estado da simulação: pausa, salvamento e golpe fatal seguem o mesmo relógio.
export function updateProjectiles(g) {
  if(!g.s.projectiles)return;
  g.s.projectiles=g.s.projectiles.filter(p=>{
    const target=g.s.entities.get(p.target),attacker=g.s.entities.get(p.attacker.id);
    if(!target || target.owner!==p.owner || target.aboard)return false;
    if(!p.launched) {
      if(!attacker || attacker.order?.type!=='attack' || attacker.order.target!==p.target)return false;
      if(g.s.tick<p.release)return true;
      p.launched=true;
      const c=center(target);emit(g,{type:'arrowReleased',sourceId:attacker.id,sourceType:attacker.type,duration:(p.impact-p.release)*100,shotId:p.attacker.id+':'+p.release,x:attacker.x,y:attacker.y,x1:c.x,y1:c.y,target:p.target,effect:p.effect});
    }
    if(g.s.tick<p.impact)return true;
    const hit=center(target);
    emit(g,{type:'projectileImpact',targetOwner:target.owner,targetType:target.type,targetKind:target.kind,sourceType:p.attacker.type,effect:p.effect,x:hit.x,y:hit.y,targetClass:target.kind==='unit'?g.data.units[target.type]?.class:'building'});
    dealDamage(g,p.attacker,target,p.damage);
    const gas=g.data.units[p.attacker.type]?.gas;   // era 8 (rodada 41): a granada de gás deixa a nuvem onde caiu
    if(gas)(g.s.gas||=[]).push({x:p.x1,y:p.y1,r:gas.radius,dps:gas.dps,until:g.s.tick+gas.seconds*10,owner:p.attacker.owner,src:p.attacker.id,type:p.attacker.type});
    const splash=g.data.units[p.attacker.type]?.splash;   // era 9 (rodada 43): a salva do lança-foguetes fere em volta do impacto
    if(splash)splashDamage(g,p.attacker,target,hit,splash);
    return false;
  });
}

// Era 9 (rodada 43; ficha "O lança-foguetes"): quem está no chão, do lado inimigo, a até `radius` tiles do impacto leva
// `factor` do golpe que levaria; o alvo já levou o golpe inteiro. Os aviões, as construções e quem está a bordo não.
function splashDamage(g, a, target, at, sp) {
  for (const e of [...g.s.entities.values()]) {
    if (e === target || e.kind !== 'unit' || e.aboard || !g.s.entities.has(e.id) || g.data.units[e.type].air) continue;
    if (!hostile(g, a.owner, e.owner) || Math.hypot(e.x - at.x, e.y - at.y) > sp.radius) continue;
    dealDamage(g, a, e, Math.max(1, Math.round(attackDamage(g, a, e) * sp.factor * 10) / 10));
  }
}

// Era 9 (rodada 43; fichas "O alcance dos aviões" e "O porta-aviões"): o avião com `fuel` (data/units.json, segundos de
// voo) gasta um tique de combustível a cada tique no ar. Perto de uma base do dono, a até FUEL.reach tiles do centro do
// Campo de aviação pronto (`airBase`), ou a bordo do porta-aviões, enche o tanque em FUEL.refuel segundos. Quando o que
// resta só dá para voltar à base mais perto, com FUEL.margin segundos de folga, volta sozinho; sem combustível, cai. Sem
// base, segue até cair. Os aviões sem `fuel`, os da era 8, não mudam; nas partidas que não chegam à era 9, nada roda.
export const FUEL = { refuel: 8, margin: 6, reach: 3 };
// Read-only UI status, using exactly the same base eligibility as updateFuel.
export function fuelRefueling(g,u) {
  const def=g.data.units[u.type];
  if(!def?.fuel||(u.fuel??def.fuel*10)>=def.fuel*10)return false;
  if(u.aboard){const ship=g.s.entities.get(u.aboard);return !!ship&&!!g.data.units[ship.type]?.airBase;}
  let near=null,nd=Infinity;
  for(const b of airBases(g).get(u.owner)||[]){
    if(!b.field&&def.transport)continue;
    const d=Math.hypot(b.x-u.x,b.y-u.y);if(d<nd){near=b;nd=d;}
  }
  return !!near?.field&&nd<=FUEL.reach;
}
function updateFuel(g) {
  const s = g.s;
  if (!s.eras || s.eras.max < 9) return;
  let bases = null;
  for (const u of [...s.entities.values()]) {
    if (u.kind !== 'unit') continue;
    const def = g.data.units[u.type];
    if (!def.fuel) continue;
    const full = def.fuel * 10, fill = full / (FUEL.refuel * 10);
    if (u.fuel === undefined) u.fuel = full;
    if (u.aboard) {
      const ship = s.entities.get(u.aboard);
      if (ship && g.data.units[ship.type].airBase) u.fuel = Math.min(full, u.fuel + fill);
      continue;
    }
    bases ||= airBases(g);
    let near = null, nd = Infinity;
    for (const b of bases.get(u.owner) || []) {
      if (!b.field && def.transport) continue;   // o avião de transporte não pousa no porta-aviões
      const d = Math.hypot(b.x - u.x, b.y - u.y); if (d < nd) { nd = d; near = b; }
    }
    if (near && near.field && nd <= FUEL.reach) {
      u.fuel = Math.min(full, u.fuel + fill);
      if (u.order && u.order.refuel && u.fuel >= full) { u.order = null; u.path = null; }
      continue;
    }
    u.fuel -= 1;
    if (u.fuel <= 0) {
      emit(g, { type: 'notify', player: u.owner, key: 'msg.outOfFuel', level: 'warn', x: u.x, y: u.y });
      kill(g, u, null);
      continue;
    }
    if (!near || (u.order && u.order.refuel)) continue;
    const perTick = unitStat(g, u.owner, u.type, 'speed') / 10;
    if (u.fuel > nd / perTick + FUEL.margin * 10) continue;
    u.order = near.field ? { type: 'move', x: near.x, y: near.y, refuel: true } : { type: 'board', target: near.id, refuel: true };
    u.path = null; u.pathKey = null;
  }
}

// As bases de cada dono: o centro de cada Campo de aviação pronto e cada porta-aviões com vaga.
function airBases(g) {
  const out = new Map(), add = (pid, b) => { if (!out.has(pid)) out.set(pid, []); out.get(pid).push(b); };
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.complete && g.data.buildings[e.type].airBase) { const c = center(e); add(e.owner, { x: c.x, y: c.y, id: e.id, field: true }); }
    else if (e.kind === 'unit' && !e.aboard && g.data.units[e.type].airBase && seatsFree(g, e) > 0) add(e.owner, { x: e.x, y: e.y, id: e.id, field: false });
  }
  return out;
}

// Era 8 (rodada 41; fichas "O gás na Grande Guerra" e "A máscara de gás"): uma vez por segundo, cada nuvem fere quem
// está nela, a pé ou a cavalo, do lado inimigo de quem a lançou e sem a Máscara de gás; quem voa e os blindados
// (`gasProof`) não sofrem. Sem perseguição: o gás não tem a quem responder. A nuvem some no prazo.
export function updateGas(g) {
  const s = g.s;
  if (!s.gas || !s.gas.length || s.tick % 10 !== 0) return;
  s.gas = s.gas.filter((c) => c.until > s.tick);
  for (const c of s.gas) {
    const src = { id: c.src, owner: c.owner, type: c.type, x: c.x, y: c.y };
    for (const u of [...s.entities.values()]) {
      if (u.kind !== 'unit' || u.aboard || Math.hypot(u.x - c.x, u.y - c.y) > c.r) continue;
      const def = g.data.units[u.type], p = s.players[u.owner];
      if (def.air || def.gasProof || !p || p.neutral || !hostile(g, c.owner, u.owner) || p.techs.gasMask) continue;
      u.hp -= c.dps;
      u.hitT = s.tick;
      if (s.tick - (p.lastAlert || -9999) > 150) { p.lastAlert = s.tick; emit(g, { type: 'notify', player: u.owner, key: 'msg.gasAttack', level: 'warn', x: u.x, y: u.y }); }
      if (u.hp <= 0) kill(g, u, src);
    }
  }
  if (!s.gas.length) delete s.gas;
}
export function runSystems(g) {
  const s = g.s;
  span(g, 'seasons', () => updateSeasons(g));   // fase do ano e cheia antes de tudo: caminhos e rendimentos dependem dela
  const units = [];
  const buildings = [];
  for (const e of s.entities.values()) {
    if (e.kind === 'unit') { if (!e.aboard) units.push(e); }   // a bordo não anda nem empurra
    else if (e.kind === 'building') buildings.push(e);
  }
  // Quantos trabalhadores estão em cada fazenda (rendimento dividido).
  g._farmers = new Map();
  for (const u of units) {
    const o = u.order;
    if (o && o.type === 'gather' && o.target && o.phase !== 'drop') {
      const t = s.entities.get(o.target);
      if (t && t.kind === 'building') g._farmers.set(t.id, (g._farmers.get(t.id) || 0) + 1);
    }
  }
  span(g, 'buildings', () => { for (const b of buildings) if (!b.dead) updateBuilding(g, b); });
  span(g, 'projectiles', () => updateProjectiles(g));
  if (s.gas) updateGas(g);   // era 8 (rodada 41): as nuvens de gás
  updateFuel(g);   // era 9 (rodada 43): o combustível dos aviões
  span(g, 'units', () => { for (const u of units) if (!u.dead) updateUnit(g, u); });
  span(g, 'separate', () => separate(g, units.filter((u) => !u.dead && !u.lean && !isCarrierClass(g.data.units[u.type].class) && !g.data.units[u.type].air)));   // barcos ficam na água; caravanas seguem o seu caminho; quem voa (era 8, rodada 41) não empurra nem é empurrado
  if (s.tick % 5 === 0 && spaceDef(g)) updateSpace(g);   // capítulo 7 (rodada 49): transmissões, viagem à Lua e pouso
  if (s.tick % 5 === 0 && chipsDef(g)) updateChips(g);   // capítulo 8 (rodada 50): as encomendas e os choques
  span(g, 'fog', () => { if (s.tick % 5 === 0) updateFog(g); });
  span(g, 'upkeep', () => updateUpkeep(g));
  span(g, 'periodic', () => {
    if (s.tick % 10 === 0) updateGuedena(g);
    if (s.tick % 10 === 0) updateDiplomacy(g);
    if (s.tick % 10 === 0 && s.relations) updateRelations(g);   // diplomacia entre várias cidades (rodada 36)
    if (s.tick % 10 === 0) updateRaids(g);
    if (s.tick % 10 === 0) updateSieges(g);
    if (s.tick % 10 === 0 && s.provinces) updateProvinces(g);   // capítulo 2: lealdade, tributo, revoltas
    if (s.tick % 10 === 0 && s.map.rail) updateIndustry(g);     // capítulo 5: fiações a vapor e a fumaça delas
    if (s.tick % 10 === 0) updateNavy(g, kill);                 // capítulo 4: conserto no porto, tempestade da monção, frotas emprestadas
    if (s.tick % 10 === 0 && s.network) updateNetwork(g);       // capítulo 3: partidas de mercadores e a cadeia do sal ao ouro
    if (s.tick % 10 === 0) updateVictory(g);
  });
}

// Cargo ligado à construção que caiu (data/people.json): quando não resta nenhuma de pé, a
// pessoa deixa o cargo e a vaga só pode ser preenchida de novo depois do intervalo (rules.appointStatus).
function lapsePosts(g, pid, type) {
  const p = g.s.players[pid], pd = g.data.people;
  if (!p || !pd || !p.posts) return;
  for (const [id, st] of Object.entries(p.posts)) {
    if (!st.person || pd.posts[id].building !== type || countBuildings(g, pid, type, true) > 0) continue;
    p.posts[id] = { person: null, since: g.s.tick };
    emit(g, { type: 'notify', player: pid, key: 'msg.postLost', params: { post: pd.posts[id].nameKey }, level: 'warn' });
  }
}

// Preços do Mercado voltam ao normal (1) com o tempo, `recover` por segundo, enquanto houver
// um Mercado pronto (data/buildings.json, bloco `market`; rules.marketPrices).
function updateMarketPrices(g, b, p) {
  const def = g.data.buildings[b.type].market;
  if (!b.complete || !p || !p.market) return;
  const step = def.recover * DT;
  for (const r of Object.keys(p.market)) {
    const v = p.market[r];
    if (v > 1) p.market[r] = Math.max(1, v - step);
    else if (v < 1) p.market[r] = Math.min(1, v + step);
  }
}

// --------------------------------------------- ataques repelidos e contra-ataques

// data/combat.json, bloco `raid` (ficha "A perseguição de Ur-Lumma"): soldados rivais à vista
// a `radius` tiles do centro contam como ataque em curso; `clearAfter` segundos sem nenhum, o
// ataque está repelido (aviso e estatística), se houve abates ou se ficaram 10 s à vista. Nos
// `counterWindow` segundos seguintes, `counterMin` soldados próprios a `radius` tiles de um
// centro rival contam como contra-ataque — a mesma regra para os dois lados, a IA inclusive
// (ai.js lê `p.raid.endedAt` para lançar o seu). Corre a cada 10 ticks.
function updateRaids(g) {
  const rd = g.data.combat && g.data.combat.raid;
  if (!rd) return;
  const s = g.s, m = s.map, truce = inTruce(g);
  const centers = [], soldiers = [];
  for (const e of s.entities.values()) {
    if (e.kind === 'building') { if (e.type === 'center' && e.owner) centers.push(e); continue; }
    if (e.kind !== 'unit' || e.aboard || !e.owner || s.players[e.owner].neutral) continue;
    const cls = g.data.units[e.type].class;
    if (fights(g.data.units[e.type]) && !isCarrierClass(cls)) soldiers.push(e);
  }
  for (const c of centers) {
    const p = s.players[c.owner];
    if (!p || p.defeated) continue;
    const cc = center(c);
    const R = (p.raid ||= { active: false, since: 0, last: 0, killed0: 0, endedAt: -1, countered: true });
    let n = 0;
    if (!truce) for (const u of soldiers) {
      if (allied(g, u.owner, c.owner) || (g.s.relations && !hostile(g, u.owner, c.owner)) || Math.hypot(u.x - cc.x, u.y - cc.y) > rd.radius) continue;   // em paz (rodada 36) não é ataque
      if (p.visible[Math.floor(u.y) * m.w + Math.floor(u.x)]) n++;
    }
    if (n > 0) {
      if (!R.active) { R.active = true; R.since = s.tick; R.killed0 = p.stats.killed; }
      R.last = s.tick;
    } else if (R.active && s.tick - R.last >= rd.clearAfter * 10) {
      R.active = false;
      const killed = p.stats.killed - R.killed0;
      if (killed > 0 || R.last - R.since >= 100) {
        p.stats.repelled = (p.stats.repelled || 0) + 1;
        R.endedAt = s.tick; R.countered = false;
        emit(g, { type: 'notify', player: c.owner, key: 'msg.repelled', params: { n: killed }, level: 'good', x: cc.x, y: cc.y });
      }
    }
  }
  // Contra-ataque: quem acabou de repelir chega com soldados ao centro rival dentro da janela.
  for (let pid = 1; pid < s.players.length; pid++) {
    const p = s.players[pid], R = p.raid;
    if (!R || R.countered || R.endedAt < 0) continue;
    if (s.tick - R.endedAt > rd.counterWindow * 10) { R.countered = true; continue; }
    for (const c of centers) {
      if (allied(g, c.owner, pid) || (g.s.relations && !hostile(g, c.owner, pid))) continue;
      const cc = center(c);
      let n = 0;
      for (const u of soldiers) if (u.owner === pid && Math.hypot(u.x - cc.x, u.y - cc.y) <= rd.radius) n++;
      if (n >= rd.counterMin) {
        R.countered = true;
        p.stats.counterAttacks = (p.stats.counterAttacks || 0) + 1;
        emit(g, { type: 'notify', player: pid, key: 'msg.counterAttack', level: 'info', quiet: true, x: cc.x, y: cc.y });
        break;
      }
    }
  }
}

// ------------------------------------------------------ cidade sitiada e fome

// data/combat.json, bloco `siege` (ficha "Fome na cidade cercada"). Corre a cada 10 ticks. A cidade
// fica sitiada quando `min` ou mais soldados rivais estão a `radius` tiles do centro, em número maior
// que os defensores ali, por `after` segundos seguidos; o cerco acaba depois de `clearAfter` segundos
// sem essa pressão. Sitiada, a coleta de alimento cai (`foodMult`, rules.gatherMult) e nenhuma rota
// parte (trade.updateQuay). Sitiada e faminta por `starveAfter` segundos, morre uma pessoa a cada
// `starveEvery`, trabalhadores primeiro. O tutorial e as cenas de demonstração ficam de fora.
function updateSieges(g) {
  const cfg = g.data.combat && g.data.combat.siege;
  const s = g.s;
  if (!cfg || s.mode === 'tutorial' || s.fordBattle || s.valley) return;
  const truce = inTruce(g), centers = [], soldiers = [];
  for (const e of s.entities.values()) {
    if (e.kind === 'building') { if (e.type === 'center' && e.owner) centers.push(e); continue; }
    if (e.kind !== 'unit' || e.aboard || !e.owner || s.players[e.owner].neutral) continue;
    const cls = g.data.units[e.type].class;
    if (fights(g.data.units[e.type]) && !isCarrierClass(cls)) soldiers.push(e);
  }
  for (const c of centers) {
    const pid = c.owner, p = s.players[pid];
    if (!p || p.defeated) continue;
    const cc = center(c);
    let foes = 0, own = 0;
    for (const u of soldiers) {
      if (Math.hypot(u.x - cc.x, u.y - cc.y) > cfg.radius) continue;
      if (allied(g, u.owner, pid)) own++; else if (!g.s.relations || hostile(g, u.owner, pid)) foes++;   // o aliado (rodada 30) defende junto; quem está em paz (rodada 36) não cerca
    }
    const S = (p.siege ||= { active: false, pressure: 0, calm: 0, since: 0, starve: 0 });
    if (!truce && foes >= cfg.min && foes > own) {
      S.pressure++; S.calm = 0;
      if (!S.active && S.pressure >= cfg.after) {
        S.active = true; S.since = s.tick;
        p.stats.sieges = (p.stats.sieges || 0) + 1;
        emit(g, { type: 'notify', player: pid, key: 'msg.siegeStart', level: 'warn', x: cc.x, y: cc.y });
        // Os outros ficam sabendo; com três cidades ou mais (rodada 33), pelo nome da cidade, e o aliado com alerta.
        const many = s.players.filter((pp) => pp && !pp.neutral).length > 2;
        for (let q = 1; q < s.players.length; q++) if (q !== pid && !s.players[q].neutral) emit(g, { type: 'notify', player: q, key: many ? (allied(g, q, pid) ? 'msg.siegeAlly' : 'msg.siegeOther') : 'msg.siegeRival', params: { f: g.data.factions[p.faction].nameKey }, level: many && allied(g, q, pid) ? 'warn' : 'info', quiet: !(many && allied(g, q, pid)), x: cc.x, y: cc.y });
      }
    } else if (S.active) {
      S.calm++;
      if (S.calm >= cfg.clearAfter) {
        S.active = false; S.pressure = 0; S.calm = 0; S.starve = 0;
        emit(g, { type: 'notify', player: pid, key: 'msg.siegeEnd', level: 'good', x: cc.x, y: cc.y });
      }
    } else S.pressure = 0;
    if (S.active && p.hungry) {
      S.starve++;
      if (S.starve >= cfg.starveAfter) {
        S.starve -= cfg.starveEvery;
        const victim = starvingUnit(g, pid);
        if (victim) {
          p.stats.starved = (p.stats.starved || 0) + 1;
          emit(g, { type: 'notify', player: pid, key: 'msg.starved', level: 'warn', x: victim.x, y: victim.y });
          kill(g, victim, null);
        }
      }
    } else S.starve = 0;
  }
}

// Quem morre primeiro: trabalhadores antes de soldados, depois a menor vida e a criação mais antiga.
function starvingUnit(g, pid) {
  let best = null;
  const worse = (a, b) => {
    const ca = g.data.units[a.type].class === 'civilian' ? 0 : 1, cb = g.data.units[b.type].class === 'civilian' ? 0 : 1;
    return ca - cb || a.hp - b.hp || a.id - b.id;
  };
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || e.aboard || e.owner !== pid || isCarrierClass(g.data.units[e.type].class) || g.data.units[e.type].class === 'siege') continue;
    if (!best || worse(e, best) < 0) best = e;
  }
  return best;
}




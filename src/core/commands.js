// Comandos de jogo. Toda ação do jogador (mouse, teclado, futuro toque) ou da IA
// vira um objeto de comando validado aqui, no início do tick seguinte.
// Formato: { type, player, ...parâmetros }. Isso permite registrar, reproduzir e,
// transmitir comandos em rede: o multijogador em passo travado (rodada 32, src/net/lockstep.js) leva só comandos.

import { addEntity, makeBuilding, removeEntity, emit } from './state.js';
import {
  getCost, pay, refund, buildingStatus, placementStatus, unitStatus, techStatus,
  decreeStatus, researchTimeMult, unitStat, appointStatus, dismissStatus, postHolderId, exchangeStatus, exchangeAmount, marketDef,
} from './rules.js';
import { canForm, needsRepair, isEngine, canScale, freeWallNear, canTarget, isAir } from './rules.js';
import { isPassable, nearestFreeTile } from './pathfinding.js';
import { inTruce, proposalStatus, termsFor, messengerDelay, resolveProposal, breakOath, payDebt } from './diplomacy.js';
import { routeStatus, routeDef, isCarrierClass } from './trade.js';
import { allied, hostile } from './teams.js';
import { manyProposalStatus, proposeMany, answerMany, betrayStatus, betray } from './relations.js';
import { governorStatus, setGovernor, razeStatus, razeCity, pactStatus, makePact } from './provinces.js';
import { isBoardable, seatsFree, isTransport } from './navy.js';

const MAX_QUEUE = 5;

// Unidades próprias da ordem; o barco do cais não recebe ordens (core/trade.js).
function ownUnits(g, cmd) {
  const out = [];
  for (const id of cmd.unitIds || []) {
    const e = g.s.entities.get(id);
    if (e && e.kind === 'unit' && !e.aboard && e.owner === cmd.player && !isCarrierClass(g.data.units[e.type].class)) out.push(e);
  }
  return out;
}

function ownBuilding(g, cmd) {
  const b = g.s.entities.get(cmd.buildingId);
  return b && b.kind === 'building' && b.owner === cmd.player ? b : null;
}

function setOrder(u, order) {
  u.order = order;
  if (u.post) delete u.post;   // ordem nova: o posto da formação é o destino que vier
  u.path = null;
  u.pathKey = null;
  u.stuck = 0;
}

// Espalha destinos de um grupo em tiles livres ao redor do ponto.
export function spreadTargets(g, n, x, y, pid = 0, climb = false) {
  const out = [];
  const tx = Math.floor(x), ty = Math.floor(y);
  for (let r = 0; out.length < n && r < 8; r++) {
    for (let dy = -r; dy <= r && out.length < n; dy++) {
      for (let dx = -r; dx <= r && out.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (isPassable(g.s.map, tx + dx, ty + dy, pid, climb)) out.push({ x: tx + dx + 0.5, y: ty + dy + 0.5 });
      }
    }
  }
  if (out.length === 1 && n === 1 && isPassable(g.s.map, tx, ty, pid, climb)) out[0] = { x, y };
  return out;
}

// Tile pisável mais próximo ainda sem posto (anéis até 4 tiles), para as fileiras não se
// sobreporem onde o terreno não deixa.
function freeTileExcept(m, x, y, used, pid) {
  for (let r = 0; r <= 4; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = x + dx, ty = y + dy;
      if (isPassable(m, tx, ty, pid) && !used.has(ty * m.w + tx)) return { x: tx, y: ty };
    }
  }
  return null;
}

// Postos de uma formação em linha (data/combat.json): fileiras de até `width` soldados, com
// `spacing` tiles entre postos, voltadas para o destino (a fileira é perpendicular ao caminho
// entre o grupo e o ponto); a infantaria à frente, os carros atrás; na fileira, cada um fica
// do lado em que já está. Cada posto é o centro de um tile pisável diferente (os caminhos
// terminam em centros de tile). Devolve Map id → { x, y }.
export function formationTargets(g, units, x, y) {
  const f = g.data.combat.formation, m = g.s.map, pid = units[0].owner;
  let cx = 0, cy = 0;
  for (const u of units) { cx += u.x; cy += u.y; }
  cx /= units.length; cy /= units.length;
  let dx = x - cx, dy = y - cy;
  const L = Math.hypot(dx, dy);
  if (L < 0.5) { dx = units[0].face === -1 ? -1 : 1; dy = 0; } else { dx /= L; dy /= L; }
  const px = -dy, py = dx;   // ao longo da fileira
  const n = units.length, width = Math.min(n, f.width), sp = f.spacing || 1;
  const rank = (u) => (g.data.units[u.type].class === 'infantry' ? 0 : 1);
  const along = (u) => u.x * px + u.y * py;
  const order = units.slice().sort((a, b) => rank(a) - rank(b) || along(a) - along(b) || a.id - b.id);
  const used = new Set(), out = new Map();
  for (let i = 0, row = 0; i < n; row++) {
    const inRow = Math.min(width, n - i);
    for (let k = 0; k < inRow; k++, i++) {
      const off = (k - Math.floor((inRow - 1) / 2)) * sp;   // deslocamentos inteiros: caem em centros de tile
      let tx = Math.floor(x + px * off - dx * row * sp), ty = Math.floor(y + py * off - dy * row * sp);
      if (!isPassable(m, tx, ty, pid) || used.has(ty * m.w + tx)) {
        const free = freeTileExcept(m, tx, ty, used, pid);
        if (!free) { out.set(order[i].id, { x, y }); continue; }
        tx = free.x; ty = free.y;
      }
      used.add(ty * m.w + tx);
      out.set(order[i].id, { x: tx + 0.5, y: ty + 0.5 });
    }
  }
  return out;
}

// Capítulo 5: tirar o trilho próprio de um tile, na hora (arrastado como o traçado); devolve `refund` (1 de ferro).
// O trem que já está a caminho termina a viagem pelo caminho que tinha.
function unlayRail(g, cmd, def) {
  const st = buildingStatus(g, cmd.player, cmd.buildingType);
  if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
  const pl = placementStatus(g, cmd.player, cmd.buildingType, cmd.x, cmd.y);
  if (!pl.ok) return fail(pl.key);
  const m = g.s.map, p = g.s.players[cmd.player];
  m.rail[cmd.y * m.w + cmd.x] = 0;
  m.version = (m.version || 0) + 1;
  for (const [r, n] of Object.entries(def.refund || {})) p.resources[r] = (p.resources[r] || 0) + n;
  p.stats.railsRemoved = (p.stats.railsRemoved || 0) + 1;
  emit(g, { type: 'railRemoved', owner: cmd.player, x: cmd.x, y: cmd.y });
  return ok();
}

const handlers = {
  move(g, cmd, attackMove = false) {
    const units = ownUnits(g, cmd);
    if (!units.length) return fail('noUnits');
    const type = attackMove ? 'attackMove' : 'move';
    // Soltos: espalham-se em volta do ponto. Em formação: fileiras voltadas para o destino.
    const loose = units.filter((u) => u.stance !== 'line' && !u.ship), line = units.filter((u) => u.stance === 'line');
    // Navios à parte: espalham-se na água em volta do ponto (ou do tile de água mais perto dele).
    const ships = units.filter((u) => u.ship);
    if (ships.length) {
      const near = nearestFreeTile(g.s.map, Math.floor(cmd.x), Math.floor(cmd.y), 16, cmd.player, 'naval');
      const px = near ? near.x + 0.5 : cmd.x, py = near ? near.y + 0.5 : cmd.y;
      const spots = spreadTargets(g, ships.length, px, py, cmd.player, 'naval');
      ships.forEach((u, i) => { const t = spots[i] || spots[0] || { x: px, y: py }; setOrder(u, { type, x: t.x, y: t.y }); });
    }
    const targets = spreadTargets(g, loose.length, cmd.x, cmd.y, cmd.player);
    loose.forEach((u, i) => {
      const t = targets[i] || targets[0] || { x: cmd.x, y: cmd.y };
      setOrder(u, { type: isEngine(g, u) ? 'move' : type, x: t.x, y: t.y });
    });
    if (line.length) {
      const slots = formationTargets(g, line, cmd.x, cmd.y);
      for (const u of line) { const t = slots.get(u.id); setOrder(u, { type, x: t.x, y: t.y }); }
    }
    return ok();
  },

  // Capítulo 4: os selecionados vão ao navio; o navio que não está em combate vem à costa mais perto deles.
  // Era 7 (rodada 40): o caminhão (core/navy.js, isTransport) embarca do mesmo jeito e vem por terra até eles.
  board(g, cmd) {
    const ship = g.s.entities.get(cmd.shipId);
    if (!ship || ship.kind !== 'unit' || !isTransport(g, ship) || ship.owner !== cmd.player) return fail('noShip');
    const units = ownUnits(g, cmd).filter((u) => isBoardable(g, u, ship));
    if (!units.length) return fail('noBoardable');
    if (seatsFree(g, ship) <= 0) return fail('shipFull');
    for (const u of units) setOrder(u, { type: 'board', target: ship.id });
    // Era 9 (rodada 43): ao porta-aviões, os aviões vão voando; o navio não sai do lugar.
    if (!g.data.units[ship.type].carries && (!ship.order || ship.order.type === 'move' || ship.order.type === 'attackMove')) {
      const cx = units.reduce((a, u) => a + u.x, 0) / units.length, cy = units.reduce((a, u) => a + u.y, 0) / units.length;
      const t = nearestFreeTile(g.s.map, Math.floor(cx), Math.floor(cy), 26, cmd.player, ship.ship ? 'naval' : undefined);
      if (t) setOrder(ship, { type: 'move', x: t.x + 0.5, y: t.y + 0.5 });
    }
    return ok();
  },

  // O navio vai à água mais perto do ponto e desce quem está a bordo; quem desce avança até o ponto. O caminhão vai ao
  // chão livre mais perto do ponto e desce todos em volta de si.
  land(g, cmd) {
    const carriers = ownUnits(g, cmd).filter((u) => isTransport(g, u) && u.cargo && u.cargo.length);
    if (!carriers.length) return fail('noCargo');
    // Era 9 (rodada 43): o porta-aviões lança os aviões de onde está, e eles voam até o ponto.
    for (const u of carriers.filter((c) => (g.data.units[c.type].carries || []).includes('air'))) setOrder(u, { type: 'land', x: u.x, y: u.y, launch: true, unloading: true, nextAt: g.s.tick, gx: cmd.gx ?? cmd.x, gy: cmd.gy ?? cmd.y });
    for (const naval of [true, false]) {
      const group = carriers.filter((u) => !!u.ship === naval && !(g.data.units[u.type].carries || []).includes('air'));
      if (!group.length) continue;
      const mode = naval ? 'naval' : undefined;
      const near = nearestFreeTile(g.s.map, Math.floor(cmd.x), Math.floor(cmd.y), 26, cmd.player, mode);
      if (!near) { if (naval && carriers.every((u) => u.ship)) return fail('noCoast'); continue; }
      const spots = spreadTargets(g, group.length, near.x + 0.5, near.y + 0.5, cmd.player, mode);
      // gx, gy: aonde quem desce avança; a IA da era 7 desce longe do alvo e manda seguir até ele (cmd.gx, cmd.gy).
      group.forEach((u, i) => { const t = spots[i] || spots[0] || { x: near.x + 0.5, y: near.y + 0.5 }; setOrder(u, { type: 'land', x: t.x, y: t.y, gx: cmd.gx ?? cmd.x, gy: cmd.gy ?? cmd.y }); });
    }
    return ok();
  },

  attackMove(g, cmd) {
    return handlers.move(g, cmd, true);
  },

  stop(g, cmd) {
    for (const u of ownUnits(g, cmd)) setOrder(u, null);
    return ok();
  },

  // Formação em linha (data/combat.json; ficha "A falange da Estela dos Abutres"): os soldados
  // marcham em passo, chegam em fileiras, cerram os escudos e só perseguem perto do posto;
  // `loose` desfaz. Trabalhadores não formam.
  formation(g, cmd) {
    const units = ownUnits(g, cmd).filter((u) => canForm(g, u));
    if (!units.length) return fail('noSoldiers');
    for (const u of units) u.stance = 'line';
    return ok();
  },

  loose(g, cmd) {
    for (const u of ownUnits(g, cmd)) { if (u.stance) delete u.stance; if (u.post) delete u.post; }
    return ok();
  },

  gather(g, cmd) {
    const t = g.s.entities.get(cmd.targetId);
    if (!t) return fail('noTarget');
    const workers = ownUnits(g, cmd).filter((u) => g.data.units[u.type].gatherRate);
    if (!workers.length) return fail('noWorkers');
    if (t.kind === 'node') {
      for (const u of workers) setOrder(u, { type: 'gather', target: t.id, res: g.data.nodes[t.type].resource });
      return ok();
    }
    if (t.kind === 'building' && t.owner === cmd.player) {
      if (!t.complete) {
        for (const u of workers) setOrder(u, { type: 'build', target: t.id });
        return ok();
      }
      if (g.data.buildings[t.type].farm) {
        for (const u of workers) setOrder(u, { type: 'gather', target: t.id, res: 'food' });
        return ok();
      }
      if (g.data.buildings[t.type].dropoff) {
        for (const u of workers) if (u.carry) setOrder(u, { type: 'gather', target: null, res: u.carry.res, phase: 'drop' });
        return ok();
      }
    }
    return fail('badTarget');
  },

  build(g, cmd) {
    const def = g.data.buildings[cmd.buildingType];
    if (!def) return fail('badType');
    if (def.unrail) return unlayRail(g, cmd, def);   // capítulo 5: tirar o trilho próprio de um tile
    const st = buildingStatus(g, cmd.player, cmd.buildingType);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const pl = placementStatus(g, cmd.player, cmd.buildingType, cmd.x, cmd.y);
    if (!pl.ok) return fail(pl.key);
    const workers = ownUnits(g, cmd).filter((u) => g.data.units[u.type].buildRate);
    if (!workers.length && !def.wall && !def.track) return fail('noWorkers');   // trilho (capítulo 5) também: o traçado reparte os trabalhadores   // muralha: canteiro sem construtor vale (o traçado reparte os trabalhadores; quem acaba um tramo segue ao vizinho)
    const cost = getCost(g, cmd.player, 'building', cmd.buildingType);
    pay(g.s.players[cmd.player], cost);
    const b = addEntity(g, makeBuilding(g, cmd.buildingType, cmd.player, cmd.x, cmd.y, false));
    b.paid = cost;
    evictUnits(g, b);
    for (const u of workers) setOrder(u, { type: 'build', target: b.id });
    return ok({ id: b.id });
  },

  // Reparo (data/combat.json, bloco repair): trabalhadores consertam uma construção própria danificada.
  repair(g, cmd) {
    const t = g.s.entities.get(cmd.targetId);
    if (!t || t.kind !== 'building' || t.owner !== cmd.player) return fail('badTarget');
    if (!needsRepair(g, t)) return fail('noRepair');
    const workers = ownUnits(g, cmd).filter((u) => g.data.units[u.type].buildRate);
    if (!workers.length) return fail('noWorkers');
    for (const u of workers) setOrder(u, { type: 'repair', target: t.id });
    return ok();
  },

  attack(g, cmd) {
    const t = g.s.entities.get(cmd.targetId);
    if (!t || t.kind === 'node' || allied(g, cmd.player, t.owner)) return fail('badTarget');   // nem o próprio, nem o aliado (rodada 30)
    if (g.s.relations && t.owner && !hostile(g, cmd.player, t.owner)) return fail('relPeace');   // em paz (rodada 36): declarar guerra antes, no painel
    if (g.data.scenarios[g.s.scenarioId].peace) return fail('peace');   // capítulo 5: corrida entre companhias, ninguém ataca ninguém
    if (t.kind === 'unit' && isCarrierClass(g.data.units[t.type].class)) return fail('boatTarget');   // barcos e caravanas se retêm, não se atacam
    if (t.owner !== 0 && !g.s.players[t.owner].neutral && inTruce(g)) return fail('truce');   // juramento em vigor: romper antes, no painel (as cidades independentes não juraram nada)
    const all = ownUnits(g, cmd).filter((u) => !isEngine(g, u));   // engenhos não atacam
    const units = all.filter((u) => canTarget(g, u, t));   // era 8 (rodada 41): do chão, só o fuzil e a metralhadora alcançam quem voa
    for (const u of units) setOrder(u, { type: 'attack', target: t.id });
    const groundless = all.length && !isAir(g, t) && all.every((u) => g.data.units[u.type].hitsGround === false);   // era 9 (rodada 43): o canhão antiaéreo
    const shipless = all.length && !(t.kind === 'unit' && t.ship) && all.every((u) => g.data.units[u.type].onlyShips);   // era 10 (rodada 44): o submarino
    return units.length ? ok() : fail(shipless ? 'onlyShips' : all.length && isAir(g, t) ? 'cantReachAir' : groundless ? 'cantReachGround' : 'noUnits');
  },

  // Escada e torre (data/units.json, bloco scale): cada engenho vai ao tramo clicado ou, se ele já
  // tem engenho ou outro do grupo vai para lá, ao tramo livre mais perto.
  scale(g, cmd) {
    const t = g.s.entities.get(cmd.targetId);
    if (!canScale(g, cmd.player, t)) return fail('badTarget');
    if (inTruce(g)) return fail('truce');
    const engines = ownUnits(g, cmd).filter((u) => isEngine(g, u));
    if (!engines.length) return fail('noUnits');
    const taken = new Set();
    for (const u of engines) {
      const w = freeWallNear(g, cmd.player, t, taken);
      if (!w) break;
      taken.add(w.id);
      setOrder(u, { type: 'scale', target: w.id });
    }
    return taken.size ? ok() : fail('noWall');
  },

  train(g, cmd) {
    const b = ownBuilding(g, cmd);
    if (!b || !b.complete) return fail('badBuilding');
    if (!(g.data.buildings[b.type].trains || []).includes(cmd.unitType)) return fail('badType');
    if (b.queue.length >= MAX_QUEUE) return fail('why.queueFull');
    const st = unitStatus(g, cmd.player, cmd.unitType);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const cost = getCost(g, cmd.player, 'unit', cmd.unitType);
    pay(g.s.players[cmd.player], cost);
    b.queue.push({ kind: 'unit', type: cmd.unitType, remaining: unitStat(g, cmd.player, cmd.unitType, 'trainTime'), paid: cost });
    return ok();
  },

  research(g, cmd) {
    const b = ownBuilding(g, cmd);
    if (!b || !b.complete) return fail('badBuilding');
    if (!(g.data.buildings[b.type].researches || []).includes(cmd.techId)) return fail('badType');
    if (b.queue.length >= MAX_QUEUE) return fail('why.queueFull');
    const st = techStatus(g, cmd.player, cmd.techId);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const cost = getCost(g, cmd.player, 'tech', cmd.techId);
    pay(g.s.players[cmd.player], cost);
    b.queue.push({ kind: 'tech', type: cmd.techId, remaining: g.data.techs[cmd.techId].time * researchTimeMult(g, cmd.player, cmd.techId), paid: cost });
    return ok();
  },

  // Decreto: um por grupo; trocar custa de novo e respeita o intervalo (rules.decreeStatus).
  decree(g, cmd) {
    const st = decreeStatus(g, cmd.player, cmd.id);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const p = g.s.players[cmd.player];
    const def = g.data.decrees.decrees[cmd.id];
    pay(p, getCost(g, cmd.player, 'decree', cmd.id));
    (p.decrees ||= {})[def.group] = { id: cmd.id, since: g.s.tick };
    p.stats.decrees = (p.stats.decrees || 0) + 1;
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.decreeEnacted', params: { decree: def.nameKey }, level: 'good', decree: cmd.id });
    return ok();
  },

  // Cargos (data/people.json): nomear a pessoa documentada do ofício para a vaga da fase, ou
  // afastá-la (a vaga volta depois do intervalo; rules.appointStatus).
  appoint(g, cmd) {
    const st = appointStatus(g, cmd.player, cmd.post);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const p = g.s.players[cmd.player];
    const def = g.data.people.posts[cmd.post], person = postHolderId(g, cmd.player, cmd.post);
    pay(p, getCost(g, cmd.player, 'post', cmd.post));
    (p.posts ||= {})[cmd.post] = { person, since: g.s.tick };
    p.stats.appointed = (p.stats.appointed || 0) + 1;
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.postAppointed', params: { name: g.data.people.people[person].nameKey, post: def.nameKey }, level: 'good', post: cmd.post });
    return ok();
  },

  dismiss(g, cmd) {
    const st = dismissStatus(g, cmd.player, cmd.post);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const p = g.s.players[cmd.player];
    const name = g.data.people.people[p.posts[cmd.post].person].nameKey;
    p.posts[cmd.post] = { person: null, since: g.s.tick };
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.postDismissed', params: { name, post: g.data.people.posts[cmd.post].nameKey }, level: 'info', quiet: true });
    return ok();
  },

  // Mercado (data/buildings.json, bloco `market`): dá um lote de um recurso e recebe o outro ao
  // preço do dia; cada troca move os preços do jogador (rules.exchangeAmount), que voltam ao
  // normal com o tempo (systems.updateMarketPrices).
  // Aliança com uma cidade independente (capítulo 3).
  pact(g, cmd) {
    const b = g.s.entities.get(cmd.buildingId);
    const st = pactStatus(g, cmd.player, b);
    if (!st.ok) return fail((st.reasons[0] || { key: 'why.notYourCity' }).key, (st.reasons[0] || {}).params);
    makePact(g, cmd.player, b);
    return ok();
  },
  // Governador de uma cidade submetida (core/provinces.js).
  governor(g, cmd) {
    const b = g.s.entities.get(cmd.buildingId);
    const st = governorStatus(g, cmd.player, b, cmd.kind);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    setGovernor(g, cmd.player, b, cmd.kind);
    return ok();
  },
  // Derrubar a muralha de uma cidade submetida.
  razeWalls(g, cmd) {
    const b = g.s.entities.get(cmd.buildingId);
    const st = razeStatus(g, cmd.player, b);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    razeCity(g, cmd.player, b);
    return ok();
  },
  exchange(g, cmd) {
    const st = exchangeStatus(g, cmd.player, cmd.give, cmd.get);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const def = marketDef(g), p = g.s.players[cmd.player];
    const got = exchangeAmount(g, cmd.player, cmd.give, cmd.get);
    p.resources[cmd.give] -= def.lot;
    p.resources[cmd.get] += got;
    p.market ||= {};
    p.market[cmd.give] = Math.max(def.min, (p.market[cmd.give] || 1) - def.swing);
    p.market[cmd.get] = Math.min(def.max, (p.market[cmd.get] || 1) + def.swing);
    p.stats.exchanges = (p.stats.exchanges || 0) + 1;
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.exchanged', params: { give: { [cmd.give]: def.lot }, get: { [cmd.get]: got } }, level: 'info', quiet: true });
    return ok();
  },

  // Diplomacia (core/diplomacy.js): a proposta parte com um emissário e só chega depois;
  // quem a recebe responde com 'answer'. Romper o juramento e quitar dívida são comandos
  // como os outros (a IA os usa também).
  propose(g, cmd) {
    const st = proposalStatus(g, cmd.player, cmd.kind);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const d = g.s.diplomacy;
    const delay = messengerDelay(g, cmd.player, st.to);
    const p = { id: d.nextId++, kind: cmd.kind, from: cmd.player, to: st.to, terms: termsFor(g, cmd.kind, cmd.player), sent: g.s.tick, arrive: g.s.tick + delay * 10, expires: 0, status: 'travelling' };
    d.proposals.push(p);
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.proposalSent', params: { kind: g.data.diplomacy.kinds[cmd.kind].nameKey, s: delay }, level: 'info' });
    return ok({ id: p.id });
  },

  answer(g, cmd) {
    const p = (g.s.diplomacy ? g.s.diplomacy.proposals : []).find((x) => x.id === cmd.id);
    if (!p || p.to !== cmd.player || p.status !== 'pending') return fail('badProposal');
    resolveProposal(g, p, !!cmd.accept, cmd.why || null);
    return ok();
  },

  // Diplomacia entre várias cidades (rodada 36, core/relations.js): propor paz ou aliança, declarar guerra ou desfazer a
  // aliança (cmd.to, cmd.kind), responder (cmd.id, cmd.accept) e trair, atacando a embaixada do aliado na própria cidade
  // (cmd.targetId), com os soldados dados (cmd.unitIds), se houver.
  relPropose(g, cmd) {
    const st = manyProposalStatus(g, cmd.player, cmd.to, cmd.kind);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    const { p } = proposeMany(g, cmd.player, cmd.to, cmd.kind);
    return ok({ id: p.id });
  },

  relAnswer(g, cmd) {
    return answerMany(g, cmd.player, cmd.id, !!cmd.accept, cmd.why || null) ? ok() : fail('badProposal');
  },

  betray(g, cmd) {
    const e = g.s.entities.get(cmd.targetId);
    const st = betrayStatus(g, cmd.player, e);
    if (!st.ok) return fail(st.reasons[0].key);
    betray(g, cmd.player, e);
    if ((cmd.unitIds || []).length) handlers.attack(g, { type: 'attack', player: cmd.player, unitIds: cmd.unitIds, targetId: e.id });
    return ok();
  },

  breakOath(g, cmd) {
    const r = breakOath(g, cmd.player);
    return r.ok ? ok() : fail(r.key);
  },

  payDebt(g, cmd) {
    const r = payDebt(g, cmd.player);
    return r.ok ? ok() : fail(r.key, r.params);
  },

  cancel(g, cmd) {
    const b = ownBuilding(g, cmd);
    if (!b) return fail('badBuilding');
    const p = g.s.players[cmd.player];
    if (!b.complete) {
      refund(p, b.paid || {}, 0.75);
      removeEntity(g, b);
      return ok();
    }
    const i = cmd.index ?? b.queue.length - 1;
    const q = b.queue[i];
    if (!q) return fail('noTarget');
    refund(p, q.paid || {}, 1);
    b.queue.splice(i, 1);
    return ok();
  },

  rally(g, cmd) {
    const b = ownBuilding(g, cmd);
    if (!b) return fail('badBuilding');
    b.rally = { x: cmd.x, y: cmd.y, targetId: cmd.targetId || null };
    return ok();
  },

  // Rota do cais (core/trade.js): escolhe o destino do barco ou fecha a rota (route: null).
  // O barco em viagem termina a viagem; a rota nova vale da partida seguinte.
  setRoute(g, cmd) {
    const b = ownBuilding(g, cmd);
    if (!b || !g.data.buildings[b.type].trade) return fail('badBuilding');
    if (!cmd.route) {
      if (!b.route) return fail('routeClosed');
      b.route = null; b.tradeBlocked = false;
      emit(g, { type: 'notify', player: cmd.player, key: 'msg.routeClosed', level: 'info', quiet: true });
      return ok();
    }
    const st = routeStatus(g, cmd.player, b, cmd.route);
    if (!st.ok) return fail(st.reasons[0].key, st.reasons[0].params);
    b.route = cmd.route; b.noSea = false;
    emit(g, { type: 'notify', player: cmd.player, key: 'msg.routeSet', params: { route: routeDef(g, cmd.route).nameKey }, level: 'info', quiet: true });
    return ok();
  },
  // Multijogador (rodada 32, src/net/lockstep.js): só o anfitrião manda. A vaga de quem saiu passa para a IA e volta
  // para a pessoa quando ela retorna; num turno, como os outros comandos, vale no mesmo tick em todas as janelas.
  mpControl(g, cmd) {
    const p = g.s.players[cmd.player];
    if (cmd.controller !== 'ai' && cmd.controller !== 'human') return fail('badTarget');
    p.controller = cmd.controller;
    if (cmd.controller === 'ai' && cmd.level) p.aiLevel = cmd.level;
    emit(g, { type: 'notify', player: 0, forAll: true, key: cmd.controller === 'ai' ? 'msg.mpLeft' : 'msg.mpBack', params: { f: g.data.factions[p.faction].nameKey }, level: 'info' });
    return ok();
  },
};

function ok(extra) { return { ok: true, ...extra }; }
function fail(key, params) { return { ok: false, key: key.startsWith('why.') ? key : 'why.' + key, params }; }

export function evictUnits(g, b) {
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit') continue;
    if (e.x >= b.x && e.x < b.x + b.size && e.y >= b.y && e.y < b.y + b.size) {
      const t = nearestFreeTile(g.s.map, Math.floor(e.x), Math.floor(e.y));
      if (t) { e.x = t.x + 0.5; e.y = t.y + 0.5; e.path = null; }
    }
  }
}

export function applyCommand(g, cmd) {
  const h = handlers[cmd.type];
  if (!h) return fail('unknownCommand');
  const p = g.s.players[cmd.player];
  if (!p || p.defeated || g.s.winner) return fail('noPlayer');
  const res = h(g, cmd);
  if (!res.ok) emit(g, { type: 'rejected', player: cmd.player, key: res.key, params: res.params, cmd: cmd.type });
  return res;
}

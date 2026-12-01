// Capítulo 8 (rodada 50): a corrida dos chips, Taiwan e a Coreia do Sul de 1987 a 2025. O cenário com `chips` troca a
// vitória pelas encomendas: vence quem entrega primeiro `goal` encomendas.
//
// A Fábrica de chips treina lotes (unidades com `lot`). O lote não entra no mapa: quando fica pronto, rende chips bons
// pelo rendimento do nó, e cada chip bom vai para o Mercado (capital, pelo preço do nó) e para a encomenda aberta, se o
// nó do lote atende a ela. O rendimento começa no do nó, mais as pesquisas com o efeito 'yield', e a cada lote do mesmo
// nó fecha uma parte da distância até o teto (`learn`): o rendimento melhora a cada lote. O sorteio é o hash da semente,
// do jogador e do número do lote, sem gastar o gerador da partida. Um lote pode se perder, mais quando o rendimento é
// baixo (`scrap`); aí a sala limpa da fábrica para `clean` segundos.
//
// As encomendas abrem uma de cada vez, para os dois lados: a primeira no `at` dela, cada seguinte `gap` segundos depois
// de a anterior fechar (ou no `at` dela, o que vier depois); depois da lista, a última se repete. Só contam os chips de
// lotes que ficaram prontos com a encomenda aberta. Quem passa da meta leva a encomenda na conferência seguinte (a cada
// meio segundo): no mesmo instante, quem passou mais, e depois um sorteio pela semente. Antes, levava quem o laço das
// entidades processava primeiro, e o jogador 1 ganhava toda encomenda disputada passo a passo no mapa espelhado. Os choques do cenário (`shocks`: terremoto, seca, restrição de
// materiais, ciclo de preços) mudam por um tempo o preço, a água dos reservatórios ou o custo dos lotes, ou param as
// fábricas de um lado. O desenho só lê este estado.

import { emit, center } from './state.js';
import { hashString, nextFloat } from './rng.js';
import { currentSeason } from './seasons.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function freshChips() {
  return { lots: 0, scraps: 0, good: 0, sold: 0, byUnit: {}, wins: 0, done: false, doneTick: null, last: null };
}

export function freshMarket() {
  return { n: 0, open: null, nextAt: null, won: [], shocks: {} };
}

export function chipsDef(g) {
  const scn = g && g.data.scenarios[g.s.scenarioId];
  return (scn && scn.chips) || null;
}

export function chipsOf(g, pid) {
  const p = g.s.players[pid];
  return (p && p.chips) || null;
}

// Os efeitos de um tipo, das pesquisas feitas e do governante (sem importar core/rules.js, que importa este módulo).
function fx(g, pid, type) {
  const p = g.s.players[pid], out = [];
  if (!p) return out;
  for (const [id, done] of Object.entries(p.techs || {})) {
    if (!done || !g.data.techs[id]) continue;
    for (const ef of g.data.techs[id].effects || []) if (ef.type === type) out.push(ef);
  }
  const ruler = p.ruler && g.data.rulers ? g.data.rulers.rulers[p.ruler] : null;
  if (ruler) for (const ef of ruler.effects || []) if (ef.type === type) out.push(ef);
  return out;
}
const mult = (list) => list.reduce((a, ef) => a * (ef.mult ?? 1), 1);
const forUnit = (ef, def, type) => (!ef.unit || ef.unit === type) && (!ef.tier || ef.tier === def.lot.tier);

function roll(g, what, pid, n) {
  return nextFloat({ s: hashString(what + ':' + (g.s.seed >>> 0) + ':' + pid + ':' + n) });
}

// O rendimento do próximo lote deste tipo: o do nó e das pesquisas, mais o que os lotes já feitos ensinaram.
export function chipYield(g, pid, type) {
  const S = chipsDef(g) || {}, def = g.data.units[type], ch = chipsOf(g, pid), cap = S.max ?? 0.92;
  let r0 = def.yield ?? 0.3;
  for (const ef of fx(g, pid, 'yield')) if (forUnit(ef, def, type)) r0 += ef.add || 0;
  r0 = Math.min(r0, cap);
  const decay = clamp((S.learn ?? 0.8) * mult(fx(g, pid, 'learnMult')), 0.3, 0.98), n = (ch && ch.byUnit[type]) || 0;
  return clamp(r0 + (cap - r0) * (1 - decay ** n), 0.05, cap);
}

// A chance de o próximo lote se perder: maior com rendimento baixo; a sala limpa melhor ('scrapMult') a reduz.
export function scrapOdds(g, pid, type) {
  const S = chipsDef(g) || {};
  return clamp((S.scrap ?? 0.12) * (1 - chipYield(g, pid, type)) * mult(fx(g, pid, 'scrapMult')), 0, 0.5);
}

// Quantos chips cabem numa lâmina deste lote (lâminas maiores: 'diesMult').
export function diesOf(g, pid, type) {
  return Math.round((g.data.units[type].dies ?? 100) * mult(fx(g, pid, 'diesMult')));
}

// ---------------------------------------------------------------- choques

// Um choque vale de `at` até `at + for` (segundos de partida); `faction` limita a um lado.
function shockOn(sh, t, key) {
  const part = sh[key];
  if (!part) return false;
  const len = typeof part === 'number' ? part : part.for;
  return t >= sh.at && t < sh.at + len;
}

function shocks(g) { return (chipsDef(g) || {}).shocks || []; }
const factionOf = (g, pid) => (g.s.players[pid] || {}).faction;

// O preço do chip agora (ciclo do mercado: choques com `price`).
export function priceMult(g, t = g.s.tick / 10) {
  let m = 1;
  for (const sh of shocks(g)) if (shockOn(sh, t, 'price')) m *= sh.price.mult;
  return m;
}

// O que um chip bom deste tipo vale em capital para o jogador agora.
export function chipPrice(g, pid, type, t = g.s.tick / 10) {
  const def = g.data.units[type];
  return (def.price ?? 1) * priceMult(g, t) * mult(fx(g, pid, 'chipPriceMult').filter((ef) => forUnit(ef, def, type)));
}

// A água que os reservatórios do jogador rendem agora: a fase do ano (waterMult), a pesquisa e a seca de um lado.
export function waterMult(g, pid, t = g.s.tick / 10) {
  const se = currentSeason(g), def = g.data.seasons, phase = se && def && def.phases ? def.phases[se.index] : null;
  let m = (phase && phase.waterMult) ?? 1;
  for (const sh of shocks(g)) if ((!sh.faction || sh.faction === factionOf(g, pid)) && shockOn(sh, t, 'water')) m *= sh.water.mult;
  return m;
}

// O custo de um lote para o jogador agora (restrição de materiais de um lado, salvo a pesquisa que a contorna) e a água
// que a reciclagem poupa ('lotWaterMult').
export function lotCostMult(g, pid, type, res, t = g.s.tick / 10) {
  if (!chipsDef(g) || !g.data.units[type] || !g.data.units[type].lot) return 1;
  let m = 1;
  const p = g.s.players[pid];
  for (const sh of shocks(g)) {
    if (!sh.cost || (sh.faction && sh.faction !== factionOf(g, pid)) || !shockOn(sh, t, 'cost')) continue;
    if (sh.cost.unless && p && p.techs[sh.cost.unless]) continue;
    if (!sh.cost.res || sh.cost.res === res) m *= sh.cost.mult;
  }
  if (res === 'water') m *= mult(fx(g, pid, 'lotWaterMult'));
  return m;
}

// A fábrica parada: a sala limpa depois de um lote perdido, ou um terremoto que para as fábricas de um lado.
export function fabHeld(g, b, t = g.s.tick / 10) {
  if (b.cleanUntil && g.s.tick < b.cleanUntil) return 'clean';
  for (const sh of shocks(g)) if ((!sh.faction || sh.faction === factionOf(g, b.owner)) && shockOn(sh, t, 'stop')) return 'stop';
  return null;
}

// ---------------------------------------------------------------- encomendas

function contractAt(S, n) {
  const list = S.contracts || [];
  return list[Math.min(n, list.length - 1)];
}

export function nodeOf(g, unit) {
  const def = g.data.units[unit];
  return def && def.lot ? def.lot.node : '';
}

function others(g, pid) {
  return g.s.players.filter((o) => o && !o.neutral && o.id !== pid);
}

function openContract(g) {
  const S = chipsDef(g), M = g.s.chips, c = contractAt(S, M.n);
  if (!c) return;
  M.open = { n: M.n, id: c.id, unit: c.unit, tier: g.data.units[c.unit].lot.tier, chips: c.chips, reward: c.reward || 0, clientKey: c.clientKey, t0: g.s.tick, until: c.limit ? g.s.tick + Math.round(c.limit * 10) : null, prog: {} };
  M.nextAt = null;
  emit(g, { type: 'notify', player: 0, key: 'msg.chips.open', params: { client: c.clientKey, n: c.chips, node: nodeOf(g, c.unit) }, level: 'info', forAll: true });
}

function closeContract(g, winner) {
  const S = chipsDef(g), M = g.s.chips, c = M.open;
  M.open = null;
  M.n++;
  const nx = contractAt(S, M.n), base = g.s.tick + Math.round((S.gap ?? 45) * 10);
  M.nextAt = nx && M.n < (S.contracts || []).length ? Math.max(base, Math.round(nx.at * 10)) : base;
  if (winner == null) { emit(g, { type: 'notify', player: 0, key: 'msg.chips.lapsed', params: { client: c.clientKey }, level: 'info', forAll: true }); return; }
  M.won.push({ n: c.n, id: c.id, pid: winner, tick: g.s.tick });
  const p = g.s.players[winner], ch = p.chips;
  ch.wins++;
  const reward = Math.round(c.reward * mult(fx(g, winner, 'rewardMult')));
  if (reward) p.resources.capital = (p.resources.capital || 0) + reward;
  const goal = S.goal || 3, f = g.data.factions[p.faction].nameKey;
  emit(g, { type: 'notify', player: winner, key: 'msg.chips.won', params: { client: c.clientKey, w: ch.wins, goal, r: reward }, level: 'good' });
  for (const o of others(g, winner)) emit(g, { type: 'notify', player: o.id, key: 'msg.chips.rival.won', params: { client: c.clientKey, f, w: ch.wins, goal }, level: 'warn' });
  if (ch.wins >= goal && !ch.done) { ch.done = true; ch.doneTick = g.s.tick; }
}

// Fim do treino de um lote na Fábrica de chips (core/systems.js): os chips bons, a venda e a encomenda.
export function resolveLot(g, b, type) {
  const S = chipsDef(g), p = g.s.players[b.owner], def = g.data.units[type];
  const ch = p.chips || (p.chips = freshChips());
  const n = ++ch.lots, y = chipYield(g, b.owner, type), lost = roll(g, 'scrap', b.owner, n) < scrapOdds(g, b.owner, type);
  const dies = diesOf(g, b.owner, type), c = center(b);
  ch.byUnit[type] = (ch.byUnit[type] || 0) + 1;   // o lote perdido também ensina
  if (lost) {
    ch.scraps++;
    b.cleanUntil = g.s.tick + Math.round((S.clean ?? 20) * 10);
    ch.last = b.lastLot = { type, good: 0, dies, lost: true, tick: g.s.tick, y: Math.round(y * 100), fab: b.id, income: 0 };
    emit(g, { type: 'lotLost', player: b.owner, x: c.x, y: c.y, id: b.id, unit: type });
    emit(g, { type: 'notify', player: b.owner, key: 'msg.chips.scrap', params: { unit: def.nameKey, s: S.clean ?? 20 }, level: 'warn' });
    return 0;
  }
  const frac = clamp(y + (roll(g, 'lot', b.owner, n) - 0.5) * (S.spread ?? 0.12), 0.02, 0.99);
  const good = Math.max(0, Math.round(dies * frac)), income = Math.round(good * chipPrice(g, b.owner, type));
  ch.good += good;
  ch.sold += income;
  p.resources.capital = (p.resources.capital || 0) + income;
  ch.last = b.lastLot = { type, good, dies, lost: false, tick: g.s.tick, y: Math.round(frac * 100), fab: b.id, income };
  emit(g, { type: 'lot', player: b.owner, x: c.x, y: c.y, id: b.id, unit: type, good, income });
  const M = g.s.chips, open = M && M.open;
  if (open && def.lot.tier >= open.tier) open.prog[b.owner] = (open.prog[b.owner] || 0) + good * mult(fx(g, b.owner, 'contractMult'));
  return good;
}

// A cada 5 ticks (core/systems.js): abre a encomenda da vez, fecha a que passou do prazo e avisa os choques.
export function updateChips(g) {
  const S = chipsDef(g);
  if (!S) return;
  const M = g.s.chips || (g.s.chips = freshMarket()), t = g.s.tick / 10;
  if (M.open) {   // quem passou da meta leva; no mesmo instante, quem passou mais, e depois o sorteio da semente
    const done = Object.entries(M.open.prog).filter(([, v]) => v >= M.open.chips).map(([k, v]) => [Number(k), v]);
    if (done.length) {
      const flip = roll(g, 'contract', 0, M.open.n) < 0.5;
      done.sort((a, b) => b[1] - a[1] || (flip ? a[0] - b[0] : b[0] - a[0]));
      closeContract(g, done[0][0]);
    }
  }
  if (!M.open && M.nextAt == null && M.n === 0) M.nextAt = Math.round((contractAt(S, 0) || { at: 0 }).at * 10);
  if (!M.open && M.nextAt != null && g.s.tick >= M.nextAt && !g.s.winner) openContract(g);
  if (M.open && M.open.until && g.s.tick >= M.open.until) closeContract(g, null);
  for (const sh of S.shocks || []) {
    const st = M.shocks[sh.id] || 0, len = Math.max(...['stop', 'water', 'cost', 'price'].map((k) => (sh[k] ? (typeof sh[k] === 'number' ? sh[k] : sh[k].for) : 0)));
    if (st === 0 && t >= sh.at) {
      M.shocks[sh.id] = 1;
      if (sh.notifyKey) emit(g, { type: 'notify', player: 0, key: sh.notifyKey, level: 'warn', forAll: true });
      emit(g, { type: 'chipsShock', id: sh.id, faction: sh.faction || null });
    }
    if (st === 1 && t >= sh.at + len) {
      M.shocks[sh.id] = 2;
      if (sh.endKey) emit(g, { type: 'notify', player: 0, key: sh.endKey, level: 'info', forAll: true });
    }
  }
}

// Quem entregou primeiro as encomendas da meta, entre os vivos (core/systems.js, updateVictory); empate no mesmo
// instante vai para quem fez mais chips bons e depois para o primeiro da lista.
export function chipsWinner(g, alive) {
  const done = alive.filter((pid) => { const ch = chipsOf(g, pid); return ch && ch.done; });
  if (!done.length) return null;
  const ch = (pid) => chipsOf(g, pid);
  done.sort((a, b) => ch(a).doneTick - ch(b).doneTick || ch(b).good - ch(a).good || a - b);
  return done[0];
}

// O resumo para a barra e o painel (só leitura).
export function chipsProgress(g, pid) {
  const S = chipsDef(g), ch = chipsOf(g, pid), M = g.s.chips;
  if (!S || !ch) return null;
  const out = { goal: S.goal || 3, wins: ch.wins, lots: ch.lots, scraps: ch.scraps, good: ch.good, done: ch.done };
  if (M && M.open) out.open = { client: M.open.clientKey, node: nodeOf(g, M.open.unit), need: M.open.chips, mine: Math.floor(M.open.prog[pid] || 0), left: M.open.until ? Math.max(0, Math.ceil((M.open.until - g.s.tick) / 10)) : null };
  else if (M && M.nextAt != null) out.next = Math.max(0, Math.ceil((M.nextAt - g.s.tick) / 10));
  return out;
}

// A parcela de mercado: os chips bons de cada um sobre o total feito na partida (0 a 1).
export function marketShare(g, pid) {
  let all = 0;
  for (const p of g.s.players) if (p && !p.neutral && p.chips) all += p.chips.good;
  const ch = chipsOf(g, pid);
  return all > 0 && ch ? ch.good / all : 0;
}

// Capítulo 7 (rodada 49): a corrida espacial, de 1957 a 1969. O cenário com `space` troca a vitória por chegar
// primeiro a uma meta: o primeiro satélite em órbita ('orbit'), um tempo de transmissão ao vivo por satélite entre
// duas estações terrenas ('link') ou o primeiro pouso tripulado na Lua ('moon').
//
// Toda carga sai da Base de lançamento, pelo treino de uma unidade com `payload`, e pode falhar. A chance de dar
// certo (confiabilidade) vem da carga, das pesquisas com o efeito 'reliability' e do que cada falha do mesmo tipo
// ensinou (`learn`); o sorteio é o hash da semente, do jogador e do número do lançamento, sem gastar o gerador da
// partida, e na falha o foguete explode e a base perde vida. Um lançamento lunar espera na base enquanto outra
// viagem não termina.
//
// Os satélites de comunicação cobrem só parte do mapa: o de órbita baixa passa de oeste para leste, em passagens
// curtas; o geoestacionário fica parado sobre o meio das estações do dono; o de órbita Molniya fica sobre elas a
// maior parte da volta e some no resto. A transmissão conta enquanto um satélite cobre duas estações do dono
// separadas por pelo menos `link.minGap` tiles.
//
// A viagem à Lua dura `voyage` segundos e precisa de contato: a Terra gira, e cada estação terrena só vê a Lua
// enquanto a faixa de visibilidade passa por ela (`day` segundos por volta, `sees` do mapa para cada lado); sem
// contato, a chance do pouso cai `contactLoss` por segundo. O pouso que falha volta sem pousar: a tripulação
// regressa e é preciso lançar de novo. O desenho só lê este estado.

import { emit, center } from './state.js';
import { hashString, nextFloat } from './rng.js';
import { PAYLOADS, ORBIT_KINDS } from './constants.js';

export { PAYLOADS, ORBIT_KINDS };
const TRACK = { low: { r: 26, speed: 1.2, y: 0.5 }, geo: { r: 32 }, molniya: { r: 40, period: 120, dwell: 0.7 } };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function freshSpace() {
  return { launches: 0, fails: 0, okBy: {}, failBy: {}, sats: [], link: 0, linkOn: false, voyage: null, voyages: 0, aborts: 0, landed: false, done: false, doneTick: null, last: null };
}

export function spaceDef(g) {
  const scn = g && g.data.scenarios[g.s.scenarioId];
  return (scn && scn.space) || null;
}

export function spaceOf(g, pid) {
  const p = g.s.players[pid];
  return (p && p.space) || null;
}

function effects(g, pid, type) {
  const p = g.s.players[pid], out = [];
  for (const [id, done] of Object.entries((p && p.techs) || {})) {
    if (!done || !g.data.techs[id]) continue;
    for (const ef of g.data.techs[id].effects || []) if (ef.type === type) out.push(ef);
  }
  return out;
}

// A chance de a próxima carga deste tipo chegar ao destino.
export function reliability(g, pid, type) {
  const S = spaceDef(g) || {}, def = g.data.units[type], sp = spaceOf(g, pid);
  let r = def.reliability ?? 0.5;
  for (const ef of effects(g, pid, 'reliability')) if (!ef.payload || ef.payload === def.payload) r += ef.add;
  if (sp) r += (sp.failBy[def.payload] || 0) * (S.learn ?? 0.08);
  return clamp(r, 0.05, S.max ?? 0.95);
}

// A chance do pouso na Lua antes da perda de contato na viagem.
export function landingOdds(g, pid) {
  const S = spaceDef(g) || {};
  let r = S.landing ?? 0.5;
  for (const ef of effects(g, pid, 'landing')) r += ef.add;
  return clamp(r, 0.05, S.max ?? 0.95);
}

function roll(g, what, pid, n) {
  return nextFloat({ s: hashString(what + ':' + (g.s.seed >>> 0) + ':' + pid + ':' + n) });
}

// As estações terrenas prontas do jogador (o centro de cada uma).
export function stations(g, pid) {
  const S = spaceDef(g) || {}, type = S.station || 'radar', out = [];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid && e.type === type && e.complete) out.push(center(e));
  return out;
}

function widest(list) {
  let best = null, d = -1;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const k = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y);
    if (k > d) { d = k; best = [list[i], list[j]]; }
  }
  return { pair: best, gap: Math.max(0, d) };
}

function orbitKindFor(g, pid) {
  const kinds = effects(g, pid, 'orbitKind').map((ef) => ef.value);
  return kinds.includes('geo') ? 'geo' : kinds.includes('molniya') ? 'molniya' : 'low';
}

export function trackOf(g, kind) {
  const S = spaceDef(g) || {};
  return { ...TRACK[kind], ...((S.tracks || {})[kind] || {}) };
}

// A área coberta por um satélite no instante `tick`: { x, y, r }, ou null quando ele está fora de alcance.
export function footprint(g, sat, tick = g.s.tick) {
  const m = g.s.map, ts = (tick - sat.t0) / 10, T = trackOf(g, sat.kind);
  if (sat.kind === 'geo') return { x: sat.cx, y: sat.cy, r: T.r };
  if (sat.kind === 'molniya') return ((ts % T.period) + T.period) % T.period < T.dwell * T.period ? { x: sat.cx, y: sat.cy, r: T.r } : null;
  const span = m.w + 2 * T.r;
  return { x: ((sat.x0 + T.r + T.speed * ts) % span + span) % span - T.r, y: m.h * T.y, r: T.r };
}

export function footprints(g, pid, tick = g.s.tick) {
  const sp = spaceOf(g, pid);
  return sp ? sp.sats.map((sat) => footprint(g, sat, tick)).filter(Boolean) : [];
}

// A transmissão: um satélite de comunicação cobre duas estações do dono afastadas o bastante.
export function linkNow(g, pid, tick = g.s.tick) {
  const S = spaceDef(g), sp = spaceOf(g, pid);
  if (!S || !sp) return false;
  const st = stations(g, pid), gap = (S.link && S.link.minGap) ?? 30;
  if (st.length < 2) return false;
  for (const sat of sp.sats) {
    if (g.data.units[sat.type].payload !== 'comsat') continue;
    const f = footprint(g, sat, tick);
    if (!f) continue;
    const inside = st.filter((c) => Math.hypot(c.x - f.x, c.y - f.y) <= f.r);
    if (inside.length >= 2 && widest(inside).gap >= gap) return true;
  }
  return false;
}

// Onde a Lua está acima do horizonte agora: o meio da faixa, em tiles de x.
export function moonBand(g, tick = g.s.tick) {
  const S = spaceDef(g) || {}, m = g.s.map, day = S.day ?? 60;
  return ((((tick / 10) % day) + day) % day) / day * m.w;
}

export function moonContact(g, pid, tick = g.s.tick) {
  const S = spaceDef(g) || {}, m = g.s.map, x = moonBand(g, tick), half = m.w * (S.sees ?? 1 / 6);
  return stations(g, pid).some((c) => { const d = Math.abs(c.x - x); return Math.min(d, m.w - d) <= half; });
}

// A carga lunar espera pronta na base enquanto outra viagem não acabou; as outras sobem logo.
export function readyToLaunch(g, pid, type) {
  const sp = spaceOf(g, pid), def = g.data.units[type];
  return !(sp && def.payload === 'moon' && sp.voyage);
}

function notifyAll(g, pid, key, params, level) {
  for (const o of g.s.players) {
    if (!o || o.neutral) continue;
    if (o.id === pid) emit(g, { type: 'notify', player: pid, key: key, params, level });
    else emit(g, { type: 'notify', player: o.id, key: key.replace('msg.space.', 'msg.space.rival.'), params, level: 'info' });
  }
}

function finish(g, pid) {
  const sp = spaceOf(g, pid);
  if (!sp || sp.done) return;
  sp.done = true;
  sp.doneTick = g.s.tick;
}

// Fim do treino de uma carga na Base de lançamento (core/systems.js): o lançamento e o que vem dele.
export function resolveLaunch(g, b, type) {
  const S = spaceDef(g), p = g.s.players[b.owner], def = g.data.units[type], kind = def.payload;
  const sp = p.space || (p.space = freshSpace());
  const n = ++sp.launches, rel = reliability(g, b.owner, type), ok = roll(g, 'launch', b.owner, n) < rel;
  const c = center(b), fac = g.data.factions[p.faction].nameKey;
  sp.last = { type, ok, tick: g.s.tick, rel: Math.round(rel * 100) };
  emit(g, { type: ok ? 'launch' : 'launchFail', player: b.owner, x: c.x, y: c.y, id: b.id, unit: type });
  if (!ok) {
    sp.fails++;
    sp.failBy[kind] = (sp.failBy[kind] || 0) + 1;
    const full = g.data.buildings[b.type].hp;
    b.hp = Math.max(1, Math.round(b.hp - (S.padDamage ?? 0.3) * full));
    notifyAll(g, b.owner, 'msg.space.fail', { unit: def.nameKey, f: fac, rel: Math.round(reliability(g, b.owner, type) * 100) }, 'warn');
    return false;
  }
  sp.okBy[kind] = (sp.okBy[kind] || 0) + 1;
  if (kind === 'orbit') {
    sp.sats.push({ type, kind: 'low', t0: g.s.tick, x0: c.x });
    if (S.goal === 'orbit') finish(g, b.owner);
  } else if (kind === 'comsat') {
    const orbitKind = orbitKindFor(g, b.owner), w = widest(stations(g, b.owner)).pair;
    const at = w ? { x: (w[0].x + w[1].x) / 2, y: (w[0].y + w[1].y) / 2 } : c;
    sp.sats.push({ type, kind: orbitKind, t0: g.s.tick, x0: c.x, cx: at.x, cy: at.y });
  } else if (kind === 'moon') {
    sp.voyages++;
    sp.voyage = { t0: g.s.tick, until: g.s.tick + Math.round((S.voyage ?? 90) * 10), lost: 0, type };
  }
  notifyAll(g, b.owner, 'msg.space.ok.' + kind, { unit: def.nameKey, f: fac }, 'good');
  return true;
}

// A cada 5 ticks (core/systems.js): o tempo de transmissão, a viagem à Lua e o pouso.
export function updateSpace(g) {
  const S = spaceDef(g);
  if (!S) return;
  const s = g.s, dt = 0.5;
  for (const p of s.players) {
    if (!p || p.neutral || p.defeated || !p.space) continue;
    const sp = p.space, fac = g.data.factions[p.faction].nameKey;
    if (sp.sats.length) {
      const on = linkNow(g, p.id);
      if (on) sp.link += dt;
      if (on && !sp.linkOn) emit(g, { type: 'notify', player: p.id, key: 'msg.space.linkOn', params: { s: Math.floor(sp.link) }, level: 'good', quiet: true });
      sp.linkOn = on;
      if (S.goal === 'link' && S.link && sp.link >= S.link.seconds) finish(g, p.id);
    }
    const v = sp.voyage;
    if (!v) continue;
    if (!moonContact(g, p.id)) v.lost += dt;
    if (s.tick < v.until) continue;
    const odds = clamp(landingOdds(g, p.id) - (S.contactLoss ?? 0.004) * v.lost, 0.05, 0.97);
    const ok = roll(g, 'landing', p.id, sp.voyages) < odds;
    sp.voyage = null;
    if (ok) {
      sp.landed = true;
      notifyAll(g, p.id, 'msg.space.landed', { f: fac }, 'good');
      if (S.goal === 'moon') finish(g, p.id);
    } else {
      sp.aborts++;
      notifyAll(g, p.id, 'msg.space.abort', { f: fac, lost: Math.round(v.lost) }, 'warn');
    }
  }
}

// Quem chegou primeiro à meta, entre os vivos (core/systems.js, updateVictory); empate no mesmo instante vai para
// quem lançou menos vezes e depois para o primeiro da lista.
export function spaceWinner(g, alive) {
  const done = alive.filter((pid) => { const sp = spaceOf(g, pid); return sp && sp.done; });
  if (!done.length) return null;
  const sp = (pid) => spaceOf(g, pid);
  done.sort((a, b) => sp(a).doneTick - sp(b).doneTick || sp(a).launches - sp(b).launches || a - b);
  return done[0];
}

// O resumo para a barra e o painel (só leitura): a meta, onde o jogador está e o rival mais adiantado.
export function spaceProgress(g, pid) {
  const S = spaceDef(g), sp = spaceOf(g, pid);
  if (!S || !sp) return null;
  const out = { goal: S.goal, launches: sp.launches, fails: sp.fails, done: sp.done, link: sp.link, linkOn: sp.linkOn, linkGoal: S.link ? S.link.seconds : 0, landed: sp.landed, aborts: sp.aborts };
  if (sp.voyage) out.voyage = { left: Math.max(0, Math.ceil((sp.voyage.until - g.s.tick) / 10)), lost: Math.round(sp.voyage.lost), contact: moonContact(g, pid) };
  return out;
}

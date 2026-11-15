// Diplomacia entre três ou mais cidades (rodada 36; Parte 5 de docs/MULTIJOGADOR.md; data/diplomacy.json, bloco many).
//
// Cada par de cidades está em guerra ('war'), em paz ('peace') ou aliado ('alliance'): g.s.relations.pairs['a:b'], com
// a < b. core/teams.js consulta o par: aliado é só a aliança e hostil só a guerra; na paz, ninguém ataca nem vê pelo outro.
// Sem g.s.relations (a partida de duas cidades, as campanhas ou a partida livre com as equipes fixas de antes), nada aqui
// vale, e as equipes decidem como sempre.
//
// A paz e a aliança se propõem por emissário, que leva o tempo da distância entre as duas cidades (core/diplomacy.js,
// messengerDelay), e esperam resposta; a guerra se declara e a aliança se desfaz também por emissário, sem resposta.
// Aliadas, as duas cidades trocam embaixadas: a construção 'embassy' do hóspede, na cidade do anfitrião (e.host). Por ela
// o hóspede vê o que o anfitrião vê (core/systems.js, updateFog) e manda caravanas do Mercado até ela (core/trade.js, rota
// embassy). Atacar a embaixada do aliado na própria cidade é traição (betray): guerra na hora, o fim da visão e do
// comércio entre as duas e a desconfiança de todas as cidades da IA por betrayal.distrust segundos. A aliança desfeita
// por emissário leva as embaixadas embora, sem desconfiança.
//
// Nada aqui usa texto: as chaves ficam em data/locales.

import { emit, addEntity, makeBuilding, removeEntity } from './state.js';
import { messengerDelay, militaryPower, homeOf } from './diplomacy.js';
import { framedOffsets, roomFor } from './eras.js';
import { realPlayers, teamOf } from './teams.js';

export const MANY_KINDS = ['peace', 'alliance', 'war', 'leave'];
const EMBASSY_MIN = 5;   // tiles do meio do centro da cidade até a embaixada, no mínimo

export function relationsOn(g) { return !!(g && g.s && g.s.relations); }
const pairKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
const facKey = (g, pid) => g.data.factions[g.s.players[pid].faction].nameKey;
const def = (g) => (g.data.diplomacy && g.data.diplomacy.many) || null;

// O estado do par: 'war', 'peace' ou 'alliance'; a própria cidade é aliada de si mesma.
export function relation(g, a, b) {
  if (a === b) return 'alliance';
  const R = g.s.relations, p = R ? R.pairs[pairKey(a, b)] : null;
  return p ? p.state : 'war';
}

// Desde quando o par está no estado de agora (tick); 0 no estado do começo da partida.
export function relationSince(g, a, b) {
  const R = g.s.relations, p = R ? R.pairs[pairKey(a, b)] : null;
  return p ? p.since || 0 : 0;
}

// Uma guerra declarada há menos de FRESH segundos não acaba por acordo: a IA recusa a paz, e não declara guerra a quem
// fez a paz com ela há menos que isso. Sem isso, a mesma dupla trocava guerra e paz a cada minuto (medido).
export const FRESH = 120;

// Opção do cartão (opts.diplomacy): 'free' liga a diplomacia entre várias cidades, só com três ou mais.
export function relationsOption(opts, nPlayers) {
  return !!opts && opts.diplomacy === 'free' && nPlayers >= 3;
}

// Começo (chamado por createGame): todos em guerra, ou as equipes aliadas, com as embaixadas trocadas no mesmo lugar em
// relação a cada cidade.
export function setupRelations(g) {
  const R = g.s.relations = { pairs: {}, proposals: [], nextId: 1, cooldown: {}, distrust: {}, betrayals: {} };
  const ids = realPlayers(g), links = [];
  for (const a of ids) for (const b of ids) {
    if (a >= b) continue;
    const team = !!g.s.players[a].team && teamOf(g, a) === teamOf(g, b);
    R.pairs[pairKey(a, b)] = { state: team ? 'alliance' : 'war', since: 0 };
    if (team) links.push({ guest: a, host: b }, { guest: b, host: a });
  }
  if (links.length) placeEmbassies(g, links);
}

// Uma cidade tem no máximo, como aliadas, metade das outras cidades em jogo, arredondada para baixo: com quatro, uma
// aliada; com seis, duas; com dez, quatro. Sem isso, três IAs se aliavam contra a quarta e venciam juntas aos 10 min
// (medido). As equipes do começo valem como estão: a regra só barra alianças novas.
export function blocAllowed(g, pid) {
  const alive = realPlayers(g).filter((q) => !g.s.players[q].defeated).length;
  return alliesNow(g, pid).length < Math.floor((alive - 1) / 2);
}

// Cidades em guerra com pid, ainda na partida.
export function warsOf(g, pid) {
  return realPlayers(g).filter((q) => q !== pid && !g.s.players[q].defeated && relation(g, pid, q) === 'war');
}

export function alliesNow(g, pid) {
  return realPlayers(g).filter((q) => q !== pid && !g.s.players[q].defeated && relation(g, pid, q) === 'alliance');
}

// A embaixada de guest na cidade de host, se houver.
export function embassyOf(g, guest, host) {
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'embassy' && e.owner === guest && e.host === host && !e.dead) return e;
  return null;
}

// O quadro da cidade (para fora, do meio do mapa até o centro dela) e os pontos em volta, como em core/eras.js.
function frameOf(g, host) {
  const m = g.s.map, home = homeOf(g, host);
  if (!home) return null;
  const c = { x: home.x + Math.floor(home.size / 2), y: home.y + Math.floor(home.size / 2) };
  const mid = m.rim ? { x: m.rim.x, y: m.rim.y } : { x: (m.w - 1) / 2, y: (m.h - 1) / 2 };
  const ux = c.x - mid.x, uy = c.y - mid.y, l = Math.hypot(ux, uy) || 1;
  return { host, c, spots: framedOffsets(ux / l, uy / l, 18) };
}

// Uma embaixada por ligação { guest, host }. A k-ésima embaixada de cada anfitrião fica no mesmo ponto do quadro de todos
// os que a recebem agora, quando ele serve a todos; senão, no primeiro que serve à cidade.
export function placeEmbassies(g, links) {
  const d = g.data.buildings.embassy, out = [];
  if (!d) return out;
  const m = g.s.map, half = (d.size - 1) / 2, byHost = new Map();
  for (const L of links) {
    if (embassyOf(g, L.guest, L.host)) continue;
    if (!byHost.has(L.host)) byHost.set(L.host, []);
    byHost.get(L.host).push(L.guest);
  }
  const frames = [...byHost.keys()].sort((a, b) => a - b).map((h) => frameOf(g, h)).filter(Boolean);
  const rounds = Math.max(0, ...[...byHost.values()].map((l) => l.length));
  for (let r = 0; r < rounds; r++) {
    const fr = frames.filter((f) => byHost.get(f.host).length > r);
    if (!fr.length) continue;
    const at = (f, k) => ({ x: Math.round(f.c.x + f.spots[k].dx - half), y: Math.round(f.c.y + f.spots[k].dy - half) });
    const fits = (f, k) => { if (Math.hypot(f.spots[k].dx, f.spots[k].dy) < EMBASSY_MIN + half) return false; const s = at(f, k); return roomFor(m, s.x, s.y, d.size, false); };
    const count = fr[0].spots.length;
    let common = -1;
    for (let k = 0; k < count && common < 0; k++) if (fr.every((f) => fits(f, k))) common = k;
    for (const f of fr) {
      let k = common;
      if (k < 0) for (let j = 0; j < count && k < 0; j++) if (fits(f, j)) k = j;
      if (k < 0) continue;
      const s = at(f, k), e = addEntity(g, makeBuilding(g, 'embassy', byHost.get(f.host)[r], s.x, s.y, true));
      e.host = f.host;
      out.push(e);
    }
  }
  return out;
}

// As duas embaixadas do par voltam para casa (aliança desfeita por emissário).
function withdrawEmbassies(g, a, b) {
  for (const e of [...g.s.entities.values()]) {
    if (e.kind === 'building' && e.type === 'embassy' && ((e.owner === a && e.host === b) || (e.owner === b && e.host === a))) removeEntity(g, e);
  }
}

// Ordens de ataque entre as duas cidades acabam (paz ou aliança).
function stopAttacks(g, a, b) {
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !e.order || e.order.type !== 'attack' || (e.owner !== a && e.owner !== b)) continue;
    const t = g.s.entities.get(e.order.target), other = e.owner === a ? b : a;
    if (t && t.owner === other) { e.order = null; e.path = null; e.pathKey = null; }
  }
}

// Rotas do Mercado até a embaixada no aliado acabam (core/trade.js; a caravana em viagem volta com o que levava).
function closeAllyRoutes(g, a, b) {
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'building' || !e.route) continue;
    if ((e.owner === a && e.route === 'embassy:' + b) || (e.owner === b && e.route === 'embassy:' + a)) e.route = null;
  }
}

// Muda o par. cause: 'agreed' (proposta aceita), 'declared' (guerra declarada), 'left' (aliança desfeita) ou 'betrayal'.
export function setRelation(g, a, b, state, cause) {
  const R = g.s.relations, k = pairKey(a, b), prev = (R.pairs[k] || {}).state || 'war';
  if (prev === state) return;
  R.pairs[k] = { state, since: g.s.tick };
  if (state !== 'war') stopAttacks(g, a, b);
  if (prev === 'alliance') {
    closeAllyRoutes(g, a, b);
    if (cause !== 'betrayal') withdrawEmbassies(g, a, b);
  }
  if (state === 'alliance') placeEmbassies(g, [{ guest: a, host: b }, { guest: b, host: a }]);
  emit(g, { type: 'relation', a, b, state, prev, cause });
  const key = cause === 'betrayal' ? 'msg.rel.betrayal' : cause === 'left' ? 'msg.rel.left' : 'msg.rel.' + state;
  // As duas cidades do par recebem o aviso com destaque; as outras, como notícia (info), sem repetir para as duas.
  const params = { a: facKey(g, a), b: facKey(g, b) };
  for (const p of [a, b]) emit(g, { type: 'notify', player: p, key, params, level: state === 'war' ? 'warn' : 'good' });
  emit(g, { type: 'notify', player: 0, forAll: true, except: [a, b], key, params, level: 'info' });
}

// ---------------------------------------------------------------- propostas e declarações

export function incomingMany(g, pid) {
  return (g.s.relations ? g.s.relations.proposals : []).filter((p) => p.to === pid && p.status === 'pending');
}

export function outgoingMany(g, pid) {
  return (g.s.relations ? g.s.relations.proposals : []).filter((p) => p.from === pid && (p.status === 'travelling' || p.status === 'pending'));
}

const cdKey = (from, to, kind) => from + ':' + to + ':' + kind;

// Pode propor (ou declarar)? Motivos traduzíveis, como em core/diplomacy.js.
export function manyProposalStatus(g, from, to, kind) {
  const R = g.s.relations, D = def(g);
  if (!R || !D || !D.kinds[kind]) return { ok: false, reasons: [{ key: 'why.badProposal' }] };
  const target = g.s.players[to];
  if (!target || target.neutral || target.defeated || to === from || !g.s.players[from] || g.s.players[from].defeated) return { ok: false, reasons: [{ key: 'why.dipNoRival' }] };
  const st = relation(g, from, to), reasons = [];
  if (kind === 'peace' && st !== 'war') reasons.push({ key: 'why.relNotWar' });
  if (kind === 'alliance' && st !== 'peace') reasons.push({ key: st === 'war' ? 'why.relNeedPeace' : 'why.relAllied' });
  if (kind === 'war' && st !== 'peace') reasons.push({ key: st === 'war' ? 'why.relAtWar' : 'why.relLeaveFirst' });
  if (kind === 'leave' && st !== 'alliance') reasons.push({ key: 'why.relNotAllied' });
  if (R.proposals.some((q) => q.from === from && q.to === to && (q.status === 'travelling' || q.status === 'pending'))) reasons.push({ key: 'why.dipPending' });
  const cd = R.cooldown[cdKey(from, to, kind)] || 0;
  if (cd > g.s.tick) reasons.push({ key: 'why.dipCooldown', params: { s: Math.ceil((cd - g.s.tick) / 10) } });
  return { ok: reasons.length === 0, reasons };
}

// Manda o emissário. Devolve a proposta e os segundos da viagem.
export function proposeMany(g, from, to, kind) {
  const R = g.s.relations, delay = messengerDelay(g, from, to);
  const p = { id: R.nextId++, kind, from, to, sent: g.s.tick, arrive: g.s.tick + delay * 10, expires: 0, status: 'travelling' };
  R.proposals.push(p);
  emit(g, { type: 'notify', player: from, key: 'msg.rel.sent', params: { f: facKey(g, to), kind: def(g).kinds[kind].nameKey, s: delay }, level: 'info' });
  return { p, delay };
}

// Resposta de quem recebe a paz ou a aliança. A proposta que o estado do par já não comporta vira recusa.
export function answerMany(g, pid, id, accept, why = null) {
  const R = g.s.relations, D = def(g), p = R ? R.proposals.find((x) => x.id === id) : null;
  if (!p || p.to !== pid || p.status !== 'pending') return false;
  const st = relation(g, p.from, p.to);
  const valid = (p.kind === 'peace' && st === 'war') || (p.kind === 'alliance' && st === 'peace');
  p.answered = g.s.tick;
  const kind = D.kinds[p.kind].nameKey;
  if (!accept || !valid) {
    p.status = 'refused';
    R.cooldown[cdKey(p.from, p.to, p.kind)] = g.s.tick + D.answerCooldown * 10;
    emit(g, { type: 'notify', player: p.from, key: why ? 'msg.proposalRefusedWhy' : 'msg.proposalRefused', params: { f: facKey(g, p.to), kind, why }, level: 'warn' });
    return true;
  }
  p.status = 'accepted';
  emit(g, { type: 'notify', player: p.from, key: 'msg.proposalAccepted', params: { f: facKey(g, p.to), kind }, level: 'good' });
  setRelation(g, p.from, p.to, p.kind === 'peace' ? 'peace' : 'alliance', 'agreed');
  return true;
}

// A força dos exércitos decide, como em core/diplomacy.js (predictAnswer): a mesma regra responde pela IA e aparece na
// interface como resposta provável. tol > 1 aceita mais (fácil), tol < 1 aceita menos (difícil).
export function predictMany(g, pid, pr, tol = 1) {
  const s = g.s, R = s.relations, other = pr.from;
  const yes = (key, params) => ({ accept: true, reasons: [{ key, params }] });
  const no = (key, params) => ({ accept: false, reasons: [{ key, params }] });
  if ((R.distrust[other] || 0) > s.tick) return no('dip.m.r.traitor', { s: Math.ceil((R.distrust[other] - s.tick) / 10) });
  const own = militaryPower(g, pid), theirs = militaryPower(g, other);
  const foes = warsOf(g, pid).filter((q) => q !== other);
  if (pr.kind === 'peace') {
    // Não abandona a aliada que está em guerra com quem propõe, a menos que esteja em perigo.
    if (alliesNow(g, pid).some((q) => relation(g, q, other) === 'war') && own >= 0.6 * tol * theirs) return no('dip.m.r.allyAtWar');
    const since = relationSince(g, pid, other);
    if (since > 0 && s.tick - since < FRESH * 10) return no('dip.m.r.freshWar');
    if (own === 0 || own < 1.2 * tol * theirs) return yes('dip.a.weaker');
    if (foes.length) {   // já em guerra com outra cidade: a paz deste lado tira uma frente
      const main = foes.reduce((a, q) => (militaryPower(g, q) > militaryPower(g, a) ? q : a), foes[0]);
      return yes('dip.m.a.otherFront', { f: facKey(g, main) });
    }
    return no('dip.r.stronger');
  }
  if (pr.kind === 'alliance') {
    if (!blocAllowed(g, pid) || !blocAllowed(g, other)) return no('dip.m.r.bigBloc');
    if (theirs < 0.25 * own / tol) return no('dip.m.r.tooWeak');
    const common = foes.find((q) => relation(g, other, q) === 'war');
    if (common) return yes('dip.m.a.commonEnemy', { f: facKey(g, common) });
    const threat = foes.reduce((a, q) => Math.max(a, militaryPower(g, q)), 0);
    if (threat > 1.1 * own / tol) return yes('dip.m.a.threat');
    return no('dip.m.r.noNeed');
  }
  return no('dip.r.stronger');
}

// ---------------------------------------------------------------- traição

export function betrayStatus(g, pid, e) {
  if (!g.s.relations || !e || e.kind !== 'building' || e.type !== 'embassy' || e.dead) return { ok: false, reasons: [{ key: 'why.relNoEmbassy' }] };
  if (e.host !== pid || e.owner === pid) return { ok: false, reasons: [{ key: 'why.relNotYourCity' }] };
  if (relation(g, pid, e.owner) !== 'alliance') return { ok: false, reasons: [{ key: 'why.relNotAllied' }] };
  return { ok: true, reasons: [] };
}

// Atacar a embaixada do aliado na própria cidade: guerra na hora, sem aviso; a embaixada de quem traiu na cidade traída
// some, e a visão e o comércio pelas embaixadas acabam;
// todas as cidades da IA desconfiam de quem traiu por betrayal.distrust segundos.
export function betray(g, pid, e) {
  const R = g.s.relations, D = def(g), victim = e.owner, p = g.s.players[pid];
  R.distrust[pid] = g.s.tick + D.betrayal.distrust * 10;
  R.betrayals[pid] = (R.betrayals[pid] || 0) + 1;
  p.stats.betrayals = (p.stats.betrayals || 0) + 1;
  for (const q of R.proposals) if ((q.from === pid || q.to === pid) && (q.from === victim || q.to === victim) && (q.status === 'travelling' || q.status === 'pending')) q.status = 'expired';
  // Os enviados de quem traiu são expulsos da cidade traída: sem a embaixada dele lá, ele não vê mais nada por ela.
  for (const x of [...g.s.entities.values()]) if (x.kind === 'building' && x.type === 'embassy' && x.owner === pid && x.host === victim) removeEntity(g, x);
  setRelation(g, pid, victim, 'war', 'betrayal');
  emit(g, { type: 'betrayal', player: pid, victim, embassy: e.id });
}

// ---------------------------------------------------------------- a cada segundo

// Emissários chegam (a declaração vale na chegada; a proposta passa a esperar resposta), propostas caducam e as
// embaixadas na cidade de quem caiu somem.
export function updateRelations(g) {
  const s = g.s, R = s.relations, D = def(g);
  if (!R || !D || s.winner) return;
  for (const p of R.proposals) {
    if (p.status === 'travelling' && s.tick >= p.arrive) {
      if (s.players[p.to].defeated || s.players[p.from].defeated) { p.status = 'expired'; continue; }
      const st = relation(g, p.from, p.to);
      if (p.kind === 'war' || p.kind === 'leave') {
        p.status = 'delivered';
        if (p.kind === 'war' && st === 'peace') setRelation(g, p.from, p.to, 'war', 'declared');
        if (p.kind === 'leave' && st === 'alliance') setRelation(g, p.from, p.to, 'peace', 'left');
        continue;
      }
      p.status = 'pending';
      p.expires = s.tick + D.expiry * 10;
      emit(g, { type: 'relProposal', player: p.to, from: p.from, id: p.id, kind: p.kind });
      emit(g, { type: 'notify', player: p.to, key: 'msg.rel.in', params: { f: facKey(g, p.from), kind: D.kinds[p.kind].nameKey }, level: 'warn', open: 'diplomacy' });
    } else if (p.status === 'pending' && s.tick >= p.expires) {
      p.status = 'expired';
      R.cooldown[cdKey(p.from, p.to, p.kind)] = s.tick + D.answerCooldown * 10;
      emit(g, { type: 'notify', player: p.from, key: 'msg.proposalExpired', params: { kind: D.kinds[p.kind].nameKey }, level: 'warn' });
    }
  }
  if (R.proposals.length > 40) {
    const live = R.proposals.filter((p) => p.status === 'travelling' || p.status === 'pending');
    R.proposals = live.concat(R.proposals.filter((p) => p.status !== 'travelling' && p.status !== 'pending').slice(-20));
  }
  for (const e of [...s.entities.values()]) {
    if (e.kind === 'building' && e.type === 'embassy' && e.host && (!s.players[e.host] || s.players[e.host].defeated)) removeEntity(g, e);
  }
}

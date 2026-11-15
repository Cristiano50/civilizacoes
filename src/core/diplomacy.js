// Diplomacia: trégua, tributo em cevada (parcelas, dívida e juros) e fronteira jurada —
// o reconhecimento de Gu'edena por um prazo, terceira forma de vitória (DESIGN.md §4).
//
// Propostas viajam com um emissário (segundos pela distância entre as duas cidades),
// esperam resposta por um prazo e caducam. Juramentos valem até o prazo; rompê-los
// custa compensação ao rival e a desconfiança dele. As regras com que a IA responde
// (predictAnswer) são as mesmas que a interface mostra como "resposta provável".
//
// Simplificação documentada: a avaliação usa a força real dos dois exércitos (como se
// os emissários a conhecessem), não a estimativa pela neblina que a IA usa nas ondas.

import { emit, center } from './state.js';
import { unitStat } from './rules.js';

export const KINDS = ['truce', 'demand', 'offer', 'treaty'];

// Diplomacia só entre duas cidades (rodada 30): com quatro jogadores, nem propostas nem juramentos.
export function diplomacyOn(g) {
  let n = 0;
  for (let pid = 1; pid < g.s.players.length; pid++) if (g.s.players[pid] && !g.s.players[pid].neutral) n++;
  return n === 2;
}

export function rivalOf(g, pid) {
  for (let i = 1; i < g.s.players.length; i++) if (i !== pid && !g.s.players[i].defeated) return i;
  return 0;
}

export function inTruce(g) {
  const d = g.s.diplomacy;
  return !!d && d.truceUntil > g.s.tick;
}

export function truceLeft(g) {
  const d = g.s.diplomacy;
  return d ? Math.max(0, (d.truceUntil - g.s.tick) / 10) : 0;
}

// Força aproximada de uma unidade (ataque × vida, com armadura); lanceiro sem bronze = 1.
export function unitPower(g, u) {
  const armor = unitStat(g, u.owner, u.type, 'armor');
  return unitStat(g, u.owner, u.type, 'attack') * g.data.units[u.type].hp * (1 + 0.15 * armor) / 483;
}

export function militaryPower(g, pid) {
  let sum = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'unit' && e.owner === pid && !['civilian', 'boat', 'caravan', 'train', 'siege'].includes(g.data.units[e.type].class)) sum += unitPower(g, e);
  }
  return sum;
}

export function homeOf(g, pid) {
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.type === 'center' && e.owner === pid) return e;
  return null;
}

function soldiersNear(g, pid, b, radius) {
  const c = center(b);
  let n = 0;
  for (const e of g.s.entities.values()) {
    if (e.kind === 'unit' && e.owner === pid && !['civilian', 'boat', 'caravan', 'train', 'siege'].includes(g.data.units[e.type].class) && Math.hypot(e.x - c.x, e.y - c.y) <= radius) n++;
  }
  return n;
}

function facKey(g, pid) {
  return g.data.factions[g.s.players[pid].faction].nameKey;
}

// Segundos até a proposta chegar: base + distância entre as duas cidades × perTile.
export function messengerDelay(g, from, to) {
  const md = g.data.diplomacy.messenger;
  const a = homeOf(g, from), b = homeOf(g, to);
  const dist = a && b ? Math.hypot(center(a).x - center(b).x, center(a).y - center(b).y) : 40;
  return Math.round(md.base + md.perTile * dist);
}

export function termsFor(g, kind, from) {
  const d = g.data.diplomacy;
  if (kind === 'truce') return { term: d.truce.term };
  if (kind === 'demand') return { term: d.tribute.term, amount: d.tribute.amount, every: d.tribute.every, payer: 'to' };
  if (kind === 'offer') return { term: d.tribute.term, amount: d.tribute.amount, every: d.tribute.every, payer: 'from' };
  if (kind === 'treaty') return { term: d.treaty.term, owner: from };
  return null;
}

export function outgoing(g, pid) {
  return (g.s.diplomacy ? g.s.diplomacy.proposals : []).filter((p) => p.from === pid && (p.status === 'travelling' || p.status === 'pending'));
}

export function incoming(g, pid) {
  return (g.s.diplomacy ? g.s.diplomacy.proposals : []).filter((p) => p.to === pid && p.status === 'pending');
}

// Pode propor? Motivos traduzíveis, como buildingStatus e decreeStatus.
export function proposalStatus(g, pid, kind) {
  const d = g.s.diplomacy, data = g.data.diplomacy;
  if (!d || !data || !data.kinds[kind]) return { ok: false, reasons: [{ key: 'why.badProposal' }] };
  if (!diplomacyOn(g)) return { ok: false, reasons: [{ key: 'why.dipFour' }] };   // quatro jogadores (rodada 30)
  const to = rivalOf(g, pid);
  if (!to || g.s.mode === 'tutorial') return { ok: false, reasons: [{ key: 'why.dipNoRival' }] };
  const reasons = [];
  if (outgoing(g, pid).length) reasons.push({ key: 'why.dipPending' });
  const cd = d.cooldown[pid + ':' + kind] || 0;
  if (cd > g.s.tick) reasons.push({ key: 'why.dipCooldown', params: { s: Math.ceil((cd - g.s.tick) / 10) } });
  if (kind === 'truce' && inTruce(g)) reasons.push({ key: 'why.dipTruceActive' });
  if ((kind === 'demand' || kind === 'offer') && d.tribute) reasons.push({ key: 'why.dipTributeActive' });
  if (kind === 'treaty') {
    if (d.treaty) reasons.push({ key: 'why.dipTreatyActive' });
    if (!g.s.guedena || g.s.guedena.owner !== pid) reasons.push({ key: 'why.dipNotOwner' });
  }
  return { ok: reasons.length === 0, reasons, to };
}

// Resposta de quem recebe (pid) a uma proposta, pelas regras declaradas. tol > 1 aceita
// mais (fácil), tol < 1 aceita menos (difícil). O motivo é dito ao proponente.
export function predictAnswer(g, pid, p, tol = 1) {
  const s = g.s, d = s.diplomacy;
  const other = p.from;
  const yes = (key, params) => ({ accept: true, reasons: [{ key, params }] });
  const no = (key, params) => ({ accept: false, reasons: [{ key, params }] });
  if ((d.distrust[other] || 0) > s.tick) return no('dip.r.distrust', { s: Math.ceil((d.distrust[other] - s.tick) / 10) });
  if ((d.debts[other] || 0) > 0) return no('dip.r.debt', { n: Math.round(d.debts[other]) });
  const me = s.players[pid];
  const own = militaryPower(g, pid), theirs = militaryPower(g, other);
  const home = homeOf(g, pid);
  const threatened = !!home && soldiersNear(g, other, home, 12) >= 3;
  switch (p.kind) {
    case 'truce':
      // A cidade com fome aceita a paz, salvo em clara vantagem militar (medido com as
      // estações: o difícil, faminto no verão, aceitava a trégua do rival sem exército e
      // perdia a janela da primeira onda).
      if (me.hungry && !(own > 0 && own >= 1.5 * theirs / tol)) return yes('dip.a.hungry');
      if (threatened) return yes('dip.a.threatened');
      if (own === 0 || own < 1.2 * tol * theirs) return yes('dip.a.weaker');
      return no('dip.r.stronger');
    case 'demand':
      if (me.resources.food < p.terms.amount) return no('dip.r.noFood');
      if (threatened) return yes('dip.a.threatened');
      if (own < 0.6 * tol * theirs) return yes('dip.a.weaker');
      return no('dip.r.notWeak');
    case 'offer':
      if (own > 0 && own >= 2.0 * theirs) return no('dip.r.prefersWar');
      return yes('dip.a.gain');
    case 'treaty': {
      const gd = s.guedena;
      if (!gd || gd.owner !== other) return no('dip.r.notOwner');
      if (own < 0.67 * tol * theirs) return yes('dip.a.dominated');
      return no('dip.r.notDominated');
    }
    default: return no('dip.r.stronger');
  }
}

// Trégua até o tick dado: ordens de ataque entre as duas cidades são canceladas.
export function startTruce(g, until) {
  const s = g.s, d = s.diplomacy;
  d.truceUntil = Math.max(d.truceUntil, until);
  for (const e of s.entities.values()) {
    if (e.kind !== 'unit' || !e.order || e.order.type !== 'attack') continue;
    const t = s.entities.get(e.order.target);
    if (t && t.owner && t.owner !== e.owner) { e.order = null; e.path = null; e.pathKey = null; }
  }
  emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.truceStarted', params: { s: Math.round((until - s.tick) / 10) }, level: 'good' });
}

export function resolveProposal(g, p, accept, why) {
  const s = g.s, d = s.diplomacy, data = g.data.diplomacy;
  p.status = accept ? 'accepted' : 'refused';
  p.answered = s.tick;
  const kind = data.kinds[p.kind].nameKey;
  if (!accept) {
    d.cooldown[p.from + ':' + p.kind] = s.tick + data.answerCooldown * 10;
    emit(g, { type: 'notify', player: p.from, key: why ? 'msg.proposalRefusedWhy' : 'msg.proposalRefused', params: { f: facKey(g, p.to), kind, why }, level: 'warn' });
    return;
  }
  emit(g, { type: 'notify', player: p.from, key: 'msg.proposalAccepted', params: { f: facKey(g, p.to), kind }, level: 'good' });
  const until = s.tick + p.terms.term * 10;
  if (p.kind === 'truce') {
    d.truces++;
    startTruce(g, until);
  } else if (p.kind === 'demand' || p.kind === 'offer') {
    const payer = p.terms.payer === 'from' ? p.from : p.to;
    const receiver = payer === p.from ? p.to : p.from;
    d.tribute = { payer, receiver, amount: p.terms.amount, every: p.terms.every, until, next: s.tick + p.terms.every * 10, debt: 0 };
    emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.tributeStarted', params: { payer: facKey(g, payer), receiver: facKey(g, receiver), n: p.terms.amount, every: p.terms.every, s: p.terms.term }, level: 'info' });
    startTruce(g, until);
  } else if (p.kind === 'treaty') {
    d.treaty = { owner: p.terms.owner, since: s.tick, until };
    d.sworn[p.terms.owner] = (d.sworn[p.terms.owner] || 0) + 1;
    emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.treatySworn', params: { f: facKey(g, p.terms.owner), s: p.terms.term }, level: 'good' });
    emit(g, { type: 'treatySworn', player: p.terms.owner });
    startTruce(g, until);
  }
}

// Romper o juramento em vigor: compensação ao rival (até o limite, se houver alimento),
// desconfiança da IA por um prazo e registro na partida. Tributo em curso termina (a
// dívida que havia fica por pagar); a fronteira jurada é anulada.
export function breakOath(g, pid) {
  const s = g.s, d = s.diplomacy, data = g.data.diplomacy;
  if (!inTruce(g)) return { ok: false, key: 'why.noTruce' };
  const other = rivalOf(g, pid);
  d.truceUntil = s.tick;
  d.truceEnded = s.tick;
  d.treaty = null;
  if (d.tribute) {
    if (d.tribute.debt > 0) d.debts[d.tribute.payer] = (d.debts[d.tribute.payer] || 0) + d.tribute.debt;
    d.tribute = null;
  }
  const p = s.players[pid], o = other ? s.players[other] : null;
  const comp = Math.min(Math.floor(p.resources.food), data.breach.compensation);
  if (comp > 0 && o) { p.resources.food -= comp; o.resources.food += comp; }
  d.broken[pid] = (d.broken[pid] || 0) + 1;
  d.distrust[pid] = s.tick + data.breach.distrust * 10;
  p.stats.oathsBroken = (p.stats.oathsBroken || 0) + 1;
  emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.oathBroken', params: { f: facKey(g, pid), n: comp }, level: 'warn' });
  emit(g, { type: 'oathBroken', player: pid });
  return { ok: true };
}

export function payDebt(g, pid) {
  const s = g.s, d = s.diplomacy;
  const debt = Math.round(d.debts[pid] || 0);
  if (debt <= 0) return { ok: false, key: 'why.noDebt' };
  const p = s.players[pid], other = rivalOf(g, pid);
  const paid = Math.min(Math.floor(p.resources.food), debt);
  if (paid <= 0) return { ok: false, key: 'why.needRes', params: { missing: { food: debt } } };
  p.resources.food -= paid;
  if (other) { s.players[other].resources.food += paid; s.players[other].stats.tributeReceived = (s.players[other].stats.tributeReceived || 0) + paid; }
  p.stats.tributePaid = (p.stats.tributePaid || 0) + paid;
  d.debts[pid] = debt - paid;
  emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.debtPaid', params: { f: facKey(g, pid), n: paid, left: debt - paid }, level: 'info' });
  return { ok: true };
}

// A cada segundo: emissários chegam, propostas caducam, parcelas de tributo são pagas (ou
// viram dívida com juros), tributo e trégua terminam, a fronteira jurada caduca se a
// planície muda de mãos. A vitória por tratado é decidida em systems.updateVictory.
export function updateDiplomacy(g) {
  const s = g.s, d = s.diplomacy, data = g.data.diplomacy;
  if (!d || !data || s.winner || !diplomacyOn(g)) return;
  for (const p of d.proposals) {
    const kind = data.kinds[p.kind].nameKey;
    if (p.status === 'travelling' && s.tick >= p.arrive) {
      p.status = 'pending';
      p.expires = s.tick + data.expiry * 10;
      emit(g, { type: 'proposal', player: p.to, from: p.from, id: p.id, kind: p.kind });
      emit(g, { type: 'notify', player: p.to, key: 'msg.proposalIn', params: { f: facKey(g, p.from), kind }, level: 'warn', open: 'diplomacy' });
    } else if (p.status === 'pending' && s.tick >= p.expires) {
      p.status = 'expired';
      d.cooldown[p.from + ':' + p.kind] = s.tick + data.answerCooldown * 10;
      emit(g, { type: 'notify', player: p.from, key: 'msg.proposalExpired', params: { kind }, level: 'warn' });
    }
  }
  if (d.proposals.length > 24) d.proposals = d.proposals.filter((p) => p.status === 'travelling' || p.status === 'pending').concat(d.proposals.filter((p) => p.status !== 'travelling' && p.status !== 'pending').slice(-12));

  const t = d.tribute;
  if (t) {
    if (s.tick >= t.next) {
      t.next += t.every * 10;
      const payer = s.players[t.payer], recv = s.players[t.receiver];
      if (t.debt > 0) t.debt = Math.round(t.debt * (1 + data.tribute.interest * t.every / 60));
      const want = t.amount + t.debt;
      const paid = Math.min(Math.floor(payer.resources.food), want);
      payer.resources.food -= paid;
      recv.resources.food += paid;
      payer.stats.tributePaid = (payer.stats.tributePaid || 0) + paid;
      recv.stats.tributeReceived = (recv.stats.tributeReceived || 0) + paid;
      t.debt = want - paid;
      if (paid > 0) {
        emit(g, { type: 'notify', player: t.payer, key: 'msg.tributePaid', params: { n: paid }, level: 'info', quiet: true });
        emit(g, { type: 'notify', player: t.receiver, key: 'msg.tributeReceived', params: { n: paid }, level: 'good', quiet: true });
      }
      if (t.debt > 0) emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.tributeDebt', params: { f: facKey(g, t.payer), n: t.debt }, level: 'warn' });
    }
    if (s.tick >= t.until) {
      if (t.debt > 0) d.debts[t.payer] = (d.debts[t.payer] || 0) + t.debt;
      emit(g, { type: 'notify', player: 0, forAll: true, key: t.debt > 0 ? 'msg.tributeEndedDebt' : 'msg.tributeEnded', params: { f: facKey(g, t.payer), n: t.debt }, level: 'info' });
      d.tribute = null;
    }
  }

  const tr = d.treaty;
  if (tr && (!s.guedena || s.guedena.owner !== tr.owner)) {
    d.treaty = null;
    emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.treatyLapsed', level: 'warn' });
  }

  if (d.truceUntil > 0 && s.tick >= d.truceUntil && d.truceEnded !== d.truceUntil) {
    d.truceEnded = d.truceUntil;
    emit(g, { type: 'notify', player: 0, forAll: true, key: 'msg.truceEnded', level: 'warn' });
  }
}

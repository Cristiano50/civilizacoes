// Capítulo 8 (rodada 50): o que a barra e o painel mostram da corrida dos chips (core/chips.js), só lendo o estado.
// A barra traz as encomendas entregues, as suas e as do rival, e a encomenda aberta com o que cada lado já entregou; o
// painel da Fábrica de chips traz o rendimento de cada nó disponível, se a sala limpa está parada, o último lote dela,
// o preço do chip quando um choque o mudou e a parcela de mercado; o do Reservatório diz quanto ele rende agora.
import { chipsDef, chipsProgress, chipYield, priceMult, waterMult, fabHeld, marketShare } from '../core/chips.js';
import { unitStatus } from '../core/rules.js';

function rivalOf(g, pid) {
  return g.s.players.slice(1).find((p) => p && !p.neutral && p.id !== pid) || null;
}

export function chipsLine(g, pid, t) {
  const S = chipsDef(g);
  if (!S || pid == null || !g.s.players[pid] || !g.s.players[pid].chips) return null;
  const me = chipsProgress(g, pid), rival = rivalOf(g, pid), rv = rival && rival.chips ? chipsProgress(g, rival.id) : null;
  let text = t('ui.chips.wins', { w: me.wins, goal: me.goal, r: rv ? rv.wins : 0 });
  if (me.open) {
    text += ' · ' + t('ui.chips.open', { n: me.open.need, node: me.open.node, mine: me.open.mine, r: rv && rv.open ? rv.open.mine : 0 });
    if (me.open.left != null) text += ' · ' + t('ui.chips.left', { s: me.open.left });
  } else if (me.next != null) text += ' · ' + t('ui.chips.next', { s: me.next });
  return text;
}

// Linhas do painel de seleção: a Fábrica de chips e o Reservatório do jogador.
export function chipsRows(g, e, pid, t) {
  const S = chipsDef(g);
  if (!S || e.kind !== 'building' || e.owner !== pid || !e.complete || !g.s.players[pid] || !g.s.players[pid].chips) return [];
  const rows = [], ch = g.s.players[pid].chips;
  if (e.type === 'fab') {
    for (const type of g.data.buildings.fab.trains || []) {
      if (!g.data.units[type] || unitStatus(g, pid, type).hidden) continue;
      rows.push(t('ui.chips.yield', { unit: g.data.units[type].nameKey, p: Math.round(chipYield(g, pid, type) * 100), lots: ch.byUnit[type] || 0 }));
    }
    const held = fabHeld(g, e);
    if (held === 'clean') rows.push(t('ui.chips.clean', { s: Math.max(1, Math.ceil((e.cleanUntil - g.s.tick) / 10)) }));
    else if (held === 'stop') rows.push(t('ui.chips.stop'));
    const last = e.lastLot;
    if (last && g.data.units[last.type]) rows.push(last.lost ? t('ui.chips.lastLost', { unit: g.data.units[last.type].nameKey })
      : t('ui.chips.lastOk', { unit: g.data.units[last.type].nameKey, good: last.good, dies: last.dies, income: last.income }));
    const pm = priceMult(g);
    if (Math.abs(pm - 1) > 1e-9) rows.push(t('ui.chips.price', { p: Math.round(pm * 100) }));
    rows.push(t('ui.chips.share', { p: Math.round(marketShare(g, pid) * 100) }));
  }
  if (e.type === 'reservoir') {
    const wm = waterMult(g, pid), per = ((g.data.buildings.reservoir.yields || {}).water || 0) * wm * 60;
    rows.push(t('ui.chips.water', { n: Math.round(per), p: Math.round(wm * 100) }));
  }
  return rows;
}

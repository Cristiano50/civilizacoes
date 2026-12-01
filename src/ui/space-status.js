// Capítulo 7 (rodada 49): o que a barra e o painel mostram da corrida espacial (core/space.js), só lendo o estado.
// A barra traz a meta da missão, a sua marca e a do rival; o painel da Base de lançamento traz a confiabilidade de
// cada carga disponível e o último lançamento; o da estação terrena diz se ela vê a Lua agora ou se um satélite
// seu cobre a estação.
import { spaceDef, spaceProgress, reliability, landingOdds, moonContact, footprints } from '../core/space.js';
import { unitStatus } from '../core/rules.js';
import { center } from '../core/state.js';

function rivalOf(g, pid) {
  return g.s.players.slice(1).find((p) => p && !p.neutral && p.id !== pid) || null;
}

export function spaceLine(g, pid, t) {
  const S = spaceDef(g);
  if (!S || pid == null || !g.s.players[pid] || !g.s.players[pid].space) return null;
  const me = spaceProgress(g, pid), rival = rivalOf(g, pid), rv = rival && rival.space ? spaceProgress(g, rival.id) : null;
  if (S.goal === 'link') return t('ui.space.link', { n: Math.floor(me.link), need: me.linkGoal, r: rv ? Math.floor(rv.link) : 0 });
  if (S.goal === 'moon') {
    let text = me.voyage ? t(me.voyage.contact ? 'ui.space.voyage' : 'ui.space.noContact', { s: me.voyage.left, lost: me.voyage.lost })
      : t('ui.space.moon', { v: g.s.players[pid].space.voyages, a: me.aborts, r: rv ? g.s.players[rival.id].space.voyages : 0 });
    if (rv && rv.voyage) text += ' · ' + t('ui.space.rivalVoyage', { f: g.data.factions[rival.faction].nameKey, s: rv.voyage.left });
    return text;
  }
  return t('ui.space.launches', { n: me.launches, fails: me.fails, r: rv ? rv.launches : 0, rf: rv ? rv.fails : 0 });
}

// Linhas do painel de seleção: a Base de lançamento e a estação terrena do jogador.
export function spaceRows(g, e, pid, t) {
  const S = spaceDef(g);
  if (!S || e.kind !== 'building' || e.owner !== pid || !e.complete || !g.s.players[pid].space) return [];
  const rows = [], def = g.data.buildings[e.type];
  if (e.type === 'launchSite') {
    for (const type of def.trains || []) {
      if (unitStatus(g, pid, type).hidden) continue;
      rows.push(t('ui.space.rel', { unit: g.data.units[type].nameKey, p: Math.round(reliability(g, pid, type) * 100) }));
    }
    if (S.goal === 'moon') rows.push(t('ui.space.landing', { p: Math.round(landingOdds(g, pid) * 100) }));
    const last = g.s.players[pid].space.last;
    if (last) rows.push(t(last.ok ? 'ui.space.lastOk' : 'ui.space.lastFail', { unit: g.data.units[last.type].nameKey, m: Math.floor(last.tick / 600), s: String(Math.floor(last.tick / 10) % 60).padStart(2, '0') }));
  }
  if (e.type === (S.station || 'radar')) {
    if (S.goal === 'moon') {
      const c = center(e), m = g.s.map, x = (g.s.tick / 10 % (S.day ?? 60)) / (S.day ?? 60) * m.w, half = m.w * (S.sees ?? 1 / 6), d = Math.abs(c.x - x);
      rows.push(t(Math.min(d, m.w - d) <= half ? 'ui.space.contact' : 'ui.space.noMoon'));
      if (g.s.players[pid].space.voyage) rows.push(t(moonContact(g, pid) ? 'ui.space.netOn' : 'ui.space.netOff'));
    } else {
      const c = center(e), over = footprints(g, pid).some((f) => Math.hypot(c.x - f.x, c.y - f.y) <= f.r);
      rows.push(t(over ? 'ui.space.sat' : 'ui.space.noSat'));
    }
  }
  return rows;
}

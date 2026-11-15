import { hostile } from '../core/teams.js';
// Leitura da partida para avisos da interface (rodada 26): aldeões ociosos e inimigos à vista. Só lê o
// estado; nada aqui muda a simulação.

// Trabalhadores do jogador sem ordem: o botão sobre o minimapa e a tecla do ponto passam por eles.
export function idleWorkers(g, pid) {
  const out = [];
  for (const e of g.s.entities.values()) {
    if (e.kind === 'unit' && e.owner === pid && e.type === 'worker' && !e.order && !e.aboard && !e.dead) out.push(e);
  }
  return out;
}

// Soldados inimigos visíveis a até `r` tiles das construções do jogador. Fora da guerra, nada: trégua
// jurada, cenário de paz, cidades independentes, barcos, caravanas e trens.
export function enemiesNear(g, pid, r = 14) {
  const me = g.s.players[pid], m = g.s.map;
  if (!me || !me.visible || (g.data.scenarios[g.s.scenarioId] || {}).peace) return [];
  const d = g.s.diplomacy;
  if (d && d.truceUntil > g.s.tick) return [];
  const mine = [];
  for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid) mine.push(e);
  if (!mine.length) return [];
  const out = [];
  for (const e of g.s.entities.values()) {
    if (e.kind !== 'unit' || !hostile(g, pid, e.owner) || e.abroad || e.aboard) continue;   // o aliado (rodada 30) não é inimigo à vista
    const p = g.s.players[e.owner];
    if (!p || p.neutral) continue;
    const cls = (g.data.units[e.type] || {}).class;
    if (!cls || ['civilian', 'boat', 'caravan', 'train'].includes(cls)) continue;
    if (!me.visible[Math.floor(e.y) * m.w + Math.floor(e.x)]) continue;
    if (mine.some((b) => Math.hypot(b.x + (b.size || 1) / 2 - e.x, b.y + (b.size || 1) / 2 - e.y) <= r)) out.push(e);
  }
  return out;
}

// Capítulo 7 (rodada 49): a corrida espacial no minimapa, só lendo o estado (core/space.js). A área que cada satélite
// do jogador cobre agora (o círculo do chão, desenhado no losango do minimapa), a linha entre as duas estações quando
// há transmissão e, na missão da Lua, a faixa do mapa em que a Lua está acima do horizonte.
import { spaceDef, footprints, linkNow, moonBand, stations } from '../core/space.js';

function ring(ctx, mini, x, y, r) {
  ctx.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = k / 24 * Math.PI * 2, p = mini.toMini(x + Math.cos(a) * r, y + Math.sin(a) * r);
    if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
  }
  ctx.closePath();
}

export function drawSpaceMinimap(ctx, mini, g, pid) {
  const S = spaceDef(g), p = pid != null && g.s.players[pid];
  if (!S || !p || !p.space) return;
  const m = g.s.map;
  ctx.save();
  if (S.goal === 'moon') {   // a faixa da Lua, que gira com a Terra; as bordas dão a volta no mapa
    const x = moonBand(g), half = m.w * (S.sees ?? 1 / 6);
    ctx.fillStyle = 'rgba(232,226,190,0.16)'; ctx.strokeStyle = 'rgba(240,232,190,0.55)'; ctx.lineWidth = 1;
    for (const off of [-m.w, 0, m.w]) {
      const a = Math.max(0, x - half + off), b = Math.min(m.w, x + half + off);
      if (b <= a) continue;
      const q = [mini.toMini(a, 0), mini.toMini(b, 0), mini.toMini(b, m.h), mini.toMini(a, m.h)];
      ctx.beginPath(); q.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y))); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  ctx.lineWidth = 1.2; ctx.setLineDash([3, 2]);
  for (const f of footprints(g, pid)) {
    ring(ctx, mini, f.x, f.y, f.r);
    ctx.fillStyle = 'rgba(150,200,255,0.10)'; ctx.fill();
    ctx.strokeStyle = 'rgba(170,215,255,0.85)'; ctx.stroke();
  }
  ctx.setLineDash([]);
  const st = stations(g, pid);
  if (st.length >= 2 && linkNow(g, pid)) {   // a transmissão: a linha entre as duas estações mais afastadas
    let a = st[0], b = st[1], d = -1;
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) { const k = Math.hypot(st[i].x - st[j].x, st[i].y - st[j].y); if (k > d) { d = k; a = st[i]; b = st[j]; } }
    const pa = mini.toMini(a.x, a.y), pb = mini.toMini(b.x, b.y);
    ctx.strokeStyle = '#ffe9a6'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }
  for (const c of st) {   // as estações do jogador, um anel claro
    const q = mini.toMini(c.x, c.y);
    ctx.strokeStyle = '#f6efd3'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(q.x, q.y, 3.2, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

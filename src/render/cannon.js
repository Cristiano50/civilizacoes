import {paintModern,modernRevision,paintCannonCrew} from './modern-art.js';
// Canhão raiado de campanha da era 6 (rodada 38; ficha "O canhão raiado de Armstrong"), desenhado por código nas 8
// direções: a carreta de madeira com duas rodas de raios, a conteira apoiada no chão atrás e o cano de ferro escuro,
// mais grosso na culatra, apontado para a frente. No tiro o conjunto recua e a boca solta um clarão; a bandeirinha da
// carreta leva a cor do dono. Nenhuma peça real é copiada. Só apresentação.

import { shade, marker, shadow } from './paint.js';

export const CANNON_BOX = { x0: -84, y0: -96, x1: 84, y1: 48 };
const SCALE = 1.75;   // do tamanho de um cavaleiro no mapa

export function cannonKey(o) {
  return `cannon:${modernRevision()}:${o.walkFrame||0}:${o.moving?1:0}:${o.servicing?1:0}:${o.serviceFrame||0}:${o.dmg?1:0}:${(o.dir | 0) & 7}:${o.recoil | 0}:${o.color || '-'}:${o.shape || '-'}:${o.dying ? 1 : 0}`;
}

const WOOD = '#6f4b2c', WOOD_D = '#4a3020', IRON = '#34383d', IRON_L = '#6d737b', TIRE = '#25282b';

// o: { dir (0 a 7), recoil (0 a 4: quadros desde o tiro), color, shape, dying }
export function paintCannon(ctx, o) {
  paintCannonCrew(ctx,o,true);
  if(paintModern(ctx,'cannon',o)){paintCannonCrew(ctx,o,false);return;}
  const th = ((o.dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const back = -(o.recoil || 0) * 0.8, tilt = o.dying ? 0.35 : 0;
  // f: para a frente (para onde o cano aponta); r: para a direita; u: para cima. A tela achata o chão pela metade.
  const P = (f, r, u = 0) => { f += back; const hx = f * ct - r * st, hy = f * st + r * ct; return { x: hx, y: hy * 0.5 - u - tilt * r * 2, d: hy }; };
  ctx.save();
  ctx.scale(SCALE, SCALE);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 2, 20, 8, 0.2);
  const wheel = (side) => {
    const R = 6.2, r = side * 7, c = P(0, r, R);
    const pts = [];
    for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; pts.push(P(Math.cos(a) * R, r, R + Math.sin(a) * R)); }
    ctx.fillStyle = 'rgba(40,28,18,0.28)'; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = WOOD_D; ctx.lineWidth = 1.1;
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.3; const q = P(Math.cos(a) * R * 0.92, r, R + Math.sin(a) * R * 0.92); ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
    ctx.strokeStyle = TIRE; ctx.lineWidth = 1.9; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = IRON_L; ctx.beginPath(); ctx.arc(c.x, c.y, 1.3, 0, Math.PI * 2); ctx.fill();
    return c.d;
  };
  const beam = (a, b, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  const carriage = () => {
    // A conteira: duas vigas da altura do eixo até o chão, atrás; o eixo atravessado entre as rodas.
    beam(P(0, -2.6, 6.2), P(-17, -1.2, 1.2), 2.6, WOOD);
    beam(P(0, 2.6, 6.2), P(-17, 1.2, 1.2), 2.6, shade(WOOD, 0.85));
    beam(P(-17, -1.6, 1.2), P(-17, 1.6, 1.2), 2.2, WOOD_D);
    beam(P(0, -7, 6.2), P(0, 7, 6.2), 2.0, IRON);
  };
  const barrel = () => {
    // O cano: da culatra, sobre o eixo, até a boca, mais fino; a faixa clara do reforço e a boca escura.
    const steps = [[-5, 2.9], [0, 2.7], [6, 2.2], [13, 1.9], [17, 1.8]];
    for (let k = 0; k < steps.length - 1; k++) {
      const [f0, w0] = steps[k], [f1] = steps[k + 1];
      beam(P(f0, 0, 9.5), P(f1, 0, 9.5 + (f1 - f0) * 0.05), w0 * 2, k === 0 ? shade(IRON, 0.9) : IRON);
    }
    beam(P(-4, 0, 10.6), P(15, 0, 11.4), 0.9, IRON_L);
    const m = P(17.2, 0, 10.4);
    ctx.fillStyle = '#121416'; ctx.beginPath(); ctx.arc(m.x, m.y, 1.4, 0, Math.PI * 2); ctx.fill();
    if ((o.recoil | 0) >= 3) {   // o clarão do tiro, no primeiro quadro depois do disparo
      ctx.fillStyle = 'rgba(255,222,140,0.9)'; ctx.beginPath(); ctx.arc(m.x + ct * 3, m.y + st * 1.5, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,230,0.95)'; ctx.beginPath(); ctx.arc(m.x + ct * 2, m.y + st, 1.7, 0, Math.PI * 2); ctx.fill();
    }
  };
  // A roda de trás (mais longe da câmera) primeiro; depois a carreta e o cano; por fim a roda da frente.
  const dl = P(0, -7, 6.2).d, dr = P(0, 7, 6.2).d;
  const far = dl < dr ? -1 : 1;
  wheel(far);
  carriage();
  barrel();
  wheel(-far);
  // A bandeirinha do dono na conteira.
  const pole = P(-15, 0, 1.2), top = P(-15, 0, 15);
  beam(pole, top, 0.8, WOOD_D);
  if (!o.dying) marker(ctx, top.x, top.y - 2, o.shape || 'square', o.color || '#8a7a55', 3.2);
  ctx.restore();
}


import {vehicleScale} from './proportions.js';
import {vehicleCondition} from './modern-continuity.js';
import {paintModern,modernRevision} from './modern-art.js';
// Era 7, da combustão (rodada 40; fichas "O carro blindado", "Os táxis do Marne" e "O petróleo da Pérsia"), desenhada
// por código: o carro blindado, com chapas de aço, quatro rodas e uma torre com metralhadora; o caminhão, com a cabine
// à frente e a carroceria coberta de lona; os dois nas 8 direções, com a bandeirinha do dono; e o poço de petróleo, uma
// torre de madeira sobre a poça escura, que encolhe com o petróleo tirado. Nenhuma peça real é copiada. Só apresentação.

import { shade, marker, shadow, poly } from './paint.js';

export const MOTOR_BOX = { x0: -84, y0: -96, x1: 84, y1: 48 };
export const MOTOR_NODE_BOX = { oilWell: { x0: -36, y0: -90, x1: 36, y1: 14 } };
const SCALE = 2.2;   // maior que o canhão no mapa: o carro tem 5 m de comprimento

export function armoredCarKey(o) {
  return `acar:${modernRevision()}:${o.compact?1:0}:${o.moving?1:0}:${vehicleCondition(o)}:${(o.dir | 0) & 7}:${o.fire ? 1 : 0}:${(o.frame | 0) & 3}:${o.color || '-'}:${o.shape || '-'}:${o.dying ? 1 : 0}`;
}
export function truckKey(o) {
  return `truck:${modernRevision()}:${o.compact?1:0}:${o.moving?1:0}:${vehicleCondition(o)}:${(o.dir | 0) & 7}:${(o.frame | 0) & 3}:${o.load ? 1 : 0}:${o.color || '-'}:${o.shape || '-'}:${o.dying ? 1 : 0}`;
}

const STEEL = '#5d6450', STEEL_D = '#3e4436', TIRE = '#1f2124', HUB = '#8d9187', GLASS = '#2a3238';
const CAB = '#4f5e4a', CANVAS = '#bdb08a', WOODB = '#6f5132';

// f: para a frente; r: para a direita; u: para cima. A tela achata o chão pela metade (como render/cannon.js).
function frame3(o) {
  const th = ((o.dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th), tilt = o.dying ? 0.3 : 0;
  const P = (f, r, u = 0) => { const hx = f * ct - r * st, hy = f * st + r * ct; return { x: hx, y: hy * 0.5 - u - tilt * r * 2, d: hy }; };
  return { P, ct, st };
}

// Luz de cima à esquerda: a face cuja normal no chão aponta para a luz fica mais clara.
function lit(nx, ny) { return 0.74 + 0.26 * Math.max(0, -0.6 * nx - 0.8 * ny); }

// Uma caixa (prisma reto) de f0 a f1, r0 a r1, u0 a u1: as quatro faces de trás para a frente e o teto por cima.
function box(ctx, F, f0, f1, r0, r1, u0, u1, col, top) {
  const { P, ct, st } = F;
  const faces = [
    { pts: [P(f1, r0, u0), P(f1, r1, u0), P(f1, r1, u1), P(f1, r0, u1)], n: [ct, st] },
    { pts: [P(f0, r0, u0), P(f0, r1, u0), P(f0, r1, u1), P(f0, r0, u1)], n: [-ct, -st] },
    { pts: [P(f0, r1, u0), P(f1, r1, u0), P(f1, r1, u1), P(f0, r1, u1)], n: [-st, ct] },
    { pts: [P(f0, r0, u0), P(f1, r0, u0), P(f1, r0, u1), P(f0, r0, u1)], n: [st, -ct] },
  ];
  const depth = (fc) => fc.pts.reduce((a, p) => a + p.d, 0) / 4;
  faces.sort((a, b) => depth(a) - depth(b));
  ctx.strokeStyle = 'rgba(20,20,16,0.55)'; ctx.lineWidth = 0.55;
  for (const fc of faces) { poly(ctx, fc.pts); ctx.fillStyle = shade(col, lit(fc.n[0], fc.n[1])); ctx.fill(); ctx.stroke(); }
  poly(ctx, [P(f0, r0, u1), P(f1, r0, u1), P(f1, r1, u1), P(f0, r1, u1)]); ctx.fillStyle = shade(top || col, 1.12); ctx.fill(); ctx.stroke();
}

// Uma roda de lado: o aro escuro, o cubo claro e um raio que gira com o quadro.
function wheel(ctx, F, f, r, R, spin) {
  const { P } = F, pts = [];
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push(P(f + Math.cos(a) * R, r, R + Math.sin(a) * R)); }
  poly(ctx, pts); ctx.fillStyle = TIRE; ctx.fill();
  const c = P(f, r, R);
  ctx.fillStyle = HUB; ctx.beginPath(); ctx.arc(c.x, c.y, R * 0.38, 0, Math.PI * 2); ctx.fill();
  const a = spin * Math.PI / 2, q = P(f + Math.cos(a) * R * 0.7, r, R + Math.sin(a) * R * 0.7);
  ctx.strokeStyle = 'rgba(160,165,155,0.7)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(q.x, q.y); ctx.stroke();
}

// As rodas do lado de longe antes do corpo; as do lado de perto depois.
function wheels(ctx, F, list, R, spin, near) {
  const { P } = F;
  for (const [f, r] of list) {
    const isNear = P(f, r, R).d >= P(f, -r, R).d;
    if (isNear === near) wheel(ctx, F, f, r, R, spin);
  }
}

// o: { dir (0 a 7), frame (0 a 3, as rodas), fire (o clarão do tiro), color, shape, dying }
export function paintArmoredCar(ctx, o) {
  if(paintModern(ctx,'armoredCar',o))return;
  const F = frame3(o), { P } = F;
  ctx.save();
  ctx.scale(SCALE*vehicleScale('armoredCar'), SCALE*vehicleScale('armoredCar'));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 2, 19, 8, 0.24);
  const ws = [[6, 4.3], [-6, 4.3], [6, -4.3], [-6, -4.3]], R = 2.5, spin = o.frame | 0;
  wheels(ctx, F, ws, R, spin, false);
  box(ctx, F, -9, 4, -4.4, 4.4, 2.2, 8.2, STEEL);   // o casco
  box(ctx, F, 4, 9.5, -3.8, 3.8, 2.2, 6.2, shade(STEEL, 0.95));   // o capô, mais baixo, com o motor
  const grille = [P(9.5, -2.6, 2.8), P(9.5, 2.6, 2.8), P(9.5, 2.6, 5.6), P(9.5, -2.6, 5.6)];
  if (P(9.5, 0, 4).d > P(4, 0, 4).d) { poly(ctx, grille); ctx.fillStyle = 'rgba(25,27,22,0.75)'; ctx.fill(); }
  // A torre: um octógono baixo sobre o casco, com a metralhadora para a frente.
  const ring = (u) => { const pts = []; for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; pts.push(P(-2 + Math.cos(a) * 3.2, Math.sin(a) * 3.2, u)); } return pts; };
  const lo = ring(8.2), hi = ring(11.2);
  for (let k = 0; k < 8; k++) {
    const a = lo[k], b = lo[(k + 1) % 8], c = hi[(k + 1) % 8], d = hi[k];
    if ((a.d + b.d) / 2 < P(-2, 0, 8.2).d - 0.2) continue;   // a metade de trás fica escondida pela da frente
    poly(ctx, [a, b, c, d]); ctx.fillStyle = shade(STEEL_D, 0.85 + 0.25 * ((k % 4) / 3)); ctx.fill();
  }
  poly(ctx, hi); ctx.fillStyle = shade(STEEL, 1.15); ctx.fill(); ctx.strokeStyle = 'rgba(20,20,16,0.5)'; ctx.lineWidth = 0.5; ctx.stroke();
  const m0 = P(0.8, 0, 9.8), m1 = P(6.5, 0, 9.8);
  ctx.strokeStyle = '#222420'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(m0.x, m0.y); ctx.lineTo(m1.x, m1.y); ctx.stroke();
  if (o.fire) {
    ctx.fillStyle = 'rgba(255,214,130,0.9)'; ctx.beginPath(); ctx.arc(m1.x + F.ct * 1.6, m1.y + F.st * 0.8, 2.2, 0, Math.PI * 2); ctx.fill();
  }
  wheels(ctx, F, ws, R, spin, true);
  const top = P(-5.5, 0, 8.2), flagTop = P(-5.5, 0, 17);
  ctx.strokeStyle = '#2b2a26'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(flagTop.x, flagTop.y); ctx.stroke();
  if (!o.dying) marker(ctx, flagTop.x, flagTop.y - 2, o.shape || 'square', o.color || '#8a7a55', 3.2);
  ctx.restore();
}

// o: { dir, frame, load (com gente a bordo), color, shape, dying }
export function paintTruck(ctx, o) {
  if(paintModern(ctx,'truck',o))return;
  const F = frame3(o), { P } = F;
  ctx.save();
  ctx.scale(SCALE*vehicleScale('truck'), SCALE*vehicleScale('truck'));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 2, 20, 8, 0.22);
  const ws = [[6.8, 4.2], [-5.2, 4.4], [6.8, -4.2], [-5.2, -4.4]], R = 2.4, spin = o.frame | 0;
  wheels(ctx, F, ws, R, spin, false);
  box(ctx, F, -10, 4, -4.6, 4.6, 2.4, 4.0, WOODB);   // o estrado da carroceria
  box(ctx, F, -10, 3.6, -4.4, 4.4, 4.0, o.load ? 10.5 : 9.0, CANVAS, shade(CANVAS, 1.04));   // a lona; com gente, mais cheia
  box(ctx, F, 4.4, 10, -3.9, 3.9, 2.4, 9.6, CAB);   // a cabine
  const win = [P(10, -3, 6.4), P(10, 3, 6.4), P(10, 3, 8.8), P(10, -3, 8.8)];
  if (P(10, 0, 7).d > P(4.4, 0, 7).d) { poly(ctx, win); ctx.fillStyle = GLASS; ctx.fill(); }
  for (const sd of [-1, 1]) {   // as janelas de lado, só do lado que se vê
    const side = [P(6, sd * 3.9, 6.4), P(9, sd * 3.9, 6.4), P(9, sd * 3.9, 8.6), P(6, sd * 3.9, 8.6)];
    if (P(7.5, sd * 3.9, 7).d > P(7.5, -sd * 3.9, 7).d) { poly(ctx, side); ctx.fillStyle = GLASS; ctx.fill(); }
  }
  wheels(ctx, F, ws, R, spin, true);
  const roof = P(7.2, 0, 9.6), flagTop = P(7.2, 0, 17);
  ctx.strokeStyle = '#2b2a26'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(roof.x, roof.y); ctx.lineTo(flagTop.x, flagTop.y); ctx.stroke();
  if (!o.dying) marker(ctx, flagTop.x, flagTop.y - 2, o.shape || 'square', o.color || '#8a7a55', 3.2);
  ctx.restore();
}

// O poço de petróleo: uma torre de madeira de quatro pernas, com travessas, sobre uma poça escura que encolhe com o
// petróleo tirado (o.frac, de 1 a 0), e um barril ao lado. Devolve false para outro tipo de nó.
export function paintMotorNode(ctx, type, o) {
  if(type==='oilWell'&&paintModern(ctx,type,o))return true;
  if (type !== 'oilWell') return false;
  const frac = Math.max(0, Math.min(1, o.frac == null ? 1 : o.frac));
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 3, 22, 9, 0.2);
  // a poça
  ctx.fillStyle = 'rgba(18,16,14,0.85)';
  ctx.beginPath(); ctx.ellipse(1, 2, 6 + 9 * frac, 3 + 4 * frac, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(120,120,135,0.35)';
  ctx.beginPath(); ctx.ellipse(-2, 0.5, 2.5 + 3 * frac, 1 + 1.2 * frac, 0, 0, Math.PI * 2); ctx.fill();
  // as pernas, do chão ao topo, e as travessas
  const H = 62, feet = [[-13, 6], [13, 6], [-9, -4], [9, -4]], topP = [0, -H];
  const at = (f, t) => [f[0] + (topP[0] - f[0]) * t, f[1] + (topP[1] - f[1]) * t];
  ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 2.1;
  for (const f of [feet[2], feet[3]]) { ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.lineTo(topP[0], topP[1]); ctx.stroke(); }
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1;
  for (const t of [0.25, 0.5, 0.72]) {
    const a = at(feet[0], t), b = at(feet[1], t), c = at(feet[3], t), d = at(feet[2], t);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.stroke();
  }
  ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2.3;
  for (const f of [feet[0], feet[1]]) { ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.lineTo(topP[0], topP[1]); ctx.stroke(); }
  ctx.fillStyle = '#3a2716'; ctx.fillRect(-3, -H - 3, 6, 4);   // a roldana no topo
  // o barril
  ctx.fillStyle = '#3c4a3f'; ctx.strokeStyle = '#1c241e'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(17, 3, 3.6, 1.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(13.4, -6, 7.2, 9); ctx.strokeRect(13.4, -6, 7.2, 9);
  ctx.fillStyle = '#56685a'; ctx.beginPath(); ctx.ellipse(17, -6, 3.6, 1.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
  return true;
}


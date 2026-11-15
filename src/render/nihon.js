import {finishFace,groundFringe} from './finish.js';
import {paintResidence,residenceReady} from './residence-art.js';
// Arte da campanha do Japão (capítulo 4, região "jp"), desenhada por código: Japão do século XVI,
// esquemático. Madeira escura e reboco branco; telha cinza-escura na residência do senhor, nos
// armazéns e no quartel; sapê nas casas de lavrador e na casa do salitre; telhados de quatro águas
// com empena (irimoya); base de pedra em talude (ishigaki) sob a residência do senhor; estandartes
// nobori na cor do dono. Nenhuma planta real é copiada. Os desenhos entram no cache de sprites uma
// vez por estado; nada aqui altera o jogo.

import { TW, TH, iso } from './iso.js';
import { shadow, poly, line, shade } from './paint.js';
import { materialFace, mooring } from './coast-materials.js';
import { gateAxis } from './fortifications.js';

const G = (u, v, z = 0) => { const p = iso(u, v); return { x: p.x, y: p.y - z }; };
const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const up = (p, h) => ({ x: p.x, y: p.y - h });

const PAL = {
  plaster: ['#efe9dc', '#dcd4c3', '#b5ac99'], top: '#f3eee3',
  wood: ['#74513a', '#5a3e27', '#402b1a'], woodD: '#2d1f13',
  stone: ['#aca496', '#8c8477', '#6c6559'],
  tile: ['#676d76', '#51565e', '#3d4148'], tileRidge: '#272a2f',
  thatch: ['#b59d67', '#967f50', '#74613b'], thatchRidge: '#584829',
  bark: ['#7a5a3e', '#62462f', '#493321'], barkRidge: '#33241a',
  ground: '#b7a581',
  red: '#b8442f', redD: '#8a311f',
  water: '#7d9d99', bund: '#8d7653',
  cloth: ['#34496f', '#a63d30', '#c79c38'],
  straw: '#d1b77a',
};

function earth(ctx, s, m) {
  const c = [G(m - s / 2, m - s / 2), G(s / 2 - m, m - s / 2), G(s / 2 - m, s / 2 - m), G(m - s / 2, s / 2 - m)];
  ctx.save();ctx.globalAlpha*=.72;ctx.fillStyle = PAL.ground; poly(ctx, c); ctx.fill();ctx.restore();groundFringe(ctx,c);finishFace(ctx,c,'stone');
  ctx.strokeStyle = 'rgba(70,52,30,0.25)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
}

// Linhas paralelas entre as arestas a→b e d→c (telhas, palha, tábuas).
function strokes(ctx, a, b, c, d, n, col, w = 0.6) {
  finishFace(ctx,[a,b,c,d],'roof');
  ctx.strokeStyle = col; ctx.lineWidth = w;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    line(ctx, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, d.x + (c.x - d.x) * t, d.y + (c.y - d.y) * t);
  }
}

// Bloco reto entre (u0, v0) e (u1, v1), com altura h acima de `base`. skirt: fração de baixo em
// tábuas escuras; nas paredes de reboco, esteios escuros nas quinas e uma faixa sob o beiral.
function box(ctx, u0, v0, u1, v1, h, o = {}) {
  const z = o.base || 0, c = o.colors || PAL.plaster;
  const l = G(u0, v1, z), b = G(u1, v1, z), r = G(u1, v0, z), t = G(u0, v0, z);
  ctx.fillStyle = c[0]; poly(ctx, [l, b, up(b, h), up(l, h)]); ctx.fill();
  ctx.fillStyle = c[2]; poly(ctx, [b, r, up(r, h), up(b, h)]); ctx.fill();
  ctx.fillStyle = o.top || (c === PAL.plaster ? PAL.top : shade(c[0], 1.08)); poly(ctx, [up(t, h), up(r, h), up(b, h), up(l, h)]); ctx.fill();
  finishFace(ctx,[l,b,up(b,h),up(l,h)],c===PAL.plaster?'plaster':'wood',true);finishFace(ctx,[b,r,up(r,h),up(b,h)],c===PAL.plaster?'plaster':'wood',false);
  if (o.texture) { materialFace(ctx, [l, b, up(b, h), up(l, h)], o.texture, true); materialFace(ctx, [b, r, up(r, h), up(b, h)], o.texture, false); }
  if (o.skirt) {
    const k = h * o.skirt;
    ctx.fillStyle = PAL.wood[1]; poly(ctx, [l, b, up(b, k), up(l, k)]); ctx.fill();
    ctx.fillStyle = PAL.wood[2]; poly(ctx, [b, r, up(r, k), up(b, k)]); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,6,0.35)'; ctx.lineWidth = 0.5;
    for (let i = 1; i < 4; i++) { const y = k * i / 4; line(ctx, l.x, l.y - y, b.x, b.y - y); line(ctx, b.x, b.y - y, r.x, r.y - y); }
  }
  if (c === PAL.plaster && o.frame !== false) {
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.3;
    for (const p of [l, b, r]) line(ctx, p.x, p.y, p.x, p.y - h);
    ctx.lineWidth = 1; line(ctx, l.x, l.y - h + 1.5, b.x, b.y - h + 1.5); line(ctx, b.x, b.y - h + 1.5, r.x, r.y - h + 1.5);
    ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(63,42,25,0.7)';
    const n = Math.max(1, Math.round((u1 - u0) * 2.4)), m = Math.max(1, Math.round((v1 - v0) * 2.4));
    for (let i = 1; i < n; i++) { const p = mid(l, b, i / n); line(ctx, p.x, p.y, p.x, p.y - h); }
    for (let i = 1; i < m; i++) { const p = mid(b, r, i / m); line(ctx, p.x, p.y, p.x, p.y - h); }
  }
  ctx.strokeStyle = 'rgba(35,24,14,0.35)'; ctx.lineWidth = 0.7; poly(ctx, [l, b, r, up(r, h), up(t, h), up(l, h)]); ctx.stroke();
  return { l, b, r, t, h };
}

// Abertura na face da frente ('L', de l a b) ou do lado ('R', de b a r): centro a t do comprimento,
// pé a z de altura, largura w e altura h, seguindo a inclinação da aresta. grid 1: grade de madeira
// (janela); 2: papel em grade (shoji).
function opening(ctx, k, side, t, z, w, h, col = '#2a1c12', grid = 0) {
  const A = side === 'L' ? k.l : k.b, B = side === 'L' ? k.b : k.r;
  const len = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
  const c = up(mid(A, B, t), z);
  const p0 = { x: c.x - ux * w / 2, y: c.y - uy * w / 2 }, p1 = { x: c.x + ux * w / 2, y: c.y + uy * w / 2 };
  ctx.fillStyle = col; poly(ctx, [p0, p1, up(p1, h), up(p0, h)]); ctx.fill();
  ctx.strokeStyle='rgba(27,20,15,.45)';ctx.lineWidth=1.1;line(ctx,p0.x,p0.y-h,p1.x,p1.y-h);
  if (grid) {
    ctx.strokeStyle = grid === 2 ? 'rgba(120,96,64,0.8)' : PAL.wood[2]; ctx.lineWidth = 0.6;
    for (let i = 1; i < 4; i++) { const p = mid(p0, p1, i / 4); line(ctx, p.x, p.y, p.x, p.y - h); }
    if (grid === 2) for (let j = 1; j < 3; j++) line(ctx, p0.x, p0.y - h * j / 3, p1.x, p1.y - h * j / 3);
  }
}

// Telhado de quatro águas; hip < 1 alonga a cumeeira; gable acrescenta a empena do irimoya na ponta
// visível; tips levanta as pontas do beiral. As águas de trás primeiro.
function roof(ctx, u0, v0, u1, v1, z, H, o = {}) {
  const C = o.colors || PAL.tile;
  const ridge = o.ridge || (C === PAL.thatch ? PAL.thatchRidge : C === PAL.bark ? PAL.barkRidge : PAL.tileRidge);
  const ov = o.over ?? 0.16;
  const U0 = u0 - ov, U1 = u1 + ov, V0 = v0 - ov, V1 = v1 + ov, du = U1 - U0, dv = V1 - V0;
  const along = du >= dv, inset = Math.min(du, dv) * 0.5 * (o.hip ?? 1);
  const l = G(U0, V1, z), f = G(U1, V1, z), r = G(U1, V0, z), t = G(U0, V0, z);
  const vm = (V0 + V1) / 2, um = (U0 + U1) / 2;
  const a = along ? G(U0 + inset, vm, z + H) : G(um, V0 + inset, z + H);
  const b = along ? G(U1 - inset, vm, z + H) : G(um, V1 - inset, z + H);
  const rows = C === PAL.thatch ? 'rgba(60,45,20,0.3)' : 'rgba(22,25,29,0.42)', dens = C === PAL.thatch ? 7 : 12;
  if (along) {
    ctx.fillStyle = C[2]; poly(ctx, [t, r, b, a]); ctx.fill();
    ctx.fillStyle = C[1]; poly(ctx, [t, l, a]); ctx.fill();
    ctx.fillStyle = C[0]; poly(ctx, [l, f, b, a]); ctx.fill();
    strokes(ctx, l, f, b, a, Math.max(3, Math.round(du * dens)), rows);
    ctx.fillStyle = C[1]; poly(ctx, [f, r, b]); ctx.fill();
    strokes(ctx, f, r, b, b, Math.max(3, Math.round(dv * dens * 0.7)), rows);
    if (o.gable) gableTri(ctx, G(U1 - inset, vm + dv * 0.27, z + H * 0.48), G(U1 - inset, vm - dv * 0.27, z + H * 0.48), b);
  } else {
    ctx.fillStyle = C[2]; poly(ctx, [t, l, b, a]); ctx.fill();
    ctx.fillStyle = C[1]; poly(ctx, [t, r, a]); ctx.fill();
    ctx.fillStyle = C[0]; poly(ctx, [l, f, b]); ctx.fill();
    strokes(ctx, l, f, b, b, Math.max(3, Math.round(du * dens * 0.7)), rows);
    ctx.fillStyle = C[1]; poly(ctx, [f, r, a, b]); ctx.fill();
    strokes(ctx, f, r, a, b, Math.max(3, Math.round(dv * dens)), rows);
    if (o.gable) gableTri(ctx, G(um - du * 0.27, V1 - inset, z + H * 0.48), G(um + du * 0.27, V1 - inset, z + H * 0.48), b);
  }
  if (C !== PAL.thatch) { materialFace(ctx, along ? [l, f, b, a] : [l, f, b], 'roof', true); materialFace(ctx, along ? [f, r, b] : [f, r, a, b], 'roof', false); }
  ctx.strokeStyle = ridge; ctx.lineWidth = C === PAL.thatch ? 2.6 : 1.8; line(ctx, a.x, a.y, b.x, b.y);
  if (C === PAL.thatch) {   // travessas sobre a cumeeira de palha
    ctx.strokeStyle = PAL.woodD; ctx.lineWidth = 0.9;
    for (let i = 0; i <= 4; i++) { const p = mid(a, b, i / 4); line(ctx, p.x - 2, p.y - 2.2, p.x + 2, p.y + 1.2); }
  } else for (const p of [a, b]) { ctx.fillStyle = ridge; ctx.beginPath(); ctx.ellipse(p.x, p.y - 0.6, 1.9, 1.5, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.strokeStyle = 'rgba(25,18,10,0.45)'; ctx.lineWidth = 0.7; poly(ctx, [l, f, r, b, a]); ctx.stroke();
  if (o.tips) {   // beiral com as pontas levantadas
    ctx.strokeStyle = shade(C[2], 0.85); ctx.lineWidth = 1.5;
    for (const [p, dx] of [[l, -1], [f, 0], [r, 1]]) { ctx.beginPath(); ctx.moveTo(p.x - dx * 2, p.y + 0.5); ctx.quadraticCurveTo(p.x + dx * 1.5, p.y, p.x + dx * 3, p.y - 3.2); ctx.stroke(); }
  }
}

// Empena do irimoya: triângulo de tábuas sob a ponta da cumeeira.
function gableTri(ctx, p, q, apex) {
  ctx.fillStyle = PAL.wood[1]; poly(ctx, [p, q, apex]); ctx.fill();
  ctx.fillStyle = 'rgba(240,226,196,0.25)'; poly(ctx, [mid(p, apex, 0.35), mid(q, apex, 0.35), apex]); ctx.fill();
  ctx.strokeStyle = PAL.woodD; ctx.lineWidth = 0.7; poly(ctx, [p, q, apex]); ctx.stroke();
  line(ctx, mid(p, apex, 0.5).x, mid(p, apex, 0.5).y, mid(q, apex, 0.5).x, mid(q, apex, 0.5).y);
}

// Telhado de duas águas (kirizuma); com sapê alto e íngreme, é o gassho da casa do salitre.
function gableRoof(ctx, u0, v0, u1, v1, z, H, o = {}) {
  const C = o.colors || PAL.thatch, ridge = o.ridge || (C === PAL.thatch ? PAL.thatchRidge : C === PAL.bark ? PAL.barkRidge : PAL.tileRidge);
  const ov = o.over ?? 0.12, U0 = u0 - ov, U1 = u1 + ov, V0 = v0 - ov, V1 = v1 + ov;
  const along = (U1 - U0) >= (V1 - V0);
  const l = G(U0, V1, z), f = G(U1, V1, z), r = G(U1, V0, z), t = G(U0, V0, z);
  const rows = C === PAL.thatch ? 'rgba(60,45,20,0.3)' : 'rgba(22,25,29,0.42)', dens = C === PAL.thatch ? 7 : 12;
  const thick = C === PAL.thatch ? 3.2 : 1.6;
  let A, B;
  if (along) {
    const vm = (V0 + V1) / 2; A = G(U0, vm, z + H); B = G(U1, vm, z + H);
    ctx.fillStyle = C[2]; poly(ctx, [t, r, B, A]); ctx.fill();
    gableWall(ctx, G(u1, v1, z), G(u1, v0, z), G(u1, (v0 + v1) / 2, z + H - thick), o);
    ctx.fillStyle = C[0]; poly(ctx, [l, f, B, A]); ctx.fill();
    strokes(ctx, l, f, B, A, Math.max(3, Math.round((U1 - U0) * dens)), rows);
    ctx.strokeStyle = shade(C[2], 0.8); ctx.lineWidth = thick; line(ctx, f.x, f.y, B.x, B.y); line(ctx, B.x, B.y, r.x, r.y);
  } else {
    const um = (U0 + U1) / 2; A = G(um, V0, z + H); B = G(um, V1, z + H);
    ctx.fillStyle = C[2]; poly(ctx, [t, l, B, A]); ctx.fill();
    gableWall(ctx, G(u0, v1, z), G(u1, v1, z), G((u0 + u1) / 2, v1, z + H - thick), o);
    ctx.fillStyle = C[1]; poly(ctx, [r, f, B, A]); ctx.fill();
    strokes(ctx, f, r, A, B, Math.max(3, Math.round((V1 - V0) * dens)), rows);
    ctx.strokeStyle = shade(C[2], 0.8); ctx.lineWidth = thick; line(ctx, l.x, l.y, B.x, B.y); line(ctx, B.x, B.y, f.x, f.y);
  }
  ctx.strokeStyle = ridge; ctx.lineWidth = C === PAL.thatch ? 2.8 : 1.8; line(ctx, A.x, A.y, B.x, B.y);
  ctx.strokeStyle = 'rgba(25,18,10,0.4)'; ctx.lineWidth = 0.7; poly(ctx, along ? [l, f, r, B, A] : [l, f, r, A, B]); ctx.stroke();
  return { A, B };
}

// Parede da empena: tábuas, esteios e uma janelinha de grade.
function gableWall(ctx, p, q, apex, o = {}) {
  ctx.fillStyle = o.gableColor || PAL.plaster[1]; poly(ctx, [p, q, apex]); ctx.fill();
  ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 0.8;
  for (const k of [0.33, 0.66]) { const a = mid(p, apex, k), b = mid(q, apex, k); line(ctx, a.x, a.y, b.x, b.y); }
  const m = mid(p, q); line(ctx, m.x, m.y, apex.x, apex.y);
  const w = mid(mid(p, q), apex, 0.5);
  ctx.fillStyle = '#3a2a1c'; ctx.fillRect(w.x - 2, w.y - 1.5, 4, 3);
  ctx.strokeStyle = 'rgba(25,18,10,0.45)'; poly(ctx, [p, q, apex]); ctx.stroke();
}

// Base de pedra em talude (ishigaki): mais larga embaixo, juntas irregulares.
function stoneBase(ctx, u0, v0, u1, v1, h, batter) {
  const S = PAL.stone;
  const l0 = G(u0, v1), b0 = G(u1, v1), r0 = G(u1, v0);
  const l1 = G(u0 + batter, v1 - batter, h), b1 = G(u1 - batter, v1 - batter, h), r1 = G(u1 - batter, v0 + batter, h), t1 = G(u0 + batter, v0 + batter, h);
  ctx.fillStyle = S[0]; poly(ctx, [l0, b0, b1, l1]); ctx.fill();
  ctx.fillStyle = S[2]; poly(ctx, [b0, r0, r1, b1]); ctx.fill();
  ctx.fillStyle = shade(PAL.ground, 0.96); poly(ctx, [t1, r1, b1, l1]); ctx.fill();
  ctx.strokeStyle = 'rgba(40,36,30,0.45)'; ctx.lineWidth = 0.6;
  for (const [p0, p1, q0, q1] of [[l0, b0, l1, b1], [b0, r0, b1, r1]]) {
    for (let j = 1; j < 4; j++) {   // fiadas de pedras, juntas desencontradas
      const a = mid(p0, q0, j / 4), c = mid(p1, q1, j / 4);
      for (let i = 0; i < 6; i++) { const s0 = mid(a, c, i / 6), s1 = mid(a, c, (i + 1) / 6); line(ctx, s0.x, s0.y + ((i + j) % 2 ? 0.7 : -0.5), s1.x, s1.y + ((i + j) % 2 ? -0.5 : 0.7)); }
      const below = mid(p0, q0, (j - 1) / 4), belowEnd = mid(p1, q1, (j - 1) / 4);
      for (let i = j % 2; i < 6; i += 2) { const s = mid(a, c, i / 6), w = mid(below, belowEnd, i / 6); line(ctx, s.x, s.y, w.x, w.y); }
    }
  }
  ctx.strokeStyle = 'rgba(30,26,20,0.5)'; ctx.lineWidth = 0.8; poly(ctx, [l0, b0, r0, r1, t1, l1]); ctx.stroke();
}

// Juntas em diagonal sobre o rodapé escuro (namako), como nos armazéns de reboco.
function namako(ctx, k, h) {
  ctx.strokeStyle = 'rgba(232,226,214,0.55)'; ctx.lineWidth = 0.55;
  for (const [A, B] of [[k.l, k.b], [k.b, k.r]]) {
    for (let i = 0; i < 6; i++) {
      const p = mid(A, B, i / 6), q = mid(A, B, (i + 1) / 6);
      line(ctx, p.x, p.y, q.x, q.y - h); line(ctx, q.x, q.y, p.x, p.y - h);
    }
  }
}

// Estandarte nobori: haste com pano estreito e comprido na cor do dono, com um disco claro no alto.
function nobori(ctx, p, h, color) {
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.2; line(ctx, p.x, p.y, p.x, p.y - h);
  line(ctx, p.x, p.y - h + 0.5, p.x + 4.2, p.y - h + 0.5);
  ctx.fillStyle = color || '#8a7a55'; ctx.fillRect(p.x + 0.5, p.y - h + 1, 3.7, h * 0.58);
  ctx.strokeStyle = 'rgba(20,14,8,0.55)'; ctx.lineWidth = 0.5; ctx.strokeRect(p.x + 0.5, p.y - h + 1, 3.7, h * 0.58);
  ctx.fillStyle = 'rgba(255,250,235,0.85)'; ctx.beginPath(); ctx.arc(p.x + 2.35, p.y - h + 4.2, 1.25, 0, Math.PI * 2); ctx.fill();
}

// Fardos de arroz (tawara) empilhados.
function bales(ctx, x, y, n = 3) {
  const spots = [[-4, 0], [4, 0], [0, -3.4], [-8, 1.6], [8, 1.6]].slice(0, n);
  for (const [a, b] of spots) {
    ctx.fillStyle = PAL.straw; ctx.beginPath(); ctx.ellipse(x + a, y + b, 4, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,66,30,0.55)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = '#8b6b38'; line(ctx, x + a - 1.8, y + b - 2.2, x + a - 1.8, y + b + 2.2); line(ctx, x + a + 1.8, y + b - 2.2, x + a + 1.8, y + b + 2.2);
  }
}

// Barril de madeira (taru) com aros.
function barrel(ctx, x, y, k = 1) {
  ctx.fillStyle = '#8a6440'; ctx.fillRect(x - 3 * k, y - 7 * k, 6 * k, 7 * k);
  ctx.fillStyle = '#a57d52'; ctx.beginPath(); ctx.ellipse(x, y - 7 * k, 3 * k, 1.4 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3d2b1b'; ctx.lineWidth = 0.7; line(ctx, x - 3 * k, y - 2 * k, x + 3 * k, y - 2 * k); line(ctx, x - 3 * k, y - 5 * k, x + 3 * k, y - 5 * k);
}

// Fumaça parada, desenhada no sprite (a animada vem do renderizador onde houver âncora).
function wisp(ctx, x, y, n = 3) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = `rgba(222,220,214,${(0.38 - i * 0.08).toFixed(2)})`;
    ctx.beginPath(); ctx.ellipse(x + Math.sin(i * 1.7) * 2.2, y - i * 5.5, 2.2 + i * 1.3, 1.6 + i * 0.9, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Fileira de estacas pontudas de (u0, v0) a (u1, v1): a cerca contra cavalos.
function stakes(ctx, u0, v0, u1, v1, h = 15) {
  const n = Math.max(2, Math.round(Math.hypot(u1 - u0, v1 - v0) / 0.085));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, side = i % 2 ? 0.03 : -0.03;   // em ziguezague, alternando para dentro e para fora
    const pu = u0 + (u1 - u0) * t + (v1 !== v0 ? side : 0), pv = v0 + (v1 - v0) * t + (u1 !== u0 ? side : 0);
    pts.push({ p: G(pu, pv), hh: h + ((i * 7) % 3) - 1 });
  }
  ctx.strokeStyle = 'rgba(40,28,15,0.35)'; ctx.lineWidth = 1.6; line(ctx, pts[0].p.x, pts[0].p.y + 0.6, pts[n].p.x, pts[n].p.y + 0.6);
  const a = G(u0, v0), b = G(u1, v1);
  ctx.strokeStyle = '#6d5236'; ctx.lineWidth = 1.1;   // travessa de trás, amarrada
  line(ctx, a.x, a.y - 10.5, b.x, b.y - 10.5);
  pts.sort((p, q) => p.p.y - q.p.y);
  for (const { p, hh } of pts) {
    ctx.strokeStyle = PAL.wood[1]; ctx.lineWidth = 2.3; line(ctx, p.x, p.y, p.x, p.y - hh);
    ctx.strokeStyle = 'rgba(255,230,190,0.18)'; ctx.lineWidth = 0.6; line(ctx, p.x - 0.6, p.y - 1, p.x - 0.6, p.y - hh + 1);
    ctx.fillStyle = PAL.wood[0]; poly(ctx, [{ x: p.x - 1.1, y: p.y - hh }, { x: p.x + 1.1, y: p.y - hh }, { x: p.x, y: p.y - hh - 3 }]); ctx.fill();
  }
  ctx.strokeStyle = '#6d5236'; ctx.lineWidth = 1.1;   // travessa da frente
  line(ctx, a.x, a.y - 5, b.x, b.y - 5);
}

function torii(ctx, u, v, w, h) {
  const p = G(u - w / 2, v), q = G(u + w / 2, v);
  ctx.strokeStyle = PAL.red; ctx.lineWidth = 2.2; line(ctx, p.x, p.y, p.x, p.y - h); line(ctx, q.x, q.y, q.x, q.y - h);
  ctx.strokeStyle = PAL.redD; ctx.lineWidth = 1.6; line(ctx, p.x - 1, p.y - h * 0.72, q.x + 1, q.y - h * 0.72);   // nuki
  ctx.strokeStyle = '#2b2018'; ctx.lineWidth = 2.4;   // kasagi, com as pontas levantadas
  ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - h - 3); ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - h + 0.6, q.x + 5, q.y - h - 3); ctx.stroke();
  ctx.strokeStyle = PAL.red; ctx.lineWidth = 1.6; line(ctx, p.x - 2, p.y - h + 0.8, q.x + 2, q.y - h + 0.8);
}

function lantern(ctx, x, y) {
  ctx.fillStyle = PAL.stone[1]; ctx.fillRect(x - 1, y - 6, 2, 6);
  ctx.fillStyle = PAL.stone[0]; ctx.fillRect(x - 2.4, y - 9, 4.8, 3);
  ctx.fillStyle = PAL.stone[2]; poly(ctx, [{ x: x - 3.4, y: y - 9 }, { x: x + 3.4, y: y - 9 }, { x, y: y - 12 }]); ctx.fill();
}

// Muro de terra rebocado (dobei) com capa de telha.
function dobei(ctx, u0, v0, u1, v1, h) {
  box(ctx, u0, v0, u1, v1, h, { skirt: 0.32, frame: false });
  roof(ctx, u0, v0, u1, v1, h, 3, { over: 0.07, hip: 0.05 });
}

const PAINT = {
  center(ctx, s, o) {
    earth(ctx, s, 0.04);
    stoneBase(ctx, -1.4, -1.4, 1.4, 1.4, 7, 0.17);
    const k = box(ctx, -0.95, -0.9, 0.95, 0.9, 17, { base: 7, skirt: 0.3 });
    opening(ctx, k, 'L', 0.5, 0, 7, 9, PAL.woodD);
    for (const t of [0.17, 0.83]) opening(ctx, k, 'L', t, 8.5, 5, 3.6, '#3a2a1c', 1);
    for (const t of [0.28, 0.72]) opening(ctx, k, 'R', t, 8.5, 5, 3.6, '#3a2a1c', 1);
    roof(ctx, -0.95, -0.9, 0.95, 0.9, 24, 9, { over: 0.15, gable: true, tips: true });
    const k2 = box(ctx, -0.5, -0.45, 0.5, 0.45, 12, { base: 28, skirt: 0.2 });
    opening(ctx, k2, 'L', 0.5, 4.5, 5, 3.6, '#3a2a1c', 1); opening(ctx, k2, 'R', 0.5, 4.5, 4, 3.6, '#3a2a1c', 1);
    roof(ctx, -0.5, -0.45, 0.5, 0.45, 40, 8, { over: 0.15, gable: true, tips: true });
    nobori(ctx, G(1.05, 1.32), 25, o.color); nobori(ctx, G(1.32, 1.05), 25, o.color);
  },
  city(ctx, s, o) {
    earth(ctx, s, 0.03);
    const E = s / 2 - 0.15, h = 9, T = 0.2;
    dobei(ctx, -E, -E, E, -E + T, h); dobei(ctx, -E, -E + T, -E + T, E, h);
    // casas da cidade e a torre do senhor, entre os muros
    box(ctx, -1.35, -1.35, -0.55, -0.75, 8, { skirt: 0.3 }); roof(ctx, -1.35, -1.35, -0.55, -0.75, 8, 6, { colors: PAL.thatch, over: 0.14 });
    box(ctx, 0.35, -1.4, 1.35, -0.85, 9, { skirt: 0.3 }); roof(ctx, 0.35, -1.4, 1.35, -0.85, 9, 6, { over: 0.14, hip: 0.6 });
    box(ctx, -1.4, 0.25, -0.8, 1.3, 8, { skirt: 0.3 }); roof(ctx, -1.4, 0.25, -0.8, 1.3, 8, 6, { colors: PAL.thatch, over: 0.14 });
    stoneBase(ctx, -0.65, -0.65, 0.65, 0.65, 5, 0.12);
    const k = box(ctx, -0.45, -0.45, 0.45, 0.45, 10, { base: 5, skirt: 0.3 });
    opening(ctx, k, 'L', 0.5, 0, 5, 7, PAL.woodD); opening(ctx, k, 'R', 0.5, 5, 4, 3, '#3a2a1c', 1);
    roof(ctx, -0.45, -0.45, 0.45, 0.45, 15, 8, { over: 0.22, gable: true, tips: true });
    box(ctx, 0.5, 0.35, 1.3, 1.25, 8, { skirt: 0.3 }); roof(ctx, 0.5, 0.35, 1.3, 1.25, 8, 6, { over: 0.14, hip: 0.6 });
    dobei(ctx, E - T, -E + T, E, E, h);
    dobei(ctx, -E + T, E - T, -0.38, E, h); dobei(ctx, 0.38, E - T, E - T, E, h);
    // portão de madeira no muro da frente
    const p = G(-0.36, E), q = G(0.36, E);
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 2; line(ctx, p.x, p.y, p.x, p.y - 13); line(ctx, q.x, q.y, q.x, q.y - 13);
    roof(ctx, -0.42, E - 0.12, 0.42, E + 0.04, 13, 3.5, { over: 0.06, hip: 0.3 });
    nobori(ctx, G(-0.5, E + 0.12), 22, o.color); nobori(ctx, G(0.55, E + 0.12), 22, o.color);
  },
  house(ctx, s, o) {
    earth(ctx, s, 0.14);
    const k = box(ctx, -0.6, -0.45, 0.6, 0.45, 10, { skirt: 0.26 });
    opening(ctx, k, 'L', 0.3, 0, 5, 7.5, PAL.woodD);
    opening(ctx, k, 'L', 0.74, 3.5, 4.5, 3.6, '#e8e0cc', 2);
    opening(ctx, k, 'R', 0.5, 3.5, 4, 3.6, '#e8e0cc', 2);
    roof(ctx, -0.6, -0.45, 0.6, 0.45, 10, 11, { colors: PAL.thatch, over: 0.14, hip: 0.72 });
    const w = G(0.8, 0.7); ctx.fillStyle = '#7a5838'; for (let i = 0; i < 3; i++) ctx.fillRect(w.x - 6 + i * 1.2, w.y - 3 - i * 1.4, 9, 1.6);   // lenha empilhada
  },
  farm(ctx, s, o) {
    const dry = Math.min(0.5, (o.salt || 0) * 0.5);
    const h = s / 2, c = [G(-h, -h), G(h, -h), G(h, h), G(-h, h)];
    ctx.fillStyle = PAL.bund; poly(ctx, c); ctx.fill();
    const cells = 2, w = (2 * h - 0.12) / cells;
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const u0 = -h + 0.06 + i * w + 0.04, v0 = -h + 0.06 + j * w + 0.04, u1 = u0 + w - 0.08, v1 = v0 + w - 0.08;
      const q = [G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)];
      ctx.fillStyle = shade(PAL.water, (1 - dry * 0.4) * ((i + j) % 2 ? 1 : 0.95)); poly(ctx, q); ctx.fill();
      ctx.strokeStyle = 'rgba(240,248,244,0.35)'; ctx.lineWidth = 0.7;   // reflexo na água
      line(ctx, mid(q[0], q[2], 0.25).x - 6, mid(q[0], q[2], 0.25).y, mid(q[0], q[2], 0.25).x + 4, mid(q[0], q[2], 0.25).y - 1);
      finishFace(ctx,q,'plaster');
      if (!o.complete) continue;
      ctx.strokeStyle = shade('#6f9b4c', 1 - dry); ctx.lineWidth = 0.9;   // mudas de arroz em fileiras
      for (let a = 1; a < 5; a++) for (let b = 1; b < 5; b++) {
        const p = G(u0 + (u1 - u0) * a / 5, v0 + (v1 - v0) * b / 5);
        const h=3.2+((a*7+b*3)%5)*.3;ctx.lineWidth=.55;
        ctx.beginPath();ctx.moveTo(p.x-1,p.y);ctx.quadraticCurveTo(p.x-1.8,p.y-h*.6,p.x-2,p.y-h);ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo(p.x+.7,p.y-h*.7,p.x+.2,p.y-h-1);ctx.moveTo(p.x+.6,p.y);ctx.quadraticCurveTo(p.x+1.5,p.y-h*.4,p.x+2,p.y-h*.75);ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(70,52,30,0.5)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
  },
  granary(ctx, s, o) {
    earth(ctx, s, 0.12);
    box(ctx, -0.62, -0.5, 0.62, 0.5, 3, { colors: PAL.stone, top: shade(PAL.stone[0], 1.05) });
    const k = box(ctx, -0.55, -0.43, 0.55, 0.43, 12, { base: 3, skirt: 0.38 });
    namako(ctx, k, 12 * 0.38);
    opening(ctx, k, 'L', 0.5, 0, 6, 8, PAL.woodD);
    gableRoof(ctx, -0.55, -0.43, 0.55, 0.43, 15, 9, { colors: PAL.tile, over: 0.16 });
    bales(ctx, G(0.78, 0.72).x, G(0.78, 0.72).y, 5);
  },
  storehouse(ctx, s, o) {
    earth(ctx, s, 0.1);
    const k = box(ctx, -0.6, -0.45, 0.6, 0.45, 17, { skirt: 0.3 });
    namako(ctx, k, 17 * 0.3);
    opening(ctx, k, 'L', 0.35, 0, 6, 8, PAL.woodD);
    opening(ctx, k, 'L', 0.75, 11, 4, 3.4, '#2f2219', 1); opening(ctx, k, 'R', 0.5, 11, 4, 3.4, '#2f2219', 1);
    gableRoof(ctx, -0.6, -0.45, 0.6, 0.45, 17, 8, { colors: PAL.tile, over: 0.16 });
    barrel(ctx, G(0.78, 0.66).x, G(0.78, 0.66).y + 1); barrel(ctx, G(0.62, 0.8).x, G(0.62, 0.8).y + 1, 0.9);
  },
  barracks(ctx, s, o) {
    earth(ctx, s, 0.06);
    const k = box(ctx, -1.25, -1.25, 1.1, -0.35, 14, { colors: PAL.wood, texture: 'wood' });
    for (const t of [0.2, 0.5, 0.8]) opening(ctx, k, 'L', t, 0, 5, 8, PAL.woodD);
    for (const t of [0.35, 0.65]) opening(ctx, k, 'L', t, 9, 4, 2.6, '#d8cfb8', 1);
    roof(ctx, -1.25, -1.25, 1.1, -0.35, 14, 8, { over: 0.13, hip: 0.55, tips: true });
    const k2 = box(ctx, -1.25, -0.2, -0.5, 1.15, 12, { colors: PAL.wood, texture: 'wood' });
    opening(ctx, k2, 'R', 0.5, 0, 5, 7.5, PAL.woodD);
    roof(ctx, -1.25, -0.2, -0.5, 1.15, 12, 7, { over: 0.12, hip: 0.55 });
    // suporte de lanças no pátio
    const r0 = G(-0.1, 0.55), r1 = G(0.9, 0.6);
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.5; line(ctx, r0.x, r0.y - 6, r1.x, r1.y - 6);
    for (const p of [r0, r1]) line(ctx, p.x, p.y, p.x, p.y - 8);
    for (let i = 0; i < 6; i++) {
      const p = mid(r0, r1, (i + 0.5) / 6);
      ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 0.9; line(ctx, p.x, p.y, p.x + 1, p.y - 20);
      ctx.fillStyle = '#b9b9b0'; poly(ctx, [{ x: p.x + 0.4, y: p.y - 20 }, { x: p.x + 1.6, y: p.y - 20 }, { x: p.x + 1.2, y: p.y - 24 }]); ctx.fill();
    }
    for (const [u, v] of [[1.25, -0.2], [1.3, 0.35], [1.32, 0.9]]) nobori(ctx, G(u, v), 24, o.color);
  },
  quay(ctx, s, o) {
    // Cais de tábuas sobre esteios, um galpão de barcos de sapê e a carga em fardos.
    const pl = '#8f7048';
    for (let i = 0; i < 11; i++) {
      const u0 = -0.95 + i * 0.18, a = G(u0, -0.9), b = G(u0, 0.9), c = G(u0 + 0.15, 0.9), d = G(u0 + 0.15, -0.9);
      ctx.fillStyle = i % 2 ? pl : shade(pl, 0.9); poly(ctx, [a, b, c, d]); ctx.fill(); materialFace(ctx, [a, b, c, d], 'wood', true);
      ctx.strokeStyle = 'rgba(40,25,12,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
    }
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.6;
    for (const [u, v] of [[0.92, 0.92], [0.92, -0.2], [-0.2, 0.92]]) { const p = G(u, v); line(ctx, p.x, p.y + 4, p.x, p.y - 3); }
    for (const [u, v] of [[-0.85, 0.85], [0.8, 0.85], [0.85, -0.7]]) { const p = G(u, v); mooring(ctx, p.x, p.y); }
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.5;
    for (const [u, v] of [[-0.85, -0.85], [-0.05, -0.85], [-0.85, -0.05], [-0.05, -0.05]]) { const p = G(u, v); line(ctx, p.x, p.y, p.x, p.y - 11); }
    gableRoof(ctx, -0.85, -0.85, -0.05, -0.05, 11, 7, { colors: PAL.thatch, over: 0.1 });
    bales(ctx, G(0.45, 0.4).x, G(0.45, 0.4).y, 4);
    nobori(ctx, G(0.88, -0.85), 22, o.color);
  },
  workshop(ctx, s, o) {
    earth(ctx, s, 0.12);
    // forja do armeiro: alpendre aberto, fornalha com coifa, bigorna e canos encostados
    ctx.strokeStyle = PAL.wood[1]; ctx.lineWidth = 1.7;
    for (const [u, v] of [[-0.8, -0.75], [0.4, -0.75], [-0.8, 0.3], [0.4, 0.3]]) { const q = G(u, v); line(ctx, q.x, q.y, q.x, q.y - 12); }
    roof(ctx, -0.8, -0.75, 0.4, 0.3, 12, 8, { over: 0.16, hip: 0.6, tips: true });
    const f = G(-0.45, 0.62);
    box(ctx, -0.75, 0.35, -0.2, 0.85, 6, { colors: PAL.stone, top: '#5b4a3c' });
    ctx.fillStyle = '#e07b2f'; ctx.beginPath(); ctx.ellipse(f.x + 2, f.y - 5.5, 2.4, 1.1, 0, 0, Math.PI * 2); ctx.fill();
    box(ctx, -0.62, 0.48, -0.36, 0.72, 10, { base: 6, colors: PAL.stone, top: '#4a3e34' });
    const an = G(0.15, 0.55); ctx.fillStyle = '#3c3a38'; ctx.fillRect(an.x - 3, an.y - 4, 6, 2.2); ctx.fillRect(an.x - 1.2, an.y - 1.8, 2.4, 2);
    const r0 = G(0.62, -0.55), r1 = G(0.7, 0.35);
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.2; line(ctx, r0.x, r0.y - 9, r1.x, r1.y - 9);
    ctx.strokeStyle = '#2c2a28'; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const p = mid(r0, r1, (i + 0.5) / 5); line(ctx, p.x - 2.5, p.y, p.x + 0.6, p.y - 12); }
    barrel(ctx, G(0.75, 0.75).x, G(0.75, 0.75).y + 1, 0.8);
    const top = G(-0.49, 0.6, 16); wisp(ctx, top.x, top.y - 2);
  },
  tablethouse(ctx, s, o) {
    earth(ctx, s, 0.12);
    const k = box(ctx, -0.65, -0.6, 0.6, 0.2, 13, { skirt: 0.18 });
    for (const t of [0.22, 0.5, 0.78]) opening(ctx, k, 'L', t, 2.5, 6, 7.5, '#ebe4d1', 2);
    opening(ctx, k, 'R', 0.5, 2.5, 5.5, 7.5, '#ebe4d1', 2);
    roof(ctx, -0.65, -0.6, 0.6, 0.2, 13, 9, { over: 0.13, gable: true, tips: true });
    // varanda de tábuas (engawa) com um alpendre baixo de telha
    const a = G(-0.65, 0.22), b = G(0.6, 0.22), c = G(0.6, 0.66), d = G(-0.65, 0.66);
    ctx.fillStyle = '#9a7650'; poly(ctx, [up(a, 2), up(b, 2), up(c, 2), up(d, 2)]); ctx.fill(); strokes(ctx, up(a, 2), up(d, 2), up(c, 2), up(b, 2), 6, 'rgba(50,32,18,0.35)');
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.2; for (const p of [c, d, mid(c, d)]) line(ctx, p.x, p.y, p.x, p.y - 7);
    const e0 = G(-0.7, 0.22, 10), e1 = G(0.65, 0.22, 10), e2 = G(0.65, 0.72, 7), e3 = G(-0.7, 0.72, 7);
    ctx.fillStyle = PAL.tile[0]; poly(ctx, [e0, e1, e2, e3]); ctx.fill();
    strokes(ctx, e3, e2, e1, e0, 14, 'rgba(22,25,29,0.42)');
    ctx.strokeStyle = 'rgba(25,18,10,0.45)'; ctx.lineWidth = 0.7; poly(ctx, [e0, e1, e2, e3]); ctx.stroke();
  },
  shrine(ctx, s, o) {
    earth(ctx, s, 0.1);
    box(ctx, -0.6, -0.75, 0.6, 0.15, 2.5, { colors: PAL.stone, top: shade(PAL.stone[0], 1.06) });
    // salão de madeira com esteios vermelhos e telhado de casca de cipreste
    const k = box(ctx, -0.42, -0.6, 0.42, 0.0, 8, { base: 2.5, colors: PAL.wood, texture: 'wood' });
    ctx.strokeStyle = PAL.red; ctx.lineWidth = 1.4; for (const p of [k.l, k.b, k.r]) line(ctx, p.x, p.y, p.x, p.y - 8);
    const R = gableRoof(ctx, -0.42, -0.6, 0.42, 0.0, 10.5, 9, { colors: PAL.bark, over: 0.18, gableColor: PAL.wood[0] });
    ctx.strokeStyle = PAL.barkRidge; ctx.lineWidth = 1.4;   // chigi: tábuas cruzadas nas pontas da cumeeira
    for (const p of [R.A, R.B]) { line(ctx, p.x - 3, p.y - 4, p.x + 2, p.y + 1); line(ctx, p.x + 3, p.y - 4, p.x - 2, p.y + 1); }
    for (let i = 1; i < 4; i++) { const p = mid(R.A, R.B, i / 4); ctx.fillStyle = PAL.barkRidge; ctx.fillRect(p.x - 1.6, p.y - 2.2, 3.2, 1.8); }   // katsuogi
    torii(ctx, 0.05, 0.72, 0.6, 15);
    lantern(ctx, G(-0.55, 0.45).x, G(-0.55, 0.45).y); lantern(ctx, G(0.62, 0.35).x, G(0.62, 0.35).y);
  },
  market(ctx, s, o) {
    earth(ctx, s, 0.08);
    const stall = (u, v, cloth) => {
      const a = G(u - 0.36, v + 0.28), b = G(u + 0.36, v + 0.28), c = G(u + 0.36, v - 0.28);
      ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.1;
      for (const p of [a, b, c]) line(ctx, p.x, p.y, p.x, p.y - 10);
      gableRoof(ctx, u - 0.36, v - 0.28, u + 0.36, v + 0.28, 10, 4, { colors: PAL.thatch, over: 0.06 });
      ctx.fillStyle = cloth;   // noren: pano curto pendurado sob o beiral, em tiras
      for (let i = 0; i < 3; i++) { const p0 = mid(a, b, i / 3 + 0.03), p1 = mid(a, b, (i + 1) / 3 - 0.03); poly(ctx, [up(p0, 10), up(p1, 10), up(p1, 6), up(p0, 6)]); ctx.fill(); }
    };
    stall(-0.45, -0.45, PAL.cloth[0]); stall(0.5, -0.4, PAL.cloth[1]); stall(-0.45, 0.48, PAL.cloth[2]);
    bales(ctx, G(0.55, 0.55).x, G(0.55, 0.55).y, 3); barrel(ctx, G(0.15, 0.1).x, G(0.15, 0.1).y + 1, 0.9);
  },
  wall(ctx, s, o) {
    const mask = o.wallMask ?? 0;
    // De trás para a frente: −X e −Y primeiro, +X e +Y por cima. Sozinha, a cerca segue X.
    const arms = [[-0.5, 0, 4], [0, -0.5, 8], [0.5, 0, 1], [0, 0.5, 2]].filter(([, , bit]) => mask & bit);
    if (!arms.length) stakes(ctx, -0.45, 0, 0.45, 0);
    for (const [u, v] of arms) stakes(ctx, 0, 0, u, v);
  },
  gate(ctx, s, o) {
    const axis = gateAxis(o.wallMask ?? 0);   // 0: a cerca segue X; 1: segue Y
    const A = axis ? G(0, -0.42) : G(-0.42, 0), B = axis ? G(0, 0.42) : G(0.42, 0);
    ctx.fillStyle = PAL.wood[1];   // folhas fechadas
    poly(ctx, [up(A, 1), up(B, 1), up(B, 14), up(A, 14)]); ctx.fill();
    ctx.strokeStyle = 'rgba(25,16,8,0.6)'; ctx.lineWidth = 0.7;
    for (let i = 1; i < 6; i++) { const p = mid(A, B, i / 6); line(ctx, p.x, p.y - 1, p.x, p.y - 14); }
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 2.6; line(ctx, A.x, A.y, A.x, A.y - 20); line(ctx, B.x, B.y, B.x, B.y - 20);
    if (axis) roof(ctx, -0.12, -0.5, 0.12, 0.5, 20, 4, { over: 0.06, hip: 0.2 });
    else roof(ctx, -0.5, -0.12, 0.5, 0.12, 20, 4, { over: 0.06, hip: 0.2 });
  },
  fishery(ctx, s, o) {
    earth(ctx, s, 0.08);
    const a = G(-0.35, 0.1), b = G(0.3, -0.25);
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.4; line(ctx, a.x, a.y, a.x, a.y - 12); line(ctx, b.x, b.y, b.x, b.y - 12);
    ctx.lineWidth = 1; line(ctx, a.x, a.y - 11, b.x, b.y - 11);
    for (let i = 1; i < 6; i++) {   // peixes secando
      const p = mid(a, b, i / 6);
      ctx.fillStyle = '#c3c6c0'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 7.5, 0.9, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    const n = G(0.15, 0.3);   // rede estendida
    ctx.strokeStyle = 'rgba(70,60,45,0.7)'; ctx.lineWidth = 0.5;
    for (let i = 0; i < 4; i++) { line(ctx, n.x - 7 + i * 3, n.y - 2, n.x - 4 + i * 3, n.y + 3); line(ctx, n.x - 7, n.y - 2 + i * 1.6, n.x + 5, n.y - 1 + i * 1.6); }
  },
  pasture(ctx, s, o) {
    const h = s / 2 - 0.08, c = [G(-h, -h), G(h, -h), G(h, h), G(-h, h)];
    ctx.fillStyle = '#93a061'; poly(ctx, c); ctx.fill();
    ctx.strokeStyle = 'rgba(70,82,40,0.4)'; ctx.lineWidth = 0.6;
    for (let i = 0; i < 18; i++) { const p = G(-h + ((i * 37) % 19) / 19 * 2 * h, -h + ((i * 53) % 17) / 17 * 2 * h); line(ctx, p.x, p.y, p.x + 0.6, p.y - 2.4); }
    const sides = [[G(-h, -h), G(h, -h)], [G(-h, -h), G(-h, h)], [G(h, -h), G(h, h)], [G(-h, h), G(h, h)]];
    ctx.strokeStyle = PAL.wood[1]; ctx.lineWidth = 1.1;   // cerca de varas: as duas de trás primeiro
    for (const [p, q] of sides.slice(0, 2)) { for (let i = 0; i <= 4; i++) { const m = mid(p, q, i / 4); line(ctx, m.x, m.y, m.x, m.y - 6); } for (const k of [2.5, 5]) line(ctx, p.x, p.y - k, q.x, q.y - k); }
    box(ctx, -0.8, -0.8, -0.2, -0.3, 6, { colors: PAL.wood, texture: 'wood' });
    gableRoof(ctx, -0.8, -0.8, -0.2, -0.3, 6, 5, { colors: PAL.thatch, over: 0.1 });
    const hay = G(0.45, -0.5); ctx.fillStyle = PAL.straw; ctx.beginPath(); ctx.ellipse(hay.x, hay.y - 2.5, 5, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(110,84,40,0.5)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = PAL.wood[1]; ctx.lineWidth = 1.1;
    for (const [p, q] of sides.slice(2)) { for (let i = 0; i <= 4; i++) { const m = mid(p, q, i / 4); line(ctx, m.x, m.y, m.x, m.y - 6); } for (const k of [2.5, 5]) line(ctx, p.x, p.y - k, q.x, q.y - k); }
  },
  saltpeterHouse(ctx, s, o) {
    earth(ctx, s, 0.1);
    const k = box(ctx, -0.55, -0.42, 0.55, 0.42, 6, { skirt: 0.4 });
    opening(ctx, k, 'L', 0.3, 0, 4.5, 5.2, PAL.woodD);
    const R = gableRoof(ctx, -0.55, -0.42, 0.55, 0.42, 6, 27, { colors: PAL.thatch, over: 0.16 });
    wisp(ctx, R.B.x - 1, R.B.y - 3, 4);
    // terra e palha que alimentam o leito sob o fogo
    const p = G(0.78, 0.55); ctx.fillStyle = '#7b6448'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 1.5, 5, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    bales(ctx, G(0.75, -0.2).x, G(0.75, -0.2).y, 2);
  },
};

// Desenha a construção `b` no estilo 'nihon' (sprites.js) ou devolve false para usar a arte comum.
// Em obra, a mesma figura aparece de baixo para cima conforme o progresso; o andaime vem de sprites.js.
export function paintNihon(ctx, b, o, prog) {
  if(b.type==='center'&&paintResidence(ctx,o))return true;
  const fn = PAINT[b.type];
  if (!fn) return false;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const fence = b.type === 'wall' || b.type === 'gate';
  if (!fence) shadow(ctx, 3, b.size * TH * 0.3, b.size * TW * 0.34, b.size * TH * 0.17, 0.12);
  if (o.complete || b.type === 'farm') { fn(ctx, b.size, o); return true; }
  if (!fence) earth(ctx, b.size, 0.08);
  const H = b.size * TH + 70;
  ctx.save();
  ctx.beginPath(); ctx.rect(-400, b.size * TH * 0.6 - H * prog, 800, H * prog + 200); ctx.clip();
  fn(ctx, b.size, o);
  ctx.restore();
  return true;
}

const SIZES = { center: 3, barracks: 3, city: 4, wall: 1, gate: 1, fishery: 1 };
const thumbs = new Map();
// Miniatura de uma construção 'nihon' (botões e painéis), ou null para tipos sem desenho próprio.
export function nihonThumbnail(type) {
  if (!PAINT[type]) return null;
  const key=type+':'+(type==='center'&&residenceReady()?'painted':'native');
  if (thumbs.has(key)) return thumbs.get(key);
  const size = SIZES[type] || 2;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 112;
  const x = c.getContext('2d'), k = Math.min(1.5, 96 / (size * TW));
  x.translate(64, 80); x.scale(k, k);
  x.lineJoin = 'round'; x.lineCap = 'round';
  if(type!=='center'||!paintResidence(x,{complete:true,dmg:0}))PAINT[type](x, size, { complete: true, color: '#8a7a55', shape: 'square', wallMask: 5 });
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

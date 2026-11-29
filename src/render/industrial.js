import {paintDetailedTrainPart,trainMaterialRevision,paintTransportMaterial} from './train-model.js';
import {paintRegionalPose,regionalRevision,regionalReady,regionalPoseTop} from './regional-units.js';
import {paintHoldCargo} from './transport-detail.js';
import {finishFace,groundFringe} from './finish.js';
import {TRAIN_SCALE} from './rail-geometry.js';
// Arte do capítulo 5 (Inglaterra, 1825 a 1850), desenhada por código. Tijolo vermelho com juntas
// claras, telhados de ardósia cinza, janelas de guilhotina em fileiras, chaminés com potes de barro;
// pedra de cantaria nos frontões, cornijas e pórticos. O dono não leva estandarte: aparece numa faixa
// pintada na fachada (letreiro, portas, sanefa) e, nas construções maiores, numa bandeirinha no
// telhado que o renderizador anima (industrialAnchors). Aqui também ficam a locomotiva (1829 a 1840),
// a barcaça do canal com o cavalo na margem, a carroça e os nós de carvão e de minério de ferro; os
// trilhos do mapa são desenhados no chão por terrain.js. Nenhuma planta real é copiada. Cada desenho
// entra no cache de sprites uma vez por estado; nada aqui altera o jogo.

import { TW, TH, iso } from './iso.js';
import { shadow, poly, line, shade, mix, marker } from './paint.js';

const G = (u, v, z = 0) => { const p = iso(u, v); return { x: p.x, y: p.y - z }; };
const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const up = (p, h) => ({ x: p.x, y: p.y - h });

const PAL = {
  brick: ['#a5563b', '#8b4631', '#6b3526'],
  stone: ['#ddd5c2', '#c2b9a5', '#9b927f'],
  grey: ['#b4ae9f', '#9a9482', '#787261'],      // pedra cinzenta da igreja
  slate: ['#6d7581', '#58606c', '#444b55'], slateRidge: '#2d3238',
  tile: ['#a85b3e', '#8e4a32', '#6e3826'], tileRidge: '#5a2c1e',
  glass: ['#3a4753', '#2b343e'], frame: '#ebe6d8',
  wood: ['#7f5c3c', '#62452c', '#45311f'], woodD: '#2f2217',
  paint: '#2f5b40',                             // verde das portas e portões
  paving: '#a8a295', cobble: '#8f897d', yard: '#a08f74', cinder: '#6f675e',
  water: '#4f7480',
  hedge: ['#5b8541', '#456d33', '#304f25'],
  wheat: ['#d9bb62', '#c29d45', '#a8853a'], soil: '#7b5f41',
  pot: '#b8673f', iron: '#33363b', soot: '#2b2624',
};

// ---------------------------------------------------------------- materiais e peças

// Pátio do lote (s × s menos a margem m); grid: lajes ou calçamento, em fiadas por unidade.
function yard(ctx, s, m, col = PAL.yard, grid = 0) {
  const h = s / 2 - m, c = [G(-h, -h), G(h, -h), G(h, h), G(-h, h)];
  ctx.fillStyle = col; poly(ctx, c); ctx.fill();
  groundFringe(ctx,c);finishFace(ctx,c,'stone');
  if (grid) paveLines(ctx, -h, -h, h, h, grid);
  ctx.strokeStyle = 'rgba(45,40,34,0.3)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
}
function paveLines(ctx, u0, v0, u1, v1, grid) {
  ctx.strokeStyle = 'rgba(55,50,44,0.2)'; ctx.lineWidth = 0.5;
  const nu = Math.max(1, Math.round((u1 - u0) * grid)), nv = Math.max(1, Math.round((v1 - v0) * grid));
  ctx.beginPath();
  for (let i = 1; i < nu; i++) { const u = u0 + ((u1 - u0) * i) / nu, a = G(u, v0), b = G(u, v1); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  for (let j = 1; j < nv; j++) { const v = v0 + ((v1 - v0) * j) / nv, a = G(u0, v), b = G(u1, v); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  ctx.stroke();
}
function lot(ctx, u0, v0, u1, v1, col, grid = 0) {
  ctx.fillStyle = col; poly(ctx, [G(u0, v0), G(u1, v0), G(u1, v1), G(u0, v1)]); ctx.fill();
  if (grid) paveLines(ctx, u0, v0, u1, v1, grid);
}

// Juntas da alvenaria nas duas faces visíveis: fiadas de tijolo (juntas claras, desencontradas) ou
// blocos de pedra maiores. z0 e z1 limitam a faixa (o soco de pedra fica de fora).
function masonry(ctx, k, kind, z0 = 0, z1 = k.h) {
  const rowH = kind === 'stone' ? 4.2 : 2.1, jw = kind === 'stone' ? 9 : 4.4;
  for (const [A, B, lit] of [[k.l, k.b, true], [k.b, k.r, false]]) {
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    if (len < 1) continue;
    ctx.strokeStyle = lit ? 'rgba(236,220,198,0.2)' : 'rgba(210,190,170,0.12)'; ctx.lineWidth = 0.4;
    ctx.beginPath();
    for (let y = z0 + rowH; y < z1 - 0.4; y += rowH) { ctx.moveTo(A.x, A.y - y); ctx.lineTo(B.x, B.y - y); }
    ctx.stroke();
    ctx.strokeStyle = lit ? 'rgba(60,28,18,0.24)' : 'rgba(35,18,12,0.2)';
    ctx.beginPath();
    let j = 0;
    for (let y = z0; y < z1 - 0.4; y += rowH, j++) {
      for (let d = ((j % 2) * jw) / 2 + jw; d < len - 0.6; d += jw) {
        const p = mid(A, B, d / len);
        ctx.moveTo(p.x, p.y - y); ctx.lineTo(p.x, p.y - Math.min(z1, y + rowH));
      }
    }
    ctx.stroke();
  }
}

// Bloco de alvenaria entre (u0, v0) e (u1, v1), de `base` até base + h. Faces visíveis: a da frente
// (L, de l a b, iluminada) e a do lado (R, de b a r, na sombra). plinth: soco de pedra; strings:
// frisos de pedra entre os andares; cornice: cornija no alto.
function block(ctx, u0, v0, u1, v1, h, o = {}) {
  const z = o.base || 0, C = o.colors || PAL.brick;
  const l = G(u0, v1, z), b = G(u1, v1, z), r = G(u1, v0, z), t = G(u0, v0, z);
  const k = { l, b, r, t, h, z };
  ctx.fillStyle = C[0]; poly(ctx, [l, b, up(b, h), up(l, h)]); ctx.fill();
  ctx.fillStyle = C[2]; poly(ctx, [b, r, up(r, h), up(b, h)]); ctx.fill();
  ctx.fillStyle = o.top || shade(C[1], 1.04); poly(ctx, [up(t, h), up(r, h), up(b, h), up(l, h)]); ctx.fill();
  finishFace(ctx,[l,b,up(b,h),up(l,h)],'brick',true);finishFace(ctx,[b,r,up(r,h),up(b,h)],'brick',false);
  if (o.texture !== false) masonry(ctx, k, o.texture || (C === PAL.brick ? 'brick' : 'stone'), o.plinth || 0, h - (o.cornice || 0));
  if (o.plinth) course(ctx, k, 0, o.plinth);
  for (const zz of o.strings || []) course(ctx, k, zz, 0.9);
  if (o.cornice) course(ctx, k, h - o.cornice, o.cornice, true);
  ctx.strokeStyle = 'rgba(30,18,12,0.42)'; ctx.lineWidth = 0.7; poly(ctx, [l, b, r, up(r, h), up(t, h), up(l, h)]); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,236,212,0.2)'; line(ctx, b.x, b.y - 0.5, b.x, b.y - h + 0.5);   // quina iluminada
  return k;
}

// Faixa de pedra nas duas faces (soco, friso, cornija); over: cornija saliente com a sombra embaixo.
function course(ctx, k, z0, hh, over = false) {
  const S = PAL.stone;
  ctx.fillStyle = S[0]; poly(ctx, [up(k.l, z0), up(k.b, z0), up(k.b, z0 + hh), up(k.l, z0 + hh)]); ctx.fill();
  ctx.fillStyle = S[2]; poly(ctx, [up(k.b, z0), up(k.r, z0), up(k.r, z0 + hh), up(k.b, z0 + hh)]); ctx.fill();
  if (over) {
    ctx.strokeStyle = 'rgba(40,30,22,0.45)'; ctx.lineWidth = 0.6;
    line(ctx, k.l.x, k.l.y - z0, k.b.x, k.b.y - z0); line(ctx, k.b.x, k.b.y - z0, k.r.x, k.r.y - z0);
  }
}

// Dois pontos na face 'L' (de l a b) ou 'R' (de b a r): centro a t do comprimento, altura z, largura w.
function span(k, side, t, z, w) {
  const A = side === 'L' ? k.l : k.b, B = side === 'L' ? k.b : k.r;
  const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / len, uy = (B.y - A.y) / len;
  const c = up(mid(A, B, t), z);
  return [{ x: c.x - (ux * w) / 2, y: c.y - (uy * w) / 2 }, { x: c.x + (ux * w) / 2, y: c.y + (uy * w) / 2 }];
}

// Janela de guilhotina: vidro escuro com o céu refletido em cima, caixilho claro com o pinázio e a
// travessa do meio, verga e peitoril de pedra. arch: verga em arco abatido (armazém, fiação).
function sash(ctx, k, side, t, z, w, h, o = {}) {
  const [p0, p1] = span(k, side, t, z, w), lit = side === 'L';
  const q = [p0, p1, up(p1, h), up(p0, h)];
  ctx.strokeStyle='rgba(18,20,23,.55)';ctx.lineWidth=1.8;poly(ctx,q);ctx.stroke();
  ctx.fillStyle = lit ? PAL.glass[0] : PAL.glass[1]; poly(ctx, q); ctx.fill();
  ctx.fillStyle = lit ? 'rgba(178,196,210,0.4)' : 'rgba(150,168,182,0.2)';
  poly(ctx, [up(p0, h * 0.6), up(p1, h * 0.6), up(p1, h), up(p0, h)]); ctx.fill();
  if (w >= 2.5 && h >= 3.5 && o.bars !== false) {
    ctx.strokeStyle = lit ? PAL.frame : shade(PAL.frame, 0.72); ctx.lineWidth = 0.42;
    poly(ctx, q); ctx.stroke();
    const m0 = mid(p0, p1);
    line(ctx, m0.x, m0.y, m0.x, m0.y - h);
    line(ctx, p0.x, p0.y - h / 2, p1.x, p1.y - h / 2);
    if (o.grid) for (let i = 1; i < o.grid; i++) { const a = mid(p0, p1, i / o.grid); line(ctx, a.x, a.y, a.x, a.y - h); line(ctx, p0.x, p0.y - (h * i) / o.grid, p1.x, p1.y - (h * i) / o.grid); }
  }
  ctx.strokeStyle = lit ? PAL.stone[0] : PAL.stone[2]; ctx.lineWidth = 0.95;
  if (o.arch) { const c = up(mid(p0, p1), h); ctx.beginPath(); ctx.moveTo(p0.x, p0.y - h); ctx.quadraticCurveTo(c.x, c.y - w * 0.45, p1.x, p1.y - h); ctx.stroke(); }
  else if (o.lintel !== false) line(ctx, p0.x - 0.3, p0.y - h - 0.6, p1.x + 0.3, p1.y - h - 0.6);
  if (o.sill !== false) { ctx.lineWidth = 0.75; line(ctx, p0.x - 0.4, p0.y + 0.4, p1.x + 0.4, p1.y + 0.4); }
}

// Janela ogival (igreja, capela): o vidro termina em ponta.
function lancet(ctx, k, side, t, z, w, h) {
  const [p0, p1] = span(k, side, t, z, w), lit = side === 'L', top = up(mid(p0, p1), h);
  const q = [p0, p1, up(p1, h * 0.72), top, up(p0, h * 0.72)];
  ctx.fillStyle = lit ? '#2e3a46' : '#232c35'; poly(ctx, q); ctx.fill();
  ctx.strokeStyle = lit ? PAL.stone[0] : PAL.stone[2]; ctx.lineWidth = 0.7; poly(ctx, q); ctx.stroke();
  const m0 = mid(p0, p1); ctx.lineWidth = 0.4; line(ctx, m0.x, m0.y, m0.x, m0.y - h * 0.85);
}

// Porta de almofadas na cor dada, com moldura de pedra; fan: bandeira de vidro em leque em cima.
function door(ctx, k, side, t, w, h, color = PAL.paint, o = {}) {
  const [p0, p1] = span(k, side, t, o.z || 0, w), lit = side === 'L';
  ctx.fillStyle = lit ? color : shade(color, 0.76); poly(ctx, [p0, p1, up(p1, h), up(p0, h)]); ctx.fill();
  ctx.strokeStyle = 'rgba(20,14,10,0.45)'; ctx.lineWidth = 0.4;
  const m0 = mid(p0, p1); line(ctx, m0.x, m0.y, m0.x, m0.y - h);
  if (o.fan) {
    const c = up(m0, h + 0.4), r = w / 2;
    ctx.fillStyle = PAL.glass[0]; ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 0.75, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PAL.frame; ctx.lineWidth = 0.35;
    for (let i = 1; i < 4; i++) { const a = Math.PI + (i * Math.PI) / 4; line(ctx, c.x, c.y, c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * 0.75); }
  }
  ctx.strokeStyle = lit ? PAL.stone[0] : PAL.stone[2]; ctx.lineWidth = 0.85;
  const hh = h + (o.fan ? w * 0.4 + 0.6 : 0);
  ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p0.x, p0.y - hh); ctx.lineTo(p1.x, p1.y - hh); ctx.lineTo(p1.x, p1.y); ctx.stroke();
}

// Fresta estreita de ventilação (celeiro).
function slit(ctx, k, side, t, z, w, h) {
  const [p0, p1] = span(k, side, t, z, w);
  ctx.fillStyle = '#2a1a12'; poly(ctx, [p0, p1, up(p1, h), up(p0, h)]); ctx.fill();
}

// Faixa pintada na cor do dono (letreiro da companhia) na face 'L' ou 'R', de t0 a t1, da altura z
// a z + hh, com dois filetes claros: é assim que se vê de quem é a construção.
function band(ctx, k, side, z, hh, color, t0 = 0.04, t1 = 0.96) {
  const A = side === 'L' ? k.l : k.b, B = side === 'L' ? k.b : k.r, a = mid(A, B, t0), b = mid(A, B, t1);
  const q = [up(a, z), up(b, z), up(b, z + hh), up(a, z + hh)];
  ctx.fillStyle = side === 'L' ? color : shade(color, 0.78); poly(ctx, q); ctx.fill();
  if (hh >= 1.6) {
    ctx.strokeStyle = 'rgba(250,240,215,0.6)'; ctx.lineWidth = 0.4;
    line(ctx, a.x, a.y - z - hh + 0.55, b.x, b.y - z - hh + 0.55); line(ctx, a.x, a.y - z - 0.55, b.x, b.y - z - 0.55);
  }
  ctx.strokeStyle = 'rgba(20,12,8,0.6)'; ctx.lineWidth = 0.5; poly(ctx, q); ctx.stroke();
}

// Linhas paralelas ao beiral numa água do telhado (fiadas de ardósia): de e0→e1 (beiral) a r0→r1.
function courses(ctx, e0, e1, r1, r0, n, col) {
  finishFace(ctx,[e0,e1,r1,r0],'roof');
  ctx.strokeStyle = col; ctx.lineWidth = 0.45; ctx.beginPath();
  for (let i = 1; i < n; i++) { const a = mid(e0, r0, i / n), b = mid(e1, r1, i / n); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  ctx.stroke();
}

// Telhado de quatro águas (escritório, casa de contas, bolsa); hip < 1 alonga a cumeeira. As águas
// de trás primeiro. Devolve as pontas da cumeeira.
function roof(ctx, u0, v0, u1, v1, z, H, o = {}) {
  const C = o.colors || PAL.slate, ridge = o.ridge || (C === PAL.tile ? PAL.tileRidge : PAL.slateRidge);
  const ov = o.over ?? 0.06;
  const U0 = u0 - ov, U1 = u1 + ov, V0 = v0 - ov, V1 = v1 + ov, du = U1 - U0, dv = V1 - V0;
  const along = du >= dv, inset = Math.min(du, dv) * 0.5 * (o.hip ?? 1);
  const l = G(U0, V1, z), f = G(U1, V1, z), r = G(U1, V0, z), t = G(U0, V0, z);
  const vm = (V0 + V1) / 2, um = (U0 + U1) / 2;
  const a = along ? G(U0 + inset, vm, z + H) : G(um, V0 + inset, z + H);
  const b = along ? G(U1 - inset, vm, z + H) : G(um, V1 - inset, z + H);
  const rows = 'rgba(22,25,30,0.34)', n = Math.max(3, Math.round(H * 0.6));
  if (along) {
    ctx.fillStyle = C[2]; poly(ctx, [t, r, b, a]); ctx.fill();
    ctx.fillStyle = C[1]; poly(ctx, [t, l, a]); ctx.fill();
    ctx.fillStyle = C[0]; poly(ctx, [l, f, b, a]); ctx.fill(); courses(ctx, l, f, b, a, n, rows);
    ctx.fillStyle = C[1]; poly(ctx, [f, r, b]); ctx.fill(); courses(ctx, f, r, b, b, n, rows);
  } else {
    ctx.fillStyle = C[2]; poly(ctx, [t, l, b, a]); ctx.fill();
    ctx.fillStyle = C[1]; poly(ctx, [t, r, a]); ctx.fill();
    ctx.fillStyle = C[0]; poly(ctx, [l, f, b]); ctx.fill(); courses(ctx, l, f, b, b, n, rows);
    ctx.fillStyle = C[1]; poly(ctx, [f, r, a, b]); ctx.fill(); courses(ctx, f, r, a, b, n, rows);
  }
  ctx.strokeStyle = ridge; ctx.lineWidth = 1.4; line(ctx, a.x, a.y, b.x, b.y);
  ctx.strokeStyle = 'rgba(20,18,16,0.45)'; ctx.lineWidth = 0.7; poly(ctx, [l, f, r, b, a]); ctx.stroke();
  return { a, b };
}

// Telhado de duas águas com a empena de tijolo (ou de pedra, gableColors) no lado visível. along:
// cumeeira ao longo de u, empena à direita; senão cumeeira ao longo de v, empena na frente.
function gable(ctx, u0, v0, u1, v1, z, H, o = {}) {
  const C = o.colors || PAL.slate, ridge = o.ridge || (C === PAL.tile ? PAL.tileRidge : PAL.slateRidge);
  const ov = o.over ?? 0.05, U0 = u0 - ov, U1 = u1 + ov, V0 = v0 - ov, V1 = v1 + ov;
  const along = o.along ?? (U1 - U0 >= V1 - V0);
  const l = G(U0, V1, z), f = G(U1, V1, z), r = G(U1, V0, z), t = G(U0, V0, z);
  const rows = 'rgba(22,25,30,0.34)', n = Math.max(3, Math.round(H * 0.6));
  let A, B;
  if (along) {
    const vm = (V0 + V1) / 2; A = G(U0, vm, z + H); B = G(U1, vm, z + H);
    ctx.fillStyle = C[2]; poly(ctx, [t, r, B, A]); ctx.fill();
    gableEnd(ctx, G(u1, v1, z), G(u1, v0, z), G(u1, (v0 + v1) / 2, z + H - 0.6), o, false);
    ctx.fillStyle = C[0]; poly(ctx, [l, f, B, A]); ctx.fill(); courses(ctx, l, f, B, A, n, rows);
    ctx.strokeStyle = shade(C[2], 0.8); ctx.lineWidth = 1.1; line(ctx, f.x, f.y, B.x, B.y); line(ctx, B.x, B.y, r.x, r.y);
  } else {
    const um = (U0 + U1) / 2; A = G(um, V0, z + H); B = G(um, V1, z + H);
    ctx.fillStyle = C[2]; poly(ctx, [t, l, B, A]); ctx.fill();
    gableEnd(ctx, G(u0, v1, z), G(u1, v1, z), G((u0 + u1) / 2, v1, z + H - 0.6), o, true);
    ctx.fillStyle = C[1]; poly(ctx, [r, f, B, A]); ctx.fill(); courses(ctx, f, r, A, B, n, rows);
    ctx.strokeStyle = shade(C[2], 0.8); ctx.lineWidth = 1.1; line(ctx, l.x, l.y, B.x, B.y); line(ctx, B.x, B.y, f.x, f.y);
  }
  ctx.strokeStyle = ridge; ctx.lineWidth = 1.4; line(ctx, A.x, A.y, B.x, B.y);
  ctx.strokeStyle = 'rgba(20,18,16,0.42)'; ctx.lineWidth = 0.7; poly(ctx, along ? [l, f, r, B, A] : [l, f, r, A, B]); ctx.stroke();
  return { A, B };
}

// Parede da empena: fiadas de tijolo recortadas pelo triângulo, capa de pedra nas bordas; owl: o
// buraco da coruja no alto (celeiro); oculus: janela redonda.
function gableEnd(ctx, p, q, apex, o, lit) {
  const C = o.gableColors || PAL.brick, tri = [p, q, apex];
  ctx.fillStyle = lit ? C[0] : C[2]; poly(ctx, tri); ctx.fill();
  ctx.save(); poly(ctx, tri); ctx.clip();
  ctx.strokeStyle = lit ? 'rgba(236,220,198,0.2)' : 'rgba(210,190,170,0.12)'; ctx.lineWidth = 0.4; ctx.beginPath();
  const hh = Math.max(p.y, q.y) - apex.y, step = C === PAL.brick ? 2.1 : 4.2;
  for (let y = step; y < hh; y += step) { ctx.moveTo(p.x, p.y - y); ctx.lineTo(q.x, q.y - y); }
  ctx.stroke(); ctx.restore();
  if (o.owl || o.oculus) {
    const c = mid(mid(p, q), apex, 0.45), r = o.owl ? 1.1 : 1.9;
    ctx.fillStyle = '#211812'; ctx.beginPath(); ctx.ellipse(c.x, c.y, r, r * 1.05, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PAL.stone[1]; ctx.lineWidth = 0.6; ctx.stroke();
  }
  ctx.strokeStyle = lit ? PAL.stone[1] : PAL.stone[2]; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(apex.x, apex.y); ctx.lineTo(q.x, q.y); ctx.stroke();
}

// Chaminé de tijolo com capa e potes de barro, de z a z + h, em (u, v).
function stack(ctx, u, v, z, h, o = {}) {
  const w = o.w || 0.06, d = o.d || w;
  block(ctx, u - w, v - d, u + w, v + d, h, { base: z, texture: false, top: '#3b3431' });
  const n = o.pots ?? 2;
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i / (n - 1) - 0.5, p = G(u + k * w * 0.6, v - k * d * 1.3, z + h);
    ctx.fillStyle = PAL.pot; ctx.fillRect(p.x - 0.75, p.y - 2.4, 1.5, 2.4);
    ctx.fillStyle = '#2a2220'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2.4, 0.75, 0.32, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Chaminé alta e redonda da fiação e da mina, afinando para cima, com a boca preta de fuligem.
function tallChimney(ctx, u, v, h, r0 = 3.6, r1 = 2.3) {
  block(ctx, u - 0.1, v - 0.1, u + 0.1, v + 0.1, 7, { colors: PAL.stone, texture: 'stone' });
  const p = G(u, v, 7), top = h - 7;
  const g = ctx.createLinearGradient(p.x - r0, 0, p.x + r0, 0);
  g.addColorStop(0, '#b4644a'); g.addColorStop(0.5, PAL.brick[1]); g.addColorStop(1, PAL.brick[2]);
  const shaft = [{ x: p.x - r0, y: p.y }, { x: p.x + r0, y: p.y }, { x: p.x + r1, y: p.y - top }, { x: p.x - r1, y: p.y - top }];
  ctx.fillStyle = g; poly(ctx, shaft); ctx.fill();
  ctx.save(); poly(ctx, shaft); ctx.clip();
  ctx.strokeStyle = 'rgba(236,220,198,0.16)'; ctx.lineWidth = 0.4; ctx.beginPath();
  for (let y = 2.6; y < top; y += 2.6) { ctx.moveTo(p.x - r0, p.y - y); ctx.lineTo(p.x + r0, p.y - y); }
  ctx.stroke();
  const soot = ctx.createLinearGradient(0, p.y - top, 0, p.y - top * 0.7);
  soot.addColorStop(0, 'rgba(30,24,22,0.85)'); soot.addColorStop(1, 'rgba(30,24,22,0)');
  ctx.fillStyle = soot; ctx.fillRect(p.x - r0, p.y - top, 2 * r0, top * 0.3);
  ctx.restore();
  ctx.strokeStyle = 'rgba(25,15,10,0.5)'; ctx.lineWidth = 0.6; poly(ctx, shaft); ctx.stroke();
  ctx.fillStyle = '#3a2c27'; ctx.fillRect(p.x - r1 - 0.9, p.y - top - 2.6, 2 * r1 + 1.8, 2.8);   // capitel em balanço
  ctx.fillStyle = '#121010'; ctx.beginPath(); ctx.ellipse(p.x, p.y - top - 2.6, r1 + 0.9, 0.9, 0, 0, Math.PI * 2); ctx.fill();
}

// Frontão triangular de pedra no plano da face, de t0 a t1, sobre a altura z; clock: relógio.
function pediment(ctx, k, side, t0, t1, z, h, o = {}) {
  const A = side === 'L' ? k.l : k.b, B = side === 'L' ? k.b : k.r;
  const a = up(mid(A, B, t0), z), b = up(mid(A, B, t1), z), apex = up(mid(A, B, (t0 + t1) / 2), z + h);
  ctx.fillStyle = side === 'L' ? PAL.stone[0] : PAL.stone[2]; poly(ctx, [a, b, apex]); ctx.fill();
  ctx.fillStyle = side === 'L' ? PAL.stone[1] : shade(PAL.stone[2], 0.9);
  poly(ctx, [mid(a, b, 0.12), mid(a, b, 0.88), mid(mid(a, b), apex, 0.78)]); ctx.fill();   // tímpano recuado
  ctx.strokeStyle = PAL.stone[2]; ctx.lineWidth = 0.9; poly(ctx, [a, b, apex]); ctx.stroke();
  if (o.clock) {
    const c = mid(mid(a, b), apex, 0.36), r = Math.min(2.6, h * 0.3);
    ctx.fillStyle = '#f4efe2'; ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2b2a28'; ctx.lineWidth = 0.5; ctx.stroke();
    line(ctx, c.x, c.y, c.x, c.y - r * 0.75); line(ctx, c.x, c.y, c.x + r * 0.55, c.y + r * 0.2);
  }
  return apex;
}

// Coluna de pedra (fuste com luz à esquerda, base e capitel), de pé em p.
function column(ctx, p, h, r = 0.9) {
  ctx.fillStyle = PAL.stone[1]; ctx.fillRect(p.x - r, p.y - h, 2 * r, h);
  ctx.fillStyle = PAL.stone[0]; ctx.fillRect(p.x - r, p.y - h, r * 0.9, h);
  ctx.fillStyle = PAL.stone[2]; ctx.fillRect(p.x + r * 0.4, p.y - h, r * 0.6, h);
  ctx.fillStyle = PAL.stone[0]; ctx.fillRect(p.x - r - 0.4, p.y - h - 0.8, 2 * r + 0.8, 0.9); ctx.fillRect(p.x - r - 0.4, p.y - 0.9, 2 * r + 0.8, 0.9);
}

// Pórtico de entrada com duas colunas, o friso pintado na cor do dono e um frontão pequeno.
function portico(ctx, uc, v1, h, color, w = 0.13, d = 0.15) {
  for (const du of [-w, w]) column(ctx, G(uc + du, v1 + d), h, 0.8);
  const k = block(ctx, uc - w - 0.05, v1, uc + w + 0.05, v1 + d + 0.04, 2, { base: h, colors: PAL.stone, texture: false });
  band(ctx, k, 'L', 0.35, 1.3, color, 0.1, 0.9);
  const a = G(uc - w - 0.06, v1 + d + 0.04, h + 2), b = G(uc + w + 0.06, v1 + d + 0.04, h + 2), apex = G(uc, v1 + d + 0.04, h + 5.6);
  ctx.fillStyle = PAL.stone[0]; poly(ctx, [a, b, apex]); ctx.fill(); ctx.strokeStyle = PAL.stone[2]; ctx.lineWidth = 0.7; ctx.stroke();
}

// Grade de ferro baixa de (u0, v0) a (u1, v1), com balaústres finos.
function railing(ctx, u0, v0, u1, v1, h = 4.5) {
  const a = G(u0, v0), b = G(u1, v1), n = Math.max(2, Math.round(Math.hypot(u1 - u0, v1 - v0) / 0.05));
  ctx.strokeStyle = '#26282b'; ctx.lineWidth = 0.5; ctx.beginPath();
  for (let i = 0; i <= n; i++) { const p = mid(a, b, i / n); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h); }
  ctx.stroke();
  ctx.lineWidth = 0.8; line(ctx, a.x, a.y - h, b.x, b.y - h); ctx.lineWidth = 0.5; line(ctx, a.x, a.y - 1, b.x, b.y - 1);
}

// Lampião a gás num poste de ferro fundido.
function lamp(ctx, p, h = 13) {
  ctx.strokeStyle = '#25272a'; ctx.lineWidth = 1; line(ctx, p.x, p.y, p.x, p.y - h);
  ctx.lineWidth = 0.6; line(ctx, p.x - 1.5, p.y - h + 3.5, p.x + 1.5, p.y - h + 3.5);
  ctx.fillStyle = 'rgba(255,226,150,0.9)';
  poly(ctx, [{ x: p.x - 1.4, y: p.y - h - 0.4 }, { x: p.x + 1.4, y: p.y - h - 0.4 }, { x: p.x + 1.05, y: p.y - h - 3.4 }, { x: p.x - 1.05, y: p.y - h - 3.4 }]); ctx.fill();
  ctx.fillStyle = '#25272a'; poly(ctx, [{ x: p.x - 1.8, y: p.y - h - 3.3 }, { x: p.x + 1.8, y: p.y - h - 3.3 }, { x: p.x, y: p.y - h - 5 }]); ctx.fill();
}

// Barril de madeira com aros de ferro.
function cask(ctx, p, k = 1) {
  const { x, y } = p;
  ctx.fillStyle = '#7d5a39'; ctx.fillRect(x - 2.6 * k, y - 6 * k, 5.2 * k, 6 * k);
  ctx.fillStyle = 'rgba(255,230,190,0.18)'; ctx.fillRect(x - 2.6 * k, y - 6 * k, 1.6 * k, 6 * k);
  ctx.fillStyle = '#9c7650'; ctx.beginPath(); ctx.ellipse(x, y - 6 * k, 2.6 * k, 1.1 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2d2620'; ctx.lineWidth = 0.6; line(ctx, x - 2.6 * k, y - 1.6 * k, x + 2.6 * k, y - 1.6 * k); line(ctx, x - 2.6 * k, y - 4.4 * k, x + 2.6 * k, y - 4.4 * k);
}

// Caixote de tábuas.
function crate(ctx, u, v, w = 0.07, h = 4.5, z = 0) {
  const k = block(ctx, u - w, v - w, u + w, v + w, h, { base: z, colors: ['#9b7a52', '#7f6242', '#5e472e'], texture: false, top: '#a8875e' });
  ctx.strokeStyle = 'rgba(40,26,14,0.55)'; ctx.lineWidth = 0.4;
  line(ctx, k.l.x, k.l.y, k.b.x, k.b.y - h); line(ctx, k.b.x, k.b.y, k.r.x, k.r.y - h);
}

// Sacos de grão empilhados.
function sacks(ctx, p, n = 3) {
  const spots = [[-3.6, 0], [3.6, 0], [0, -2.8], [-7, 1.5], [7, 1.5]].slice(0, n);
  for (const [a, b] of spots) {
    ctx.fillStyle = '#cdb184'; ctx.beginPath(); ctx.ellipse(p.x + a, p.y + b - 2, 3.4, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,66,36,0.6)'; ctx.lineWidth = 0.5; ctx.stroke();
    ctx.fillStyle = '#b39466'; ctx.beginPath(); ctx.ellipse(p.x + a + 1.4, p.y + b - 3.6, 1, 0.7, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Fardo de algodão prensado, com as cintas.
function bale(ctx, u, v, z = 0) {
  const k = block(ctx, u - 0.08, v - 0.06, u + 0.08, v + 0.06, 4.2, { base: z, colors: ['#ebe5d6', '#d3ccbb', '#b4ad9b'], texture: false, top: '#f2ede1' });
  ctx.strokeStyle = '#6b5a45'; ctx.lineWidth = 0.45;
  for (const t of [0.3, 0.7]) { const a = mid(k.l, k.b, t); line(ctx, a.x, a.y, a.x, a.y - 4.2); }
}

// Monte de carvão: preto com faíscas de brilho (antracito).
function coalHeap(ctx, p, rx, ry) {
  ctx.fillStyle = '#1d1c1f'; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2e2e33'; ctx.beginPath(); ctx.ellipse(p.x - rx * 0.25, p.y - ry * 0.35, rx * 0.55, ry * 0.45, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(200,215,235,0.75)';
  for (let i = 0; i < 6; i++) { const a = Math.PI * (1.1 + i * 0.13), r = 0.35 + ((i * 37) % 10) / 20; ctx.fillRect(p.x + Math.cos(a) * rx * r, p.y + Math.sin(a) * ry * r, 0.7, 0.5); }
}

// Sebe viva de (u0, v0) a (u1, v1): moitas arredondadas, com a luz por cima; gap: [t0, t1] sem sebe.
function hedge(ctx, u0, v0, u1, v1, gap = null) {
  const n = Math.max(3, Math.round(Math.hypot(u1 - u0, v1 - v0) / 0.075));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (gap && t > gap[0] && t < gap[1]) continue;
    const p = G(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t), s = 1 + ((i * 7) % 5) * 0.06;
    ctx.fillStyle = PAL.hedge[2]; ctx.beginPath(); ctx.ellipse(p.x, p.y - 1.4, 2.9 * s, 1.9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PAL.hedge[1]; ctx.beginPath(); ctx.ellipse(p.x, p.y - 3.4 * s, 2.7 * s, 2.6 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PAL.hedge[0]; ctx.beginPath(); ctx.ellipse(p.x - 0.9, p.y - 4.4 * s, 1.5 * s, 1.3 * s, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Porteira de cinco travessas entre dois mourões.
function fieldGate(ctx, u0, v0, u1, v1) {
  const a = G(u0, v0), b = G(u1, v1);
  ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.5; line(ctx, a.x, a.y, a.x, a.y - 7); line(ctx, b.x, b.y, b.x, b.y - 7);
  ctx.strokeStyle = '#cfc6b2'; ctx.lineWidth = 0.6;
  for (let i = 1; i <= 5; i++) line(ctx, a.x, a.y - i * 1.15, b.x, b.y - i * 1.15);
  line(ctx, a.x, a.y - 1, b.x, b.y - 5.8);
}

// Bandeirinha parada na cor do dono (no guindaste do cais).
function pennant(ctx, p, h, color) {
  ctx.strokeStyle = '#2c2520'; ctx.lineWidth = 0.9; line(ctx, p.x, p.y, p.x, p.y - h);
  ctx.fillStyle = color; poly(ctx, [{ x: p.x, y: p.y - h }, { x: p.x + 6.5, y: p.y - h + 1.8 }, { x: p.x, y: p.y - h + 3.8 }]); ctx.fill();
  ctx.strokeStyle = 'rgba(20,14,10,0.6)'; ctx.lineWidth = 0.4; ctx.stroke();
}

// Trecho reto de linha férrea ao longo de u, em v (estação e mina): brita, dormentes e dois trilhos.
function trackU(ctx, u0, u1, v) {
  ctx.fillStyle = '#8a8277'; poly(ctx, [G(u0, v - 0.2), G(u1, v - 0.2), G(u1, v + 0.2), G(u0, v + 0.2)]); ctx.fill();
  const n = Math.round((u1 - u0) / 0.14);
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n;
    ctx.fillStyle = '#5d4532'; poly(ctx, [G(u - 0.028, v - 0.16), G(u + 0.028, v - 0.16), G(u + 0.028, v + 0.16), G(u - 0.028, v + 0.16)]); ctx.fill();
  }
  for (const dv of [-0.085, 0.085]) {
    const a = G(u0, v + dv), b = G(u1, v + dv);
    ctx.strokeStyle = '#3c3a38'; ctx.lineWidth = 1.1; line(ctx, a.x, a.y, b.x, b.y);
    ctx.strokeStyle = 'rgba(205,205,200,0.7)'; ctx.lineWidth = 0.4; line(ctx, a.x, a.y - 0.45, b.x, b.y - 0.45);
  }
}

// ---------------------------------------------------------------- construções

// Fileira de casas geminadas ao longo de u: porta e duas janelas por casa, chaminés na cumeeira.
function terrace(ctx, u0, v0, u1, v1, H, n, doors) {
  const k = block(ctx, u0, v0, u1, v1, H, { plinth: 1 });
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, w = 1 / n;
    door(ctx, k, 'L', t - w * 0.22, 3.2, 7.2, doors[i % doors.length]);
    sash(ctx, k, 'L', t + w * 0.2, 2.6, 3.3, 4.8);
    sash(ctx, k, 'L', t, H * 0.58, 3.3, 4.8);
    if (i) { const p = mid(k.l, k.b, i / n); ctx.strokeStyle = 'rgba(40,18,10,0.28)'; ctx.lineWidth = 0.6; line(ctx, p.x, p.y, p.x, p.y - H); }
  }
  sash(ctx, k, 'R', 0.5, H * 0.58, 3, 4.4);
  gable(ctx, u0, v0, u1, v1, H, 8, { along: true });
  for (let i = 0; i <= n; i++) {
    const u = Math.min(u1 - 0.07, Math.max(u0 + 0.07, u0 + ((u1 - u0) * i) / n));
    stack(ctx, u, (v0 + v1) / 2, H + 7, 4.4, { pots: i % n ? 4 : 2, w: 0.05, d: i % n ? 0.11 : 0.07 });
  }
  return k;
}

// Igreja paroquial: nave de pedra cinzenta com janelas ogivais e torre com relógio e agulha.
function church(ctx, u0, v0, len) {
  const S = PAL.grey, tw = 0.36;
  const tk = block(ctx, u0, v0 + 0.06, u0 + tw, v0 + 0.06 + tw, 27, { colors: S, texture: 'stone', strings: [13] });
  lancet(ctx, tk, 'L', 0.5, 3, 2.4, 6.5); lancet(ctx, tk, 'R', 0.5, 22, 2, 3.6); lancet(ctx, tk, 'L', 0.5, 22, 2, 3.6);
  const c = up(mid(tk.l, tk.b), 17.6); ctx.fillStyle = '#efe8d8'; ctx.beginPath(); ctx.arc(c.x, c.y, 2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2b2a28'; ctx.lineWidth = 0.45; ctx.stroke(); line(ctx, c.x, c.y, c.x, c.y - 1.5); line(ctx, c.x, c.y, c.x + 1, c.y + 0.4);
  // agulha de ardósia, com o galo no alto
  const m = tw / 2, uc = u0 + m, vc = v0 + 0.06 + m, z = 27, apex = G(uc, vc, z + 24);
  const L = G(uc - m, vc + m, z), F = G(uc + m, vc + m, z), R = G(uc + m, vc - m, z);
  ctx.fillStyle = PAL.slate[0]; poly(ctx, [L, F, apex]); ctx.fill();
  ctx.fillStyle = PAL.slate[2]; poly(ctx, [F, R, apex]); ctx.fill();
  ctx.strokeStyle = 'rgba(20,18,16,0.45)'; ctx.lineWidth = 0.6; poly(ctx, [L, F, R, apex]); ctx.stroke();
  ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 0.6; line(ctx, apex.x, apex.y, apex.x, apex.y - 3.5); line(ctx, apex.x - 1.4, apex.y - 2.6, apex.x + 1.6, apex.y - 2.6);
  const nk = block(ctx, u0 + tw, v0, u0 + len, v0 + 0.5, 12.5, { colors: S, texture: 'stone', plinth: 1 });
  for (const t of [0.18, 0.42, 0.66, 0.9]) lancet(ctx, nk, 'L', t, 3.4, 2.4, 6.6);
  lancet(ctx, nk, 'R', 0.5, 3, 3.4, 8);
  gable(ctx, u0 + tw, v0, u0 + len, v0 + 0.5, 12.5, 9, { along: true, gableColors: S });
}

// Capela metodista da vila mineira: caixa de tijolo com a empena para a rua e janelas em arco.
function chapel(ctx, u0, v0, u1, v1) {
  const k = block(ctx, u0, v0, u1, v1, 13, { plinth: 1, cornice: 0.9 });
  for (const t of [0.28, 0.72]) sash(ctx, k, 'L', t, 3.5, 3.2, 7.5, { arch: true });
  for (const t of [0.2, 0.4, 0.6, 0.8]) sash(ctx, k, 'R', t, 3.5, 3, 7, { arch: true });
  door(ctx, k, 'L', 0.5, 3.4, 6.5, '#2a2523');
  gable(ctx, u0, v0, u1, v1, 13, 8, { along: false, oculus: true });
}

// Prefeitura com o mercado coberto embaixo (arcos abertos), friso na cor do dono e cúpula do relógio.
function townHall(ctx, uc, vc, color) {
  const u0 = uc - 0.6, v0 = vc - 0.42, u1 = uc + 0.6, v1 = vc + 0.32, H = 18;
  const k = block(ctx, u0, v0, u1, v1, H, { plinth: 1, strings: [8], cornice: 1.4 });
  for (const t of [0.14, 0.38, 0.62, 0.86]) { door(ctx, k, 'L', t, 4.2, 6.4, '#3b3430', { frame: true }); sash(ctx, k, 'L', t, 10, 3.6, 5.6); }
  for (const t of [0.25, 0.75]) { door(ctx, k, 'R', t, 4, 6.4, '#2f2926'); sash(ctx, k, 'R', t, 10, 3.4, 5.6); }
  band(ctx, k, 'L', H - 2.9, 1.5, color, 0.06, 0.94);
  roof(ctx, u0, v0, u1, v1, H, 6, { hip: 0.9 });
  const cu = block(ctx, uc - 0.09, vc - 0.11, uc + 0.09, vc + 0.07, 5.5, { base: H + 4.4, colors: PAL.stone, texture: false });
  const c = up(mid(cu.l, cu.b), 2.8); ctx.fillStyle = '#f4efe2'; ctx.beginPath(); ctx.arc(c.x, c.y, 1.5, 0, Math.PI * 2); ctx.fill();
  const d = G(uc, vc - 0.02, H + 9.9);
  ctx.fillStyle = '#56636b'; ctx.beginPath(); ctx.ellipse(d.x, d.y, 4.4, 3.4, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,18,16,0.5)'; ctx.lineWidth = 0.5; ctx.stroke();
}

// Boca da mina: casa da máquina de tijolo com o janelão em arco, cavalete de madeira com a roda de
// extração, cabos até a casa da máquina, monte de carvão e vagonetes nos trilhos.
function pithead(ctx, uc, vc) {
  tallChimney(ctx, uc - 0.78, vc - 0.72, 58, 2.8, 1.9);
  const e = block(ctx, uc - 0.7, vc - 0.62, uc - 0.2, vc - 0.05, 22, { plinth: 1.2, cornice: 1 });
  sash(ctx, e, 'L', 0.5, 5, 3.8, 12, { arch: true, grid: 3 });
  sash(ctx, e, 'R', 0.5, 7, 3.4, 9, { arch: true });
  gable(ctx, uc - 0.7, vc - 0.62, uc - 0.2, vc - 0.05, 22, 6, { along: false });
  // poço: boca escura sob o cavalete
  const fu = uc + 0.3, fv = vc - 0.18, z = 31;
  lot(ctx, fu - 0.16, fv - 0.16, fu + 0.16, fv + 0.16, '#3a3532');
  ctx.fillStyle = '#121012'; poly(ctx, [G(fu - 0.08, fv - 0.08), G(fu + 0.08, fv - 0.08), G(fu + 0.08, fv + 0.08), G(fu - 0.08, fv + 0.08)]); ctx.fill();
  const apex = G(fu, fv, z), back = G(uc - 0.18, fv, 13);
  ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.6;
  for (const dv of [-0.2, 0.2]) { const f = G(fu + 0.14, fv + dv); line(ctx, f.x, f.y, apex.x, apex.y + 1); }
  ctx.lineWidth = 1.3; line(ctx, G(fu - 0.18, fv + 0.16).x, G(fu - 0.18, fv + 0.16).y, apex.x, apex.y + 1); line(ctx, back.x, back.y, apex.x, apex.y + 2);
  ctx.lineWidth = 0.6; for (const zz of [9, 18]) { const a = G(fu + 0.1, fv - 0.16, zz), b = G(fu + 0.1, fv + 0.16, zz); line(ctx, a.x, a.y, b.x, b.y); }
  // roda de extração no plano u-z, com os raios, e o cabo descendo para a casa da máquina
  const R = 6, ru = R / 35.8, pts = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; pts.push(G(fu + ru * Math.cos(a), fv, z + 2 + R * Math.sin(a))); }
  ctx.strokeStyle = '#3a3633'; ctx.lineWidth = 1.2; poly(ctx, pts); ctx.stroke();
  const wc = G(fu, fv, z + 2); ctx.lineWidth = 0.45; ctx.beginPath();
  for (let i = 0; i < 6; i++) { const p = pts[(i * 10) / 3 | 0]; ctx.moveTo(wc.x, wc.y); ctx.lineTo(p.x, p.y); }
  ctx.stroke();
  ctx.strokeStyle = '#1e1c1a'; ctx.lineWidth = 0.5; const top = pts[5], shaft = G(fu + ru, fv); line(ctx, top.x, top.y, back.x, back.y + 2); line(ctx, pts[0].x, pts[0].y, shaft.x, shaft.y);
  // vagonetes e o monte de carvão
  trackU(ctx, uc - 0.1, uc + 0.85, vc + 0.32);
  for (const u of [uc + 0.15, uc + 0.5]) { const k = block(ctx, u - 0.08, vc + 0.24, u + 0.08, vc + 0.4, 3.4, { base: 1, colors: ['#4c4f55', '#3d4045', '#2d3034'], texture: false, top: '#1d1c1f' }); coalHeap(ctx, up(mid(k.l, k.r), 4.6), 3.6, 1.6); }
  coalHeap(ctx, G(uc + 0.45, vc + 0.68), 15, 9);
}

// Doca do porto: bacia de água com cais de pedra, dois veleiros com os mastros e as velas colhidas,
// armazém alto atrás e um guindaste na quina.
function dock(ctx, uc, vc, color) {
  const w = block(ctx, uc - 0.85, vc - 0.85, uc + 0.85, vc - 0.55, 26, { plinth: 1 });
  for (let f = 0; f < 3; f++) for (const t of [0.12, 0.3, 0.7, 0.88]) sash(ctx, w, 'L', t, 3 + f * 7.6, 3, 4, { arch: true });
  for (let f = 0; f < 3; f++) door(ctx, w, 'L', 0.5, 4.2, 5.4, PAL.wood[1], { z: 2 + f * 7.6, frame: false });
  band(ctx, w, 'L', 23, 2, color, 0.06, 0.94);
  gable(ctx, uc - 0.85, vc - 0.85, uc + 0.85, vc - 0.55, 26, 6, { along: true });
  const B = [uc - 0.85, vc - 0.38, uc + 0.85, vc + 0.85];
  ctx.fillStyle = PAL.water; poly(ctx, [G(B[0], B[1]), G(B[2], B[1]), G(B[2], B[3]), G(B[0], B[3])]); ctx.fill();
  ctx.strokeStyle = 'rgba(220,235,240,0.3)'; ctx.lineWidth = 0.6;
  for (let i = 0; i < 9; i++) { const p = G(B[0] + 0.15 + ((i * 0.37) % 1.5), B[1] + 0.2 + ((i * 0.53) % 1)); line(ctx, p.x - 3, p.y, p.x + 3, p.y - 0.5); }
  ctx.strokeStyle = PAL.stone[1]; ctx.lineWidth = 1.6;
  for (const [a, b] of [[G(B[0], B[1]), G(B[2], B[1])], [G(B[0], B[1]), G(B[0], B[3])], [G(B[2], B[1]), G(B[2], B[3])]]) line(ctx, a.x, a.y, b.x, b.y);
  for (const [v, h1, h2] of [[vc - 0.12, 40, 35], [vc + 0.42, 37, 32]]) ship(ctx, uc - 0.62, uc + 0.48, v, h1, h2);
  const cp = G(uc + 0.75, vc - 0.3);
  ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.4; line(ctx, cp.x, cp.y, cp.x, cp.y - 16);
  const tip = G(uc + 0.55, vc - 0.05, 18); ctx.lineWidth = 1; line(ctx, cp.x, cp.y - 5, tip.x, tip.y); ctx.lineWidth = 0.4; line(ctx, tip.x, tip.y, tip.x, tip.y + 10);
}

// Veleiro atracado ao longo de u: casco escuro com a faixa clara, dois mastros com vergas e velas
// colhidas, e o cordame.
function ship(ctx, u0, u1, v, h1, h2) {
  const b = 0.1, bow = [G(u1 + 0.12, v), G(u1, v + b), G(u0, v + b), G(u0 - 0.04, v), G(u0, v - b), G(u1, v - b)];
  ctx.fillStyle = '#2c241e'; poly(ctx, bow.map((p) => ({ x: p.x, y: p.y + 1 }))); ctx.fill();
  ctx.fillStyle = '#3d3128'; poly(ctx, [G(u1 + 0.12, v, 4), G(u1, v + b, 3.5), G(u0, v + b, 3.5), G(u0, v + b, 0.5), G(u1, v + b, 0.5), G(u1 + 0.12, v, 1)]); ctx.fill();
  ctx.strokeStyle = '#d8cfb6'; ctx.lineWidth = 0.6; line(ctx, G(u0, v + b, 2.4).x, G(u0, v + b, 2.4).y, G(u1, v + b, 2.4).x, G(u1, v + b, 2.4).y);
  ctx.fillStyle = '#8a6c4a'; poly(ctx, [G(u1 + 0.1, v, 4), G(u1, v + b * 0.8, 3.6), G(u0, v + b * 0.8, 3.6), G(u0, v - b * 0.8, 3.6), G(u1, v - b * 0.8, 3.6)]); ctx.fill();
  const bs = G(u1 + 0.12, v, 4), bsTip = G(u1 + 0.42, v, 9);
  ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 0.9; line(ctx, bs.x, bs.y, bsTip.x, bsTip.y);
  for (const [u, h] of [[u0 + (u1 - u0) * 0.68, h1], [u0 + (u1 - u0) * 0.26, h2]]) {
    const foot = G(u, v, 3.6), top = G(u, v, h);
    ctx.strokeStyle = 'rgba(40,32,26,0.55)'; ctx.lineWidth = 0.35;
    line(ctx, top.x, top.y, bsTip.x, bsTip.y); line(ctx, top.x, top.y, G(u0, v, 4).x, G(u0, v, 4).y);
    for (const dv of [-b, b]) { const s = G(u, v + dv, 3.6); line(ctx, top.x, top.y + 3, s.x, s.y); }
    ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 1.1; line(ctx, foot.x, foot.y, top.x, top.y);
    for (const [zz, half] of [[h * 0.42, 0.2], [h * 0.68, 0.16], [h * 0.9, 0.11]]) {
      const a = G(u, v - half, zz), c = G(u, v + half, zz);
      ctx.strokeStyle = '#3a2c20'; ctx.lineWidth = 0.7; line(ctx, a.x, a.y, c.x, c.y);
      ctx.strokeStyle = '#e4dcc6'; ctx.lineWidth = 1.6; line(ctx, a.x + 0.4, a.y + 1, c.x - 0.4, c.y + 1);
    }
  }
}

// Estalagem da esquina: a tabuleta pendurada na cor do dono.
function innSign(ctx, p, color) {
  ctx.strokeStyle = '#26221e'; ctx.lineWidth = 0.7; line(ctx, p.x, p.y, p.x + 5, p.y - 1.4);
  ctx.fillStyle = color; ctx.fillRect(p.x + 2.2, p.y - 0.4, 3.4, 4.2);
  ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 0.4; ctx.strokeRect(p.x + 2.2, p.y - 0.4, 3.4, 4.2);
}

// Chão de cada construção (pátio, calçada, tábuas do cais, ruas e lotes da cidade): na obra ele aparece
// inteiro desde o começo, e só o que sobe do chão é revelado aos poucos (paintIndustrial).
const GROUND = {
  center: (ctx, s) => yard(ctx, s, 0.04, PAL.paving, 3),
  house: (ctx, s) => { yard(ctx, s, 0.05, PAL.yard); lot(ctx, -0.95, 0.3, 0.95, 0.9, PAL.cobble, 6); },
  granary: (ctx, s) => yard(ctx, s, 0.08, PAL.yard),
  storehouse: (ctx, s) => yard(ctx, s, 0.06, PAL.cobble, 5),
  market: (ctx, s) => yard(ctx, s, 0.04, PAL.paving, 4),
  workshop: (ctx, s) => yard(ctx, s, 0.06, PAL.cinder),
  tablethouse: (ctx, s) => yard(ctx, s, 0.05, PAL.paving, 4),
  mill: (ctx, s) => yard(ctx, s, 0.04, PAL.cinder, 2),
  station: (ctx, s) => yard(ctx, s, 0.02, PAL.cinder),
  city: (ctx, s) => {
    yard(ctx, s, 0.04, PAL.cobble, 8);
    for (const uc of [-1.05, 1.05]) for (const vc of [-1.05, 1.05]) lot(ctx, uc - 0.85, vc - 0.85, uc + 0.85, vc + 0.85, '#9a8c74');
  },
  quay(ctx, s) {   // tábuas sobre esteios, quina de pedra e cabeços de ferro
    const h = s / 2 - 0.04;
    for (let i = 0; i < 11; i++) {
      const u = -h + i * ((2 * h) / 11), q = [G(u, -h), G(u, h), G(u + (2 * h) / 11 - 0.02, h), G(u + (2 * h) / 11 - 0.02, -h)];
      ctx.fillStyle = i % 2 ? '#8a7356' : '#7f6a4f'; poly(ctx, q); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,28,16,0.35)'; ctx.lineWidth = 0.4;
    for (let j = 1; j < 6; j++) { const a = G(-h, -h + (2 * h * j) / 6), b = G(h, -h + (2 * h * j) / 6); line(ctx, a.x, a.y, b.x, b.y); }
    ctx.strokeStyle = PAL.stone[1]; ctx.lineWidth = 2.2;
    line(ctx, G(-h, h).x, G(-h, h).y, G(h, h).x, G(h, h).y); line(ctx, G(h, -h).x, G(h, -h).y, G(h, h).x, G(h, h).y);
    for (const [u, v] of [[-0.6, h - 0.06], [0.2, h - 0.06], [h - 0.06, -0.5], [h - 0.06, 0.3]]) {
      const p = G(u, v); ctx.fillStyle = '#1f2124'; ctx.fillRect(p.x - 1, p.y - 3.4, 2, 3.4);
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 3.4, 1.5, 0.7, 0, 0, Math.PI * 2); ctx.fill();
    }
  },
};

const PAINT = {
  // Escritório da companhia: bloco georgiano de três andares, cinco vãos, porta com bandeira em leque
  // sob um pórtico, frontão de pedra com relógio rompendo a cornija; grade de ferro e lampiões.
  center(ctx, s, o) {
    const u0 = -1.12, v0 = -0.98, u1 = 0.98, v1 = 0.52, H = 33;
    const k = block(ctx, u0, v0, u1, v1, H, { plinth: 2.4, strings: [11.4], cornice: 2 });
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      if (t !== 0.5) sash(ctx, k, 'L', t, 3.4, 4.2, 6.2);
      sash(ctx, k, 'L', t, 13.6, 4.2, 7.8); sash(ctx, k, 'L', t, 24, 4.2, 5.6);
    }
    for (const t of [0.2, 0.5, 0.8]) { sash(ctx, k, 'R', t, 3.4, 4.2, 6.2); sash(ctx, k, 'R', t, 13.6, 4.2, 7.8); sash(ctx, k, 'R', t, 24, 4.2, 5.6); }
    door(ctx, k, 'L', 0.5, 4.6, 7.6, PAL.paint, { fan: true });
    roof(ctx, u0, v0, u1, v1, H, 9, { over: 0.05, hip: 0.85 });
    const vm = (v0 + v1) / 2;
    stack(ctx, -0.42, vm, H + 7.5, 6, { pots: 3, w: 0.07, d: 0.15 }); stack(ctx, 0.28, vm, H + 7.5, 6, { pots: 3, w: 0.07, d: 0.15 });
    pediment(ctx, k, 'L', 0.3, 0.7, H, 9, { clock: true });
    portico(ctx, (u0 + u1) / 2, v1, 9.6, o.color);
    railing(ctx, u0 - 0.1, v1 + 0.42, -0.24, v1 + 0.42); railing(ctx, 0.14, v1 + 0.42, u1 + 0.1, v1 + 0.42);
    lamp(ctx, G(-0.24, v1 + 0.44)); lamp(ctx, G(0.14, v1 + 0.44));
  },
  // Casas geminadas de operários: quatro casas de dois andares, portas na cor do dono, calçada.
  house(ctx, s, o) {
    terrace(ctx, -0.94, -0.62, 0.94, 0.28, 17.5, 4, [o.color]);
    lamp(ctx, G(0.82, 0.62), 12);
  },
  // Campo cercado de sebe: trigo maduro em fileiras (só lavrado enquanto em obra), meda de feno,
  // porteira na sebe da frente e o espantalho de casaca na cor do dono.
  farm(ctx, s, o) {
    const h = s / 2 - 0.04, c = [G(-h, -h), G(h, -h), G(h, h), G(-h, h)];
    const dry = Math.min(0.4, (o.salt || 0) * 0.4);
    ctx.fillStyle = PAL.soil; poly(ctx, c); ctx.fill();
    hedge(ctx, -h, -h, h, -h); hedge(ctx, -h, -h, -h, h);
    const tree = G(h - 0.12, -h + 0.06);
    ctx.fillStyle = '#5a4330'; ctx.fillRect(tree.x - 1, tree.y - 10, 2, 10);
    for (const [dx, dy, r, col] of [[0, -16, 7.5, PAL.hedge[2]], [-2, -18, 6, PAL.hedge[1]], [-3.5, -20, 3.4, PAL.hedge[0]]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(tree.x + dx, tree.y + dy, r, r * 0.85, 0, 0, Math.PI * 2); ctx.fill(); }
    const rows = 14, w = (2 * h - 0.16) / rows;
    for (let j = 0; j < rows; j++) {
      const v = -h + 0.08 + (j + 0.5) * w;
      if (!o.complete) {   // lavrado: sulcos escuros
        ctx.strokeStyle = 'rgba(60,42,26,0.55)'; ctx.lineWidth = 0.8;
        const a = G(-h + 0.1, v), b = G(h - 0.1, v); line(ctx, a.x, a.y, b.x, b.y);
        continue;
      }
      const q = [G(-h + 0.08, v - w * 0.36), G(h - 0.08, v - w * 0.36), G(h - 0.08, v + w * 0.36), G(-h + 0.08, v + w * 0.36)];
      ctx.fillStyle = shade(mix(PAL.wheat[0], '#9a9a62', dry), j % 2 ? 1 : 0.96); poly(ctx, q); ctx.fill();
      ctx.strokeStyle = shade(PAL.wheat[2], 1 - dry * 0.3); ctx.lineWidth = 0.5; ctx.beginPath();
      for (let i = 0; i < 22; i++) { const p = G(-h + 0.12 + (i / 22) * (2 * h - 0.24), v); ctx.moveTo(p.x, p.y + 0.6); ctx.lineTo(p.x + 0.3, p.y - 2.4); }
      ctx.stroke();
    }
    const hay = G(-h + 0.32, -h + 0.34);
    ctx.fillStyle = '#c8a95e'; ctx.beginPath(); ctx.ellipse(hay.x, hay.y - 3, 5, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b39250'; poly(ctx, [{ x: hay.x - 5, y: hay.y - 4 }, { x: hay.x + 5, y: hay.y - 4 }, { x: hay.x, y: hay.y - 11 }]); ctx.fill();
    ctx.strokeStyle = 'rgba(90,66,30,0.5)'; ctx.lineWidth = 0.5; ctx.stroke();
    if (o.complete) {   // espantalho
      const p = G(0.1, -0.05);
      ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 0.9; line(ctx, p.x, p.y, p.x, p.y - 13); line(ctx, p.x - 4, p.y - 9.5, p.x + 4, p.y - 9.5);
      ctx.fillStyle = o.color; poly(ctx, [{ x: p.x - 3.6, y: p.y - 10 }, { x: p.x + 3.6, y: p.y - 10 }, { x: p.x + 2.4, y: p.y - 4 }, { x: p.x - 2.4, y: p.y - 4 }]); ctx.fill();
      ctx.fillStyle = '#d8c79a'; ctx.beginPath(); ctx.arc(p.x, p.y - 12, 1.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2e2520'; ctx.fillRect(p.x - 2.2, p.y - 13.8, 4.4, 0.7); ctx.fillRect(p.x - 1.3, p.y - 15.6, 2.6, 1.9);
    }
    hedge(ctx, -h, h, h, h, [0.56, 0.78]); fieldGate(ctx, -h + 2 * h * 0.58, h, -h + 2 * h * 0.76, h);
    hedge(ctx, h, -h, h, h);
  },
  // Celeiro de tijolo: telhado de telha de barro, portas de carroça verdes com a verga pintada na cor
  // do dono, frestas de ventilação e o buraco da coruja na empena; sacos de grão.
  granary(ctx, s, o) {
    const u0 = -0.84, v0 = -0.62, u1 = 0.74, v1 = 0.3, H = 13;
    const k = block(ctx, u0, v0, u1, v1, H, { plinth: 1 });
    for (const t of [0.12, 0.23, 0.77, 0.88]) slit(ctx, k, 'L', t, 4.2, 0.9, 4.2);
    for (const t of [0.3, 0.5, 0.7]) slit(ctx, k, 'R', t, 4.2, 0.9, 4.2);
    const [p0, p1] = span(k, 'L', 0.5, 0, 11);
    ctx.fillStyle = PAL.paint; poly(ctx, [p0, p1, up(p1, 10), up(p0, 10)]); ctx.fill();
    ctx.strokeStyle = 'rgba(15,25,18,0.6)'; ctx.lineWidth = 0.45;
    for (let i = 1; i < 8; i++) { const p = mid(p0, p1, i / 8); line(ctx, p.x, p.y, p.x, p.y - 10); }
    ctx.strokeStyle = '#d8d0b8'; ctx.lineWidth = 0.7;
    for (const [a, b] of [[p0, mid(p0, p1, 0.5)], [mid(p0, p1, 0.5), p1]]) { line(ctx, a.x, a.y - 1.5, b.x, b.y - 8.5); line(ctx, a.x, a.y - 1.5, b.x, b.y - 1.5); line(ctx, a.x, a.y - 8.5, b.x, b.y - 8.5); }
    band(ctx, k, 'L', 10.4, 1.9, o.color, 0.33, 0.67);
    gable(ctx, u0, v0, u1, v1, H, 12, { along: true, colors: PAL.tile, owl: true });
    sacks(ctx, G(0.6, 0.62), 4); sacks(ctx, G(-0.55, 0.62), 2);
  },
  // Armazém de quatro andares: janelas pequenas em arco, portas de carga empilhadas no meio com a viga
  // da talha e o fardo pendurado, letreiro na cor do dono sob o beiral.
  storehouse(ctx, s, o) {
    const u0 = -0.74, v0 = -0.72, u1 = 0.66, v1 = 0.28, H = 29;
    const k = block(ctx, u0, v0, u1, v1, H, { plinth: 1.4 });
    for (let f = 0; f < 4; f++) {
      const z = 2.4 + f * 6.6;
      for (const t of [0.14, 0.3, 0.7, 0.86]) sash(ctx, k, 'L', t, z, 2.8, 3.8, { arch: true });
      for (const t of [0.25, 0.5, 0.75]) sash(ctx, k, 'R', t, z, 2.8, 3.8, { arch: true });
      door(ctx, k, 'L', 0.5, 4.2, 5, PAL.wood[1], { z: z - 0.8, frame: false });
    }
    band(ctx, k, 'L', H - 3.2, 2.2, o.color, 0.08, 0.92);
    gable(ctx, u0, v0, u1, v1, H, 9, { along: true });
    const uc = (u0 + u1) / 2, a = G(uc, v1, H - 1.2), b = G(uc, v1 + 0.26, H - 1.2);
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1.5; line(ctx, a.x, a.y, b.x, b.y);
    ctx.strokeStyle = '#2a2420'; ctx.lineWidth = 0.45; line(ctx, b.x, b.y, b.x, b.y + 13);
    bale(ctx, uc, v1 + 0.26, H - 18.5);
    crate(ctx, 0.5, 0.6); crate(ctx, 0.66, 0.5, 0.06, 3.6); cask(ctx, G(-0.45, 0.62)); cask(ctx, G(-0.3, 0.72), 0.9);
  },
  // Bolsa de mercadorias: salão de pedra com janelões em arco, pórtico de quatro colunas, friso na cor
  // do dono e frontão; claraboia de vidro na cumeeira.
  market(ctx, s, o) {
    const u0 = -0.78, v0 = -0.86, u1 = 0.72, v1 = 0.06, H = 19;
    const k = block(ctx, u0, v0, u1, v1, H, { colors: PAL.stone, plinth: 1.5, cornice: 1.6 });
    for (const t of [0.1, 0.9]) sash(ctx, k, 'L', t, 5, 4, 9, { arch: true });
    for (const t of [0.25, 0.5, 0.75]) sash(ctx, k, 'R', t, 5, 4, 9, { arch: true });
    roof(ctx, u0, v0, u1, v1, H, 6, { hip: 0.9 });
    const sk = block(ctx, -0.32, -0.46, 0.26, -0.3, 3.2, { base: H + 4.2, colors: ['#a9bccb', '#8ea2b2', '#72879a'], texture: false, top: '#c3d3df' });
    ctx.strokeStyle = 'rgba(40,46,52,0.6)'; ctx.lineWidth = 0.4; for (let i = 1; i < 8; i++) { const p = mid(sk.l, sk.b, i / 8); line(ctx, p.x, p.y, p.x, p.y - 3.2); }
    const uc = (u0 + u1) / 2, half = 0.5, pv = v1 + 0.3;
    block(ctx, uc - half - 0.1, v1, uc + half + 0.1, pv + 0.16, 1.2, { colors: PAL.stone, texture: false });
    block(ctx, uc - half - 0.05, v1, uc + half + 0.05, pv + 0.08, 1.2, { base: 1.2, colors: PAL.stone, texture: false });
    for (const du of [-0.42, -0.14, 0.14, 0.42]) column(ctx, G(uc + du, pv, 2.4), H - 4.6, 1);
    const fk = block(ctx, uc - half, v1, uc + half, pv + 0.06, 2.6, { base: H - 2.2, colors: PAL.stone, texture: false });
    band(ctx, fk, 'L', 0.5, 1.6, o.color, 0.05, 0.95);
    gable(ctx, uc - half, v1 - 0.12, uc + half, pv + 0.06, H + 0.4, 6.5, { along: false, gableColors: PAL.stone, over: 0.03 });
  },
  // Oficina de máquinas: galpão de tijolo com o portão grande em arco (a forja acesa lá dentro),
  // janelas de caixilho de ferro, lanternim na cumeeira, chaminé da forja; volante e caldeira no pátio.
  workshop(ctx, s, o) {
    stack(ctx, 0.46, -0.58, 0, 33, { pots: 1, w: 0.08, d: 0.08 });
    const u0 = -0.86, v0 = -0.72, u1 = 0.62, v1 = 0.28, H = 15;
    const k = block(ctx, u0, v0, u1, v1, H, { plinth: 1 });
    const [p0, p1] = span(k, 'L', 0.34, 0, 11);
    const c = up(mid(p0, p1), 9);
    const arch = () => { ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p0.x, p0.y - 8.5); ctx.quadraticCurveTo(c.x, c.y - 5, p1.x, p1.y - 8.5); ctx.lineTo(p1.x, p1.y); ctx.closePath(); };
    ctx.fillStyle = '#1c1612'; arch(); ctx.fill();
    const glow = ctx.createRadialGradient(c.x - 1, c.y + 7.5, 0.5, c.x - 1, c.y + 7.5, 7);
    glow.addColorStop(0, 'rgba(255,170,70,0.95)'); glow.addColorStop(0.4, 'rgba(230,110,40,0.5)'); glow.addColorStop(1, 'rgba(120,40,10,0)');
    ctx.fillStyle = glow; arch(); ctx.fill();
    ctx.strokeStyle = PAL.stone[0]; ctx.lineWidth = 1.1; arch(); ctx.stroke();
    band(ctx, k, 'L', 12.3, 1.6, o.color, 0.16, 0.52);
    for (const t of [0.7, 0.88]) sash(ctx, k, 'L', t, 3.6, 4.6, 7, { grid: 3 });
    for (const t of [0.3, 0.7]) sash(ctx, k, 'R', t, 3.6, 4.2, 7, { grid: 3 });
    const R = gable(ctx, u0, v0, u1, v1, H, 9, { along: true });
    const m = mid(R.A, R.B, 0.45);
    ctx.fillStyle = PAL.wood[1]; ctx.fillRect(m.x - 3, m.y - 3.6, 6, 3.6);
    ctx.strokeStyle = PAL.woodD; ctx.lineWidth = 0.4; for (let i = 1; i < 4; i++) line(ctx, m.x - 3, m.y - i * 0.9, m.x + 3, m.y - i * 0.9);
    ctx.fillStyle = PAL.slate[1]; poly(ctx, [{ x: m.x - 4, y: m.y - 3.4 }, { x: m.x + 4, y: m.y - 3.4 }, { x: m.x, y: m.y - 6 }]); ctx.fill();
    // volante de ferro encostado e uma caldeira deitada no pátio
    const fw = G(0.8, 0.45, 5.5);
    ctx.strokeStyle = '#2e3135'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(fw.x, fw.y, 3.2, 5.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 0.5; for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; line(ctx, fw.x - Math.cos(a) * 3.2, fw.y - Math.sin(a) * 5.5, fw.x + Math.cos(a) * 3.2, fw.y + Math.sin(a) * 5.5); }
    const b0 = G(-0.6, 0.58, 3), b1 = G(0.05, 0.58, 3);
    ctx.strokeStyle = '#3c3f44'; ctx.lineWidth = 6; line(ctx, b0.x, b0.y, b1.x, b1.y);
    ctx.strokeStyle = 'rgba(200,205,212,0.35)'; ctx.lineWidth = 1.2; line(ctx, b0.x, b0.y - 2, b1.x, b1.y - 2);
    ctx.fillStyle = '#2a2c30'; ctx.beginPath(); ctx.ellipse(b1.x + 0.3, b1.y, 1.8, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a4d52'; ctx.lineWidth = 0.9; for (let i = 0; i < 4; i++) { const a = G(-0.75, 0.85 - i * 0.04, i * 0.6), b = G(-0.1, 0.85 - i * 0.04, i * 0.6); line(ctx, a.x, a.y, b.x, b.y); }
  },
  // Casa de contas: três andares estreitos, térreo de pedra rusticada, porta com bandeira em leque e
  // o letreiro da companhia na cor do dono; degraus e grade.
  tablethouse(ctx, s, o) {
    const u0 = -0.6, v0 = -0.8, u1 = 0.56, v1 = 0.16, H = 26;
    const k = block(ctx, u0, v0, u1, v1, H, { cornice: 1.6 });
    course(ctx, k, 0, 8.4);
    ctx.strokeStyle = 'rgba(70,60,48,0.45)'; ctx.lineWidth = 0.4;
    for (const zz of [2.1, 4.2, 6.3]) { line(ctx, k.l.x, k.l.y - zz, k.b.x, k.b.y - zz); line(ctx, k.b.x, k.b.y - zz, k.r.x, k.r.y - zz); }
    door(ctx, k, 'L', 0.5, 3.8, 6.4, '#25221f', { fan: true });
    for (const t of [0.18, 0.82]) sash(ctx, k, 'L', t, 2, 3.8, 5);
    band(ctx, k, 'L', 9, 2.1, o.color, 0.12, 0.88);
    for (const t of [0.18, 0.5, 0.82]) { sash(ctx, k, 'L', t, 12.4, 3.8, 6.2); sash(ctx, k, 'L', t, 19.6, 3.8, 4.6); }
    for (const t of [0.3, 0.7]) { sash(ctx, k, 'R', t, 2, 3.6, 5); sash(ctx, k, 'R', t, 12.4, 3.6, 6.2); sash(ctx, k, 'R', t, 19.6, 3.6, 4.6); }
    roof(ctx, u0, v0, u1, v1, H, 7, { hip: 0.8 });
    stack(ctx, u0 + 0.2, (v0 + v1) / 2, H + 5, 5, { pots: 2, w: 0.06, d: 0.12 }); stack(ctx, u1 - 0.2, (v0 + v1) / 2, H + 5, 5, { pots: 2, w: 0.06, d: 0.12 });
    block(ctx, -0.12, v1, 0.1, v1 + 0.12, 1, { colors: PAL.stone, texture: false });
    railing(ctx, u0, v1 + 0.3, -0.16, v1 + 0.3, 4); railing(ctx, 0.14, v1 + 0.3, u1, v1 + 0.3, 4);
    lamp(ctx, G(-0.16, v1 + 0.32), 11);
  },
  // Cais de canal: tábuas sobre esteios, quina de pedra, cabeços de ferro, guindaste de madeira com a
  // carga no gancho e a bandeirinha do dono; caixotes, barris e carvão.
  quay(ctx, s, o) {
    coalHeap(ctx, G(-0.55, -0.15), 9, 5.5);
    const post = G(-0.45, -0.45), tip = G(0.45, -0.15, 30), z = 30;
    ctx.fillStyle = '#5a5248'; ctx.beginPath(); ctx.ellipse(post.x, post.y - 2, 2.8, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 2.2; line(ctx, post.x, post.y, post.x, post.y - z);
    ctx.lineWidth = 1.6; line(ctx, post.x, post.y - 6, tip.x, tip.y);
    ctx.strokeStyle = '#2a2420'; ctx.lineWidth = 0.5; line(ctx, post.x, post.y - z, tip.x, tip.y); line(ctx, tip.x, tip.y, tip.x, tip.y + 13);
    crate(ctx, 0.45, -0.15, 0.06, 4, 13);
    pennant(ctx, up(post, z), 6, o.color);
    crate(ctx, 0.15, -0.55); crate(ctx, 0.32, -0.6, 0.06, 3.6); crate(ctx, 0.22, -0.4, 0.05, 3);
    cask(ctx, G(-0.75, 0.25)); cask(ctx, G(-0.6, 0.38), 0.9);
  },
  // Fiação de algodão: cinco andares de janelas pequenas em fileira, letreiro na cor do dono sob a
  // cornija, torre da escada com a cúpula do sino, casa da máquina a vapor com o janelão em arco e a
  // chaminé alta e solta (a fumaça escura vem do renderizador); fardos de algodão no pátio.
  mill(ctx, s, o) {
    tallChimney(ctx, 1.14, -1.1, 92);
    const u0 = -1.28, v0 = -1.0, u1 = 0.82, v1 = 0.12, H = 46;
    const k = block(ctx, u0, v0, u1, v1, H, { plinth: 2, cornice: 1.6 });
    for (let f = 0; f < 5; f++) {
      const z = 3.4 + f * 8.4;
      for (let i = 0; i < 10; i++) sash(ctx, k, 'L', (i + 0.5) / 10, z, 2.6, 5, { arch: true, sill: false, bars: false });
      for (let i = 0; i < 5; i++) sash(ctx, k, 'R', (i + 0.5) / 5, z, 2.6, 5, { arch: true, sill: false, bars: false });
    }
    band(ctx, k, 'L', H - 4.6, 2.6, o.color, 0.05, 0.95);
    gable(ctx, u0, v0, u1, v1, H, 7, { along: true, over: 0.04 });
    const e = block(ctx, 0.82, -0.66, 1.3, 0.1, 30, { plinth: 1.5, cornice: 1.2 });
    sash(ctx, e, 'R', 0.5, 5, 5, 17, { arch: true, grid: 3 });
    sash(ctx, e, 'L', 0.5, 7, 4, 13, { arch: true, grid: 2 });
    gable(ctx, 0.82, -0.66, 1.3, 0.1, 30, 7, { along: false });
    const tk = block(ctx, -0.98, 0.12, -0.62, 0.38, 54, { plinth: 2, cornice: 1.2 });
    door(ctx, tk, 'L', 0.5, 4, 7.4, PAL.paint);
    for (let f = 1; f < 6; f++) sash(ctx, tk, 'L', 0.5, 3 + f * 8.6, 2.4, 4.4, { arch: true, bars: false });
    for (let f = 1; f < 6; f++) sash(ctx, tk, 'R', 0.5, 3 + f * 8.6, 2.2, 4.4, { arch: true, bars: false });
    roof(ctx, -0.98, 0.12, -0.62, 0.38, 54, 4, { over: 0.04 });
    const cu = G(-0.8, 0.25, 58);
    ctx.strokeStyle = '#e6dfcd'; ctx.lineWidth = 0.9; for (const dx of [-2.2, 2.2]) line(ctx, cu.x + dx, cu.y, cu.x + dx, cu.y - 4.5);
    ctx.fillStyle = '#3e4a52'; ctx.beginPath(); ctx.ellipse(cu.x, cu.y - 4.6, 3.4, 2.6, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b08a3e'; ctx.beginPath(); ctx.arc(cu.x, cu.y - 2.6, 0.9, 0, Math.PI * 2); ctx.fill();
    for (const [u, v, z] of [[-0.3, 0.42, 0], [-0.12, 0.42, 0], [-0.21, 0.42, 4.2], [0.12, 0.55, 0], [0.3, 0.55, 0]]) bale(ctx, u, v, z);
  },
  // Estação: casa de tijolo com cantaria, plataforma de pedra, cobertura de ferro fundido sobre a
  // plataforma com a sanefa recortada na cor do dono, a linha na frente e o sinal de disco na ponta.
  station(ctx, s, o) {
    const k = block(ctx, -0.84, -0.96, 0.74, -0.34, 15, { plinth: 1, cornice: 1.2 });
    for (const t of [0.3, 0.7]) door(ctx, k, 'L', t, 3.6, 7.4, PAL.paint, { fan: true });
    for (const t of [0.1, 0.5, 0.9]) sash(ctx, k, 'L', t, 3, 3.6, 6.4);
    for (const t of [0.3, 0.7]) sash(ctx, k, 'R', t, 3, 3.6, 6.4);
    roof(ctx, -0.84, -0.96, 0.74, -0.34, 15, 6, { hip: 0.9 });
    stack(ctx, -0.5, -0.65, 19, 5, { pots: 2 }); stack(ctx, 0.4, -0.65, 19, 5, { pots: 2 });
    const p = block(ctx, -0.98, -0.34, 0.98, 0.24, 2.8, { colors: PAL.stone, texture: 'stone', top: '#c9c1ad' });
    ctx.strokeStyle = '#f0ead8'; ctx.lineWidth = 0.9; line(ctx, p.l.x, p.l.y - 2.8, p.b.x, p.b.y - 2.8);
    for (const u of [-0.72, -0.24, 0.24, 0.72]) { const c = G(u, 0.12, 2.8); ctx.strokeStyle = '#2f3236'; ctx.lineWidth = 1.1; line(ctx, c.x, c.y, c.x, c.y - 10.6); }
    const e0 = G(-0.98, -0.34, 15.2), e1 = G(0.98, -0.34, 15.2), f1 = G(0.98, 0.22, 13.4), f0 = G(-0.98, 0.22, 13.4);
    ctx.fillStyle = 'rgba(120,138,150,0.92)'; poly(ctx, [e0, e1, f1, f0]); ctx.fill();
    ctx.strokeStyle = 'rgba(40,44,50,0.65)'; ctx.lineWidth = 0.45;
    for (let i = 1; i < 12; i++) { const a = mid(e0, e1, i / 12), b = mid(f0, f1, i / 12); line(ctx, a.x, a.y, b.x, b.y); }
    ctx.strokeStyle = 'rgba(225,235,240,0.35)'; ctx.lineWidth = 0.6; line(ctx, mid(e0, f0, 0.3).x, mid(e0, f0, 0.3).y, mid(e1, f1, 0.3).x, mid(e1, f1, 0.3).y);
    ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(f0.x, f0.y);
    const n = 16; for (let i = 0; i <= n; i++) { const q = mid(f0, f1, i / n); ctx.lineTo(q.x, q.y); }
    for (let i = n; i >= 0; i--) { const q = mid(f0, f1, i / n); ctx.lineTo(q.x, q.y + (i % 2 ? 2.2 : 1.2)); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(20,12,8,0.55)'; ctx.lineWidth = 0.4; ctx.stroke();
    trackU(ctx, -1, 1, 0.56);
    const sg = G(0.88, 0.86);
    ctx.strokeStyle = '#2b2d30'; ctx.lineWidth = 1; line(ctx, sg.x, sg.y, sg.x, sg.y - 20);
    ctx.fillStyle = '#b8352a'; ctx.beginPath(); ctx.arc(sg.x + 2.4, sg.y - 18, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f2ecdc'; ctx.lineWidth = 0.4; ctx.stroke();
  },
  // Cidade inglesa: ruas de pedra em cruz e quatro quarteirões. Igreja com agulha, casas geminadas,
  // prefeitura com cúpula; na vila mineira (city.kind 'colliery'), a capela e a boca da mina com a
  // roda; no porto ('port'), a doca com os veleiros. cityVariant troca os quarteirões de lugar.
  city(ctx, s, o, b) {
    const kind = (b && b.city && b.city.kind) || (o.cityVariant >= 20 ? 'port' : o.cityVariant >= 10 ? 'colliery' : 'town');
    const variant = (o.cityVariant || 0) % 10, flip = variant === 1;
    const Q = 1.05;
    const lots = { BL: [-Q, -Q], BR: [Q, -Q], FL: [-Q, Q], FR: [Q, Q] };
    const doors = [PAL.paint, '#2a2523', o.color, '#5b2a22'];
    const quarter = {
      church: (uc, vc) => {
        church(ctx, uc - 0.8, vc - 0.36, 1.55);
        for (let i = 0; i < 6; i++) { const p = G(uc - 0.55 + i * 0.22, vc + 0.42 + (i % 2) * 0.16); ctx.fillStyle = '#b9b3a4'; ctx.fillRect(p.x - 0.8, p.y - 2.6, 1.6, 2.6); }
        const y = G(uc + 0.62, vc + 0.55); ctx.fillStyle = '#2f4a2a'; ctx.beginPath(); ctx.ellipse(y.x, y.y - 6, 4, 6.5, 0, 0, Math.PI * 2); ctx.fill();
      },
      chapel: (uc, vc) => { chapel(ctx, uc - 0.5, vc - 0.62, uc + 0.4, vc + 0.3); terrace(ctx, uc - 0.8, vc + 0.48, uc + 0.8, vc + 0.82, 12, 4, doors); },
      terraces: (uc, vc) => { terrace(ctx, uc - 0.8, vc - 0.8, uc + 0.8, vc - 0.3, 15, 4, doors); terrace(ctx, uc - 0.8, vc + 0.22, uc + 0.8, vc + 0.72, 13, 4, doors.slice(1)); },
      pithead: (uc, vc) => pithead(ctx, uc, vc),
      hall: (uc, vc) => { townHall(ctx, uc, vc - 0.22, o.color); lamp(ctx, G(uc - 0.4, vc + 0.55)); lamp(ctx, G(uc + 0.4, vc + 0.55)); },
      dock: (uc, vc) => dock(ctx, uc, vc, o.color),
      inn: (uc, vc) => {
        terrace(ctx, uc - 0.8, vc - 0.8, uc + 0.8, vc - 0.3, 14, 4, doors);
        const k = terrace(ctx, uc - 0.8, vc + 0.12, uc + 0.5, vc + 0.62, 16, 3, doors.slice(2));
        innSign(ctx, up(mid(k.l, k.b, 0.9), 10), o.color);
      },
    };
    const back = kind === 'colliery' ? ['chapel', 'pithead'] : ['church', 'terraces'];
    const front = kind === 'port' ? ['dock', 'inn'] : ['hall', 'inn'];
    if (flip && kind !== 'colliery') back.reverse();   // na vila mineira a mina fica sempre no mesmo canto (a fumaça vem de industrialAnchors)
    quarter[back[0]](...lots.BL); quarter[back[1]](...lots.BR);
    quarter[front[0]](...lots.FL); quarter[front[1]](...lots.FR);
  },
  // Trilho em obra: dormentes soltos e um monte de trilhos de ferro (mais dormentes com o progresso).
  rail(ctx, s, o) {
    const n = 2 + Math.round(Math.min(1, o.progress || 0) * 4);
    const spots = [[-0.26, 0.2, 0.1], [0.05, 0.24, -0.15], [0.3, 0.12, 0.2], [-0.05, -0.02, 1.2], [0.24, -0.12, 0.9], [-0.3, -0.18, 0.4]];
    for (const [u, v, a] of spots.slice(0, n)) {
      const ca = Math.cos(a), sa = Math.sin(a), L = 0.17, W = 0.03;
      const q = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([x, y]) => G(u + x * ca - y * sa, v + x * sa + y * ca));
      ctx.fillStyle = '#5d4532'; poly(ctx, q); ctx.fill(); ctx.strokeStyle = 'rgba(30,20,12,0.5)'; ctx.lineWidth = 0.4; ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const v = -0.34 + (i % 2) * 0.05, z = i * 0.9, a = G(-0.38, v, z), b = G(0.34, v, z);
      ctx.strokeStyle = '#34363a'; ctx.lineWidth = 1.3; line(ctx, a.x, a.y, b.x, b.y);
      ctx.strokeStyle = 'rgba(205,205,200,0.6)'; ctx.lineWidth = 0.4; line(ctx, a.x, a.y - 0.5, b.x, b.y - 0.5);
    }
  },
};

// Desenha a construção `b` no estilo 'industrial' (sprites.js) ou devolve false para usar a arte comum.
// Em obra, a mesma figura aparece de baixo para cima conforme o progresso; o andaime vem de sprites.js.
// O trilho pronto não tem desenho aqui: ele vira camada do mapa (terrain.js).
export function paintIndustrial(ctx, b, o, prog) {
  const fn = PAINT[b.type];
  if (!fn) return false;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (b.type === 'rail') { if (!o.complete) fn(ctx, b.size, o, b); return true; }
  if (b.type !== 'farm') shadow(ctx, 3, b.size * TH * 0.3, b.size * TW * 0.34, b.size * TH * 0.17, 0.12);
  const ground = GROUND[b.type];
  if (ground) ground(ctx, b.size); else if (!o.complete && b.type !== 'farm') yard(ctx, b.size, 0.08, PAL.yard);
  if (o.complete || b.type === 'farm') { fn(ctx, b.size, o, b); return true; }
  const H = b.size * TH + 80;
  ctx.save();
  ctx.beginPath(); ctx.rect(-400, b.size * TH * 0.6 - H * prog, 800, H * prog + 200); ctx.clip();
  fn(ctx, b.size, o, b);
  ctx.restore();
  return true;
}

// Pontos que o renderizador anima por quadro (px de sprite, origem no centro do terreno): flag é o pé
// do mastro da bandeirinha no telhado, smoke a fumaça clara de chaminé de casa, soot a fumaça escura
// das chaminés de fábrica e de mina, fire os focos de incêndio e boat a barcaça atracada no cais.
export function industrialAnchors(type, s, kind) {
  const P = (u, v, z) => G(u, v, z);
  const fire = (pts) => pts.map(([u, v, z]) => P(u, v, z));
  switch (type) {
    case 'center': return { flag: { ...P(-0.07, -0.23, 41.5), h: 13 }, smoke: P(0.28, -0.23, 49), fire: fire([[-0.8, 0.3, 28], [0.7, -0.5, 28], [-0.1, -0.2, 40]]) };
    case 'house': return { smoke: P(-0.47, -0.17, 31), fire: fire([[-0.6, 0.1, 20], [0.6, -0.2, 20], [0, -0.17, 25]]) };
    case 'farm': case 'rail': return {};
    case 'granary': return { fire: fire([[-0.5, 0.1, 15], [0.5, -0.3, 15], [0, -0.16, 22]]) };
    case 'storehouse': return { fire: fire([[-0.5, 0.1, 30], [0.5, -0.4, 30], [0, -0.22, 36]]) };
    case 'market': return { flag: { ...P(-0.03, 0.42, 25.6), h: 11 }, fire: fire([[-0.5, -0.1, 20], [0.5, -0.5, 20], [0, -0.4, 25]]) };
    case 'workshop': return { smoke: P(0.46, -0.58, 36), fire: fire([[-0.6, 0, 16], [0.4, -0.4, 16], [-0.1, -0.22, 23]]) };
    case 'tablethouse': return { smoke: P(-0.4, -0.32, 38), fire: fire([[-0.4, 0, 27], [0.4, -0.5, 27], [0, -0.32, 32]]) };
    case 'quay': return { boat: P(0.5, 0.62, 0), fire: fire([[-0.5, -0.4, 4], [0.4, -0.5, 4], [-0.55, -0.15, 8]]) };
    case 'mill': return { flag: { ...P(-0.8, 0.25, 65), h: 10 }, soot: [{ ...P(1.14, -1.1, 95), k: 1.7 }], fire: fire([[-0.9, -0.4, 46], [0.5, -0.6, 46], [-0.2, -0.44, 52]]) };
    case 'station': return { flag: { ...P(-0.05, -0.65, 21), h: 11 }, smoke: P(0.4, -0.65, 26.4), fire: fire([[-0.6, -0.6, 16], [0.5, -0.7, 16], [0, -0.65, 20]]) };
    case 'city': {
      const a = { fire: fire([[-1.2, -0.8, 18], [1, -1.2, 18], [0.9, 1, 16]]), smoke: P(1.05, 0.5, 28) };
      if (kind === 'colliery') a.soot = [{ ...P(1.05 - 0.78, -1.05 - 0.72, 61), k: 1.4 }];
      if (kind !== 'port') a.flag = { ...P(-1.05, 0.81, 29.3), h: 12 };
      return a;
    }
    default: return null;
  }
}

const SIZES = { center: 3, mill: 3, city: 4, rail: 1 };
const thumbs = new Map();
// Miniatura de uma construção 'industrial' ou de um dos veículos (locomotive, barge, cart), para os
// botões e painéis; null para tipos sem desenho próprio.
export function industrialThumbnail(type, color = '#8a7a55') {
  const vehicle = VEHICLES[type];
  if (!PAINT[type] && !vehicle) return null;
  const key = type + ':' + color + (vehicle ? ':' + trainMaterialRevision()+':'+regionalRevision() : '');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas');
  c.width = 128; c.height = 112;
  const x = c.getContext('2d');
  x.lineJoin = 'round'; x.lineCap = 'round';
  if (vehicle) { x.translate(vehicle.x, vehicle.y); x.scale(vehicle.k, vehicle.k); vehicle.paint(x, color); }
  else {
    const size = SIZES[type] || 2, k = Math.min(1.5, 96 / (size * TW));
    x.translate(64, type === 'mill' ? 92 : 80); x.scale(k, k);
    if (GROUND[type]) GROUND[type](x, size);
    PAINT[type](x, size, { complete: true, progress: 1, color, shape: 'square' });
  }
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

// ---------------------------------------------------------------- veículos

// Projeção dos veículos: f para a frente, r para a direita, u para cima; θ = dir × 45°, na mesma
// vista 2:1 das figuras (figures.js): a direção 1 corre ao longo do eixo x do mundo e a 3 ao longo do
// y, como os trilhos. d é a profundidade (maior = mais perto da câmera).
function proj(dir) {
  const th = dir * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const P = (f, r, u = 0) => { const hx = f * ct - r * st, hy = f * st + r * ct; return { x: hx, y: hy * 0.5 - u, d: hy }; };
  P.ct = ct; P.st = st;
  return P;
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

// Caixa reta no espaço do veículo: só as faces voltadas para a câmera e a de cima; a luz vem da
// esquerda da tela. Devolve o lado comprido visível (r) para as janelas.
function box3(ctx, P, f0, f1, r0, r1, u0, u1, col, o = {}) {
  const q = (pts) => pts.map(([f, r, u]) => P(f, r, u));
  const faces = [];
  if (P.st > 0.01) faces.push([q([[f1, r0, u0], [f1, r1, u0], [f1, r1, u1], [f1, r0, u1]]), P.ct]);
  if (P.st < -0.01) faces.push([q([[f0, r0, u0], [f0, r1, u0], [f0, r1, u1], [f0, r0, u1]]), -P.ct]);
  if (P.ct > 0.01) faces.push([q([[f0, r1, u0], [f1, r1, u0], [f1, r1, u1], [f0, r1, u1]]), -P.st]);
  if (P.ct < -0.01) faces.push([q([[f0, r0, u0], [f1, r0, u0], [f1, r0, u1], [f0, r0, u1]]), P.st]);
  for (const [pts, nx] of faces) {
    const ys=pts.map(p=>p.y),g=ctx.createLinearGradient(0,Math.min(...ys),0,Math.max(...ys)+.01);
    g.addColorStop(0,shade(col,1.12-.17*nx));g.addColorStop(1,shade(col,.78-.13*nx));ctx.fillStyle=g;poly(ctx,pts);ctx.fill();
    ctx.save();poly(ctx,pts);ctx.clip();ctx.fillStyle='rgba(233,211,169,.12)';
    for(let j=0;j<18;j++){const t=((j*7)%19)/19,u=((j*11)%23)/23;const a=pts[0],b=pts[1],d=pts[3];ctx.fillRect(a.x+(b.x-a.x)*t+(d.x-a.x)*u,a.y+(b.y-a.y)*t+(d.y-a.y)*u,.45,.35);}ctx.restore();
  }
  const top = q([[f0, r0, u1], [f1, r0, u1], [f1, r1, u1], [f0, r1, u1]]);
  ctx.fillStyle = o.top || shade(col, 1.12); poly(ctx, top); ctx.fill();
  for(const [pts] of faces) vehicleFinish(ctx,pts,o.material||'metal');
  vehicleFinish(ctx,top,o.material||'metal');
  if (o.edge !== false) {
    ctx.strokeStyle = 'rgba(18,14,10,0.5)'; ctx.lineWidth = 0.45;
    for (const [pts] of faces) { poly(ctx, pts); ctx.stroke(); }
    poly(ctx, top); ctx.stroke();
  }
  return P.ct >= 0 ? r1 : r0;
}

// Quadro na face comprida visível (r fixo), de f0 a f1 e de u0 a u1: janelas, frisos, painéis.
function sideRect(ctx, P, r, f0, f1, u0, u1, col) {
  if (Math.abs(P.ct) < 0.05) return;
  ctx.fillStyle = col; poly(ctx, [P(f0, r, u0), P(f1, r, u0), P(f1, r, u1), P(f0, r, u1)]); ctx.fill();
}

// Finishing follows each projected face, so seams and grain turn with the vehicle.
// Executed only when a directional sprite is cached, never per animation frame.
function vehicleFinish(ctx,pts,material='metal'){
  if(pts.length!==4)return;
  const [a,b,c,d]=pts,at=(u,v)=>({x:(a.x*(1-u)+b.x*u)*(1-v)+(d.x*(1-u)+c.x*u)*v,y:(a.y*(1-u)+b.y*u)*(1-v)+(d.y*(1-u)+c.y*u)*v});
  const width=Math.hypot(b.x-a.x,b.y-a.y),height=Math.hypot(d.x-a.x,d.y-a.y);
  if(width<2||height<1)return;
  ctx.save();poly(ctx,pts);ctx.clip();
  finishFace(ctx,pts,material);paintTransportMaterial(ctx,pts,material==='wood'?'wood':'iron');
  ctx.lineWidth=.22;
  for(let i=0;i<Math.min(100,Math.ceil(width*height));i++){
    const u=((i*37)%101)/101,v=((i*61)%103)/103,p=at(u,v),q=at(Math.min(1,u+(material==='wood'?.15:.035)),v);
    ctx.strokeStyle=i%3?'rgba(18,22,22,.14)':'rgba(255,230,181,.2)';line(ctx,p.x,p.y,q.x,q.y);
  }
  if(material==='wood'){
    for(let i=1;i<Math.ceil(height/1.8);i++){const v=i/Math.ceil(height/1.8),p=at(0,v),q=at(1,v);ctx.strokeStyle='rgba(26,18,12,.45)';ctx.lineWidth=.3;line(ctx,p.x,p.y,q.x,q.y);}
  }else if(height>3&&width>5){
    for(const v of [.12,.87])for(let i=0;i<=Math.floor(width/2.5);i++){
      const p=at(.07+.86*i/Math.max(1,Math.floor(width/2.5)),v);
      ctx.fillStyle='rgba(14,18,21,.65)';ctx.beginPath();ctx.arc(p.x,p.y,.24,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='rgba(240,220,177,.5)';ctx.fillRect(p.x-.15,p.y-.22,.22,.15);
    }
  }
  ctx.restore();
}

// Cilindro deitado ao longo de f (caldeira): corpo com degradê de luz em cima e a tampa da ponta
// voltada para a câmera.
function cylF(ctx, P, f0, f1, R, uc, col, o = {}) {
  const rc = o.r || 0, ring = (f) => Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return P(f, rc + R * Math.cos(a), uc + R * Math.sin(a)); });
  const pts = hull([...ring(f0), ...ring(f1)]);
  let y0 = Infinity, y1 = -Infinity; for (const p of pts) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, shade(col, 1.3)); g.addColorStop(0.4, col); g.addColorStop(1, shade(col, 0.6));
  ctx.fillStyle = g; poly(ctx, pts); ctx.fill();
  ctx.save();poly(ctx,pts);ctx.clip();
  for(let j=0;j<36;j++){
    const angle=j*Math.PI*2/36,a=P(f0,rc+R*Math.cos(angle),uc+R*Math.sin(angle)),b=P(f1,rc+R*Math.cos(angle),uc+R*Math.sin(angle));
    ctx.strokeStyle=j%3?'rgba(13,24,24,.10)':'rgba(232,218,176,.18)';ctx.lineWidth=.25;line(ctx,a.x,a.y,b.x,b.y);
  }ctx.restore();
  ctx.strokeStyle = 'rgba(15,12,10,0.55)'; ctx.lineWidth = 0.5; ctx.stroke();
  const cap = P.st > 0.05 ? f1 : P.st < -0.05 ? f0 : null;
  if (cap !== null && o.cap !== false) { ctx.fillStyle = o.capColor || shade(col, 0.82); poly(ctx, ring(cap)); ctx.fill(); ctx.stroke(); }
  return cap;
}

// Cinta (de latão, na caldeira) só na metade voltada para a câmera.
function hoop(ctx, P, f, R, uc, col, w = 0.8) {
  if (Math.abs(P.ct) < 0.1) return;   // de frente ou de costas, a cinta fica atrás da caixa de fumaça ou da fornalha
  const a0 = P.ct > 0 ? -Math.PI / 2 : Math.PI / 2;
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
  for (let i = 0; i <= 12; i++) { const a = a0 + (i / 12) * Math.PI, p = P(f, R * Math.cos(a), uc + R * Math.sin(a)); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
  ctx.stroke();
}

// Cilindro em pé (chaminé, domo), de u0 a u1, afinando de R0 a R1.
function cylU(ctx, P, f, r, u0, u1, R0, R1, col) {
  const b = P(f, r, u0), t = P(f, r, u1);
  const g = ctx.createLinearGradient(b.x - R0, 0, b.x + R0, 0);
  g.addColorStop(0, shade(col, 1.35)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, 0.6));
  ctx.fillStyle = g; poly(ctx, [{ x: b.x - R0, y: b.y }, { x: b.x + R0, y: b.y }, { x: t.x + R1, y: t.y }, { x: t.x - R1, y: t.y }]); ctx.fill();
  ctx.fillStyle = shade(col, 0.45); ctx.beginPath(); ctx.ellipse(t.x, t.y, R1, R1 * 0.5, 0, 0, Math.PI * 2); ctx.fill();
}

// Roda de ferro no plano f-u, encostada no chão; os raios giram com spin quando a roda não está de perfil.
function wheel3(ctx, P, fc, rw, R, spin, o = {}) {
  const pts = Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return P(fc + R * Math.cos(a), rw, R + R * Math.sin(a)); });
  ctx.fillStyle = o.color || '#2b2826'; poly(ctx, pts);
  const inner=Array.from({length:32},(_,i)=>{const a=i/32*Math.PI*2;return P(fc+R*.78*Math.cos(a),rw,R+R*.78*Math.sin(a));});
  ctx.moveTo(inner[0].x,inner[0].y);for(const p of inner.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.fill('evenodd');
  ctx.strokeStyle = o.rim || '#5c564f'; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.strokeStyle='rgba(212,200,166,.55)';ctx.lineWidth=.24;ctx.stroke();
  const c = P(fc, rw, R);
  if (Math.abs(P.ct) > 0.25 && R > 2.4) {
    ctx.strokeStyle = o.spoke || '#77706a'; ctx.lineWidth = 0.42; ctx.beginPath();
    const n = o.spokes || 8;
    for (let i = 0; i < n; i++) { const a = spin + (i / n) * Math.PI * 2, e = P(fc + R * 0.86 * Math.cos(a), rw, R + R * 0.86 * Math.sin(a)); ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y); }
    ctx.stroke();
  }
  ctx.fillStyle = o.hub || '#8a7a5a'; ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(0.5, R * 0.17), 0, Math.PI * 2); ctx.fill();
}

// Segmento afunilado (perna, pescoço, cabeça do cavalo).
function taper(ctx, a, b, w0, w1, col) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  ctx.fillStyle = col; ctx.beginPath();
  ctx.moveTo(a.x + nx * w0, a.y + ny * w0); ctx.lineTo(b.x + nx * w1, b.y + ny * w1); ctx.lineTo(b.x - nx * w1, b.y - ny * w1); ctx.lineTo(a.x - nx * w0, a.y - ny * w0); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(b.x, b.y, w1, 0, Math.PI * 2); ctx.fill();
}

// Sombra no chão sob o veículo, de f0 a f1, com meia largura w.
function groundShadow(ctx, P, f0, f1, w, a = 0.16) {
  ctx.fillStyle = `rgba(0,0,0,${a})`; poly(ctx, [P(f0, -w, 0), P(f1, -w, 0), P(f1, w, 0), P(f0, w, 0)]); ctx.fill();
}

const COAT = [['#8a5a36', '#6a4329', '#3f2818'], ['#5b4a3e', '#43362c', '#2a211b'], ['#a99a86', '#857663', '#5c4f40']];

// Cavalo de tiro em 8 direções, de corpo centrado em (f0, r0) e no tamanho k: patas que andam (step de
// −1 a 1), corpo, pescoço com a coelheira, cabeça e cauda, cada parte pela profundidade.
function horse(ctx, P, f0, r0, step, coat = COAT[0], k = 1, frame = 0) {
  const anchor=P(f0+2,r0,0),dir=((Math.round(Math.atan2(P.st,P.ct)/(Math.PI/4))%8)+8)%8;
  ctx.save();ctx.translate(anchor.x,anchor.y);
  const painted=paintRegionalPose(ctx,'industrial-horse',{dir,frame},27*k,34*k,0);
  ctx.restore();if(painted)return;
  const parts = [], add = (d, fn) => parts.push({ d, fn });
  const Q = (df, dr, u) => P(f0 + df * k, r0 + dr * k, u * k);
  for (const [df, side, ph] of [[5.6, -1, 1], [5.6, 1, -1], [-5.4, -1, -1], [-5.4, 1, 1]]) {
    const sw = step * ph * 2.6;
    const hip = Q(df, side * 1.9, 11), knee = Q(df + sw * 0.55, side * 1.9, 5.6), hoof = Q(df + sw, side * 1.9, 0.4 + Math.max(0, step * ph) * 1.4);
    add(hip.d - 0.2, () => {
      const col = side * P.ct > 0 || (P.ct === 0 && side > 0) ? coat[1] : coat[2];
      taper(ctx, hip, knee, 1.25 * k, 0.85 * k, col); taper(ctx, knee, hoof, 0.8 * k, 0.6 * k, col);
      ctx.fillStyle = '#1d1712'; ctx.beginPath(); ctx.ellipse(hoof.x, hoof.y, 0.9 * k, 0.5 * k, 0, 0, Math.PI * 2); ctx.fill();
    });
  }
  const body = [];
  for (const [df, rr, uc] of [[-7.5, 2.3, 12.4], [-4.5, 3, 12.2], [0, 3.1, 12], [4.5, 3, 12.4], [7.2, 2.4, 13.2]]) for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; body.push(Q(df, rr * Math.cos(a), uc + rr * Math.sin(a))); }
  add(Q(0, 0, 0).d, () => {
    const h = hull(body);
    const g = ctx.createLinearGradient(0, Math.min(...h.map((p) => p.y)), 0, Math.max(...h.map((p) => p.y)));
    g.addColorStop(0, shade(coat[0], 1.2)); g.addColorStop(0.5, coat[0]); g.addColorStop(1, coat[1]);
    ctx.fillStyle = g; poly(ctx, h); ctx.fill(); ctx.strokeStyle = 'rgba(25,15,8,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
  });
  const tail0 = Q(-7.6, 0, 13.4), tail1 = Q(-9.2, 0, 7), tc = Q(-9.6, 0, 12);
  add(tail0.d - 0.3, () => { ctx.strokeStyle = coat[2]; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(tail0.x, tail0.y); ctx.quadraticCurveTo(tc.x, tc.y, tail1.x, tail1.y); ctx.stroke(); });
  const n0 = Q(6.4, 0, 14.2), n1 = Q(9.6, 0, 19.4), h1 = Q(13, 0, 16.6);
  add(n0.d + 0.4, () => {
    taper(ctx, n0, n1, 2.6 * k, 1.7 * k, coat[0]);
    ctx.strokeStyle = coat[2]; ctx.lineWidth = 1.1 * k; line(ctx, n0.x - 0.6 * k, n0.y - 2.2 * k, n1.x - 0.5 * k, n1.y - 1.4 * k);
    taper(ctx, n1, h1, 1.6 * k, 1.05 * k, shade(coat[0], 1.05));
    const ear = Q(9.2, 0, 21.4); ctx.fillStyle = coat[2]; ctx.beginPath(); ctx.ellipse(ear.x, ear.y, 0.6 * k, 1.1 * k, 0, 0, Math.PI * 2); ctx.fill();
    const col = Q(6.8, 0, 15.6); ctx.strokeStyle = '#2a1f17'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.ellipse(col.x, col.y, 2.2 * k, 2.6 * k, 0, 0, Math.PI * 2); ctx.stroke();
  });
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
}

// Carga à vista (vagão aberto, carroça, barcaça), sobre a caixa de f0 a f1, meia largura w, na altura u.
function load(ctx, P, f0, f1, w, u, cargo) {
  const pts = [];
  for (const [f, r, h] of [[f0 + 0.6, -w, 0], [f1 - 0.6, -w, 0], [f1 - 0.6, w, 0], [f0 + 0.6, w, 0], [(f0 + f1) / 2 - (f1 - f0) * 0.25, 0, 2.6], [(f0 + f1) / 2 + (f1 - f0) * 0.25, 0, 2.6]]) pts.push(P(f, r, u + h));
  const h = hull(pts);
  if (cargo === 'iron') {
    for (let i = 0; i < 4; i++) { const a = P(f0 + 0.8, -w + 0.8 + i * 0.9, u + 0.6 + (i % 2) * 0.7), b = P(f1 - 0.8, -w + 0.8 + i * 0.9, u + 0.6 + (i % 2) * 0.7); ctx.strokeStyle = '#3f4247'; ctx.lineWidth = 1.2; line(ctx, a.x, a.y, b.x, b.y); ctx.strokeStyle = 'rgba(200,200,205,0.4)'; ctx.lineWidth = 0.35; line(ctx, a.x, a.y - 0.4, b.x, b.y - 0.4); }
    return;
  }
  if (cargo === 'cloth' || cargo === 'cotton' || cargo === 'yarn' || cargo === 'textiles') { ctx.fillStyle = '#e6e0d0'; poly(ctx, h); ctx.fill(); ctx.strokeStyle = '#8a7a60'; ctx.lineWidth = 0.4; ctx.stroke(); return; }
  if (cargo && cargo !== 'coal') { ctx.fillStyle = cargo === 'wood' ? '#9a7246' : '#c6aa7a'; poly(ctx, h); ctx.fill(); ctx.strokeStyle = 'rgba(70,50,25,0.6)'; ctx.lineWidth = 0.45; ctx.stroke(); return; }
  ctx.fillStyle = '#1e1d20'; poly(ctx, h); ctx.fill();
  ctx.fillStyle = 'rgba(190,205,225,0.7)';
  for (let i = 0; i < 5; i++) { const p = P(f0 + 1.5 + ((i * 7) % 10) / 10 * (f1 - f0 - 3), -w * 0.6 + ((i * 3) % 5) / 4 * w * 1.2, u + 1.4); ctx.fillRect(p.x, p.y, 0.6, 0.5); }
}

// Locomotiva do tipo de 1829 a 1840 (caldeira deitada, chaminé alta, fornalha com o domo de latão,
// estrado aberto com o maquinista de cartola), sobre seis rodas com a motriz grande no meio.
export const LOCO_BOX = { x0: -72, y0: -52, x1: 72, y1: 42 };
export function locomotiveKey(o) { return `loco:${trainMaterialRevision()}:${(o.dir | 0) & 7}:${(o.frame | 0) & 3}:${o.color || '-'}:${o.cargo || '-'}:${o.held ? 1 : 0}`; }
export function paintLocomotive(ctx,o){
 const P=proj(o.dir),centers=[0,-20.8,-36.8,-55.4];
 const cars=centers.slice(0,o.short?2:4).map((fc,part)=>({part,p:P(fc,0,0)})).sort((a,b)=>a.p.d-b.p.d);
 for(const c of cars){ctx.save();ctx.translate(c.p.x,c.p.y);paintDetailedTrainPart(ctx,{...o,part:c.part});ctx.restore();}
 if(o.held){ctx.fillStyle='#ff9789';ctx.font='bold 13px sans-serif';ctx.textAlign='center';ctx.fillText('×',0,-32);}
}
// Boca da chaminé (px de sprite) e a direção de trás na tela, para a fumaça do renderizador.
export function locomotiveChimney(dir) {
  const P = proj(dir), c = P(10.6, 0, 27), b = P(-1, 0, 0), L = Math.hypot(b.x, b.y) || 1;
    return { x: c.x*TRAIN_SCALE, y: c.y*TRAIN_SCALE, bx: b.x / L, by: b.y / L };
}

// Barcaça estreita do canal: casco preto com o bordo na cor do dono, cabine na popa com o losango
// pintado e a chaminé de fogareiro, porão coberto de lona (ou o carvão à vista), mastro de reboque
// e o barqueiro no leme. side (−1, 0, 1): o lado da margem onde o cavalo anda, à frente, puxando o
// cabo; 0 sem cavalo (atracada ou em água larga).
export const TRANSPORT_SCALE={cart:1.3,barge:1.25};
export const BARGE_BOX = { x0: -76, y0: -90, x1: 76, y1: 46 };
export function bargeKey(o) { return `barge:${o.shape||"square"}:${regionalRevision()}:${trainMaterialRevision()}:${(o.dir | 0) & 7}:${o.side | 0}:${(o.frame | 0) & 3}:${o.moving ? 1 : 0}:${o.color || '-'}:${o.cargo || '-'}:${o.held ? 1 : 0}`; }
export function paintBarge(ctx, o) {
  ctx.save();ctx.scale(TRANSPORT_SCALE.barge,TRANSPORT_SCALE.barge);paintBargeModel(ctx,o);ctx.restore();
}
function paintBargeModel(ctx,o){
  const P = proj(o.dir), color = o.color || '#7a6a4a';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const out = [[25, 0], [22.5, 2], [18, 3.1], [-19, 3.3], [-23, 2.7], [-25.4, 1.3], [-25.8, 0], [-25.4, -1.3], [-23, -2.7], [-19, -3.3], [18, -3.1], [22.5, -2]];
  const parts = [], add = (d, fn) => parts.push({ d, fn });
  const step = o.moving ? Math.sin(((o.frame | 0) & 3) * Math.PI / 2) : 0;
  if (o.side) {
    const hf = 34, hr = o.side * 25;
    add(P(hf, hr, 0).d, () => horse(ctx, P, hf, hr, step, COAT[1], 0.72,o.moving?o.frame:0));
    add(P(hf - 6, hr, 0).d - 0.5, () => {
      const painted=regionalReady('industrial-barge');
      const a = painted?{x:0,y:1}:P(9,0,11), b = P(hf + 4.9, hr * 0.97, 11.2), m = {x:(a.x+b.x)/2,y:(a.y+b.y)/2+2};
      ctx.strokeStyle = 'rgba(55,42,30,0.85)'; ctx.lineWidth = 0.55; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); ctx.stroke();
    });
  }
  add(0, () => {
    if (o.moving&&!regionalReady('industrial-barge')) {   // fallback; painted hull uses world-space water contact
      ctx.strokeStyle = 'rgba(230,240,240,0.5)'; ctx.lineWidth = 0.7;
      for (const s of [-1, 1]) { const a = P(25, 0, 0), b = P(19, s * 4.6, 0), c = P(-28, s * 2.4, 0), d = P(-36, s * 3.6, 0); line(ctx, a.x, a.y, b.x, b.y); line(ctx, c.x, c.y, d.x, d.y); }
    }
    if(paintRegionalPose(ctx,'industrial-barge',{...o,column:!o.cargo?0:o.cargo==='coal'?1:o.cargo==='wood'?3:2},34,64,10)){
      marker(ctx,0,regionalPoseTop('industrial-barge',o.dir,34,64,10)-6,o.shape||'square',o.color||'#396e9a',2.5);return;
    }
    const base = out.map(([f, r]) => P(f, r, 0)), top = out.map(([f, r]) => P(f, r, 3.2));
    ctx.fillStyle = '#211d1b'; poly(ctx, hull([...base, ...top])); ctx.fill();
    ctx.fillStyle = '#3d3229'; poly(ctx, top); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.2; poly(ctx, top.map((p) => ({ x: p.x, y: p.y + 0.6 }))); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,230,200,0.5)'; ctx.lineWidth = 0.35; poly(ctx, top); ctx.stroke();
    const hold = [[17, -2.4], [17, 2.4], [-13, 2.6], [-13, -2.6]];
    ctx.fillStyle = '#271f19'; poly(ctx, hold.map(([f, r]) => P(f, r, 3.2))); ctx.fill();
    if (o.cargo === 'coal') load(ctx, P, -13, 17, 2.3, 3.2, 'coal');
    else if (o.cargo) {   // carga seca coberta de lona sobre a cumeeira de tábuas
      const pts = [P(-12.6, -2.4, 3.2), P(16.6, -2.4, 3.2), P(16.6, 2.4, 3.2), P(-12.6, 2.4, 3.2), P(-12.6, 0, 6.6), P(16.6, 0, 6.6)];
      ctx.fillStyle = '#3e3c3a'; poly(ctx, hull(pts)); ctx.fill();
      const r0 = P(-12.6, 0, 6.6), r1 = P(16.6, 0, 6.6); ctx.strokeStyle = '#5a5652'; ctx.lineWidth = 0.6; line(ctx, r0.x, r0.y, r1.x, r1.y);
      ctx.strokeStyle = 'rgba(20,18,16,0.6)'; ctx.lineWidth = 0.35;
      for (let i = 1; i < 6; i++) { const f = -12.6 + i * 4.9, a = P(f, -2.4, 3.2), b = P(f, 0, 6.6), c = P(f, 2.4, 3.2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
    }
    const m0 = P(9, 0, 3.2), m1 = P(9, 0, 11); ctx.strokeStyle = PAL.wood[2]; ctx.lineWidth = 1; line(ctx, m0.x, m0.y, m1.x, m1.y);
  });
  add(P(-19, 0, 0).d + 0.01, () => {
    if(regionalReady('industrial-barge'))return;
    const side = box3(ctx, P, -24, -14, -2.9, 2.9, 3.2, 8.4, color);
    sideRect(ctx, P, side, -21.2, -18.6, 4.6, 7.4, '#ebd99a');
    sideRect(ctx, P, side, -20.5, -19.3, 5.4, 6.6, '#a33a2c');
    sideRect(ctx, P, side, -16.6, -15.2, 5, 7.6, '#2a241f');
    box3(ctx, P, -24.3, -13.7, -3.2, 3.2, 8.4, 9, '#1f1d1c');
    cylU(ctx, P, -16, 1.4, 9, 12, 0.55, 0.5, '#1f1d1c');
    cylU(ctx, P, -16, 1.4, 11, 11.6, 0.65, 0.65, '#c9a24a');
  });
  add(P(-26.5, 0, 0).d + 0.02, () => {
    if(regionalReady('industrial-barge'))return;
    const t0 = P(-25.6, 0, 6), t1 = P(-22.4, 1.2, 9.4); ctx.strokeStyle = '#4a3622'; ctx.lineWidth = 0.9; line(ctx, t0.x, t0.y, t1.x, t1.y);
    const b = P(-25.2, -0.8, 3.2), h = P(-25.2, -0.8, 9.2);
    ctx.save();ctx.translate(b.x,b.y);
    const painted=paintRegionalPose(ctx,'industrial-crew',{dir:o.dir,frame:o.moving?o.frame:0},16,13,0);
    ctx.restore();if(painted)return;
    ctx.fillStyle = '#3b3530'; poly(ctx, [{ x: b.x - 1.1, y: b.y }, { x: b.x + 1.1, y: b.y }, { x: h.x + 1, y: h.y + 1 }, { x: h.x - 1, y: h.y + 1 }]); ctx.fill();
    ctx.fillStyle = '#d9a582'; ctx.beginPath(); ctx.arc(h.x, h.y, 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3a2c'; ctx.beginPath(); ctx.ellipse(h.x, h.y - 0.9, 1.5, 0.6, 0, 0, Math.PI * 2); ctx.fill();
  });
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  if (o.held) { ctx.fillStyle = '#ff9789'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('×', 0, -22); }
}

// Carroça de duas rodas puxada por um cavalo: caixa de tábuas com a tábua de cima na cor do dono e
// a carga à vista (carvão, ferro, sacos, fardos). A origem fica no meio do conjunto.
export const CART_BOX = { x0: -60, y0: -96, x1: 60, y1: 36 };
export function cartKey(o) { return `cart:${o.shape||"square"}:${regionalRevision()}:${trainMaterialRevision()}:${(o.dir | 0) & 7}:${(o.frame | 0) & 7}:${o.color || '-'}:${o.cargo || '-'}:${o.held ? 1 : 0}:${o.waiting ? 1 : 0}`; }
export function paintCart(ctx, o) {
  ctx.save();ctx.scale(TRANSPORT_SCALE.cart,TRANSPORT_SCALE.cart);paintCartModel(ctx,o);ctx.restore();
}
function paintCartModel(ctx,o){
  const P = proj(o.dir), color = o.color || '#7a6a4a';
  if(paintRegionalPose(ctx,'industrial-cart',{...o,column:o.waiting||o.held?0:Math.floor((o.frame||0)/2)%4},39,72,8)){
    if(o.cargo){const [x,y]=[[-18,-15],[-18,-26],[0,-42],[18,-26],[18,-15],[18,-12],[0,-10],[-18,-12]][(o.dir|0)&7];paintHoldCargo(ctx,{dir:o.dir,cargo:o.cargo,x,y},()=>paintRegionalPose(ctx,'industrial-cart',{...o,column:o.waiting||o.held?0:Math.floor((o.frame||0)/2)%4},39,72,8));}
    marker(ctx,0,regionalPoseTop('industrial-cart',o.dir,39,72,8)-6,o.shape||'square',color,2.5);
    if(o.held||o.waiting){ctx.fillStyle=o.held?'#ff9789':'#f4e8c8';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillText(o.held?'×':'…',0,-40);}
    return;
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const step = Math.sin((((o.frame | 0) & 7) / 8) * Math.PI * 2), spin = (((o.frame | 0) & 7) * Math.PI) / 12;
  groundShadow(ctx, P, -21, 20, 4.6, 0.14);
  const parts = [], add = (d, fn) => parts.push({ d, fn });
  for (const side of [-1, 1]) add(P(-13.5, side * 5.2, 0).d, () => wheel3(ctx, P, -13.5, side * 5.2, 4.8, spin, { color: '#6a4c30', rim: '#3a2a1c', spoke: '#4a3522', spokes: 10, hub: '#3a2a1c' }));
  add(P(-14, 0, 0).d, () => {
    const side = box3(ctx, P, -20.6, -7.6, -4.3, 4.3, 5, 9.4, '#8a6a46', { top: '#3a2c20',material:'wood' });
    ctx.strokeStyle = 'rgba(40,26,14,0.5)'; ctx.lineWidth = 0.4;
    if (Math.abs(P.ct) > 0.05) for (const u of [6.5, 8]) { const a = P(-20.6, side, u), b = P(-7.6, side, u); line(ctx, a.x, a.y, b.x, b.y); }
    sideRect(ctx, P, side, -20.4, -7.8, 8.6, 9.4, color);
    if (o.cargo) load(ctx, P, -20.2, -8, 3.6, 9.4, o.cargo);
  });
  for (const side of [-1, 1]) add(P(-2, side * 3.4, 0).d - 0.6, () => { const a = P(-7.8, side * 3.4, 7.2), b = P(9.4, side * 3.1, 10.2); ctx.strokeStyle = '#5a4128'; ctx.lineWidth = 0.9; line(ctx, a.x, a.y, b.x, b.y); });
  add(P(7, 0, 0).d, () => horse(ctx, P, 7, 0, step, COAT[0], 0.85,Math.floor((o.frame||0)/2)));
  // Driver stands on the front footboard, clear of the freight compartment.
  add(P(-6.8,0,0).d+.02,()=>{
    const b=P(-6.8,0,5.5);ctx.save();ctx.translate(b.x,b.y);
    paintRegionalPose(ctx,'industrial-crew',{dir:o.dir,frame:Math.floor((o.frame||0)/2)},18,15,0);ctx.restore();
    const hand=P(-5,0,17),bridle=P(14,0,15);
    ctx.strokeStyle='#69513a';ctx.lineWidth=.45;line(ctx,hand.x,hand.y,bridle.x,bridle.y);
  });
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  if (o.held) { ctx.fillStyle = '#ff9789'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('×', 0, -28); }
  else if (o.waiting) { ctx.fillStyle = '#f4e8c8'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('…', 0, -28); }
}

const VEHICLES = {
  locomotive: { x: 70, y: 76, k: 1.45, paint: (x, color) => paintLocomotive(x, { dir: 1, frame: 0, color, short: true }) },
  barge: { x: 64, y: 70, k: 1.6/TRANSPORT_SCALE.barge, paint: (x, color) => paintBarge(x, { dir: 1, side: 0, frame: 0, color, cargo: 'coal' }) },
  cart: { x: 64, y: 76, k: 1.8/TRANSPORT_SCALE.cart, paint: (x, color) => paintCart(x, { dir: 1, frame: 0, color, cargo: 'coal' }) },
};

// ---------------------------------------------------------------- nós de recurso

// Afloramento de carvão (pedras pretas com o brilho do antracito) e de minério de ferro (pedras cor
// de ferrugem); encolhem conforme o que resta. Mesma convenção de paintNode (sprites.js).
export const INDUSTRIAL_NODE_BOX = { coalSeam: { x0: -28, y0: -28, x1: 28, y1: 12 }, ironstone: { x0: -28, y0: -30, x1: 28, y1: 12 } };
const ROCKS = [
  [[-8, 1, 7, 9], [5, 2, 8, 11], [-1, -4, 6, 8], [11, -2, 5, 6], [-13, -3, 4, 5]],
  [[-6, 2, 8, 10], [7, 0, 7, 8], [0, -5, 5, 7], [-12, -2, 5, 6], [12, 3, 4, 5]],
  [[-3, 2, 9, 11], [9, 1, 6, 8], [-11, 0, 5, 7], [3, -5, 5, 6], [-6, -6, 3, 4]],
];
function rock(ctx, x, y, w, h, pal) {
  const tl = { x: x - w * 0.95, y: y - h * 0.45 }, tm = { x: x - w * 0.15, y: y - h }, tr = { x: x + w * 0.78, y: y - h * 0.68 };
  const br = { x: x + w, y: y - h * 0.08 }, bm = { x: x + w * 0.12, y: y + h * 0.16 }, bl = { x: x - w, y: y }, c = { x: x + w * 0.06, y: y - h * 0.42 };
  ctx.fillStyle = pal[2]; poly(ctx, [tr, br, bm, c]); ctx.fill();
  ctx.fillStyle = pal[1]; poly(ctx, [tl, c, bm, bl]); ctx.fill();
  ctx.fillStyle = pal[0]; poly(ctx, [tl, tm, tr, c]); ctx.fill();
  ctx.strokeStyle = pal[3]; ctx.lineWidth = 0.6; poly(ctx, [tl, tm, tr, br, bm, bl]); ctx.stroke();
  return { tl, tm, tr, c };
}
export function paintIndustrialNode(ctx, type, o) {
  if (type !== 'coalSeam' && type !== 'ironstone') return false;
  const f = 0.55 + 0.45 * Math.min(1, o.frac), v = (o.variant | 0) % 3, coal = type === 'coalSeam';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 2, 1, 18 * f, 6.5 * f, 0.15);
  ctx.fillStyle = coal ? '#5b5446' : '#7a5a40'; ctx.beginPath(); ctx.ellipse(0, -1, 19 * f, 7.5 * f, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d7a3c'; ctx.lineWidth = 0.7;
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + v, x = Math.cos(a) * 18 * f, y = Math.sin(a) * 6.5 * f; line(ctx, x, y, x - 0.6, y - 2.6); line(ctx, x + 0.8, y, x + 1.4, y - 2.2); }
  const pal = coal ? ['#4b4e57', '#2a2a30', '#141417', 'rgba(5,5,8,0.85)'] : ['#b56d40', '#8e4d2d', '#5f321e', 'rgba(40,20,10,0.6)'];
  const list = ROCKS[v].slice(0, 3 + Math.round(2 * Math.min(1, o.frac))).slice().sort((a, b) => a[1] - b[1]);
  for (const [x, y, w, h] of list) {
    const r = rock(ctx, x * f, y * f, w * f, h * f, pal);
    if (coal) {   // brilho metálico do antracito nas faces de cima
      ctx.strokeStyle = 'rgba(205,220,240,0.85)'; ctx.lineWidth = 0.5;
      line(ctx, mid(r.tl, r.tm, 0.5).x, mid(r.tl, r.tm, 0.5).y + 0.8, mid(r.tm, r.c, 0.5).x, mid(r.tm, r.c, 0.5).y);
      ctx.fillStyle = 'rgba(235,242,255,0.9)'; ctx.fillRect(mid(r.tm, r.tr, 0.4).x, mid(r.tm, r.tr, 0.4).y + 0.6, 0.8, 0.6);
    } else {   // manchas de ferrugem e um veio escuro
      ctx.fillStyle = 'rgba(214,132,62,0.75)'; ctx.beginPath(); ctx.ellipse(mid(r.tl, r.c, 0.5).x, mid(r.tl, r.c, 0.5).y, 1.4 * f, 0.8 * f, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(50,25,14,0.6)'; ctx.lineWidth = 0.5; line(ctx, r.tm.x, r.tm.y + 1, r.c.x, r.c.y + 0.5);
    }
  }
  if (coal && o.frac > 0.25) {   // lascas soltas no chão
    ctx.fillStyle = '#1a1a1d';
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + v; ctx.fillRect(Math.cos(a) * 14 * f, 2 + Math.sin(a) * 3 * f, 1.4, 1); }
  }
  return true;
}

// Veículos independentes, centrados para acompanhar as curvas da rota.
export const TRAIN_PART_BOX={x0:Math.floor(-22.5*TRAIN_SCALE),y0:Math.floor(-35*TRAIN_SCALE),x1:Math.ceil(22.5*TRAIN_SCALE),y1:Math.ceil(18.34*TRAIN_SCALE)};
export function trainPartKey(o){return 'train-part:'+trainMaterialRevision()+':'+o.part+':'+o.dir+':'+o.frame+':'+o.color+':'+(o.cargo||'-')+':damage'+(o.damage||0);}
export function paintTrainPart(ctx,o){
 ctx.save();ctx.scale(TRAIN_SCALE,TRAIN_SCALE);paintDetailedTrainPart(ctx,o);ctx.restore();
}

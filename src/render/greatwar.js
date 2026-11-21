import {paintWarUnit,paintWarStructure,warRevision,warCondition,warReady} from './greatwar-art.js';
// Arte v48: folhas pintadas quando carregadas; desenho procedural abaixo permanece como alternativa.
// Era 8, da Grande Guerra (rodada 41; fichas "O tanque Mark I", "O caça e o flagelo Fokker", "Os Zeppelins sobre a
// Inglaterra", "Os bombardeiros Gotha", "A defesa aérea de Londres", "A guerra de trincheiras", "O arame farpado" e "O gás
// de combate"), desenhada por código: o tanque, com uma lagarta de cada lado, o casco no meio, a casamata e o canhão
// curto; o caça, um biplano pequeno; o bombardeiro, um biplano grande de dois motores; o dirigível, um charuto prateado
// com a gôndola embaixo e as quatro empenas; os três no ar, nas 8 direções, com a sombra no chão desenhada à parte
// (renderer.js); o Campo de aviação, com a pista gasta, o hangar de lona em arco e a biruta; a trincheira, cavada no chão
// com a borda de sacos de areia onde não emenda com outra; o arame, em estacas cruzadas com as voltas entre elas; a nuvem
// de gás; e os destroços dos veículos e dos aviões. Formas genéricas da época: nenhuma peça real é copiada. Só
// apresentação: nada aqui muda o estado do jogo.

import { shade, marker, shadow, poly } from './paint.js';
import { iso, TW, TH } from './iso.js';

export const TANK_BOX = { x0: -104, y0: -110, x1: 104, y1: 58 };
export const AIR_BOX = { x0: -118, y0: -84, x1: 118, y1: 66 };
// A altura do voo (px do desenho, no zoom 1) e a sombra no chão (meio-eixos).
export const AIR_ALT = { fighter: 54, bomber: 64, airship: 88 };
export const AIR_SHADOW = { fighter: [13, 5], bomber: [21, 8], airship: [31, 10] };
// Os da era 8 que deixam destroço em vez de corpo (renderer.js, efeito 'corpse'); o canhão, o carro blindado e o caminhão
// têm o destroço pintado da outra sessão (commit 4331374).
export const WRECK_ARTS = new Set(['tank', 'fighter', 'bomber', 'airship']);

const OLIVE = '#5f6447', TRACK = '#2d2c28', TRACK_L = '#4b4941', GUN = '#262723';
const DOPE = '#7f8a63', LINEN = '#c9c2a2', LINEN_D = '#a29a7b', STRUT = '#4a3a28', PROP = '#3a2a1a';
const SILVER = '#b9bcb6', SILVER_D = '#7d817c';

// f: para a frente; r: para a direita; u: para cima. A tela achata o chão pela metade (como render/motor.js).
function frame3(o) {
  const th = ((o.dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th), tilt = o.dying ? 0.3 : 0;
  const P = (f, r, u = 0) => { const hx = f * ct - r * st, hy = f * st + r * ct; return { x: hx, y: hy * 0.5 - u - tilt * r * 2, d: hy }; };
  return { P, ct, st };
}
function lit(nx, ny) { return 0.74 + 0.26 * Math.max(0, -0.6 * nx - 0.8 * ny); }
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
function quad(ctx, pts, col) { poly(ctx, pts); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); }
function segment(ctx, a, b, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
const burnt = (c, o) => (o.dying ? shade(c, 0.55) : c);

// ------------------------------------------------------------- o tanque

export function tankKey(o) {
  return `tank:${warRevision()}:${warCondition(o)}:${o.moving?1:0}:${(o.dir | 0) & 7}:${(o.frame | 0) & 3}:${o.fire ? 1 : 0}:${o.color || '-'}:${o.shape || '-'}:${o.dying ? 1 : 0}`;
}

// o: { dir (0 a 7), frame (0 a 3, as sapatas da lagarta), fire (o clarão do tiro), color, shape, dying }
export function paintTank(ctx, o) {
  if(paintWarUnit(ctx,'tank',o))return;
  const F = frame3(o), { P } = F;
  ctx.save();
  ctx.scale(2.2, 2.2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 2, 26, 10, 0.27);
  const near = P(0, 5, 3).d >= P(0, -5, 3).d ? 1 : -1;
  // A lagarta: baixa atrás, subindo na frente, em duas caixas; as sapatas só na face de fora do lado de perto.
  const track = (side) => {
    const r0 = Math.min(side * 3.7, side * 6.5), r1 = Math.max(side * 3.7, side * 6.5);
    box(ctx, F, -11.5, 7.5, r0, r1, 0, 6.4, burnt(TRACK, o), burnt(TRACK_L, o));
    box(ctx, F, 7.5, 12.8, r0, r1, 1.4, 7.8, burnt(TRACK, o), burnt(TRACK_L, o));
    if (side !== near) return;
    const rf = side * 6.5, ph = ((o.frame | 0) & 3) * 0.55;
    ctx.strokeStyle = 'rgba(132,128,112,0.6)'; ctx.lineWidth = 0.5;
    for (let f = -11 + ph; f < 12.5; f += 2.2) { const a = P(f, rf, 0.5), b = P(f, rf, f > 7.5 ? 7.4 : 6); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    for (const f of [-8, -3, 2, 7]) { const c = P(f, rf, 2.6); ctx.fillStyle = burnt('#3c3a33', o); ctx.beginPath(); ctx.ellipse(c.x, c.y, 1.3, 1.1, 0, 0, Math.PI * 2); ctx.fill(); }   // as rodas de apoio
  };
  track(-near);
  box(ctx, F, -9.5, 9, -3.7, 3.7, 1.6, 7.6, burnt(OLIVE, o));   // o casco entre as lagartas
  box(ctx, F, -3.2, 4.6, -2.9, 2.9, 7.6, 11, burnt(shade(OLIVE, 1.06), o));   // a casamata
  if (P(4.6, 0, 9).d > P(-3.2, 0, 9).d) {   // a fenda de visão, só de frente
    const a = P(4.6, -1.9, 9.6), b = P(4.6, 1.9, 9.6);
    segment(ctx, a, b, 0.7, 'rgba(15,15,12,0.85)');
  }
  const m0 = P(4.4, 0, 9.1), m1 = P(10.8, 0, 9.1);
  segment(ctx, m0, m1, 1.7, GUN);
  if (o.fire) { ctx.fillStyle = 'rgba(255,214,130,0.9)'; ctx.beginPath(); ctx.arc(m1.x + F.ct * 1.7, m1.y + F.st * 0.85, 2.4, 0, Math.PI * 2); ctx.fill(); }
  segment(ctx, P(-7.5, 1.6, 7.6), P(-7.5, 1.6, 10.4), 0.9, '#2a2924');   // o escapamento
  track(near);
  const pole = P(-3, 0, 11), flagTop = P(-3, 0, 19);
  segment(ctx, pole, flagTop, 0.7, '#2b2a26');
  if (!o.dying) marker(ctx, flagTop.x, flagTop.y - 2, o.shape || 'square', o.color || '#8a7a55', 3.2);
  ctx.restore();
}

// ------------------------------------------------------------- os aviões

export function airKey(kind, o) {
  return `air:${o.falling?1:0}:${warRevision()}:${warCondition(o)}:${kind}:${(o.dir | 0) & 7}:${(o.frame | 0) & 1}:${o.fire ? 1 : 0}:${o.color || '-'}:${o.shape || '-'}:${o.dying ? 1 : 0}`;
}

// kind: 'fighter', 'bomber' ou 'airship'. o: { dir, frame (a hélice), fire, color, shape, dying }. A origem é o corpo do
// avião no ar; a sombra no chão é do renderizador.
export function paintAircraft(ctx, kind, o) {
  if(paintWarUnit(ctx,kind,o))return;
  if (kind === 'airship') paintAirship(ctx, o);
  else paintPlane(ctx, o, kind === 'bomber');
}

// A hélice: o disco transparente do giro e uma pá, de um lado ou do outro conforme o quadro.
function propeller(ctx, P, f, r, u, R, frame) {
  const pts = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; pts.push(P(f, r + Math.cos(a) * R, u + Math.sin(a) * R)); }
  poly(ctx, pts); ctx.fillStyle = 'rgba(70,64,52,0.2)'; ctx.fill();
  const a = frame ? Math.PI / 2 : 0;
  segment(ctx, P(f, r + Math.cos(a) * R, u + Math.sin(a) * R), P(f, r - Math.cos(a) * R, u - Math.sin(a) * R), 0.9, PROP);
}

function paintPlane(ctx, o, big) {
  const F = frame3(o), { P } = F, k = big ? 1.6 : 1;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(30,28,22,0.5)'; ctx.lineWidth = 0.5;
  const wing = (f0, f1, span, u, col) => quad(ctx, [P(f0 * k, -span * k, u), P(f1 * k, -span * k, u), P(f1 * k, span * k, u), P(f0 * k, span * k, u)], col);
  const dope = burnt(DOPE, o), linen = burnt(LINEN, o), linenD = burnt(LINEN_D, o);
  // De baixo para cima: a asa de baixo, a cauda, a fuselagem, os motores, os montantes e a asa de cima.
  wing(-1.8, 2.4, 9.2, -1.3, shade(dope, 0.9));
  wing(-10.8, -8.6, 3.8, 0.3, shade(dope, 0.94));
  box(ctx, F, -10.4 * k, 7 * k, -1.1 * k, 1.1 * k, -1.3, 1.1 * k, linenD, linen);
  const fin = [P(-10.8 * k, 0, 0.6), P(-8.3 * k, 0, 0.9), P(-9.6 * k, 0, 4.4 * k), P(-10.9 * k, 0, 4.2 * k)];
  ctx.strokeStyle = 'rgba(30,28,22,0.5)';
  quad(ctx, fin, o.dying ? shade(LINEN_D, 0.5) : o.color || LINEN_D);   // a deriva leva a cor do dono
  if (big) {
    for (const s of [-1, 1]) {   // dois motores na asa de baixo, cada um com a hélice
      box(ctx, F, 0.3 * k, 4 * k, s * 4.4 * k - 0.9, s * 4.4 * k + 0.9, -1.3, 0.6, burnt('#5a5c52', o));
      propeller(ctx, P, 4.2 * k, s * 4.4 * k, -0.35, 2.9, o.frame | 0);
    }
  } else propeller(ctx, P, 7.3, 0, 0, 3.1, o.frame | 0);
  ctx.strokeStyle = 'rgba(30,28,22,0.5)';
  for (const s of [-1, 1]) for (const f of [-0.8, 1.8]) segment(ctx, P(f * k, s * 5.6 * k, -1.3), P(f * k, s * 5.6 * k, 3.6), 0.6, STRUT);
  dot(ctx, P(-2.4 * k, 0, 1.7 * k), 1.1, 1, '#2c261e');   // o piloto
  wing(-1.2, 2.9, 10.2, 3.7, dope);
  for (const s of [-1, 1]) {   // as insígnias nas pontas da asa de cima, na cor do dono
    const c = P(0.85 * k, s * 7.8 * k, 3.7);
    ctx.fillStyle = o.dying ? '#3a352c' : o.color || '#8a7a55'; ctx.beginPath(); ctx.ellipse(c.x, c.y, 1.7 * k, 0.9 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(240,236,220,0.8)'; ctx.lineWidth = 0.45; ctx.stroke();
  }
  if (o.fire) { const m = P(4.8 * k, 0, 2.2 * k); ctx.fillStyle = 'rgba(255,220,140,0.9)'; ctx.beginPath(); ctx.arc(m.x, m.y, 1.8, 0, Math.PI * 2); ctx.fill(); }
  if (!o.dying) { const t = P(-6 * k, 0, 6.6); marker(ctx, t.x, t.y, o.shape || 'square', o.color || '#8a7a55', 2.7); }
  ctx.restore();
}
function dot(ctx, p, rx, ry, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }

// O dirigível: o contorno do elipsoide projetado (a conta exata da projeção, para todas as direções), as cavernas do
// lado que se vê, a gôndola embaixo e as quatro empenas na cauda.
function paintAirship(ctx, o) {
  const F = frame3(o), { P, ct, st } = F;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const L = 21, R = 5.4, silver = burnt(SILVER, o), silverD = burnt(SILVER_D, o);
  const tailFar = P(-L, 0, 0).d < 0;
  const fins = () => {
    ctx.strokeStyle = 'rgba(40,40,36,0.5)'; ctx.lineWidth = 0.5;
    for (const [r, u] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const p = (f, w) => P(f, r * w, u * w);
      quad(ctx, [p(-L + 1.2, R * 0.35), p(-L + 6.2, R * 0.62), p(-L + 4.6, R + 2.8), p(-L - 0.3, R + 2.6)], shade(silverD, 0.95));
    }
  };
  if (tailFar) fins();
  // A silhueta: a covariância C = M diag(L², R², R²) Mᵀ dá os meio-eixos e o ângulo da elipse na tela.
  const C11 = L * L * ct * ct + R * R * st * st, C12 = 0.5 * st * ct * (L * L - R * R), C22 = 0.25 * L * L * st * st + 0.25 * R * R * ct * ct + R * R;
  const tr = C11 + C22, det = C11 * C22 - C12 * C12, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
  const a = Math.sqrt(tr / 2 + disc), b = Math.sqrt(Math.max(0.01, tr / 2 - disc)), ang = 0.5 * Math.atan2(2 * C12, C11 - C22);
  const c0 = P(0, 0, 0), tilt = o.dying ? 0.25 : 0;
  const grad = ctx.createLinearGradient(c0.x, c0.y - R * 1.1, c0.x, c0.y + R * 1.1);
  grad.addColorStop(0, shade(silver, 1.12)); grad.addColorStop(0.55, silver); grad.addColorStop(1, silverD);
  ctx.beginPath(); ctx.ellipse(c0.x, c0.y, a, b, ang + tilt, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill(); ctx.strokeStyle = 'rgba(40,40,36,0.6)'; ctx.lineWidth = 0.6; ctx.stroke();
  // As cavernas: a metade de cada anel cuja normal olha para a câmera (que fica em +hy e +u).
  ctx.save(); ctx.clip();
  ctx.strokeStyle = 'rgba(70,72,66,0.35)'; ctx.lineWidth = 0.45;
  for (const f of [-14, -7, 0, 7, 14]) {
    const rr = R * Math.sqrt(1 - (f / L) * (f / L));
    ctx.beginPath(); let open = false;
    for (let s = 0; s <= 24; s++) {
      const t = (s / 24) * Math.PI * 2, vis = Math.cos(t) * ct + 0.5 * Math.sin(t) > 0, q = P(f, Math.cos(t) * rr, Math.sin(t) * rr);
      if (vis) { if (open) ctx.lineTo(q.x, q.y); else { ctx.moveTo(q.x, q.y); open = true; } } else open = false;
    }
    ctx.stroke();
  }
  ctx.restore();
  box(ctx, F, -3.2, 4.2, -1.2, 1.2, -R - 2.4, -R - 0.5, burnt('#4d4638', o));   // a gôndola
  segment(ctx, P(-1, 0, -R - 0.5), P(-1, 0, -R + 0.6), 0.5, '#3a352c');
  if (!tailFar) fins();
  if (o.dying) {   // em chamas
    const fl = ctx.createRadialGradient(c0.x, c0.y, 0, c0.x, c0.y, a);
    fl.addColorStop(0, 'rgba(255,170,60,0.55)'); fl.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = fl; ctx.beginPath(); ctx.ellipse(c0.x, c0.y, a, b, ang, 0, Math.PI * 2); ctx.fill();
  } else { const t = P(4, 0, R + 0.9); marker(ctx, t.x, t.y, o.shape || 'square', o.color || '#8a7a55', 3); }
  ctx.restore();
}

// ------------------------------------------------------------- as construções

// O Campo de aviação (3 por 3), a trincheira e o arame (1 por 1). b: { type, size }; o: { complete, progress, color,
// shape, wallMask (os vizinhos do mesmo tipo: 1 em +x, 2 em +y, 4 em -x, 8 em -y), hideMarker }. Devolve false para
// outro tipo. prog: a obra, de 0,08 a 1.
export function paintWarBuilding(ctx, b, o, prog) {
  if(paintWarStructure(ctx,b,{...o,progress:prog}))return true;
  if (b.type === 'airfield') { paintAirfield(ctx, b.size, o, prog); return true; }
  if (b.type === 'trench') { paintTrench(ctx, o, prog); return true; }
  if (b.type === 'wire') { paintWire(ctx, o, prog); return true; }
  return false;
}

const diamond = (s, m) => { const c = s / 2; return [iso(m - c, m - c), iso(s - m - c, m - c), iso(s - m - c, s - m - c), iso(m - c, s - m - c)]; };

function paintAirfield(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = o.complete ? '#8f9a62' : '#8c8058'; poly(ctx, diamond(s, 0.04)); ctx.fill();
  ctx.strokeStyle = 'rgba(80,72,44,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
  // A pista gasta, de um canto ao outro.
  const strip = [iso(-s / 2 + 0.25, -0.38), iso(s / 2 - 0.25, -0.38), iso(s / 2 - 0.25, 0.38), iso(-s / 2 + 0.25, 0.38)];
  ctx.fillStyle = 'rgba(176,160,112,0.75)'; poly(ctx, strip); ctx.fill();
  ctx.strokeStyle = 'rgba(120,104,70,0.35)'; ctx.lineWidth = 0.8;
  for (const t of [-0.15, 0.15]) { const a = iso(-s / 2 + 0.35, t), c = iso(s / 2 - 0.35, t); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
  // O hangar de lona em arco, no fundo: os arcos da frente e de trás e o telhado entre eles.
  const H = 26 * Math.min(1, prog / 0.85), y0 = -s / 2 + 0.3, y1 = -s / 2 + 1.35, x0 = -0.95, x1 = 0.95;
  const arch = (y, n = 12) => { const pts = []; for (let k = 0; k <= n; k++) { const a = Math.PI * (k / n), x = x0 + (x1 - x0) * (1 - Math.cos(a)) / 2, p = iso(x, y); pts.push({ x: p.x, y: p.y - Math.sin(a) * H }); } return pts; };
  const back = arch(y0), front = arch(y1);
  if (o.complete || prog > 0.3) {
    if (o.complete) {
      for (let k = 0; k < back.length - 1; k++) {
        poly(ctx, [back[k], back[k + 1], front[k + 1], front[k]]);
        const sh = 0.82 + 0.3 * Math.sin(Math.PI * (k + 0.5) / (back.length - 1));
        ctx.fillStyle = shade('#c7bd98', sh); ctx.fill();
      }
      poly(ctx, front); ctx.fillStyle = '#a99f7c'; ctx.fill(); ctx.strokeStyle = 'rgba(70,60,40,0.6)'; ctx.lineWidth = 0.8; ctx.stroke();
      const door = [iso(-0.55, y1), iso(0.55, y1)];   // a porta escura
      ctx.fillStyle = 'rgba(40,34,24,0.85)';
      ctx.beginPath(); ctx.moveTo(door[0].x, door[0].y); ctx.lineTo(door[1].x, door[1].y); ctx.lineTo(door[1].x, door[1].y - H * 0.72); ctx.lineTo(door[0].x, door[0].y - H * 0.72); ctx.closePath(); ctx.fill();
    } else {   // em obra: só os arcos de madeira
      ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 1.3;
      for (const y of [y0, (y0 + y1) / 2, y1]) { const a = arch(y); ctx.beginPath(); a.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); }
    }
  }
  // A biruta: o mastro e o cone listrado.
  const pole = iso(s / 2 - 0.45, -s / 2 + 0.55);
  ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(pole.x, pole.y); ctx.lineTo(pole.x, pole.y - 30); ctx.stroke();
  if (o.complete) {
    const sock = [{ x: pole.x, y: pole.y - 30 }, { x: pole.x + 11, y: pole.y - 27.5 }, { x: pole.x + 11, y: pole.y - 25.5 }, { x: pole.x, y: pole.y - 25 }];
    ctx.fillStyle = '#d9772e'; poly(ctx, sock); ctx.fill();
    ctx.fillStyle = '#efe6d2'; poly(ctx, [{ x: pole.x + 4, y: pole.y - 29.1 }, { x: pole.x + 7.5, y: pole.y - 28.3 }, { x: pole.x + 7.5, y: pole.y - 26 }, { x: pole.x + 4, y: pole.y - 25.6 }]); ctx.fill();
  }
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, 3.6);
}

// Os pontos do tile (px do desenho) no meio de cada lado: +x, +y, -x, -y.
const EDGE = [iso(0.5, 0), iso(0, 0.5), iso(-0.5, 0), iso(0, -0.5)];
const EDGE_CORNERS = [[iso(0.5, -0.5), iso(0.5, 0.5)], [iso(0.5, 0.5), iso(-0.5, 0.5)], [iso(-0.5, 0.5), iso(-0.5, -0.5)], [iso(-0.5, -0.5), iso(0.5, -0.5)]];
// O trecho da vala do meio do tile até a borda de cada vizinho (em tiles).
const TRENCH_EXT = [[[0.3, -0.3], [0.5, -0.3], [0.5, 0.3], [0.3, 0.3]], [[-0.3, 0.3], [-0.3, 0.5], [0.3, 0.5], [0.3, 0.3]], [[-0.3, -0.3], [-0.5, -0.3], [-0.5, 0.3], [-0.3, 0.3]], [[-0.3, -0.3], [-0.3, -0.5], [0.3, -0.5], [0.3, -0.3]]];

function paintTrench(ctx, o, prog) {
  const mask = o.wallMask > 0 ? o.wallMask : 0, done = o.complete ? 1 : prog;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // A vala: escura no fundo, mais funda com a obra; os estrados no fundo, no sentido da linha.
  const pit = diamond(1, 0.2);
  ctx.fillStyle = `rgba(52,38,24,${(0.45 + 0.45 * done).toFixed(3)})`; poly(ctx, pit); ctx.fill();
  for (let k = 0; k < 4; k++) if (mask & (1 << k)) { poly(ctx, TRENCH_EXT[k].map(([x, y]) => iso(x, y))); ctx.fill(); }   // a vala segue até o vizinho
  if (done > 0.6) {   // três estrados atravessados no fundo
    const alongY = (mask & 10) && !(mask & 5), e = alongY ? EDGE[1] : EDGE[0], w = alongY ? EDGE[0] : EDGE[1];
    ctx.strokeStyle = 'rgba(122,92,58,0.7)'; ctx.lineWidth = 1.1;
    for (const t of [-0.5, 0, 0.5]) { const cx = e.x * t, cy = e.y * t; ctx.beginPath(); ctx.moveTo(cx - w.x * 0.3, cy - w.y * 0.3); ctx.lineTo(cx + w.x * 0.3, cy + w.y * 0.3); ctx.stroke(); }
  }
  // Os sacos de areia na borda que não emenda com outra trincheira.
  for (let k = 0; k < 4; k++) {
    if (mask & (1 << k)) continue;
    const [a, c] = EDGE_CORNERS[k];
    for (let t = 0.12; t < 0.95; t += 0.21) {
      if (t > done + 0.05) break;
      const x = a.x + (c.x - a.x) * t, y = a.y + (c.y - a.y) * t;
      ctx.fillStyle = '#b8a77a'; ctx.strokeStyle = 'rgba(80,66,40,0.7)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.ellipse(x * 0.86, y * 0.86 - 1.2, 4.2, 2.1, Math.atan2(c.y - a.y, c.x - a.x), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  if (!o.complete) { ctx.fillStyle = '#7a5a36'; ctx.beginPath(); ctx.ellipse(10, -2, 6, 3, 0, 0, Math.PI * 2); ctx.fill(); }   // a terra tirada
  if (!o.hideMarker) marker(ctx, 0, TH * 0.4, o.shape, o.color, 2.6);
}

function paintWire(ctx, o, prog) {
  const mask = o.wallMask > 0 ? o.wallMask : 0, done = o.complete ? 1 : prog;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // As direções da linha: para os vizinhos de arame; sem vizinho, as duas diagonais do tile.
  const dirs = [];
  for (let k = 0; k < 4; k++) if (mask & (1 << k)) dirs.push(EDGE[k]);
  if (!dirs.length) dirs.push(EDGE[0], EDGE[2]);
  if (dirs.length === 1) dirs.push({ x: -dirs[0].x * 0.6, y: -dirs[0].y * 0.6 });
  const stake = (x, y) => {   // a estaca em X
    ctx.strokeStyle = '#5a3f24'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x - 2.4, y); ctx.lineTo(x + 1.6, y - 9); ctx.moveTo(x + 2.4, y); ctx.lineTo(x - 1.6, y - 9); ctx.stroke();
  };
  stake(0, 1);
  for (const d of dirs) stake(d.x * 0.85, d.y * 0.85 + 1);
  if (done < 0.5) { if (!o.hideMarker) marker(ctx, 0, TH * 0.4, o.shape, o.color, 2.4); return; }
  // As voltas de arame entre as estacas, com as farpas.
  ctx.strokeStyle = 'rgba(120,122,118,0.95)'; ctx.lineWidth = 0.7;
  for (const d of dirs) {
    const n = 4;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, cx = d.x * 0.85 * t, cy = d.y * 0.85 * t - 4.2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 2.6, 3.6, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(70,70,66,0.9)';
    for (let k = 1; k < 7; k++) { const t = k / 7; ctx.fillRect(d.x * 0.85 * t - 0.4, d.y * 0.85 * t - 7.4, 0.8, 0.8); }
  }
  if (!o.hideMarker) marker(ctx, 0, TH * 0.4, o.shape, o.color, 2.4);
}

// ------------------------------------------------------------- a nuvem de gás

// Em px de tela, já com o zoom: a nuvem de raio r tiles é uma elipse de r·√2·TW/2 por r·√2·TH/2. alpha: o tempo que
// resta (some no fim); t: o relógio de apresentação, para os tufos se moverem devagar; seed: cada nuvem com o seu desenho.
export function paintGasCloud(ctx, x, y, r, z, alpha, t, seed) {
  const rx = r * TW * 0.707 * z, ry = r * TH * 0.707 * z;
  ctx.save();ctx.strokeStyle=`rgba(201,192,100,${(.32*alpha).toFixed(3)})`;ctx.lineWidth=Math.max(.8,z);ctx.setLineDash([4*z,5*z]);ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.stroke();ctx.restore();
  for (let k = 0; k < 8; k++) {
    const a = k * 2.399 + seed * 0.7 + t / 5200, d = (0.25 + 0.6 * (((k * 37 + seed * 13) % 10) / 10)) * (1 + 0.06 * Math.sin(t / 900 + k));
    const px = x + Math.cos(a) * rx * d * 0.62, py = y + Math.sin(a) * ry * d * 0.62 - 6 * z;
    const pr = rx * (0.36 + 0.08 * Math.sin(t / 1300 + k * 1.7));
    const gr = ctx.createRadialGradient(px, py, 0, px, py, pr);
    gr.addColorStop(0, `rgba(196,200,96,${(0.22 * alpha).toFixed(3)})`);
    gr.addColorStop(0.6, `rgba(178,186,90,${(0.13 * alpha).toFixed(3)})`);
    gr.addColorStop(1, 'rgba(170,180,90,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.62, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------------- miniaturas do painel

const thumbs = new Map();
export function warThumbnail(type, color, shape) {
  const key = warRevision()+':'+type + ':' + (color || '') + ':' + (shape || '');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas'); c.width=c.height=288;
  const x = c.getContext('2d');x.scale(3,3);
  const o = { dir: 1, frame: 0, color: color || '#406e91', shape: shape || 'square', complete: true, progress: 1, hideMarker: true,noMarker:true, wallMask: 5 };
  if(type==='gasMortar'&&warReady(type)){x.translate(48,80);x.scale(1.5,1.5);paintWarUnit(x,type,{...o,noMarker:true});}
  else if (type === 'tank') { x.translate(48, 60); x.scale(.83, .83); paintTank(x, o); }
  else if (type === 'fighter' || type === 'bomber' || type === 'airship') { x.translate(48, 50); const k = type === 'fighter' ? 1.25 : type === 'bomber' ? 0.85 : 0.72; x.scale(k, k); paintAircraft(x, type, o); }
  else if (type === 'airfield') { x.translate(48, 56); x.scale(0.42, 0.42); paintWarBuilding(x,{type:'airfield',size:3},o,1); }
  else if (type === 'trench' || type === 'wire') { x.translate(48, 52); x.scale(1.2, 1.2); paintWarBuilding(x,{type,size:1},o,1); }
  else return null;
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

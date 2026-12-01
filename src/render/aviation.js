import {paintAviationSprite,aviationRevision,aviationReady,aviationInfo} from './aviation-art.js';
import {paintedPlate} from './aviation-finish.js';
import {finishFace,groundFringe} from './finish.js';
// Era 9, da aviação (rodada 43; fichas "O caça monoplano", "O bombardeiro pesado", "O transporte aéreo", "O
// porta-aviões", "O radar", "O tanque médio", "A bazuca", "A artilharia antiaérea" e "O lança-foguetes"), desenhada por
// código como a era 8 (render/greatwar.js), na mesma escala por tile e com a luz vinda de cima, à esquerda: o caça de
// uma asa só, todo de metal, com a cabine em bolha e a hélice de três pás; o bombardeiro pesado, de quatro motores e asa
// longa, com o nariz envidraçado e as torres; o avião de transporte, de dois motores, com a fuselagem redonda, as janelas
// e a porta do lado; os três no ar, nas 8 direções, com a sombra no chão desenhada à parte (renderer.js), caindo em
// chamas e como destroço no chão; o porta-aviões, com a pista de voo, a ilha de um lado e os aviões a bordo estacionados
// na popa; o tanque médio, baixo, com a torre que gira e o canhão longo; o canhão antiaéreo rebocado, de dois canos para
// o alto sobre a plataforma de quatro braços; o caminhão lança-foguetes, com os trilhos inclinados na carroceria; a
// Estação de radar, com o mastro de treliça, a antena que gira e a casa de operação; e os efeitos do foguete, da
// antiaérea e do paraquedas. Formas genéricas da época: nenhuma insígnia nem emblema de país algum; a cor do dono vai na
// deriva, numa faixa e nas pontas das asas, e o marcador do dono vai por cima. Só apresentação: nada aqui muda o estado
// do jogo.

import { shade, mix, marker, shadow, poly } from './paint.js';
import { iso, TW, TH } from './iso.js';

export const AVIATION_AIR = ['monoplane', 'heavyBomber', 'transportPlane'];
export const AVIATION_VEHICLES = ['mediumTank', 'aaGun', 'rocketLauncher'];
export const AVIATION_TYPES = [...AVIATION_AIR, 'carrier', ...AVIATION_VEHICLES, 'bazooka', 'radar'];
// Os da era 9 que deixam destroço em vez de corpo (renderer.js, efeito 'corpse'); o avião cai do alto.
export const AVIATION_WRECKS = new Set([...AVIATION_AIR, ...AVIATION_VEHICLES]);
// A altura do voo (px do desenho, no zoom 1), a sombra no chão (meio-eixos) e a altura do desenho acima do corpo do avião.
export const AVIATION_ALT = { monoplane: 60, heavyBomber: 76, transportPlane: 68 };
export const AVIATION_SHADOW = { monoplane: [15, 5], heavyBomber: [38, 13], transportPlane: [29, 10] };
export const AVIATION_HEIGHT = { monoplane: 20, heavyBomber: 28, transportPlane: 24 };
export const PLANE_BOX = { x0: -124, y0: -100, x1: 124, y1: 88 };
export const VEHICLE_BOX = { x0: -108, y0: -116, x1: 108, y1: 62 };
export const CARRIER_BOX = { x0: -100, y0: -108, x1: 100, y1: 64 };
export const RADAR_BOX = { x0: -86, y0: -128, x1: 96, y1: 49 };
export const RADAR_HEAD_BOX = { x0: -26, y0: -32, x1: 26, y1: 10 };
export const RADAR_FRAMES = 16, RADAR_SPIN_MS = 400;   // uma volta da antena a cada 6,4 s
const MAST = { x: 0.42, y: -0.38, base: 0.24, top: 0.07, h: 80 };   // o mastro de treliça (tiles e px)
export const RADAR_MAST = { x: iso(MAST.x, MAST.y).x, y: iso(MAST.x, MAST.y).y - MAST.h };   // o alto do mastro (px)
export const RADAR_TOP = -RADAR_MAST.y + 22;   // o alto da antena acima do centro (barra de vida)
export const CARRIER_DECK = 11;   // a altura do convés (px), onde o avião pousa e de onde decola
export const PARA_MS = 1500;   // a descida do paraquedista

const PROP = '#2f2a22', GLASS = '#9fb9c6', GLASS_D = '#56707c';
const MONO = '#647059', HEAVY = '#5b5e49', TRANS = '#7a8263';
const TANK9 = '#6c7054', TRACK9 = '#2c2b27', TRACK9L = '#47463e', STEEL9 = '#4d5545', GUN9 = '#262722';
const CAB9 = '#77785a', HULL9 = '#7b8288', DECK9 = '#5a5850';

// ------------------------------------------------------------- utilidades (as da era 8, em render/greatwar.js)

// f: para a frente; r: para a direita; u: para cima. A tela achata o chão pela metade. roll inclina as asas (o avião
// caindo); pitch baixa o nariz. d: a profundidade (maior = mais perto de quem olha), para a ordem das peças.
function frame3(o, roll = 0, pitch = 0) {
  const th = ((o.dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const P = (f, r, u = 0) => { const hx = f * ct - r * st, hy = f * st + r * ct, uu = u - pitch * f; return { x: hx, y: hy * 0.5 - uu - roll * r * 2, d: hy + uu * 0.5 }; };
  return { P, ct, st, th };
}
// Um quadro girado para outra direção, com o centro num ponto do quadro de baixo (a torre do tanque, o canhão antiaéreo).
function subFrame(F, f0, r0, dir, lift = 0) {
  const th = ((dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const cx = f0 * F.ct - r0 * F.st, cy = f0 * F.st + r0 * F.ct;
  const P = (f, r, u = 0) => { const hx = cx + f * ct - r * st, hy = cy + f * st + r * ct, uu = u + lift; return { x: hx, y: hy * 0.5 - uu, d: hy + uu * 0.5 }; };
  return { P, ct, st, th };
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
  ctx.strokeStyle = 'rgba(20,20,16,0.55)'; ctx.lineWidth = 0.5;
  for (const fc of faces) { poly(ctx, fc.pts); ctx.fillStyle = shade(col, lit(fc.n[0], fc.n[1])); ctx.fill(); ctx.stroke(); paintedPlate(ctx,fc.pts); }
  poly(ctx, [P(f0, r0, u1), P(f1, r0, u1), P(f1, r1, u1), P(f0, r1, u1)]); ctx.fillStyle = shade(top || col, 1.12); ctx.fill(); ctx.stroke();paintedPlate(ctx,[P(f0,r0,u1),P(f1,r0,u1),P(f1,r1,u1),P(f0,r1,u1)]);
}
function fillPoly(ctx, pts, col, line = 'rgba(24,24,18,0.5)', lw = 0.45) { poly(ctx, pts); ctx.fillStyle = col; ctx.fill(); paintedPlate(ctx,pts); if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); } }
function segment(ctx, a, b, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
function dot(ctx, p, rx, ry, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
const lerp = (a, b, t) => a + (b - a) * t;
function hull(pts) {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// Um corpo redondo ao longo de f (fuselagem, motor, cano grosso, foguete): o envoltório dos anéis do perfil [[f, raio]],
// com o degradê de través (claro do lado da luz) e um brilho comprido.
function tube(ctx, P, prof, col, r0 = 0, u0 = 0, line = 'rgba(22,22,18,0.55)', lw = 0.45, shine = true) {
  const pts = [];
  for (const [f, R] of prof) { if (R <= 0.02) pts.push(P(f, r0, u0)); else for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push(P(f, r0 + Math.cos(a) * R, u0 + Math.sin(a) * R)); } }
  const h = hull(pts);
  if (h.length < 3) return;
  const a = P(prof[0][0], r0, u0), b = P(prof[prof.length - 1][0], r0, u0);
  let nx = a.y - b.y, ny = b.x - a.x; const n = Math.hypot(nx, ny);
  if (n < 1e-6) { nx = -0.6; ny = -0.8; } else { nx /= n; ny /= n; }
  if (nx * -0.6 + ny * -0.8 < 0) { nx = -nx; ny = -ny; }   // n aponta para a luz
  const W = Math.max(...prof.map((q) => q[1])) * 1.1 + 0.01, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const g = ctx.createLinearGradient(cx + nx * W, cy + ny * W, cx - nx * W, cy - ny * W);
  g.addColorStop(0, shade(col, 1.25)); g.addColorStop(0.42, col); g.addColorStop(1, shade(col, 0.6));
  poly(ctx, h); ctx.fillStyle = g; ctx.fill();paintedPlate(ctx,h);
  if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); }
  if (shine && n > 2) {
    const i = prof.length > 2 ? 1 : 0, j = prof.length - 2 > i ? prof.length - 2 : prof.length - 1;
    const p = P(prof[i][0], r0, u0), q = P(prof[j][0], r0, u0), w0 = prof[i][1] * 0.5, w1 = prof[j][1] * 0.5;
    ctx.strokeStyle = 'rgba(255,255,240,0.2)'; ctx.lineWidth = Math.max(0.3, Math.min(w0, w1) * 0.5);
    ctx.beginPath(); ctx.moveTo(p.x + nx * w0, p.y + ny * w0); ctx.lineTo(q.x + nx * w1, q.y + ny * w1); ctx.stroke();
  }
}
// Um corpo redondo de pé (o pedestal, o eixo da antena): os anéis de baixo e de cima.
function post(ctx, P, f, r, u0, u1, R, col) {
  const pts = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; pts.push(P(f + Math.cos(a) * R, r + Math.sin(a) * R, u0), P(f + Math.cos(a) * R, r + Math.sin(a) * R, u1)); }
  const h = hull(pts), top = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; top.push(P(f + Math.cos(a) * R, r + Math.sin(a) * R, u1)); }
  const xs = h.map((p) => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const g = ctx.createLinearGradient(x0, 0, x1 + 0.01, 0);
  g.addColorStop(0, shade(col, 1.18)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, 0.66));
  fillPoly(ctx, h, g, 'rgba(22,22,18,0.5)', 0.4);
  fillPoly(ctx, top, shade(col, 1.12), 'rgba(22,22,18,0.4)', 0.35);
}
// A roda de lado, no plano r constante.
function wheelSide(ctx, P, f, r, u, R, tire, hub, spin = -1) {
  const pts = [];
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push(P(f + Math.cos(a) * R, r, u + Math.sin(a) * R)); }
  fillPoly(ctx, pts, tire, 'rgba(10,10,8,0.5)', 0.35);
  const c = P(f, r, u);
  ctx.fillStyle = hub; ctx.beginPath(); ctx.arc(c.x, c.y, R * 0.42, 0, Math.PI * 2); ctx.fill();
  if (spin >= 0) { const a = spin * Math.PI / 2, q = P(f + Math.cos(a) * R * 0.75, r, u + Math.sin(a) * R * 0.75); segment(ctx, c, q, 0.45, 'rgba(170,170,160,0.7)'); }
}
// A hélice: o disco transparente do giro e as pás, num ângulo ou no outro conforme o quadro.
function propeller(ctx, P, f, r, u, R, frame, blades = 3) {
  const pts = [];
  for (let k = 0; k < 18; k++) { const a = (k / 18) * Math.PI * 2; pts.push(P(f, r + Math.cos(a) * R, u + Math.sin(a) * R)); }
  poly(ctx, pts); ctx.fillStyle = 'rgba(64,60,50,0.17)'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,38,30,0.25)'; ctx.lineWidth = 0.3; ctx.stroke();
  const c = P(f, r, u);
  for (let b = 0; b < blades; b++) {
    const a = (frame ? Math.PI / blades : 0) + (b * Math.PI * 2) / blades + 0.4;
    segment(ctx, c, P(f, r + Math.cos(a) * R * 0.96, u + Math.sin(a) * R * 0.96), 0.75, PROP);
  }
}
function flash(ctx, p, r) {
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, 'rgba(255,250,220,0.98)'); g.addColorStop(0.4, 'rgba(255,200,90,0.9)'); g.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
}
function smokePuffs(ctx, pts, dark = false) {
  pts.forEach(([p, r], k) => {
    const a = (dark ? 0.5 : 0.36) * (1 - k / (pts.length + 1));
    const g = ctx.createRadialGradient(p.x - r * 0.25, p.y - r * 0.25, 0, p.x, p.y, r);
    const tone = dark ? '52,48,44' : '190,186,176';
    g.addColorStop(0, `rgba(${tone},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  });
}
// Estado de dano: 0 inteiro, 1 avariado, 2 muito avariado, 3 destroço.
export function aviationCondition(o = {}) { return o.dying ? 3 : o.integrity < 0.35 ? 2 : o.integrity < 0.7 ? 1 : 0; }
const burnt = (c, o) => (o.dying ? mix(shade(c, 0.66), '#3b342d', 0.32) : c);

// ------------------------------------------------------------- os aviões

const SPEC = {
  monoplane: {
    col: MONO, k: 2,
    body: [[9.2, 0.5], [8.4, 1.05], [7.2, 1.36], [3.2, 1.46], [0, 1.4], [-5, 0.98], [-10.6, 0.38]],
    wing: { root: [3.7, -2.7], tip: [1.6, -0.5], r0: 1.1, span: 11.4, u0: -0.95, u1: -0.3 },
    tail: { root: [-7.8, -10.3], tip: [-8.8, -9.9], r0: 0.35, span: 4.3, u0: 0.2, u1: 0.3 },
    fin: [[-10.9, 0.3], [-7.6, 0.55], [-9.3, 4.6], [-10.6, 4.5]],
    spinner: [[10.3, 0], [9.2, 0.55], [8.6, 0.62]],
    props: [{ f: 9.5, r: 0, u: 0, R: 3.5, blades: 3 }],
    engines: [],
    band: [-3.6, -2.6], guns: [[4.2, -3.6, -0.8], [4.2, 3.6, -0.8]],
    smoke: [[0, 0]], top: 6.5,
  },
  heavyBomber: {
    col: HEAVY, k: 2,
    body: [[17.2, 0.55], [16.3, 1.4], [14.5, 1.85], [10, 2.05], [-6, 2.0], [-12, 1.35], [-16.4, 0.7], [-17.4, 0.4]],
    wing: { root: [4.6, -3.6], tip: [1.8, -1.2], r0: 1.8, span: 22.5, u0: 0.1, u1: 1.0 },
    tail: { root: [-12.6, -16.3], tip: [-13.6, -15.4], r0: 0.6, span: 8.2, u0: 0.6, u1: 0.8 },
    fin: [[-17.2, 1.0], [-12.2, 1.4], [-14.8, 8.8], [-16.6, 8.6]],
    props: [-12.6, -6.4, 6.4, 12.6].map((r) => ({ f: 6.5, r, u: 0.3 + Math.abs(r) * 0.03, R: 2.5, blades: 3 })),
    engines: [-12.6, -6.4, 6.4, 12.6].map((r) => ({ f0: -1.4, f1: 5.9, r, u: 0.3 + Math.abs(r) * 0.03, R: 1.0 })),
    band: [-8.6, -7.2], guns: [],
    smoke: [[1.5, 12.6], [1.5, -6.4]], top: 10.5,
  },
  transportPlane: {
    col: TRANS, k: 2,
    body: [[13.4, 0.6], [12.6, 1.45], [11.2, 1.88], [8.5, 2.0], [-4.5, 1.95], [-9, 1.3], [-12.9, 0.55]],
    wing: { root: [4.1, -2.9], tip: [1.4, -0.6], r0: 1.6, span: 19, u0: -1.0, u1: -0.1 },
    tail: { root: [-9.5, -12.7], tip: [-10.5, -12.1], r0: 0.5, span: 6.6, u0: 0.4, u1: 0.5 },
    fin: [[-13.1, 1.0], [-9.4, 1.3], [-11.3, 6.4], [-12.6, 6.3]],
    props: [-5.6, 5.6].map((r) => ({ f: 5.5, r, u: -0.6, R: 2.6, blades: 3 })),
    engines: [-5.6, 5.6].map((r) => ({ f0: -2.2, f1: 5.0, r, u: -0.6, R: 1.18 })),
    band: [-6.8, -6.0], guns: [],
    smoke: [[1, 5.6]], top: 8,
  },
};

export function aviationAirKey(kind, o) {
  return `av:${kind}:${aviationRevision()}:${(o.integrity??1)<.5?1:0}:${o.banking?1:0}:${o.deploying?1:0}:${(o.dir | 0) & 7}:${(o.frame | 0) & 1}:${o.fire ? 1 : 0}:${o.falling ? 1 : 0}:${aviationCondition(o)}:${o.color || '-'}:${o.shape || '-'}:${o.noMarker ? 1 : 0}`;
}

// kind: 'monoplane', 'heavyBomber' ou 'transportPlane'. o: { dir, frame (a hélice), fire, falling, dying, integrity,
// color, shape, noMarker }. A origem é o corpo do avião no ar; a sombra no chão é do renderizador. dying: o destroço no chão.
export function paintAviationAir(ctx, kind, o) {
  if(paintAviationSprite(ctx,kind,o))return;
  const S = SPEC[kind] || SPEC.monoplane;
  if (o.dying) return paintPlaneWreck(ctx, kind, S, o);
  const F = frame3(o, o.falling ? 0.3 : 0, o.falling ? 0.2 : 0), { P, ct, st } = F;
  const cond = aviationCondition(o);
  ctx.save();
  ctx.scale(S.k, S.k);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const col = S.col, wingCol = shade(col, 1.06), owner = o.color || '#8a7a55';
  const tailF = S.body[S.body.length - 1][0];
  // A fumaça atrás: caindo, grossa e escura; muito avariado, um fio de um motor.
  if (o.falling) smokePuffs(ctx, Array.from({ length: 6 }, (_, k) => [P(tailF - 2 - k * 3.4, 0, 1 + k * 0.8), 1.6 + k * 0.75]), true);
  else if (cond === 2) for (const [f, r] of S.smoke) smokePuffs(ctx, Array.from({ length: 4 }, (_, k) => [P(f - 4 - k * 3, r, 0.6 + k * 0.5), 0.9 + k * 0.5]), true);
  const nearSide = ct > 0.2 ? 1 : ct < -0.2 ? -1 : 0;   // o lado (r) que fica mais perto de quem olha
  const noseToCam = st > 0.25, w = S.wing;
  const wingHalf = (s) => {
    const span = w.span;
    const pts = [P(w.root[0], s * w.r0, w.u0), P(w.tip[0], s * span, w.u1), P(w.tip[1], s * span, w.u1), P(w.root[1], s * w.r0, w.u0)];
    fillPoly(ctx, pts, wingCol, 'rgba(24,24,18,0.5)', 0.45);
    // Panel seams and fasteners are projected on the wing, not painted in screen space.
    for(const t of [.22,.45,.68]){const rr=s*lerp(w.r0,span,t),u=lerp(w.u0,w.u1,t),f0=lerp(w.root[0],w.tip[0],t),f1=lerp(w.root[1],w.tip[1],t);segment(ctx,P(f0,rr,u+.015),P(f1,rr,u+.015),.12,'rgba(28,32,27,.35)');for(const q of [.2,.5,.8])dot(ctx,P(lerp(f0,f1,q),rr,u+.02),.09,.07,'rgba(232,222,188,.6)');}
    // o aileron: um risco paralelo ao bordo de fuga, na metade de fora
    const a = 0.5, b = 0.94, ch = (t, k) => lerp(lerp(w.root[1], w.root[0], k), lerp(w.tip[1], w.tip[0], k), t);
    segment(ctx, P(ch(a, 0.28), s * lerp(w.r0, span, a), lerp(w.u0, w.u1, a)), P(ch(b, 0.28), s * lerp(w.r0, span, b), lerp(w.u0, w.u1, b)), 0.3, 'rgba(30,30,24,0.45)');
    // a ponta da asa na cor do dono
    const t0 = 0.86, tip = [P(lerp(w.root[0], w.tip[0], t0), s * lerp(w.r0, span, t0), lerp(w.u0, w.u1, t0)), P(w.tip[0], s * span, w.u1), P(w.tip[1], s * span, w.u1), P(lerp(w.root[1], w.tip[1], t0), s * lerp(w.r0, span, t0), lerp(w.u0, w.u1, t0))];
    fillPoly(ctx, tip, owner, 'rgba(24,24,18,0.45)', 0.35);
    for (const e of S.engines.filter((q) => Math.sign(q.r) === s).sort((a, b) => P(a.f1, a.r, a.u).d - P(b.f1, b.r, b.u).d)) engine(e);
  };
  const engine = (e) => {
    const prop = S.props.find((p) => p.r === e.r);
    if (prop && !noseToCam) propeller(ctx, P, prop.f, prop.r, prop.u, prop.R, o.frame | 0, prop.blades);
    tube(ctx, P, [[e.f1 + 0.5, e.R * 0.35], [e.f1, e.R * 0.85], [e.f1 - 1.2, e.R], [e.f0 + 1, e.R * 0.85], [e.f0, e.R * 0.4]], burnt(shade(col, 0.88), o), e.r, e.u);
    segment(ctx, P(e.f1 - 1.6, e.r + e.R * 0.6, e.u + e.R * 0.5), P(e.f1 - 3.4, e.r + e.R * 0.6, e.u + e.R * 0.5), 0.35, 'rgba(30,26,20,0.6)');   // o escapamento
    if (o.falling && e === S.engines[0]) flash(ctx, P(e.f1 - 1, e.r, e.u + 1), 2.6);
    if (prop && noseToCam) propeller(ctx, P, prop.f, prop.r, prop.u, prop.R, o.frame | 0, prop.blades);
  };
  const tailHalf = (s) => {
    const t = S.tail;
    fillPoly(ctx, [P(t.root[0], s * t.r0, t.u0), P(t.tip[0], s * t.span, t.u1), P(t.tip[1], s * t.span, t.u1), P(t.root[1], s * t.r0, t.u0)], wingCol);
  };
  const fin = () => {
    fillPoly(ctx, S.fin.map(([f, u]) => P(f, 0, u)), owner, 'rgba(24,24,18,0.6)', 0.45);
    const [a, b, c, d] = S.fin;   // o leme, um pouco mais escuro
    fillPoly(ctx, [P(a[0], 0, a[1]), P(lerp(a[0], b[0], 0.3), 0, lerp(a[1], b[1], 0.3)), P(lerp(d[0], c[0], 0.3), 0, lerp(d[1], c[1], 0.3)), P(d[0], 0, d[1])], shade(owner, 0.8), null);
  };
  // De baixo para cima e de longe para perto: as asas do lado de longe (com os motores), a cauda, a fuselagem, a cabine
  // e o que vai em cima dela, a asa do lado de perto e a deriva.
  for (const s of [-1, 1]) if (s !== nearSide) wingHalf(s);
  for (const s of [-1, 1]) tailHalf(s);
  if (noseToCam) fin();
  if (!S.engines.length && !noseToCam) for (const p of S.props) propeller(ctx, P, p.f, p.r, p.u, p.R, o.frame | 0, p.blades);
  tube(ctx, P, S.body, burnt(col, o));
  // a faixa do dono em volta da fuselagem
  const bandF = S.band, rB = S.body.reduce((m, q) => (q[0] <= bandF[1] + 0.6 && q[0] >= bandF[0] - 3 ? Math.max(m, q[1]) : m), 0) || 1;
  const ringAt = (f, R) => Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (k / 8); return P(f, Math.cos(a) * R * 1.01, Math.sin(a) * R * 1.01); });
  const rb0 = rB * 0.95;
  fillPoly(ctx, [...ringAt(bandF[0], rb0), ...ringAt(bandF[1], rb0).reverse()], owner, null);
  if (kind === 'monoplane') paintMonoDetail(ctx, P, o);
  else if (kind === 'heavyBomber') paintHeavyDetail(ctx, P, o, nearSide);
  else paintTransportDetail(ctx, P, o, nearSide);
  if (S.spinner) tube(ctx, P, S.spinner, '#2b2d29', 0, 0, 'rgba(10,10,8,0.5)', 0.35, false);
  if (!S.engines.length && noseToCam) for (const p of S.props) propeller(ctx, P, p.f, p.r, p.u, p.R, o.frame | 0, p.blades);
  if (nearSide) wingHalf(nearSide);
  if (!noseToCam) fin();
  if (o.fire) for (const [f, r, u] of S.guns) flash(ctx, P(f + 0.8, r, u), 1.9);
  if (!o.noMarker && !o.falling) { const t = P(tailF * 0.45, 0, S.top); marker(ctx, t.x, t.y, o.shape || 'square', owner, 2.0); }
  ctx.restore();
}

// O caça: a cabine em bolha, os escapamentos e as metralhadoras nas asas.
function paintMonoDetail(ctx, P, o) {
  const pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6, f = lerp(0.1, 3.8, t), s = Math.sin(Math.PI * t) ** 0.7; for (let k = 0; k <= 6; k++) { const a = Math.PI * (k / 6); pts.push(P(f, Math.cos(a) * 0.82 * s, 1.15 + Math.sin(a) * 1.1 * s)); } }
  const h = hull(pts);
  const c = P(1.9, 0, 2.2), g = ctx.createRadialGradient(c.x - 0.8, c.y - 0.8, 0, c.x, c.y, 3.2);
  g.addColorStop(0, '#e6f2f6'); g.addColorStop(0.35, o.dying ? '#4a4a44' : GLASS); g.addColorStop(1, GLASS_D);
  fillPoly(ctx, h, g, 'rgba(20,24,26,0.6)', 0.4);
  segment(ctx, P(2.6, -0.8, 1.6), P(2.6, 0.8, 1.6), 0.3, 'rgba(30,34,36,0.5)');   // o caixilho
  for (const s of [-1, 1]) segment(ctx, P(7.2, s * 1.2, 0.45), P(5.6, s * 1.25, 0.45), 0.5, 'rgba(36,30,24,0.75)');   // os escapamentos
  for (const s of [-1, 1]) segment(ctx, P(3.7, s * 3.6, -0.8), P(5.1, s * 3.6, -0.8), 0.4, '#232320');   // as metralhadoras
}

// O bombardeiro pesado: o nariz envidraçado, o para-brisa, a torre de cima com os dois canos e a torre da cauda.
function paintHeavyDetail(ctx, P, o, nearSide) {
  const glass = o.dying ? '#3d3c37' : GLASS;
  tube(ctx, P, [[17.3, 0.5], [16.4, 1.3], [14.6, 1.7]], glass, 0, 0.05, 'rgba(24,30,32,0.6)', 0.4);
  for (const f of [15.3, 16.3]) segment(ctx, P(f, -1.2, 0.9), P(f, 1.2, 0.9), 0.25, 'rgba(40,48,52,0.6)');   // a armação do nariz
  fillPoly(ctx, [P(12.4, -1.1, 1.8), P(13.6, -0.9, 1.4), P(13.6, 0.9, 1.4), P(12.4, 1.1, 1.8)], GLASS_D, 'rgba(18,22,24,0.6)', 0.35);
  const turret = (f, u, R) => {
    const pts = [];
    for (let k = 0; k <= 8; k++) for (let j = 0; j <= 3; j++) { const a = (k / 8) * Math.PI * 2, b = (j / 3) * Math.PI / 2; pts.push(P(f + Math.cos(a) * R * Math.cos(b), Math.sin(a) * R * Math.cos(b), u + R * Math.sin(b))); }
    fillPoly(ctx, hull(pts), glass, 'rgba(20,24,26,0.6)', 0.35);
  };
  turret(5.2, 1.95, 1.05);
  for (const s of [-0.35, 0.35]) segment(ctx, P(5.6, s, 2.5), P(8.4, s, 2.6), 0.32, '#22221f');
  tube(ctx, P, [[-16.8, 0.65], [-17.9, 0.42], [-18.4, 0.1]], glass, 0, 0.1, 'rgba(20,24,26,0.6)', 0.3, false);
  segment(ctx, P(-17.6, 0, 0.2), P(-19.6, 0, 0.1), 0.3, '#22221f');
  if (nearSide) for (const f of [-9.6, -10.6]) dot(ctx, P(f, nearSide * 1.85, 0.7), 0.35, 0.3, 'rgba(26,30,30,0.85)');   // a janela da metralhadora do lado
}

// O transporte: o para-brisa, as janelas e a porta do lado que se vê.
function paintTransportDetail(ctx, P, o, nearSide) {
  fillPoly(ctx, [P(10.6, -1.25, 1.6), P(12.0, -0.95, 1.15), P(12.0, 0.95, 1.15), P(10.6, 1.25, 1.6)], o.dying ? '#3a3934' : GLASS_D, 'rgba(18,22,24,0.6)', 0.35);
  segment(ctx, P(11.3, 0, 1.45), P(11.9, 0, 1.2), 0.3, 'rgba(20,24,26,0.6)');   // o montante do para-brisa
  if (!nearSide) return;
  const s = nearSide, R = 1.95;
  for (const f of [7.6, 5.4, 3.2, 1.0, -1.2, -3.4]) {
    const q = [P(f - 0.42, s * R * 0.97, 0.55), P(f + 0.42, s * R * 0.97, 0.55), P(f + 0.42, s * R * 0.94, 1.05), P(f - 0.42, s * R * 0.94, 1.05)];
    fillPoly(ctx, q, o.dying ? '#2c2b27' : '#3c4c54', null);
  }
  const door = [P(-6.6, s * R * 0.99, -1.0), P(-5.0, s * R * 0.99, -1.0), P(-5.0, s * R * 0.97, 1.2), P(-6.6, s * R * 0.97, 1.2)];
  fillPoly(ctx, door, shade(TRANS, 0.62), 'rgba(230,226,200,0.55)', 0.3);
}

// O destroço no chão: a fuselagem partida, uma asa curta, a cauda caída de lado e a mancha queimada.
function paintPlaneWreck(ctx, kind, S, o) {
  const F = frame3(o, 0.1, 0), { P } = F;
  const R = Math.max(...S.body.map((q) => q[1]));
  ctx.save();
  ctx.scale(S.k, S.k);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const tailF = S.body[S.body.length - 1][0], noseF = S.body[0][0];
  ctx.fillStyle = 'rgba(28,24,20,0.42)';
  ctx.beginPath(); ctx.ellipse(0, 0, (noseF - tailF) * 0.55, (noseF - tailF) * 0.22, 0, 0, Math.PI * 2); ctx.fill();
  const col = burnt(S.col, o), w = S.wing;
  const u = R * 0.85, P2 = (f, r, uu) => P(f, r, uu + u);
  for (const s of [-1, 1]) {
    const span = s > 0 ? w.span * 0.55 : w.span;
    fillPoly(ctx, [P2(w.root[0], s * w.r0, -R * 0.7), P2(lerp(w.root[0], w.tip[0], span / w.span), s * span, -R * 0.75), P2(lerp(w.root[1], w.tip[1], span / w.span), s * span, -R * 0.75), P2(w.root[1], s * w.r0, -R * 0.7)], shade(col, 0.9), 'rgba(16,14,12,0.6)', 0.45);
  }
  for (const e of S.engines) if (!(e.r > 0 && Math.abs(e.r) > w.span * 0.5)) tube(ctx, P, [[e.f1, e.R * 0.8], [e.f0, e.R * 0.6]], shade(col, 0.75), e.r, e.u + u - R * 0.4, 'rgba(14,12,10,0.6)', 0.4, false);
  const cut = lerp(tailF, noseF, 0.36);
  tube(ctx, P, S.body.filter((q) => q[0] > cut).concat([[cut, R * 0.9]]), col, 0, u, 'rgba(14,12,10,0.6)', 0.45, false);
  // a cauda, solta e torta
  const T = subFrame(F, cut - 2.5, 1.6, ((o.dir | 0) + 1) & 7);
  tube(ctx, T.P, [[0, R * 0.8], [tailF - cut, R * 0.4]], shade(col, 0.92), 0, R * 0.6, 'rgba(14,12,10,0.6)', 0.4, false);
  fillPoly(ctx, S.fin.map(([f, uu]) => T.P(f - cut, 0.4 + uu * 0.5, R * 0.6 + 0.5)), shade(mix(o.color || '#8a7a55', '#2b2724', 0.55), 0.8), 'rgba(14,12,10,0.6)', 0.4);
  // os pedaços e as brasas
  for (let k = 0; k < 6; k++) { const a = k * 2.1 + (o.dir | 0), d = 3 + (k % 3) * 2.5, p = P(Math.cos(a) * d * 1.4, Math.sin(a) * d, 0.2); ctx.fillStyle = k % 2 ? '#2a2622' : '#4a443c'; ctx.fillRect(p.x - 0.7, p.y - 0.4, 1.4, 0.8); }
  dot(ctx, P(lerp(cut, noseF, 0.3), 0, u + R), 0.9, 0.6, 'rgba(255,150,60,0.55)');
  ctx.restore();
}

// ------------------------------------------------------------- os veículos

export function vehicleKey(kind, o) {
  return `av9:${kind}:${aviationRevision()}:${(o.integrity??1)<.5?1:0}:${(o.dir | 0) & 7}:${(o.aim ?? o.dir) & 7}:${o.moving ? 1 : 0}:${(o.frame | 0) & 3}:${o.fire ? 1 : 0}:${o.loaded === false ? 0 : 1}:${aviationCondition(o)}:${o.color || '-'}:${o.shape || '-'}:${o.noMarker ? 1 : 0}`;
}

// kind: 'mediumTank', 'aaGun' ou 'rocketLauncher'. o: { dir (o casco), aim (a torre ou o canhão), moving, frame (as
// lagartas ou as rodas), fire, loaded (os foguetes nos trilhos), integrity, dying, color, shape, noMarker }.
export function paintVehicle(ctx, kind, o) {
  if(paintAviationSprite(ctx,kind,kind==='aaGun'?{...o,dir:o.aim??o.dir}:o))return;
  ctx.save();
  ctx.scale(2.2, 2.2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (kind === 'aaGun') paintAAGun(ctx, o);
  else if (kind === 'rocketLauncher') paintRocketTruck(ctx, o);
  else paintMediumTank(ctx, o);
  ctx.restore();
}

// Fumaça leve de quem está muito avariado, e o fogo do destroço, no alto do casco.
function hurtSmoke(ctx, P, f, r, u, o) {
  const cond = aviationCondition(o);
  if (cond === 3) { flash(ctx, P(f, r, u + 0.6), 2.2); smokePuffs(ctx, [0, 1, 2].map((k) => [P(f - k * 0.8, r, u + 2.4 + k * 2.2), 1.6 + k * 0.7]), true); }
  else if (cond === 2) smokePuffs(ctx, [0, 1, 2].map((k) => [P(f - k * 0.6, r, u + 1.6 + k * 2), 1.1 + k * 0.6]), true);
}

function paintMediumTank(ctx, o) {
  const F = frame3(o, o.dying ? 0.1 : 0), { P, ct, st } = F;
  shadow(ctx, 0, 2, 25, 10.5, 0.27);
  const near = P(0, 1, 0).d >= P(0, -1, 0).d ? 1 : -1, side = Math.abs(ct) > 0.2;
  const col = burnt(TANK9, o), trk = burnt(TRACK9, o), trkL = burnt(TRACK9L, o);
  if (o.moving && !o.dying) smokePuffs(ctx, [0, 1, 2].map((k) => { const t = (k + (o.frame | 0) * 0.33) % 3; return [P(-11.5 - t * 1.6, (k - 1) * 4, 0.6 + t * 0.4), 1.2 + t * 0.5]; }));
  const track = (sd) => {
    const r0 = Math.min(sd * 3.3, sd * 6.3), r1 = Math.max(sd * 3.3, sd * 6.3);
    box(ctx, F, -10.4, 10.4, r0, r1, 0.15, 3.3, trk, trkL);
    if (sd !== near || !side) return;
    const rf = sd * 6.32, ph = ((o.frame | 0) & 3) * 0.55;
    for (const f of [-7.4, -3.7, 0, 3.7, 7.4]) wheelSide(ctx, P, f, rf, 1.55, 1.3, burnt('#34352f', o), burnt('#6a6b60', o));
    wheelSide(ctx, P, 9.2, rf, 2.0, 0.95, burnt('#2e2f2a', o), burnt('#55564d', o));
    wheelSide(ctx, P, -9.3, rf, 2.0, 0.9, burnt('#2e2f2a', o), burnt('#55564d', o));
    ctx.strokeStyle = 'rgba(120,118,104,0.55)'; ctx.lineWidth = 0.35;
    for (let f = -10 + ph; f < 10.2; f += 1.1) { const a = P(f, rf, 3.05), b = P(f, rf, 3.3), c = P(f, rf, 0.15), d = P(f, rf, 0.4); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
  };
  track(-near);
  box(ctx, F, -9.8, 9.8, -3.3, 3.3, 0.9, 3.4, col);
  track(near);
  // o casco de cima, sobre as lagartas, e a chapa inclinada da frente
  box(ctx, F, -10.0, 6.3, -6.4, 6.4, 3.3, 5.9, col, shade(col, 1.03));
  const gl = [P(6.3, -6.4, 5.9), P(6.3, 6.4, 5.9), P(10.5, 6.4, 3.3), P(10.5, -6.4, 3.3)];
  for (const sd of [-1, 1]) if (sd * ct > 0.05) fillPoly(ctx, [P(6.3, sd * 6.4, 3.3), P(10.5, sd * 6.4, 3.3), P(6.3, sd * 6.4, 5.9)], shade(col, lit(-sd * st, sd * ct)));
  if (0.6 * st * 2 + 0.8 > 0) {
    fillPoly(ctx, gl, shade(col, lit(ct * 0.6, st * 0.6) * 1.05));
    const hatch = [P(7.6, -3.2, 5.0), P(8.6, -3.2, 4.4), P(8.6, -1.4, 4.4), P(7.6, -1.4, 5.0)];
    fillPoly(ctx, hatch, shade(col, 0.82), 'rgba(20,20,16,0.4)', 0.3);
  }
  // a grade do motor e os escapamentos atrás
  ctx.strokeStyle = 'rgba(25,26,20,0.45)'; ctx.lineWidth = 0.32;
  for (const f of [-8.9, -8.1, -7.3, -6.5]) { const a = P(f, -3.8, 5.92), b = P(f, 3.8, 5.92); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  for (const sd of [-1, 1]) segment(ctx, P(-10.0, sd * 3.4, 4.6), P(-10.7, sd * 3.4, 4.6), 0.9, burnt('#2a2622', o));
  // Deck equipment, spare tracks, straps and dust follow the hull orientation.
  for(const sd of [-1,1]){box(ctx,F,-8,-4,sd<0?-5.7:4.2,sd<0?-4.2:5.7,5.95,6.8,burnt('#827457',o));segment(ctx,P(-6,sd*4.9,6.9),P(-6,sd*4.9,5.9),.35,'#3b3428');}
  for(let f=-9;f<5;f+=1.8){segment(ctx,P(f,-6.45,3.7),P(f+.8,-6.45,3.8),.25,'#a08b63');segment(ctx,P(f,6.45,3.7),P(f+.8,6.45,3.8),.25,'#a08b63');}
  // a torre: gira para o alvo; no destroço, solta e torta
  const T = subFrame(F, -0.6, 0, o.dying ? ((o.aim ?? o.dir) + 3) & 7 : o.aim ?? o.dir, o.dying ? 0.5 : 0), TP = T.P;
  const ringT = (u, k) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return TP(-0.2 + Math.cos(a) * (Math.cos(a) > 0 ? 3.9 : 3.5) * k, Math.sin(a) * 3.4 * k, u); });
  const lo = ringT(5.9, 1), hi = ringT(8.7, 0.86);
  const gunFar = TP(12, 0, 7.4).d < TP(0, 0, 7.4).d;
  const gun = () => {
    const drop = o.dying ? -1.2 : 0;
    tube(ctx, TP, [[3.4, 0.5], [14.4, 0.4]].map(([f, r]) => [f, r]), burnt(GUN9, o), 0, 7.4 + drop * 0.3, 'rgba(10,10,8,0.6)', 0.3);
    tube(ctx, TP, [[14.2, 0.62], [15.8, 0.62]], burnt('#30312b', o), 0, 7.4 + drop * 0.3, 'rgba(10,10,8,0.6)', 0.3, false);
    box(ctx, T, 2.9, 4.2, -1.7, 1.7, 6.3, 8.5, shade(col, 0.95));   // o mantelete
    if (o.fire) flash(ctx, TP(16.6, 0, 7.4), 3.4);
  };
  if (gunFar) gun();
  const sides = [];
  for (let i = 0; i < 12; i++) { const j = (i + 1) % 12, a = ((i + 0.5) / 12) * Math.PI * 2 + T.th; sides.push({ pts: [lo[i], lo[j], hi[j], hi[i]], d: (lo[i].d + lo[j].d) / 2, l: lit(Math.cos(a), Math.sin(a)) }); }
  sides.sort((a, b) => a.d - b.d);
  for (const sf of sides) fillPoly(ctx, sf.pts, shade(col, sf.l * 0.96), 'rgba(20,20,16,0.35)', 0.25);
  fillPoly(ctx, hi, shade(col, 1.14), 'rgba(20,20,16,0.5)', 0.4);
  post(ctx, TP, -1.4, 1.4, 8.7, 9.7, 0.95, shade(col, 0.9));   // a cúpula do comandante
  dot(ctx, TP(-1.4, 1.4, 9.75), 0.55, 0.3, 'rgba(20,20,16,0.6)');
  if (!gunFar) gun();
  hurtSmoke(ctx, P, -6, 0, 6, o);
  const a0 = TP(-2.9, -1.9, 8.7), a1 = TP(-2.9, -1.9, 17.4);   // a antena, que leva o marcador
  segment(ctx, a0, a1, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, a1.x, a1.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 2.3);
}

function paintAAGun(ctx, o) {
  const F = frame3(o, o.dying ? 0.12 : 0), { P, ct, st } = F;
  shadow(ctx, 0, 2, 19, 9, 0.24);
  const col = burnt(STEEL9, o), dark = burnt('#33372e', o), deployed = !o.moving;
  const plat = deployed ? 1.2 : 2.6;
  if (deployed) {   // os quatro braços abertos no chão, com as sapatas
    for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = P(df * 2.4, dr * 2.4, plat + 0.4), b = P(df * 8.4, dr * 8.4, 0.45);
      segment(ctx, a, b, 1.1, dark); segment(ctx, a, b, 0.35, shade(col, 1.2));
      dot(ctx, P(df * 8.4, dr * 8.4, 0.15), 1.3, 0.65, burnt('#2b2c27', o));
    }
  }
  const near = P(0, 1, 0).d >= P(0, -1, 0).d ? 1 : -1, tire = burnt('#202224', o), hub = burnt('#77796f', o);
  if (!deployed) {   // rebocado: as rodas de longe, a lança de reboque na frente e o apoio atrás
    for (const f of [-4.4, 4.4]) wheelSide(ctx, P, f, -near * 3.0, 1.35, 1.35, tire, hub, o.frame | 0);
    segment(ctx, P(2.4, 0, plat), P(8.4, 0, 1.4), 0.9, dark);
    dot(ctx, P(8.6, 0, 1.4), 0.6, 0.45, dark);
    segment(ctx, P(-2.4, 0, plat), P(-6, 0, 1.6), 0.9, dark);
  }
  box(ctx, F, -2.9, 2.9, -2.9, 2.9, plat, plat + 1.0, col, shade(col, 1.04));
  if (!deployed) {   // as rodas de perto e os braços dos lados dobrados sobre a plataforma
    for (const f of [-4.4, 4.4]) wheelSide(ctx, P, f, near * 3.0, 1.35, 1.35, tire, hub, o.frame | 0);
    for (const sd of [-1, 1]) segment(ctx, P(-2.6, sd * 2.5, plat + 1.25), P(2.6, sd * 2.5, plat + 1.25), 0.8, dark);
  }
  const top = plat + 1.0;
  post(ctx, P, 0, 0, top, top + 1.6, 1.45, shade(col, 0.92));   // o pedestal
  // o canhão: gira para o alvo, os dois canos para o alto
  const A = subFrame(F, 0, 0, o.dying ? (o.dir | 0) : o.aim ?? o.dir), AP = A.P, uT = top + 3.0;
  const el = o.dying ? 0.18 : 0.98, ce = Math.cos(el), se = Math.sin(el), L = 10.6;
  const facing = A.st > 0.15;
  const shield = () => fillPoly(ctx, [AP(2.0, -2.5, top + 1.2), AP(2.0, 2.5, top + 1.2), AP(1.6, 2.6, top + 4.1), AP(1.6, -2.6, top + 4.1)], shade(col, lit(A.ct, A.st) * 0.98), 'rgba(20,20,16,0.5)', 0.4);
  if (!facing) shield();
  box(ctx, A, -1.7, 1.5, -1.6, 1.6, top + 1.6, uT + 0.5, shade(col, 0.96));   // o berço
  for (const sd of [-1, 1]) dot(ctx, AP(-0.2, sd * 2.0, uT - 0.6), 0.65, 0.65, dark);   // os volantes de pontaria
  const barrels = [-1, 1].sort((p, q) => AP(0, p, 0).d - AP(0, q, 0).d);   // o cano de longe primeiro
  for (const sd of barrels) {
    const r = sd * 0.78, b0 = AP(-2.2 * ce, r, uT - 2.2 * se), b1 = AP(L * ce, r, uT + L * se), m = AP(4.4 * ce, r, uT + 4.4 * se);
    segment(ctx, b0, m, 1.75, burnt('#3a3d34', o));
    segment(ctx, b0, b1, 0.85, burnt(GUN9, o));
    segment(ctx, m, b1, 0.25, 'rgba(210,210,200,0.3)');
    dot(ctx, b1, 0.5, 0.5, '#141412');
    if (o.fire) flash(ctx, AP((L + 0.9) * ce, r, uT + (L + 0.9) * se), 2.6);
  }
  if (facing) shield();
  hurtSmoke(ctx, P, -1, 1, top + 1, o);
  const p0 = P(-2.4, -2.4, top), p1 = P(-2.4, -2.4, top + 12);   // o mastro do marcador
  segment(ctx, p0, p1, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, p1.x, p1.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 2.3);
}

function paintRocketTruck(ctx, o) {
  const F = frame3(o, o.dying ? 0.12 : 0), { P, ct, st } = F;
  shadow(ctx, 0, 2, 21, 8.5, 0.23);
  const near = P(0, 1, 0).d >= P(0, -1, 0).d ? 1 : -1, side = Math.abs(ct) > 0.15;
  const ws = [[7.2, 4.2], [-3.4, 4.4], [-6.9, 4.4]], R = 2.3, spin = o.frame | 0;
  const wheels = (nearOnes) => { for (const [f, r] of ws) for (const sd of [-1, 1]) { const isNear = P(f, sd * r, R).d >= P(f, -sd * r, R).d; if (isNear === nearOnes) wheelSide(ctx, P, f, sd * r, R, R, burnt('#1f2124', o), burnt('#8d9187', o), spin); } };
  wheels(false);
  const cab = burnt(CAB9, o);
  box(ctx, F, -10.2, 4.3, -4.3, 4.3, 2.3, 3.6, burnt('#3d4234', o));   // o chassi com a carroceria
  const glass = o.dying ? '#1e1d1a' : '#2a3238', cabFar = P(10.6, 0, 5).d < P(4.3, 0, 5).d;
  const hood = () => { box(ctx, F, 8.0, 11.0, -3.1, 3.1, 2.3, 6.4, cab, shade(cab, 0.95)); if (P(11, 0, 4).d > P(8, 0, 4).d) fillPoly(ctx, [P(11.02, -2.2, 3.0), P(11.02, 2.2, 3.0), P(11.02, 2.2, 5.6), P(11.02, -2.2, 5.6)], 'rgba(22,24,20,0.75)', null); };   // o capô com a grade
  if (cabFar) hood();
  box(ctx, F, 4.3, 8.0, -3.9, 3.9, 2.3, 9.2, cab);   // a cabine
  if (P(8, 0, 7).d > P(4.3, 0, 7).d) fillPoly(ctx, [P(8.02, -3, 6.6), P(8.02, 3, 6.6), P(8.02, 3, 8.6), P(8.02, -3, 8.6)], glass, null);
  for (const sd of [-1, 1]) if (P(6.1, sd * 3.9, 7).d > P(6.1, -sd * 3.9, 7).d) fillPoly(ctx, [P(5.4, sd * 3.92, 6.4), P(7.6, sd * 3.92, 6.4), P(7.6, sd * 3.92, 8.5), P(5.4, sd * 3.92, 8.5)], glass, null);
  if (!cabFar) hood();
  // Door handles, headlamps and tow bumper follow the cab in all views.
  for(const sd of [-1,1]){if(P(6,sd*3.95,5).d>P(6,-sd*3.95,5).d){segment(ctx,P(5.1,sd*3.96,5.5),P(5.9,sd*3.96,5.5),.28,'#c2b995');segment(ctx,P(4.8,sd*3.96,3),P(4.8,sd*3.96,6.2),.17,'#343a2c');}if(!cabFar)dot(ctx,P(11.04,sd*2.6,5.4),.5,.45,o.dying?'#333025':'#c5b783');}
  segment(ctx,P(11.2,-3.5,2.8),P(11.2,3.5,2.8),.65,'#4a493d');
  // os trilhos inclinados, apoiados atrás e nas duas pernas
  const lift = o.dying ? 0.45 : 1, rear = { f: -9.0, u: 4.8 }, front = { f: 5.9, u: 4.8 + 6.0 * lift };
  const railU = (f) => lerp(rear.u, front.u, (f - rear.f) / (front.f - rear.f));
  const steel = burnt('#3b3f37', o);
  for (const sd of [-1, 1]) { segment(ctx, P(-1.2, sd * 3.0, 3.6), P(-1.2, sd * 3.0, railU(-1.2) - 0.2), 0.9, steel); segment(ctx, P(-8.8, sd * 3.0, 3.6), P(-8.8, sd * 3.0, railU(-8.8) - 0.1), 0.9, steel); }
  const rails = [-3.3, -2.2, -1.1, 0, 1.1, 2.2, 3.3], order = [...rails].sort((a, b) => P(0, a, 0).d - P(0, b, 0).d);
  for (const f of [-8.2, -1.2, 5.0]) segment(ctx, P(f, -3.8, railU(f) - 0.25), P(f, 3.8, railU(f) - 0.25), 0.55, steel);
  for (const r of order) {
    segment(ctx, P(rear.f, r, rear.u), P(front.f, r, front.u), 0.5, burnt('#2e312a', o));
    if (o.loaded !== false && !o.dying) {
      const f0 = -7.0, f1 = 3.6;
      tube(ctx, P, [[f1 + 1.3, 0.05], [f1, 0.42], [f0 + 0.6, 0.42], [f0, 0.36]], '#6c705c', r, railU((f0 + f1) / 2) + 0.45, 'rgba(18,18,14,0.55)', 0.25, false);
      dot(ctx, P(f1 + 0.35, r, railU(f1) + 0.45), 0.42, 0.32, '#8a6a3a');
      segment(ctx, P(f0 + 0.2, r - 0.45, railU(f0) + 0.4), P(f0 + 0.2, r + 0.45, railU(f0) + 0.4), 0.3, '#2a2b26');
    }
  }
  if (o.fire) { for (const r of [-2.2, 0, 2.2]) flash(ctx, P(front.f + 0.8, r, front.u + 0.4), 2.4); smokePuffs(ctx, [0, 1, 2].map((k) => [P(rear.f - 1.5 - k * 1.8, (k - 1) * 2.2, rear.u + 0.5 + k * 0.6), 2 + k * 0.7])); }
  wheels(true);
  hurtSmoke(ctx, P, 6, 0, 9.2, o);
  const roof = P(6.1, 0, 9.2), flagTop = P(6.1, 0, 16.8);
  segment(ctx, roof, flagTop, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, flagTop.x, flagTop.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 2.3);
}

// ------------------------------------------------------------- o porta-aviões

export function carrierKey(o) {
  return `carrier:${aviationRevision()}:${(o.dir | 0) & 7}:${Math.max(0, Math.min(6, o.planes | 0))}:${o.wake ? 1 : 0}:${o.dmg | 0}:${o.dying ? 1 : 0}:${o.color || '-'}:${o.shape || '-'}`;
}

// O contorno do convés de voo e o da linha d'água, ponto a ponto (f, r), da popa a bombordo até a proa e de volta.
const DECK = [[-32.5, -5.4], [24, -5.4], [30, -3.8], [33.6, -1.3], [33.6, 1.3], [30, 3.8], [24, 5.2], [-32.5, 5.2]];
const WATER = [[-30.6, -3.7], [20, -4.3], [27, -3.0], [31.4, -0.7], [31.4, 0.7], [27, 3.0], [20, 4.3], [-30.6, 3.7]];
const DECK_U = 5.6;
const PARKED = [[-27.4, -2.5], [-27.4, 1.6], [-21.8, -2.5], [-21.8, 1.6], [-16.2, -2.5], [-16.2, 1.6]];

// o: { dir, planes (os aviões a bordo, até 6), wake (andando), dmg (0 a 2), dying (afundando), color, shape }
export function paintCarrier(ctx, o) {
  if(paintAviationSprite(ctx,'carrier',o))return;
  const F = frame3(o), { P, ct, st } = F;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const hullCol = o.dying ? shade(HULL9, 0.62) : HULL9, deckCol = o.dying ? shade(DECK9, 0.6) : DECK9;
  if (o.wake) {   // a esteira atrás da popa e a onda da proa
    fillPoly(ctx, [P(-30.6, -3.6, 0), P(-46, -1.2, 0), P(-48, 0, 0), P(-46, 1.2, 0), P(-30.6, 3.6, 0)], 'rgba(235,244,248,0.32)', null);
    for (const sd of [-1, 1]) { const a = P(31.4, 0, 0), b = P(26, sd * 5.4, 0), c = P(18, sd * 6.2, 0); ctx.strokeStyle = 'rgba(240,248,252,0.6)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, c.x, c.y); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(20,30,36,0.22)'; poly(ctx, WATER.map(([f, r]) => P(f, r * 1.25, 0))); ctx.fill();   // a sombra na água
  // o costado: as faces de fora, de longe para perto, numa faixa de baixo (o casco) e outra de cima (a galeria escura)
  const level = (t) => DECK.map(([f, r], i) => [lerp(WATER[i][0], f, t), lerp(WATER[i][1], r, t)]);
  const band = (t0, t1, col) => {
    const a = level(t0), b = level(t1), faces = [];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length, ef = DECK[j][0] - DECK[i][0], er = DECK[j][1] - DECK[i][1], L = Math.hypot(ef, er) || 1;
      const nf = er / L, nr = -ef / L, nx = nf * ct - nr * st, ny = nf * st + nr * ct;
      const pts = [P(a[i][0], a[i][1], t0 * DECK_U), P(a[j][0], a[j][1], t0 * DECK_U), P(b[j][0], b[j][1], t1 * DECK_U), P(b[i][0], b[i][1], t1 * DECK_U)];
      faces.push({ pts, d: pts.reduce((s, p) => s + p.d, 0) / 4, l: lit(nx, ny) });
    }
    faces.sort((x, y) => x.d - y.d);
    for (const fc of faces) fillPoly(ctx, fc.pts, shade(col, fc.l), 'rgba(20,22,24,0.35)', 0.3);
  };
  band(0, 0.14, shade(hullCol, 0.55));   // a faixa escura da linha d'água
  band(0.14, 0.76, hullCol);
  band(0.76, 1, shade(hullCol, 0.62));
  // Hull plates and portholes stay on the visible side.
  for(const sd of [-1,1])if(P(0,sd*5,4).d>P(0,-sd*5,4).d){for(let f=-24;f<24;f+=4){segment(ctx,P(f,sd*5.1,2.1),P(f,sd*5.1,6.2),.14,'rgba(25,29,30,.45)');dot(ctx,P(f+1.5,sd*5.13,5.2),.28,.23,'#242c30');}}
  // o convés de voo, com as faixas, a linha do meio e a faixa do dono na popa
  const deck = DECK.map(([f, r]) => P(f, r, DECK_U));
  fillPoly(ctx, deck, deckCol, 'rgba(20,20,18,0.6)', 0.5);
  ctx.save(); poly(ctx, deck); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 0.25;
  for (let f = -31; f < 33; f += 1.4) { const a = P(f, -5.4, DECK_U), b = P(f, 5.2, DECK_U); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(232,228,212,0.75)'; ctx.lineWidth = 0.4; ctx.setLineDash([1.6, 1.4]);
  { const a = P(-31, -0.4, DECK_U), b = P(31, -0.4, DECK_U); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  for (const r of [-4.9, 4.7]) { const a = P(-31.6, r, DECK_U), b = P(24, r, DECK_U); segment(ctx, a, b, 0.3, 'rgba(232,228,212,0.45)'); }
  if (!o.dying) fillPoly(ctx, [P(-32.3, -5.2, DECK_U), P(-30.6, -5.2, DECK_U), P(-30.6, 5.0, DECK_U), P(-32.3, 5.0, DECK_U)], o.color || '#8a7a55', null);
  // Arresting wires and worn landing-zone strips.
  for(const f of [-24,-20,-16])segment(ctx,P(f,-4.5,DECK_U+.02),P(f,4.2,DECK_U+.02),.22,'rgba(30,31,28,.72)');
  // o elevador e os aviões a bordo, estacionados na popa
  fillPoly(ctx, [P(-12, -3.6, DECK_U), P(-8, -3.6, DECK_U), P(-8, -0.6, DECK_U), P(-12, -0.6, DECK_U)], shade(deckCol, 0.85), 'rgba(230,226,210,0.3)', 0.25);
  const n = Math.max(0, Math.min(6, o.planes | 0));
  for (let i = 0; i < n; i++) { const [f, r] = PARKED[i]; parkedPlane(ctx, P, f, r, DECK_U + 0.08, o); }
  if (o.dmg) for (const [f, r, k] of [[8, -2.4, 1], [-4, -2.8, 1], [18, 1.2, 2], [-20, 0.2, 2]]) if (k <= o.dmg) { const p = P(f, r, DECK_U); ctx.fillStyle = 'rgba(24,20,16,0.55)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 3.2, 1.4, 0, 0, Math.PI * 2); ctx.fill(); }
  // a ilha, a estibordo: a superestrutura, a ponte de comando, a chaminé e o mastro com a flâmula do dono
  const isl = o.dying ? shade('#858c90', 0.6) : '#858c90';
  const parts = [
    { d: P(-1.5, 3.95, 8).d, fn: () => box(ctx, F, -7, 4, 2.9, 5.0, DECK_U, 10.8, isl) },
    { d: P(0.8, 3.9, 12).d, fn: () => { box(ctx, F, -1.6, 3.4, 2.5, 5.3, 10.8, 12.8, shade(isl, 1.03)); if (P(3.4, 3.9, 12).d > P(-1.6, 3.9, 12).d) fillPoly(ctx, [P(3.42, 2.7, 11.6), P(3.42, 5.1, 11.6), P(3.42, 5.1, 12.3), P(3.42, 2.7, 12.3)], '#26313a', null); } },
    { d: P(-4.2, 4.0, 12).d, fn: () => { box(ctx, F, -6.0, -2.4, 3.2, 4.8, 10.8, 15.6, shade(isl, 0.92), '#2a2826'); } },
  ].sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  const m0 = P(0.8, 3.9, 12.8), m1 = P(0.8, 3.9, 21.5);
  segment(ctx, m0, m1, 0.45, '#2e3236');
  segment(ctx, P(0.8, 2.6, 19.6), P(0.8, 5.2, 19.6), 0.35, '#2e3236');
  if (!o.dying) {
    const dx = -F.ct >= 0 ? 1 : -1, c = m1;
    ctx.fillStyle = o.color || '#8a7a55'; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + dx * 5.2, c.y + 1.1); ctx.lineTo(c.x, c.y + 2.4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 0.25; ctx.stroke();
    marker(ctx, c.x, c.y - 3.4, o.shape || 'square', o.color || '#8a7a55', 1.8);
  }
  if (o.dmg >= 2 && !o.dying) smokePuffs(ctx, [0, 1, 2].map((k) => [P(14 - k * 1.2, 0.6, DECK_U + 1.8 + k * 1.8), 1.4 + k * 0.6]), true);
  ctx.restore();
}
// Um avião estacionado no convés, visto de cima, com a sombra curta e a deriva na cor do dono.
function parkedPlane(ctx, P, f, r, u, o) {
  const col = o.dying ? '#3a3a33' : '#8e9a7e', line = 'rgba(24,26,20,0.75)';
  ctx.fillStyle = 'rgba(16,16,14,0.35)'; poly(ctx, [P(f + 2.6, r + 0.5, u - 0.1), P(f - 2.3, r + 0.5, u - 0.1), P(f - 2.3, r + 0.9, u - 0.1), P(f + 2.6, r + 0.9, u - 0.1)]); ctx.fill();
  fillPoly(ctx, [P(f + 1.6, r - 2.8, u + 0.25), P(f + 0.5, r - 2.8, u + 0.25), P(f + 0.5, r + 2.8, u + 0.25), P(f + 1.6, r + 2.8, u + 0.25)], col, line, 0.25);
  fillPoly(ctx, [P(f - 1.6, r - 1.1, u + 0.3), P(f - 2.2, r - 1.1, u + 0.3), P(f - 2.2, r + 1.1, u + 0.3), P(f - 1.6, r + 1.1, u + 0.3)], col, line, 0.25);
  fillPoly(ctx, [P(f + 2.8, r, u + 0.5), P(f + 2.0, r - 0.5, u + 0.6), P(f - 2.3, r - 0.25, u + 0.5), P(f - 2.3, r + 0.25, u + 0.5), P(f + 2.0, r + 0.5, u + 0.6)], shade(col, 1.08), line, 0.25);
  segment(ctx, P(f - 2.1, r, u + 0.5), P(f - 1.7, r, u + 1.6), 0.55, o.dying ? '#2b2724' : o.color || '#8a7a55');
}

// O porta-aviões afundando (k de 0 a 1), desenhado direto, sem guardar: desce, aderna e some, só acima da água; a
// espuma em volta. ctx na escala do zoom, com a origem na linha d'água.
export function paintCarrierSink(ctx, o, k) {
  const e = Math.min(1, Math.max(0, k));
  ctx.save();
  ctx.globalAlpha *= e < 0.7 ? 1 : Math.max(0, (1 - e) / 0.3);
  ctx.beginPath(); ctx.rect(-140, -160, 280, 163 - e * 2); ctx.clip();
  ctx.translate(0, e * 34);
  ctx.transform(1, 0, Math.sin(e * 1.4 + 0.2) * 0.12, 1, 0, 0);
  paintCarrier(ctx, { ...o, dying: true, wake: false });
  ctx.restore();
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const t = (e * 1.6 + i * 0.33) % 1, a = (1 - t) * 0.45 * (1 - e * 0.6);
    ctx.strokeStyle = `rgba(236,244,248,${a.toFixed(3)})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(0, 2, 30 + t * 50, 9 + t * 16, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------- a Estação de radar

export function radarHeadKey(frame, o = {}) { return `radarHead:${((frame | 0) % RADAR_FRAMES + RADAR_FRAMES) % RADAR_FRAMES}:${o.dmg >= 2 ? 2 : 0}`; }

// A antena de varredura no alto do mastro: o quadro de dipolos sobre a tela refletora, girando em volta do eixo de pé
// (frame de 0 a RADAR_FRAMES-1). A origem é o alto do mastro.
export const RADAR_FACING = 0;   // o quadro em que a antena olha para quem vê (a parada, fora da vista e no painel)
export function paintRadarHead(ctx, frame, o = {}) {
  const phi = ((frame | 0) / RADAR_FRAMES) * Math.PI * 2 - Math.PI / 4;
  const W = 0.36, H0 = -4.5, H1 = -18.5, bent = o.dmg >= 2 ? 1.6 : 0;
  const ax = (Math.cos(phi) - Math.sin(phi)) * (TW / 2), ay = (Math.cos(phi) + Math.sin(phi)) * (TH / 2);   // o eixo do quadro na tela, por tile
  const nx = (-Math.sin(phi) - Math.cos(phi)) * (TW / 2), ny = (-Math.sin(phi) + Math.cos(phi)) * (TH / 2);   // a frente dele
  const front = ny > 0;   // os dipolos olham para quem vê
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = '#3d403b'; ctx.fillRect(-1.2, -5, 2.4, 5.2);   // o eixo e o mancal
  ctx.fillStyle = '#5a5d57'; ctx.beginPath(); ctx.ellipse(0, -4.6, 3.2, 1.4, 0, 0, Math.PI * 2); ctx.fill();
  const pt = (s, h, off = 0) => ({ x: ax * W * s + nx * off, y: ay * W * s + ny * off + h + bent * s });
  const frameCol = o.dmg >= 2 ? '#3a3a35' : '#4a4e48';
  const mesh = () => {
    const q = [pt(-1, H0, -0.03), pt(1, H0, -0.03), pt(1, H1, -0.03), pt(-1, H1, -0.03)];
    poly(ctx, q); ctx.fillStyle = 'rgba(70,74,68,0.32)'; ctx.fill();
    ctx.strokeStyle = 'rgba(60,64,58,0.55)'; ctx.lineWidth = 0.3; ctx.beginPath();
    for (let i = 1; i < 8; i++) { const a = pt(-1 + i / 4, H0, -0.03), b = pt(-1 + i / 4, H1, -0.03); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    for (let j = 1; j < 4; j++) { const h = lerp(H0, H1, j / 4), a = pt(-1, h, -0.03), b = pt(1, h, -0.03); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.stroke();
  };
  const dipoles = () => {
    ctx.strokeStyle = o.dmg >= 2 ? '#8d8a7c' : '#d6d2c0'; ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let j = 0; j < 4; j++) { const h = lerp(H0 - 1.6, H1 + 1.6, j / 3); for (let i = 0; i < 4; i++) { const s0 = -0.92 + i * 0.5, a = pt(s0, h, 0.05), b = pt(s0 + 0.34, h, 0.05); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); } }
    ctx.stroke();
  };
  if (front) mesh(); else dipoles();
  const fr = [pt(-1, H0), pt(1, H0), pt(1, H1), pt(-1, H1)];
  ctx.strokeStyle = frameCol; ctx.lineWidth = 0.9; poly(ctx, fr); ctx.stroke();
  segment(ctx, pt(0, H0), pt(0, H1), 0.7, frameCol);
  if (front) dipoles(); else mesh();
  ctx.restore();
}

// A Estação de radar (2 por 2): o pátio de concreto, a casa de operação de concreto na frente, o mastro de treliça
// atrás, à direita, estaiado, com a antena no alto, o cabo e os tambores. Em obra: o chão marcado, as paredes subindo,
// o mastro crescendo com a cabrilha no alto. b: { type, size }; o: { complete, progress, color, shape, dmg, stage,
// headless (a antena vem à parte, girando: renderer.js), hideMarker }. prog: a obra, de 0,08 a 1.
export function paintAviationBuilding(ctx, b, o, prog) {
  if (b.type !== 'radar') return false;
  if(paintAviationSprite(ctx,'radar',{...o,progress:prog}))return true;
  paintRadar(ctx, b.size || 2, o, prog);
  return true;
}

const tiles = (x, y) => iso(x, y);
function paintRadar(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const c = s / 2, done = o.complete ? 1 : Math.max(0.08, Math.min(1, prog)), dmg = o.complete ? o.dmg | 0 : 0;
  const pad = [tiles(0.08 - c, 0.08 - c), tiles(c - 0.08, 0.08 - c), tiles(c - 0.08, c - 0.08), tiles(0.08 - c, c - 0.08)];
  ctx.fillStyle = done < 0.3 ? '#8a7656' : '#9a978a'; poly(ctx, pad); ctx.fill();finishFace(ctx,pad,'plaster');groundFringe(ctx,pad);
  ctx.strokeStyle = 'rgba(70,66,56,0.6)'; ctx.lineWidth = 1; poly(ctx,pad);ctx.stroke();
  if (done >= 0.3) {   // as juntas do concreto
    ctx.strokeStyle = 'rgba(80,78,70,0.3)'; ctx.lineWidth = 0.6;
    for (const t of [-0.45, 0, 0.45]) { const a = tiles(t, -0.9), b2 = tiles(t, 0.9), d = tiles(-0.9, t), e = tiles(0.9, t); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y); ctx.stroke(); }
  }
  if (dmg >= 2) { ctx.fillStyle = 'rgba(30,24,18,0.4)'; ctx.beginPath(); ctx.ellipse(8, 6, 26, 9, 0, 0, Math.PI * 2); ctx.fill(); }
  if (!o.complete && done < 0.35) {   // as estacas com o cordel marcando a planta
    const cc = [tiles(-0.95, -0.95), tiles(0.95, -0.95), tiles(0.95, 0.95), tiles(-0.95, 0.95)];
    ctx.strokeStyle = 'rgba(235,225,200,0.8)'; ctx.lineWidth = 0.7; poly(ctx, cc.map((p) => ({ x: p.x, y: p.y - 5 }))); ctx.stroke();
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4;
    for (const p of cc) { ctx.beginPath(); ctx.moveTo(p.x, p.y + 1); ctx.lineTo(p.x, p.y - 6); ctx.stroke(); }
  }
  // o mastro de treliça: as pernas, os quadros e as diagonais; a face de trás mais fina e escura
  const mastK = o.complete ? 1 : Math.max(0, Math.min(1, (done - 0.35) / 0.55));
  const H = MAST.h * mastK, broken = dmg >= 2;
  const level = (t) => { const w = lerp(MAST.base, MAST.top, t); const corner = (sx, sy) => { const p = tiles(MAST.x + sx * w, MAST.y + sy * w); return { x: p.x, y: p.y - MAST.h * t }; }; return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]; };
  // os estais, de 3/5 da altura ao chão
  if (mastK > 0.6) {
    const at = level(0.6);
    ctx.strokeStyle = 'rgba(64,66,60,0.6)'; ctx.lineWidth = 0.5;
    const anchors = [tiles(0.86, 0.3), tiles(-0.2, -0.88), tiles(0.88, -0.86)];
    anchors.forEach((a, i) => { const m = at[[2, 0, 1][i]]; if (broken && i === 0) { ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.quadraticCurveTo(m.x + 6, m.y + 30, m.x + 10, m.y + 44); ctx.stroke(); } else { ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(a.x, a.y); ctx.stroke(); } dot(ctx, a, 1.1, 0.6, '#55574f'); });
  }
  if (H > 0.5) {
    const top = Math.min(1, mastK), n = Math.max(1, Math.round(6 * top)), lv = Array.from({ length: n + 1 }, (_, j) => level((j / n) * top));
    const steel = dmg >= 2 ? '#3f3d37' : '#4b4e48', back = 'rgba(56,58,54,0.55)';
    // a face de trás (y-, x-): as diagonais finas
    ctx.strokeStyle = back; ctx.lineWidth = 0.45; ctx.beginPath();
    for (let j = 0; j < n; j++) { const a = lv[j], b2 = lv[j + 1]; ctx.moveTo(a[3].x, a[3].y); ctx.lineTo(b2[0].x, b2[0].y); ctx.moveTo(a[0].x, a[0].y); ctx.lineTo(b2[3].x, b2[3].y); ctx.moveTo(a[0].x, a[0].y); ctx.lineTo(b2[1].x, b2[1].y); ctx.moveTo(a[1].x, a[1].y); ctx.lineTo(b2[0].x, b2[0].y); }
    ctx.stroke();
    // as quatro pernas
    for (let k = 0; k < 4; k++) { ctx.strokeStyle = k === 0 ? back : steel; ctx.lineWidth = k === 0 ? 0.8 : 1.15; ctx.beginPath(); ctx.moveTo(lv[0][k].x, lv[0][k].y); for (const l of lv) ctx.lineTo(l[k].x, l[k].y); ctx.stroke(); }
    // os quadros e as diagonais da frente (x+ e y+)
    ctx.strokeStyle = steel; ctx.lineWidth = 0.6; ctx.beginPath();
    for (let j = 0; j <= n; j++) { const l = lv[j]; ctx.moveTo(l[3].x, l[3].y); ctx.lineTo(l[2].x, l[2].y); ctx.lineTo(l[1].x, l[1].y); }
    for (let j = 0; j < n; j++) { const a = lv[j], b2 = lv[j + 1]; if (broken && j === 2) continue; ctx.moveTo(a[3].x, a[3].y); ctx.lineTo(b2[2].x, b2[2].y); ctx.moveTo(a[2].x, a[2].y); ctx.lineTo(b2[3].x, b2[3].y); ctx.moveTo(a[2].x, a[2].y); ctx.lineTo(b2[1].x, b2[1].y); ctx.moveTo(a[1].x, a[1].y); ctx.lineTo(b2[2].x, b2[2].y); }
    ctx.stroke();
    if (broken) { const l = lv[3]; ctx.strokeStyle = '#6a3a22'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(l[2].x - 2, l[2].y + 4); ctx.lineTo(l[2].x + 3, l[2].y + 9); ctx.stroke(); }
    const t = lv[n];   // a plataforma do alto
    fillPoly(ctx, [t[0], t[1], t[2], t[3]].map((p) => ({ x: p.x, y: p.y - 0.5 })), '#3c3f3a', 'rgba(20,20,18,0.6)', 0.4);
    if (!o.complete) {   // a cabrilha de quem monta o mastro
      const p = { x: (t[1].x + t[2].x) / 2, y: (t[1].y + t[2].y) / 2 };
      ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 3, p.y - 12); ctx.lineTo(p.x + 9, p.y - 8); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,40,36,0.7)'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(p.x + 9, p.y - 8); ctx.lineTo(p.x + 9, p.y + 4); ctx.stroke();
    }
  }
  // o cabo da casa ao mastro
  if (done > 0.5) { const a = tiles(0.0, 0.05), m = tiles(MAST.x - 0.1, MAST.y + 0.2); ctx.strokeStyle = 'rgba(30,30,26,0.75)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + m.x) / 2, (a.y + m.y) / 2 + 5, m.x, m.y); ctx.stroke(); }
  // Generator service path and contact stains stay within the building footprint.
  if(done>.6){for(let i=0;i<5;i++){const p=tiles(-.48+i*.15,.78-i*.11);ctx.fillStyle='rgba(76,66,45,.18)';ctx.beginPath();ctx.ellipse(p.x,p.y,6,2,0,0,Math.PI*2);ctx.fill();}}
  // a casa de operação, de concreto, com a porta, a janela e a antena de rádio no teto
  const hutH = 16 * Math.max(0, Math.min(1, (done - 0.12) / 0.45));
  const x0 = -0.88, x1 = 0.12, y0 = -0.05, y1 = 0.82;
  const t0 = tiles(x0, y0), r0 = tiles(x1, y0), b0 = tiles(x1, y1), l0 = tiles(x0, y1);
  const up = (p) => ({ x: p.x, y: p.y - hutH });
  if (hutH > 0.5) {
    const wallL = dmg >= 2 ? '#6f7064' : '#8f9281', wallR = dmg >= 2 ? '#55574d' : '#6e7163';
    fillPoly(ctx, [l0, b0, up(b0), up(l0)], wallL, 'rgba(40,40,34,0.6)', 0.6);
    fillPoly(ctx, [b0, r0, up(r0), up(b0)], wallR, 'rgba(40,40,34,0.6)', 0.6);
    if (hutH >= 15.5) {
      const mx = (l0.x + b0.x) / 2, my = (l0.y + b0.y) / 2;   // a porta, na face da esquerda
      ctx.fillStyle = '#2a2a24'; poly(ctx, [{ x: mx - 3.4, y: my - 1.7 }, { x: mx + 3.4, y: my + 1.7 }, { x: mx + 3.4, y: my + 1.7 - 10.5 }, { x: mx - 3.4, y: my - 1.7 - 10.5 }]); ctx.fill();
      const wx = lerp(b0.x, r0.x, 0.55), wy = lerp(b0.y, r0.y, 0.55);   // a janela estreita, na da direita
      ctx.fillStyle = '#26313a'; poly(ctx, [{ x: wx - 4, y: wy + 2 - 9 }, { x: wx + 4, y: wy - 2 - 9 }, { x: wx + 4, y: wy - 2 - 6 }, { x: wx - 4, y: wy + 2 - 6 }]); ctx.fill();
      ctx.fillStyle = 'rgba(40,44,38,0.35)'; poly(ctx, [up(l0), up(b0), { x: up(b0).x, y: up(b0).y + 2.2 }, { x: up(l0).x, y: up(l0).y + 2.2 }]); ctx.fill();
      fillPoly(ctx, [up(t0), up(r0), up(b0), up(l0)].map((p) => ({ x: p.x, y: p.y - 1.2 })), dmg >= 2 ? '#4c4d45' : '#6a6c60', 'rgba(36,36,30,0.7)', 0.6);
      const ant = tiles(-0.62, 0.15);
      ctx.strokeStyle = '#33352f'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(ant.x, ant.y - hutH - 1.2); ctx.lineTo(ant.x, ant.y - hutH - 15); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ant.x - 3, ant.y - hutH - 13); ctx.lineTo(ant.x + 3, ant.y - hutH - 13); ctx.stroke();
      // Vent slats, roof seams and rain streaks.
      for(let j=0;j<4;j++){const px=lerp(l0.x,b0.x,.17),py=lerp(l0.y,b0.y,.17)-6-j*1.2;segment(ctx,{x:px-2,y:py-1},{x:px+2,y:py+1},.5,'#484b40');}
      finishFace(ctx,[l0,b0,up(b0),up(l0)],'plaster');finishFace(ctx,[b0,r0,up(r0),up(b0)],'plaster',false);
      if (dmg >= 1) {   // as rachaduras; muito avariada, a fuligem
        ctx.strokeStyle = 'rgba(30,24,16,0.8)'; ctx.lineWidth = 0.8;
        for (const [p, q, t] of [[l0, b0, 0.25], [b0, r0, 0.3]]) { let x = lerp(p.x, q.x, t), y = lerp(p.y, q.y, t) - hutH + 1; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (j % 2 ? 1.6 : -1.2); y += hutH * 0.2; ctx.lineTo(x, y); } ctx.stroke(); }
        if (dmg >= 2) { ctx.fillStyle = 'rgba(26,20,14,0.42)'; ctx.beginPath(); ctx.ellipse(lerp(l0.x, b0.x, 0.7), lerp(l0.y, b0.y, 0.7) - hutH + 4, 9, 4, 0.4, 0, Math.PI * 2); ctx.fill(); }
      }
    } else {   // as paredes subindo, com o andaime
      ctx.strokeStyle = 'rgba(110,80,45,0.95)'; ctx.lineWidth = 1.2;
      for (const p of [t0, r0, b0, l0]) { ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 20); ctx.stroke(); }
      ctx.beginPath(); [t0, r0, b0, l0].forEach((p, i) => (i ? ctx.lineTo(p.x, p.y - 13) : ctx.moveTo(p.x, p.y - 13))); ctx.closePath(); ctx.stroke();
    }
  } else if (!o.complete) { ctx.fillStyle = 'rgba(110,80,50,0.45)'; poly(ctx, [t0, r0, b0, l0]); ctx.fill(); }
  // os tambores de combustível do gerador, junto ao mastro
  if (done > 0.7) for (const [x, y] of [[0.62, 0.36], [0.74, 0.22]]) { const p = tiles(x, y); ctx.fillStyle = '#4c5a46'; ctx.fillRect(p.x - 2.6, p.y - 6, 5.2, 6); ctx.fillStyle = '#62725a'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 6, 2.6, 1.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(20,24,18,0.6)'; ctx.lineWidth = 0.4; ctx.strokeRect(p.x - 2.6, p.y - 6, 5.2, 6); }
  if (o.complete && !o.headless) { ctx.save(); ctx.translate(RADAR_MAST.x, RADAR_MAST.y); paintRadarHead(ctx, 0, o); ctx.restore(); }
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
}

// A ruína: o pátio queimado, os tocos da casa, o mastro caído em pedaços sobre o chão e a antena retorcida.
export function paintAviationRubble(ctx, type, s, o = {}) {
  if (type !== 'radar') return false;
  if(paintAviationSprite(ctx,'radar',{...o,ruin:true,hideMarker:true}))return true;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const pad = [tiles(-0.92, -0.92), tiles(0.92, -0.92), tiles(0.92, 0.92), tiles(-0.92, 0.92)];
  ctx.fillStyle = 'rgba(70,64,54,0.55)'; poly(ctx, pad); ctx.fill();
  ctx.fillStyle = 'rgba(28,22,16,0.4)'; ctx.beginPath(); ctx.ellipse(-4, 6, 40, 14, 0, 0, Math.PI * 2); ctx.fill();
  const t0 = tiles(-0.88, -0.05), r0 = tiles(0.12, -0.05), b0 = tiles(0.12, 0.82), l0 = tiles(-0.88, 0.82);
  // as paredes de trás em tocos recortados; as da frente caíram por cima do entulho
  const stub = (p, q, col, k0, hi) => { const pts = [p, q]; for (let k = 6; k >= 0; k--) { const t = k / 6; pts.push({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) - (1.5 + (((k * 7 + k0 * 5) % 6) / 5) * hi) }); } fillPoly(ctx, pts, col, 'rgba(36,32,26,0.7)', 0.7); };
  stub(l0, t0, '#7b7d70', 1, 9); stub(t0, r0, '#666858', 3, 7);
  for (let k = 0; k < 8; k++) {   // os pedaços de concreto amontoados
    const p = tiles(-0.72 + (k % 4) * 0.2, 0.12 + Math.floor(k / 4) * 0.32 + (k % 2) * 0.08);
    ctx.fillStyle = k % 3 ? '#8a8c7e' : '#6c6e62'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 5 + (k % 3), 2.6 + (k % 2), 0.35 * (k % 3), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,34,0.55)'; ctx.lineWidth = 0.5; ctx.stroke();
  }
  stub(l0, b0, '#7f8272', 0, 2.5); stub(b0, r0, '#5f6154', 2, 2);
  // o mastro deitado, da base para a frente e à esquerda: a treliça afinando até a ponta, com as diagonais
  const base = tiles(MAST.x, MAST.y), tip = tiles(-0.62, 0.9), ax = tip.x - base.x, ay = tip.y - base.y, L = Math.hypot(ax, ay), px = -ay / L, py = ax / L;
  const rail = (s, t) => { const w = lerp(5.5, 1.6, t); return { x: lerp(base.x, tip.x, t) + px * w * s, y: lerp(base.y, tip.y, t) + py * w * s - lerp(4, 1.4, t) }; };
  ctx.strokeStyle = 'rgba(46,48,44,0.85)'; ctx.lineWidth = 0.5; ctx.beginPath();
  for (let k = 0; k < 9; k++) { const t = k / 9, t2 = (k + 1) / 9, a = rail(-1, t), b = rail(1, t2), c = rail(1, t), d = rail(-1, t2); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); }
  ctx.stroke();
  for (const s of [-1, 1]) { ctx.strokeStyle = '#3c3e39'; ctx.lineWidth = 1.1; ctx.beginPath(); for (let k = 0; k <= 9; k++) { const p = rail(s, k / 9); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); } ctx.stroke(); }
  ctx.strokeStyle = '#5c5e56'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(tip.x - 9, tip.y - 2); ctx.lineTo(tip.x - 3, tip.y - 10); ctx.lineTo(tip.x + 5, tip.y - 7); ctx.lineTo(tip.x + 8, tip.y - 1); ctx.closePath(); ctx.stroke();   // a antena retorcida
  ctx.strokeStyle = 'rgba(200,196,180,0.6)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(tip.x - 6, tip.y - 5); ctx.lineTo(tip.x + 4, tip.y - 6); ctx.stroke();
  for (let k = 0; k < 9; k++) { const p = tiles(-0.7 + ((k * 37) % 13) / 9, -0.6 + ((k * 23) % 11) / 8); ctx.fillStyle = k % 2 ? '#8a8b7d' : '#6c6e62'; ctx.fillRect(p.x - 2, p.y - 1.6, 4, 1.8); }
  return true;
}

// Os pontos do fogo da Estação de radar danificada (renderer.js, ambient): no teto da casa e no pé do mastro.
export const RADAR_FIRE = [{ x: -26, y: -22 }, { x: -20, y: -9 }, { x: 25, y: -4 }];

// ------------------------------------------------------------- os efeitos (px de tela, já com o zoom)

// O foguete da bazuca ou a salva do lança-foguetes: o voo com o rastro curto de fumaça e a explosão no fim; na salva,
// os foguetes saem um a um, em arco alto, e caem espalhados, com o anel do estilhaço (splash: meio-eixos em px) no meio.
// a: a boca (x, y); b: o alvo (x, y); age e flight em ms; z: o zoom; n: quantos foguetes; seed: o desenho de cada tiro.
export const ROCKET_BLAST_MS = 420, SALVO_GAP_MS = 70, FLAK_BURST_MS = 520;
export function paintRocketShot(ctx, a, b, age, flight, z, n = 1, seed = 0, splash = null) {
  const arc = n > 1 ? 14 * z + Math.hypot(b.x - a.x, b.y - a.y) * 0.2 : 3 * z;   // px de tela (a distância já vem com o zoom)
  for (let i = 0; i < n; i++) {
    const t0 = i * SALVO_GAP_MS, t = age - t0;
    if (t < 0) continue;
    const sp = n > 1 ? ((((seed * 31 + i * 17) % 13) / 13) - 0.5) : 0, sq = n > 1 ? ((((seed * 7 + i * 29) % 11) / 11) - 0.5) : 0;
    const tx = b.x + sp * (splash ? splash.rx * 0.9 : 0), ty = b.y + sq * (splash ? splash.ry * 0.9 : 0);
    const pos = (k) => ({ x: lerp(a.x, tx, k), y: lerp(a.y, ty, k) - Math.sin(k * Math.PI) * arc });
    if (t < flight) {
      const k = t / flight, p = pos(k), q = pos(Math.max(0, k - 0.06));
      for (let j = 1; j <= 7; j++) {   // o rastro de fumaça
        const kk = k - j * 0.04;
        if (kk <= 0) break;
        const s = pos(kk), r = (1.2 + j * 0.55) * z;
        ctx.fillStyle = `rgba(176,172,162,${(0.5 * (1 - j / 8)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill();
      }
      const ang = Math.atan2(p.y - q.y, p.x - q.x);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
      const g = ctx.createRadialGradient(-4.4 * z, 0, 0, -4.4 * z, 0, 3.6 * z);
      g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.45, 'rgba(255,176,60,0.85)'); g.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-4.4 * z, 0, 3.6 * z, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#26261f'; ctx.beginPath(); ctx.moveTo(2.6 * z, 0); ctx.lineTo(1.2 * z, -1.1 * z); ctx.lineTo(-3.8 * z, -1.1 * z); ctx.lineTo(-3.8 * z, 1.1 * z); ctx.lineTo(1.2 * z, 1.1 * z); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (t < 90 && i === 0) { const g2 = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 5 * z); g2.addColorStop(0, 'rgba(255,240,200,0.9)'); g2.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(a.x, a.y, 5 * z, 0, Math.PI * 2); ctx.fill(); }
    } else if (t < flight + ROCKET_BLAST_MS) {
      blast(ctx, { x: tx, y: ty - 4 * z }, (t - flight) / ROCKET_BLAST_MS, z, n > 1 ? 0.8 : 0.7);
    }
  }
  if (splash && age >= flight && age < flight + ROCKET_BLAST_MS + (n - 1) * SALVO_GAP_MS) {   // o anel do estilhaço
    const k = (age - flight) / (ROCKET_BLAST_MS + (n - 1) * SALVO_GAP_MS), a2 = (1 - k) * 0.55;
    ctx.strokeStyle = `rgba(255,214,150,${a2.toFixed(3)})`; ctx.lineWidth = Math.max(1, 1.6 * z);
    ctx.beginPath(); ctx.ellipse(b.x, b.y, splash.rx * (0.55 + 0.45 * k), splash.ry * (0.55 + 0.45 * k), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = `rgba(120,96,70,${(0.16 * (1 - k)).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(b.x, b.y, splash.rx * (0.55 + 0.45 * k), splash.ry * (0.55 + 0.45 * k), 0, 0, Math.PI * 2); ctx.fill();
  }
}
function blast(ctx, p, t, z, k = 1) {
  const r = (4 + 12 * t) * z * k, g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, `rgba(255,238,180,${(0.95 * (1 - t)).toFixed(3)})`); g.addColorStop(0.5, `rgba(240,140,50,${(0.7 * (1 - t)).toFixed(3)})`); g.addColorStop(1, 'rgba(90,60,40,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(66,60,54,${(0.5 * (1 - t)).toFixed(3)})`;
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 0.75, p.y - t * 12 * z + Math.sin(a) * r * 0.3, (2.5 + 5 * t) * z * k, 0, Math.PI * 2); ctx.fill(); }
}

// A antiaérea: dois traçantes subindo da boca dos canos até o avião e, lá em cima, a nuvem escura do estouro.
export function paintFlakShot(ctx, a, b, age, flight, z, seed = 0) {
  if (age < flight) {
    const k = age / flight;
    for (const off of [-1.6, 1.6]) {
      const kk = Math.max(0, k - (off > 0 ? 0.08 : 0)), x = lerp(a.x + off * z, b.x, kk), y = lerp(a.y, b.y, kk), n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const L = 11 * z, dx = (b.x - a.x) / n * L, dy = (b.y - a.y) / n * L;
      ctx.strokeStyle = 'rgba(255,226,140,0.95)'; ctx.lineWidth = Math.max(1, 1.3 * z); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dx, y - dy); ctx.stroke();
    }
    if (age < 80) { const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 5 * z); g.addColorStop(0, 'rgba(255,240,200,0.95)'); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(a.x, a.y, 5 * z, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  const t = Math.min(1, (age - flight) / FLAK_BURST_MS), ox = ((seed * 13) % 9 - 4) * z, oy = ((seed * 7) % 7 - 3) * z, p = { x: b.x + ox, y: b.y + oy };
  if (t < 0.22) { const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 8 * z); g.addColorStop(0, 'rgba(255,240,180,1)'); g.addColorStop(0.5, 'rgba(255,160,60,0.8)'); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, 8 * z, 0, Math.PI * 2); ctx.fill(); }
  const fade = t < 0.7 ? 1 : (1 - t) / 0.3;   // a nuvem escura do estouro fica e some no fim
  for (let i = 0; i < 5; i++) {
    const ang = i * 1.3 + seed, r = (4.5 + 6 * t) * z * (0.85 + (i % 2) * 0.3), q = { x: p.x + Math.cos(ang) * r * 0.55, y: p.y + Math.sin(ang) * r * 0.4 - t * 4 * z };
    const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    g.addColorStop(0, `rgba(30,28,26,${(0.82 * fade).toFixed(3)})`); g.addColorStop(0.6, `rgba(40,38,34,${(0.5 * fade).toFixed(3)})`); g.addColorStop(1, 'rgba(40,38,34,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = `rgba(30,28,26,${(0.8 * fade).toFixed(3)})`;
  for (let i = 0; i < 6; i++) { const ang = i * 1.05 + seed * 0.3, d = (7 + 11 * t) * z; ctx.fillRect(p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d * 0.7, Math.max(1, 1.2 * z), Math.max(1, 1.2 * z)); }
}

// O paraquedas: a cúpula na cor clara do dono, os cordões até os ombros de quem desce (o desenho da pessoa vem do
// renderizador) e o balanço. p: o pé de quem desce (px de tela); z: o zoom; open: de 0 (fechado) a 1; sway em radianos.
export function paintParachute(ctx, p, z, color, open, sway) {
  const top = { x: p.x + Math.sin(sway) * 14 * z, y: p.y - 74 * z }, w = (4 + 12 * open) * z, h = (3 + 6 * open) * z;
  ctx.save();
  ctx.strokeStyle = 'rgba(60,56,48,0.75)'; ctx.lineWidth = Math.max(0.5, 0.6 * z);
  ctx.beginPath();
  for (const s of [-1, -0.35, 0.35, 1]) { ctx.moveTo(top.x + s * w, top.y + h * 0.15); ctx.lineTo(p.x + s * 3 * z, p.y - 26 * z); }
  ctx.stroke();
  const cloth = mix(color || '#d8d2bc', '#ece6d2', 0.55);
  const g = ctx.createLinearGradient(top.x - w, top.y, top.x + w, top.y);
  g.addColorStop(0, shade(cloth, 1.1)); g.addColorStop(0.6, cloth); g.addColorStop(1, shade(cloth, 0.72));
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(top.x, top.y + h * 0.15, w, h, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,62,48,0.6)'; ctx.lineWidth = Math.max(0.5, 0.5 * z); ctx.stroke();
  ctx.beginPath(); for (const s of [-0.5, 0, 0.5]) { ctx.moveTo(top.x + s * w, top.y + h * 0.15); ctx.lineTo(top.x + s * w * 0.6, top.y - h * 0.8); } ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------- miniaturas do painel

const thumbs = new Map();
export function aviationThumbnail(type, color, shape) {
  if (!AVIATION_TYPES.includes(type) || type === 'bazooka') return null;
  const key = aviationRevision()+':'+type + ':' + (color || '') + ':' + (shape || '');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 288;
  const x = c.getContext('2d');
  x.scale(3,3);
  if(aviationReady(type)){
    const sheet=aviationInfo()[type],cell=sheet.cells[(type==='radar'?16:type==='carrier'?16:0)+1],w=cell.w*sheet.scale,h=cell.h*sheet.scale,k=Math.min(78/w,74/h);
    const air=AVIATION_AIR.includes(type),base=type==='radar'?35:type==='carrier'?14:3;
    x.translate(48,air?48:84-base*k);x.scale(k,k);
    paintAviationSprite(x,type,{dir:1,complete:true,progress:1,planes:3,color:color||'#406e91',shape:shape||'square',noMarker:true,hideMarker:true});
    const url=c.toDataURL();thumbs.set(key,url);return url;
  }
  const o = { dir: 1, aim: 1, frame: 0, color: color || '#406e91', shape: shape || 'square', complete: true, progress: 1, hideMarker: true, noMarker: true, integrity: 1, planes: 3, loaded: true };
  if (type === 'monoplane') { x.translate(48, 50); x.scale(1.75, 1.75); paintAviationAir(x, type, o); }
  else if (type === 'heavyBomber') { x.translate(48, 48); x.scale(1.0, 1.0); paintAviationAir(x, type, o); }
  else if (type === 'transportPlane') { x.translate(48, 48); x.scale(1.15, 1.15); paintAviationAir(x, type, o); }
  else if (type === 'carrier') { x.translate(50, 60); x.scale(0.64, 0.64); paintCarrier(x, o); }
  else if (type === 'radar') { x.translate(48, 70); x.scale(0.43, 0.43); paintAviationBuilding(x, { type: 'radar', size: 2 }, o, 1); }
  else { x.translate(48, 64); const k = type === 'aaGun' ? 1.2 : 1.0; x.scale(k, k); paintVehicle(x, type, o); }
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

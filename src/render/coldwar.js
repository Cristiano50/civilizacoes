import {paintColdwarSprite,paintColdwarRocket,coldwarArtRevision,paintedColdwarThumbnail} from './coldwar-art.js';
// Era 10, o Átomo e os Mísseis (rodada 44; fichas "O caça a jato", "O helicóptero de ataque", "O helicóptero de carga",
// "O carro de combate", "O míssil anticarro", "O míssil terra-ar", "O míssil tático", "A fragata", "O submarino nuclear",
// "O satélite" e "A energia nuclear"), desenhada por código como a era 9 (render/aviation.js), na mesma escala por tile e
// com a luz vinda de cima, à esquerda: o caça a jato de asa em flecha, com a chama curta do escapamento e o rastro fino de
// condensação; o helicóptero de ataque, estreito, com a cabine em degrau, as asas curtas com os casulos de foguetes e o
// rotor que gira em quatro quadros; o helicóptero de carga, de cabine redonda e porta lateral aberta; os três no ar, nas
// 8 direções, com a sombra no chão desenhada à parte (renderer.js), o helicóptero mais baixo que o avião, caindo e como
// destroço no chão; o carro de combate, baixo e largo, com as saias laterais, a torre achatada que gira e o canhão longo;
// a bateria antiaérea de mísseis, de lagartas, com três mísseis nos trilhos que se erguem para o avião; o lança-mísseis de
// rodas, que ergue o míssil grande até ficar de pé antes do tiro e fica sem ele enquanto recarrega; a fragata cinzenta, com
// o lançador na proa, o mastro do radar, a chaminé, o hangar e o convés do helicóptero na popa; o submarino, quase todo sob
// a água, só com a vela e a esteira à mostra; a Base de lançamento, com a torre de serviço de treliça e o foguete de pé; a
// Usina nuclear, com a cúpula do reator e a torre de arrefecimento; a mina de urânio, com o castelo do poço e o monte de
// minério amarelo; e os efeitos do míssil guiado por fio, do míssil terra-ar, do míssil tático, do torpedo, do foguete
// subindo da base e do vapor da usina. Formas genéricas da época: nenhuma insígnia nem marca de país algum; a cor do dono
// vai na deriva, numa faixa e nas pontas das asas, e o marcador do dono vai por cima. Só apresentação: nada aqui lê nem
// muda o estado do jogo; o renderizador escolhe direção, estado e quadro.

import { shade, mix, marker, shadow, poly } from './paint.js';
import { iso, TW, TH } from './iso.js';

export const COLDWAR_AIR = ['jetFighter', 'attackHelicopter', 'transportHelicopter'];
export const COLDWAR_HELI = ['attackHelicopter', 'transportHelicopter'];
export const COLDWAR_VEHICLES = ['battleTank', 'samBattery', 'missileLauncher'];
export const COLDWAR_SHIPS = ['frigate', 'submarine'];
export const COLDWAR_BUILDINGS = ['launchSite', 'nuclearPlant'];
export const COLDWAR_TYPES = [...COLDWAR_AIR, ...COLDWAR_VEHICLES, ...COLDWAR_SHIPS, 'atgm', ...COLDWAR_BUILDINGS, 'uraniumMine', 'satellite'];
// Os que deixam destroço em vez de corpo (renderer.js, efeito 'corpse'): o avião e o helicóptero caem do alto.
export const COLDWAR_WRECKS = new Set([...COLDWAR_AIR, ...COLDWAR_VEHICLES]);
// A altura do voo (px do desenho, no zoom 1): o jato acima dos aviões da era 9, o helicóptero bem mais baixo; a sombra no
// chão (meio-eixos) e a altura do desenho acima do corpo (a barra de vida).
export const COLDWAR_ALT = { jetFighter: 74, attackHelicopter: 36, transportHelicopter: 33 };
export const COLDWAR_SHADOW = { jetFighter: [15, 5.5], attackHelicopter: [21, 8], transportHelicopter: [23, 8.5] };
export const COLDWAR_HEIGHT = { jetFighter: 14, attackHelicopter: 24, transportHelicopter: 26 };
export const JET_BOX = { x0: -76, y0: -68, x1: 76, y1: 40 };
export const HELI_BOX = { x0: -58, y0: -82, x1: 58, y1: 40 };
export const COLD_VEHICLE_BOX = { x0: -66, y0: -86, x1: 66, y1: 46 };
export const FRIGATE_BOX = { x0: -76, y0: -78, x1: 76, y1: 40 };
export const SUB_BOX = { x0: -62, y0: -68, x1: 62, y1: 32 };
export const COLD_AIR_BOX = { jetFighter: JET_BOX, attackHelicopter: HELI_BOX, transportHelicopter: HELI_BOX };
export const NAVY_BOX = { frigate: FRIGATE_BOX, submarine: SUB_BOX };
export const ROTOR_FRAMES = 4;
const HELI_K = 2.4;   // a escala do desenho do helicóptero (o do jato é 2): maior, para ler bem no alto
export const HELI_DROP_MS = 900;   // o soldado desce pela corda do helicóptero e dá dois passos até o tile
export const NAVY_SINK_MS = 3200;

const GLASS = '#9fb9c6', GLASS_D = '#56707c';
const JET_COL = '#878f93', ATK_COL = '#55603f', UTIL_COL = '#69704f';
const MBT = '#5e6647', TRACK = '#2b2a26', TRACK_L = '#46453d', GUN = '#272823';
const SAM_COL = '#5c6444', TEL_COL = '#59613f', MSL = '#d6d9cc', BIG_MSL = '#a7ac93';
const FR_HULL = '#7b838a', FR_DECK = '#5b6065', FR_SUP = '#9aa2a7', SUB_COL = '#2c3135';

// ------------------------------------------------------------- utilidades (as da era 9, em render/aviation.js)

// f: para a frente; r: para a direita; u: para cima. A tela achata o chão pela metade. roll inclina as asas (quem cai);
// pitch baixa o nariz. d: a profundidade (maior = mais perto de quem olha), para a ordem das peças.
function frame3(o, roll = 0, pitch = 0) {
  const th = ((o.dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const P = (f, r, u = 0) => { const hx = f * ct - r * st, hy = f * st + r * ct, uu = u - pitch * f; return { x: hx, y: hy * 0.5 - uu - roll * r * 2, d: hy + uu * 0.5 }; };
  return { P, ct, st, th };
}
// Um quadro girado para outra direção, com o centro num ponto do quadro de baixo (a torre do carro de combate).
function subFrame(F, f0, r0, dir, lift = 0) {
  const th = ((dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const cx = f0 * F.ct - r0 * F.st, cy = f0 * F.st + r0 * F.ct;
  const P = (f, r, u = 0) => { const hx = cx + f * ct - r * st, hy = cy + f * st + r * ct, uu = u + lift; return { x: hx, y: hy * 0.5 - uu, d: hy + uu * 0.5 }; };
  return { P, ct, st, th };
}
// Um quadro girado para a direção dir e erguido el radianos em volta do pivô (f0, r0, u0) do quadro de baixo: os trilhos
// dos mísseis antiaéreos, o braço que ergue o míssil tático, o lançador da fragata.
function elevFrame(F, f0, r0, u0, dir, el) {
  const th = ((dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th), ce = Math.cos(el), se = Math.sin(el);
  const cx = f0 * F.ct - r0 * F.st, cy = f0 * F.st + r0 * F.ct;
  const P = (f, r, u = 0) => { const ff = f * ce - u * se, uu = u0 + f * se + u * ce, hx = cx + ff * ct - r * st, hy = cy + ff * st + r * ct; return { x: hx, y: hy * 0.5 - uu, d: hy + uu * 0.5 }; };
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
  for (const fc of faces) { poly(ctx, fc.pts); ctx.fillStyle = shade(col, lit(fc.n[0], fc.n[1])); ctx.fill(); ctx.stroke(); }
  poly(ctx, [P(f0, r0, u1), P(f1, r0, u1), P(f1, r1, u1), P(f0, r1, u1)]); ctx.fillStyle = shade(top || col, 1.12); ctx.fill(); ctx.stroke();
}
function fillPoly(ctx, pts, col, line = 'rgba(24,24,18,0.5)', lw = 0.45) { poly(ctx, pts); ctx.fillStyle = col; ctx.fill(); if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); } }
function segment(ctx, a, b, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
function dot(ctx, p, rx, ry, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function hull(pts) {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// Um corpo redondo ao longo de f (fuselagem, cano, míssil): o envoltório dos anéis do perfil [[f, raio]], com o degradê de
// través (claro do lado da luz) e um brilho comprido.
function tube(ctx, P, prof, col, r0 = 0, u0 = 0, line = 'rgba(22,22,18,0.55)', lw = 0.45, shine = true) {
  const pts = [];
  for (const [f, R] of prof) { if (R <= 0.02) pts.push(P(f, r0, u0)); else for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push(P(f, r0 + Math.cos(a) * R, u0 + Math.sin(a) * R)); } }
  const h = hull(pts);
  if (h.length < 3) return;
  const a = P(prof[0][0], r0, u0), b = P(prof[prof.length - 1][0], r0, u0);
  let nx = a.y - b.y, ny = b.x - a.x; const n = Math.hypot(nx, ny);
  if (n < 1e-6) { nx = -0.6; ny = -0.8; } else { nx /= n; ny /= n; }
  if (nx * -0.6 + ny * -0.8 < 0) { nx = -nx; ny = -ny; }
  const W = Math.max(...prof.map((q) => q[1])) * 1.1 + 0.01, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const g = ctx.createLinearGradient(cx + nx * W, cy + ny * W, cx - nx * W, cy - ny * W);
  g.addColorStop(0, shade(col, 1.25)); g.addColorStop(0.42, col); g.addColorStop(1, shade(col, 0.6));
  poly(ctx, h); ctx.fillStyle = g; ctx.fill();
  if (line) { ctx.strokeStyle = line; ctx.lineWidth = lw; ctx.stroke(); }
  if (shine && n > 2) {
    const i = prof.length > 2 ? 1 : 0, j = prof.length - 2 > i ? prof.length - 2 : prof.length - 1;
    const p = P(prof[i][0], r0, u0), q = P(prof[j][0], r0, u0), w0 = prof[i][1] * 0.5, w1 = prof[j][1] * 0.5;
    ctx.strokeStyle = 'rgba(255,255,240,0.2)'; ctx.lineWidth = Math.max(0.3, Math.min(w0, w1) * 0.5);
    ctx.beginPath(); ctx.moveTo(p.x + nx * w0, p.y + ny * w0); ctx.lineTo(q.x + nx * w1, q.y + ny * w1); ctx.stroke();
  }
}
// Um corpo redondo de pé (a base giratória, o mastro do rotor): os anéis de baixo e de cima.
function post(ctx, P, f, r, u0, u1, R, col) {
  const pts = [], top = [];
  for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; pts.push(P(f + Math.cos(a) * R, r + Math.sin(a) * R, u0), P(f + Math.cos(a) * R, r + Math.sin(a) * R, u1)); top.push(P(f + Math.cos(a) * R, r + Math.sin(a) * R, u1)); }
  const h = hull(pts), xs = h.map((p) => p.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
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
export function coldwarCondition(o = {}) { return o.dying ? 3 : o.integrity < 0.35 ? 2 : o.integrity < 0.7 ? 1 : 0; }
const burnt = (c, o) => (o.dying ? mix(shade(c, 0.66), '#3b342d', 0.32) : c);
function hurtSmoke(ctx, P, f, r, u, o) {
  const cond = coldwarCondition(o);
  if (cond === 3) { flash(ctx, P(f, r, u + 0.6), 2.2); smokePuffs(ctx, [0, 1, 2].map((k) => [P(f - k * 0.8, r, u + 2.4 + k * 2.2), 1.6 + k * 0.7]), true); }
  else if (cond === 2) smokePuffs(ctx, [0, 1, 2].map((k) => [P(f - k * 0.6, r, u + 1.6 + k * 2), 1.1 + k * 0.6]), true);
}
// A cabine em bolha: o envoltório de meio elipsoide de f0 a f1, com o vidro claro em cima.
function bubble(ctx, P, f0, f1, u0, rw, rh, o) {
  const pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6, f = lerp(f0, f1, t), s = Math.sin(Math.PI * t) ** 0.7; for (let k = 0; k <= 6; k++) { const a = Math.PI * (k / 6); pts.push(P(f, Math.cos(a) * rw * s, u0 + Math.sin(a) * rh * s)); } }
  const h = hull(pts), c = P((f0 + f1) / 2, 0, u0 + rh), g = ctx.createRadialGradient(c.x - 0.8, c.y - 0.8, 0, c.x, c.y, Math.max(1.5, (f1 - f0) * 0.9));
  g.addColorStop(0, '#e6f2f6'); g.addColorStop(0.35, o.dying || o.falling ? '#4a4a44' : GLASS); g.addColorStop(1, GLASS_D);
  fillPoly(ctx, h, g, 'rgba(20,24,26,0.6)', 0.35);
}

// ------------------------------------------------------------- o caça a jato e os helicópteros

const JET = {
  body: [[11.4, 0.1], [10.6, 0.42], [9.0, 0.9], [6.4, 1.2], [2.2, 1.36], [-4.0, 1.3], [-8.4, 1.12], [-10.2, 1.0]],
  wing: { root: [2.9, -4.5], tip: [-3.3, -5.5], r0: 1.15, span: 7.9, u0: -0.35, u1: -0.62 },
  tail: { root: [-7.5, -10.1], tip: [-9.7, -10.9], r0: 0.55, span: 3.9, u0: 0.15, u1: 0.12 },
  fin: [[-10.5, 0.85], [-6.6, 1.05], [-9.5, 5.5], [-11.3, 5.3]],
  nozzle: -10.2, band: [-6.4, -5.6],
};
const HELI = {
  attackHelicopter: {
    col: ATK_COL,
    body: [[7.9, 0.18], [7.3, 0.72], [5.8, 1.0], [1.6, 1.1], [-2.2, 1.0], [-4.0, 0.62], [-12.6, 0.3], [-13.4, 0.2]],
    hump: [[2.4, 0.2], [1.8, 0.72], [-1.0, 0.95], [-3.4, 0.8], [-4.8, 0.25]], humpU: 0.95,
    rotor: { f: -0.4, u: 3.1, R: 9.2, blades: 4 }, mast: 1.7,
    tailRotor: { f: -13.0, r: 0.55, u: 1.9, R: 1.75 },
    fin: [[-13.6, 0.2], [-11.8, 0.4], [-12.8, 3.5], [-13.8, 3.3]],
    stab: { f0: -10.3, f1: -11.4, span: 1.7, u: 0.25 },
    skid: { r: 1.25, u: -1.7, f0: -2.6, f1: 3.8, struts: [1.8, -1.2] },
    band: [-8.2, -7.4],
  },
  transportHelicopter: {
    col: UTIL_COL,
    body: [[6.9, 0.25], [6.3, 1.12], [5.1, 1.62], [2.6, 1.84], [-1.8, 1.8], [-3.6, 1.3], [-5.2, 0.62], [-13.8, 0.34], [-14.6, 0.22]],
    hump: [[1.8, 0.2], [1.2, 0.78], [-2.6, 0.95], [-4.4, 0.55], [-5.2, 0.2]], humpU: 1.7,
    rotor: { f: -0.6, u: 3.5, R: 10.0, blades: 2 }, mast: 2.5,
    tailRotor: { f: -14.2, r: -0.55, u: 2.1, R: 1.9 },
    fin: [[-14.8, 0.2], [-12.9, 0.4], [-13.9, 3.7], [-14.9, 3.5]],
    stab: { f0: -8.7, f1: -9.7, span: 2.0, u: 0.2 },
    skid: { r: 1.6, u: -2.3, f0: -3.3, f1: 4.1, struts: [2.4, -1.6] },
    band: [-8.0, -7.1],
  },
};

export function coldAirKey(kind, o) {
  return `cw:${kind}:${coldwarArtRevision()}:${(o.dir | 0) & 7}:${(o.frame | 0) & 3}:${o.moving ? 1 : 0}:${o.fire ? 1 : 0}:${o.falling ? 1 : 0}:${coldwarCondition(o)}:${o.color || '-'}:${o.shape || '-'}:${o.compact ? 1 : 0}:${o.noMarker ? 1 : 0}:${o.noTrail ? 1 : 0}`;
}

// kind: 'jetFighter', 'attackHelicopter' ou 'transportHelicopter'. o: { dir, frame (a chama do jato, o rotor do
// helicóptero), moving (o helicóptero baixa o nariz), fire, falling, dying, integrity, color, shape, noMarker, noTrail }.
// A origem é o corpo no ar; a sombra no chão é do renderizador. dying: o destroço no chão.
export function paintColdAir(ctx, kind, o) {
  if(paintColdwarSprite(ctx,kind,o))return;
  if (o.dying) { paintAirWreck(ctx, kind, o); return; }
  if (kind === 'jetFighter') paintJet(ctx, o);
  else paintHelicopter(ctx, kind, o);
}

function paintJet(ctx, o) {
  const S = JET, F = frame3(o, o.falling ? 0.3 : 0, o.falling ? 0.22 : 0), { P, ct, st } = F;
  const cond = coldwarCondition(o), col = JET_COL, wingCol = shade(col, 1.05), owner = o.color || '#8a7a55', tailF = S.nozzle;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Caindo, a fumaça grossa; voando, o rastro fino de condensação atrás do escapamento (um fio claro e outro largo e ralo).
  if (o.falling) smokePuffs(ctx, Array.from({ length: 6 }, (_, k) => [P(tailF - 2 - k * 3.2, 0, 1 + k * 0.8), 1.5 + k * 0.7]), true);
  else {
    if (!o.noTrail) {
      const a = P(tailF - 3.4, 0, 0.1), b = P(tailF - 19, 0, 0.9);
      for (const [w, al] of [[2.6, 0.14], [1.0, 0.6]]) {
        const g = ctx.createLinearGradient(a.x, a.y, b.x + 0.01, b.y + 0.01);
        g.addColorStop(0, `rgba(244,246,248,${al})`); g.addColorStop(1, 'rgba(244,246,248,0)');
        ctx.strokeStyle = g; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    if (cond === 2) smokePuffs(ctx, Array.from({ length: 4 }, (_, k) => [P(tailF - 2.5 - k * 2.8, 0.4, 0.4 + k * 0.5), 0.9 + k * 0.5]), true);
  }
  const nearSide = ct > 0.2 ? 1 : ct < -0.2 ? -1 : 0, noseToCam = st > 0.25, w = S.wing;
  const wingHalf = (s) => {
    fillPoly(ctx, [P(w.root[0], s * w.r0, w.u0), P(w.tip[0], s * w.span, w.u1), P(w.tip[1], s * w.span, w.u1), P(w.root[1], s * w.r0, w.u0)], wingCol, 'rgba(24,26,28,0.5)', 0.45);
    const ch = (t, k) => lerp(lerp(w.root[1], w.root[0], k), lerp(w.tip[1], w.tip[0], k), t);   // o flape, paralelo ao bordo de fuga
    segment(ctx, P(ch(0.2, 0.22), s * lerp(w.r0, w.span, 0.2), lerp(w.u0, w.u1, 0.2)), P(ch(0.7, 0.22), s * lerp(w.r0, w.span, 0.7), lerp(w.u0, w.u1, 0.7)), 0.3, 'rgba(30,32,34,0.45)');
    const t0 = 0.8, tip = [P(lerp(w.root[0], w.tip[0], t0), s * lerp(w.r0, w.span, t0), lerp(w.u0, w.u1, t0)), P(w.tip[0], s * w.span, w.u1), P(w.tip[1], s * w.span, w.u1), P(lerp(w.root[1], w.tip[1], t0), s * lerp(w.r0, w.span, t0), lerp(w.u0, w.u1, t0))];
    fillPoly(ctx, tip, owner, 'rgba(24,24,18,0.45)', 0.35);
  };
  const tailHalf = (s) => { const t = S.tail; fillPoly(ctx, [P(t.root[0], s * t.r0, t.u0), P(t.tip[0], s * t.span, t.u1), P(t.tip[1], s * t.span, t.u1), P(t.root[1], s * t.r0, t.u0)], wingCol); };
  const fin = () => {
    fillPoly(ctx, S.fin.map(([f, u]) => P(f, 0, u)), owner, 'rgba(24,24,18,0.6)', 0.45);
    const [a, b, c, d] = S.fin;
    fillPoly(ctx, [P(a[0], 0, a[1]), P(lerp(a[0], b[0], 0.28), 0, lerp(a[1], b[1], 0.28)), P(lerp(d[0], c[0], 0.28), 0, lerp(d[1], c[1], 0.28)), P(d[0], 0, d[1])], shade(owner, 0.8), null);
  };
  const flame = () => {
    if (o.falling) { flash(ctx, P(tailF + 0.6, 0, 0.8), 2.6); return; }
    const cone = (L, R, c) => { const pts = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; pts.push(P(tailF, Math.cos(a) * R, Math.sin(a) * R)); } pts.push(P(tailF - L, 0, 0)); fillPoly(ctx, hull(pts), c, null); };
    const L = (o.frame | 0) & 1 ? 3.3 : 2.5;
    cone(L, 0.82, 'rgba(255,140,50,0.78)'); cone(L * 0.6, 0.5, 'rgba(255,240,190,0.95)');
  };
  for (const s of [-1, 1]) if (s !== nearSide) wingHalf(s);
  for (const s of [-1, 1]) tailHalf(s);
  if (noseToCam) { fin(); flame(); }
  tube(ctx, P, S.body, col);
  tube(ctx, P, [[tailF + 0.9, 1.04], [tailF, 0.96]], '#3c3f41', 0, 0, 'rgba(10,10,8,0.5)', 0.35, false);   // o bocal do escapamento
  // a faixa do dono em volta da fuselagem
  const ringAt = (f, R) => Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (k / 8); return P(f, Math.cos(a) * R * 1.01, Math.sin(a) * R * 1.01); });
  fillPoly(ctx, [...ringAt(S.band[0], 1.24), ...ringAt(S.band[1], 1.25).reverse()], owner, null);
  // as entradas de ar dos lados (só a que se vê) e a cabine em bolha
  for (const s of [-1, 1]) if (s * ct > 0.15) fillPoly(ctx, [P(4.8, s * 1.26, 0.5), P(2.8, s * 1.4, 0.6), P(2.8, s * 1.4, -0.6), P(4.8, s * 1.26, -0.5)], '#24272a', 'rgba(10,10,8,0.5)', 0.3);
  bubble(ctx, P, 4.2, 7.8, 1.0, 0.78, 1.05, o);
  segment(ctx, P(5.0, -0.7, 1.55), P(5.0, 0.7, 1.55), 0.28, 'rgba(30,34,36,0.5)');
  if (nearSide) wingHalf(nearSide);
  if (!noseToCam) { flame(); fin(); }
  if (o.fire) for (const s of [-1, 1]) flash(ctx, P(10.2, s * 0.7, -0.45), 1.8);
  if (!o.noMarker && !o.falling) { const t = P(-4.6, 0, 6.6); marker(ctx, t.x, t.y, o.shape || 'square', owner, 2.8); }
  ctx.restore();
}

function paintHelicopter(ctx, kind, o) {
  const S = HELI[kind], attack = kind === 'attackHelicopter';
  const F = frame3(o, o.falling ? 0.34 : 0, o.falling ? 0.24 : o.moving ? 0.1 : 0), { P, ct, st } = F;
  const cond = coldwarCondition(o), col = S.col, owner = o.color || '#8a7a55', R = S.rotor;
  ctx.save();
  ctx.scale(HELI_K, HELI_K);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (o.falling) smokePuffs(ctx, Array.from({ length: 5 }, (_, k) => [P(-2 - k * 1.6, 0, S.humpU + 1.6 + k * 1.7), 1.4 + k * 0.7]), true);
  else if (cond === 2) smokePuffs(ctx, [0, 1, 2, 3].map((k) => [P(-4.4 - k * 1.2, 0, S.humpU + 1 + k * 1.3), 0.9 + k * 0.5]), true);
  const noseToCam = st > 0.25, facing = (s) => s * ct > 0.05;   // o lado r = s olha para quem vê
  const skid = (s) => {
    const K = S.skid, r = s * K.r;
    for (const f of K.struts) segment(ctx, P(f, s * 0.75, -0.6), P(f, r, K.u), 0.42, '#2c2e28');
    segment(ctx, P(K.f0, r, K.u), P(K.f1, r, K.u), 0.5, '#33352f');
    segment(ctx, P(K.f1, r, K.u), P(K.f1 + 0.7, r, K.u + 0.5), 0.5, '#33352f');
  };
  // as asas curtas do helicóptero de ataque: os casulos de foguetes nas pontas e um par de mísseis por dentro
  const wing = (s) => {
    const pod = shade(col, 0.74);
    for (const dr of [-0.3, 0.3]) tube(ctx, P, [[2.7, 0.04], [2.3, 0.2], [-1.2, 0.2]], o.falling ? '#4a4a44' : '#b9bbb0', s * 2.0 + dr, -0.7, 'rgba(20,20,16,0.5)', 0.25, false);
    tube(ctx, P, [[2.0, 0.42], [1.7, 0.56], [-1.5, 0.56], [-1.9, 0.4]], pod, s * 3.15, -0.8, 'rgba(18,18,14,0.55)', 0.3);
    dot(ctx, P(2.04, s * 3.15, -0.8), 0.42, 0.4, '#1c1d19');
    fillPoly(ctx, [P(0.6, s * 0.9, -0.1), P(0.2, s * 3.8, -0.28), P(-1.0, s * 3.8, -0.28), P(-1.5, s * 0.9, -0.1)], shade(col, 0.95), 'rgba(22,22,18,0.5)', 0.35);
  };
  const stab = (s) => { const T = S.stab; fillPoly(ctx, [P(T.f0, s * 0.3, T.u), P(T.f0 - 0.3, s * T.span, T.u), P(T.f1, s * T.span, T.u), P(T.f1, s * 0.3, T.u)], shade(col, 1.04)); };
  const fin = () => {
    fillPoly(ctx, S.fin.map(([f, u]) => P(f, 0, u)), owner, 'rgba(24,24,18,0.6)', 0.4);
    const [a, b, c, d] = S.fin;
    fillPoly(ctx, [P(a[0], 0, a[1]), P(lerp(a[0], b[0], 0.3), 0, lerp(a[1], b[1], 0.3)), P(lerp(d[0], c[0], 0.3), 0, lerp(d[1], c[1], 0.3)), P(d[0], 0, d[1])], shade(owner, 0.8), null);
  };
  const tailRotor = () => {
    const T = S.tailRotor, pts = [];
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; pts.push(P(T.f + Math.cos(a) * T.R, T.r, T.u + Math.sin(a) * T.R)); }
    if (!o.falling) fillPoly(ctx, pts, 'rgba(40,42,36,0.16)', 'rgba(30,32,26,0.2)', 0.25);
    const c = P(T.f, T.r, T.u), ph = ((o.frame | 0) & 3) * Math.PI / 4;
    for (const b of [0, 1]) { const a = ph + b * Math.PI; segment(ctx, c, P(T.f + Math.cos(a) * T.R, T.r, T.u + Math.sin(a) * T.R), 0.4, o.falling ? '#2a2c26' : 'rgba(28,30,24,0.6)'); }
    dot(ctx, c, 0.3, 0.3, '#22241f');
  };
  const trFront = S.tailRotor.r * ct > 0;
  const tail = () => { if (!trFront) tailRotor(); fin(); if (trFront) tailRotor(); };
  for (const s of [-1, 1]) skid(s);
  for (const s of [-1, 1]) if (!facing(s) && attack) wing(s);
  for (const s of [-1, 1]) stab(s);
  if (noseToCam) tail();
  tube(ctx, P, S.body, burnt(col, o));
  tube(ctx, P, S.hump, shade(col, 0.94), 0, S.humpU, 'rgba(22,22,18,0.5)', 0.4);
  // a faixa do dono em volta da cauda
  const rB = S.body.reduce((m, q) => (q[0] <= S.band[1] + 1 && q[0] >= S.band[0] - 6 ? Math.max(m, q[1]) : m), 0.4);
  const ringAt = (f, Rr) => Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (k / 8); return P(f, Math.cos(a) * Rr * 1.02, Math.sin(a) * Rr * 1.02); });
  fillPoly(ctx, [...ringAt(S.band[0], rB * 0.8), ...ringAt(S.band[1], rB * 0.82).reverse()], owner, null);
  if (attack) {   // a cabine em degrau: o atirador na frente, mais baixo, e o piloto atrás, mais alto
    bubble(ctx, P, 4.7, 6.9, 0.55, 0.62, 0.85, o);
    bubble(ctx, P, 2.5, 4.8, 0.85, 0.66, 1.0, o);
    // a metralhadora no queixo
    dot(ctx, P(6.3, 0, -0.95), 0.5, 0.42, '#2a2c26');
    segment(ctx, P(6.5, 0, -1.0), P(8.7, 0, -1.08), 0.32, '#1f201c');
  } else {   // o para-brisa grande no nariz e a porta lateral aberta, com dois soldados sentados lá dentro
    tube(ctx, P, [[6.95, 0.25], [6.3, 1.06], [5.0, 1.5]], o.falling ? '#3d3c37' : GLASS, 0, 0.05, 'rgba(24,30,32,0.6)', 0.35);
    segment(ctx, P(6.2, 0, 1.0), P(6.85, 0, 0.3), 0.25, 'rgba(40,48,52,0.6)');
    for (const s of [-1, 1]) {
      if (!facing(s)) continue;
      fillPoly(ctx, [P(-1.6, s * 1.79, -0.95), P(1.9, s * 1.82, -0.95), P(1.9, s * 1.79, 1.2), P(-1.6, s * 1.76, 1.2)], '#20231d', 'rgba(220,216,190,0.35)', 0.25);
      for (const [f, u] of [[-0.7, 0.55], [0.95, 0.6]]) { dot(ctx, P(f, s * 1.5, u - 0.7), 0.42, 0.55, '#4f573a'); dot(ctx, P(f, s * 1.5, u), 0.36, 0.3, '#3f4630'); }
      fillPoly(ctx, [P(-3.2, s * 1.36, 0.3), P(-2.3, s * 1.5, 0.3), P(-2.3, s * 1.48, 0.95), P(-3.2, s * 1.34, 0.95)], '#2c343a', null);   // a janela de trás
    }
  }
  for (const s of [-1, 1]) if (facing(s) && attack) wing(s);
  if (!noseToCam) tail();
  // o mastro e o rotor, por cima de tudo: o disco claro do giro e as pás, com o rastro de duas sombras atrás de cada uma
  post(ctx, P, R.f, 0, S.mast, R.u, 0.26, '#2f3329');
  const hub = P(R.f, 0, R.u), ph = ((o.frame | 0) & 3) * (Math.PI * 2 / R.blades) / ROTOR_FRAMES;
  if (!o.falling) {
    const ring = [];
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; ring.push(P(R.f + Math.cos(a) * R.R, Math.sin(a) * R.R, R.u)); }
    fillPoly(ctx, ring, 'rgba(48,50,44,0.12)', 'rgba(30,32,26,0.2)', 0.3);
  }
  const ghosts = o.falling ? [[0, 0.8]] : [[0, 0.62], [-0.17, 0.24], [-0.34, 0.1]];
  for (let b = 0; b < R.blades; b++) for (const [off, al] of ghosts) {
    const a = ph + b * (Math.PI * 2 / R.blades) + off, droop = o.falling ? 1.1 : 0;
    segment(ctx, hub, P(R.f + Math.cos(a) * R.R * (o.falling ? 0.85 : 1), Math.sin(a) * R.R * (o.falling ? 0.85 : 1), R.u - droop), o.falling ? 0.42 : 0.6, `rgba(26,28,22,${al})`);
  }
  dot(ctx, hub, 0.5, 0.35, '#1f211c');
  if (o.fire && attack) for (const s of [-1, 1]) flash(ctx, P(2.4, s * 3.15, -0.8), 1.7);
  if (!o.noMarker && !o.falling) { const t = P(R.f, 0, R.u + 3.0); marker(ctx, t.x, t.y, o.shape || 'square', owner, 2.8); }
  ctx.restore();
}

// O destroço no chão: o jato partido com a asa curta e a cauda solta; o helicóptero amassado, com a cauda partida e as pás
// tortas no chão; a mancha queimada e as brasas.
function paintAirWreck(ctx, kind, o) {
  const F = frame3(o, 0.1, 0), { P } = F, jet = kind === 'jetFighter', L = jet ? 11 : 8;
  ctx.save();
  ctx.scale(jet ? 2 : HELI_K, jet ? 2 : HELI_K);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(28,24,20,0.42)';
  ctx.beginPath(); ctx.ellipse(0, 0, L * 1.15, L * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  const col = burnt(jet ? JET_COL : HELI[kind].col, o), dark = 'rgba(14,12,10,0.6)';
  if (jet) {
    const w = JET.wing;
    for (const s of [-1, 1]) {
      const span = s > 0 ? w.span * 0.5 : w.span;
      fillPoly(ctx, [P(w.root[0], s * w.r0, 0.3), P(lerp(w.root[0], w.tip[0], span / w.span), s * span, 0.2), P(lerp(w.root[1], w.tip[1], span / w.span), s * span, 0.2), P(w.root[1], s * w.r0, 0.3)], shade(col, 0.9), dark, 0.45);
    }
    tube(ctx, P, JET.body.filter((q) => q[0] > -3.4).concat([[-3.4, 1.2]]), col, 0, 1.1, dark, 0.45, false);
    const T = subFrame(F, -6, 1.8, ((o.dir | 0) + 1) & 7);
    tube(ctx, T.P, [[0, 1.0], [-4.2, 0.9]], shade(col, 0.92), 0, 0.9, dark, 0.4, false);
    fillPoly(ctx, JET.fin.map(([f, u]) => T.P(f + 6, 0.4 + u * 0.5, 0.9 + 0.4)), shade(mix(o.color || '#8a7a55', '#2b2724', 0.55), 0.8), dark, 0.4);
  } else {
    const S = HELI[kind], T = subFrame(F, -5, -1.4, ((o.dir | 0) + 7) & 7);
    tube(ctx, T.P, [[0, 0.5], [-8.4, 0.3]], shade(col, 0.9), 0, 0.5, dark, 0.4, false);   // a cauda partida
    fillPoly(ctx, S.fin.map(([f, u]) => T.P(f + 5, 0.3 + u * 0.4, 0.5 + 0.3)), shade(mix(o.color || '#8a7a55', '#2b2724', 0.55), 0.8), dark, 0.35);
    tube(ctx, P, S.body.filter((q) => q[0] > -3.6).concat([[-3.6, 0.9]]), col, 0, S.body[3][1] * 0.8, dark, 0.45, false);
    // as pás tortas no chão
    for (let b = 0; b < S.rotor.blades; b++) {
      const a = b * (Math.PI * 2 / S.rotor.blades) + 0.5 + (o.dir | 0) * 0.3, mid = P(Math.cos(a) * 4, Math.sin(a) * 4, 0.3), end = P(Math.cos(a + 0.5) * 7.5, Math.sin(a + 0.5) * 7.5, 0.1);
      segment(ctx, P(0, 0, 1.6), mid, 0.6, '#262721'); segment(ctx, mid, end, 0.6, '#2c2d27');
    }
  }
  for (let k = 0; k < 6; k++) { const a = k * 2.1 + (o.dir | 0), d = 2.5 + (k % 3) * 2.2, p = P(Math.cos(a) * d * 1.4, Math.sin(a) * d, 0.2); ctx.fillStyle = k % 2 ? '#2a2622' : '#4a443c'; ctx.fillRect(p.x - 0.7, p.y - 0.4, 1.4, 0.8); }
  dot(ctx, P(1.5, 0, 1.8), 0.9, 0.6, 'rgba(255,150,60,0.55)');
  ctx.restore();
}

// ------------------------------------------------------------- os veículos

export function coldVehicleKey(kind, o) {
  return `cw9:${kind}:${coldwarArtRevision()}:${(o.dir | 0) & 7}:${(o.aim ?? o.dir) & 7}:${o.moving ? 1 : 0}:${(o.frame | 0) & 3}:${o.fire ? 1 : 0}:${o.loaded === false ? 0 : 1}:${o.raised ? 1 : 0}:${clamp(o.erect | 0, 0, 4)}:${o.missile === false ? 0 : 1}:${coldwarCondition(o)}:${o.color || '-'}:${o.shape || '-'}:${o.compact ? 1 : 0}:${o.noMarker ? 1 : 0}`;
}

// kind: 'battleTank', 'samBattery' ou 'missileLauncher'. o: { dir (o casco), aim (a torre ou os trilhos), moving, frame
// (as lagartas ou as rodas), fire, loaded (os três mísseis antiaéreos; sem um, logo depois do tiro), raised (os trilhos
// erguidos para o avião), erect (o braço do míssil tático, de 0 deitado a 4 de pé), missile (o míssil tático no braço),
// integrity, dying, color, shape, noMarker }.
export function paintColdVehicle(ctx, kind, o) {
  if(paintColdwarSprite(ctx,kind,o))return;
  ctx.save();
  ctx.scale(2.2, 2.2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (kind === 'samBattery') paintSam(ctx, o);
  else if (kind === 'missileLauncher') paintTel(ctx, o);
  else paintBattleTank(ctx, o);
  ctx.restore();
}

// As lagartas de um lado: a caixa da esteira e, do lado que se vê, as rodas de apoio, a roda guia e a motriz e as sapatas.
function trackSide(ctx, F, o, sd, near, side, { f0, f1, rIn, rOut, top, wheels, R }) {
  const { P } = F;
  box(ctx, F, f0, f1, Math.min(sd * rIn, sd * rOut), Math.max(sd * rIn, sd * rOut), 0.15, top, burnt(TRACK, o), burnt(TRACK_L, o));
  if (sd !== near || !side) return;
  const rf = sd * (rOut + 0.02), ph = ((o.frame | 0) & 3) * 0.5;
  ctx.strokeStyle = 'rgba(120,118,104,0.55)'; ctx.lineWidth = 0.35;
  for (let f = f0 + 0.3 + ph; f < f1 - 0.1; f += 1.0) { const a = P(f, rf, 0.15), b = P(f, rf, 0.42); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  for (const f of wheels) wheelSide(ctx, P, f, rf, R + 0.05, R, burnt('#34352f', o), burnt('#6a6b60', o));
  wheelSide(ctx, P, f1 - 1.0, rf, top - 1.0, 0.85, burnt('#2e2f2a', o), burnt('#55564d', o));
  wheelSide(ctx, P, f0 + 1.0, rf, top - 1.0, 0.9, burnt('#2e2f2a', o), burnt('#55564d', o));
}

function paintBattleTank(ctx, o) {
  const F = frame3(o, o.dying ? 0.1 : 0), { P, ct, st } = F;
  shadow(ctx, 0, 2, 27, 11.5, 0.27);
  const near = P(0, 1, 0).d >= P(0, -1, 0).d ? 1 : -1, side = Math.abs(ct) > 0.2, col = burnt(MBT, o);
  if (o.moving && !o.dying) smokePuffs(ctx, [0, 1, 2].map((k) => { const t = (k + (o.frame | 0) * 0.33) % 3; return [P(-12.2 - t * 1.6, (k - 1) * 4.2, 0.6 + t * 0.4), 1.2 + t * 0.5]; }));
  const T6 = { f0: -11.0, f1: 11.0, rIn: 3.7, rOut: 6.5, top: 2.7, wheels: [-8.2, -4.9, -1.6, 1.7, 5.0, 8.3], R: 1.2 };
  trackSide(ctx, F, o, -near, near, side, T6);
  box(ctx, F, -10.4, 10.4, -3.7, 3.7, 0.9, 2.9, col);   // o casco de baixo
  trackSide(ctx, F, o, near, near, side, T6);
  // o casco de cima, largo e baixo, sobre as lagartas, e as saias laterais sobre metade das rodas
  box(ctx, F, -11.2, 6.8, -6.7, 6.7, 2.8, 4.9, col, shade(col, 1.03));
  if (side) {
    const rs = near * 6.74, sk = shade(col, lit(-near * st, near * ct) * 0.9);
    fillPoly(ctx, [P(-11.0, rs, 1.55), P(9.4, rs, 1.55), P(10.8, rs, 2.8), P(-11.2, rs, 2.8)], sk, 'rgba(20,20,16,0.45)', 0.35);
    ctx.strokeStyle = 'rgba(20,22,16,0.35)'; ctx.lineWidth = 0.3;
    for (const f of [-7.2, -3.4, 0.4, 4.2, 7.6]) { const a = P(f, rs, 1.6), b = P(f, rs, 2.78); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  // a chapa da frente, inclinada, e os triângulos dos lados
  for (const sd of [-1, 1]) if (sd * ct > 0.05) fillPoly(ctx, [P(6.8, sd * 6.7, 2.8), P(11.4, sd * 6.0, 2.6), P(6.8, sd * 6.7, 4.9)], shade(col, lit(-sd * st, sd * ct)));
  fillPoly(ctx, [P(6.8, -6.7, 4.9), P(6.8, 6.7, 4.9), P(11.4, 6.0, 2.6), P(11.4, -6.0, 2.6)], shade(col, lit(ct * 0.7, st * 0.7) * 1.04));
  dot(ctx, P(8.6, -3.4, 3.9), 0.7, 0.35, 'rgba(24,26,20,0.8)');   // a escotilha do motorista
  // a grade do motor atrás e os escapamentos
  ctx.strokeStyle = 'rgba(25,26,20,0.45)'; ctx.lineWidth = 0.32;
  for (const f of [-10.2, -9.4, -8.6, -7.8, -7.0]) { const a = P(f, -4.4, 4.92), b = P(f, 4.4, 4.92); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  // a torre: achatada, em cunha na frente, gira para o alvo; no destroço, solta e torta
  const T = subFrame(F, -0.8, 0, o.dying ? ((o.aim ?? o.dir) + 3) & 7 : o.aim ?? o.dir, o.dying ? 0.6 : 0), TP = T.P;
  const LO = [[7.2, 0], [4.6, -4.9], [-5.2, -5.2], [-7.6, -4.0], [-7.6, 4.0], [-5.2, 5.2], [4.6, 4.9]];
  const HI = [[5.8, 0], [3.8, -4.3], [-4.8, -4.6], [-7.2, -3.6], [-7.2, 3.6], [-4.8, 4.6], [3.8, 4.3]];
  const U0 = 4.9, U1 = 7.5, gunU = 6.2;
  const lo = LO.map(([f, r]) => TP(f, r, U0)), hi = HI.map(([f, r]) => TP(f, r, U1));
  const gun = () => {
    const drop = o.dying ? -0.9 : 0;
    box(ctx, T, 5.0, 7.0, -1.5, 1.5, 5.3, 7.1, shade(col, 0.95));   // o mantelete
    tube(ctx, TP, [[6.2, 0.48], [20.2, 0.4]], burnt(GUN, o), 0, gunU + drop, 'rgba(10,10,8,0.6)', 0.3);
    tube(ctx, TP, [[7.0, 0.58], [13.0, 0.58]], burnt('#4b5240', o), 0, gunU + drop * 0.6, 'rgba(10,10,8,0.5)', 0.3, false);   // a capa térmica
    tube(ctx, TP, [[11.2, 0.5], [11.6, 0.76], [13.4, 0.76], [13.8, 0.5]], burnt('#454b3b', o), 0, gunU + drop * 0.6, 'rgba(10,10,8,0.55)', 0.3, false);   // o extrator de fumaça
    if (o.fire) flash(ctx, TP(21.2, 0, gunU), 3.8);
  };
  const gunFar = TP(14, 0, gunU).d < TP(0, 0, gunU).d;
  if (gunFar) gun();
  const sides = [];
  for (let i = 0; i < LO.length; i++) {
    const j = (i + 1) % LO.length, df = LO[j][0] - LO[i][0], dr = LO[j][1] - LO[i][1], L = Math.hypot(df, dr) || 1;
    const nf = -dr / L, nr = df / L, nx = nf * T.ct - nr * T.st, ny = nf * T.st + nr * T.ct;
    sides.push({ pts: [lo[i], lo[j], hi[j], hi[i]], d: (lo[i].d + lo[j].d) / 2, l: lit(nx, ny) });
  }
  sides.sort((a, b) => a.d - b.d);
  for (const sf of sides) fillPoly(ctx, sf.pts, shade(col, sf.l * 0.97), 'rgba(20,20,16,0.4)', 0.3);
  // a faixa do dono nos lados da torre, atrás, e no teto
  if (!o.dying) for (const s of [-1, 1]) if (s * T.ct > 0.05) fillPoly(ctx, [TP(-3.2, s * 5.06, U0 + 0.5), TP(-4.5, s * 5.13, U0 + 0.5), TP(-4.3, s * 4.5, U1 - 0.25), TP(-3.0, s * 4.44, U1 - 0.25)], o.color || '#8a7a55', null);
  fillPoly(ctx, hi, shade(col, 1.13), 'rgba(20,20,16,0.5)', 0.4);
  if (!o.dying) fillPoly(ctx, [TP(-4.4, -4.5, U1 + 0.02), TP(-4.4, 4.5, U1 + 0.02), TP(-6.1, 4.0, U1 + 0.02), TP(-6.1, -4.0, U1 + 0.02)], o.color || '#8a7a55', null);
  // os lançadores de fumaça, a cúpula do comandante com a metralhadora, a escotilha e a mira
  for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) segment(ctx, TP(2.4 + k * 0.5, sd * 4.0, 5.9 + k * 0.32), TP(3.2 + k * 0.5, sd * 4.5, 6.2 + k * 0.32), 0.45, '#2c2e27');
  post(ctx, TP, -2.6, 2.2, U1, U1 + 0.9, 1.0, shade(col, 0.9));
  segment(ctx, TP(-2.4, 2.2, U1 + 1.2), TP(0.6, 2.2, U1 + 1.3), 0.3, '#24251f');
  dot(ctx, TP(-2.4, -2.0, U1 + 0.05), 0.85, 0.45, shade(col, 0.78));
  box(ctx, T, 1.6, 2.8, -3.0, -1.8, U1, U1 + 0.8, shade(col, 0.9));
  ctx.strokeStyle = 'rgba(30,30,24,0.6)'; ctx.lineWidth = 0.3;   // o cesto atrás da torre
  { const a = TP(-7.0, -3.0, U0 + 0.6), b = TP(-8.1, -3.0, U0 + 0.6), c = TP(-8.1, 3.0, U0 + 0.6), d = TP(-7.0, 3.0, U0 + 0.6); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke(); }
  if (!gunFar) gun();
  hurtSmoke(ctx, P, -7, 0, 5.2, o);
  const a0 = TP(-6.0, -2.8, U1), a1 = TP(-6.0, -2.8, U1 + 9.2);   // a antena, que leva o marcador
  segment(ctx, a0, a1, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, a1.x, a1.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 3.2);
}

// Um míssil antiaéreo nos trilhos (ou o do lançador da fragata): o corpo branco, a ponta escura, as asas do meio e as
// aletas de trás, em cruz.
function samMissile(ctx, P, r, u, dying, L = 1, W = 1) {
  const body = dying ? '#55554d' : MSL, fin = (f0, f1, R0, R1) => { for (const [dr, du] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) fillPoly(ctx, [P(f0, r + dr * R0, u + du * R0), P(f1, r + dr * R0, u + du * R0), P(f1 - (f1 - f0) * 0.3, r + dr * R1, u + du * R1), P(f0, r + dr * R1, u + du * R1)], shade(body, 0.82), 'rgba(20,20,16,0.4)', 0.22); };
  fin(0.3 * L, 1.8 * L, 0.42 * W, 1.12 * W);
  tube(ctx, P, [[9.0 * L, 0.03], [8.2 * L, 0.36 * W], [7.4 * L, 0.44 * W], [0.4 * L, 0.44 * W], [0.1 * L, 0.38 * W]], body, r, u, 'rgba(22,22,18,0.55)', 0.3);
  tube(ctx, P, [[9.0 * L, 0.03], [8.2 * L, 0.36 * W], [7.7 * L, 0.42 * W]], dying ? '#33332d' : '#3c4036', r, u, null, 0.3, false);
  fin(4.4 * L, 5.6 * L, 0.42 * W, 0.95 * W);
}

function paintSam(ctx, o) {
  const F = frame3(o, o.dying ? 0.12 : 0), { P, ct } = F;
  shadow(ctx, 0, 2, 22, 9.5, 0.25);
  const near = P(0, 1, 0).d >= P(0, -1, 0).d ? 1 : -1, side = Math.abs(ct) > 0.2, col = burnt(SAM_COL, o);
  if (o.moving && !o.dying) smokePuffs(ctx, [0, 1, 2].map((k) => { const t = (k + (o.frame | 0) * 0.33) % 3; return [P(-10.0 - t * 1.5, (k - 1) * 3.4, 0.6 + t * 0.4), 1.1 + t * 0.45]; }));
  const T5 = { f0: -8.8, f1: 8.8, rIn: 2.9, rOut: 5.2, top: 2.4, wheels: [-6.4, -3.2, 0, 3.2, 6.4], R: 1.1 };
  trackSide(ctx, F, o, -near, near, side, T5);
  box(ctx, F, -8.4, 8.4, -2.9, 2.9, 0.8, 2.5, col);
  trackSide(ctx, F, o, near, near, side, T5);
  box(ctx, F, -9.0, 6.0, -5.4, 5.4, 2.4, 4.3, col, shade(col, 1.03));
  fillPoly(ctx, [P(6.0, -5.4, 4.3), P(6.0, 5.4, 4.3), P(9.4, 4.8, 2.5), P(9.4, -4.8, 2.5)], shade(col, lit(F.ct * 0.7, F.st * 0.7) * 1.04));
  for (const sd of [-1, 1]) if (sd * ct > 0.05) fillPoly(ctx, [P(6.0, sd * 5.4, 2.4), P(9.4, sd * 4.8, 2.5), P(6.0, sd * 5.4, 4.3)], shade(col, lit(-sd * F.st, sd * ct)));
  for (const r of [-3.2, -2.2]) dot(ctx, P(7.6, r, 3.5), 0.4, 0.25, 'rgba(30,40,44,0.9)');   // os periscópios do motorista
  post(ctx, P, -1.4, 0, 4.3, 5.2, 2.6, shade(col, 0.9));   // a base giratória
  // o berço com os três mísseis: gira para o avião e ergue os trilhos; deitado para andar
  const el = o.dying ? 0.05 : o.raised ? 0.74 : 0.1, aim = o.dying ? (o.dir | 0) : o.aim ?? o.dir;
  const A = elevFrame(F, -1.4, 0, 5.8, aim, el), AP = A.P;
  const rails = [-2.4, 0, 2.4].sort((a, b) => AP(4, a, 0).d - AP(4, b, 0).d);
  for (const sd of [-1, 1]) segment(ctx, P(-1.4, sd * 1.6, 5.2), AP(0, sd * 1.6, -0.6), 0.9, burnt('#3a3f33', o));   // o garfo
  segment(ctx, P(1.4, 0, 4.3), AP(3.6, 0, -0.7), 0.8, burnt('#30342b', o));   // o pistão
  for (const f of [0.2, 7.0]) segment(ctx, AP(f, -3.2, -0.65), AP(f, 3.2, -0.65), 0.55, burnt('#2e322a', o));
  for (const r of rails) {
    segment(ctx, AP(-0.6, r, -0.65), AP(10.0, r, -0.65), 0.45, burnt('#2b2e27', o));
    if (o.loaded === false && r === 2.4) continue;   // logo depois do tiro, falta o da direita
    samMissile(ctx, AP, r, 0, !!o.dying, 1.3, 1.25);
  }
  if (o.fire) { flash(ctx, AP(-0.8, 2.4, 0), 2.8); smokePuffs(ctx, [0, 1, 2].map((k) => [AP(-1.8 - k * 1.4, 2.4, 0.4 + k * 0.5), 1.5 + k * 0.6])); }
  hurtSmoke(ctx, P, -6, 0, 4.4, o);
  const p0 = P(-7.4, -4.2, 4.3), p1 = P(-7.4, -4.2, 13.4);   // a antena do marcador
  segment(ctx, p0, p1, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, p1.x, p1.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 3.2);
}

// O míssil tático grande: o corpo cinza-oliva, a ponta escura, a faixa do dono e as aletas da base.
function bigMissile(ctx, P, o) {
  const body = burnt(BIG_MSL, o);
  for (const [dr, du] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) fillPoly(ctx, [P(0.4, dr * 1.0, du * 1.0), P(3.0, dr * 1.0, du * 1.0), P(2.2, dr * 2.3, du * 2.3), P(0.4, dr * 2.3, du * 2.3)], shade(body, 0.78), 'rgba(20,20,16,0.45)', 0.28);
  tube(ctx, P, [[20.4, 0.05], [19.4, 0.48], [17.4, 0.98], [2.0, 1.02], [0.4, 0.95]], body, 0, 0, 'rgba(22,22,18,0.55)', 0.4);
  tube(ctx, P, [[20.4, 0.05], [19.4, 0.48], [17.4, 0.98]], burnt('#5d6152', o), 0, 0, null, 0.3, false);
  const ringAt = (f, R) => Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (k / 8); return P(f, Math.cos(a) * R, Math.sin(a) * R); });
  if (!o.dying) fillPoly(ctx, [...ringAt(13.4, 1.05), ...ringAt(15.4, 1.05).reverse()], o.color || '#8a7a55', null);
}

function paintTel(ctx, o) {
  const F = frame3(o, o.dying ? 0.12 : 0), { P, ct } = F;
  shadow(ctx, 0, 2, 29, 10, 0.24);
  const ws = [10.4, 6.8, -5.6, -9.2], R = 1.9, spin = o.frame | 0, tire = burnt('#1f2124', o), hub = burnt('#8d9187', o);
  const wheels = (nearOnes) => { for (const f of ws) for (const sd of [-1, 1]) { const isNear = P(f, sd * 3.6, R).d >= P(f, -sd * 3.6, R).d; if (isNear === nearOnes) wheelSide(ctx, P, f, sd * 3.6, R, R, tire, hub, spin); } };
  wheels(false);
  box(ctx, F, -13.4, 8.2, -3.5, 3.5, 1.9, 3.5, burnt('#454b38', o));   // o chassi com a carroceria
  const erect = clamp(o.erect | 0, 0, 4), el = erect * Math.PI / 8;
  // o braço que ergue o míssil, com o pivô atrás, e as sapatas da traseira baixadas quando ele sobe
  const E = elevFrame(F, -12.2, 0, 4.5, o.dir | 0, el), EP = E.P;
  const cab = burnt(TEL_COL, o);
  const cabin = () => {
    box(ctx, F, 8.2, 13.0, -3.9, 3.9, 1.9, 6.6, cab);
    const glass = o.dying ? '#1e1d1a' : '#2a3238';
    if (P(13, 0, 5).d > P(8.2, 0, 5).d) fillPoly(ctx, [P(13.02, -3.2, 4.6), P(13.02, 3.2, 4.6), P(13.02, 3.2, 6.1), P(13.02, -3.2, 6.1)], glass, null);
    for (const sd of [-1, 1]) if (P(10.6, sd * 3.9, 5).d > P(10.6, -sd * 3.9, 5).d) fillPoly(ctx, [P(10.4, sd * 3.92, 4.6), P(12.6, sd * 3.92, 4.6), P(12.6, sd * 3.92, 6.1), P(10.4, sd * 3.92, 6.1)], glass, null);
  };
  const arm = () => {
    if (erect > 0) for (const sd of [-1, 1]) segment(ctx, P(-12.8, sd * 3.3, 2.0), P(-12.8, sd * 3.5, 0.15), 0.8, burnt('#2f332a', o));
    if (erect >= 3) box(ctx, F, -13.6, -11.0, -1.6, 1.6, 1.9, 3.0, burnt('#3a3f33', o));   // a mesa de lançamento
    for (const sd of [-1, 1]) segment(ctx, EP(0, sd * 0.95, -1.2), EP(18.6, sd * 0.95, -1.2), 0.75, burnt('#363b30', o));
    for (const f of [2, 7, 12, 17]) segment(ctx, EP(f, -0.95, -1.2), EP(f, 0.95, -1.2), 0.45, burnt('#30342b', o));
    const ram = EP(6.8, 0, -1.2), base = P(-3.4, 0, 3.5);   // o pistão, do chassi ao braço
    segment(ctx, base, { x: lerp(base.x, ram.x, 0.55), y: lerp(base.y, ram.y, 0.55) }, 1.3, burnt('#3c4136', o));
    segment(ctx, base, ram, 0.6, burnt('#8a8e80', o));
    if (o.missile !== false) bigMissile(ctx, EP, o);
    if (o.fire) { flash(ctx, EP(-0.6, 0, 0), 4.2); smokePuffs(ctx, [0, 1, 2, 3].map((k) => [P(-12.6 - k * 1.2, (k - 1.5) * 2.6, 0.8 + k * 0.4), 2.2 + k * 0.7])); }
  };
  const armFar = EP(10, 0, 0).d < P(10.6, 0, 4.2).d;   // o míssil de pé atrás da cabine
  if (armFar) { arm(); cabin(); } else { cabin(); arm(); }
  wheels(true);
  hurtSmoke(ctx, P, 10.6, 0, 6.6, o);
  const roof = P(10.6, -2.6, 6.6), top = P(10.6, -2.6, 13.8);
  segment(ctx, roof, top, 0.3, '#2b2a26');
  if (!o.dying && !o.noMarker) marker(ctx, top.x, top.y - 1.8, o.shape || 'square', o.color || '#8a7a55', 3.2);
}

// ------------------------------------------------------------- a fragata e o submarino

export function navyKey(kind, o) {
  return `cwn:${kind}:${coldwarArtRevision()}:${(o.dir | 0) & 7}:${o.wake ? 1 : 0}:${o.dmg | 0}:${o.dying ? 1 : 0}:${o.fire ? 1 : 0}:${o.color || '-'}:${o.shape || '-'}:${o.compact ? 1 : 0}:${o.noMarker ? 1 : 0}`;
}

// kind: 'frigate' ou 'submarine'. o: { dir, wake (andando), dmg (0 a 2), dying (afundando), fire, color, shape, noMarker }.
// A origem é a linha d'água no meio do navio.
export function paintNavy(ctx, kind, o) {
  if(paintColdwarSprite(ctx,kind,o))return;
  if (kind === 'submarine') paintSubmarine(ctx, o);
  else paintFrigate(ctx, o);
}

const FDECK = [[-21.6, -2.8], [6, -3.3], [14, -2.9], [19.6, -1.7], [23.6, 0], [19.6, 1.7], [14, 2.9], [6, 3.3], [-21.6, 2.8]];
const FWATER = [[-20.8, -2.2], [6, -2.8], [14, -2.3], [19.2, -1.2], [21.8, 0], [19.2, 1.2], [14, 2.3], [6, 2.8], [-20.8, 2.2]];
const FDECK_U = 3.2;
export const FRIGATE_LAUNCHER = { f: 15.2, u: FDECK_U + 1.6 };   // o lançador da proa (o tiro sai dele)

function paintFrigate(ctx, o) {
  const F = frame3(o), { P, ct, st } = F;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const k = o.dying ? 0.62 : 1, hullCol = shade(FR_HULL, k), deckCol = shade(FR_DECK, k), sup = shade(FR_SUP, k), owner = o.color || '#8a7a55';
  if (o.wake) {   // a esteira atrás da popa e as ondas da proa
    fillPoly(ctx, [P(-20.8, -2.1, 0), P(-31, -0.8, 0), P(-32.5, 0, 0), P(-31, 0.8, 0), P(-20.8, 2.1, 0)], 'rgba(235,244,248,0.32)', null);
    for (const sd of [-1, 1]) { const a = P(21.8, 0, 0), b = P(18, sd * 3.8, 0), c = P(12, sd * 4.4, 0); ctx.strokeStyle = 'rgba(240,248,252,0.6)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, c.x, c.y); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(20,30,36,0.22)'; poly(ctx, FWATER.map(([f, r]) => P(f, r * 1.25, 0))); ctx.fill();
  const level = (t) => FDECK.map(([f, r], i) => [lerp(FWATER[i][0], f, t), lerp(FWATER[i][1], r, t)]);
  const band = (t0, t1, col) => {
    const a = level(t0), b = level(t1), faces = [];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length, ef = FDECK[j][0] - FDECK[i][0], er = FDECK[j][1] - FDECK[i][1], L = Math.hypot(ef, er) || 1;
      const nf = er / L, nr = -ef / L, nx = nf * ct - nr * st, ny = nf * st + nr * ct;
      const pts = [P(a[i][0], a[i][1], t0 * FDECK_U), P(a[j][0], a[j][1], t0 * FDECK_U), P(b[j][0], b[j][1], t1 * FDECK_U), P(b[i][0], b[i][1], t1 * FDECK_U)];
      faces.push({ pts, d: pts.reduce((s, p) => s + p.d, 0) / 4, l: lit(nx, ny) });
    }
    faces.sort((x, y) => x.d - y.d);
    for (const fc of faces) fillPoly(ctx, fc.pts, shade(col, fc.l), 'rgba(20,22,24,0.35)', 0.3);
  };
  band(0, 0.16, shade(hullCol, 0.5));
  band(0.16, 1, hullCol);
  const deck = FDECK.map(([f, r]) => P(f, r, FDECK_U));
  fillPoly(ctx, deck, deckCol, 'rgba(20,20,18,0.6)', 0.45);
  // o convés do helicóptero na popa: o círculo de pouso e a linha do meio; a faixa do dono na borda da popa
  ctx.save(); poly(ctx, deck); ctx.clip();
  const circ = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2; return P(-17.4 + Math.cos(a) * 2.1, Math.sin(a) * 2.1, FDECK_U); });
  ctx.strokeStyle = 'rgba(236,232,214,0.75)'; ctx.lineWidth = 0.35; poly(ctx, circ); ctx.stroke();
  segment(ctx, P(-21.2, 0, FDECK_U), P(-13.8, 0, FDECK_U), 0.3, 'rgba(236,232,214,0.6)');
  ctx.restore();
  if (!o.dying) fillPoly(ctx, [P(-21.5, -2.7, FDECK_U), P(-20.6, -2.7, FDECK_U), P(-20.6, 2.7, FDECK_U), P(-21.5, 2.7, FDECK_U)], owner, null);
  // as peças de cima, de longe para perto: o lançador da proa, a ponte, a chaminé, o hangar com a cúpula da defesa
  const launcher = () => {
    post(ctx, P, FRIGATE_LAUNCHER.f, 0, FDECK_U, FDECK_U + 1.0, 1.05, shade(sup, 0.92));
    const E = elevFrame(F, FRIGATE_LAUNCHER.f, 0, FRIGATE_LAUNCHER.u, o.dir | 0, 0.38);
    segment(ctx, E.P(-1.0, 0, -0.5), E.P(3.2, 0, -0.5), 0.6, '#3a3f42');
    if (!o.fire) samMissile(ctx, E.P, 0, 0, !!o.dying, 0.62);
    else flash(ctx, E.P(5.4, 0, 0), 2.4);
  };
  const parts = [
    { d: P(15.2, 0, 5).d, fn: launcher },
    { d: P(5.6, 0, 6).d, fn: () => { box(ctx, F, 1.0, 10.4, -2.5, 2.5, FDECK_U, 7.0, sup); box(ctx, F, 4.4, 9.4, -2.0, 2.0, 7.0, 8.8, shade(sup, 1.04)); if (P(9.4, 0, 8).d > P(4.4, 0, 8).d) fillPoly(ctx, [P(9.42, -1.9, 7.7), P(9.42, 1.9, 7.7), P(9.42, 1.9, 8.4), P(9.42, -1.9, 8.4)], '#25303a', null); } },
    { d: P(-2.1, 0, 6).d, fn: () => { box(ctx, F, -3.8, -0.4, -1.5, 1.5, FDECK_U, 9.0, shade(sup, 0.95), '#2a2826'); } },
    { d: P(-8.8, 0, 5).d, fn: () => { box(ctx, F, -13.4, -4.2, -2.4, 2.4, FDECK_U, 6.8, sup); if (P(-13.4, 0, 5).d > P(-4.2, 0, 5).d) fillPoly(ctx, [P(-13.42, -1.8, FDECK_U), P(-13.42, 1.8, FDECK_U), P(-13.42, 1.8, 6.1), P(-13.42, -1.8, 6.1)], 'rgba(40,44,46,0.75)', null); post(ctx, P, -8.6, 0, 6.8, 7.6, 0.8, shade(sup, 1.05)); dot(ctx, P(-8.6, 0, 8.0), 0.85, 0.75, shade(sup, 1.15)); } },
  ].sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  // o mastro com a verga e a antena do radar; a flâmula do dono no alto
  const m0 = P(6.2, 0, 8.8), m1 = P(6.2, 0, 17.4);
  segment(ctx, m0, m1, 0.5, '#33383c');
  segment(ctx, P(6.2, -2.4, 15.0), P(6.2, 2.4, 15.0), 0.35, '#33383c');
  segment(ctx, P(6.2, -1.8, 16.7), P(6.2, 1.8, 16.7), 0.75, '#3f454a');
  dot(ctx, P(8.0, 0, 9.6), 0.85, 0.5, shade(sup, 1.1));   // a cúpula do radar de tiro, na ponte
  if (!o.dying) {
    const dx = -F.ct >= 0 ? 1 : -1, c = m1;
    ctx.fillStyle = owner; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + dx * 4.6, c.y + 1.0); ctx.lineTo(c.x, c.y + 2.2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 0.25; ctx.stroke();
    if (!o.noMarker) marker(ctx, c.x, c.y - 3.2, o.shape || 'square', owner, 2.4);
  }
  if (o.dmg >= 1) for (const [f, r] of [[11, -1.6], [-6, 1.4]]) { const p = P(f, r, FDECK_U); ctx.fillStyle = 'rgba(24,20,16,0.5)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 2.4, 1.1, 0, 0, Math.PI * 2); ctx.fill(); }
  if (o.dmg >= 2 && !o.dying) smokePuffs(ctx, [0, 1, 2].map((q) => [P(-1 - q * 1.2, 0.4, 9.5 + q * 1.8), 1.3 + q * 0.6]), true);
  ctx.restore();
}

// A meia largura do casco do submarino ao longo de f: charuto, com a proa redonda e a popa afinando.
function subWidth(f) {
  if (f > 12) return 1.9 * Math.sqrt(Math.max(0, 1 - ((f - 12) / 7.6) ** 2));
  if (f < -8) return 1.9 * Math.max(0.1, 1 - ((-8 - f) / 11.2) ** 1.5);
  return 1.9;
}
export const SUB_BOW = 19.4;

function paintSubmarine(ctx, o) {
  const F = frame3(o), { P, ct } = F;
  ctx.save();
  ctx.scale(2, 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const col = o.dying ? shade(SUB_COL, 0.8) : SUB_COL, owner = o.color || '#8a7a55';
  const outline = (u, k, f0 = -19.2, f1 = SUB_BOW) => { const pts = []; for (let i = 0; i <= 24; i++) { const f = lerp(f0, f1, i / 24); pts.push(P(f, -subWidth(f) * k, u)); } for (let i = 24; i >= 0; i--) { const f = lerp(f0, f1, i / 24); pts.push(P(f, subWidth(f) * k, u)); } return pts; };
  // o casco sob a água, escuro e meio apagado
  fillPoly(ctx, outline(-1.0, 1.0), 'rgba(14,22,28,0.42)', null);
  fillPoly(ctx, outline(-0.4, 0.75), 'rgba(18,26,32,0.35)', null);
  if (o.wake) {   // a onda da proa, a espuma na vela e a esteira em V atrás
    for (const sd of [-1, 1]) { const a = P(SUB_BOW + 0.4, 0, 0), b = P(14, sd * 3.6, 0), c = P(4, sd * 4.6, 0); ctx.strokeStyle = 'rgba(240,248,252,0.55)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, c.x, c.y); ctx.stroke(); }
    fillPoly(ctx, [P(-17.5, -1.0, 0), P(-28, -0.6, 0), P(-29.5, 0, 0), P(-28, 0.6, 0), P(-17.5, 1.0, 0)], 'rgba(235,244,248,0.28)', null);
    for (const sd of [-1, 1]) segment(ctx, P(-18, sd * 1.0, 0), P(-27, sd * 4.0, 0), 0.4, 'rgba(240,248,252,0.4)');
  }
  // o dorso à flor d'água, com o brilho do lado da luz
  fillPoly(ctx, outline(0.12, 0.36, -15, 16.4), shade(col, 1.05), 'rgba(8,10,12,0.5)', 0.3);
  segment(ctx, P(-13, -0.2, 0.2), P(14, -0.2, 0.2), 0.25, 'rgba(200,214,220,0.22)');
  // o leme da popa, de fora d'água
  fillPoly(ctx, [P(-16.8, 0, 0.1), P(-18.6, 0, 0.1), P(-19.0, 0, 1.9), P(-17.6, 0, 1.9)], shade(col, 1.1), 'rgba(8,10,12,0.5)', 0.3);
  // a espuma em volta da vela (parado, só a marola)
  const ripple = (r, a) => { const pts = Array.from({ length: 16 }, (_, i) => { const t = (i / 16) * Math.PI * 2; return P(7.2 + Math.cos(t) * (2.6 + r), Math.sin(t) * (1.2 + r * 0.6), 0); }); ctx.strokeStyle = `rgba(236,244,248,${a})`; ctx.lineWidth = 0.4; poly(ctx, pts); ctx.stroke(); };
  ripple(0, o.wake ? 0.5 : 0.3); if (!o.wake) ripple(1.4, 0.16);
  // a vela, com os lemes de profundidade dos lados, os mastros e a faixa do dono no alto
  const planes = (front) => { for (const sd of [-1, 1]) if ((sd * ct > 0) === front) fillPoly(ctx, [P(8.6, sd * 0.8, 3.6), P(7.0, sd * 0.8, 3.6), P(7.2, sd * 2.9, 3.6), P(8.2, sd * 2.9, 3.6)], shade(col, 1.15), 'rgba(8,10,12,0.5)', 0.3); };
  planes(false);
  box(ctx, F, 5.0, 9.6, -0.8, 0.8, 0.1, 5.0, col, shade(col, 1.25));
  tube(ctx, P, [[10.4, 0.15], [9.6, 0.8]], col, 0, 2.6, null, 0.3, false);
  if (!o.dying) {   // a faixa do dono em volta do alto da vela, nas faces que se veem, e no teto
    const { st } = F, U = [3.9, 4.75];
    const faces = [[st > 0.05, [[9.62, -0.8], [9.62, 0.8]]], [-st > 0.05, [[4.98, -0.8], [4.98, 0.8]]], [ct > 0.05, [[5.0, 0.82], [9.6, 0.82]]], [-ct > 0.05, [[5.0, -0.82], [9.6, -0.82]]]];
    for (const [show, [[fa, ra], [fb, rb]]] of faces) if (show) fillPoly(ctx, [P(fa, ra, U[0]), P(fb, rb, U[0]), P(fb, rb, U[1]), P(fa, ra, U[1])], owner, null);
    fillPoly(ctx, [P(5.2, -0.78, 5.02), P(9.4, -0.78, 5.02), P(9.4, 0.78, 5.02), P(5.2, 0.78, 5.02)], owner, null);
  }
  for (const [f, h] of [[7.8, 7.0], [6.6, 6.4]]) segment(ctx, P(f, 0, 5.0), P(f, 0, h), 0.3, '#1f2326');
  planes(true);
  if (o.dmg >= 1) { const p = P(-6, 2.6, 0); ctx.fillStyle = 'rgba(30,26,34,0.35)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 7, 2.6, 0.2, 0, Math.PI * 2); ctx.fill(); }
  if (o.dmg >= 2 && !o.dying) { for (let i = 0; i < 5; i++) { const p = P(-4 + i * 2.6, (i % 2 ? 1 : -1) * 1.6, 0.2); ctx.strokeStyle = 'rgba(236,244,248,0.6)'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.arc(p.x, p.y, 0.5 + (i % 3) * 0.25, 0, Math.PI * 2); ctx.stroke(); } smokePuffs(ctx, [0, 1].map((q) => [P(6.6, 0, 6 + q * 1.8), 1.0 + q * 0.6]), true); }
  if (o.fire) { const p = P(SUB_BOW - 0.6, 0, -0.4); ctx.fillStyle = 'rgba(236,244,248,0.7)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 2.2, 1.0, 0, 0, Math.PI * 2); ctx.fill(); }
  if (!o.dying && !o.noMarker) { const t = P(7.2, 0, 9.4); marker(ctx, t.x, t.y, o.shape || 'square', owner, 2.5); }
  ctx.restore();
}

// O navio afundando (k de 0 a 1), desenhado direto, sem guardar: desce, aderna e some, só acima da água; a espuma e as
// bolhas em volta. ctx na escala do zoom, com a origem na linha d'água.
export function paintNavySink(ctx, kind, o, k) {
  const e = clamp(k, 0, 1), sub = kind === 'submarine';
  ctx.save();
  ctx.globalAlpha *= e < 0.7 ? 1 : Math.max(0, (1 - e) / 0.3);
  ctx.beginPath(); ctx.rect(-90, -100, 180, 102 - e * 2); ctx.clip();
  ctx.translate(0, e * (sub ? 14 : 24));
  ctx.transform(1, 0, Math.sin(e * 1.4 + 0.2) * (sub ? 0.05 : 0.11), 1, 0, 0);
  paintNavy(ctx, kind, { ...o, dying: true, wake: false, fire: false, noMarker: true });
  ctx.restore();
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const t = (e * 1.6 + i * 0.33) % 1, a = (1 - t) * 0.45 * (1 - e * 0.6);
    ctx.strokeStyle = `rgba(236,244,248,${a.toFixed(3)})`; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.ellipse(0, 2, (sub ? 16 : 22) + t * 34, (sub ? 6 : 7) + t * 12, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = `rgba(236,244,248,${(0.6 * (1 - e)).toFixed(3)})`;
  for (let i = 0; i < 7; i++) { const a = i * 2.3, r = 6 + (i % 3) * 7; ctx.beginPath(); ctx.arc(Math.cos(a) * r, 1 + Math.sin(a) * r * 0.4 - e * 6 * (i % 2), 1 + (i % 2), 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

// ------------------------------------------------------------- a Base de lançamento e a Usina nuclear

export const LAUNCH_BOX = { x0: -118, y0: -160, x1: 118, y1: 66 };
export const PLANT_BOX = { x0: -118, y0: -146, x1: 118, y1: 66 };
const ROCKET_AT = iso(0.12, -0.36), TOWER_AT = [-0.76, -0.38], TABLE_H = 8;
export const LAUNCH_ROCKET = { x: 8, y: -2 };   // registered to the painted launch table
export const ROCKET_H = 122;
const TOWER_H = 116;
export const LAUNCH_TOP = 126;   // o alto da torre acima do centro (barra de vida)
export const LAUNCH_FIRE = [{ x: -52, y: 4 }, { x: 22, y: -14 }, { x: 58, y: -10 }];
const COOL = { at: iso(-0.5, -0.62), rb: 38, rw: 25, rt: 28, H: 94 };
export const PLANT_STEAM = { x: -43, y: -108 };   // painted cooling tower mouth
export const PLANT_TOP = -PLANT_STEAM.y + 18;
export const PLANT_FIRE = [{ x: -42, y: -12 }, { x: 18, y: -24 }, { x: 4, y: -6 }];

// b: { type, size }; o: { complete, progress, color, shape, dmg, stage, hideMarker, noRocket (o foguete subiu: renderer.js
// desenha a subida) }. prog: a obra, de 0,08 a 1. Devolve false para outro tipo.
export function paintColdWarBuilding(ctx, b, o, prog) {
  if(paintColdwarSprite(ctx,b.type,{...o,progress:prog}))return true;
  if (b.type === 'launchSite') { paintLaunchSite(ctx, b.size || 3, o, prog); return true; }
  if (b.type === 'nuclearPlant') { paintNuclearPlant(ctx, b.size || 3, o, prog); return true; }
  return false;
}

const tiles = (x, y) => iso(x, y);
// O chão de concreto da obra (s tiles), com as juntas; antes de um terço da obra, a terra batida e o cordel nas estacas.
function slab(ctx, s, done, col) {
  const c = s / 2, pad = [tiles(0.06 - c, 0.06 - c), tiles(c - 0.06, 0.06 - c), tiles(c - 0.06, c - 0.06), tiles(0.06 - c, c - 0.06)];
  ctx.fillStyle = done < 0.3 ? '#8a7656' : col; poly(ctx, pad); ctx.fill();
  ctx.strokeStyle = 'rgba(70,66,56,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  if (done >= 0.3) {
    ctx.strokeStyle = 'rgba(80,78,70,0.28)'; ctx.lineWidth = 0.6;
    for (const t of [-0.75, 0, 0.75]) { const a = tiles(t, -c + 0.1), b2 = tiles(t, c - 0.1), d = tiles(-c + 0.1, t), e = tiles(c - 0.1, t); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y); ctx.stroke(); }
  } else {
    const cc = [tiles(-c + 0.2, -c + 0.2), tiles(c - 0.2, -c + 0.2), tiles(c - 0.2, c - 0.2), tiles(-c + 0.2, c - 0.2)];
    ctx.strokeStyle = 'rgba(235,225,200,0.8)'; ctx.lineWidth = 0.7; poly(ctx, cc.map((p) => ({ x: p.x, y: p.y - 5 }))); ctx.stroke();
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4;
    for (const p of cc) { ctx.beginPath(); ctx.moveTo(p.x, p.y + 1); ctx.lineTo(p.x, p.y - 6); ctx.stroke(); }
  }
}
// Uma caixa em tiles (x0..x1, y0..y1) com altura h px: as duas faces da frente e o teto.
function isoBox(ctx, x0, x1, y0, y1, h, colL, colR, top, line = 'rgba(40,40,34,0.6)') {
  const t0 = tiles(x0, y0), r0 = tiles(x1, y0), b0 = tiles(x1, y1), l0 = tiles(x0, y1), up = (p) => ({ x: p.x, y: p.y - h });
  fillPoly(ctx, [l0, b0, up(b0), up(l0)], colL, line, 0.6);
  fillPoly(ctx, [b0, r0, up(r0), up(b0)], colR, line, 0.6);
  fillPoly(ctx, [up(t0), up(r0), up(b0), up(l0)], top, line, 0.6);
  return { t0, r0, b0, l0, up };
}
// Uma torre de treliça quadrada (meia largura w tiles) de pé no tile (x, y), com h px: as pernas, os quadros e as
// diagonais; a face de trás mais fina. broken: o alto entortado.
function lattice(ctx, x, y, w, h, levels, steel, broken = false) {
  const level = (t) => { const corner = (sx, sy) => { const p = tiles(x + sx * w, y + sy * w); return { x: p.x + (broken && t > 0.7 ? (t - 0.7) * 30 : 0), y: p.y - h * t + (broken && t > 0.7 ? (t - 0.7) * 26 : 0) }; }; return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]; };
  const n = Math.max(1, levels), lv = Array.from({ length: n + 1 }, (_, j) => level(j / n)), back = 'rgba(56,40,32,0.5)';
  ctx.strokeStyle = back; ctx.lineWidth = 0.45; ctx.beginPath();
  for (let j = 0; j < n; j++) { const a = lv[j], b2 = lv[j + 1]; ctx.moveTo(a[3].x, a[3].y); ctx.lineTo(b2[0].x, b2[0].y); ctx.moveTo(a[0].x, a[0].y); ctx.lineTo(b2[1].x, b2[1].y); }
  ctx.stroke();
  for (let k = 0; k < 4; k++) { ctx.strokeStyle = k === 0 ? back : steel; ctx.lineWidth = k === 0 ? 0.8 : 1.2; ctx.beginPath(); ctx.moveTo(lv[0][k].x, lv[0][k].y); for (const l of lv) ctx.lineTo(l[k].x, l[k].y); ctx.stroke(); }
  ctx.strokeStyle = steel; ctx.lineWidth = 0.6; ctx.beginPath();
  for (let j = 0; j <= n; j++) { const l = lv[j]; ctx.moveTo(l[3].x, l[3].y); ctx.lineTo(l[2].x, l[2].y); ctx.lineTo(l[1].x, l[1].y); }
  for (let j = 0; j < n; j++) { const a = lv[j], b2 = lv[j + 1]; ctx.moveTo(a[3].x, a[3].y); ctx.lineTo(b2[2].x, b2[2].y); ctx.moveTo(a[2].x, a[2].y); ctx.lineTo(b2[1].x, b2[1].y); }
  ctx.stroke();
  return lv;
}
// O foguete de pé (base em p, px): os dois estágios brancos com as faixas pretas, a faixa do dono, a coifa e as aletas.
export function paintRocketBody(ctx, p, color, soot = 0) {
  if(paintColdwarRocket(ctx,p))return;
  const R0 = 6.2, R1 = 5.2, y0 = p.y, y1 = p.y - 42, y2 = p.y - 66, tip = p.y - ROCKET_H;
  const white = soot ? mix('#e8e6dc', '#3a3632', soot) : '#e8e6dc';
  const cyl = (ya, yb, R, col) => { const g = ctx.createLinearGradient(p.x - R, 0, p.x + R, 0); g.addColorStop(0, shade(col, 1.08)); g.addColorStop(0.45, col); g.addColorStop(1, shade(col, 0.62)); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(p.x - R, ya); ctx.lineTo(p.x - R, yb); ctx.ellipse(p.x, yb, R, R * 0.4, 0, Math.PI, 0, false); ctx.lineTo(p.x + R, ya); ctx.ellipse(p.x, ya, R, R * 0.4, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(40,38,34,0.45)'; ctx.lineWidth = 0.5; ctx.stroke(); };
  // as aletas de trás (as dos lados e a da frente)
  ctx.fillStyle = shade(white, 0.7);
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(p.x + s * R0 * 0.8, y0 - 14); ctx.lineTo(p.x + s * (R0 + 6), y0 - 2); ctx.lineTo(p.x + s * (R0 + 6), y0 + 1.5); ctx.lineTo(p.x + s * R0 * 0.8, y0 - 1); ctx.closePath(); ctx.fill(); }
  cyl(y0, y1, R0, white);
  cyl(y1, y2, R1, white);
  ctx.fillStyle = 'rgba(30,30,28,0.85)';   // as faixas pretas do estágio de baixo
  for (const [ya, yb] of [[y0 - 6, y0 - 11], [y1 + 9, y1 + 4]]) { ctx.fillRect(p.x - R0, yb, R0 * 2, ya - yb); }
  ctx.fillStyle = color || '#8a7a55'; ctx.fillRect(p.x - R1, y2 + 6, R1 * 2, 5);   // a faixa do dono
  const g = ctx.createLinearGradient(p.x - R1, 0, p.x + R1, 0); g.addColorStop(0, shade(white, 1.05)); g.addColorStop(1, shade(white, 0.62));
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(p.x - R1, y2); ctx.quadraticCurveTo(p.x - R1 * 0.7, tip + 5, p.x, tip); ctx.quadraticCurveTo(p.x + R1 * 0.7, tip + 5, p.x + R1, y2); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,38,34,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
  ctx.fillStyle = shade(white, 0.55); ctx.beginPath(); ctx.moveTo(p.x - 0.8, y0 - 13); ctx.lineTo(p.x + 0.8, y0 - 13); ctx.lineTo(p.x + 0.8, y0 + 3); ctx.lineTo(p.x - 0.8, y0 + 3); ctx.closePath(); ctx.fill();   // a aleta da frente
}

function paintLaunchSite(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const done = o.complete ? 1 : clamp(prog, 0.08, 1), dmg = o.complete ? o.dmg | 0 : 0;
  slab(ctx, s, done, '#a4a297');
  if (dmg >= 1) { ctx.fillStyle = 'rgba(30,24,18,0.32)'; ctx.beginPath(); ctx.ellipse(18, 4, 34, 12, 0, 0, Math.PI * 2); ctx.fill(); }
  if (done >= 0.3) {
    // a vala das chamas, da mesa para a direita, escura no fundo
    const tr = [tiles(0.3, -0.62), tiles(1.38, -0.62), tiles(1.38, -0.12), tiles(0.3, -0.12)];
    fillPoly(ctx, tr, '#3c3a35', 'rgba(30,28,24,0.7)', 0.6);
    fillPoly(ctx, [tr[0], tr[1], { x: tr[1].x, y: tr[1].y + 4 }, { x: tr[0].x, y: tr[0].y + 4 }], 'rgba(18,16,14,0.6)', null);
    if (o.complete) { ctx.fillStyle = 'rgba(40,34,28,0.35)'; ctx.beginPath(); ctx.ellipse(tiles(1.0, -0.37).x, tiles(1.0, -0.37).y, 22, 7, 0, 0, Math.PI * 2); ctx.fill(); }
    // o abrigo de concreto no canto da frente, à esquerda, e os tanques de combustível no da direita
    const bk = tiles(-0.95, 0.85);
    const dome = ctx.createRadialGradient(bk.x - 5, bk.y - 9, 1, bk.x, bk.y - 4, 16); dome.addColorStop(0, '#bdbbb0'); dome.addColorStop(1, '#7c7a70');
    ctx.fillStyle = dome; ctx.beginPath(); ctx.ellipse(bk.x, bk.y, 15, 7.5, 0, Math.PI, 0); ctx.ellipse(bk.x, bk.y, 15, 7.5, 0, 0, Math.PI); ctx.fill();
    ctx.beginPath(); ctx.ellipse(bk.x, bk.y, 15, 11 * Math.min(1, (done - 0.3) / 0.3 + 0.2), 0, Math.PI, 0); ctx.fill(); ctx.strokeStyle = 'rgba(50,48,42,0.6)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.fillStyle = '#2e2c28'; ctx.fillRect(bk.x + 3, bk.y - 4, 4, 3);
    if (done > 0.6) for (const [x, y] of [[1.02, -0.86], [1.12, -1.18]]) {
      const p = tiles(x, y), g = ctx.createRadialGradient(p.x - 3, p.y - 10, 1, p.x, p.y - 7, 9);
      g.addColorStop(0, '#f2f0e6'); g.addColorStop(1, '#a8a69c');
      segment(ctx, { x: p.x - 4, y: p.y }, { x: p.x - 4, y: p.y - 5 }, 0.8, '#5a5850'); segment(ctx, { x: p.x + 4, y: p.y }, { x: p.x + 4, y: p.y - 5 }, 0.8, '#5a5850');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y - 8, 7, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(60,58,50,0.5)'; ctx.lineWidth = 0.5; ctx.stroke();
    }
    // a mesa de lançamento
    const mesa = isoBox(ctx, 0.12 - 0.34, 0.12 + 0.34, -0.36 - 0.34, -0.36 + 0.34, TABLE_H * Math.min(1, (done - 0.3) / 0.2), '#8f8d82', '#6e6c63', '#a9a79c');
    if (done > 0.5) fillPoly(ctx, [mesa.up(tiles(0.0, -0.48)), mesa.up(tiles(0.24, -0.48)), mesa.up(tiles(0.24, -0.24)), mesa.up(tiles(0.0, -0.24))], '#2a2824', null);
  }
  // a torre de serviço, de treliça cor de zarcão, crescendo com a obra; dois braços até o foguete e a lança no alto
  const towerK = o.complete ? 1 : clamp((done - 0.35) / 0.55, 0, 1);
  if (towerK > 0) {
    const h = TOWER_H * towerK, steel = dmg >= 2 ? '#5a3a2c' : '#9a4a2e';
    const lv = lattice(ctx, TOWER_AT[0], TOWER_AT[1], 0.17, h, Math.max(1, Math.round(9 * towerK)), steel, dmg >= 2);
    const top = lv[lv.length - 1], cx = (top[1].x + top[3].x) / 2, cy = (top[1].y + top[3].y) / 2;
    fillPoly(ctx, top.map((p) => ({ x: p.x, y: p.y - 0.5 })), '#5b3022', 'rgba(20,16,14,0.6)', 0.4);
    if (o.complete && dmg < 2) {
      segment(ctx, { x: cx, y: cy - 2 }, { x: cx + 26, y: cy - 4 }, 1.2, steel);   // a lança do guindaste
      segment(ctx, { x: cx + 24, y: cy - 4 }, { x: cx + 24, y: cy + 8 }, 0.4, 'rgba(40,36,30,0.7)');
      segment(ctx, { x: cx, y: cy - 2 }, { x: cx - 9, y: cy - 1 }, 1.2, steel);
      ctx.fillStyle = '#4a4640'; ctx.fillRect(cx - 12, cy - 3, 4, 4);   // o contrapeso
    }
    if (!o.complete) {   // a cabrilha de quem monta a torre
      ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 3, cy - 12); ctx.lineTo(cx + 9, cy - 8); ctx.stroke();
    }
  }
  // o foguete na mesa, com os braços de serviço da torre; sem ele quando sobe (o renderizador desenha a subida)
  const base = { x: LAUNCH_ROCKET.x, y: LAUNCH_ROCKET.y };
  if (o.complete && !o.noRocket) {
    paintRocketBody(ctx, base, o.color, dmg >= 2 ? 0.35 : dmg >= 1 ? 0.12 : 0);
    if (dmg < 2) for (const hh of [38, 64]) { const t = tiles(TOWER_AT[0] + 0.17, TOWER_AT[1] + 0.17); segment(ctx, { x: t.x, y: t.y - hh }, { x: base.x - 5, y: base.y - hh + 6 }, 1.1, '#9a4a2e'); }
  } else if (o.complete) {   // a mesa vazia, queimada, e os braços recolhidos
    ctx.fillStyle = 'rgba(30,26,22,0.5)'; ctx.beginPath(); ctx.ellipse(base.x, base.y + 2, 10, 4, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (dmg >= 1) {   // as rachaduras no chão
    ctx.strokeStyle = 'rgba(30,24,16,0.7)'; ctx.lineWidth = 0.8;
    for (const [x, y] of [[-0.6, 0.4], [0.6, 0.7]]) { const p = tiles(x, y); let px = p.x, py = p.y; ctx.beginPath(); ctx.moveTo(px, py); for (let j = 0; j < 4; j++) { px += j % 2 ? 4 : -2; py += 2.4; ctx.lineTo(px, py); } ctx.stroke(); }
  }
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
}

// A torre de arrefecimento (hiperbólica): o raio em cada altura t de 0 a 1.
function coolRadius(t) {
  const tw = 0.72;
  return t < tw ? COOL.rw + (COOL.rb - COOL.rw) * ((tw - t) / tw) ** 2 : COOL.rw + (COOL.rt - COOL.rw) * ((t - tw) / (1 - tw)) ** 2;
}
function coolingTower(ctx, k, dmg, ruin = false) {
  const c = COOL.at, H = COOL.H, n = 16, top = Math.max(0.05, k);
  const left = [], right = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * top, r = coolRadius(t), y = c.y - t * H; left.push({ x: c.x - r, y }); right.push({ x: c.x + r, y }); }
  const rTop = coolRadius(top), yTop = c.y - top * H;
  const g = ctx.createLinearGradient(c.x - COOL.rb, 0, c.x + COOL.rb, 0);
  const base = dmg >= 2 ? '#8e8b82' : '#bdbbb1';
  g.addColorStop(0, shade(base, 1.1)); g.addColorStop(0.35, base); g.addColorStop(1, shade(base, 0.68));
  ctx.beginPath(); ctx.moveTo(left[0].x, left[0].y);
  for (const p of left) ctx.lineTo(p.x, p.y);
  if (ruin) { for (let i = 0; i <= 8; i++) { const x = lerp(c.x - rTop, c.x + rTop, i / 8); ctx.lineTo(x, yTop + ((i * 7) % 5) * 2.6 - 3); } }
  else ctx.ellipse(c.x, yTop, rTop, rTop * 0.42, 0, Math.PI, 0, false);
  for (const p of right.slice().reverse()) ctx.lineTo(p.x, p.y);
  ctx.ellipse(c.x, c.y, COOL.rb, COOL.rb * 0.42, 0, 0, Math.PI, false);
  ctx.closePath(); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(60,58,50,0.55)'; ctx.lineWidth = 0.7; ctx.stroke();
  // os pilares em V do pé e as juntas das formas
  ctx.strokeStyle = 'rgba(70,68,60,0.45)'; ctx.lineWidth = 0.6;
  for (let i = 0; i < 13; i++) { const a = Math.PI * (i / 12), x = c.x + Math.cos(a) * COOL.rb, y = c.y + Math.sin(a) * COOL.rb * 0.42; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (i % 2 ? 2 : -2), y - 5); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(80,78,70,0.16)';
  for (const t of [0.25, 0.5, 0.75]) if (t < top) { const r = coolRadius(t), y = c.y - t * H; ctx.beginPath(); ctx.ellipse(c.x, y, r, r * 0.42, 0, 0, Math.PI); ctx.stroke(); }
  if (!ruin) {   // a boca: a parede de dentro, escura, e a borda
    ctx.fillStyle = '#4a4842'; ctx.beginPath(); ctx.ellipse(c.x, yTop, rTop - 1.2, rTop * 0.42 - 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(150,148,138,0.55)'; ctx.beginPath(); ctx.ellipse(c.x, yTop, rTop - 1.2, rTop * 0.42 - 0.6, 0, Math.PI, 0); ctx.ellipse(c.x, yTop + 3, rTop - 4, rTop * 0.32, 0, 0, Math.PI, true); ctx.fill();
    ctx.strokeStyle = 'rgba(60,58,50,0.6)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(c.x, yTop, rTop, rTop * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (dmg >= 2) { ctx.fillStyle = 'rgba(26,22,18,0.4)'; ctx.beginPath(); ctx.ellipse(c.x + 8, yTop + 18, 9, 16, 0.2, 0, Math.PI * 2); ctx.fill(); }
  return { x: c.x, y: yTop, r: rTop };
}
// O prédio do reator: o cilindro de concreto e a cúpula; sem a cúpula na obra; partida na ruína.
function reactor(ctx, k, dmg, done) {
  const c = tiles(0.62, -0.02), R = 22, W = 30 * k, D = 17;
  const g = ctx.createLinearGradient(c.x - R, 0, c.x + R, 0);
  const base = dmg >= 2 ? '#94918a' : '#cfcdc4';
  g.addColorStop(0, shade(base, 1.06)); g.addColorStop(0.4, base); g.addColorStop(1, shade(base, 0.66));
  ctx.beginPath(); ctx.moveTo(c.x - R, c.y); ctx.lineTo(c.x - R, c.y - W); ctx.lineTo(c.x + R, c.y - W); ctx.lineTo(c.x + R, c.y); ctx.ellipse(c.x, c.y, R, R * 0.5, 0, 0, Math.PI); ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(60,58,50,0.55)'; ctx.lineWidth = 0.7; ctx.stroke();
  if (done >= 1) {
    const dg = ctx.createRadialGradient(c.x - R * 0.4, c.y - W - D * 0.8, 1, c.x, c.y - W, R * 1.2);
    dg.addColorStop(0, shade(base, 1.18)); dg.addColorStop(0.6, base); dg.addColorStop(1, shade(base, 0.62));
    ctx.beginPath(); ctx.moveTo(c.x - R, c.y - W); ctx.ellipse(c.x, c.y - W, R, D, 0, Math.PI, 0); ctx.ellipse(c.x, c.y - W, R, R * 0.5, 0, 0, Math.PI); ctx.closePath();
    ctx.fillStyle = dg; ctx.fill(); ctx.strokeStyle = 'rgba(60,58,50,0.55)'; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,88,80,0.35)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.ellipse(c.x, c.y - W, R, R * 0.5, 0, 0, Math.PI); ctx.stroke();
    if (dmg >= 2) { ctx.strokeStyle = 'rgba(30,26,20,0.75)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(c.x - 4, c.y - W - D + 2); ctx.lineTo(c.x, c.y - W - D * 0.5); ctx.lineTo(c.x - 3, c.y - W - 4); ctx.lineTo(c.x + 2, c.y - W + 6); ctx.stroke(); }
  } else {   // a parede subindo, com a borda aberta
    ctx.fillStyle = '#6f6c62'; ctx.beginPath(); ctx.ellipse(c.x, c.y - W, R, R * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = shade(base, 0.9); ctx.beginPath(); ctx.ellipse(c.x, c.y - W, R - 2.5, R * 0.5 - 1.6, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#3a3a36'; ctx.fillRect(c.x - 5, c.y + 4, 10, 6);   // a porta de carga
}

function paintNuclearPlant(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const done = o.complete ? 1 : clamp(prog, 0.08, 1), dmg = o.complete ? o.dmg | 0 : 0, owner = o.color || '#8a7a55';
  slab(ctx, s, done, '#a9a89c');
  if (dmg >= 2) { ctx.fillStyle = 'rgba(30,24,18,0.35)'; ctx.beginPath(); ctx.ellipse(6, 8, 40, 14, 0, 0, Math.PI * 2); ctx.fill(); }
  if (done < 0.3) { if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4); return; }
  const k = o.complete ? 1 : clamp((done - 0.3) / 0.7, 0.08, 1);
  // a torre de arrefecimento atrás, a chaminé fina, o pavilhão das turbinas na frente e o reator à direita
  const mouth = coolingTower(ctx, k, dmg);
  if (!o.complete) {   // o guindaste de torre junto à obra da torre
    const p = tiles(-1.2, -0.95), h = 30 + 80 * k;
    segment(ctx, p, { x: p.x, y: p.y - h }, 1.1, '#b07a2c');
    segment(ctx, { x: p.x - 6, y: p.y - h }, { x: mouth.x, y: p.y - h }, 1.0, '#b07a2c');
    segment(ctx, { x: mouth.x - 4, y: p.y - h }, { x: mouth.x - 4, y: mouth.y - 4 }, 0.4, 'rgba(40,36,30,0.7)');
  }
  const sp = tiles(0.55, -0.95), sh = 74 * k;   // a chaminé de ventilação
  { const g = ctx.createLinearGradient(sp.x - 3.2, 0, sp.x + 3.2, 0); g.addColorStop(0, '#d7d5cc'); g.addColorStop(1, '#8d8b82'); ctx.fillStyle = g; ctx.fillRect(sp.x - 3.2, sp.y - sh, 6.4, sh); ctx.strokeStyle = 'rgba(60,58,50,0.5)'; ctx.lineWidth = 0.5; ctx.strokeRect(sp.x - 3.2, sp.y - sh, 6.4, sh); if (k >= 1) { ctx.fillStyle = '#4a4844'; ctx.fillRect(sp.x - 3.4, sp.y - sh, 6.8, 5); for (const hh of [0.45, 0.75]) { ctx.fillStyle = 'rgba(70,68,60,0.7)'; ctx.fillRect(sp.x - 4.6, sp.y - sh * hh, 9.2, 1.2); } } }
  // o pavilhão das turbinas, comprido, com as janelas altas e a faixa do dono no alto da parede
  const hallH = 22 * Math.min(1, k * 1.4);
  const hb = isoBox(ctx, -1.15, 0.05, 0.32, 1.12, hallH, dmg >= 2 ? '#7c7a70' : '#b4b2a6', dmg >= 2 ? '#626057' : '#8d8b80', dmg >= 2 ? '#6a6860' : '#9d9b90');
  if (hallH >= 21.5) {
    const L = hb.l0, B = hb.b0;
    for (let i = 1; i < 8; i++) { const t = i / 8, x = lerp(L.x, B.x, t), y = lerp(L.y, B.y, t); ctx.fillStyle = 'rgba(40,52,60,0.75)'; ctx.beginPath(); ctx.moveTo(x - 1.6, y - 4 - 0.8); ctx.lineTo(x + 1.6, y - 4 + 0.8); ctx.lineTo(x + 1.6, y - 15 + 0.8); ctx.lineTo(x - 1.6, y - 15 - 0.8); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = owner; ctx.beginPath(); ctx.moveTo(L.x, L.y - hallH + 1); ctx.lineTo(B.x, B.y - hallH + 1); ctx.lineTo(B.x, B.y - hallH + 4); ctx.lineTo(L.x, L.y - hallH + 4); ctx.closePath(); ctx.fill();
    if (dmg >= 1) { ctx.strokeStyle = 'rgba(30,24,16,0.75)'; ctx.lineWidth = 0.8; let x = lerp(L.x, B.x, 0.3), y = lerp(L.y, B.y, 0.3) - hallH + 2; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 4; j++) { x += j % 2 ? 1.6 : -1.2; y += 4.5; ctx.lineTo(x, y); } ctx.stroke(); }
  }
  reactor(ctx, Math.min(1, k * 1.2), dmg, o.complete ? 1 : 0);
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
}

// A ruína: o pátio queimado, os tocos, a torre caída em pedaços e o foguete partido; na usina, a torre de arrefecimento
// partida ao meio, a cúpula desabada e o pavilhão em tocos.
export function paintColdWarRubble(ctx, type, s, o = {}) {
  if(paintColdwarSprite(ctx,type,{...o,ruin:true,noMarker:true}))return true;
  if (type !== 'launchSite' && type !== 'nuclearPlant') return false;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const c = s / 2, pad = [tiles(0.08 - c, 0.08 - c), tiles(c - 0.08, 0.08 - c), tiles(c - 0.08, c - 0.08), tiles(0.08 - c, c - 0.08)];
  ctx.fillStyle = 'rgba(70,64,54,0.55)'; poly(ctx, pad); ctx.fill();
  ctx.fillStyle = 'rgba(28,22,16,0.4)'; ctx.beginPath(); ctx.ellipse(4, 4, 56, 20, 0, 0, Math.PI * 2); ctx.fill();
  const chunks = (n, x0, y0, sx, sy, a, b) => { for (let k = 0; k < n; k++) { const p = tiles(x0 + (k % 4) * sx, y0 + Math.floor(k / 4) * sy + (k % 2) * 0.06); ctx.fillStyle = k % 3 ? a : b; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 4.5 + (k % 3), 2.4 + (k % 2), 0.35 * (k % 3), 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(40,40,34,0.5)'; ctx.lineWidth = 0.5; ctx.stroke(); } };
  if (type === 'launchSite') {
    isoBox(ctx, -0.18, 0.42, -0.66, -0.06, 4, '#6f6d64', '#5a5850', '#7f7d74');   // o toco da mesa
    // a torre deitada, da base para a frente e à direita: a treliça afinando até a ponta
    const base = tiles(TOWER_AT[0], TOWER_AT[1]), tip = tiles(0.9, 0.95), ax = tip.x - base.x, ay = tip.y - base.y, L = Math.hypot(ax, ay), px = -ay / L, py = ax / L;
    const rail = (sd, tt) => ({ x: lerp(base.x, tip.x, tt) + px * 4.5 * sd, y: lerp(base.y, tip.y, tt) + py * 4.5 * sd - lerp(5, 1.5, tt) });
    ctx.strokeStyle = 'rgba(90,40,26,0.85)'; ctx.lineWidth = 0.55; ctx.beginPath();
    for (let k = 0; k < 10; k++) { const t0 = k / 10, t1 = (k + 1) / 10, a = rail(-1, t0), b = rail(1, t1), d = rail(1, t0), e = rail(-1, t1); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y); }
    ctx.stroke();
    for (const sd of [-1, 1]) { ctx.strokeStyle = '#6a3424'; ctx.lineWidth = 1.2; ctx.beginPath(); for (let k = 0; k <= 10; k++) { const p = rail(sd, k / 10); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); } ctx.stroke(); }
    // os pedaços do foguete, brancos e queimados
    for (const [x, y, w, a] of [[0.4, 0.1, 16, 0.4], [-0.3, 0.4, 11, -0.3], [0.7, -0.3, 9, 1.2]]) { const p = tiles(x, y); ctx.save(); ctx.translate(p.x, p.y - 3); ctx.rotate(a); ctx.fillStyle = '#8e8a80'; ctx.fillRect(-w / 2, -3, w, 6); ctx.fillStyle = 'rgba(30,26,22,0.6)'; ctx.fillRect(-w / 2, 1, w, 2); ctx.restore(); }
    chunks(8, -0.9, 0.5, 0.18, 0.26, '#8a8c7e', '#6c6e62');
  } else {
    coolingTower(ctx, 0.42, 2, true);
    chunks(8, -0.2, 0.1, 0.2, 0.28, '#a3a196', '#7e7c72');
    const c2 = tiles(0.62, -0.02);   // a cúpula desabada num monte
    ctx.fillStyle = '#8f8d84'; ctx.beginPath(); ctx.ellipse(c2.x, c2.y - 4, 20, 9, 0, Math.PI, 0); ctx.ellipse(c2.x, c2.y - 4, 20, 9, 0, 0, Math.PI); ctx.fill();
    ctx.strokeStyle = 'rgba(40,38,32,0.6)'; ctx.lineWidth = 0.6; ctx.stroke();
    const stub = (p, q, col, hi) => { const pts = [p, q]; for (let k = 6; k >= 0; k--) { const t = k / 6; pts.push({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) - (1.5 + (((k * 7) % 6) / 5) * hi) }); } fillPoly(ctx, pts, col, 'rgba(36,32,26,0.7)', 0.7); };
    stub(tiles(-1.15, 1.12), tiles(0.05, 1.12), '#8f8d82', 8);
    stub(tiles(0.05, 1.12), tiles(0.05, 0.32), '#6e6c63', 6);
  }
  return true;
}

// ------------------------------------------------------------- a mina de urânio

export const COLDWAR_NODE_BOX = { uraniumMine: { x0: -38, y0: -66, x1: 38, y1: 16 } };

// O castelo do poço de aço, com a roda no alto e o cabo; a casinha do guincho; o monte de minério amarelo, que encolhe com
// o urânio tirado (o.frac, de 1 a 0), e a vagoneta nos trilhos. Devolve false para outro tipo de nó.
export function paintColdWarNode(ctx, type, o) {
  if(type==='uraniumMine'&&paintColdwarSprite(ctx,type,o))return true;
  if (type !== 'uraniumMine') return false;
  const frac = clamp(o.frac == null ? 1 : o.frac, 0, 1), v = (o.variant | 0) % 3, k = 0.4 + 0.6 * frac;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 0, 3, 26, 10, 0.2);
  ctx.fillStyle = 'rgba(150,140,80,0.45)'; ctx.beginPath(); ctx.ellipse(2, 3, 26, 9, 0, 0, Math.PI * 2); ctx.fill();   // o chão revolvido
  // a boca do poço e o castelo: duas pernas da frente, a escora de trás e as travessas
  ctx.fillStyle = '#2a2622'; ctx.beginPath(); ctx.ellipse(-8, 1, 6, 2.6, 0, 0, Math.PI * 2); ctx.fill();
  const top = { x: -8, y: -46 }, steel = '#4c5056';
  segment(ctx, { x: -4, y: -2 }, { x: 10, y: -1 }, 0.9, '#5a4a36');   // o trilho da vagoneta
  segment(ctx, { x: -4, y: 1 }, { x: 10, y: 2 }, 0.9, '#5a4a36');
  segment(ctx, { x: -2, y: -8 }, { x: 6, y: -30 }, 1.6, '#3e4247');   // a escora
  for (const [x, y] of [[-15, 3], [-1, 4]]) segment(ctx, { x, y }, top, 1.8, steel);
  ctx.strokeStyle = '#3e4247'; ctx.lineWidth = 0.8; ctx.beginPath();
  for (const t of [0.3, 0.55, 0.78]) { ctx.moveTo(lerp(-15, top.x, t), lerp(3, top.y, t)); ctx.lineTo(lerp(-1, top.x, t), lerp(4, top.y, t)); }
  ctx.moveTo(-15, 3); ctx.lineTo(lerp(-1, top.x, 0.3), lerp(4, top.y, 0.3)); ctx.moveTo(-1, 4); ctx.lineTo(lerp(-15, top.x, 0.3), lerp(3, top.y, 0.3));
  ctx.stroke();
  ctx.strokeStyle = '#2c2f33'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(top.x, top.y + 1, 4.6, 0, Math.PI * 2); ctx.stroke();   // a roda
  ctx.lineWidth = 0.5; ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; ctx.moveTo(top.x - Math.cos(a) * 4.4, top.y + 1 - Math.sin(a) * 4.4); ctx.lineTo(top.x + Math.cos(a) * 4.4, top.y + 1 + Math.sin(a) * 4.4); } ctx.stroke();
  segment(ctx, { x: top.x + 4.4, y: top.y + 1 }, { x: 18, y: -12 }, 0.4, 'rgba(30,30,28,0.8)');   // o cabo até o guincho
  segment(ctx, { x: top.x - 4.4, y: top.y + 1 }, { x: -8, y: 0 }, 0.4, 'rgba(30,30,28,0.8)');
  // a casinha do guincho, de chapa, à direita, atrás do monte
  ctx.fillStyle = '#7d8478'; ctx.fillRect(14, -16, 12, 12); ctx.fillStyle = '#5f655b'; ctx.fillRect(26, -14, 5, 10);
  ctx.fillStyle = '#4e534b'; ctx.beginPath(); ctx.moveTo(13, -16); ctx.lineTo(20, -21); ctx.lineTo(27, -16); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,26,0.6)'; ctx.lineWidth = 0.5; ctx.strokeRect(14, -16, 12, 12);
  // o monte de minério amarelo: o monte e as pedras por cima, menor com o urânio tirado
  const hx = 12 + v, hy = 6, rx = 15 * k, ry = 6 * k, h = 12 * k;
  const g = ctx.createLinearGradient(hx - rx, hy - h, hx + rx, hy);
  g.addColorStop(0, '#efe57a'); g.addColorStop(0.5, '#cdc23a'); g.addColorStop(1, '#8c8424');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(hx - rx, hy); ctx.quadraticCurveTo(hx - rx * 0.3, hy - h * 1.4, hx + rx * 0.2, hy - h); ctx.quadraticCurveTo(hx + rx * 0.8, hy - h * 0.7, hx + rx, hy); ctx.ellipse(hx, hy, rx, ry, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(80,74,20,0.6)'; ctx.lineWidth = 0.6; ctx.stroke();
  const n = 3 + Math.round(6 * frac);
  for (let i = 0; i < n; i++) { const a = i * 2.4 + v, r = (0.25 + (i % 3) * 0.22) * rx; const p = { x: hx + Math.cos(a) * r * 0.8, y: hy - h * 0.45 + Math.sin(a) * ry * 0.5 }; ctx.fillStyle = i % 3 ? '#d9cf48' : '#a69c2c'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 2.2, 1.5, a, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,250,190,0.6)'; ctx.beginPath(); ctx.ellipse(p.x - 0.6, p.y - 0.5, 0.8, 0.5, 0, 0, Math.PI * 2); ctx.fill(); }
  // a vagoneta, cheia enquanto há minério
  ctx.fillStyle = '#5a5e62'; ctx.beginPath(); ctx.moveTo(-1, -6); ctx.lineTo(9, -5); ctx.lineTo(8, 0); ctx.lineTo(0, -1); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(20,20,18,0.6)'; ctx.lineWidth = 0.5; ctx.stroke();
  if (frac > 0.1) { ctx.fillStyle = '#d4ca44'; ctx.beginPath(); ctx.ellipse(4, -6, 4.6, 1.6, 0.05, Math.PI, 0); ctx.fill(); }
  for (const x of [1.5, 6.8]) dot(ctx, { x, y: 0 }, 1.2, 1.2, '#26282a');
  ctx.restore();
  return true;
}

// ------------------------------------------------------------- os efeitos (px de tela, já com o zoom)

export const ATGM_BLAST_MS = 420, SAM_BURST_MS = 650, MISSILE_BLAST_MS = 1500, TORPEDO_BLAST_MS = 900, LAUNCH_MS = 5600;
const quad = (a, c, b, t) => ({ x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
function blast(ctx, p, t, z, k = 1) {
  const r = (4 + 12 * t) * z * k, g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
  g.addColorStop(0, `rgba(255,238,180,${(0.95 * (1 - t)).toFixed(3)})`); g.addColorStop(0.5, `rgba(240,140,50,${(0.7 * (1 - t)).toFixed(3)})`); g.addColorStop(1, 'rgba(90,60,40,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = `rgba(66,60,54,${(0.5 * (1 - t)).toFixed(3)})`;
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.4; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 0.75, p.y - t * 12 * z + Math.sin(a) * r * 0.3, (2.5 + 5 * t) * z * k, 0, Math.PI * 2); ctx.fill(); }
}
// O míssil pequeno com a chama atrás, apontado de q para p.
function missileDart(ctx, p, q, z, len, body, flameK = 1, w = 0.8) {
  const ang = Math.atan2(p.y - q.y, p.x - q.x);
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
  const g = ctx.createRadialGradient(-len * z, 0, 0, -len * z, 0, 3.2 * z * flameK);
  g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.45, 'rgba(255,176,60,0.85)'); g.addColorStop(1, 'rgba(255,120,30,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-len * z, 0, 3.2 * z * flameK, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo((1 + w) * z, 0); ctx.lineTo(0.6 * z, -w * z); ctx.lineTo(-len * z, -w * z); ctx.lineTo(-len * z, w * z); ctx.lineTo(0.6 * z, w * z); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,16,0.5)'; ctx.lineWidth = Math.max(0.4, 0.3 * z); ctx.stroke();
  ctx.restore();
}
// Quantas baforadas por trecho de rastro (comprimento em px de tela), para o rastro ficar contínuo em qualquer zoom.
const puffCount = (L, z, step, lo, hi) => clamp(Math.round(L / (step * z)), lo, hi);

// O míssil anticarro guiado por fio: sai da boca do lançador num arco baixo, com a chama pequena, a fumaça rala e o fio
// fino que fica para trás, da boca até ele; no alvo, a explosão. a: a boca; b: o alvo; age e flight em ms; z: o zoom.
export function paintAtgmShot(ctx, a, b, age, flight, z, seed = 0) {
  ctx.save();
  if (age < flight) {
    const k = age / flight, pos = (t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * 5 * z });
    ctx.strokeStyle = 'rgba(30,30,26,0.78)'; ctx.lineWidth = Math.max(0.6, 0.5 * z); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y);
    for (let j = 1; j <= 10; j++) { const t = (k * j) / 10, p = pos(t), sag = Math.sin((j / 10) * Math.PI) * 1.6 * z * (j < 10 ? 1 : 0); ctx.lineTo(p.x + Math.sin(j * 1.7 + seed) * 0.5 * z * (j < 10 ? 1 : 0), p.y + sag); }
    ctx.stroke();
    for (let j = 1; j <= 6; j++) { const t = k - j * 0.04; if (t <= 0) break; const p = pos(t); ctx.fillStyle = `rgba(206,202,192,${(0.5 * (1 - j / 7)).toFixed(3)})`; ctx.beginPath(); ctx.arc(p.x, p.y, (1.1 + j * 0.5) * z, 0, Math.PI * 2); ctx.fill(); }
    missileDart(ctx, pos(k), pos(Math.max(0, k - 0.05)), z, 4.6, '#3d4234', 1.1, 1.1);
    if (age < 110) { const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 5 * z); g.addColorStop(0, 'rgba(255,240,200,0.9)'); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(a.x, a.y, 5 * z, 0, Math.PI * 2); ctx.fill(); }
  } else if (age < flight + ATGM_BLAST_MS) blast(ctx, { x: b.x, y: b.y - 3 * z }, (age - flight) / ATGM_BLAST_MS, z, 0.8);
  ctx.restore();
}

// O míssil terra-ar: sobe depressa da bateria (ou do lançador da fragata) em curva até o avião, com o rastro grosso de
// fumaça branca que fica e se desfaz; lá em cima, o estouro claro e a nuvem cinza. Contra quem está no chão ou na água,
// a curva é baixa.
export function paintSamShot(ctx, a, b, age, flight, z, seed = 0) {
  ctx.save();
  const up = Math.max(14 * z, (a.y - b.y) * 0.6), c = { x: lerp(a.x, b.x, 0.22), y: Math.min(a.y, b.y) - up };
  const pos = (t) => quad(a, c, b, t), k = Math.min(1, age / flight), after = Math.max(0, age - flight), fade = Math.max(0, 1 - after / SAM_BURST_MS);
  const n = puffCount((Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y)) * k, z, 2.4, 8, 110);
  for (let j = 0; j < n; j++) {   // o rastro, do lançador até o míssil: as baforadas velhas maiores e mais ralas
    const t = (k * j) / n, p = pos(t), old = ((k - t) * flight + after) / (flight + SAM_BURST_MS);
    const al = 0.36 * fade * (1 - old * 0.6), r = (1.5 + old * 3.6) * z;
    if (al <= 0.01) continue;
    ctx.fillStyle = `rgba(238,238,232,${al.toFixed(3)})`; ctx.beginPath(); ctx.arc(p.x + Math.sin(j + seed) * old * 2 * z, p.y - old * 3 * z, r, 0, Math.PI * 2); ctx.fill();
  }
  if (age < flight) {
    missileDart(ctx, pos(k), pos(Math.max(0, k - 0.04)), z, 3.6, '#e6e6dc', 1);
    if (age < 100) { const g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, 6 * z); g.addColorStop(0, 'rgba(255,240,200,0.95)'); g.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(a.x, a.y, 6 * z, 0, Math.PI * 2); ctx.fill(); }
  } else if (after < SAM_BURST_MS) {
    const t = after / SAM_BURST_MS;
    if (t < 0.25) { const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 9 * z); g.addColorStop(0, 'rgba(255,248,210,1)'); g.addColorStop(0.5, 'rgba(255,170,70,0.8)'); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, 9 * z, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.3 + seed, r = (4 + 6 * t) * z * (0.85 + (i % 2) * 0.3), q = { x: b.x + Math.cos(ang) * r * 0.55, y: b.y + Math.sin(ang) * r * 0.4 - t * 4 * z };
      const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, `rgba(150,148,142,${(0.7 * (1 - t)).toFixed(3)})`); g.addColorStop(1, 'rgba(150,148,142,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = `rgba(255,214,140,${(0.9 * (1 - t)).toFixed(3)})`;
    for (let i = 0; i < 6; i++) { const ang = i * 1.05 + seed * 0.3, d = (6 + 12 * t) * z; ctx.fillRect(b.x + Math.cos(ang) * d, b.y + Math.sin(ang) * d * 0.7 + t * 6 * z, Math.max(1, 1.1 * z), Math.max(1, 1.1 * z)); }
  }
  ctx.restore();
}

// O míssil tático: sobe de pé do lançador, faz o arco alto com o rastro grosso de fumaça cinza e cai no alvo; lá, a
// explosão grande, a coluna de fumaça e o anel do estilhaço (splash: meio-eixos em px).
export function paintMissileShot(ctx, a, b, age, flight, z, seed = 0, splash = null) {
  ctx.save();
  const H = 90 * z + Math.hypot(b.x - a.x, b.y - a.y) * 0.35;
  const p0 = a, p1 = { x: a.x, y: a.y - H }, p2 = { x: b.x, y: Math.min(a.y, b.y) - H * 0.8 }, p3 = b;
  const pos = (t) => { const u = 1 - t; return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y }; };
  const k = Math.min(1, age / flight), ke = k * k * (1.6 - 0.6 * k), after = Math.max(0, age - flight), fade = Math.max(0, 1 - after / MISSILE_BLAST_MS);
  const n = puffCount((Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y) + Math.hypot(p3.x - p2.x, p3.y - p2.y)) * 0.8 * ke, z, 2.8, 10, 140);
  for (let j = 0; j < n; j++) {
    const t = (ke * j) / n, p = pos(t), old = ((ke - t) * flight + after) / (flight + MISSILE_BLAST_MS), al = 0.3 * fade * (1 - old * 0.55);
    if (al <= 0.01) continue;
    ctx.fillStyle = `rgba(200,196,188,${al.toFixed(3)})`; ctx.beginPath(); ctx.arc(p.x + Math.sin(j * 0.7 + seed) * old * 4 * z, p.y - old * 4 * z, (2.2 + old * 5.5) * z, 0, Math.PI * 2); ctx.fill();
  }
  if (age < flight) {
    missileDart(ctx, pos(ke), pos(Math.max(0, ke - 0.03)), z, 5, '#a7ac93', 1.5);
    if (age < 420) smokePuffsScreen(ctx, { x: a.x, y: a.y + 44 * z }, z, age / 420);   // a fumaça no pé do míssil, na saída
  } else if (after < MISSILE_BLAST_MS) {
    const t = after / MISSILE_BLAST_MS, q = { x: b.x, y: b.y - 6 * z };
    const r = (8 + 22 * Math.min(1, t * 2.2)) * z, g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    g.addColorStop(0, `rgba(255,244,196,${(0.95 * (1 - t)).toFixed(3)})`); g.addColorStop(0.45, `rgba(244,140,46,${(0.8 * (1 - t)).toFixed(3)})`); g.addColorStop(1, 'rgba(90,60,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 7; i++) {   // a coluna de fumaça escura que sobe e abre
      const h = t * (20 + i * 6) * z, w = (5 + i * 1.6 + t * 10) * z, x = q.x + Math.sin(i * 1.9 + seed) * 6 * z * t;
      ctx.fillStyle = `rgba(58,52,46,${(0.42 * (1 - t) * (1 - i / 9)).toFixed(3)})`; ctx.beginPath(); ctx.arc(x, q.y - h, w, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = `rgba(40,34,28,${(0.85 * (1 - t)).toFixed(3)})`;
    for (let i = 0; i < 10; i++) { const ang = i * 0.63 + seed, d = (8 + 30 * t) * z; ctx.fillRect(q.x + Math.cos(ang) * d, q.y + Math.sin(ang) * d * 0.5 - Math.sin(t * Math.PI) * 10 * z, Math.max(1, 1.4 * z), Math.max(1, 1.4 * z)); }
    if (splash) {
      const kk = Math.min(1, t * 1.6), al = (1 - t) * 0.6;
      ctx.strokeStyle = `rgba(255,214,150,${al.toFixed(3)})`; ctx.lineWidth = Math.max(1, 1.8 * z);
      ctx.beginPath(); ctx.ellipse(b.x, b.y, splash.rx * (0.4 + 0.6 * kk), splash.ry * (0.4 + 0.6 * kk), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(110,88,64,${(0.18 * (1 - t)).toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(b.x, b.y, splash.rx * (0.4 + 0.6 * kk), splash.ry * (0.4 + 0.6 * kk), 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}
function smokePuffsScreen(ctx, p, z, t) {
  for (let i = 0; i < 4; i++) { const a = i * 1.6, r = (3 + 6 * t) * z; ctx.fillStyle = `rgba(210,206,198,${(0.5 * (1 - t)).toFixed(3)})`; ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r * 1.2, p.y + Math.sin(a) * r * 0.3, r, 0, Math.PI * 2); ctx.fill(); }
}

// O torpedo: a esteira reta de bolhas sob a água, do submarino até o navio, com o torpedo escuro na ponta; no alvo, a
// coluna de água que sobe e cai e o anel de espuma.
export function paintTorpedoShot(ctx, a, b, age, flight, z, seed = 0) {
  ctx.save();
  const k = Math.min(1, age / flight), p = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) }, after = Math.max(0, age - flight);
  const fade = Math.max(0, 1 - after / TORPEDO_BLAST_MS);
  const g = ctx.createLinearGradient(a.x, a.y, p.x + 0.01, p.y + 0.01);
  g.addColorStop(0, 'rgba(236,244,248,0)'); g.addColorStop(1, `rgba(236,244,248,${(0.75 * fade).toFixed(3)})`);
  ctx.strokeStyle = g; ctx.lineWidth = Math.max(1, 1.4 * z); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke();
  const n = Math.hypot(p.x - a.x, p.y - a.y), steps = Math.floor(n / (4 * z));
  ctx.fillStyle = `rgba(250,252,252,${(0.6 * fade).toFixed(3)})`;
  for (let i = 0; i < steps; i++) { const t = (i + ((seed + i) % 3) * 0.3) / Math.max(1, steps), x = lerp(a.x, p.x, t), y = lerp(a.y, p.y, t), s = Math.sin(i * 2.1 + seed) * 1.2 * z; ctx.beginPath(); ctx.arc(x + s * 0.5, y + s * 0.4, Math.max(0.5, (0.4 + t * 0.6) * z), 0, Math.PI * 2); ctx.fill(); }
  if (age < flight) {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
    ctx.fillStyle = 'rgba(20,26,30,0.6)'; ctx.beginPath(); ctx.ellipse(0, 0, 3 * z, 0.8 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(250,252,252,0.8)'; ctx.beginPath(); ctx.arc(-3.4 * z, 0, 1 * z, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  } else if (after < TORPEDO_BLAST_MS) {
    const t = after / TORPEDO_BLAST_MS;
    for (let i = 0; i < 3; i++) {
      const tt = Math.min(1, t * 1.3 + i * 0.12), r = (6 + tt * 26) * z;
      ctx.strokeStyle = `rgba(236,244,248,${(0.6 * (1 - tt)).toFixed(3)})`; ctx.lineWidth = Math.max(1, 1.3 * z);
      ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
    }
    const hgt = Math.sin(Math.min(1, t * 1.4) * Math.PI) * 30 * z;   // a coluna de água
    for (let i = 0; i < 6; i++) {
      const dx = (i - 2.5) * 2.4 * z, hh = hgt * (0.6 + ((i * 5 + seed) % 4) * 0.13), w = (2.4 + (i % 2)) * z;
      const gr = ctx.createLinearGradient(0, b.y - hh, 0, b.y);
      gr.addColorStop(0, 'rgba(250,252,252,0)'); gr.addColorStop(0.3, `rgba(244,248,250,${(0.85 * (1 - t)).toFixed(3)})`); gr.addColorStop(1, `rgba(220,232,238,${(0.6 * (1 - t)).toFixed(3)})`);
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(b.x + dx, b.y - hh / 2, w, hh / 2 + 0.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (t < 0.2) { const gl = ctx.createRadialGradient(b.x, b.y - 3 * z, 0, b.x, b.y - 3 * z, 7 * z); gl.addColorStop(0, 'rgba(255,236,190,0.9)'); gl.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(b.x, b.y - 3 * z, 7 * z, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

// O foguete subindo da Base de lançamento: acende na mesa (a fumaça se espalha pelo chão), sobe devagar e depois cada vez
// mais depressa, com a chama longa e a coluna de fumaça da mesa até ele. base: a base do foguete na mesa (px de tela);
// Capítulo 7 (rodada 49): o lançamento que falha. O foguete sobe como no lançamento e, aos 2,2 s, vira uma bola de fogo
// que cresce e se apaga, com estilhaços que caem e uma nuvem escura que sobe devagar; o clarão chega à mesa.
export const LAUNCH_FAIL_MS = 5200;
export function paintRocketFailure(ctx, base, age, z, color, seed = 0) {
  const boom = 2200;
  if (age < boom) { paintRocketLaunch(ctx, base, age, z, color, seed); return; }
  ctx.save();
  const s = boom / 1000 - 0.8, y = base.y - (9 * s + 60 * s * s) * z, after = (age - boom) / 1000;
  const k = Math.min(1, after / 0.9), fade = Math.max(0, Math.min(1, (LAUNCH_FAIL_MS - age) / 1800)), fire = Math.max(0, 1 - after / 1.4);
  for (let i = 0; i < 10; i++) {   // a nuvem escura
    const a = i / 10 * Math.PI * 2 + seed, r = (10 + k * 22) * z, cx = base.x + Math.cos(a) * r * 0.9, cy = y - Math.sin(a) * r * 0.5 - after * 6 * z, R = (12 + k * 10) * z;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    g.addColorStop(0, `rgba(70,64,58,${(0.55 * fade).toFixed(3)})`); g.addColorStop(1, 'rgba(70,64,58,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  }
  if (fire > 0) {   // a bola de fogo e o clarão na mesa
    const fr = (8 + 34 * k) * z, g = ctx.createRadialGradient(base.x, y, 0, base.x, y, fr);
    g.addColorStop(0, `rgba(255,250,220,${fire.toFixed(3)})`); g.addColorStop(0.4, `rgba(255,170,60,${(0.9 * fire).toFixed(3)})`); g.addColorStop(1, 'rgba(200,60,20,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(base.x, y, fr, 0, Math.PI * 2); ctx.fill();
    const gl = ctx.createRadialGradient(base.x, base.y, 0, base.x, base.y, 30 * z);
    gl.addColorStop(0, `rgba(255,190,110,${(0.5 * fire).toFixed(3)})`); gl.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(base.x, base.y, 30 * z, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = `rgba(40,36,32,${fade.toFixed(3)})`;   // os estilhaços que caem
  for (let i = 0; i < 8; i++) {
    const a = (i * 2.4 + seed) % (Math.PI * 2), sp = 14 + (i % 3) * 8, dy = (-Math.abs(Math.sin(a)) * sp * after + 30 * after * after) * z;
    if (y + dy > base.y) continue;
    ctx.fillRect(base.x + Math.cos(a) * sp * after * z, y + dy, 2 * z, 2 * z);
  }
  ctx.restore();
}

// age em ms; z: o zoom; color: a cor do dono (a faixa do foguete).
export function paintRocketLaunch(ctx, base, age, z, color, seed = 0) {
  ctx.save();
  const t = age / 1000, ign = 0.8, s = Math.max(0, t - ign), lift = 9 * s + 60 * s * s;   // px no zoom 1
  const fade = Math.max(0, Math.min(1, (LAUNCH_MS - age) / 1600));
  // a fumaça do chão, que se espalha para os lados e fica
  const spread = Math.min(1, t / 2.2);
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, d = (6 + (i >> 1) * 7) * spread * z, r = (7 + (i % 3) * 3 + spread * 6) * z;
    ctx.fillStyle = `rgba(222,220,212,${(0.55 * fade * Math.min(1, t * 3)).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(base.x + side * d * 1.6, base.y + 2 * z - Math.sin(i + seed) * 2 * z, r, 0, Math.PI * 2); ctx.fill();
  }
  // a coluna de fumaça da mesa até o foguete, mais larga embaixo e levada de leve pelo vento
  const top = base.y - lift * z, colTop = Math.max(top + 8 * z, base.y - 240 * z);
  for (let i = 0; i < 24; i++) {
    const k = i / 23, y = lerp(base.y - 4 * z, colTop, k), w = (5 + (1 - k) * 7 + Math.min(4, t)) * z, drift = (1 - k) * Math.min(1, t / 3) * 10 * z;
    if (y > base.y) continue;
    const x = base.x + drift + Math.sin(i * 1.7 + seed) * 2 * z, g = ctx.createRadialGradient(x - w * 0.3, y - w * 0.3, 0, x, y, w);
    g.addColorStop(0, `rgba(240,238,232,${(0.5 * fade).toFixed(3)})`); g.addColorStop(0.65, `rgba(226,224,218,${(0.32 * fade).toFixed(3)})`); g.addColorStop(1, 'rgba(226,224,218,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, w, 0, Math.PI * 2); ctx.fill();
  }
  if (lift < 1200) {
    // a chama, longa e tremulante, e o clarão na mesa
    const fl = (18 + Math.sin(age / 40) * 3 + Math.min(14, s * 10)) * z, fy = top + 2 * z;
    const g = ctx.createLinearGradient(0, fy, 0, fy + fl);
    g.addColorStop(0, 'rgba(255,252,230,1)'); g.addColorStop(0.35, 'rgba(255,200,90,0.95)'); g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(base.x - 4 * z, fy); ctx.quadraticCurveTo(base.x, fy + fl * 1.2, base.x + 4 * z, fy); ctx.closePath(); ctx.fill();
    if (lift < 40) { const gl = ctx.createRadialGradient(base.x, base.y, 0, base.x, base.y, 22 * z); gl.addColorStop(0, `rgba(255,220,150,${(0.7 * (1 - lift / 40)).toFixed(3)})`); gl.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(base.x, base.y, 22 * z, 0, Math.PI * 2); ctx.fill(); }
    ctx.translate(base.x, top); ctx.scale(z, z);
    paintRocketBody(ctx, { x: 0, y: 0 }, color, 0);
  }
  ctx.restore();
}

// O vapor da usina ligada: baforadas brancas que saem da boca da torre de arrefecimento, sobem, abrem e vão com o vento.
// top: a boca (px de tela); z: o zoom; t: o relógio do desenho (ms); seed: a fase de cada usina.
export function paintSteamPlume(ctx, top, z, t, seed = 0) {
  ctx.save();
  for (let i = 0; i < 12; i++) {
    const ph = (t / 4200 + i / 12 + (seed % 7) * 0.11) % 1, r = (14 + ph * 30) * z;
    const x = top.x + (ph * 36 + Math.sin(ph * 5 + i) * 4) * z, y = top.y - (6 + ph * 92) * z;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    const a = 0.62 * (1 - ph) * Math.min(1, ph * 6 + 0.35);
    g.addColorStop(0, `rgba(250,250,248,${a.toFixed(3)})`); g.addColorStop(0.6, `rgba(236,238,236,${(a * 0.6).toFixed(3)})`); g.addColorStop(1, 'rgba(236,238,236,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// A boca de cada arma da era 10, em px do desenho no zoom 1, na direção da arma (dir, de 0 a 7): [x, y] a partir do pé
// da unidade (o renderizador soma a altura do voo do helicóptero, que balança).
export function coldwarMuzzle(type, dir) {
  const th = ((dir | 0) & 7) * Math.PI / 4, ct = Math.cos(th), st = Math.sin(th);
  const at = (f, r, u) => [f * ct - r * st, (f * st + r * ct) * 0.5 - u];
  if (type === 'battleTank') return at(53,0,24);
  if (type === 'samBattery') return at(15, 5.3, 30);
  if (type === 'missileLauncher') return at(-27, 0, 50);
  if (type === 'frigate') return at(FRIGATE_LAUNCHER.f * 2 + 8, 0, (FRIGATE_LAUNCHER.u + 2.4) * 2);
  if (type === 'submarine') return at(SUB_BOW * 2, 0, -1);
  if (type === 'atgm') return at(21, 0, 23);
  return null;
}

// ------------------------------------------------------------- miniaturas do painel

const thumbs = new Map();
export function coldwarThumbnail(type, color, shape) {
  const painted=paintedColdwarThumbnail(type,color,shape);if(painted)return painted;
  if (!COLDWAR_TYPES.includes(type) || type === 'atgm') return null;
  const key = type + ':' + (color || '') + ':' + (shape || '');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 288;
  const x = c.getContext('2d');x.scale(3,3);
  const o = { dir: 1, aim: 1, frame: 1, color: color || '#406e91', shape: shape || 'square', complete: true, progress: 1, hideMarker: true, noMarker: true, noTrail: true, integrity: 1, loaded: true, missile: true, frac: 1, variant: 0 };
  if (type === 'jetFighter') { x.translate(50, 52); x.scale(1.45, 1.45); paintColdAir(x, type, o); }
  else if (type === 'attackHelicopter' || type === 'transportHelicopter') { x.translate(49, 56); x.scale(1.2, 1.2); paintColdAir(x, type, o); }
  else if (type === 'frigate') { x.translate(48, 60); x.scale(0.78, 0.78); paintNavy(x, type, o); }
  else if (type === 'submarine') {   // o submarino vai quase todo sob a água: a miniatura leva a água em volta
    const w = x.createRadialGradient(48, 56, 4, 48, 56, 44); w.addColorStop(0, 'rgba(70,118,148,0.95)'); w.addColorStop(0.75, 'rgba(58,102,132,0.85)'); w.addColorStop(1, 'rgba(58,102,132,0)');
    x.fillStyle = w; x.beginPath(); x.ellipse(48, 56, 44, 26, 0, 0, Math.PI * 2); x.fill();
    x.translate(48, 56); x.scale(1.2, 1.2); paintNavy(x, type, o);
  }
  else if (type === 'launchSite') { x.translate(48, 72); x.scale(0.4, 0.4); paintColdWarBuilding(x, { type, size: 3 }, o, 1); }
  else if (type === 'nuclearPlant') { x.translate(48, 70); x.scale(0.42, 0.42); paintColdWarBuilding(x, { type, size: 3 }, o, 1); }
  else if (type === 'uraniumMine') { x.translate(48, 70); x.scale(1.15, 1.15); paintColdWarNode(x, type, o); }
  else if (type === 'satellite') paintSatellite(x, o.color);
  else { x.translate(48, 62); const k = type === 'missileLauncher' ? 0.82 : type === 'samBattery' ? 1.0 : 0.92; x.scale(k, k); paintColdVehicle(x, type, { ...o, raised: type === 'samBattery', erect: 2 }); }
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}
// O satélite (só no painel: no mapa ele não aparece): o corpo de folha dourada, as duas asas de painéis solares, a antena
// em prato e a faixa do dono.
function paintSatellite(x, color) {
  x.save(); x.translate(48, 48); x.rotate(-0.35); x.lineJoin = 'round';
  for (const s of [-1, 1]) {
    x.strokeStyle = '#6b6f73'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(s * 9, 0); x.lineTo(s * 14, 0); x.stroke();
    const g = x.createLinearGradient(0, -9, 0, 9); g.addColorStop(0, '#5a7fb0'); g.addColorStop(1, '#22406a');
    x.fillStyle = g; x.fillRect(s > 0 ? 14 : -40, -9, 26, 18); x.strokeStyle = '#c9cfd6'; x.lineWidth = 0.8; x.strokeRect(s > 0 ? 14 : -40, -9, 26, 18);
    x.beginPath(); for (let i = 1; i < 4; i++) { const xx = (s > 0 ? 14 : -40) + i * 6.5; x.moveTo(xx, -9); x.lineTo(xx, 9); } x.moveTo(s > 0 ? 14 : -40, 0); x.lineTo(s > 0 ? 40 : -14, 0); x.stroke();
  }
  const gb = x.createLinearGradient(-9, -10, 9, 10); gb.addColorStop(0, '#f2d27a'); gb.addColorStop(0.5, '#c9a040'); gb.addColorStop(1, '#8a6a22');
  x.fillStyle = gb; x.fillRect(-9, -11, 18, 22); x.strokeStyle = 'rgba(60,44,12,0.8)'; x.lineWidth = 0.8; x.strokeRect(-9, -11, 18, 22);
  x.fillStyle = color || '#406e91'; x.fillRect(-9, 4, 18, 3.5);
  x.fillStyle = '#e8e8e2'; x.beginPath(); x.ellipse(0, -16, 7, 3.4, 0, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#7c8086'; x.stroke();
  x.strokeStyle = '#5c6066'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -11); x.lineTo(0, -16); x.moveTo(0, -16); x.lineTo(0, -21); x.stroke();
  x.restore();
}


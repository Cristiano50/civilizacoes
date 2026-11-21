import {finishFace,groundFringe} from './finish.js';
import {paintQuayArt} from './quay-art.js';
import {materialFace,mooring} from './coast-materials.js';
import {paintPassengers} from './passengers.js';
import {paintFleetArt} from './fleet-art.js';
import {paintDhowArt} from './dhow-art.js';
// Arte do capítulo 4 (portos do Índico e frotas), desenhada por código: construções de madeira e
// laterita com telhados de quatro águas em níveis, casas sobre esteios, arrozais; feitorias caiadas com
// telha e ameias; prau, dhow, nau e junco em oito direções. As formas seguem as linhas gerais das fichas
// "O dhow", "A nau" e "Beypore", sem reproduzir planta ou navio algum. Os desenhos entram no cache de
// sprites uma vez por estado; nada aqui altera o jogo.

import { TW, TH, iso } from './iso.js';
import { marker, shadow, poly, line, shade } from './paint.js';

const G = (u, v, z = 0) => { const p = iso(u, v); return { x: p.x, y: p.y - z }; };

const PAL = {
  coast: {
    wall: ['#b97f52', '#9a6440', '#74482c'], top: '#c89264', wood: '#5c3d24', woodD: '#3a2616',
    plinth: ['#a08a72', '#7d6a56', '#5f5040'], roof: ['#927e4a', '#6e5d34', '#4d4023'], ridge: '#ad9a60',
    ground: '#a98f66', cloth: ['#b5573a', '#2f7c78', '#c49a35'],
  },
  feitoria: {
    wall: ['#ece5d6', '#d3c9b4', '#aa9e88'], top: '#f2ecdf', wood: '#54392a', woodD: '#34241a',
    plinth: ['#bdb4a2', '#938a78', '#716a5c'], roof: ['#c1663f', '#9c4e2f', '#743821'], ridge: '#d8875c',
    ground: '#b49c76', cloth: ['#d9d9e8', '#a33c30', '#3f5f92'],
  },
};

function earth(ctx, s, m, P) {
  const c = [iso(m - s / 2, m - s / 2), iso(s / 2 - m, m - s / 2), iso(s / 2 - m, s / 2 - m), iso(m - s / 2, s / 2 - m)];
  ctx.save();ctx.globalAlpha*=.7;ctx.fillStyle = P.ground; poly(ctx, c); ctx.fill();ctx.restore();groundFringe(ctx,c);finishFace(ctx,c,'stone');
  ctx.strokeStyle = 'rgba(70,45,22,0.25)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
}

function banner(ctx, x, y, h, color, wood = '#3f2c1a') {
  ctx.strokeStyle = wood; ctx.lineWidth = 1.2; line(ctx, x, y, x, y - h);
  ctx.fillStyle = color || '#b9b2a2';
  ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + 9, y - h + 2.5); ctx.lineTo(x, y - h + 7); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.5)'; ctx.lineWidth = 0.6; ctx.stroke();
}

function door(ctx, x, y, h, w, col = '#2a1a10') {
  ctx.fillStyle = col;
  ctx.fillRect(x - w / 2, y - h, w, h);
}

// Bloco reto entre (u0, v0) e (u1, v1), com altura h a partir de base.
function box(ctx, u0, v0, u1, v1, h, P, o = {}) {
  const z = o.base || 0, c = o.colors || P.wall;
  const l = G(u0, v1, z), b = G(u1, v1, z), r = G(u1, v0, z), t = G(u0, v0, z);
  const up = (p) => ({ x: p.x, y: p.y - h });
  const g = ctx.createLinearGradient(0, b.y - h, 0, b.y);
  g.addColorStop(0, c[0]); g.addColorStop(1, shade(c[0], 0.86));
  ctx.fillStyle = g; poly(ctx, [l, b, up(b), up(l)]); ctx.fill();
  ctx.fillStyle = c[2]; poly(ctx, [b, r, up(r), up(b)]); ctx.fill();
  ctx.fillStyle = o.top || P.top; poly(ctx, [up(t), up(r), up(b), up(l)]); ctx.fill();
  ctx.strokeStyle = 'rgba(40,25,12,0.3)'; ctx.lineWidth = 0.7; poly(ctx, [l, b, r, up(r), up(t), up(l)]); ctx.stroke();
  finishFace(ctx,[l,b,up(b),up(l)],o.colors?'plaster':'wood',true);finishFace(ctx,[b,r,up(r),up(b)],o.colors?'plaster':'wood',false);
  materialFace(ctx,[l,b,up(b),up(l)],o.colors?'stone':'wood',true);
  materialFace(ctx,[b,r,up(r),up(b)],o.colors?'stone':'wood',false);
  ctx.strokeStyle='rgba(38,25,15,.3)';ctx.lineWidth=1.6;line(ctx,l.x,l.y,b.x,b.y);line(ctx,b.x,b.y,r.x,r.y);
  line(ctx, b.x, b.y, b.x, b.y - h);
  return { l, b, r, t, up };
}

// Fileira de ameias sobre uma aresta (feitorias).
function merlons(ctx, p, q, z, n, P) {
  for (let i = 0; i <= n; i++) {
    if (i % 2) continue;
    const t = i / n, x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t - z;
    ctx.fillStyle = P.wall[0]; ctx.fillRect(x - 1.8, y - 4, 3.6, 4);
    ctx.strokeStyle = 'rgba(40,25,12,0.28)'; ctx.lineWidth = 0.5; ctx.strokeRect(x - 1.8, y - 4, 3.6, 4);
  }
}

function strokes(ctx, a, b, c, d, n, col, w = 0.6) {
  ctx.strokeStyle = col; ctx.lineWidth = w;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    line(ctx, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, d.x + (c.x - d.x) * t, d.y + (c.y - d.y) * t);
  }
}

// Telhado de quatro águas: cumeeira no meio do lado curto; as águas de trás primeiro.
function roof(ctx, u0, v0, u1, v1, z, H, P, o = {}) {
  const ov = o.over ?? 0.14, c = o.colors || P.roof;
  const U0 = u0 - ov, U1 = u1 + ov, V0 = v0 - ov, V1 = v1 + ov, du = U1 - U0, dv = V1 - V0;
  const along = du >= dv, inset = Math.min(du, dv) * 0.5 * (o.hip ?? 1);
  const l = G(U0, V1, z), f = G(U1, V1, z), r = G(U1, V0, z), t = G(U0, V0, z);
  let a, b;
  if (along) { const vm = (V0 + V1) / 2; a = G(U0 + inset, vm, z + H); b = G(U1 - inset, vm, z + H); }
  else { const um = (U0 + U1) / 2; a = G(um, V0 + inset, z + H); b = G(um, V1 - inset, z + H); }
  if (along) {
    ctx.fillStyle = c[2]; poly(ctx, [t, r, b, a]); ctx.fill();
    ctx.fillStyle = c[1]; poly(ctx, [t, l, a]); ctx.fill();
    ctx.fillStyle = c[0]; poly(ctx, [l, f, b, a]); ctx.fill();
    ctx.fillStyle = c[1]; poly(ctx, [f, r, b]); ctx.fill();
    strokes(ctx, l, f, b, a, Math.round(du * 9), 'rgba(35,25,10,0.35)');
  } else {
    ctx.fillStyle = c[2]; poly(ctx, [t, l, b, a]); ctx.fill();
    ctx.fillStyle = c[1]; poly(ctx, [t, r, a]); ctx.fill();
    ctx.fillStyle = c[0]; poly(ctx, [l, f, b]); ctx.fill();
    ctx.fillStyle = c[1]; poly(ctx, [f, r, a, b]); ctx.fill();
    strokes(ctx, f, r, a, b, Math.round(dv * 9), 'rgba(35,25,10,0.35)');
  }
  finishFace(ctx,along?[l,f,b,a]:[l,f,b],'roof',true);finishFace(ctx,along?[f,r,b]:[f,r,a,b],'roof',false);
  materialFace(ctx,along?[l,f,b,a]:[l,f,b],'roof',true);
  materialFace(ctx,along?[f,r,b]:[f,r,a,b],'roof',false);
  ctx.strokeStyle = o.ridge || P.ridge; ctx.lineWidth = 1.1; line(ctx, a.x, a.y, b.x, b.y);
  ctx.strokeStyle = 'rgba(30,20,10,0.35)'; ctx.lineWidth = 0.6; poly(ctx, [l, f, r, b, a]); ctx.stroke();
}

// Esteios sob uma casa de madeira (os da frente; os de trás ficam na sombra).
function stilts(ctx, u0, v0, u1, v1, z, P) {
  ctx.strokeStyle = P.woodD; ctx.lineWidth = 1.6;
  for (const [u, v] of [[u0, v1], [(u0 + u1) / 2, v1], [u1, v1], [u1, (v0 + v1) / 2], [u1, v0]]) { const p = G(u, v); line(ctx, p.x, p.y, p.x, p.y - z); }
}

function sacks(ctx, x, y) {
  for (const [a, b, c] of [[-4, 0, '#c9b184'], [3, 0, '#b89c6c'], [0, -3.5, '#d3bd92']]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + a, y + b, 3.6, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(58,38,22,0.4)'; ctx.lineWidth = 0.5; ctx.stroke();
  }
}

function jar(ctx, x, y, k = 1, col = '#8a5433') {
  ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(x, y - 4 * k, 3.4 * k, 4.4 * k, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,20,10,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
  ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.ellipse(x, y - 8 * k, 1.6 * k, 0.8 * k, 0, 0, Math.PI * 2); ctx.fill();
}

// Sala com paredes e telhado; quem é da feitoria troca o madeirame à vista por parede caiada.
function hall(ctx, u0, v0, u1, v1, h, H, P, o = {}) {
  const k = box(ctx, u0, v0, u1, v1, h, P, o);
  if (P === PAL.coast && !o.plain) {   // tabuado e esteios da fachada
    ctx.strokeStyle = 'rgba(45,28,14,0.55)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const t = i / 4, x = k.l.x + (k.b.x - k.l.x) * t, y = k.l.y + (k.b.y - k.l.y) * t;
      line(ctx, x, y, x, y - h);
      const x2 = k.b.x + (k.r.x - k.b.x) * t, y2 = k.b.y + (k.r.y - k.b.y) * t;
      line(ctx, x2, y2, x2, y2 - h);
    }
  }
  roof(ctx, u0, v0, u1, v1, (o.base || 0) + h, H, P, o);
  return k;
}

const PAINT = {
  center(ctx, s, o, P) {
    earth(ctx, s, 0.05, P);
    box(ctx, -1.3, -1.3, 1.3, 1.3, 3, P, { colors: P.plinth, top: shade(P.plinth[0], 1.08) });
    if (P === PAL.feitoria) {
      const k = box(ctx, -1.0, -1.0, 0.7, 0.9, 16, P, { base: 3 });
      door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 10, 6);
      roof(ctx, -1.0, -1.0, 0.7, 0.9, 19, 10, P);
      const t = box(ctx, 0.7, -1.1, 1.3, -0.3, 34, P, { base: 3 });
      merlons(ctx, t.l, t.b, 34 + 3 - 3 + 0, 6, P); merlons(ctx, t.b, t.r, 34 + 3 - 3 + 0, 6, P);
      banner(ctx, G(1, -0.7).x, G(1, -0.7).y - 37, 16, o.color);
      return;
    }
    const k = hall(ctx, -1, -1, 1, 1, 14, 12, P, { base: 3, over: 0.26 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 10, 6);
    hall(ctx, -0.55, -0.55, 0.55, 0.55, 8, 11, P, { base: 25, over: 0.22, plain: true });
    banner(ctx, G(-0.9, -0.9).x, G(-0.9, -0.9).y - 26, 20, o.color);
  },
  house(ctx, s, o, P) {
    earth(ctx, s, 0.14, P);
    if (P === PAL.feitoria) {
      const k = hall(ctx, -0.55, -0.5, 0.55, 0.5, 11, 8, P);
      door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 7, 4.5);
      return;
    }
    stilts(ctx, -0.55, -0.5, 0.55, 0.5, 7, P);
    const k = hall(ctx, -0.55, -0.5, 0.55, 0.5, 8, 11, P, { base: 7, over: 0.2 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 6, 4.5);
  },
  granary(ctx, s, o, P) {
    earth(ctx, s, 0.12, P);
    stilts(ctx, -0.6, -0.55, 0.6, 0.55, 8, P);
    hall(ctx, -0.6, -0.55, 0.6, 0.55, 10, 13, P, { base: 8, over: 0.2 });
    sacks(ctx, G(0.75, 0.6).x, G(0.75, 0.6).y);
  },
  storehouse(ctx, s, o, P) {
    earth(ctx, s, 0.1, P);
    const k = hall(ctx, -0.8, -0.55, 0.8, 0.45, 11, 9, P);
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 7);
    for (const [u, v] of [[0.72, 0.72], [0.45, 0.8], [0.16, 0.85]]) { const p = G(u, v); jar(ctx, p.x, p.y + 1, 0.9); }
  },
  farm(ctx, s, o, P) {
    const dry = (o.salt || 0) * 0.5;
    const cells = 3, m = 0.06, half = s / 2 - m, w = (2 * half) / cells;
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const u0 = -half + i * w, v0 = -half + j * w, u1 = u0 + w, v1 = v0 + w;
      const c = [G(u0 + 0.03, v0 + 0.03), G(u1 - 0.03, v0 + 0.03), G(u1 - 0.03, v1 - 0.03), G(u0 + 0.03, v1 - 0.03)];
      ctx.fillStyle = (i + j) % 2 ? shade('#5f8f6e', 1 - dry) : shade('#6d9a72', 1 - dry); poly(ctx, c); ctx.fill();
      ctx.strokeStyle = '#7a6238'; ctx.lineWidth = 1.5; poly(ctx, c); ctx.stroke();
      if (!o.complete) continue;
      ctx.strokeStyle = 'rgba(190,220,120,0.95)'; ctx.lineWidth = 0.9;
      for (let a = 1; a < 5; a++) for (let b = 1; b < 5; b++) {
        const p = G(u0 + (w * a) / 5, v0 + (w * b) / 5);
        line(ctx, p.x, p.y, p.x, p.y - 3.5);
      }
    }
  },
  tablethouse(ctx, s, o, P) {
    earth(ctx, s, 0.12, P);
    const k = hall(ctx, -0.65, -0.6, 0.65, 0.3, 11, 9, P);
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5);
    // alpendre com rolos e arcas
    ctx.strokeStyle = P.woodD; ctx.lineWidth = 1.4;
    for (const [u, v] of [[-0.6, 0.75], [0.6, 0.75]]) { const p = G(u, v); line(ctx, p.x, p.y, p.x, p.y - 10); }
    roof(ctx, -0.65, 0.3, 0.65, 0.78, 10, 3, P, { over: 0.04, hip: 0.2 });
    const c = G(0.1, 0.6); ctx.fillStyle = P.wood; ctx.fillRect(c.x - 6, c.y - 5, 12, 5);
  },
  barracks(ctx, s, o, P) {
    earth(ctx, s, 0.06, P);
    box(ctx, -1.35, -1.4, 1.35, -1.2, 7, P, {});
    box(ctx, -1.4, -1.2, -1.2, 1.25, 7, P, {});
    if (P === PAL.feitoria) { const a = G(-1.4, -1.4), b = G(1.35, -1.4), c = G(-1.4, 1.25); merlons(ctx, a, b, 7, 16, P); merlons(ctx, a, c, 7, 16, P); }
    const k = hall(ctx, -0.95, -0.95, 0.75, -0.15, 12, 10, P);
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 9, 6);
    const r0 = G(-0.8, 0.65), r1 = G(0.55, 0.8);
    ctx.strokeStyle = P.wood; ctx.lineWidth = 1.7; line(ctx, r0.x, r0.y - 7, r1.x, r1.y - 7);
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1;
    for (let i = 0; i < 7; i++) { const t = i / 6, x = r0.x + (r1.x - r0.x) * t, y = r0.y + (r1.y - r0.y) * t; line(ctx, x, y, x + 1, y - 17); }
    box(ctx, 1.2, -1.2, 1.4, 1.25, 7, P, {});
    banner(ctx, G(-1.3, -1.3).x, G(-1.3, -1.3).y - 7, 18, o.color);
  },
  market(ctx, s, o, P) {
    earth(ctx, s, 0.08, P);
    const stall = (u, v, cloth) => {
      const a = G(u - 0.42, v + 0.32), b = G(u + 0.42, v + 0.32), c = G(u + 0.42, v - 0.32), d = G(u - 0.42, v - 0.32);
      ctx.strokeStyle = P.woodD; ctx.lineWidth = 1.2;
      for (const p of [a, b, c]) line(ctx, p.x, p.y, p.x, p.y - 11);
      ctx.fillStyle = cloth; poly(ctx, [{ x: a.x, y: a.y - 11 }, { x: b.x, y: b.y - 11 }, { x: c.x, y: c.y - 13 }, { x: d.x, y: d.y - 13 }]); ctx.fill();
      ctx.strokeStyle = 'rgba(30,20,10,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
      // Costuras e borda dobrada seguem a perspectiva da lona.
      const top=[{x:a.x,y:a.y-11},{x:b.x,y:b.y-11},{x:c.x,y:c.y-13},{x:d.x,y:d.y-13}];materialFace(ctx,top,'wood',true);
      ctx.strokeStyle='rgba(244,223,177,.5)';ctx.lineWidth=1;line(ctx,a.x,a.y-10,b.x,b.y-10);
      ctx.fillStyle='#5c4129';ctx.beginPath();ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,8,3,0,0,Math.PI*2);ctx.fill();
      sacks(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2 - 2);
    };
    stall(-0.45, -0.5, P.cloth[0]); stall(0.5, -0.45, P.cloth[1]); stall(-0.45, 0.45, P.cloth[2]); stall(0.5, 0.5, P.cloth[0]);
    const p = G(0.05, 0.02); jar(ctx, p.x, p.y + 1, 1.05, '#7e4a2b');
  },
  quay(ctx, s, o, P) {
    // Tábuas da carreira, uma pilha de teca e um casco ainda nas costelas.
    const pl = '#8f7048';
    for (let i = 0; i < 11; i++) {
      const u0 = -0.95 + i * 0.18, a = G(u0, -0.9), b = G(u0, 0.9), c = G(u0 + 0.15, 0.9), d = G(u0 + 0.15, -0.9);
      ctx.fillStyle = i % 2 ? pl : shade(pl, 0.9); poly(ctx, [a, b, c, d]); ctx.fill();materialFace(ctx,[a,b,c,d],'wood',true);
      ctx.strokeStyle = 'rgba(40,25,12,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
    }
    for(const [u,v] of [[-.85,.85],[.8,.85],[.85,-.7]]){const p=G(u,v);mooring(ctx,p.x,p.y);}
    const m = (u, v) => G(u, v);
    const q0 = m(-0.1, -0.1);
    // costelas do casco
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.6;
    for (let i = -3; i <= 3; i++) {
      const t = i / 3, x = q0.x + t * 19, y = q0.y + t * 9.5, r = 9 * (1 - t * t * 0.45);
      ctx.beginPath(); ctx.moveTo(x - r * 0.6, y - 2 - r * 0.35); ctx.quadraticCurveTo(x, y + 5, x + r * 0.6, y - 2 + r * 0.35); ctx.stroke();
    }
    ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 2.4; line(ctx, q0.x - 21, q0.y - 13, q0.x + 21, q0.y + 11);
    const t0 = m(0.65, 0.65); box(ctx, 0.35, 0.45, 0.85, 0.7, 5, P, { colors: ['#8a6a44', '#6d5234', '#4f3a24'], top: '#a4845b' });
    jar(ctx, t0.x - 18, t0.y - 3, 0.9);
    banner(ctx, m(-0.85, -0.8).x, m(-0.85, -0.8).y, 24, o.color);
  },
  workshop(ctx, s, o, P) {
    earth(ctx, s, 0.12, P);
    const p = G(-0.25, -0.2);
    ctx.strokeStyle = P.wood; ctx.lineWidth = 1.7;
    for (const [u, v] of [[-0.85, -0.75], [0.35, -0.75], [-0.85, 0.35], [0.35, 0.35]]) { const q = G(u, v); line(ctx, q.x, q.y, q.x, q.y - 13); }
    roof(ctx, -0.85, -0.75, 0.35, 0.35, 13, 9, P);
    const f = G(0.62, 0.32);
    shadow(ctx, f.x + 1, f.y + 1, 7, 3, 0.2);
    ctx.fillStyle = P.plinth[1]; ctx.beginPath(); ctx.moveTo(f.x - 6.5, f.y); ctx.bezierCurveTo(f.x - 7.5, f.y - 12, f.x - 3, f.y - 19, f.x - 2, f.y - 23); ctx.lineTo(f.x + 2, f.y - 23); ctx.bezierCurveTo(f.x + 3, f.y - 19, f.x + 7.5, f.y - 12, f.x + 6.5, f.y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,10,0.4)'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.fillStyle = '#e07b2f'; ctx.beginPath(); ctx.arc(f.x - 2, f.y - 3, 2.1, 0, Math.PI * 2); ctx.fill();
    jar(ctx, p.x + 14, p.y + 12, 0.8, '#6d6256');
    void p;
  },
  shrine(ctx, s, o, P) {
    earth(ctx, s, 0.1, P);
    box(ctx, -0.85, -0.85, 0.85, 0.85, 3, P, { colors: P.plinth, top: shade(P.plinth[0], 1.08) });
    const k = hall(ctx, -0.65, -0.65, 0.65, 0.65, 10, 9, P, { base: 3, over: 0.22 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5);
    hall(ctx, -0.35, -0.35, 0.35, 0.35, 5, 9, P, { base: 22, over: 0.18, plain: true });
    const top = G(0, 0, 36); ctx.fillStyle = '#c9a23a'; ctx.beginPath(); ctx.arc(top.x, top.y, 1.8, 0, Math.PI * 2); ctx.fill();
  },
  city(ctx, s, o, P) {
    earth(ctx, s, 0.03, P);
    const h = 11, E = s / 2 - 0.2;
    const seg = (u0, v0, u1, v1) => box(ctx, u0, v0, u1, v1, h, P, {});
    seg(-E, -E, E, -E + 0.26); seg(-E, -E + 0.26, -E + 0.26, E);
    // pátio: casas entre os muros
    hall(ctx, -0.95, -0.95, -0.15, -0.25, 11, 9, P);
    hall(ctx, 0.15, -1.0, 1.05, -0.4, 10, 8, P);
    hall(ctx, -1.05, 0.2, -0.3, 0.95, 10, 9, P);
    const k = hall(ctx, -0.2, -0.1, 0.8, 0.8, 14, 12, P, { over: 0.2 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5.5);
    seg(E - 0.26, -E + 0.26, E, E); seg(-E + 0.26, E - 0.26, E - 0.26, E);
    if (P === PAL.feitoria) { const t = G(-E, -E), a = G(E, -E), b = G(-E, E); merlons(ctx, t, a, h, 22, P); merlons(ctx, t, b, h, 22, P); }
    banner(ctx, G(-E + 0.1, -E + 0.1).x, G(-E + 0.1, -E + 0.1).y - h, 20, o.color);
  },
};

export function paintCoast(ctx, b, o, prog) {
  const fn = PAINT[b.type];
  if (!fn) return false;
  const P = PAL[o.arch] || PAL.coast;
  if(b.type==='quay'&&paintQuayArt(ctx,o))return true;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 3, b.size * TH * 0.3, b.size * TW * 0.34, b.size * TH * 0.17, 0.12);
  if (o.complete || b.type === 'farm') { fn(ctx, b.size, o, P); return true; }
  earth(ctx, b.size, 0.08, P);
  const H = b.size * TH + 62;
  ctx.save();
  ctx.beginPath(); ctx.rect(-400, b.size * TH * 0.6 - H * prog, 800, H * prog + 200); ctx.clip();
  fn(ctx, b.size, o, P);
  ctx.restore();
  return true;
}

export { marker };

// ---------------------------------------------------------------- navios

const HULL = {
  prau: { L: 17, B: 3.6, fb: 3.4, sheer: 4, c: ['#7a5a38', '#533a22'], deck: '#a18158' },
  dhow: { L: 22, B: 6, fb: 5, sheer: 6, c: ['#8b6a43', '#5c4226'], deck: '#b4966c' },
  nau: { L: 27, B: 8.6, fb: 9, sheer: 6, c: ['#6f4a2b', '#442b18'], deck: '#a07e54' },
  junk: { L: 31, B: 10.5, fb: 9.5, sheer: 5, c: ['#7a3f2a', '#4a2418'], deck: '#ab8c60' },
};

const DIR = [...Array(8).keys()].map((d) => {
  const a = d * Math.PI / 4;
  return { hx: Math.cos(a), hy: Math.sin(a) * 0.55, px: -Math.sin(a), py: Math.cos(a) * 0.55 };
});
// (a, b, z) no navio: a para a proa, b para o través, z para cima.
const S = (d, a, b, z = 0) => ({ x: a * DIR[d].hx + b * DIR[d].px, y: a * DIR[d].hy + b * DIR[d].py - z });
const outline = (L, B) => [[L, 0], [L * 0.74, B * 0.58], [L * 0.36, B], [-L * 0.38, B], [-L * 0.78, B * 0.82], [-L, B * 0.46], [-L, -B * 0.46], [-L * 0.78, -B * 0.82], [-L * 0.38, -B], [L * 0.36, -B], [L * 0.74, -B * 0.58]];

function hull(ctx, d, h) {
  const out = outline(h.L, h.B), n = out.length;
  const z1 = (a) => h.fb + h.sheer * (a / h.L) * (a / h.L);
  const base = out.map(([a, b]) => S(d, a, b, 0)), top = out.map(([a, b]) => S(d, a, b, z1(a)));
  ctx.fillStyle = 'rgba(8,30,44,0.28)'; poly(ctx, base.map((p) => ({ x: p.x + 2.5, y: p.y + 3 }))); ctx.fill();
  const faces = base.map((p, i) => ({ i, j: (i + 1) % n, y: (p.y + base[(i + 1) % n].y) / 2 })).sort((p, q) => p.y - q.y);
  for (const f of faces) {
    const lit = base[f.j].x - base[f.i].x < 0;
    ctx.fillStyle = lit ? h.c[0] : h.c[1];
    poly(ctx, [base[f.i], base[f.j], top[f.j], top[f.i]]); ctx.fill();
    ctx.strokeStyle = 'rgba(25,15,8,0.35)'; ctx.lineWidth = 0.5; line(ctx, top[f.i].x, top[f.i].y, top[f.j].x, top[f.j].y);
  }
  // linhas das tábuas no costado
  ctx.strokeStyle = 'rgba(20,12,6,0.28)'; ctx.lineWidth = 0.5;
  for (const k of [0.33, 0.66]) {
    ctx.beginPath();
    let open = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (base[j].y + base[i].y < 0) { open = false; continue; }
      const p = { x: base[i].x, y: base[i].y + (top[i].y - base[i].y) * k }, q = { x: base[j].x, y: base[j].y + (top[j].y - base[j].y) * k };
      if (!open) { ctx.moveTo(p.x, p.y); open = true; }
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  }
  ctx.fillStyle = h.deck; poly(ctx, top); ctx.fill();
  ctx.strokeStyle = 'rgba(45,28,14,0.5)'; ctx.lineWidth = 0.9; poly(ctx, top); ctx.stroke();
  return z1;
}

function castle(ctx, d, a0, a1, bw, z0, h, c, top) {
  const pts = [[a1, -bw], [a1, bw], [a0, bw], [a0, -bw]];
  const low = pts.map(([a, b]) => S(d, a, b, z0)), up = pts.map(([a, b]) => S(d, a, b, z0 + h));
  const faces = [0, 1, 2, 3].map((i) => ({ i, j: (i + 1) % 4, y: (low[i].y + low[(i + 1) % 4].y) / 2 })).sort((p, q) => p.y - q.y);
  for (const f of faces) {
    const lit = low[f.j].x - low[f.i].x < 0;
    ctx.fillStyle = lit ? c[0] : c[1];
    poly(ctx, [low[f.i], low[f.j], up[f.j], up[f.i]]); ctx.fill();
  }
  ctx.fillStyle = top; poly(ctx, up); ctx.fill();
  ctx.strokeStyle = 'rgba(25,15,8,0.45)'; ctx.lineWidth = 0.6; poly(ctx, up); ctx.stroke();
}

function mast(ctx, d, a, z0, z1, w = 1.6) {
  const p = S(d, a, 0, z0), q = S(d, a, 0, z1);
  ctx.strokeStyle = '#3f2c1a'; ctx.lineWidth = w; line(ctx, p.x, p.y, q.x, q.y);
  return q;
}

function pennant(ctx, q, d, color) {
  if (!color) return;
  const dx = -DIR[d].hx >= 0 ? 1 : -1;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + dx * 11, q.y + 2.2); ctx.lineTo(q.x, q.y + 5); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.55)'; ctx.lineWidth = 0.5; ctx.stroke();
}

function fillSail(ctx, a, b, c, d2, col) {
  const g = ctx.createLinearGradient(0, Math.min(a.y, b.y), 0, Math.max(c.y, d2.y));
  g.addColorStop(0, shade(col, 1.05)); g.addColorStop(1, shade(col, 0.82));
  ctx.fillStyle = g;
}

// Vela redonda da nau: amurada para não ficar de perfil em nenhum rumo.
function squareSail(ctx, d, a, z0, z1, w, col, cross) {
  const c = (b, z) => S(d, a + b * 0.42, b, z);
  const tl = c(-w, z1), tr = c(w, z1), br = c(w, z0), bl = c(-w, z0), belly = S(d, a + 4, 0, (z0 + z1) / 2);
  fillSail(ctx, tl, tr, br, bl, col);
  ctx.beginPath(); ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y);
  ctx.quadraticCurveTo(belly.x + (tr.x - tl.x) * 0.5, (tr.y + br.y) / 2, br.x, br.y);
  ctx.quadraticCurveTo(belly.x, belly.y + (br.y + bl.y) / 2 - belly.y + 3, bl.x, bl.y);
  ctx.quadraticCurveTo(belly.x - (tr.x - tl.x) * 0.5, (tl.y + bl.y) / 2, tl.x, tl.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,14,0.45)'; ctx.lineWidth = 0.6; ctx.stroke();
  if (cross) {
    const m = c(0, (z0 + z1) / 2), kx = (tr.x - tl.x) * 0.2, ky = (tr.y - tl.y) * 0.2, h = (z1 - z0) * 0.3;
    ctx.strokeStyle = '#a32a22'; ctx.lineWidth = 2.6;
    line(ctx, m.x - kx, m.y - ky, m.x + kx, m.y + ky);
    line(ctx, m.x, m.y - h, m.x, m.y + h);
  }
}

// Vela triangular do dhow e da prau.
function lateen(ctx, d, a, z0, z1, w, col) {
  const tack = S(d, a + w, w * 0.35, z0), peak = S(d, a - w * 0.6, -w * 0.3, z1), clew = S(d, a - w * 0.7, w * 0.8, z0 + 1);
  fillSail(ctx, peak, peak, tack, clew, col);
  ctx.beginPath(); ctx.moveTo(tack.x, tack.y); ctx.quadraticCurveTo((tack.x + peak.x) / 2, (tack.y + peak.y) / 2, peak.x, peak.y);
  ctx.quadraticCurveTo((peak.x + clew.x) / 2 + 3, (peak.y + clew.y) / 2, clew.x, clew.y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,28,14,0.45)'; ctx.lineWidth = 0.6; ctx.stroke();
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.2; line(ctx, tack.x, tack.y, peak.x, peak.y);
}

// Vela de esteiras do junco.
function battened(ctx, d, a, z0, z1, w, col) {
  const c = (b, z) => S(d, a + b * 0.42, b, z);
  const tl = c(-w, z1), tr = c(w * 0.9, z1 - 2), br = c(w, z0), bl = c(-w, z0);
  fillSail(ctx, tl, tr, br, bl, col);
  poly(ctx, [tl, tr, br, bl]); ctx.fill();
  ctx.strokeStyle = 'rgba(30,18,8,0.55)'; ctx.lineWidth = 0.7; poly(ctx, [tl, tr, br, bl]); ctx.stroke();
  for (let i = 1; i < 6; i++) { const t = i / 6; line(ctx, tl.x + (bl.x - tl.x) * t, tl.y + (bl.y - tl.y) * t, tr.x + (br.x - tr.x) * t, tr.y + (br.y - tr.y) * t); }
}

const CARGO = { pepper: '#3c5a2c', gold: '#d4b13a', copper: '#c8793a', food: '#c9b184', wood: '#8a6a44' };

const DECK_Z = { prau: 7, dhow: 11, nau: 18, junk: 17 };   // altura do convés nas folhas pintadas
// Gente a bordo: uma figura pequena por pessoa, em duas fileiras ao longo do convés.
function deckTroops(ctx, d, h, z, o) {
  const n = o.troops | 0;
  for (let i = 0; i < n; i++) {
    const a = h.L * 0.42 - ((i + 0.5) * h.L * 0.95) / n, p = S(d, a, (i % 2 ? 1 : -1) * h.B * 0.35, z(a));
    ctx.fillStyle = o.color || '#d9d2c2'; ctx.fillRect(p.x - 1.4, p.y - 3.6, 2.8, 3.8);
    ctx.fillStyle = '#5a3a26'; ctx.beginPath(); ctx.arc(p.x, p.y - 4.8, 1.5, 0, Math.PI * 2); ctx.fill();
  }
}

const SHIPS = {
  prau(ctx, d, o) {
    const h = HULL.prau, z = hull(ctx, d, h);
    // remos e remadores
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1;
    for (const a of [9, 2, -5, -12]) for (const b of [1, -1]) { const p = S(d, a, b * h.B, z(a)), q = S(d, a - 2, b * (h.B + 6), 0); line(ctx, p.x, p.y, q.x, q.y); }
    for (const a of [8, 1, -6, -13]) { const p = S(d, a, 0, z(a) + 3); ctx.fillStyle = '#5a3a26'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2); ctx.fill(); }
    deckTroops(ctx, d, h, z, o);
    const q = mast(ctx, d, 3, z(3), 30);
    lateen(ctx, d, 3, z(3) + 6, 30, 12, o.color ? shade(o.color, 0.9) : '#c9a86a');
    pennant(ctx, q, d, o.color);
  },
  dhow(ctx, d, o) {
    const h = HULL.dhow, z = hull(ctx, d, h);
    castle(ctx, d, -h.L * 0.98, -h.L * 0.55, h.B * 0.55, z(-h.L * 0.7), 4, h.c, h.deck);
    if (o.cargo) for (const a of [9, 3, -3]) { const p = S(d, a, 0, z(a) + 1.5); ctx.fillStyle = CARGO[o.cargo] || '#c9b184'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 3.6, 2.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(30,20,10,0.45)'; ctx.lineWidth = 0.5; ctx.stroke(); }
    deckTroops(ctx, d, h, z, o);
    const q = mast(ctx, d, 4, z(4), 44, 2);
    lateen(ctx, d, 4, z(4) + 7, 44, 18, '#e4d7b6');
    pennant(ctx, q, d, o.color);
  },
  nau(ctx, d, o) {
    const h = HULL.nau, z = hull(ctx, d, h);
    castle(ctx, d, h.L * 0.44, h.L * 0.92, h.B * 0.56, z(h.L * 0.6), 7, h.c, h.deck);
    castle(ctx, d, -h.L * 0.98, -h.L * 0.46, h.B * 0.76, z(-h.L * 0.7), 9, h.c, h.deck);
    // bocas das bombardas no costado que dá para a tela
    ctx.fillStyle = '#17110c';
    for (const a of [-12, -5, 2, 9]) for (const b of [1, -1]) { if (S(d, a, b * h.B).y < 0) continue; const p = S(d, a, b * h.B, z(a) * 0.55); ctx.beginPath(); ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2); ctx.fill(); }
    deckTroops(ctx, d, h, z, o);
    const masts = [[12, 58, 13, 'sq'], [-2, 74, 18, 'sq'], [-17, 56, 10, 'lat']].sort((p, q) => S(d, p[0], 0).y - S(d, q[0], 0).y);
    for (const [a, top, w, kind] of masts) {
      const q = mast(ctx, d, a, z(a), top, 2.2);
      if (kind === 'sq') { squareSail(ctx, d, a, z(a) + 22, top - 22, w * 0.8, '#e6dec9', o.cross); squareSail(ctx, d, a, z(a) + 8, z(a) + 21, w, '#ddd3bb', o.cross); }
      else lateen(ctx, d, a, z(a) + 8, top, w, '#dfd5bd');
      if (a === -2) pennant(ctx, q, d, o.color);
    }
  },
  junk(ctx, d, o) {
    const h = HULL.junk, z = hull(ctx, d, h);
    castle(ctx, d, -h.L * 0.98, -h.L * 0.52, h.B * 0.86, z(-h.L * 0.7), 8, h.c, h.deck);
    const masts = [[20, 56, 11], [6, 74, 16], [-8, 66, 14], [-22, 54, 9]].sort((p, q) => S(d, p[0], 0).y - S(d, q[0], 0).y);
    for (const [a, top, w] of masts) {
      const q = mast(ctx, d, a, z(a), top, 2.3);
      battened(ctx, d, a, z(a) + 9, top - 2, w, '#a2553a');
      if (a === 6) pennant(ctx, q, d, o.color);
    }
  },
};

export const SHIP_BOX = { x0: -68, y0: -92, x1: 68, y1: 26 };
export function shipKey(o) { return `ship:${o.kind}:${['dhow','prau','nau','junk'].includes(o.kind)?(o.frame||0)+':'+(o.damage||0)+':'+(o.attack||0)+':'+(o.repairing?1:0):''}:${o.dir | 0}:${o.color || '-'}:${o.cross ? 1 : 0}:${o.cargo || '-'}:${o.held ? 1 : 0}:${o.wake ? 1 : 0}:${o.troops | 0}:${(o.passengers||[]).join(',')}`; }

export function paintShip(ctx, o) {
  const d = (o.dir | 0) & 7, h = HULL[o.kind] || HULL.dhow;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (o.wake) {   // esteira atrás da popa
    const a = S(d, -h.L - 16, 0), b = S(d, -h.L, h.B * 0.8), c = S(d, -h.L, -h.B * 0.8);
    ctx.fillStyle = 'rgba(235,245,250,0.3)';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + 1, b.x, b.y); ctx.lineTo(c.x, c.y); ctx.quadraticCurveTo((a.x + c.x) / 2, (a.y + c.y) / 2 + 1, a.x, a.y); ctx.closePath(); ctx.fill();
    const bow = S(d, h.L + 3, 0);
    ctx.strokeStyle = 'rgba(240,248,252,0.55)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(bow.x, bow.y, 5, 2.4, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if(!(o.kind==='dhow'?paintDhowArt(ctx,o):paintFleetArt(ctx,o)))(SHIPS[o.kind] || SHIPS.dhow)(ctx,d,o);
  else if (o.troops) paintPassengers(ctx,o);   // folhas pintadas: a gente a bordo vem por cima
  if (o.held) { ctx.fillStyle = '#ff9789'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('×', 0, -44); }
}

// ---------------------------------------------------------------- retratos

const thumbs = new Map();
export function shipThumbnail(kind, color) {
  const key = kind + ':' + (color || '-');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas');
  c.width=c.height=288;
  const x = c.getContext('2d'), k = kind === 'junk' || kind === 'nau' ? 0.92 : 1.2;x.scale(3,3);
  x.translate(48, 78); x.scale(k, k);
  paintShip(x, { kind, dir: 1, color, cross: false, cargo: null, held: false, wake: false });
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

export function coastThumbnail(type, arch) {
  if (!PAINT[type]) return null;
  const key = 'b:' + type + ':' + arch;
  if (thumbs.has(key)) return thumbs.get(key);
  const size = type === 'center' || type === 'barracks' ? 3 : type === 'city' ? 4 : 2;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 112;
  const x = c.getContext('2d'), k = Math.min(1.5, 96 / (size * TW));
  x.translate(64, 80); x.scale(k, k);
  x.lineJoin = 'round'; x.lineCap = 'round';
  if(type!=='quay'||!paintQuayArt(x,{complete:true,arch}))PAINT[type](x, size, { complete: true, color: '#8a7a55', shape: 'square' }, PAL[arch] || PAL.coast);
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}


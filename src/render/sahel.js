import {drawMaliAsset,drawMaliPose,hasMaliAsset,MALI_BUILDINGS,cavalryColumn} from './mali-art.js';
// Arte do capítulo 3 (Sahel e Saara), desenhada por código: construções de banco com toron e pilares
// cônicos, casas redondas de palha, silos, acácias e baobás, camelos, pirogas e cavaleiros. As formas
// seguem as linhas gerais da ficha "Banco: construir com a terra do rio", sem reproduzir planta alguma.
// Os desenhos entram no cache de sprites uma vez por estado; nada aqui altera o jogo.

import { TW, TH, iso } from './iso.js';
import { marker, shadow, poly, line, mix, shade } from './paint.js';

const OUT = '#3a2616';
const BANCO = { light: '#d3a26a', mid: '#bd8a55', dark: '#94673d', top: '#dcb07a' };
const THATCH = { light: '#d9bd7c', mid: '#b99a58', dark: '#7f6636' };
const SKIN = '#5a3a26', SKIN_D = '#3f2819';

// Sequência determinista, para as irregularidades do barro.
function rng(seed) { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

// ---------------------------------------------------------------- peças

function plaster(ctx, p, q, h, tone, rnd) {
  ctx.save();
  poly(ctx, [p, q, { x: q.x, y: q.y - h }, { x: p.x, y: p.y - h }]); ctx.clip();
  ctx.lineWidth = 0.7;
  const n = Math.round(Math.hypot(q.x - p.x, q.y - p.y) * h / 28) + 2;
  for (let i = 0; i < n; i++) {
    const t = rnd(), z = rnd() * h, x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t - z;
    ctx.strokeStyle = rnd() < 0.55 ? 'rgba(255,232,190,0.16)' : 'rgba(70,40,18,0.14)';
    ctx.beginPath(); ctx.moveTo(x - 2 - rnd() * 3, y + rnd()); ctx.quadraticCurveTo(x, y - 1 - rnd(), x + 3 + rnd() * 3, y + rnd()); ctx.stroke();
  }
  ctx.restore();
}

function face(ctx, p, q, h, col, rnd) {
  const g = ctx.createLinearGradient(0, Math.min(p.y, q.y) - h, 0, Math.max(p.y, q.y));
  g.addColorStop(0, col); g.addColorStop(1, shade(col, 0.82));
  ctx.fillStyle = g;
  poly(ctx, [p, q, { x: q.x, y: q.y - h }, { x: p.x, y: p.y - h }]); ctx.fill();
  plaster(ctx, p, q, h, col, rnd);
}

// Vigas de madeira que saem da parede (toron), em fileiras.
function toron(ctx, p, q, h, side, rows, every) {
  const len = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(1, Math.floor(len / every));
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.5;
  for (let r = 1; r <= rows; r++) {
    const z = h * r / (rows + 1);
    for (let i = 0; i <= n; i++) {
      const t = (i + 0.5) / (n + 1), x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t - z;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + side * 2.8, y + 1.5); ctx.stroke();
    }
  }
}

function cone(ctx, x, y, w, h, col) {
  const g = ctx.createLinearGradient(x - w, 0, x + w, 0);
  g.addColorStop(0, shade(col, 1.08)); g.addColorStop(1, shade(col, 0.72));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.8, y - h * 0.65, x - w * 0.22, y - h);
  ctx.quadraticCurveTo(x, y - h * 1.08, x + w * 0.22, y - h); ctx.quadraticCurveTo(x + w * 0.8, y - h * 0.65, x + w, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(58,38,22,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
}

const G = (u, v, z = 0) => { const p = iso(u, v); return { x: p.x, y: p.y - z }; };

// Bloco de banco entre (u0, v0) e (u1, v1); opts: toron (fileiras), pins (pilares no topo), base (altura de partida).
function block(ctx, u0, v0, u1, v1, h, opts = {}) {
  const rnd = rng(Math.round((u0 + 3) * 13 + (v0 + 3) * 7 + h));
  const z = opts.base || 0;
  const l = G(u0, v1, z), b = G(u1, v1, z), r = G(u1, v0, z), t = G(u0, v0, z);
  const up = (p) => ({ x: p.x, y: p.y - h });
  face(ctx, l, b, h, opts.left || BANCO.light, rnd);
  face(ctx, b, r, h, opts.right || BANCO.dark, rnd);
  ctx.fillStyle = opts.top || BANCO.top; poly(ctx, [up(t), up(r), up(b), up(l)]); ctx.fill();
  ctx.strokeStyle = 'rgba(58,38,22,0.28)'; ctx.lineWidth = 0.8; poly(ctx, [up(t), up(r), up(b), up(l)]); ctx.stroke();
  if (opts.toron) { toron(ctx, l, b, h, -1, opts.toron, opts.every || 9); toron(ctx, b, r, h, 1, opts.toron, opts.every || 9); }
  if (opts.pins) {
    const w = opts.pinW || 2.6, ph = opts.pinH || 7;
    const pts = [t, r, l, b];
    if (opts.pinsMid) pts.push({ x: (l.x + b.x) / 2, y: (l.y + b.y) / 2 }, { x: (b.x + r.x) / 2, y: (b.y + r.y) / 2 });
    pts.sort((p, q) => p.y - q.y);
    for (const p of pts) cone(ctx, p.x, p.y - h + 1, w, ph, BANCO.mid);
  }
  return { l, b, r, t, up };
}

function door(ctx, x, y, h, w) {
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w / 2, y - h + w / 2); ctx.quadraticCurveTo(x, y - h - 1, x + w / 2, y - h + w / 2); ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
}

// Casa redonda: parede de barro e cone de palha.
function hut(ctx, x, y, r, wall, roof) {
  shadow(ctx, x + 2, y + 1, r * 1.1, r * 0.5, 0.18);
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, BANCO.light); g.addColorStop(0.6, BANCO.mid); g.addColorStop(1, BANCO.dark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x - r, y - wall); ctx.lineTo(x - r, y); ctx.ellipse(x, y, r, r * 0.5, 0, Math.PI, 0, true); ctx.lineTo(x + r, y - wall); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(58,38,22,0.4)'; ctx.lineWidth = 0.6; ctx.stroke();
  door(ctx, x - r * 0.15, y + r * 0.42, wall * 0.78, r * 0.55);
  thatch(ctx, x, y - wall, r * 1.3, roof);
}

function thatch(ctx, x, y, r, h) {
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, THATCH.light); g.addColorStop(0.55, THATCH.mid); g.addColorStop(1, THATCH.dark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x - r, y); ctx.ellipse(x, y, r, r * 0.48, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(70,50,22,0.5)'; ctx.lineWidth = 0.6;
  for (let i = -6; i <= 6; i++) { const t = i / 6.5; ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + t * r, y + Math.sqrt(1 - t * t) * r * 0.46); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,240,190,0.28)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.ellipse(x, y - 1.5, r * 0.98, r * 0.42, 0, 0.2, Math.PI - 0.2); ctx.stroke();
}

function silo(ctx, x, y, r, h) {
  shadow(ctx, x + 1.5, y + 1, r * 1.1, r * 0.45, 0.2);
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, BANCO.light); g.addColorStop(0.6, BANCO.mid); g.addColorStop(1, BANCO.dark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x - r * 0.7, y); ctx.bezierCurveTo(x - r * 1.25, y - h * 0.5, x - r * 0.9, y - h, x - r * 0.5, y - h);
  ctx.lineTo(x + r * 0.5, y - h); ctx.bezierCurveTo(x + r * 0.9, y - h, x + r * 1.25, y - h * 0.5, x + r * 0.7, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(58,38,22,0.4)'; ctx.lineWidth = 0.6; ctx.stroke();
  thatch(ctx, x, y - h + 0.5, r * 1.1, h * 0.46);
}

// Árvore baixa de copa achatada: a acácia do pátio e dos caminhos.
function acaciaShape(ctx, x, y, k, phase = 0) {
  ctx.strokeStyle = '#5a4128'; ctx.lineWidth = 2.6 * k; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - 1.5 * k, y - 12 * k, x - 1 * k, y - 22 * k); ctx.stroke();
  ctx.lineWidth = 1.6 * k;
  for (const [a, b, c, d] of [[-1, -18, -13, -29], [-1, -20, 12, -30], [-1, -22, 0, -33], [-1, -15, -8, -24]]) { ctx.beginPath(); ctx.moveTo(x + a * k, y + b * k); ctx.lineTo(x + c * k, y + d * k); ctx.stroke(); }
  const blobs = [[-15, -30, 11, 4.5], [-4, -33, 13, 5.5], [10, -31, 11, 4.8], [0, -29, 15, 4.5], [17, -27, 7, 3], [-21, -27, 6, 2.6]];
  blobs.forEach(([bx, by, rx, ry], i) => {
    ctx.fillStyle = i % 2 ? '#6f7f3c' : '#7f8d44';
    ctx.beginPath(); ctx.ellipse(x + bx * k, y + by * k + Math.sin(phase + i) * 0.3, rx * k, ry * k, 0, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = 'rgba(190,200,120,0.5)';
  for (const [bx, by, rx, ry] of [[-8, -35, 7, 2], [6, -34, 6, 1.8]]) { ctx.beginPath(); ctx.ellipse(x + bx * k, y + by * k, rx * k, ry * k, 0, 0, Math.PI * 2); ctx.fill(); }
}

function baobabShape(ctx, x, y, k) {
  const g = ctx.createLinearGradient(x - 12 * k, 0, x + 12 * k, 0);
  g.addColorStop(0, '#a58f7c'); g.addColorStop(0.55, '#8c7766'); g.addColorStop(1, '#675647');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(x - 12 * k, y); ctx.bezierCurveTo(x - 16 * k, y - 18 * k, x - 12 * k, y - 34 * k, x - 7 * k, y - 42 * k);
  ctx.lineTo(x + 7 * k, y - 42 * k); ctx.bezierCurveTo(x + 12 * k, y - 34 * k, x + 16 * k, y - 18 * k, x + 12 * k, y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(50,38,28,0.35)'; ctx.lineWidth = 0.8 * k;
  for (const dx of [-6, -1, 5]) { ctx.beginPath(); ctx.moveTo(x + dx * k, y - 3 * k); ctx.quadraticCurveTo(x + (dx + 2) * k, y - 20 * k, x + dx * 0.6 * k, y - 38 * k); ctx.stroke(); }
  ctx.strokeStyle = '#7c6858'; ctx.lineCap = 'round';
  for (const [a, b, w] of [[-20, -56, 3.4], [-10, -60, 3], [2, -62, 3.2], [13, -58, 3], [21, -52, 3]]) { ctx.lineWidth = w * k; ctx.beginPath(); ctx.moveTo(x + a * 0.25 * k, y - 40 * k); ctx.lineTo(x + a * k, y + b * k); ctx.stroke(); }
  for (const [bx, by, rx] of [[-20, -58, 8], [-9, -63, 9], [3, -65, 10], [14, -61, 8], [22, -54, 7]]) {
    ctx.fillStyle = '#6d8240'; ctx.beginPath(); ctx.ellipse(x + bx * k, y + by * k, rx * k, rx * 0.5 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,205,130,0.45)'; ctx.beginPath(); ctx.ellipse(x + (bx - 1) * k, y + (by - 2) * k, rx * 0.55 * k, rx * 0.2 * k, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function earth(ctx, s, m, col = '#b38f62') {
  const c = [iso(m - s / 2, m - s / 2), iso(s / 2 - m, m - s / 2), iso(s / 2 - m, s / 2 - m), iso(m - s / 2, s / 2 - m)];
  ctx.fillStyle = col; poly(ctx, c); ctx.fill();
  ctx.strokeStyle = 'rgba(70,45,22,0.25)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
}

function banner(ctx, x, y, h, color) {
  ctx.strokeStyle = '#3f2c1a'; ctx.lineWidth = 1.2; line(ctx, x, y, x, y - h);
  ctx.fillStyle = color || '#b9b2a2';
  ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + 9, y - h + 2); ctx.lineTo(x + 7, y - h + 5.5); ctx.lineTo(x + 9, y - h + 8); ctx.lineTo(x, y - h + 9); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.5)'; ctx.lineWidth = 0.6; ctx.stroke();
}

function sacks(ctx, x, y) {
  for (const [a, b, c] of [[-4, 0, '#c9b184'], [3, 0, '#b89c6c'], [0, -3.5, '#d3bd92']]) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + a, y + b, 3.6, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(58,38,22,0.4)'; ctx.lineWidth = 0.5; ctx.stroke();
  }
}

// Placas de sal, como as que um camelo carregava.
function saltSlab(ctx, x, y, w = 9, h = 5) {
  ctx.fillStyle = '#ece7dc'; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y + h * 0.4); ctx.lineTo(x + w / 2, y); ctx.lineTo(x, y - h * 0.4); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c9c2b4'; ctx.beginPath(); ctx.moveTo(x - w / 2, y); ctx.lineTo(x, y + h * 0.4); ctx.lineTo(x, y + h * 0.9); ctx.lineTo(x - w / 2, y + h * 0.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b5ad9c'; ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x, y + h * 0.4); ctx.lineTo(x, y + h * 0.9); ctx.lineTo(x + w / 2, y + h * 0.5); ctx.closePath(); ctx.fill();
}

// ---------------------------------------------------------------- construções

const PAINT = {
  center(ctx, s, o) {
    earth(ctx, s, 0.08);
    block(ctx, -1.4, -1.45, 1.4, -1.2, 9, { pins: true, pinH: 6 });
    block(ctx, -1.45, -1.2, -1.2, 1.3, 9, { pins: true, pinH: 6 });
    block(ctx, -1.0, -1.05, 0.5, 0.35, 21, { toron: 2, pins: true, pinsMid: true, pinH: 9, pinW: 3 });
    const hall = G(0.2, 0.35);
    door(ctx, hall.x - 12, hall.y - 2, 11, 6);
    const ph = G(0.95, -0.55); hut(ctx, ph.x, ph.y + 2, 11, 10, 20);
    const tr = G(-0.75, 0.95); acaciaShape(ctx, tr.x, tr.y, 0.66);
    const st = G(0.1, 1.0); block(ctx, -0.22, 0.75, 0.42, 1.2, 3.5, { top: '#c6a074' });
    block(ctx, 1.2, -1.2, 1.45, 1.3, 7, { pins: true, pinH: 5 });
    block(ctx, -1.2, 1.2, 0.2, 1.45, 7, { pins: true, pinH: 5 });
    block(ctx, 0.75, 1.2, 1.2, 1.45, 7, { pins: true, pinH: 5 });
    banner(ctx, G(-0.2, -0.3).x, G(-0.2, -0.3).y - 21, 18, o.color);
    return st;
  },
  house(ctx, s) {
    earth(ctx, s, 0.12);
    const a = G(-0.35, -0.35), b = G(0.42, 0.2);
    hut(ctx, a.x, a.y + 2, 11.5, 11, 19);
    hut(ctx, b.x, b.y + 2, 10, 10, 17);
    ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.lineWidth = 1.4;
    const c = G(-0.8, 0.8), d = G(-0.1, 0.92); line(ctx, c.x, c.y, d.x, d.y);
  },
  granary(ctx, s) {
    earth(ctx, s, 0.12);
    const a = G(-0.38, -0.42), b = G(0.46, -0.28), c = G(-0.25, 0.42), d = G(0.46, 0.5);
    silo(ctx, a.x, a.y + 2, 9, 20); silo(ctx, b.x, b.y + 2, 8.5, 18); silo(ctx, c.x, c.y + 2, 9, 19); sacks(ctx, d.x, d.y);
  },
  storehouse(ctx, s) {
    earth(ctx, s, 0.12);
    const k = block(ctx, -0.8, -0.8, 0.75, 0.55, 14, { toron: 1, pins: true, pinH: 5 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 9, 6);
    const p = G(0.55, 0.85); sacks(ctx, p.x, p.y);
  },
  farm(ctx, s, o) {
    const m = 0.05, c = [iso(m - s / 2, m - s / 2), iso(s / 2 - m, m - s / 2), iso(s / 2 - m, s / 2 - m), iso(m - s / 2, s / 2 - m)];
    ctx.fillStyle = '#9a7a4e'; poly(ctx, c); ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,22,0.55)'; ctx.lineWidth = 1.5; poly(ctx, c); ctx.stroke();
    const rnd = rng(11);
    if (!o.complete) return;
    for (let v = -0.8; v <= 0.8; v += 0.26) {
      for (let u = -0.82; u <= 0.82; u += 0.17) {
        const p = G(u + rnd() * 0.04, v + rnd() * 0.05), h = 7 + rnd() * 5;
        ctx.strokeStyle = rnd() < 0.5 ? '#8d8a3d' : '#a39a48'; ctx.lineWidth = 1; line(ctx, p.x, p.y, p.x + (rnd() - 0.5) * 2, p.y - h);
        ctx.fillStyle = '#b08a3a'; ctx.beginPath(); ctx.ellipse(p.x, p.y - h - 1.2, 1.1, 2.6, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  },
  tablethouse(ctx, s) {
    earth(ctx, s, 0.12);
    const k = block(ctx, -0.85, -0.6, 0.45, 0.65, 13, { toron: 1, pins: true, pinH: 5 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5);
    block(ctx, 0.2, -0.85, 0.72, -0.35, 26, { toron: 2, pins: true, pinH: 6, pinW: 2, every: 7 });
    const p = G(0.6, 0.75);
    ctx.fillStyle = '#c9a877'; ctx.save(); ctx.translate(p.x, p.y - 4); ctx.rotate(-0.25); ctx.fillRect(-2, -5, 4, 9); ctx.restore();
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 0.5; line(ctx, p.x - 1, p.y - 7, p.x + 1, p.y - 7.5); line(ctx, p.x - 1, p.y - 5, p.x + 1.4, p.y - 5.5);
  },
  barracks(ctx, s, o) {
    earth(ctx, s, 0.08, '#a98a60');
    block(ctx, -1.35, -1.4, 1.35, -1.15, 8, { pins: true, pinH: 5 });
    block(ctx, -1.4, -1.15, -1.15, 1.2, 8, { pins: true, pinH: 5 });
    const k = block(ctx, -0.95, -0.95, 0.75, -0.2, 15, { toron: 1, pins: true, pinH: 5 });
    door(ctx, (k.l.x + k.b.x) / 2 - 8, (k.l.y + k.b.y) / 2 - 1, 9, 6);
    door(ctx, (k.l.x + k.b.x) / 2 + 10, (k.l.y + k.b.y) / 2 + 4, 9, 6);
    const a = G(0.95, 0.05); hut(ctx, a.x, a.y + 2, 9.5, 9, 15);
    // estaca dos cavalos e lanças
    const r0 = G(-0.8, 0.6), r1 = G(0.5, 0.75);
    ctx.strokeStyle = '#5a3f24'; ctx.lineWidth = 1.8; line(ctx, r0.x, r0.y - 7, r1.x, r1.y - 7);
    for (const t of [0, 0.5, 1]) { const x = r0.x + (r1.x - r0.x) * t, y = r0.y + (r1.y - r0.y) * t; line(ctx, x, y, x, y - 8); }
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) { const q = G(0.9 + i * 0.09, 0.85 - i * 0.05); line(ctx, q.x, q.y, q.x + 2, q.y - 19); ctx.fillStyle = '#6d7075'; ctx.beginPath(); ctx.moveTo(q.x + 2, q.y - 24); ctx.lineTo(q.x + 3.2, q.y - 19); ctx.lineTo(q.x + 0.8, q.y - 19); ctx.closePath(); ctx.fill(); }
    block(ctx, 1.15, -1.15, 1.4, 1.2, 7, { pins: true, pinH: 5 });
    banner(ctx, G(-1.3, -1.3).x, G(-1.3, -1.3).y - 8, 18, o.color);
  },
  market(ctx, s) {
    earth(ctx, s, 0.1, '#b89a6c');
    const stall = (u, v, cloth) => {
      const p = G(u, v), w = 11;
      ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.2;
      line(ctx, p.x - w, p.y, p.x - w, p.y - 12); line(ctx, p.x + w, p.y, p.x + w, p.y - 12);
      ctx.fillStyle = cloth; ctx.beginPath(); ctx.moveTo(p.x - w - 2, p.y - 12); ctx.quadraticCurveTo(p.x, p.y - 18, p.x + w + 2, p.y - 12); ctx.lineTo(p.x + w, p.y - 9); ctx.quadraticCurveTo(p.x, p.y - 14, p.x - w, p.y - 9); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(30,20,10,0.4)'; ctx.lineWidth = 0.6; ctx.stroke();
    };
    stall(-0.5, -0.45, '#3f5f92'); stall(0.5, -0.3, '#c9b58c'); stall(-0.3, 0.45, '#a8522f');
    const a = G(0.45, 0.55), b = G(-0.7, 0.05), c = G(0.8, -0.65);
    saltSlab(ctx, a.x - 3, a.y - 1); saltSlab(ctx, a.x + 5, a.y + 1); saltSlab(ctx, a.x, a.y - 4);
    sacks(ctx, b.x, b.y);
    for (const [dx, dy, col] of [[-3, 0, '#a07a3c'], [3, 1, '#b98d44']]) { ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(c.x + dx, c.y + dy, 3.4, 3, 0, 0, Math.PI * 2); ctx.fill(); }
  },
  quay(ctx, s) {
    ctx.fillStyle = '#7d6240';
    for (let i = -3; i <= 3; i++) { const p = G(i * 0.24, 0.4), q = G(i * 0.24, -0.8); ctx.strokeStyle = i % 2 ? '#8a6b45' : '#77593a'; ctx.lineWidth = 5; line(ctx, p.x, p.y, q.x, q.y); }
    ctx.strokeStyle = '#3f2c1a'; ctx.lineWidth = 1.6;
    for (const [u, v] of [[-0.9, 0.45], [0.9, 0.45], [-0.9, -0.8], [0.9, -0.8]]) { const p = G(u, v); line(ctx, p.x, p.y + 3, p.x, p.y - 7); }
    const a = G(-0.2, 0.9); ctx.save(); ctx.translate(a.x, a.y); pirogueShape(ctx, 0.85, null); ctx.restore();
  },
  workshop(ctx, s) {
    earth(ctx, s, 0.12);
    const p = G(-0.3, -0.25);
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.8;
    for (const [u, v] of [[-0.9, -0.8], [0.4, -0.8], [-0.9, 0.4], [0.4, 0.4]]) { const q = G(u, v); line(ctx, q.x, q.y, q.x, q.y - 14); }
    thatch(ctx, p.x, p.y - 12, 26, 9);
    const f = G(0.62, 0.3);
    shadow(ctx, f.x + 1, f.y + 1, 7, 3, 0.2);
    const g = ctx.createLinearGradient(f.x - 6, 0, f.x + 6, 0); g.addColorStop(0, '#a3683c'); g.addColorStop(1, '#6d4426');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(f.x - 6, f.y); ctx.bezierCurveTo(f.x - 7, f.y - 12, f.x - 3, f.y - 19, f.x - 2, f.y - 24); ctx.lineTo(f.x + 2, f.y - 24); ctx.bezierCurveTo(f.x + 3, f.y - 19, f.x + 7, f.y - 12, f.x + 6, f.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e07b2f'; ctx.beginPath(); ctx.arc(f.x - 2, f.y - 3, 2, 0, Math.PI * 2); ctx.fill();
  },
  shrine(ctx, s) {
    earth(ctx, s, 0.12);
    const k = block(ctx, -0.8, -0.75, 0.75, 0.6, 12, { toron: 1, pins: true, pinsMid: true, pinH: 6 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5);
    block(ctx, -0.25, -0.65, 0.25, -0.2, 14, { base: 12, toron: 1, pins: true, pinH: 6, pinW: 2.4, every: 7 });
  },
  mosque(ctx, s, o) {
    earth(ctx, s, 0.06, '#c0a074');
    const k = block(ctx, -1.35, -1.05, 1.3, 1.0, 16, { toron: 2, every: 8 });
    for (const t of [0.1, 0.32, 0.5, 0.68, 0.9]) { // pilares da fachada
      const x = k.l.x + (k.b.x - k.l.x) * t, y = k.l.y + (k.b.y - k.l.y) * t;
      ctx.fillStyle = BANCO.mid; ctx.fillRect(x - 2.2, y - 16, 4.4, 16);
      cone(ctx, x, y - 15, 2.6, 8, BANCO.mid);
    }
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 10, 7);
    block(ctx, 0.5, -0.95, 1.2, -0.25, 24, { base: 16, toron: 3, pins: true, pinH: 9, pinW: 3, every: 8 });
    block(ctx, -1.2, -0.95, -0.7, -0.45, 12, { base: 16, toron: 1, pins: true, pinH: 7, pinW: 2.4, every: 7 });
    block(ctx, -0.25, -0.95, 0.25, -0.45, 14, { base: 16, toron: 1, pins: true, pinH: 7, pinW: 2.4, every: 7 });
    banner(ctx, G(0.85, -0.6).x, G(0.85, -0.6).y - 40, 13, o.color);
  },
  city(ctx, s, o) {
    earth(ctx, s, 0.3, '#ae9064');
    const h = o.razed ? 3.5 : 12, opts = o.razed ? {} : { pins: true, pinH: 7, pinW: 2.8 };
    const a = 1.7, w = 0.26;
    block(ctx, -a, -a, a, -a + w, h, opts);
    block(ctx, -a, -a + w, -a + w, a, h, opts);
    const tower = G(0.35, -0.5);
    const hutAt = (u, v, r = 9.5) => { const p = G(u, v); hut(ctx, p.x, p.y + 2, r, 9, 15); };
    if(o.razed){
      for(const [u,v] of [[-1,-.7],[.9,-.4],[-.2,1]]){const p=G(u,v);ctx.save();ctx.translate(p.x,p.y);drawMaliAsset(ctx,'buildings',1,48,39,4);ctx.restore();}
      drawMaliAsset(ctx,'buildings',0,75,65,-2);
      block(ctx,a-w,-a+w,a,a,3.5,{});block(ctx,-a+w,a-w,a-w,a,3.5,{});return;
    }
    hutAt(-1.0, -0.9); hutAt(0.2, -1.05); hutAt(-1.1, 0.25);
    const k = block(ctx, -0.45, -0.75, 0.75, 0.35, 15, { toron: 1, pins: true, pinsMid: true, pinH: 6 });
    door(ctx, (k.l.x + k.b.x) / 2, (k.l.y + k.b.y) / 2 - 1, 8, 5);
    block(ctx, 0.3, -0.65, 0.7, -0.25, 15, { base: 15, toron: 1, pins: true, pinH: 6, pinW: 2.4, every: 7 });
    hutAt(1.0, -0.2); hutAt(-0.55, 0.95); hutAt(0.6, 0.95, 8.5);
    block(ctx, a - w, -a + w, a, a, h, opts);
    block(ctx, -a + w, a - w, -0.3, a, h, opts);
    block(ctx, 0.5, a - w, a - w, a, h, opts);
    if (!o.razed) { const g0 = G(0.1, a); door(ctx, g0.x, g0.y - 0.5, 9, 7); }
    return tower;
  },
};

// Pinta a construção do capítulo 3; false quando este tipo usa a arte comum (muralha, portão, curral…).
export function paintBanco(ctx, b, o, prog) {
  const slot=MALI_BUILDINGS.indexOf(b.type);
  if(slot>=0&&!o.razed&&(o.complete||prog>=.35)){
   ctx.save();if(!o.complete){ctx.beginPath();ctx.rect(-400,b.size*16-(b.size*32+75)*prog,800,500);ctx.clip();}
   const ok=drawMaliAsset(ctx,'buildings',slot,b.size*64*.96,b.size*32+(b.type==='mosque'?70:50),b.size*16*.91);ctx.restore();if(ok)return true;
  }
  const fn = PAINT[b.type];
  if (!fn) return false;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  shadow(ctx, 3, b.size * TH * 0.3, b.size * TW * 0.34, b.size * TH * 0.17, 0.12);
  if (o.complete || b.type === 'farm') { fn(ctx, b.size, o); return true; }
  // Em obra: a metade de baixo do desenho aparece conforme o andamento, com o terreno sempre à vista.
  earth(ctx, b.size, 0.08, '#a58a62');
  const H = b.size * TH + 62;
  ctx.save();
  ctx.beginPath(); ctx.rect(-400, b.size * TH * 0.6 - H * prog, 800, H * prog + 200); ctx.clip();
  fn(ctx, b.size, o);
  ctx.restore();
  return true;
}

export { marker };

// ---------------------------------------------------------------- recursos

export const SAHEL_NODE_BOX = { acacia: { x0: -30, y0: -52, x1: 30, y1: 8 }, baobab: { x0: -36, y0: -84, x1: 36, y1: 8 } };
export function paintSahelNode(ctx, type, o) {
  const f = 0.6 + 0.4 * Math.min(1, o.frac);
  if(type==='acacia'||type==='baobab'){
   const tall=type==='baobab',variant=(o.variant||0)%2;shadow(ctx,2,1,tall?16:12,tall?6:4,.13);
   if(drawMaliAsset(ctx,'trees',(tall?2:0)+variant,(tall?62:54)*f,(tall?78:48)*f,2))return true;
  }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (type === 'acacia') {
    shadow(ctx, 3, 1, 15 * f, 5 * f, 0.13); shadow(ctx, 0.5, 0.5, 3.6 * f, 1.7 * f, 0.26);
    acaciaShape(ctx, 0, 1, f * (0.9 + (o.variant % 3) * 0.08));
    return true;
  }
  if (type === 'baobab') {
    shadow(ctx, 4, 1, 19 * f, 7 * f, 0.15); shadow(ctx, 0.5, 0.5, 11 * f, 4 * f, 0.26);
    baobabShape(ctx, 0, 1, f * 0.95);
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- camelo

const CAMEL = { hi: '#c9a26d', mid: '#ad8350', lo: '#7f5d38' };

// Perna em dois segmentos, com a passada em `ph` (−1 a 1).
function leg(ctx, x, y, h, ph, col, w = 2.2) {
  const kx = x + ph * 3, ky = y + h * 0.5, fx = x + ph * 5.5 - Math.max(0, -ph) * 2, fy = y + h - Math.max(0, ph) * 1.2;
  ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  ctx.lineWidth = w * 1.3; ctx.beginPath(); ctx.moveTo(fx - 0.6, fy); ctx.lineTo(fx + 1.6, fy); ctx.stroke();
}

function cargoOn(ctx, x, y, cargo, w) {
  if (cargo === 'salt') { saltSlab(ctx, x - w, y, 10, 6); saltSlab(ctx, x + w, y + 0.5, 10, 6); }
  else if (cargo === 'gold') { for (const [a, b] of [[-w, 0], [w, 0.5]]) { ctx.fillStyle = '#7a4f25'; ctx.beginPath(); ctx.ellipse(x + a, y + b, 3.5, 4.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#e8bf4a'; ctx.beginPath(); ctx.ellipse(x + a, y + b - 2.4, 2, 1, 0, 0, Math.PI * 2); ctx.fill(); } }
  else if (cargo === 'copper') { for (const a of [-w, w]) { ctx.fillStyle = '#b86a32'; ctx.fillRect(x + a - 4, y - 2, 8, 3); ctx.fillStyle = '#d68a4f'; ctx.fillRect(x + a - 4, y - 2, 8, 1); } }
  else if (cargo) { sacks(ctx, x, y); }
}

// Vista: 0 = perfil (para a direita), 1 = três quartos de frente, 2 = de frente, 3 = de costas, 4 = três quartos de costas.
const VIEW = [[0, 1], [1, 1], [2, 1], [1, -1], [0, -1], [4, -1], [3, 1], [4, 1]];

export function drawCamel(ctx, dir, frame, cargo, color) {
  const [view, flip] = VIEW[dir & 7], step = Math.sin((frame / 8) * Math.PI * 2);
  ctx.save();
  ctx.scale(flip, 1);
  shadow(ctx, 0, 0, view === 2 || view === 3 ? 9 : 19, view === 2 || view === 3 ? 4 : 5, 0.2);
  const k = view === 0 ? 1 : view === 2 || view === 3 ? 0.5 : 0.78;
  if (view === 2 || view === 3) {
    // De frente e de costas: corpo largo, corcova atrás, carga dos dois lados; o pescoço curva para a frente.
    leg(ctx, -7, -20, 20, -step * 0.7, CAMEL.lo, 2.8); leg(ctx, 7, -20, 20, step * 0.7, CAMEL.lo, 2.8);
    if (view === 2) { leg(ctx, -4, -20, 20, step * 0.5, CAMEL.mid, 2.5); leg(ctx, 4, -20, 20, -step * 0.5, CAMEL.mid, 2.5); }
    const g = ctx.createLinearGradient(-12, 0, 12, 0); g.addColorStop(0, CAMEL.hi); g.addColorStop(1, CAMEL.lo);
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -35, 7, 7.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -25, 12.5, 9.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color || '#3f5f92'; ctx.beginPath(); ctx.ellipse(0, -31, 9, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    cargoOn(ctx, 0, -29, cargo, 11);
    if (view === 2) {
      ctx.strokeStyle = CAMEL.mid; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(-1, -36, 1, -41); ctx.stroke();
      ctx.fillStyle = CAMEL.hi; ctx.beginPath(); ctx.ellipse(1, -44, 4.6, 4.2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = CAMEL.lo; ctx.beginPath(); ctx.ellipse(1, -40.8, 3.1, 1.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = CAMEL.lo; ctx.fillRect(-3.4, -47, 1.6, 1.6); ctx.fillRect(4, -47, 1.6, 1.6);
      ctx.fillStyle = OUT; ctx.fillRect(-1.2, -45, 1.2, 1.2); ctx.fillRect(2.2, -45, 1.2, 1.2);
    } else {
      ctx.strokeStyle = CAMEL.lo; ctx.lineWidth = 1.6; line(ctx, 0, -20, 0, -10);
    }
  } else {
    const sk = view === 1 ? 2 : view === 4 ? -2 : 0;   // os pés de longe sobem um pouco
    leg(ctx, 11 * k, -22 + sk, 21 - sk, -step * 0.9, CAMEL.lo);
    leg(ctx, -11 * k, -22 + sk, 21 - sk, step * 0.9, CAMEL.lo);
    leg(ctx, 13 * k, -22, 22, step * 0.9, CAMEL.mid);
    leg(ctx, -9 * k, -22, 22, -step * 0.9, CAMEL.mid);
    const g = ctx.createLinearGradient(0, -40, 0, -16); g.addColorStop(0, CAMEL.hi); g.addColorStop(1, CAMEL.lo);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-17 * k, -26); ctx.bezierCurveTo(-18 * k, -33, -9 * k, -33, -6 * k, -35);
    ctx.bezierCurveTo(-3 * k, -44, 5 * k, -44, 8 * k, -35); ctx.bezierCurveTo(13 * k, -33, 17 * k, -32, 18 * k, -26);
    ctx.bezierCurveTo(16 * k, -19, -14 * k, -18, -17 * k, -26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(58,38,22,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
    // pescoço e cabeça
    if (view !== 4) {
      ctx.strokeStyle = CAMEL.mid; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(16 * k, -29); ctx.quadraticCurveTo(26 * k, -34, 26 * k, -45); ctx.stroke();
      ctx.fillStyle = CAMEL.hi; ctx.beginPath(); ctx.ellipse(29.5 * k, -46.5, 6.2 * Math.max(k, 0.8), 3.3, 0.15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = CAMEL.lo; ctx.beginPath(); ctx.ellipse(26 * k, -49.5, 1.1, 2.2, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = OUT; ctx.fillRect(29 * k, -48, 1.2, 1.2);
    } else {
      ctx.strokeStyle = CAMEL.lo; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(14 * k, -32); ctx.quadraticCurveTo(22 * k, -36, 22 * k, -45); ctx.stroke();
      ctx.fillStyle = CAMEL.mid; ctx.beginPath(); ctx.ellipse(24 * k, -47, 4, 3, 0.1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = CAMEL.lo; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-17 * k, -27); ctx.quadraticCurveTo(-21 * k, -22, -20 * k, -15); ctx.stroke();
    // manta e carga
    ctx.fillStyle = color || '#3f5f92';
    ctx.beginPath(); ctx.moveTo(-8 * k, -36); ctx.lineTo(9 * k, -36); ctx.lineTo(10 * k, -27); ctx.lineTo(-9 * k, -27); ctx.closePath(); ctx.fill();
    cargoOn(ctx, 0.5, -35, cargo, 7.5 * k);
  }
  ctx.restore();
}

export const CAMEL_BOX = { x0: -44, y0: -66, x1: 44, y1: 10 };
export function camelKey(o) { return `camel:${o.dir | 0}:${o.frame | 0}:${o.cargo || '-'}:${o.color || '-'}:${o.held ? 1 : 0}:${o.waiting ? 1 : 0}:${o.shape || '-'}`; }
export function paintCamel(ctx, o) {
  if(hasMaliAsset('transports'))shadow(ctx,1,2,23,5,.18);
  if(drawMaliPose(ctx,'transports',(o.dir||0)&7,(o.frame||0)%2,70,59,2,o.dye?{...o.dye,skin:undefined}:null)){
   if(o.cargo)cargoOn(ctx,0,-21,o.cargo,7);
   if(o.shape)marker(ctx,0,-58,o.shape,o.color||'#bca56d',3.2);
   if(o.held||o.waiting){ctx.fillStyle=o.held?'#ff9789':'#ffe3a4';ctx.font='bold 12px sans-serif';ctx.fillText(o.held?'×':'…',-3,-52);}return;
  }
  drawCamel(ctx, o.dir || 0, o.frame || 0, o.cargo, o.color);
  if (o.shape) marker(ctx, 0, -58, o.shape, o.color || '#bca56d', 3.2);
  if (o.held || o.waiting) { ctx.fillStyle = o.held ? '#ff9789' : '#ffe3a4'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(o.held ? '×' : '…', 0, -46); }
}

// ---------------------------------------------------------------- piroga

function pirogueShape(ctx, k, cargo) {
  ctx.save(); ctx.scale(k, k);
  shadow(ctx, 0, 1, 25, 5, 0.18);
  const g = ctx.createLinearGradient(0, -9, 0, 2); g.addColorStop(0, '#6b4a2a'); g.addColorStop(1, '#3f2a17');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-28, -7); ctx.quadraticCurveTo(-18, 1, 0, 1); ctx.quadraticCurveTo(18, 1, 28, -8);
  ctx.quadraticCurveTo(16, -5, 0, -5); ctx.quadraticCurveTo(-16, -5, -28, -7); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8a6a44'; ctx.beginPath(); ctx.moveTo(-24, -7); ctx.quadraticCurveTo(0, -4.4, 24, -7.6); ctx.quadraticCurveTo(0, -6.8, -24, -7); ctx.closePath(); ctx.fill();
  if (cargo) cargoOn(ctx, 3, -8, cargo, 5);
  // barqueiro com a vara
  ctx.fillStyle = '#d9d2c2'; ctx.fillRect(-15, -16, 5, 9);
  ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(-12.5, -18, 2.3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1.1; line(ctx, -20, -26, -7, 2);
  ctx.restore();
}

export const PIROGUE_BOX = { x0: -40, y0: -48, x1: 40, y1: 16 };
export function pirogueKey(o) { return `pirogue:${o.dir|0}:${o.frame|0}:${o.cargo || '-'}:${o.color || '-'}:${o.held ? 1 : 0}`; }
export function paintPirogue(ctx, o) {
  if(drawMaliPose(ctx,'transports',(o.dir||0)&7,2+(o.frame||0)%2,61,40,2)){
   if(o.color)banner(ctx,14,-6,13,o.color);
   if(o.held){ctx.fillStyle='#ff9789';ctx.font='bold 12px sans-serif';ctx.fillText('×',-3,-30);}return;
  }
  pirogueShape(ctx, 1, o.cargo);
  if (o.color) banner(ctx, 18, -8, 16, o.color);
  if (o.held) { ctx.fillStyle = '#ff9789'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('×', 0, -22); }
}

// ---------------------------------------------------------------- cavaleiro

const HORSE = [{ hi: '#8d5b34', mid: '#6d4426', lo: '#46291a' }, { hi: '#b9a690', mid: '#94806b', lo: '#61513f' }, { hi: '#3f3128', mid: '#2c221b', lo: '#1a1410' }];

// Corpo do cavalo; devolve a altura da sela.
function horseBody(ctx, view, step, c, attack) {
  const k = view === 0 ? 1 : view === 2 || view === 3 ? 0.55 : 0.8;
  if (view === 2 || view === 3) {
    // De frente e de costas: garupa larga, patas em par; a cabeça vem por cima do cavaleiro (horseHead).
    leg(ctx, -6, -15, 15, -step * 0.8, c.lo, 2.8); leg(ctx, 6, -15, 15, step * 0.8, c.lo, 2.8);
    if (view === 2) { leg(ctx, -3.6, -15, 15, step * 0.5, c.mid, 2.4); leg(ctx, 3.6, -15, 15, -step * 0.5, c.mid, 2.4); }
    const g = ctx.createLinearGradient(-11, 0, 11, 0); g.addColorStop(0, c.hi); g.addColorStop(1, c.lo);
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, -21, 11, 9.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,20,10,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
    if (view === 3) { ctx.strokeStyle = c.lo; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, -24); ctx.quadraticCurveTo(1.5, -14, 0, -7); ctx.stroke(); }
    return -28;
  }
  const raise = attack ? 2 : 0;
  leg(ctx, 11 * k, -19, 18, -step * 0.9, c.lo, 2.3);
  leg(ctx, -11 * k, -19, 18, step * 0.9, c.lo, 2.3);
  leg(ctx, 13 * k, -19, 19, step * 0.9, c.mid, 2.5);
  leg(ctx, -9 * k, -19, 19, -step * 0.9, c.mid, 2.5);
  const g = ctx.createLinearGradient(0, -32, 0, -14); g.addColorStop(0, c.hi); g.addColorStop(1, c.lo);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(-16 * k, -22); ctx.bezierCurveTo(-18 * k, -31, -8 * k, -30, 0, -29.5);
  ctx.bezierCurveTo(9 * k, -29, 15 * k, -31, 17 * k, -25); ctx.bezierCurveTo(17 * k, -17, -14 * k, -15, -16 * k, -22); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,10,0.35)'; ctx.lineWidth = 0.6; ctx.stroke();
  // cauda
  ctx.strokeStyle = c.lo; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-16 * k, -27); ctx.quadraticCurveTo(-23 * k, -26, -21 * k, -13); ctx.stroke();
  // pescoço, cabeça e crina
  if (view !== 4) {
    ctx.fillStyle = c.mid; ctx.beginPath(); ctx.moveTo(11 * k, -30); ctx.lineTo(22 * k, -41 - raise); ctx.lineTo(27 * k, -38 - raise); ctx.lineTo(17 * k, -23); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.hi; ctx.beginPath(); ctx.ellipse(28 * k, -38 - raise, 7 * Math.max(k, 0.85), 3.2, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.lo; ctx.beginPath(); ctx.moveTo(22 * k, -43 - raise); ctx.lineTo(21 * k, -47.5 - raise); ctx.lineTo(24.5 * k, -43.5 - raise); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = c.lo; ctx.lineWidth = 2.1; ctx.beginPath(); ctx.moveTo(10.5 * k, -31); ctx.lineTo(21 * k, -42 - raise); ctx.stroke();
    ctx.fillStyle = OUT; ctx.fillRect(27 * k, -40 - raise, 1.1, 1.1);
  } else {
    ctx.fillStyle = c.lo; ctx.beginPath(); ctx.moveTo(10 * k, -30); ctx.lineTo(19 * k, -41); ctx.lineTo(24 * k, -39); ctx.lineTo(16 * k, -24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.mid; ctx.beginPath(); ctx.ellipse(22.5 * k, -42, 3.6, 3, 0, 0, Math.PI * 2); ctx.fill();
  }
  return -30;
}

// Cabeça vista de frente, à frente do cavaleiro.
function horseHead(ctx, c) {
  ctx.fillStyle = c.mid; ctx.beginPath(); ctx.moveTo(-4, -24); ctx.lineTo(-3, -33); ctx.lineTo(3, -33); ctx.lineTo(4, -24); ctx.closePath(); ctx.fill();
  ctx.fillStyle = c.hi; ctx.beginPath(); ctx.ellipse(0, -30, 3.4, 6.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.lo; ctx.beginPath(); ctx.moveTo(-2.8, -35); ctx.lineTo(-2.4, -39); ctx.lineTo(-0.8, -35.5); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.moveTo(2.8, -35); ctx.lineTo(2.4, -39); ctx.lineTo(0.8, -35.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = OUT; ctx.fillRect(-2, -33, 1, 1); ctx.fillRect(1, -33, 1, 1);
  ctx.fillStyle = 'rgba(30,20,10,0.6)'; ctx.fillRect(-1.3, -25.5, 0.9, 0.9); ctx.fillRect(0.5, -25.5, 0.9, 0.9);
}

function rider(ctx, view, y, cloth, attack) {
  const front = view === 1 || view === 2, back = view === 3 || view === 4;
  // pernas do cavaleiro por cima do flanco
  ctx.fillStyle = cloth; ctx.beginPath(); ctx.moveTo(-3.5, y); ctx.lineTo(3.5, y); ctx.lineTo(3, y + 8); ctx.lineTo(-1, y + 9); ctx.closePath(); ctx.fill();
  ctx.fillStyle = SKIN_D; ctx.fillRect(-1, y + 8, 2.4, 3);
  // manto
  const g = ctx.createLinearGradient(-6, 0, 6, 0); g.addColorStop(0, '#f1ebdd'); g.addColorStop(1, '#bdb5a3');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-6, y + 1); ctx.lineTo(-4.5, y - 13); ctx.lineTo(4.5, y - 13); ctx.lineTo(6, y + 1); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,20,0.3)'; ctx.lineWidth = 0.6; ctx.stroke();
  ctx.fillStyle = cloth; ctx.beginPath(); ctx.moveTo(-5, y - 4); ctx.lineTo(5, y - 4); ctx.lineTo(5.4, y - 1); ctx.lineTo(-5.4, y - 1); ctx.closePath(); ctx.fill();
  // cabeça e pano
  ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(0, y - 17, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ece6d8'; ctx.beginPath(); ctx.ellipse(0, y - 19.6, 4.2, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(40,30,20,0.3)'; ctx.lineWidth = 0.5; ctx.stroke();
  if (!back) { ctx.fillStyle = '#ece6d8'; ctx.beginPath(); ctx.moveTo(-3.4, y - 16); ctx.quadraticCurveTo(-4.6, y - 11, -5.4, y - 9.5); ctx.lineTo(-2.4, y - 13.5); ctx.closePath(); ctx.fill(); }
  // lança e escudo
  ctx.strokeStyle = '#3f2c1a'; ctx.lineWidth = 1.3;
  const ax = attack ? 14 : 8, ay = attack ? y - 8 : y - 26, bx = attack ? -9 : 7, by = attack ? y - 6 : y + 8;
  line(ctx, bx, by, ax + (attack ? 12 : 3), ay - (attack ? 0 : 10));
  ctx.fillStyle = '#868b90'; const tx = ax + (attack ? 12 : 3), ty = ay - (attack ? 0 : 10);
  ctx.beginPath(); if (attack) { ctx.moveTo(tx + 6, ty); ctx.lineTo(tx, ty - 1.8); ctx.lineTo(tx, ty + 1.8); } else { ctx.moveTo(tx + 1.4, ty - 6); ctx.lineTo(tx - 1.3, ty); ctx.lineTo(tx + 1.8, ty + 0.6); } ctx.closePath(); ctx.fill();
  if (!back || front) {
    ctx.fillStyle = '#8c6438'; ctx.beginPath(); ctx.ellipse(-6.5, y - 7, 4.4, 5.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = cloth; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#d8b880'; ctx.beginPath(); ctx.arc(-6.5, y - 7, 1.2, 0, Math.PI * 2); ctx.fill();
  }
}

export function horsemanKey(o) { return `horseman:${o.hurt?1:0}:${o.dir | 0}:${o.anim}:${o.frame | 0}:${o.color || '-'}:${o.variant | 0}`; }
export const HORSEMAN_BOX = { x0: -52, y0: -90, x1: 52, y1: 40 };

// o: { dir, anim (idle, walk, run, attack, die), frame, color (a cloth é a cor da facção), variant (pelagem) }
export function drawHorseman(ctx, o) {
  if(hasMaliAsset('cavalry'))shadow(ctx,1,2,o.anim==='die'?27:22,5,.18);
  if(drawMaliPose(ctx,'cavalry',(o.dir||0)&7,cavalryColumn(o),68,62,2,o.dye?{...o.dye,skin:undefined}:null))return true;
  const [view, flip] = VIEW[(o.dir || 0) & 7], c = HORSE[(o.variant | 0) % 3], cloth = o.color || '#3f5f92';
  ctx.save();
  if (o.anim === 'die') {
    const t = Math.min(1, (o.frame || 0) / 4);
    ctx.scale(flip, 1); shadow(ctx, 0, 1, 20, 5, 0.2);
    ctx.translate(-3 * t, -2 * t); ctx.rotate(t * 1.45); ctx.translate(0, 0);
    const saddle=horseBody(ctx, view, 0, c, false);
    rider(ctx,view,saddle-1,cloth,false);
    ctx.restore();
    return true;
  }
  ctx.scale(flip, 1);
  shadow(ctx, 0, 0, view === 2 || view === 3 ? 9 : 18, view === 2 || view === 3 ? 4 : 4.6, 0.2);
  const moving = o.anim === 'walk' || o.anim === 'run', attack = o.anim === 'attack' && (o.frame | 0) % 6 >= 1 && (o.frame | 0) % 6 <= 3;
  const step = moving ? Math.sin(((o.frame || 0) / 12) * Math.PI * 2) : 0;
  const y = horseBody(ctx, view, step, c, attack) - (moving ? Math.abs(step) * 0.8 : 0);
  rider(ctx, view, y - 1, cloth, attack);
  if (view === 2) horseHead(ctx, c);
  ctx.restore();
  return true;
}

// Retrato pequeno das figuras do capítulo (botões e painel).
const thumbs = new Map();
export function sahelThumbnail(type, color) {
  const key = type + ':' + (color || '-');
  if (thumbs.has(key)) return thumbs.get(key);
  const c = document.createElement('canvas');
  c.width=c.height=288;
  const x = c.getContext('2d');x.scale(3,3);
  if(type==='slinger'){x.translate(48,84);x.scale(2,2);drawMaliPose(x,'slinger-walk',1,1,40,36,1);}
  else if (type === 'horseman') { x.translate(46, 86); x.scale(1.2, 1.2); drawHorseman(x, { dir: 0, anim: 'idle', frame: 0, color }); }
  else if (type === 'pirogue' || type === 'boat') { x.translate(48, 62); x.scale(1.4, 1.4); paintPirogue(x, {dir:1,cargo:'salt',color}); }
  else { x.translate(44, 88); x.scale(1.25, 1.25); paintCamel(x, {dir:1,frame:0,cargo:'salt',color}); }
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

export { mix };

// Retrato de uma construção de banco, para os botões de Construir.
const buildingThumbs = new Map();
export function bancoThumbnail(type) {
  if (!PAINT[type]) return null;
  if (buildingThumbs.has(type)) return buildingThumbs.get(type);
  const size = type === 'center' || type === 'barracks' || type === 'mosque' ? 3 : type === 'city' ? 4 : 2;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 112;
  const x = c.getContext('2d'), k = Math.min(1.5, 96 / (size * TW));
  x.translate(64, 80); x.scale(k, k);
  x.lineJoin = 'round'; x.lineCap = 'round';
  paintBanco(x,{type,size},{complete:true,progress:1,color:'#8a7a55',shape:'square'});
  const url = c.toDataURL();
  buildingThumbs.set(type, url);
  return url;
}

// Utilidades de desenho compartilhadas pela arte procedural (sprites.js, figures.js).
// Tudo em "px de sprite" ou de tela, conforme a transformação ativa no contexto.

export const SKIN = '#b57d55', SKIN_D = '#8e5d3c', HAIR = '#2a1c12', CLOTH = '#e6dab8';
export const OUT = 'rgba(28,18,8,0.6)';

// Componentes de uma cor '#rrggbb' ou 'rgb(r,g,b)'.
export function rgb(c) {
  if (c[0] === '#') { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  const m = c.match(/[\d.]+/g);
  return m ? m.slice(0, 3).map(Number) : [0, 0, 0];
}
export function shade(c, f) {
  const [r, g, b] = rgb(c).map((v) => Math.min(255, Math.max(0, Math.round(v * f))));
  return `rgb(${r},${g},${b})`;
}
export function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`;
}

// Marcador do dono: quadrado (Lagash) ou triângulo (Umma), com contorno. Com dez cidades (rodada 33), também hexágono,
// estrela, cruz, pentágono e ampulheta, para que forma e cor separem as cidades mesmo para quem não distingue as cores.
const regular = (ctx, x, y, r, n, rot = -Math.PI / 2, inner = 0) => {
  const m = inner ? 2 * n : n;
  for (let i = 0; i < m; i++) { const a = rot + i * 2 * Math.PI / m, rr = inner && i % 2 ? inner : r; i ? ctx.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)) : ctx.moveTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
  ctx.closePath();
};
export function marker(ctx, x, y, shape, color, s = 5) {
  // Complex silhouettes need a little more area at tactical scale.
  if(['hexagon','pentagon','star','cross','hourglass','chevron'].includes(shape))s=Math.max(s,3.2);
  ctx.save();if(s<=3){s*=.82;ctx.globalAlpha*=.82;}
  const enamel=ctx.createLinearGradient(x-s,y-s,x+s,y+s);
  enamel.addColorStop(0,mix(color,'#e7dbc1',.24));enamel.addColorStop(.45,color);enamel.addColorStop(1,shade(color,.72));
  ctx.fillStyle = enamel;
  ctx.strokeStyle = 'rgba(43,37,25,.9)';
  ctx.lineWidth = .7;
  ctx.beginPath();
  if (shape === 'hexagon') regular(ctx, x, y, s, 6, 0);
  else if (shape === 'pentagon') regular(ctx, x, y, s * 1.05, 5);
  else if (shape === 'star') regular(ctx, x, y, s * 1.15, 5, -Math.PI / 2, s * 0.5);
  else if (shape === 'cross') { const t = s * 0.38; ctx.moveTo(x - t, y - s); ctx.lineTo(x + t, y - s); ctx.lineTo(x + t, y - t); ctx.lineTo(x + s, y - t); ctx.lineTo(x + s, y + t); ctx.lineTo(x + t, y + t); ctx.lineTo(x + t, y + s); ctx.lineTo(x - t, y + s); ctx.lineTo(x - t, y + t); ctx.lineTo(x - s, y + t); ctx.lineTo(x - s, y - t); ctx.lineTo(x - t, y - t); ctx.closePath(); }
  else if (shape === 'hourglass') { ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y - s); ctx.lineTo(x + s * 0.2, y); ctx.lineTo(x + s, y + s); ctx.lineTo(x - s, y + s); ctx.lineTo(x - s * 0.2, y); ctx.closePath(); }
  else if(shape==='diamond'){ctx.moveTo(x,y-s);ctx.lineTo(x+s,y);ctx.lineTo(x,y+s);ctx.lineTo(x-s,y);ctx.closePath();}
  else if(shape==='chevron'){ctx.moveTo(x-s,y+s*.7);ctx.lineTo(x,y-s);ctx.lineTo(x+s,y+s*.7);ctx.lineTo(x,y);ctx.closePath();}
  else if (shape === 'triangle') {
    ctx.moveTo(x, y - s); ctx.lineTo(x + s, y + s * 0.8); ctx.lineTo(x - s, y + s * 0.8); ctx.closePath();
  } else if (shape === 'circle') {
    ctx.arc(x, y, s, 0, Math.PI * 2);
  } else {
    // A small chamfer preserves the square faction silhouette without a flat UI pixel.
    const r=s*.8,b=s*.24;ctx.moveTo(x-r+b,y-r);ctx.lineTo(x+r-b,y-r);ctx.lineTo(x+r,y-r+b);ctx.lineTo(x+r,y+r-b);ctx.lineTo(x+r-b,y+r);ctx.lineTo(x-r+b,y+r);ctx.lineTo(x-r,y+r-b);ctx.lineTo(x-r,y-r+b);ctx.closePath();
  }
  ctx.fill(); ctx.stroke();ctx.restore();
}

// Bandeira animada: mastro e pano ondulando (phase em radianos).
export function flag(ctx, x, y, shape, color, h, phase = 0) {
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke();
  const top = y - h, n = 5;
  const wave = (i) => Math.sin(phase + i * 0.9) * 1.1 * (i / n);
  const cloth=ctx.createLinearGradient(x,top,x+10,top+7);cloth.addColorStop(0,shade(color,1.14));cloth.addColorStop(.5,color);cloth.addColorStop(1,shade(color,.72));
  ctx.fillStyle = cloth; ctx.strokeStyle = 'rgba(35,31,22,.8)'; ctx.lineWidth = .55;
  ctx.beginPath();
  if (shape === 'triangle') {
    ctx.moveTo(x, top);
    for (let i = 1; i <= n; i++) ctx.lineTo(x + 11 * i / n, top + 4 * i / n + wave(i));
    for (let i = n - 1; i >= 1; i--) ctx.lineTo(x + 11 * i / n, top + 8 - 4 * i / n + wave(i));
    ctx.lineTo(x, top + 8);
  } else {
    ctx.moveTo(x, top);
    for (let i = 1; i <= n; i++) ctx.lineTo(x + 10 * i / n, top + wave(i));
    for (let i = n; i >= 1; i--) ctx.lineTo(x + 10 * i / n, top + 7 + wave(i));
    ctx.lineTo(x, top + 7);
  }
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

export function shadow(ctx, x, y, rx, ry, a = 0.22) {
  if(rx<=0||ry<=0)return;
  ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(-.1,-.1,0,0,0,1);
  g.addColorStop(0,`rgba(24,22,18,${Math.min(.6,a*1.2)})`);g.addColorStop(.65,`rgba(24,22,18,${a*.65})`);g.addColorStop(1,'rgba(24,22,18,0)');
  ctx.fillStyle=g;
  ctx.beginPath(); ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
}

export function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

export function line(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }

// Chama de fogo (px de tela ou de sprite): gota tremulante, do laranja ao amarelo.
export function flame(ctx, x, y, h, phase) {
  const w = h * 0.42, sway = Math.sin(phase * 1.7) * w * 0.35, tip = h * (0.85 + 0.15 * Math.sin(phase * 2.3));
  const g = ctx.createLinearGradient(0, y, 0, y - tip);
  g.addColorStop(0, 'rgba(255,120,30,0.95)'); g.addColorStop(0.5, 'rgba(255,190,60,0.9)'); g.addColorStop(1, 'rgba(255,240,170,0.2)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w, y);
  ctx.quadraticCurveTo(x - w * 1.1, y - tip * 0.45, x + sway, y - tip);
  ctx.quadraticCurveTo(x + w * 1.1, y - tip * 0.45, x + w, y);
  ctx.closePath(); ctx.fill();
}



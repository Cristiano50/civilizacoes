import {paintChipsArt,chipsArtRevision} from './chips-art.js';
// Capítulo 8 (rodada 50): a Fábrica de chips, o Reservatório e o lote de lâminas, desenhados por código, os mesmos para
// Taiwan e a Coreia (core/chips.js). A fábrica é o prédio comprido e branco da sala limpa, com a faixa de vidro, as
// máquinas de ar no telhado, as chaminés de exaustão e os tanques de química ao lado; a obra sobe em estrutura de aço. O
// reservatório é o espelho de água num dique de terra, com a torre de tomada e a tubulação até a borda. O lote aparece
// só no botão: a lâmina redonda com a grade dos chips e o nome do nó. O desenho só lê o estado.

import { shade, mix, marker, poly } from './paint.js';
import { iso, TW, TH } from './iso.js';

export const CHIPS_BUILDINGS = ['fab', 'reservoir'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const tiles = (x, y) => iso(x, y);

function fillPoly(ctx, pts, fill, stroke, w = 0.6) {
  poly(ctx, pts);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = w; ctx.stroke(); }
}

// Uma caixa em tiles (x0..x1, y0..y1) com altura h px: as duas faces da frente e o teto.
function isoBox(ctx, x0, x1, y0, y1, h, colL, colR, top, line = 'rgba(40,44,48,0.55)') {
  const t0 = tiles(x0, y0), r0 = tiles(x1, y0), b0 = tiles(x1, y1), l0 = tiles(x0, y1), up = (p) => ({ x: p.x, y: p.y - h });
  fillPoly(ctx, [l0, b0, up(b0), up(l0)], colL, line);
  fillPoly(ctx, [b0, r0, up(r0), up(b0)], colR, line);
  fillPoly(ctx, [up(t0), up(r0), up(b0), up(l0)], top, line);
  return { t0, r0, b0, l0, up };
}

// O pátio de concreto (s tiles); antes de um terço da obra, a terra batida com o cordel nas estacas.
function slab(ctx, s, done, col) {
  const c = s / 2, pad = [tiles(0.06 - c, 0.06 - c), tiles(c - 0.06, 0.06 - c), tiles(c - 0.06, c - 0.06), tiles(0.06 - c, c - 0.06)];
  fillPoly(ctx, pad, done < 0.3 ? '#8a7656' : col, 'rgba(70,66,56,0.6)', 1);
  if (done >= 0.3) {
    ctx.strokeStyle = 'rgba(80,78,70,0.25)'; ctx.lineWidth = 0.6;
    for (const t of [-0.75, 0, 0.75]) { const a = tiles(t, -c + 0.1), b2 = tiles(t, c - 0.1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b2.x, b2.y); ctx.stroke(); }
  } else {
    const cc = [tiles(-c + 0.2, -c + 0.2), tiles(c - 0.2, -c + 0.2), tiles(c - 0.2, c - 0.2), tiles(-c + 0.2, c - 0.2)];
    ctx.strokeStyle = 'rgba(235,225,200,0.8)'; ctx.lineWidth = 0.7; poly(ctx, cc.map((p) => ({ x: p.x, y: p.y - 5 }))); ctx.stroke();
  }
}

// A faixa entre dois cantos de baixo de uma face, de h0 a h1 px de altura.
function band(ctx, a, b, h0, h1, fill) {
  fillPoly(ctx, [{ x: a.x, y: a.y - h0 }, { x: b.x, y: b.y - h0 }, { x: b.x, y: b.y - h1 }, { x: a.x, y: a.y - h1 }], fill, null);
}

function paintFab(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const done = o.complete ? 1 : clamp(prog, 0.08, 1), dmg = o.complete ? o.dmg | 0 : 0, owner = o.color || '#406e91';
  slab(ctx, s, done, '#b4b2a8');
  if (done < 0.3) { if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, 3.4); return; }
  const k = o.complete ? 1 : clamp((done - 0.3) / 0.7, 0.05, 1);
  // os tanques de química e de gases, atrás à direita
  for (const [x, y] of [[1.0, -1.05], [1.25, -0.7]]) {
    const p = tiles(x, y), h = 18 * Math.min(1, k * 1.6);
    const g = ctx.createLinearGradient(p.x - 6, 0, p.x + 6, 0); g.addColorStop(0, '#eef0ee'); g.addColorStop(1, '#9ea4a6');
    ctx.fillStyle = g; ctx.fillRect(p.x - 5.5, p.y - h, 11, h);
    ctx.fillStyle = '#dfe3e2'; ctx.beginPath(); ctx.ellipse(p.x, p.y - h, 5.5, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(60,66,70,0.5)'; ctx.lineWidth = 0.5; ctx.strokeRect(p.x - 5.5, p.y - h, 11, h);
  }
  // o prédio da sala limpa: comprido, baixo e branco; o andar das máquinas por cima, recuado
  const H1 = 20 * k, H2 = 9 * clamp((k - 0.55) / 0.45, 0, 1);
  const wallL = dmg >= 2 ? '#a9aaa4' : '#eceeea', wallR = dmg >= 2 ? '#8c8d88' : '#c8cccb', roof = dmg >= 2 ? '#9a9b96' : '#dcdfdc';
  if (!o.complete) {   // a estrutura de aço que sobe com a obra
    const b = isoBox(ctx, -1.25, 0.95, -0.55, 1.2, H1, 'rgba(120,130,138,0.25)', 'rgba(110,120,128,0.22)', 'rgba(150,158,164,0.2)', 'rgba(70,80,88,0.7)');
    ctx.strokeStyle = 'rgba(70,80,88,0.75)'; ctx.lineWidth = 0.7;
    for (let i = 0; i <= 6; i++) { const t = i / 6, x = lerp(b.l0.x, b.b0.x, t), y = lerp(b.l0.y, b.b0.y, t); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H1); ctx.stroke(); }
    for (let i = 0; i <= 4; i++) { const t = i / 4, x = lerp(b.b0.x, b.r0.x, t), y = lerp(b.b0.y, b.r0.y, t); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - H1); ctx.stroke(); }
    if (k < 0.85) { if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, 3.4); return; }
  }
  const main = isoBox(ctx, -1.25, 0.95, -0.55, 1.2, H1, wallL, wallR, roof);
  if (H1 >= 19) {
    // a faixa de vidro azul da sala limpa, de ponta a ponta das duas faces, e a faixa do dono logo abaixo do teto
    band(ctx, main.l0, main.b0, 7, 12, dmg >= 2 ? 'rgba(60,70,80,0.8)' : 'rgba(64,112,150,0.85)');
    band(ctx, main.b0, main.r0, 7, 12, dmg >= 2 ? 'rgba(50,60,70,0.8)' : 'rgba(52,94,128,0.85)');
    band(ctx, main.l0, main.b0, H1 - 3.2, H1 - 1, owner);
    band(ctx, main.b0, main.r0, H1 - 3.2, H1 - 1, shade(owner, 0.82));
    // os montantes entre os vidros
    ctx.strokeStyle = 'rgba(230,234,232,0.85)'; ctx.lineWidth = 0.6;
    for (let i = 1; i < 10; i++) { const t = i / 10, x = lerp(main.l0.x, main.b0.x, t), y = lerp(main.l0.y, main.b0.y, t); ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x, y - 12); ctx.stroke(); }
    // a porta das docas de carga na face da direita
    const d0 = { x: lerp(main.b0.x, main.r0.x, 0.55), y: lerp(main.b0.y, main.r0.y, 0.55) }, d1 = { x: lerp(main.b0.x, main.r0.x, 0.75), y: lerp(main.b0.y, main.r0.y, 0.75) };
    band(ctx, d0, d1, 0, 5.5, '#6c7276');
  }
  if (H2 > 0.5) {
    const top = isoBox(ctx, -0.95, 0.65, -0.3, 0.95, H2, '#d6d9d6', '#b5b9b8', '#c9ccc9');
    // as máquinas de ar no telhado do andar de cima: caixas com o ventilador
    if (H2 >= 8.5) for (const [x, y] of [[-0.6, 0.0], [-0.1, 0.0], [0.4, 0.0], [-0.6, 0.55], [-0.1, 0.55], [0.4, 0.55]]) {
      const p = top.up(tiles(x, y));
      ctx.fillStyle = '#9fa5a7'; ctx.fillRect(p.x - 4, p.y - 4, 8, 4);
      ctx.fillStyle = '#767c7f'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 4, 3, 1.3, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  // as duas chaminés de exaustão, finas, com o anel do dono
  if (k > 0.6) for (const [x, y, h] of [[-1.0, -0.4, 40], [-0.75, -0.42, 34]]) {
    const p = tiles(x, y), hh = h * clamp((k - 0.6) / 0.4, 0, 1);
    const g = ctx.createLinearGradient(p.x - 2, 0, p.x + 2, 0); g.addColorStop(0, '#e4e6e3'); g.addColorStop(1, '#9ca1a2');
    ctx.fillStyle = g; ctx.fillRect(p.x - 2, p.y - H1 - hh, 4, hh);
    if (hh > h * 0.9) { ctx.fillStyle = owner; ctx.fillRect(p.x - 2.2, p.y - H1 - hh + 3, 4.4, 2); ctx.fillStyle = '#5a5f61'; ctx.fillRect(p.x - 2.2, p.y - H1 - hh, 4.4, 1.4); }
  }
  if (dmg >= 1) {   // as rachaduras na parede
    ctx.strokeStyle = 'rgba(30,26,20,0.7)'; ctx.lineWidth = 0.8;
    let x = lerp(main.l0.x, main.b0.x, 0.3), y = lerp(main.l0.y, main.b0.y, 0.3) - H1 + 2; ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) { x += j % 2 ? 1.8 : -1.2; y += 4.2; ctx.lineTo(x, y); } ctx.stroke();
  }
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
}

function paintReservoir(ctx, s, o, prog) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const done = o.complete ? 1 : clamp(prog, 0.08, 1), c = s / 2;
  // o dique de terra em volta, mais alto na frente
  const outer = [tiles(0.04 - c, 0.04 - c), tiles(c - 0.04, 0.04 - c), tiles(c - 0.04, c - 0.04), tiles(0.04 - c, c - 0.04)];
  fillPoly(ctx, outer, '#8f8a62', 'rgba(70,64,40,0.6)', 1);
  const inner = [tiles(0.3 - c, 0.3 - c), tiles(c - 0.3, 0.3 - c), tiles(c - 0.3, c - 0.3), tiles(0.3 - c, c - 0.3)];
  if (done < 0.5) {   // a escavação
    fillPoly(ctx, inner, '#7a6446', 'rgba(60,46,30,0.6)', 0.8);
    if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, 3.4);
    return;
  }
  const level = o.complete ? 1 : clamp((done - 0.5) / 0.5, 0, 1);
  fillPoly(ctx, inner, '#6f6a48', null);
  const water = inner.map((p, i) => ({ x: p.x * (0.7 + 0.3 * level), y: p.y * (0.7 + 0.3 * level) + 1.5 }));
  const g = ctx.createLinearGradient(0, water[0].y, 0, water[2].y); g.addColorStop(0, '#5f9fc0'); g.addColorStop(1, '#2f6f95');
  fillPoly(ctx, water, g, 'rgba(230,240,245,0.5)', 0.6);
  ctx.strokeStyle = 'rgba(235,245,250,0.55)'; ctx.lineWidth = 0.7;   // os reflexos
  for (const [x, y, w] of [[-0.3, 0.1, 6], [0.2, -0.2, 5], [0.1, 0.35, 4]]) { const p = tiles(x, y); ctx.beginPath(); ctx.moveTo(p.x - w, p.y); ctx.lineTo(p.x + w, p.y); ctx.stroke(); }
  // a torre de tomada de água, de concreto, com a passarela até o dique
  const t = tiles(0.35, 0.35), h = 13;
  ctx.strokeStyle = '#8c8c84'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(t.x, t.y - h + 2); ctx.lineTo(tiles(c - 0.15, c - 0.15).x, tiles(c - 0.15, c - 0.15).y - 4); ctx.stroke();
  const gb = ctx.createLinearGradient(t.x - 4, 0, t.x + 4, 0); gb.addColorStop(0, '#d8d8d0'); gb.addColorStop(1, '#94948c');
  ctx.fillStyle = gb; ctx.fillRect(t.x - 4, t.y - h, 8, h);
  ctx.fillStyle = o.color || '#406e91'; ctx.fillRect(t.x - 4.2, t.y - h - 2, 8.4, 2.4);
  ctx.strokeStyle = 'rgba(60,60,54,0.55)'; ctx.lineWidth = 0.5; ctx.strokeRect(t.x - 4, t.y - h, 8, h);
  if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
}

export function paintChipsBuilding(ctx, b, o, prog) {
  if(paintChipsArt(ctx,b.type,b.size||3,{...o,progress:prog})){if(!o.hideMarker)marker(ctx,0,(b.size||3)*TH*.48-4,o.shape,o.color,3.4);return true;}
  if (b.type === 'fab') { paintFab(ctx, b.size || 3, o, prog); return true; }
  if (b.type === 'reservoir') { paintReservoir(ctx, b.size || 2, o, prog); return true; }
  return false;
}

// A ruína: o pátio com os tocos da estrutura; o reservatório vazio, com a lama no fundo.
export function paintChipsRubble(ctx, type, s, o = {}) {
  if(paintChipsArt(ctx,type,s,{...o,ruin:true}))return true;
  if (type === 'fab') {
    slab(ctx, s, 1, '#7c7a72');
    ctx.strokeStyle = 'rgba(60,64,66,0.8)'; ctx.lineWidth = 1.1;
    for (const [x, y, h] of [[-1.1, 1.0, 9], [-0.4, 1.1, 6], [0.4, 1.0, 11], [0.85, 0.2, 7], [0.85, -0.4, 5]]) { const p = tiles(x, y); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 1, p.y - h); ctx.stroke(); }
    return true;
  }
  if (type === 'reservoir') {
    const c = s / 2;
    fillPoly(ctx, [tiles(0.04 - c, 0.04 - c), tiles(c - 0.04, 0.04 - c), tiles(c - 0.04, c - 0.04), tiles(0.04 - c, c - 0.04)], '#7f7a56', 'rgba(60,56,36,0.6)', 1);
    fillPoly(ctx, [tiles(0.3 - c, 0.3 - c), tiles(c - 0.3, 0.3 - c), tiles(c - 0.3, c - 0.3), tiles(0.3 - c, c - 0.3)], '#5d5038', null);
    return true;
  }
  return false;
}

// Rodada 51: o totem na calçada da sede pintada (a do campus do capítulo 7), com "semicondutor" na escrita de cada lado
// (data/factions.json, sign: 半導體 em Taiwan, 반도체 na Coreia), de cima para baixo, no painel da cor do dono.
const HANGUL = /[가-힯]/;
const SIGN_FONT = { ko: '"Malgun Gothic","Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR",sans-serif', zh: '"Microsoft JhengHei","PingFang TC","Noto Sans CJK TC","Noto Sans TC",sans-serif' };
export function paintChipSign(ctx, b, o) {
  if (!o.sign || o.ruin || o.complete === false || (o.dmg | 0) >= 2) return false;
  const s = b.size || 3, ox = s * 0.25, oy = s / 2 + 0.3, L = 0.44, T = 0.11, H = 31, owner = o.color || '#406e91';
  ctx.save(); ctx.lineJoin = 'round';
  isoBox(ctx, ox - L / 2 - 0.06, ox + L / 2 + 0.06, oy - T / 2 - 0.06, oy + T / 2 + 0.06, 2.6, '#a9a79c', '#8f8d84', '#c3c1b5', 'rgba(60,58,50,0.5)');
  const lift = (p, h) => ({ x: p.x, y: p.y - 2.6 - h });
  const l0 = tiles(ox - L / 2, oy + T / 2), b0 = tiles(ox + L / 2, oy + T / 2), r0 = tiles(ox + L / 2, oy - T / 2), t0 = tiles(ox - L / 2, oy - T / 2);
  fillPoly(ctx, [lift(l0, 0), lift(b0, 0), lift(b0, H), lift(l0, H)], shade(owner, 0.62), 'rgba(20,24,28,0.6)', 0.5);
  fillPoly(ctx, [lift(b0, 0), lift(r0, 0), lift(r0, H), lift(b0, H)], shade(owner, 0.42), 'rgba(20,24,28,0.6)', 0.5);
  fillPoly(ctx, [lift(t0, H), lift(r0, H), lift(b0, H), lift(l0, H)], mix(owner, '#ffffff', 0.35), 'rgba(20,24,28,0.6)', 0.5);
  // o friso claro e as letras, no plano da face da frente (x avança meio pixel para baixo a cada pixel)
  const face = (u, h) => ({ x: lerp(l0.x, b0.x, u), y: lerp(l0.y, b0.y, u) - 2.6 - h });
  fillPoly(ctx, [face(0.1, 2), face(0.9, 2), face(0.9, H - 2), face(0.1, H - 2)], shade(owner, 0.5), null);
  const mid = face(0.5, 0), chars = [...o.sign].slice(0, 4), step = (H - 7) / chars.length;
  ctx.transform(1, 0.5, 0, 1, mid.x, mid.y);
  ctx.font = `bold ${Math.min(7, step)}px ${HANGUL.test(o.sign) ? SIGN_FONT.ko : SIGN_FONT.zh}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6f2e4';
  chars.forEach((ch, i) => ctx.fillText(ch, 0, -H + 4.5 + step * (i + 0.5)));
  ctx.restore();
  return true;
}

// O nome do nó de um lote pelo id (chip1um, chip800, chip7...): para o botão, sem precisar dos dados.
export function lotNode(type) {
  const m = /^chip(\d+)(um)?$/.exec(type || '');
  return m ? m[1] + (m[2] ? ' µm' : ' nm') : '';
}

const thumbs = new Map();
// Miniaturas do menu de obras e dos botões de treino: a fábrica, o reservatório e a lâmina do lote.
export function chipsThumbnail(type, color, shape) {
  const lot = /^chip\d/.test(type || '');
  if (!lot && !CHIPS_BUILDINGS.includes(type)) return null;
  const key = chipsArtRevision()+':'+type + ':' + (color || '') + ':' + (shape || '');
  if (thumbs.has(key)) return thumbs.get(key);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 288;
  const x = c.getContext('2d'); x.scale(3, 3);
  const o = { color: color || '#406e91', shape: shape || 'square', complete: true, progress: 1, hideMarker: true };
  if (type === 'fab') { x.translate(48, 66); x.scale(0.62, 0.62); paintChipsBuilding(x,{type:'fab',size:3},o,1); }
  else if (type === 'reservoir') { x.translate(48, 58); x.scale(0.95, 0.95); paintChipsBuilding(x,{type:'reservoir',size:2},o,1); }
  else paintWafer(x, lotNode(type), o.color);
  const url = c.toDataURL();
  thumbs.set(key, url);
  return url;
}

// A lâmina de silício: o disco espelhado, o entalhe, a grade de chips e o nome do nó.
function paintWafer(x, node, color) {
  x.save(); x.translate(48, 44);
  const g = x.createRadialGradient(-10, -12, 4, 0, 0, 34); g.addColorStop(0, '#e9edf2'); g.addColorStop(0.5, '#a9b3c2'); g.addColorStop(1, '#6d7889');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, 32, 0, Math.PI * 2); x.fill();
  x.save(); x.beginPath(); x.arc(0, 0, 29, 0, Math.PI * 2); x.clip();
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const cx = i * 5.6, cy = j * 5.6;
    if (Math.hypot(cx, cy) > 27) continue;
    const hue = (i * 7 + j * 13) % 3;
    x.fillStyle = hue === 0 ? 'rgba(120,70,170,0.55)' : hue === 1 ? 'rgba(60,140,170,0.55)' : 'rgba(170,120,60,0.45)';
    x.fillRect(cx - 2.4, cy - 2.4, 4.8, 4.8);
  }
  x.restore();
  x.fillStyle = '#2a2f36'; x.beginPath(); x.arc(0, 32, 2.6, Math.PI, 0); x.fill();   // o entalhe
  x.strokeStyle = 'rgba(40,46,56,0.7)'; x.lineWidth = 0.8; x.beginPath(); x.arc(0, 0, 32, 0, Math.PI * 2); x.stroke();
  x.restore();
  if (node) {
    x.font = 'bold 13px "Segoe UI", sans-serif'; x.textAlign = 'center';
    x.lineWidth = 3; x.strokeStyle = '#1c2026'; x.strokeText(node, 48, 90);
    x.fillStyle = color ? mix(color, '#ffffff', 0.62) : '#f2f4f6'; x.fillText(node, 48, 90);
  }
}

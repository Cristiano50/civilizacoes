import {chipsArtRevision} from './chips-art.js';
import {coldwarArtRevision,paintSettlement} from './coldwar-art.js';
import {aviationRevision} from './aviation-art.js';
import {paintWarStructure,warRevision,warReady} from './greatwar-art.js';
import {paintFoundation,paintEntranceWear} from './foundation.js';
import {paintModern,modernRevision,modernReady} from './modern-art.js';
import {paintRegionalCycle} from './regional-units.js';
import {paintPaintedBuilding,paintedBuildingReady} from './painted-art.js';
import {paintRegionalPose,regionalRevision,regionalPoseTop,regionalReady} from './regional-units.js';
import {paintHoldCargo,cargoColumn} from './transport-detail.js';
import {paintNature,natureRevision} from './nature-art.js';
import {residenceReady} from './residence-art.js';
import {drawMaliPose} from './mali-art.js';
import {drawFortification} from './fortifications.js';
import { paintBanco, paintSahelNode, SAHEL_NODE_BOX } from './sahel.js';
import { paintCoast } from './coast.js';
import { paintNihon } from './nihon.js';
import { paintIndustrial, paintIndustrialNode, INDUSTRIAL_NODE_BOX } from './industrial.js';
import { paintMotorNode, MOTOR_NODE_BOX } from './motor.js';   // era 7 (rodada 40): o poço de petróleo
import { paintWarBuilding } from './greatwar.js';   // era 8 (rodada 41): o Campo de aviação, a trincheira e o arame
import { paintAviationBuilding, paintAviationRubble, RADAR_BOX, RADAR_FIRE } from './aviation.js';   // era 9 (rodada 43): a Estação de radar
import { paintColdWarBuilding, paintColdWarRubble, paintColdWarNode, LAUNCH_BOX, PLANT_BOX, LAUNCH_FIRE, PLANT_FIRE, COLDWAR_NODE_BOX } from './coldwar.js';   // era 10 (rodada 44): a Base de lançamento, a Usina nuclear e a mina de urânio
import {drawExpansion,expansionFrame,hasExpansion} from './expansion-art.js';
import {drawBearer,drawTowerSheet} from './villager.js';
// Arte procedural do protótipo (sem arquivos de imagem; ver docs/RECURSOS.md).
// Cada figura é desenhada uma vez por variação e escala de tela (zoom × densidade de
// pixels) num canvas próprio e depois só copiada, pixel a pixel. As funções paint*
// desenham em "px de sprite": a unidade é o px de tela com zoom 1, a origem é o ponto de
// apoio da figura (pés da pessoa, centro do terreno da construção) e y cresce para baixo.
// Luz vinda de cima e da esquerda; contornos escuros para a silhueta ler sobre o terreno.
// Cada desenho combina cor do dono + forma do marcador (quadrado/triângulo), para que a
// identificação não dependa só de cor. Animações são quadros distintos (chaves próprias);
// o renderizador escolhe direção e quadro pela distância percorrida ou pelo tempo.
// Pessoas, carro e animais (esqueleto 3D em 8 direções) estão em figures.js; aqui ficam
// a cache, as construções (com estágios de obra, dano e ruína) e os recursos naturais.
// Bandeiras, fumaça, fogo e o barco do cais não ficam no sprite: o renderizador os anima
// por quadro nos pontos dados por buildingAnchors().

import { drawScenery } from './scenery.js';
import { surfacePattern } from './materials.js';
import { iso, TW, TH } from './iso.js';
import { shade, mix, marker, flag, shadow, poly, line, OUT } from './paint.js';
import { paintChipsBuilding, paintChipsRubble, paintChipSign } from './chips.js';   // capítulo 8 (rodada 50): a Fábrica de chips e o Reservatório; rodada 51: o totem da sede

export { shade, marker, flag } from './paint.js';
export {
  FRAMES, STRIDE, TOOLS, STRIKE, DIRS, DRAWN_DIRS, dirFromDelta, drawnDir, projector,
  PERSON_BOX, PERSON_BOX_DIE, personBox, personKey, paintPerson,
  WAGON_BOX, wagonKey, paintWagon, ANIMAL_BOX, ANIMAL_FRAMES, animalKey, paintAnimal,
} from './figures.js';

const SPRITE_BUDGET = 160 * 1024 * 1024;  // memória de sprites guardados (direções × quadros × escalas)
const MAX_SIDE = 4096;                    // limite usual de um canvas; acima disso desenha direto
const MAX_SPRITE = SPRITE_BUDGET / 4;     // uma figura não toma mais que um quarto do orçamento

export const PALETTE = {
  1: { wall: '#cdb080', wallL: '#d8bc8c', wallR: '#a8885e', roof: '#e2cfa4', roofIn: '#cdb784', trim: '#8a6a45', line: 'rgba(55,35,15,0.55)' },
  2: { wall: '#e6dcc4', wallL: '#efe6d0', wallR: '#bfb094', roof: '#efe7d3', roofIn: '#d8ccb0', trim: '#8c2f22', line: 'rgba(40,30,20,0.6)' },
};

// ------------------------------------------------------------- cache de sprites

export class Sprites {
  constructor() {
    this.cache = new Map();   // chave "id@escala" → canvas (ordem = uso recente)
    this.bytes = 0;
    this.renders = 0;
    this.frameRenders = 0;    // desenhos novos neste quadro (o renderizador zera e limita)
    this.maxPerFrame = Infinity;
  }

  // Desenha a figura `key` com a origem no pixel físico (dx, dy). box: extensão da
  // figura em px de sprite; paint(ctx) desenha; face = -1 espelha; alpha = opacidade;
  // xf = { k, shear, rot }: ampliação na tela (zoom animado), inclinação (vento) e
  // rotação (queda). ctx deve estar em pixels físicos; a transformação é redefinida aqui.
  // Devolve false quando a figura ainda não está guardada e o limite de desenhos novos
  // por quadro foi atingido (nada é desenhado; o chamador pode tentar outra variação).
  draw(ctx, key, S, box, paint, dx, dy, face = 1, alpha = 1, xf = null) {
    const k = (xf && xf.k) || 1, shear = (xf && xf.shear) || 0, rot = (xf && xf.rot) || 0;
    const w = Math.ceil((box.x1 - box.x0) * S) + 2, h = Math.ceil((box.y1 - box.y0) * S) + 2;
    let c = null;
    // O teto antigo (1,6 milhão de pixels) deixava a cidade de fora a partir do zoom
    // 2,5 numa tela de densidade 2, e o centro a partir do 3,2: a construção, parada,
    // era repintada todo quadro. O orçamento em bytes já expulsa o que não cabe. O que
    // passa daqui é só uma figura grande demais para um canvas, ou sozinha maior que
    // um quarto da memória.
    const direct = w > MAX_SIDE || h > MAX_SIDE || w * h * 4 > MAX_SPRITE;
    if (!direct) {
      const id = key + '@' + S;
      c = this.cache.get(id);
      if (c) { this.cache.delete(id); this.cache.set(id, c); }
      else {
        if (this.frameRenders >= this.maxPerFrame) return false;
        this.frameRenders++;
        c = this.render(w, h, S, box, paint); this.store(id, c);
      }
    }
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.setTransform(1, 0, 0, 1, dx, dy);
    if (rot) ctx.rotate(rot);
    if (direct) {
      ctx.transform(face * S * k, 0, shear * S * k, S * k, 0, 0);
      paint(ctx);
    } else {
      ctx.transform(face * k, 0, shear * k, k, 0, 0);
      ctx.drawImage(c, -c.ox, -c.oy);
    }
    if (alpha !== 1) ctx.globalAlpha = 1;
    return true;
  }

  // Tem a figura guardada nesta escala?
  has(key, S) { return this.cache.has(key + '@' + S); }

  render(w, h, S, box, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.ox = Math.round(-box.x0 * S) + 1;
    c.oy = Math.round(-box.y0 * S) + 1;
    const ctx = c.getContext('2d');
    ctx.setTransform(S, 0, 0, S, c.ox, c.oy);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    paint(ctx);
    this.renders++;
    return c;
  }

  store(k, c) {
    this.cache.set(k, c);
    this.bytes += c.width * c.height * 4;
    for (const [key, old] of this.cache) {
      if (this.bytes <= SPRITE_BUDGET) break;
      this.cache.delete(key);
      this.bytes -= old.width * old.height * 4;
    }
  }

  clear() { this.cache.clear(); this.bytes = 0; }
}

// ------------------------------------------------------------- construções

// Cantos do quadrado (inset m tiles) no espaço do sprite (origem no centro do terreno).
function corners(s, m = 0.1) {
  const c = s / 2;
  return [iso(m - c, m - c), iso(s - m - c, m - c), iso(s - m - c, s - m - c), iso(m - c, s - m - c)];
}

// Cursos de tijolo numa parede: linhas paralelas à base e juntas verticais alternadas.
function bricks(ctx, p, q, h, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 0.8;
  ctx.beginPath();
  const course = 3.2, len = Math.hypot(q.x - p.x, q.y - p.y);
  for (let y = course, row = 0; y < h; y += course, row++) {
    ctx.moveTo(p.x, p.y - y); ctx.lineTo(q.x, q.y - y);
    const step = 7, off = row % 2 ? 3.5 : 0;
    for (let d = off + 2; d < len - 1; d += step) {
      const t = d / len, x = p.x + (q.x - p.x) * t, yy = p.y + (q.y - p.y) * t;
      ctx.moveTo(x, yy - y); ctx.lineTo(x, yy - y + course * 0.9);
    }
  }
  ctx.stroke();
}

// Pilastras (contrafortes) nas paredes, como nas fachadas de templos sumérios.
function buttresses(ctx, p, q, h, color) {
  const len = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(2, Math.round(len / 11));
  ctx.fillStyle = color;
  for (let k = 0; k < n; k++) {
    const t0 = (k + 0.3) / n, t1 = (k + 0.7) / n;
    const a = { x: p.x + (q.x - p.x) * t0, y: p.y + (q.y - p.y) * t0 }, b = { x: p.x + (q.x - p.x) * t1, y: p.y + (q.y - p.y) * t1 };
    poly(ctx, [{ x: a.x, y: a.y }, { x: b.x, y: b.y }, { x: b.x, y: b.y - h + 2 }, { x: a.x, y: a.y - h + 2 }]); ctx.fill();
  }
}

// Parede com leve degradê: mais clara em cima, mais escura junto ao chão.
function wallFill(ctx, hex, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, shade(hex, 1.04)); g.addColorStop(1, shade(hex, 0.86));
  return g;
}

// Caixa isométrica sobre os cantos c, altura h, com textura conforme a fase.
function prism(ctx, c, h, col, o = {}) {
  const [t, r, b, l] = c;
  const up = (p) => ({ x: p.x, y: p.y - h });
  ctx.fillStyle = wallFill(ctx, col.wallL, l.y - h, b.y); poly(ctx, [l, b, up(b), up(l)]); ctx.fill();
  ctx.fillStyle = wallFill(ctx, col.wallR, r.y - h, b.y); poly(ctx, [b, r, up(r), up(b)]); ctx.fill();
  if (o.stage >= 2) {
    // reboco liso com faixa pintada no alto
    if (h > 10) {
      ctx.fillStyle = col.trim;
      poly(ctx, [{ x: l.x, y: l.y - h * 0.8 }, { x: b.x, y: b.y - h * 0.8 }, { x: r.x, y: r.y - h * 0.8 }, { x: r.x, y: r.y - h * 0.9 }, { x: b.x, y: b.y - h * 0.9 }, { x: l.x, y: l.y - h * 0.9 }]); ctx.fill();
      ctx.fillStyle = 'rgba(30,20,10,0.5)';
      poly(ctx, [{ x: l.x, y: l.y - h * 0.74 }, { x: b.x, y: b.y - h * 0.74 }, { x: r.x, y: r.y - h * 0.74 }, { x: r.x, y: r.y - h * 0.77 }, { x: b.x, y: b.y - h * 0.77 }, { x: l.x, y: l.y - h * 0.77 }]); ctx.fill();
    }
    if (o.buttress) { buttresses(ctx, l, b, h, 'rgba(90,60,30,0.14)'); buttresses(ctx, b, r, h, 'rgba(255,245,230,0.16)'); }
  } else {
    bricks(ctx, l, b, h, 'rgba(70,45,20,0.2)');
    bricks(ctx, b, r, h, 'rgba(40,25,10,0.28)');
    if (o.buttress) { buttresses(ctx, l, b, h, 'rgba(90,60,30,0.16)'); buttresses(ctx, b, r, h, 'rgba(255,240,220,0.14)'); }
  }
  // Oclusão junto à base e sob a cornija acompanhando a inclinação de cada face.
  for(const [p,q] of [[l,b],[b,r]]){
    const band=Math.min(3,h*.18);
    for(const [offset,alpha] of [[0,.16],[h-band,.12]]){
      ctx.fillStyle='rgba(54,33,18,'+alpha+')';
      poly(ctx,[{x:p.x,y:p.y-offset},{x:q.x,y:q.y-offset},{x:q.x,y:q.y-offset-band},{x:p.x,y:p.y-offset-band}]);ctx.fill();
    }
  }
  // Pátina desigual do adobe e cabeças das vigas sob o beiral.
  for (const [p,q] of [[l,b],[b,r]]) {
    ctx.fillStyle = surfacePattern(ctx, 'clay'); poly(ctx,[p,q,up(q),up(p)]); ctx.fill();
    if (h < 8) continue;
    const beams = Math.max(2, Math.floor(Math.abs(q.x-p.x)/9));
    for(let j=0; j<beams; j++) {
      const u=(j+.5)/beams, x=p.x+(q.x-p.x)*u, y=p.y+(q.y-p.y)*u-h+2.5;
      ctx.fillStyle='#65452e';ctx.fillRect(x-1.2,y,2.8,2.6);
      ctx.fillStyle='#c49960';ctx.fillRect(x-1.5,y-.3,2.2,1.3);
    }
  }
  // telhado plano com parapeito; esteiras de junco por dentro
  ctx.fillStyle = col.roof; poly(ctx, [up(t), up(r), up(b), up(l)]); ctx.fill();
  if (!o.noParapet) {
    const k = 0.14, cx = t.x, cy = up(t).y + (up(b).y - up(t).y) / 2;
    const inner = [up(t), up(r), up(b), up(l)].map((p) => ({ x: cx + (p.x - cx) * (1 - k), y: cy + (p.y - cy) * (1 - k) }));
    ctx.fillStyle = col.roofIn; poly(ctx, inner); ctx.fill();
    ctx.save(); poly(ctx, inner); ctx.clip();
    ctx.strokeStyle = 'rgba(80,55,25,0.16)'; ctx.lineWidth = 0.8; ctx.beginPath();
    const w = inner[1].x - inner[3].x;
    for (let x = -w; x < w; x += 4) { ctx.moveTo(cx + x, inner[0].y - 2); ctx.lineTo(cx + x + w / 2, inner[2].y + 2); }
    ctx.stroke(); ctx.restore();
    ctx.strokeStyle = col.line; ctx.lineWidth = 0.8; poly(ctx, inner); ctx.stroke();
  }
  ctx.strokeStyle = col.line; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(up(l).x, up(l).y); ctx.lineTo(l.x, l.y); ctx.lineTo(b.x, b.y); ctx.lineTo(r.x, r.y); ctx.lineTo(up(r).x, up(r).y);
  ctx.moveTo(b.x, b.y); ctx.lineTo(up(b).x, up(b).y);
  ctx.moveTo(up(t).x, up(t).y); ctx.lineTo(up(r).x, up(r).y); ctx.lineTo(up(b).x, up(b).y); ctx.lineTo(up(l).x, up(l).y); ctx.closePath();
  ctx.stroke();
}

// Porta em arco no meio da parede esquerda (l→b), com lintel e degrau.
function door(ctx, c, h, w = 6) {
  const [, , b, l] = c;
  const mx = (l.x + b.x) / 2, my = (l.y + b.y) / 2;
  ctx.fillStyle = '#2b1c12';
  ctx.beginPath(); ctx.moveTo(mx - w / 2, my); ctx.lineTo(mx - w / 2, my - h + w / 2); ctx.arc(mx, my - h + w / 2, w / 2, Math.PI, 0); ctx.lineTo(mx + w / 2, my); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,235,200,0.35)'; ctx.lineWidth = 1; line(ctx, mx - w / 2 - 1, my - h + w / 2 - 1, mx + w / 2 + 1, my - h + w / 2 - 1 + (b.y - l.y) / (b.x - l.x) * (w + 2));
  ctx.fillStyle = 'rgba(255,240,210,0.25)'; ctx.fillRect(mx - w / 2 - 0.5, my + 0.5, w + 1, 1.4);
}

function window_(ctx, x, y) {
  ctx.fillStyle = '#2b1c12'; ctx.fillRect(x - 1.2, y - 2.2, 2.4, 3.4);
  ctx.fillStyle = 'rgba(255,240,210,0.3)'; ctx.fillRect(x - 1.6, y - 2.8, 3.2, 0.7);
}

function jar(ctx, x, y, s = 1, color = '#a86a44') {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y - 3 * s, 2.6 * s, 3.2 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = shade(color, 0.7); ctx.fillRect(x - 1.4 * s, y - 7.2 * s, 2.8 * s, 1.6 * s);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(x - 0.9 * s, y - 3.6 * s, 0.8 * s, 1.6 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(x, y - 3 * s, 2.6 * s, 3.2 * s, 0, 0, Math.PI * 2); ctx.stroke();
}

function sack(ctx, x, y, color = '#d9c080') {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y - 2.5, 3.6, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.strokeStyle = '#6a5030'; ctx.lineWidth = 1; line(ctx, x - 1.2, y - 5, x + 1.2, y - 5);
}

function logs(ctx, x, y) {
  for (let k = 0; k < 3; k++) {
    const lx = x + (k === 2 ? 2 : k * 4), ly = y - (k === 2 ? 3.4 : 0);
    ctx.strokeStyle = '#6e4b2a'; ctx.lineWidth = 3.4; line(ctx, lx, ly, lx + 9, ly - 4.5);
    ctx.fillStyle = '#c9a56e'; ctx.beginPath(); ctx.ellipse(lx, ly, 1.7, 1.8, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Escadaria frontal da base (ponto b) até o topo (tx, ty), com degraus.
function stairs(ctx, b, tx, ty, w, col) {
  ctx.fillStyle = shade(col.wallL, 0.9);
  poly(ctx, [{ x: b.x - w, y: b.y }, { x: b.x + w, y: b.y }, { x: tx + w * 0.55, y: ty }, { x: tx - w * 0.55, y: ty }]); ctx.fill();
  ctx.strokeStyle = 'rgba(50,30,10,0.4)'; ctx.lineWidth = 0.8; ctx.beginPath();
  const n = Math.max(3, Math.round((b.y - ty) / 2.6));
  for (let k = 1; k < n; k++) {
    const t = k / n, ww = w * (1 - 0.45 * t), y = b.y + (ty - b.y) * t, x = b.x + (tx - b.x) * t;
    ctx.moveTo(x - ww, y); ctx.lineTo(x + ww, y);
  }
  ctx.stroke();
}

export const WALL_H = { mosque: 30, city: 15, center: 20, house: 30, granary: 11, storehouse: 18, tablethouse: 22, barracks: 16, monument: 16, brewery: 16, workshop: 15, shrine: 13, fishery: 10, market: 14, wall: 13, gate: 15, embassy: 14 };

// Lotes pisáveis (fazenda e os campos de outro tipo): sem pátio batido nem sombra de parede.
const PLOTS = new Set(['farm', 'orchard', 'pasture']);

// Caixa da construção (px de sprite): pátio batido, terreno, paredes, estandarte e sombra.
export function buildingBox(type, s) {
  if(type==='house')return {x0:-s*TW/2-30,y0:-s*TH/2-90,x1:s*TW/2+40,y1:s*TH/2+18};
  if(type==='airfield')return {x0:-118,y0:-140,x1:118,y1:65};
  if(type==='radar')return {...RADAR_BOX};   // era 9: o mastro alto com a antena
  if(type==='launchSite')return {...LAUNCH_BOX};   // era 10: a torre de serviço e o foguete de pé
  if(type==='nuclearPlant')return {...PLANT_BOX};   // era 10: a torre de arrefecimento
  const margin=['storehouse','granary','tablethouse','workshop','barracks','shrine'].includes(type)?10:0;
  const h = (type==='embassy'?38:(WALL_H[type] || 16)) * (type === 'monument' ? 3 : type === 'center' || type === 'city' ? 2 : 1) + 42;
  return { x0: -s * TW / 2 - 22-margin, y0: -s * TH / 2 - h-margin, x1: s * TW / 2 + 22 + s * 5+margin, y1: s * TH / 2 + 12 + s * 2.5 };
}

// Altura (px de sprite) do topo da construção acima do centro do terreno.
export function buildingTopH(type, s) {
  const H = WALL_H[type] || 16;
  return type === 'monument' ? 3 * H + 12 : type === 'center' ? 2 * H + 14 : type === 'quay' ? 6 : type === 'farm' || type === 'canal' ? 2
    : type === 'orchard' ? 36 : type === 'pasture' ? 24 : type === 'fishery' ? 22 : type === 'shrine' ? H + 16 : H;
}

// Pontos animados pelo renderizador (px de sprite): bandeira (mastro de altura h, só com
// a obra pronta), fumaça (fogueira ou braseiro), barco (cais) e fogo (três pontos no
// telhado, usados quando a construção está danificada).
export function buildingAnchors(type, s) {
  const H = WALL_H[type] || 16;
  const top = buildingTopH(type, s);
  const fc = corners(s, 0.34).map((p) => ({ x: p.x, y: p.y - (type === 'center' ? H : type === 'monument' ? 2 * H : top) }));
  const fire = [{ x: fc[3].x + 4, y: fc[3].y + 1 }, { x: fc[1].x - 4, y: fc[1].y + 1 }, { x: fc[2].x, y: fc[2].y - 3 }];
  const base = { fire };
  switch (type) {
    case 'center': {
      const cs = corners(s, 0.1 + s * 0.33).map((p) => ({ x: p.x, y: p.y - 2 * H }));
      const c0 = corners(s, 0.1);
      return { ...base, flag: { x: cs[1].x - 2, y: cs[1].y - 14, h: 16 }, smoke: { x: c0[1].x - 13, y: c0[1].y - 11 }, brazier: { x: c0[1].x - 13, y: c0[1].y - 11 } };
    }
    case 'monument': {
      const cs = corners(s, 0.1 + s * 0.38).map((p) => ({ x: p.x, y: p.y - 3 * H }));
      return { ...base, flag: { x: cs[1].x - 1, y: cs[1].y - 12, h: 15 } };
    }
    case 'barracks': return { ...base, flag: { x: 16, y: -H + 8, h: 16 } };
    case 'quay': { const p = iso(s * 0.62 - s / 2, s * 0.62 - s / 2); return { ...base, flag: { x: p.x - 14, y: p.y - 12, h: 15 }, boat: { x: p.x, y: p.y - 2 } }; }
    case 'house': return { ...base, smoke: { x: 4, y: -H - 1 } };
    case 'brewery': { const [, r] = corners(s, 0.1); return { ...base, smoke: { x: r.x - 12, y: r.y - 10 } }; }
    case 'workshop': { const [, , , l] = corners(s, 0.1); return { ...base, smoke: { x: l.x + 12, y: l.y - 2 } }; }
    case 'shrine': { const cs = corners(s, 0.1 + s * 0.22); return { ...base, flag: { x: cs[1].x - 1, y: cs[1].y - H - 14, h: 12 } }; }
    case 'embassy': return { ...base, flag: { x: 2, y: -H + 1, h: 15 } };   // rodada 36: a bandeira do dono no telhado da casa dos emissários
    case 'radar': return { fire: RADAR_FIRE.map((p) => ({ ...p })) };   // era 9: o fogo no teto da casa de operação e no pé do mastro
    case 'launchSite': return { fire: LAUNCH_FIRE.map((p) => ({ ...p })) };   // era 10: no abrigo, na mesa e junto aos tanques
    case 'nuclearPlant': return { fire: PLANT_FIRE.map((p) => ({ ...p })) };   // era 10: no pavilhão, no pé do reator e no da torre
    case 'city': {   // no alto da muralha, nas quinas da esquerda, da direita e da frente
      const [, r, bb, l] = corners(s, 0.5);
      return { fire: [{ x: l.x + 8, y: l.y - 18 }, { x: r.x - 8, y: r.y - 18 }, { x: bb.x, y: bb.y - 17 }] };
    }
    case 'farm': case 'orchard': case 'pasture': case 'fishery': return {};
    default: return base;
  }
}

// dmg: 0 inteira, 1 abaixo de 60% da vida (rachaduras), 2 abaixo de 30% (fuligem, tijolos caídos)
export function buildingKey(b, o) {
  const painted=paintedBuildingReady(b.type,o.arch,{...o,cityKind:b.city?.kind});
  const pb = o.complete ? 'c' : b.type === 'canal' ? canalStage(o.progress) : Math.min(9, Math.floor(o.progress * 10));
  return `b:${chipsArtRevision()}:${o.waterBand??2}:${o.spaceSettlement?1:0}:${o.modernSettlement?1:0}:${coldwarArtRevision()}:${aviationRevision()}:${o.radarFrame||0}:${warRevision()}:${modernRevision()}:${o.ruin?1:0}:${painted?1:0}:${b.type}:${o.arch || ''}:${b.size}:${o.stage >= 2 ? 2 : 1}:${pb}:${o.color}:${o.shape}:${o.irrigated ? 1 : 0}:${o.tradeBlocked ? 1 : 0}:${o.dmg | 0}:${o.salt || 0}:${o.farmTone||0}:${o.young ? 1 : 0}:${o.wallVariant||0}:${o.wallMask??-1}:${o.hideMarker?1:0}${o.razed?':r':''}:${o.cityVariant||0}${o.headless?':h':''}${o.noRocket?':nr':''}${o.chipSettlement?':k'+(b.type==='farm'&&paintedBuildingReady('farm','nihon')?2:1)+(o.sign||''):''}`;   // chipSettlement (capítulo 8): o vidro na cor do dono e o arrozal, que chega depois; headless (era 9): o radar sem a antena, que gira à parte; noRocket (era 10): a base sem o foguete, que sobe
}

// Palmeiral: lote de terra regada com quatro tamareiras (as imagens das tamareiras do mapa,
// menores; jovens enquanto não dão fruto) e valas de rega cruzadas.
function paintOrchard(ctx, b, o) {
  const s = b.size;
  const c = corners(s, 0.05);
  ctx.fillStyle = o.complete ? '#a39560' : '#8c7850'; poly(ctx, c); ctx.fill();
  ctx.strokeStyle = 'rgba(95,70,35,0.8)'; ctx.lineWidth = 2; poly(ctx, c); ctx.stroke();
  ctx.strokeStyle = 'rgba(60,110,160,0.6)'; ctx.lineWidth = 1.4;
  const a = iso(-s / 2 + 0.1, 0), d = iso(s / 2 - 0.1, 0), e = iso(0, -s / 2 + 0.1), f = iso(0, s / 2 - 0.1);
  line(ctx, a.x, a.y, d.x, d.y); line(ctx, e.x, e.y, f.x, f.y);
  if (!o.complete) return;
  const k = o.young ? 0.6 : 1;
  for (const [u, v] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
    const p = iso(u * s, v * s);
    ctx.save(); ctx.translate(p.x, p.y);
    if (!drawScenery(ctx, 'palm', 26 * k, 40 * k, 2)) smallPalm(ctx, k);
    ctx.restore();
  }
  marker(ctx, c[3].x + 6, c[3].y - 1, o.shape, o.color, 3.2);
}

// Tamareira simples quando a imagem não está disponível.
function smallPalm(ctx, k) {
  ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 2; line(ctx, 0, 2, 1.5, -18 * k);
  ctx.strokeStyle = '#3f7a35'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const ang = -Math.PI / 2 + (i - 2.5) * 0.5;
    line(ctx, 1.5, -18 * k, 1.5 + Math.cos(ang) * 11 * k, -18 * k + Math.sin(ang) * 11 * k + 5 * k);
  }
}

// Curral: cercado de estacas com uma vara, ovelhas pastando e um cocho junto à entrada.
function paintPasture(ctx, b, o) {
  const s = b.size;
  const c = corners(s, 0.05);
  ctx.fillStyle = o.complete ? '#b9ab66' : '#8c7850'; poly(ctx, c); ctx.fill();
  ctx.strokeStyle = 'rgba(95,70,35,0.5)'; ctx.lineWidth = 1; poly(ctx, c); ctx.stroke();
  if (!o.complete) return;
  ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1.2;
  for (let side = 0; side < 4; side++) {
    const p = c[side], q = c[(side + 1) % 4];
    for (let i = 0; i <= 4; i++) { const t = i / 4, x = p.x + (q.x - p.x) * t, y = p.y + (q.y - p.y) * t; line(ctx, x, y, x, y - 5); }
    line(ctx, p.x, p.y - 3.5, q.x, q.y - 3.5);
  }
  [[-0.2, -0.15], [0.15, 0.05], [-0.05, 0.25], [0.25, -0.3]].forEach(([u, v], i) => {
    const p = iso(u * s, v * s);
    ctx.fillStyle = '#ece6d6'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2.5, 3.6, 2.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.fillStyle = '#4a3a2a'; ctx.beginPath(); ctx.ellipse(p.x + (i % 2 ? 3.2 : -3.2), p.y - 2.8, 1.3, 1.1, 0, 0, Math.PI * 2); ctx.fill();
  });
  ctx.fillStyle = '#8a6a44'; ctx.fillRect(c[3].x + 2, c[3].y - 1, 7, 2.6);
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.5; ctx.strokeRect(c[3].x + 2, c[3].y - 1, 7, 2.6);
  marker(ctx, c[3].x + 12, c[3].y - 1, o.shape, o.color, 3.2);
}

// Pesqueiro (um tile à beira d'água): cabana de juncos, varal de rede entre duas estacas com
// peixes a secar e um cesto.
function paintFishery(ctx, b, o, col) {
  const c = corners(1, 0.1);
  ctx.fillStyle = 'rgba(153,116,74,0.5)'; poly(ctx, corners(1, 0.02)); ctx.fill();
  if (!o.complete) return;
  const hut = corners(1, 0.3).map((p) => ({ x: p.x - 3, y: p.y + 1 }));
  prism(ctx, hut, 9, col, { stage: 1, noParapet: true });
  door(ctx, hut, 5, 3);
  ctx.save(); ctx.translate(-3, hut[2].y - 9);
  if (!drawScenery(ctx, 'palha', 18, 7, 2)) { ctx.fillStyle = '#c9b073'; ctx.fillRect(-9, -4, 18, 4); }
  ctx.restore();
  const x0 = c[1].x - 2, y0 = c[1].y - 2, x1 = c[2].x + 6, y1 = c[2].y - 6;
  ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4; line(ctx, x0, y0, x0, y0 - 12); line(ctx, x1, y1, x1, y1 - 12);
  ctx.strokeStyle = 'rgba(90,70,40,0.8)'; ctx.lineWidth = 0.7;
  for (let i = 0; i < 4; i++) line(ctx, x0, y0 - 11 + i * 2.6, x1, y1 - 11 + i * 2.6);
  for (let i = 0; i <= 4; i++) { const t = i / 4; line(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - 11, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - 3); }
  ctx.fillStyle = '#9fb2b8';
  for (let i = 1; i < 4; i++) { const t = i / 4; ctx.beginPath(); ctx.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - 1.5, 1.8, 0.9, 0.5, 0, Math.PI * 2); ctx.fill(); }
  sack(ctx, c[3].x + 4, c[3].y + 1);
  marker(ctx, c[3].x - 2, c[3].y + 2, o.shape, o.color, 3);
}

// Cervejaria, Oficina e Santuário: detalhes sobre o prisma comum (depois de decorate).
function decorateCrafts(ctx, b, c, h, o, col) {
  const [, r, bb, l] = c;
  if (b.type === 'market') {
    // feira: toldos na fachada, jarros e sacos à venda e um burro de carga amarrado ao lado
    awning(ctx, c, h, '#b8864e');
    jar(ctx, r.x - 10, r.y - 2, 0.9); jar(ctx, r.x - 4, r.y - 1, 0.8);
    sack(ctx, l.x + 6, l.y + 1); sack(ctx, l.x + 12, l.y + 3);
    donkey(ctx, bb.x + 12, bb.y - 3, 0.8, col.line);
    return;
  }
  if (b.type === 'brewery') {
    // forno em cúpula no canto da frente (a fumaça sai dele), jarros grandes e sacos de grão
    door(ctx, c, 9, 6);
    ctx.fillStyle = col.wallR; ctx.beginPath(); ctx.ellipse(r.x - 12, r.y - 4, 7, 5.5, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = col.line; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(r.x - 12, r.y - 4, 7, 5.5, 0, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#2b1c12'; ctx.fillRect(r.x - 14, r.y - 6, 4, 3);
    ctx.fillStyle = '#d9742c'; ctx.beginPath(); ctx.ellipse(r.x - 12, r.y - 5, 1.6, 0.9, 0, 0, Math.PI * 2); ctx.fill();
    jar(ctx, l.x + 9, l.y + 5, 1.2); jar(ctx, l.x + 15, l.y + 8, 1.1); jar(ctx, l.x + 21, l.y + 11, 1.2);
    sack(ctx, bb.x + 6, bb.y - 1); sack(ctx, bb.x + 11, bb.y + 1, '#cdb070');
    awning(ctx, c, h, '#9a6a3a');
  } else if (b.type === 'workshop') {
    // forno de oleiro aceso (fumaça), bigorna com martelo e vasos prontos
    door(ctx, c, 9, 7);
    ctx.fillStyle = col.wallR; ctx.beginPath(); ctx.ellipse(l.x + 12, l.y + 4, 6.5, 5, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = col.line; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(l.x + 12, l.y + 4, 6.5, 5, 0, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#e0872f'; ctx.fillRect(l.x + 10.5, l.y + 1, 3, 2.5);
    ctx.fillStyle = '#4a4a4a'; ctx.fillRect(bb.x + 2, bb.y - 6, 7, 3.5);
    ctx.fillStyle = '#6a4a2a'; ctx.fillRect(bb.x + 4, bb.y - 9, 3, 3.5);
    ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.2; line(ctx, bb.x + 12, bb.y - 1, bb.x + 16, bb.y - 9);
    ctx.fillStyle = '#8a8a8a'; ctx.fillRect(bb.x + 15, bb.y - 11, 3.5, 2.5);
    jar(ctx, r.x - 10, r.y + 1, 0.8); jar(ctx, r.x - 14, r.y + 3, 0.7); jar(ctx, r.x - 6, r.y + 3, 0.7);
  } else if (b.type === 'shrine') {
    // cela sobre a plataforma, com porta, friso de cones e escada à frente
    const cs = corners(b.size, 0.1 + b.size * 0.22).map((p) => ({ x: p.x, y: p.y - h }));
    prism(ctx, cs, 12, col, { stage: o.stage, buttress: true });
    door(ctx, cs, 7, 4.5);
    for (const [p, q] of [[cs[3], cs[2]], [cs[2], cs[1]]]) {
      for (let j = 0; j < 8; j++) {
        const u = j / 8, v = (j + 1) / 8;
        const x = p.x + (q.x - p.x) * u, y = p.y + (q.y - p.y) * u - 9;
        const dx = (q.x - p.x) * (v - u), dy = (q.y - p.y) * (v - u);
        ctx.fillStyle = j % 3 === 0 ? '#dbaf69' : j % 3 === 1 ? '#3d6770' : '#964533';
        poly(ctx, [{ x, y }, { x: x + dx, y: y + dy }, { x: x + dx / 2, y: y + dy / 2 + 2.5 }]); ctx.fill();
      }
    }
    stairs(ctx, bb, 0, cs[2].y, 5, col);
    jar(ctx, l.x + 9, l.y + 6, 0.8);
  }
}

// Canteiro de canal (nunca fica "pronto": ao concluir, o tile vira água): terra revolvida,
// montes nos cantos e a água entrando conforme a escavação avança.
export function canalStage(progress) { return progress < .34 ? 1 : progress < .72 ? 2 : 3; }
function paintCanal(ctx, prog) {
  const stage = canalStage(prog);
  if (drawScenery(ctx, 'canal-'+stage, 64, 44, 17)) return;
  const c = corners(1, 0.04);
  ctx.fillStyle = '#7a5a36'; poly(ctx, c); ctx.fill();
  ctx.strokeStyle = 'rgba(60,40,20,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  const inner = corners(1, 0.2 + 0.12 * (1 - prog));
  ctx.fillStyle = `rgba(63,120,168,${(0.25 + 0.7 * prog).toFixed(2)})`; poly(ctx, inner); ctx.fill();
  ctx.fillStyle = '#8c6a42';
  for (const p of corners(1, -0.08)) { ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 3.2, 1.8, 0, 0, Math.PI * 2); ctx.fill(); }
}

// Manchas esbranquiçadas de sal sobre um campo salinizado (quantidade pela fração).
const SALT_SPOTS = [[-0.28, -0.1], [0.22, 0.18], [-0.05, 0.3], [0.3, -0.25], [-0.32, 0.22], [0.08, -0.02], [0.35, 0.05], [-0.15, -0.3]];
function saltPatches(ctx, s, salt) {
  const n = Math.min(SALT_SPOTS.length, Math.round(salt * 8));
  ctx.fillStyle = 'rgba(240,236,220,0.6)';
  for (let k = 0; k < n; k++) {
    const p = iso(SALT_SPOTS[k][0] * s, SALT_SPOTS[k][1] * s);
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 3.4 * s / 2, 1.7 * s / 2, 0, 0, Math.PI * 2); ctx.fill();
  }
}

export function farmBlend(salt) {
  const t = Math.max(0,Math.min(1,Number.isFinite(salt) ? salt : 0));
  return t < .5 ? ['farm','farm-salt-medium',t*2] : ['farm-salt-medium','farm-salt-high',(t-.5)*2];
}
function drawSaltFarm(ctx,salt,width,height,foot) {
  const [base,next,blend] = farmBlend(salt);
  if (!drawScenery(ctx,base,width,height,foot)) return drawScenery(ctx,'farm',width,height,foot);
  if (blend > 0) {ctx.save();ctx.globalAlpha *= blend;drawScenery(ctx,next,width,height,foot);ctx.restore();}
  return true;
}

// o: { color, shape, stage, complete, progress, irrigated, tradeBlocked, dmg, salt }
export function paintBuilding(ctx, b, o) {
  if(paintSettlement(ctx,b,o)){if(b.type==='center'&&o.chipSettlement)paintChipSign(ctx,b,o);return;}   // capítulo 8 (rodada 51): o totem na calçada da sede
  if(b.type==='embassy'&&modernReady('embassy-'+o.arch)&&paintModern(ctx,'embassy',o)){if(!o.hideMarker&&!o.ruin)marker(ctx,0,27,o.shape,o.color,3.2);return;}
  if(b.type==='embassy'&&paintedBuildingReady('tablethouse',o.arch)){
    paintPaintedBuilding(ctx,{...b,type:'tablethouse'},{...o,dmg:o.ruin?2:o.dmg});
    if(o.complete&&!o.ruin){
      // Selo diplomático e dois estandartes distinguem a embaixada do arquivo regional.
      ctx.fillStyle='#e2cf9a';ctx.fillRect(-8,8,16,11);ctx.strokeStyle='#675032';ctx.lineWidth=1;ctx.strokeRect(-8,8,16,11);
      ctx.beginPath();ctx.arc(0,13.5,3,0,Math.PI*2);ctx.stroke();
      for(const x of [-18,18]){ctx.strokeStyle='#5b4932';ctx.beginPath();ctx.moveTo(x,24);ctx.lineTo(x,0);ctx.stroke();ctx.fillStyle=o.color||'#597a95';ctx.fillRect(x,1,7,10);}
    }
    if(!o.hideMarker&&!o.ruin)marker(ctx,0,26,o.shape,o.color,4);return;
  }
  if(b.type==='embassy'&&paintModern(ctx,'embassy',o)){if(!o.hideMarker&&!o.ruin)marker(ctx,0,10,o.shape,o.color,4);return;}
  const col = o.stage >= 2 ? PALETTE[2] : PALETTE[1];
  const s = b.size;
  const prog = o.complete ? 1 : Math.max(0.08, o.progress);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Capítulo 8 (rodada 51): o arrozal pintado no lugar do trigo da Inglaterra, em volta de Hsinchu e de Giheung.
  if(b.type==='farm'&&o.chipSettlement&&paintPaintedBuilding(ctx,b,{...o,arch:'nihon'})){
    if(!o.hideMarker)marker(ctx,0,s*TH*.48-4,o.shape,o.color,o.stage>=2?4.2:3.4);
    return;
  }
  if(paintPaintedBuilding(ctx,b,o)){
    if(!o.hideMarker)marker(ctx,0,s*TH*.48-4,o.shape,o.color,o.stage>=2?4.2:3.4);
    return;
  }
  if (b.type === 'canal') { paintCanal(ctx, prog); return; }
  // Era 8 do mapa livre (rodada 41; render/greatwar.js): o Campo de aviação, a trincheira e o arame, os mesmos em toda arquitetura.
  if (paintWarBuilding(ctx, b, o, prog)) { if (b.type === 'airfield' && o.complete && o.dmg&&!warReady('airfield')) damage(ctx, b, o); return; }
  // Era 9 (rodada 43; render/aviation.js): a Estação de radar, a mesma em toda arquitetura, com a obra e o dano próprios.
  if (paintAviationBuilding(ctx, b, o, prog)) return;
  // Era 10 (rodada 44; render/coldwar.js): a Base de lançamento e a Usina nuclear, as mesmas em toda arquitetura.
  if (paintColdWarBuilding(ctx, b, o, prog)) return;
  if (paintChipsBuilding(ctx, b, o, prog)) return;   // capítulo 8 (rodada 50, render/chips.js)
  // Capítulo 3: construções de banco (render/sahel.js).
  // Capítulo 5: tijolo e ardósia da Inglaterra de 1825 a 1850 (render/industrial.js). O campo e o trilho
  // em obra dispensam o andaime; o trilho pronto é camada do mapa e não tem marcador.
  // Era 6 do mapa livre (rodada 38): a estação e o canteiro do trilho são sempre os da Inglaterra, qualquer que seja a
  // arquitetura do dono (o trilho pronto é camada do chão e deixa de ser obra).
  if ((o.arch === 'industrial' || b.type === 'station' || b.type === 'unrail' || (b.type === 'rail' && !o.complete)) && paintIndustrial(ctx, b, o, prog)) {
    const flat = PLOTS.has(b.type) || b.type === 'rail';
    if (!o.complete) { if (!flat) scaffold(ctx, s, prog); }
    else if (o.dmg && !flat) damage(ctx, b, o);
    if (!o.hideMarker && !(b.type === 'rail' && o.complete)) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
    return;
  }
  if ((o.arch === 'banco' && paintBanco(ctx, b, o, prog)) || ((o.arch === 'coast' || o.arch === 'feitoria') && paintCoast(ctx, b, o, prog)) || (o.arch === 'nihon' && paintNihon(ctx, b, o, prog))) {
    const paintedResidence=o.arch==='nihon'&&b.type==='center'&&residenceReady();
    if (!o.complete&&!paintedResidence) scaffold(ctx, s, prog);
    else if (o.dmg && !PLOTS.has(b.type)&&!paintedResidence) damage(ctx, b, o);
    if (!o.hideMarker) marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
    return;
  }
  if (!PLOTS.has(b.type)) {
    const width=s*TW*.46, foot=s*TH*.47;
    if(b.type!=='quay'){
      paintFoundation(ctx,s,foot);
      if(o.complete&&!o.ruin)paintEntranceWear(ctx,s,foot);
    }
    if(o.complete){
      ctx.save();ctx.translate(-width*.39,foot*.78);
      if(b.type==='granary')drawScenery(ctx,'palha',26,10,5);
      if(b.type==='storehouse'){
        ctx.strokeStyle='rgba(97,71,43,.45)';ctx.lineWidth=1;
        line(ctx,-8,3,15,12);line(ctx,-7,5,15,14);
        drawScenery(ctx,'lascas',24,10,7);
      }
      ctx.restore();
    }
  }
  if (!o.complete) {
    // canteiro: vala de fundação; no começo, estacas com cordel marcando a planta
    const c = corners(s, 0.04);
    ctx.fillStyle = 'rgba(110,80,50,0.4)'; poly(ctx, c); ctx.fill();
    ctx.strokeStyle = 'rgba(80,55,30,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    if (prog < 0.35) {
      const cc = corners(s, -0.05);
      ctx.strokeStyle = 'rgba(235,225,200,0.8)'; ctx.lineWidth = 0.7; poly(ctx, cc.map((p) => ({ x: p.x, y: p.y - 5 }))); ctx.stroke();
      ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4;
      for (const p of cc) line(ctx, p.x, p.y + 1, p.x, p.y - 6);
    }
  }
  const foot = s * TH * 0.48;
  const height = s * TH + buildingTopH(b.type, s);
  if(o.complete && !PLOTS.has(b.type) && !['wall','gate'].includes(b.type) && !(b.type === 'city' && hasExpansion('wall'))){
    shadow(ctx,3,foot*.36,s*TW*.33,s*TH*.16,.13);
    shadow(ctx,2,foot*.33,s*TW*.27,s*TH*.11,.13);
    shadow(ctx,0,foot*.60,s*TW*.20,s*TH*.045,.12);
  }
  if(['wall','gate'].includes(b.type)&&(o.complete||prog>=.35)&&drawFortification(ctx,b.type,o)){
    if(!o.hideMarker)marker(ctx,0,foot-4,o.shape,o.color,o.stage>=2?4.2:3.4);return;
  }
  if (hasExpansion(b.type)) {
    if (o.complete || prog >= .35) drawExpansion(ctx,b.type,expansionFrame(b.type,o),s*TW*(b.type==='gate'?1.25:.99),b.type==='gate'?height*1.25:height,foot);
    if(!o.hideMarker)marker(ctx,0,foot-4,o.shape,o.color,o.stage>=2?4.2:3.4);
    return;
  }
  const artDrawn = o.complete && (b.type === 'farm'
    ? drawSaltFarm(ctx,o.salt || 0,s * TW * .99,height,foot)
    : drawScenery(ctx,b.type,s * TW * .99,height,foot));
  if (artDrawn) {
    // A arte já contém os canais: uma faixa plana sobre as plantas encobria a textura.
    if(b.type==='quay'){
      ctx.save();ctx.translate(s*TW*.25,foot*.48);
      drawScenery(ctx,'estacas',12,16,1);ctx.restore();
    }
    // Marca junto à entrada, legível mesmo em construções sem mastro.
    marker(ctx, 0, foot - 4, o.shape, o.color, o.stage >= 2 ? 4.2 : 3.4);
    if (o.dmg && !PLOTS.has(b.type)) damage(ctx, b, o);
    return;
  }
  switch (b.type) {
    case 'farm': paintFarm(ctx, b, o); if (o.salt) saltPatches(ctx, s, o.salt); break;
    case 'orchard': paintOrchard(ctx, b, o); break;
    case 'pasture': paintPasture(ctx, b, o); break;
    case 'fishery': paintFishery(ctx, b, o, col); break;
    case 'quay': paintQuay(ctx, b, o, col); break;
    case 'center': paintCenter(ctx, b, o, col, prog); break;
    case 'city': paintCity(ctx, b, o); break;
    case 'monument': paintMonument(ctx, b, o, col, prog); break;
    case 'wall': paintWall(ctx, b, o, col, prog); break;
    case 'gate': paintGate(ctx, b, o, col, prog); break;
    default: {
      const H = WALL_H[b.type] || 16;
      const c = corners(s);
      const h = H * prog;
      prism(ctx, c, h, col, { stage: o.stage, noParapet: b.type === 'granary' });
      if (o.complete) { decorate(ctx, b, c, h, o, col); decorateCrafts(ctx, b, c, h, o, col); }
    }
  }
  if (!o.complete) scaffold(ctx, s, prog);
  else if (o.dmg && !PLOTS.has(b.type) && b.type !== 'fishery' && !(b.type === 'city' && hasExpansion('wall'))) damage(ctx, b, o);   // a cidade já tem a linha danificada da folha
}

// Dano visível (como nos jogos de referência, que mostram rachaduras e fogo conforme a vida
// cai): rachaduras nas duas paredes à vista; abaixo de 30%, fuligem e tijolos caídos.
function damage(ctx, b, o) {
  const s = b.size, H = (WALL_H[b.type] || 16) * (b.type === 'quay' ? 0.4 : 1);
  const [, r, bb, l] = corners(s, 0.1);
  const seed = s * 7 + b.type.length * 3;
  const n = o.dmg >= 2 ? 4 : 2;
  ctx.strokeStyle = 'rgba(35,22,10,0.8)'; ctx.lineWidth = 1;
  for (let k = 0; k < n; k++) {
    const left = k % 2 === 0, p = left ? l : bb, q = left ? bb : r;
    const t0 = 0.2 + ((k * 37 + seed) % 55) / 100;
    let x = p.x + (q.x - p.x) * t0, y = p.y + (q.y - p.y) * t0 - H + 1;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 4; j++) { x += ((((k + 1) * (j + 2) * 13 + seed) % 7) - 3) * 0.9; y += H * 0.19; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  if (o.dmg >= 2) {
    ctx.fillStyle = 'rgba(30,20,12,0.38)';
    for (const [p, q] of [[l, bb], [bb, r]]) {
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - H;
      ctx.beginPath(); ctx.ellipse(mx, my + 3.5, Math.hypot(q.x - p.x, q.y - p.y) * 0.28, 3.6, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (let k = 0; k < 5; k++) {
      const x = bb.x - 9 + k * 4.2 + (k % 2) * 1.5, y = bb.y + 1.5 + (k % 3) * 0.8;
      ctx.fillStyle = k % 2 ? '#a8845a' : '#9c7a52'; ctx.fillRect(x, y - 2.2, 4, 2.2);
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.5; ctx.strokeRect(x, y - 2.2, 4, 2.2);
    }
  }
}

// ----------------------------------------------------------- muralha e portão

// Muralha de tijolo cru (ficha "A muralha de Lagash"): um tramo por tile, prisma de adobe com
// ameias; a obra sobe com o progresso. Sem emenda desenhada entre tramos (pendência de arte).
function paintWall(ctx, b, o, col, prog) {
  const c = corners(1, 0.02), h = WALL_H.wall * prog;
  prism(ctx, c, h, col, { stage: o.stage, noParapet: true });
  const [t, r, bb, l] = c, up = (p) => ({ x: p.x, y: p.y - h });
  // topo de adobe batido, não telhado: mais escuro, com a passagem de ronda no meio
  ctx.fillStyle = shade(col.wallL, 0.9); poly(ctx, [up(t), up(r), up(bb), up(l)]); ctx.fill();
  const mid = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
  ctx.fillStyle = 'rgba(70,48,26,0.28)';
  poly(ctx, [mid(up(l), up(t), 0.3), mid(up(t), up(r), 0.3), mid(up(r), up(bb), 0.3), mid(up(bb), up(l), 0.3)]); ctx.fill();
  if (prog < 1) return;
  // ameias nas quatro bordas do topo: blocos de tijolo com face clara e face escura
  for (const [p, q, light] of [[l, t, true], [t, r, true], [l, bb, false], [bb, r, false]]) {
    for (let k = 0; k < 3; k++) {
      const m = mid(up(p), up(q), (k + 0.5) / 3), w = 4.6, mh = 5;
      ctx.fillStyle = light ? shade(col.wallL, 1.06) : shade(col.wallR, 0.95); ctx.fillRect(m.x - w / 2, m.y - mh, w, mh);
      ctx.fillStyle = shade(col.wallL, 1.18); ctx.fillRect(m.x - w / 2, m.y - mh - 1.4, w, 1.6);
      ctx.strokeStyle = 'rgba(40,25,10,0.5)'; ctx.lineWidth = 0.6; ctx.strokeRect(m.x - w / 2, m.y - mh - 1.4, w, mh + 1.4);
    }
  }
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.7;
  poly(ctx, [up(t), up(r), up(bb), up(l)]); ctx.stroke();
}

// Portão (só as unidades do dono passam): tramo mais alto com vão escuro e folhas de madeira nas
// duas faces à vista, e a marca do dono no alto.
function paintGate(ctx, b, o, col, prog) {
  const c = corners(1, 0.02), h = WALL_H.gate * prog;
  prism(ctx, c, h, col, { stage: o.stage, noParapet: true });
  if (prog < 1) return;
  const [, r, bb, l] = c;
  for (const [p, q, wood] of [[l, bb, '#6b4a2a'], [bb, r, '#5a3d22']]) {
    const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2, wdx = (q.x - p.x) * 0.3, wdy = (q.y - p.y) * 0.3;
    ctx.fillStyle = 'rgba(25,15,8,0.85)';
    poly(ctx, [{ x: mx - wdx, y: my - wdy }, { x: mx + wdx, y: my + wdy }, { x: mx + wdx, y: my + wdy - h * 0.74 }, { x: mx - wdx, y: my - wdy - h * 0.74 }]); ctx.fill();
    ctx.fillStyle = wood;
    poly(ctx, [{ x: mx - wdx * 0.85, y: my - wdy * 0.85 }, { x: mx + wdx * 0.85, y: my + wdy * 0.85 }, { x: mx + wdx * 0.85, y: my + wdy * 0.85 - h * 0.64 }, { x: mx - wdx * 0.85, y: my - wdy * 0.85 - h * 0.64 }]); ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,190,0.35)'; ctx.lineWidth = 0.6;
    line(ctx, mx, my - 1, mx, my - h * 0.64);
  }
  // topo de adobe como o da muralha, com a marca do dono
  const [t2] = c, upg = (p) => ({ x: p.x, y: p.y - h });
  ctx.fillStyle = shade(col.wallL, 0.9); poly(ctx, [upg(t2), upg(r), upg(bb), upg(l)]); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; poly(ctx, [upg(t2), upg(r), upg(bb), upg(l)]); ctx.stroke();
  marker(ctx, 0, -h - 7, o.shape, o.color, 3.2);
}

// ------------------------------------------------------------- ruínas e barco

export const RUBBLE_MS = 40000;          // a ruína fica 40 s e esmaece nos últimos 6 s
export function rubbleKey(type, s, o) { return `r:${type}:${s}:${o.spaceSettlement?1:0}${o.chipSettlement?'k':''}:${o.modernSettlement?1:0}:${o.arch||''}:${o.color||''}:${coldwarArtRevision()}:${warRevision()}:${aviationRevision()}:${o.stage >= 2 ? 2 : 1}:${o.wallMask??-1}`; }

// Ruína de uma construção destruída: chão escurecido, tocos de parede irregulares,
// tijolos espalhados e vigas caídas, dentro da mesma caixa da construção.
export function paintRubble(ctx, type, s, o) {
  if(paintSettlement(ctx,{type,size:s},{...o,ruin:true}))return;
  if(paintWarStructure(ctx,{type,size:s},{...o,ruin:true,hideMarker:true}))return;
  if(paintAviationRubble(ctx,type,s,o))return;   // era 9: o mastro do radar caído
  if(paintColdWarRubble(ctx,type,s,o))return;   // era 10: a torre de serviço caída; a torre de arrefecimento partida
  if(paintChipsRubble(ctx,type,s,o))return;   // capítulo 8: a estrutura da fábrica e o reservatório vazio
  if(type==='embassy'){
    if(modernReady('embassy-'+o.arch)&&paintModern(ctx,'embassy',{...o,ruin:true,noMarker:true}))return;
    if(paintedBuildingReady('tablethouse',o.arch)){paintPaintedBuilding(ctx,{type:'tablethouse',size:s},{...o,complete:true,dmg:2});return;}
    if(paintModern(ctx,'embassy',{...o,ruin:true,noMarker:true}))return;
  }
  if(['wall','gate'].includes(type)&&drawFortification(ctx,type,{...o,ruin:true}))return;
  if(drawExpansion(ctx,type,expansionFrame(type,{...o,ruin:true}),s*TW*.99,s*TH+buildingTopH(type,s),s*TH*.48))return;
  const col = o.stage >= 2 ? PALETTE[2] : PALETTE[1];
  const [t, r, bb, l] = corners(s, 0.1);
  const seed = s * 11 + type.length;
  const h = (k) => 3 + ((k * 7 + seed) % 5);
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(60,42,25,0.38)'; poly(ctx, corners(s, -0.15)); ctx.fill();
  if (type === 'farm' || type === 'orchard' || type === 'pasture' || type === 'fishery') { ctx.strokeStyle = 'rgba(95,70,35,0.6)'; ctx.lineWidth = 1.5; poly(ctx, corners(s, 0.05)); ctx.stroke(); return; }
  // toco de parede: base reta e topo irregular, de p a q
  const stubs = (p, q, color, n, k0 = 0) => {
    const pts = [p, q];
    for (let k = n; k >= 0; k--) { const tt = k / n; pts.push({ x: p.x + (q.x - p.x) * tt, y: p.y + (q.y - p.y) * tt - h(k + k0) }); }
    ctx.fillStyle = color; poly(ctx, pts); ctx.fill(); ctx.strokeStyle = col.line; ctx.lineWidth = 0.9; ctx.stroke();
  };
  stubs(l, t, shade(col.wallL, 0.95), 4, 2);
  stubs(t, r, shade(col.wallR, 0.95), 4, 5);
  // entulho: montes de tijolos desabados dentro das paredes
  for (let k = 0; k < 3; k++) {
    const p = iso(0.3 + (k % 2) * 0.35 * s - s / 2, 0.35 + k * 0.22 * s - s / 2);
    ctx.fillStyle = shade(col.wall, 0.82); ctx.beginPath(); ctx.ellipse(p.x, p.y, 7 + k * 2, 3.5 + k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col.line; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.strokeStyle = 'rgba(70,45,20,0.3)'; ctx.lineWidth = 0.6; line(ctx, p.x - 4, p.y - 1, p.x + 3, p.y - 1.5); line(ctx, p.x - 2, p.y + 1, p.x + 4, p.y + 0.5);
  }
  stubs(l, bb, shade(col.wallL, 0.9), 5);
  stubs(bb, r, shade(col.wallR, 0.9), 5, 3);
  // tijolos e vigas
  for (let k = 0; k < 9 + s * 2; k++) {
    const u = ((k * 29 + seed) % 17) / 17, v = ((k * 53 + seed) % 13) / 13;
    const p = iso(0.1 + u * (s - 0.2) - s / 2, 0.1 + v * (s - 0.2) - s / 2);
    ctx.fillStyle = k % 3 ? '#a8845a' : '#8c6a46'; ctx.fillRect(p.x - 2.2, p.y - 2.2, 4.4, 2.2);
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.5; ctx.strokeRect(p.x - 2.2, p.y - 2.2, 4.4, 2.2);
  }
  ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 2;
  line(ctx, l.x + 6, l.y - 1, bb.x - 4, bb.y - 9); line(ctx, bb.x + 3, bb.y - 2, r.x - 10, r.y - 7);
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.8;
  for (let k = 0; k < 3; k++) { const p = iso(0.3 + k * 0.2 * s - s / 2, 0.5 + (k % 2) * 0.3 - s / 2); ctx.beginPath(); ctx.ellipse(p.x, p.y, 6, 2.2, 0, 0, Math.PI * 2); ctx.stroke(); }
}

export const BOAT_BOX = { x0: -60, y0: -90, x1: 60, y1: 28 };
// o: { tradeBlocked (retido ou partida bloqueada), cargo: 'food' | 'copper' | 'wood' | null, color (flâmula do dono) }
export function boatKey(o) { return `boat:${o.shape||"square"}:${regionalRevision()}:${o.dir|0}:${o.frame|0}:${o.moving?1:0}:${o.dmg?1:0}:${o.destroyed?1:0}:${o.tradeBlocked ? 1 : 0}:${o.cargo === undefined ? 'food' : o.cargo || 'none'}:${o.color || '-'}`; }

// Barco de junco com proa e popa curvas e a carga a bordo (sacos de cevada na ida; lingotes
// de cobre ou troncos na volta; vazio quando saqueado); o renderizador o balança na água.
export function paintBoat(ctx, o) {
  const column=o.destroyed?5:o.dmg?4:o.moving?((o.frame|0)&3):0;
  const paintHull=()=>!o.destroyed&&!o.dmg&&o.moving&&paintRegionalCycle(ctx,'reed-boat',o,46,96,2)||paintRegionalPose(ctx,'reed-boat',{...o,column},46,96,2);
  if(paintHull()){
    const cargo=o.destroyed?null:o.cargo===undefined?'food':o.cargo;
    ctx.save();ctx.translate(0,-13);
    if(cargo&&regionalReady('trade-cargo')){
      ctx.restore();paintHoldCargo(ctx,{dir:o.dir,cargo,x:0,y:-13,width:17,height:8},paintHull);ctx.save();
    }
    else if(cargo==='food'){sack(ctx,-2,0,.9);jar(ctx,4,-1,.65);}
    else if(cargo==='wood'){ctx.strokeStyle='#86613d';ctx.lineWidth=3;for(let j=0;j<3;j++)line(ctx,-6,-j*2,6,-j*2);}
    else if(cargo){ctx.fillStyle=cargo==='copper'?'#b77c4c':'#d2b987';for(let j=0;j<3;j++)ctx.fillRect(-5+j*3,-3-j%2*2,4,3);}
    ctx.restore();
    if(o.color&&!o.destroyed)marker(ctx,0,regionalPoseTop('reed-boat',o.dir,46,96,2)-7,o.shape||'square',o.color,2.5);
    if(o.tradeBlocked){ctx.fillStyle='#e7816b';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillText('×',0,-36);}
    return;
  }
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(0, 1, 19, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c9ad66';
  ctx.beginPath(); ctx.moveTo(-20, -14); ctx.quadraticCurveTo(-14, 0, 0, 0); ctx.quadraticCurveTo(14, 0, 20, -16);
  ctx.quadraticCurveTo(10, -8, 0, -7); ctx.quadraticCurveTo(-10, -8, -20, -14); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = 'rgba(90,65,30,0.5)'; ctx.lineWidth = 0.8;
  for (let k = -2; k <= 2; k++) line(ctx, k * 5, -1, k * 5 + 1, -6.5);
  const cargo = o.cargo === undefined ? 'food' : o.cargo;   // chamadas antigas (sem carga definida) mostram a carga de sempre
  if (cargo === 'food') { sack(ctx, -2, -6); jar(ctx, 5, -5, 0.8); }
  else if (cargo === 'copper') {
    // lingotes em forma de pão, empilhados
    for (const [x, y] of [[-5, -6], [0, -6], [5, -6], [-2.5, -9], [2.5, -9]]) {
      ctx.fillStyle = '#b86a32'; ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.quadraticCurveTo(x, y - 4.5, x + 3, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
      ctx.fillStyle = 'rgba(255,215,160,0.45)'; ctx.fillRect(x - 1.2, y - 2.6, 1.6, 0.8);
    }
  } else if (cargo === 'wood') {
    // troncos atravessados, com a seção à mostra
    for (const [y, c] of [[-6, '#8a5c34'], [-9.5, '#9a6a3c']]) {
      ctx.fillStyle = c; ctx.fillRect(-9, y - 2.4, 18, 3.2); ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.strokeRect(-9, y - 2.4, 18, 3.2);
      ctx.fillStyle = '#d9b07a'; ctx.beginPath(); ctx.ellipse(9, y - 0.8, 1.6, 1.8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }
  if (o.color) {
    // flâmula do dono na popa
    ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 1; line(ctx, 17, -14, 17, -26);
    ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(17, -26); ctx.lineTo(24, -23); ctx.lineTo(17, -20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
  }
  if (o.tradeBlocked) { ctx.fillStyle = '#b3261e'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('×', -4, -18); }
}

// Toldo tecido, apoiado em dois postes e preso à fachada iluminada.
function awning(ctx, c, h, color) {
  const [, , b,l] = c;
  const point=(u,v)=>({x:l.x+(b.x-l.x)*u-8*v, y:l.y+(b.y-l.y)*u-h*.8+6*v});
  for (const u of [.2,.76]) {
    const p=point(u,1);
    ctx.strokeStyle='#624830';ctx.lineWidth=1.6;line(ctx,p.x,p.y,p.x,p.y+h*.65);
  }
  for(let j=0;j<7;j++) {
    const a=.18+j*.086,b=a+.086;
    ctx.fillStyle=j%2?'#e4cc9b':color;
    poly(ctx,[point(a,0),point(b,0),point(b,1),point(a,1)]);ctx.fill();
    const p=point(a,1),q=point(b,1);
    ctx.fillStyle=j%2?'#bca579':shade(color,.72);
    poly(ctx,[p,q,{x:q.x,y:q.y+2.5},{x:p.x,y:p.y+3.5}]);ctx.fill();
  }
}

function decorate(ctx, b, c, h, o, col) {
  const [t, r, bb, l] = c;
  const top = { x: 0, y: -h };
  // Volumes assimétricos também identificam os equipamentos quando vistos à distância.
  if (['house','barracks','tablethouse','storehouse'].includes(b.type)) {
    const tower = b.type === 'barracks', school = b.type === 'tablethouse';
    const upperH = tower ? 17 : school ? 12 : 8;
    const roof = c.map(p => ({x:p.x * .36 - r.x * .23, y:p.y * .36 - h - 3}));
    prism(ctx,roof,upperH,col,{stage:o.stage,buttress:school});
    door(ctx,roof,Math.min(8,upperH-1),4);
    if(tower || school) {
      ctx.strokeStyle=tower ? '#923f2c' : '#426878'; ctx.lineWidth=2.5;
      for(const [p,q] of [[roof[3],roof[2]],[roof[2],roof[1]]])
        line(ctx,p.x,p.y-upperH+3,q.x,q.y-upperH+3);
    }
    if(tower) {
      for(const p of roof){
        ctx.fillStyle=col.wallL;ctx.fillRect(p.x-1.9,p.y-upperH-3.5,3.8,4);
      }
    }
  }
  switch (b.type) {
    case 'house':
      door(ctx, c, 9);
      window_(ctx, (l.x + bb.x) / 2 - 11, (l.y + bb.y) / 2 - h + 5 - 5.5);
      window_(ctx, (bb.x + r.x) / 2 + 2, (bb.y + r.y) / 2 - h + 6 - 1);
      jar(ctx, top.x + 10, top.y + 2, 0.9);
      awning(ctx,c,h,"#b3613d");
      // muro baixo do pátio à frente
      ctx.fillStyle = col.wallR;
      poly(ctx, [{ x: bb.x, y: bb.y + 1 }, { x: r.x + 6, y: r.y - 2 }, { x: r.x + 6, y: r.y - 5 }, { x: bb.x, y: bb.y - 2 }]); ctx.fill();
      ctx.strokeStyle = col.line; ctx.lineWidth = 0.8; ctx.stroke();
      break;
    case 'granary': {
      // dois silos em colmeia sobre o muro baixo, e um saco de grão
      for (const [x, y, rr] of [[-10, top.y + 4, 9], [9, top.y + 1, 8]]) {
        ctx.fillStyle = col.wall;
        ctx.beginPath(); ctx.moveTo(x - rr, y); ctx.quadraticCurveTo(x - rr, y - rr * 1.7, x, y - rr * 1.8); ctx.quadraticCurveTo(x + rr, y - rr * 1.7, x + rr, y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(60,35,10,0.22)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + rr * 0.3, y - rr * 1.7, x, y - rr * 1.8); ctx.quadraticCurveTo(x + rr, y - rr * 1.7, x + rr, y); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(70,45,20,0.25)'; ctx.lineWidth = 0.8; ctx.beginPath();
        for (let k = 1; k < 5; k++) { const yy = y - k * rr * 0.34, w = rr * Math.sqrt(1 - Math.pow(k * 0.34 / 1.8, 2)) * 0.98; ctx.moveTo(x - w, yy); ctx.lineTo(x + w, yy); }
        ctx.stroke();
        ctx.strokeStyle = col.line; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.moveTo(x - rr, y); ctx.quadraticCurveTo(x - rr, y - rr * 1.7, x, y - rr * 1.8); ctx.quadraticCurveTo(x + rr, y - rr * 1.7, x + rr, y); ctx.stroke();
        ctx.fillStyle = '#2b1c12'; ctx.fillRect(x - 1.5, y - rr * 0.9, 3, 3.2);
      }
      sack(ctx, bb.x + 8, bb.y - 2); sack(ctx, bb.x + 13, bb.y + 1);
      break;
    }
    case 'storehouse':
      door(ctx, c, 9, 7);
      awning(ctx,c,h,"#7f7753");
      logs(ctx, bb.x + 3, bb.y - 3);
      jar(ctx, l.x + 10, l.y + 6, 1); jar(ctx, l.x + 16, l.y + 8, 0.85);
      sack(ctx, top.x - 8, top.y + 3); sack(ctx, top.x + 5, top.y + 1);
      break;
    case 'tablethouse': {
      door(ctx, c, 11, 6);
      // tabuleta-insígnia na parede direita, com marcas em cunha
      const mx = (bb.x + r.x) / 2 + 3, my = (bb.y + r.y) / 2 - h + 9;
      ctx.fillStyle = '#d9c8a2'; ctx.fillRect(mx - 6, my - 7, 12, 10);
      ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 0.9; ctx.strokeRect(mx - 6, my - 7, 12, 10);
      ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 1;
      for (let row = 0; row < 3; row++) for (let k = 0; k < 3; k++) line(ctx, mx - 4 + k * 3.4, my - 5 + row * 3, mx - 2.8 + k * 3.4, my - 4.2 + row * 3);
      window_(ctx, (l.x + bb.x) / 2 - 9, (l.y + bb.y) / 2 - h + 6 - 4.5);
      jar(ctx, top.x - 9, top.y + 4, 0.8);
      break;
    }
    case 'embassy': {
      // Casa dos emissários (rodada 36): a porta, a tabuleta selada sobre ela, dois estandartes na cor do dono, que
      // hospeda esta casa na cidade aliada, e os presentes à frente.
      door(ctx, c, 9, 6);
      const mx = (l.x + bb.x) / 2 - 6, my = (l.y + bb.y) / 2 - h + 7;
      ctx.fillStyle = '#d9c8a2'; ctx.fillRect(mx - 4, my - 5, 8, 7);
      ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 0.8; ctx.strokeRect(mx - 4, my - 5, 8, 7);
      ctx.fillStyle = shade(o.color, 0.85); ctx.beginPath(); ctx.arc(mx, my - 1.5, 1.6, 0, Math.PI * 2); ctx.fill();
      for (const p of [l, r]) {
        const left = p === l, x = p.x + (left ? 7 : -7), y = p.y + 2;
        ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 1.4; line(ctx, x, y, x, y - 22);
        ctx.fillStyle = o.color; poly(ctx, [{ x, y: y - 22 }, { x: x + (left ? -7 : 7), y: y - 19 }, { x, y: y - 15 }]); ctx.fill();
        ctx.strokeStyle = col.line; ctx.lineWidth = 0.7; ctx.stroke();
      }
      jar(ctx, bb.x - 6, bb.y - 1, 0.8); sack(ctx, bb.x + 6, bb.y - 1);
      break;
    }
    case 'barracks': {
      door(ctx, c, 10, 7);
      // estante de lanças junto à parede esquerda, escudo pendurado na direita, poste de treino
      for (let i = 0; i < 5; i++) {
        const x = l.x + 14 + i * 5, y = l.y + 7 + i * 2.5;
        ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1.3; line(ctx, x, y, x + 3, y - 20);
        ctx.fillStyle = '#9a9a9a'; poly(ctx, [{ x: x + 3, y: y - 21 }, { x: x + 1.8, y: y - 17.5 }, { x: x + 4.4, y: y - 18 }]); ctx.fill();
      }
      const sx = (bb.x + r.x) / 2 + 6, sy = (bb.y + r.y) / 2 - h + 10;
      ctx.fillStyle = shade(o.color, 0.8); ctx.fillRect(sx - 4, sy - 7, 8, 12);
      ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1; ctx.strokeRect(sx - 4, sy - 7, 8, 12);
      ctx.fillStyle = '#d9c8a2'; ctx.beginPath(); ctx.arc(sx, sy - 1, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a4026'; ctx.lineWidth = 2.4; line(ctx, r.x - 14, r.y - 2, r.x - 14, r.y - 16);
      ctx.fillStyle = '#b89a6a'; ctx.beginPath(); ctx.ellipse(r.x - 14, r.y - 14, 2.6, 2.2, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
  }
}

function paintCenter(ctx, b, o, col, prog) {
  const s = b.size, H = WALL_H.center;
  const h = H * prog;
  const c0 = corners(s, 0.1), c1 = corners(s, 0.1 + s * 0.2).map((p) => ({ x: p.x, y: p.y - h }));
  prism(ctx, c0, h, col, { stage: o.stage, buttress: true, noParapet: true });
  prism(ctx, c1, h, col, { stage: o.stage, buttress: true, noParapet: true });
  if (o.complete) {
    const ty = -2 * h;
    // santuário no alto, com porta; estandarte animado pelo renderizador
    const cs = corners(s, 0.1 + s * 0.33).map((p) => ({ x: p.x, y: p.y + ty }));
    prism(ctx, cs, 14, col, { stage: o.stage });
    door(ctx, cs, 8, 5);
    // Friso de cones de argila em duas faces do santuário.
    for(const [p,q] of [[cs[3],cs[2]],[cs[2],cs[1]]]) {
      for(let j=0;j<12;j++){
        const u=j/12, v=(j+1)/12;
        const x=p.x+(q.x-p.x)*u, y=p.y+(q.y-p.y)*u-11;
        const dx=(q.x-p.x)*(v-u), dy=(q.y-p.y)*(v-u);
        ctx.fillStyle=j%3===0?'#dbaf69':j%3===1?'#3d6770':'#964533';
        poly(ctx,[{x,y},{x:x+dx,y:y+dy},{x:x+dx/2,y:y+dy/2+3}]);ctx.fill();
      }
    }
    stairs(ctx, c0[2], 0, ty + (cs[2].y - ty), 7, col);
    jar(ctx, c0[3].x + 10, c0[3].y + 7, 0.9); jar(ctx, c0[3].x + 15, c0[3].y + 9.5, 0.75);
    // altar com braseiro no pátio
    ctx.fillStyle = col.wallR; ctx.fillRect(c0[1].x - 16, c0[1].y - 8, 6, 5);
    ctx.fillStyle = col.roof; ctx.fillRect(c0[1].x - 17, c0[1].y - 10, 8, 2.5);
    ctx.strokeStyle = col.line; ctx.lineWidth = 0.8; ctx.strokeRect(c0[1].x - 17, c0[1].y - 10, 8, 2.5);
    ctx.fillStyle = '#d9742c'; ctx.beginPath(); ctx.ellipse(c0[1].x - 13, c0[1].y - 11, 2.2, 1, 0, 0, Math.PI * 2); ctx.fill();
  }
}

// Cidade da região (capítulo 2): muro em volta, casas e o templo no meio. Sem muralha (derrubada
// pelo conquistador), sobram trechos baixos e entulho; ficha "Cerco e brecha".
// Muralha da cidade com as folhas da muralha e do portão (art/expansao): anel de 12 tramos num
// terreno de 4 × 4, de trás para a frente, com o interior pintado no meio. As linhas da folha são o
// estado (inteira, em obra, danificada, ruína) e as colunas, o eixo. A quina da frente tem desenho
// próprio; as outras três saem de meio tramo de cada eixo, cortado no prumo da quina.
function cityRing(ctx,o,inside){
 const tile=(x,y,mask,gate=false)=>{ctx.save();ctx.translate((x-y)*TW/2,(x+y-3)*TH/2);
  drawFortification(ctx,gate?'gate':'wall',{...o,wallMask:mask});ctx.restore();};
 // Anel 4x4: as torres compartilham exatamente os mesmos pontos de encaixe dos trechos.
 tile(0,0,3);tile(1,0,5);tile(2,0,5);tile(3,0,6);
 tile(0,1,10);tile(0,2,10);tile(0,3,9);
 inside();
 tile(3,1,10);tile(1,3,5);tile(3,2,10,true);tile(2,3,5);tile(3,3,12);
}

function paintCity(ctx, b, o) {
  const col = PALETTE[1];   // tijolo aparente: o reboco branco é do templo
  const s = b.size, H = WALL_H.city;
  const variant=o.cityVariant||0;
  const out = corners(s, 0.20), inn = corners(s, 0.44);
  const wallH = o.razed ? 4 : H;
  const wallOpts = { stage: 1, noParapet: !!o.razed };   // tijolo aparente: a muralha da cidade não é rebocada
  const side = (i, j, a = 0, z = 1) => {
    const f = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    return [f(out[i], out[j], a), f(out[i], out[j], z), f(inn[i], inn[j], z), f(inn[i], inn[j], a)];
  };
  const scene = (type, u, v, w, h) => {
    const ox = (u - v) * TW * 0.25, oy = (u + v) * TH * 0.25;
    ctx.save(); ctx.translate(ox, oy); const ok = drawScenery(ctx, type, w, h, 3); ctx.restore();
    return ok;
  };
  const house = (u, v) => {
    if (scene('house', u, v, 38, 36)) return;
    const ox = (u - v) * TW * 0.25, oy = (u + v) * TH * 0.25;
    prism(ctx, corners(0.8, 0).map((p) => ({ x: p.x + ox, y: p.y + oy })), 8, col, { stage: 1, noParapet: true });
  };
  const inside = () => {
    house(-1.9,0);house(0,-1.9);
    if(variant===1)house(-1.1,-1.1);
    if(variant===2){scene('granary',-1.8,.8,34,30);scene('storehouse',.8,-1.8,36,32);}
    if (hasExpansion('wall')) { house(-1.75, 1.1); house(1.1, -1.75); }
    if (!scene('center', -.3, -.3, 76, 78)) {
      prism(ctx, corners(s, 1.25), 14, col, { stage: 1, buttress: true, noParapet: true });
      prism(ctx, corners(s, 1.55).map((p) => ({ x: p.x, y: p.y - 14 })), 11, col, { stage: 1, buttress: true, noParapet: true });
    }
    if (hasExpansion('wall')) { house(-0.6, 1.7); house(1.7, -0.6); }
    house(1.15, 0.3); house(0.3, 1.15);
  };
  ctx.fillStyle = 'rgba(146,112,74,.6)'; poly(ctx, hasExpansion('wall') ? corners(s, 0.5) : inn); ctx.fill();
  ctx.save();poly(ctx,corners(s,.6));ctx.clip();ctx.strokeStyle='rgba(220,192,147,.42)';ctx.lineWidth=6;
  for(const d of [-1,1]){ctx.beginPath();ctx.moveTo(-s*TW*.33,-d*s*TH*.28);ctx.lineTo(s*TW*.33,d*s*TH*.28);ctx.stroke();}ctx.restore();
  if (hasExpansion('wall')&&hasExpansion('corner-tower')&&hasExpansion('gate-directions')) {
    cityRing(ctx, o, inside);
    marker(ctx, 0, s * TH * 0.48 - 11, o.shape, o.color, 4.2);
    return;
  }
  // Sem a folha da muralha: muro de trás, interior e só então o muro da frente, pela profundidade.
  prism(ctx, side(3, 0), wallH, col, wallOpts);
  prism(ctx, side(0, 1), wallH, col, wallOpts);
  inside();
  if (o.razed) {
    for (const [i, j] of [[1, 2], [2, 3]]) {
      prism(ctx, side(i, j, 0, 0.38), 5, col, wallOpts);
      prism(ctx, side(i, j, 0.62, 1), 3.5, col, wallOpts);
      for (let k = 0; k < 6; k++) { const q = side(i, j, 0.4 + k * 0.04, 0.42 + k * 0.04)[0]; ctx.fillStyle = k % 2 ? '#9c7a55' : '#7f6245'; ctx.fillRect(q.x - 1.5, q.y - 1 + (k % 3), 3, 2); }
    }
  } else {
    prism(ctx, side(1, 2), wallH, col, { stage: 1 });
    prism(ctx, side(2, 3), wallH, col, { stage: 1 });
    door(ctx, side(2, 3, 0.36, 0.64), 11, 6);
  }
  marker(ctx, 0, s * TH * 0.48 - 4, o.shape, o.color, 4.2);
}

function paintMonument(ctx, b, o, col, prog) {
  const s = b.size, H = WALL_H.monument;
  const h = H * prog;
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const inset = 0.1 + i * (s * 0.17);
    const ci = corners(s, inset).map((p) => ({ x: p.x, y: p.y - i * h }));
    prism(ctx, ci, h, col, { stage: o.stage, buttress: true, noParapet: true });
  }
  if (o.complete) {
    const ty = -tiers * h;
    const cs = corners(s, 0.1 + s * 0.38).map((p) => ({ x: p.x, y: p.y + ty }));
    prism(ctx, cs, 12, col, { stage: o.stage });
    door(ctx, cs, 7, 4.5);
    stairs(ctx, corners(s, 0.1)[2], 0, ty + (cs[2].y - ty), 6, col);
  }
}

function paintFarm(ctx, b, o) {
  const s = b.size;
  const c = corners(s, 0.05);
  ctx.fillStyle = o.complete ? (o.irrigated ? '#8ea04a' : '#b1a04e') : '#8c7850';
  poly(ctx, c); ctx.fill();
  // sulcos
  ctx.strokeStyle = 'rgba(70,50,20,0.45)'; ctx.lineWidth = 1;
  const rows = 7;
  for (let i = 1; i < rows; i++) {
    const f = i / rows;
    const a = iso(0.05 + f * (s - 0.1) - s / 2, 0.05 - s / 2), d = iso(0.05 + f * (s - 0.1) - s / 2, s - 0.05 - s / 2);
    line(ctx, a.x, a.y, d.x, d.y);
  }
  if (o.complete) {
    // plantas de cevada em fileiras (verdes com irrigação, douradas na seca)
    const stalk = o.irrigated ? '#5f8a35' : '#9c8a3a', head = o.irrigated ? '#c9c56a' : '#e0c25a';
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k < 6; k++) {
        const p = iso(0.12 + (i + 0.5) / rows * (s - 0.24) - s / 2, 0.12 + (k + 0.5) / 6 * (s - 0.24) - s / 2);
        ctx.strokeStyle = stalk; ctx.lineWidth = 0.9;
        line(ctx, p.x, p.y, p.x - 1, p.y - 5); line(ctx, p.x, p.y, p.x + 1.2, p.y - 4.2);
        ctx.fillStyle = head;
        ctx.beginPath(); ctx.ellipse(p.x - 1, p.y - 5.6, 0.9, 1.7, -0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (o.irrigated) {
    // canal central com valas laterais
    const a = iso(0.05 - s / 2, 0), d = iso(s - 0.05 - s / 2, 0);
    ctx.strokeStyle = '#2f5f8a'; ctx.lineWidth = 3.4; line(ctx, a.x, a.y, d.x, d.y);
    ctx.strokeStyle = '#5a9ac8'; ctx.lineWidth = 1.6; line(ctx, a.x, a.y - 0.6, d.x, d.y - 0.6);
    ctx.strokeStyle = 'rgba(60,110,160,0.7)'; ctx.lineWidth = 1;
    for (let i = 1; i < rows; i += 2) {
      const f = i / rows;
      const p = iso(0.05 + f * (s - 0.1) - s / 2, 0), q1 = iso(0.05 + f * (s - 0.1) - s / 2, -s / 2 + 0.2), q2 = iso(0.05 + f * (s - 0.1) - s / 2, s / 2 - 0.2);
      line(ctx, p.x, p.y, q1.x, q1.y); line(ctx, p.x, p.y, q2.x, q2.y);
    }
  }
  // muretas de barro em volta
  ctx.strokeStyle = 'rgba(95,70,35,0.8)'; ctx.lineWidth = 2; poly(ctx, c); ctx.stroke();
  ctx.strokeStyle = 'rgba(235,215,170,0.35)'; ctx.lineWidth = 0.8; poly(ctx, corners(s, 0.09)); ctx.stroke();
  const m = iso(0.3 - s / 2, 0.3 - s / 2);
  marker(ctx, m.x, m.y - 2, o.shape, o.color, 3.4);
}

function paintQuay(ctx, b, o, col) {
  const s = b.size;
  const c = corners(s, 0.08);
  const up = (p) => ({ x: p.x, y: p.y - 4 });
  // estacas e plataforma de madeira
  ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 2.2;
  for (const p of [c[1], c[2], c[3], { x: (c[2].x + c[3].x) / 2, y: (c[2].y + c[3].y) / 2 }, { x: (c[1].x + c[2].x) / 2, y: (c[1].y + c[2].y) / 2 }]) line(ctx, p.x, p.y + 3, p.x, p.y - 4);
  ctx.fillStyle = '#8f6a45'; poly(ctx, c.map(up)); ctx.fill();
  ctx.strokeStyle = 'rgba(50,30,15,0.5)'; ctx.lineWidth = 0.9;
  for (let i = 1; i < 7; i++) {
    const f = i / 7;
    const a = iso(0.08 - s / 2, 0.08 + f * (s - 0.16) - s / 2), d = iso(s - 0.08 - s / 2, 0.08 + f * (s - 0.16) - s / 2);
    line(ctx, a.x, a.y - 4, d.x, d.y - 4);
  }
  ctx.strokeStyle = col.line; ctx.lineWidth = 1; poly(ctx, c.map(up)); ctx.stroke();
  // rolo de corda e fardos
  ctx.strokeStyle = '#c8b07a'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(c[3].x + 12, c[3].y + 2, 3.4, 1.8, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(c[3].x + 12, c[3].y + 2, 1.8, 0.9, 0, 0, Math.PI * 2); ctx.stroke();
  sack(ctx, c[0].x + 2, c[0].y + 8); sack(ctx, c[0].x + 8, c[0].y + 11, '#cdb070');
  // o barco de junco é desenhado por quadro pelo renderizador (paintBoat), balançando
}

function scaffold(ctx, s, prog) {
  const c = corners(s, 0.08);
  const H = 18 + s * 3;
  ctx.strokeStyle = 'rgba(110,80,45,0.95)'; ctx.lineWidth = 1.5;
  for (const p of c) line(ctx, p.x, p.y, p.x, p.y - H);
  ctx.beginPath();
  c.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y - H * 0.65) : ctx.moveTo(p.x, p.y - H * 0.65)));
  ctx.closePath(); ctx.stroke();
  ctx.lineWidth = 1; line(ctx, c[3].x, c[3].y - H * 0.65, c[2].x, c[2].y - H);
  // pilha de tijolos crus à frente (diminui conforme a obra avança)
  const n = Math.max(1, Math.round(4 * (1 - prog)));
  for (let k = 0; k < n; k++) {
    const x = c[2].x + 10 + (k % 2) * 6, y = c[2].y - 2 - Math.floor(k / 2) * 3;
    ctx.fillStyle = '#b48a62'; ctx.fillRect(x, y - 3, 6, 3);
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.strokeRect(x, y - 3, 6, 3);
  }
}

// ------------------------------------------------------------- recursos naturais

export const NODE_BOX = { tree: { x0: -29, y0: -74, x1: 29, y1: 8 }, fruit: { x0: -29, y0: -74, x1: 29, y1: 8 }, palm: { x0: -30, y0: -69, x1: 30, y1: 8 }, clay: { x0: -25, y0: -20, x1: 25, y1: 11 }, ...SAHEL_NODE_BOX, ...INDUSTRIAL_NODE_BOX, ...MOTOR_NODE_BOX, ...COLDWAR_NODE_BOX };

export function nodeKey(n, o) {
  return `n:${coldwarArtRevision()}:${modernRevision()}:${natureRevision()}:${n.type}:${o.theme||''}:${Math.min(3, Math.max(0, Math.floor((1-o.frac) * 4)))}:${o.variant | 0}`;
}

// o: { frac (quanto resta), variant (0–2: formas diferentes) }
export function paintNode(ctx, type, o) {
  if(paintNature(ctx,type,o))return;
  if (type === 'fruit') {   // Japão: árvore de folhas largas com frutos alaranjados (o que resta é o que dá para colher)
    paintNode(ctx, 'tree', { ...o, variant: 2+3*((o.variant|0)%3) });
    const n = 3 + Math.round(5 * Math.min(1, o.frac)), v = o.variant | 0;
    ctx.fillStyle = '#e07a2a';
    for (let i = 0; i < n; i++) { const a = i * 2.4 + v, r = 4 + (i % 3) * 2.6; ctx.beginPath(); ctx.arc(Math.cos(a) * r, -24 + Math.sin(a) * r * 0.6, 1.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,230,180,0.6)';
    for (let i = 0; i < n; i += 2) { const a = i * 2.4 + v, r = 4 + (i % 3) * 2.6; ctx.beginPath(); ctx.arc(Math.cos(a) * r - 0.5, -24.6 + Math.sin(a) * r * 0.6, 0.6, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  if (paintSahelNode(ctx, type, o)) return;
  if (paintIndustrialNode(ctx, type, o)) return;   // capítulo 5: carvão e minério de ferro (render/industrial.js)
  if (paintMotorNode(ctx, type, o)) return;   // era 7 (rodada 40): o poço de petróleo (render/motor.js)
  if (paintColdWarNode(ctx, type, o)) return;   // era 10 (rodada 44): a mina de urânio (render/coldwar.js)
  const f = 0.6 + 0.4 * Math.min(1, o.frac);
  const v = (o.variant | 0) % 3;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (type === 'tree' || type === 'palm') {
    const kind = type === 'tree' && v === 1 ? 'poplar' : type;
    const width = (type === 'palm' ? 56 : v === 2 ? 54 : 47) * f;
    shadow(ctx,4,1,11*f,3.8*f,.12);shadow(ctx,1,.5,4.5*f,2*f,.24);
    const variant=(o.variant|0)%8,stretch=.88+(variant%4)*.035;
    ctx.save();ctx.scale(variant%2?-stretch:stretch,1);
    const painted=drawScenery(ctx,kind,width,(v===1?72:65)*f*(.92+(variant%3)*.035),2);ctx.restore();if(painted)return;
  }
  if (type === 'tree') {
    shadow(ctx, 1, 0.5, 11, 4.2);
    // tronco afunilado com lado sombreado; três portes: redondo, alto e largo
    const trunkH = v === 1 ? 22 : v === 2 ? 12 : 16;
    ctx.fillStyle = '#6b4a2b';
    poly(ctx, [{ x: -2.4, y: 0 }, { x: 2.4, y: 0 }, { x: 1.5, y: -trunkH }, { x: -1.5, y: -trunkH }]); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    poly(ctx, [{ x: 0.3, y: 0 }, { x: 2.4, y: 0 }, { x: 1.5, y: -trunkH }, { x: 0.3, y: -trunkH }]); ctx.fill();
    ctx.strokeStyle = '#5a3d22'; ctx.lineWidth = 1.2; line(ctx, 0.5, -trunkH + 2, 4.5, -trunkH - 4); line(ctx, -0.5, -trunkH + 4, -4, -trunkH - 1);
    // copa em camadas: sombra atrás, massa, luz em cima
    const g1 = v === 2 ? '#3f6a2f' : '#4a7a35', g2 = v === 2 ? '#5a8a3f' : '#669a47', g3 = v === 2 ? '#86b25c' : '#93be64';
    const top = -trunkH + 2, rx = v === 1 ? 7 : v === 2 ? 12.5 : 9.5, hh = (v === 1 ? 16 : v === 2 ? 10 : 14) * f;
    const grad = ctx.createRadialGradient(-3, top - hh * 1.2, 2, 1, top - hh * 0.9, rx * 1.6);
    grad.addColorStop(0, g3); grad.addColorStop(0.55, g2); grad.addColorStop(1, g1);
    ctx.fillStyle = g1; ctx.beginPath(); ctx.ellipse(1.5, top - hh * 0.9, rx * f, hh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(-1.5, top - hh * 0.85, rx * 0.85 * f, hh * 0.9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(3, top - hh * 1.3, rx * 0.65 * f, hh * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    if (v === 2) { ctx.beginPath(); ctx.ellipse(-6, top - hh * 0.6, rx * 0.5 * f, hh * 0.6, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = g3; ctx.beginPath(); ctx.ellipse(-3.5, top - hh * 1.35, rx * 0.45 * f, hh * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,40,10,0.5)'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.ellipse(1.5, top - hh * 0.9, rx * f, hh, 0, 0, Math.PI * 2); ctx.stroke();
    // Folhagem agrupada, com bordas quebradas e luz incidindo do alto à esquerda.
    for(let j=0;j<96;j++) {
      const a=j*2.39996+v, rad=Math.sqrt((j+.5)/96);
      const dx=Math.cos(a)*rad, dy=Math.sin(a)*rad;
      const px=dx*rx*f, py=top-hh+dy*hh;
      const lift=Math.sqrt(Math.max(0,1-rad*rad));
      const light=.79+.29*lift-.20*dx-.19*dy+.07*Math.sin(j*17);
      ctx.fillStyle=shade('#678046',light);
      ctx.beginPath();ctx.ellipse(px,py,2.7*f,1.7*f,-.24,0,Math.PI*2);ctx.fill();
    }
  } else if (type === 'palm') {
    shadow(ctx, 1, 0.5, 10, 4);
    // tronco curvo com marcas das folhas velhas (duas curvaturas)
    const bend = v === 1 ? -3 : 4, cx = v === 1 ? -1 : 2, cy = -27;
    ctx.strokeStyle = '#7a5a36'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(bend, -13, cx, cy); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,25,10,0.45)'; ctx.lineWidth = 0.8;
    for (let k = 1; k < 8; k++) { const t = k / 8, x = 2 * (1 - t) * t * bend + t * t * cx, y = cy * t * t - 13 * 2 * (1 - t) * t; ctx.beginPath(); ctx.arc(x, y, 1.9, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke(); }
    // folhas: pontas afuniladas em dois verdes, nervura clara
    const n = v === 2 ? 9 : 8;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.08 + i / (n - 1) * 0.84) + (i % 2 ? 0.08 : -0.08);
      const len = (12 + (i % 3) * 2.5) * f, dir = { x: Math.cos(a) * len, y: -Math.sin(a) * len * 0.5 + len * 0.45 };
      const tip = { x: cx + dir.x, y: cy + dir.y }, nx = -dir.y / len * 2.6, ny = dir.x / len * 2.6;
      ctx.fillStyle = i % 2 ? '#4b8a3a' : '#5f9e44';
      poly(ctx, [{ x: cx, y: cy }, { x: cx + dir.x * 0.5 + nx, y: cy + dir.y * 0.5 + ny }, tip, { x: cx + dir.x * 0.5 - nx, y: cy + dir.y * 0.5 - ny }]); ctx.fill();
      ctx.strokeStyle = 'rgba(15,40,10,0.45)'; ctx.lineWidth = 0.7; ctx.stroke();
      ctx.strokeStyle = 'rgba(210,235,170,0.5)'; ctx.lineWidth = 0.6; line(ctx, cx, cy, tip.x, tip.y);
    }
    // cachos de tâmaras
    for (const [dx, dy] of [[-3, 2], [4, 1]]) {
      for (let k = 0; k < 5; k++) { ctx.fillStyle = k % 2 ? '#c67a2a' : '#b0631f'; ctx.beginPath(); ctx.arc(cx + dx + (k % 2) * 1.6 - 0.8, cy + dy + k * 1.3, 1.1 * f, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.fillStyle = '#5a3d22'; ctx.beginPath(); ctx.ellipse(cx, cy, 2.2, 1.4, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.save();ctx.scale(v===1?-1:1,1);
    const bluff=drawScenery(ctx,'barranco',34*f,13*f,4);
    if(bluff){ctx.translate(-5,4);drawScenery(ctx,'seixos',10*f,4*f,1);}
    ctx.restore();if(bluff)return;
    // barreiro: cova com borda, água no fundo, tijolos secando ao sol e uma pá
    ctx.fillStyle = '#b08a60'; ctx.beginPath(); ctx.ellipse(0, -2, 17 * f, 8.5 * f, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7d4f33'; ctx.beginPath(); ctx.ellipse(-1, -2.5, 12.5 * f, 6 * f, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5f3a26'; ctx.beginPath(); ctx.ellipse(-2, -2, 8 * f, 3.8 * f, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(95,140,160,0.75)'; ctx.beginPath(); ctx.ellipse(-3, -1.2, 5 * f, 2.2 * f, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(60,35,15,0.45)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.ellipse(0, -2, 17 * f, 8.5 * f, 0, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const x = 6 + (k % 3) * 5, y = -12 + Math.floor(k / 3) * 3.4;
      ctx.fillStyle = k % 2 ? '#c08a5e' : '#b57f55'; ctx.fillRect(x, y, 4.5, 2.8);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x, y, 4.5, 0.9);
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.5; ctx.strokeRect(x, y, 4.5, 2.8);
    }
    ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1.4; line(ctx, -12, -4, -8, -16);
    ctx.fillStyle = '#8a8a86'; poly(ctx, [{ x: -14, y: -4 }, { x: -9.5, y: -5.5 }, { x: -10.5, y: -1 }, { x: -14.5, y: 0 }]); ctx.fill();
  }
}

export { iso, TW, TH };

// ---------------------------------------------------------------- caravana de burros (core/trade.js)

export const CARAVAN_BOX = { x0: -34, y0: -58, x1: 34, y1: 8 };
export function caravanKey(o) { return `caravan:${regionalRevision()}:${o.held ? 1 : 0}:${o.waiting ? 1 : 0}:${o.cargo || 'none'}:${o.color || '-'}:${o.dir||0}:${o.frame||0}:${o.shape||'square'}:${o.walking?1:0}`; }

// Burro de carga com o condutor atrás; a carga (sacos, lingotes ou toras) vai nos alforjes; ×
// quando retida, … quando parada por caminho fechado.
export function paintCaravan(ctx, o) {
  const walking=o.walking&&hasExpansion('caravan-walk');
  if(paintRegionalPose(ctx,'trade-caravan',{...o,frame:o.walking?Math.floor((o.frame||0)/2):0},38,60,2)||drawExpansion(ctx,walking?'caravan-walk':'caravan',(o.dir||0)*(walking?8:4)+(o.frame||0)%(walking?8:4),60,44,2)) {
    marker(ctx,0,-45,o.shape||'square',o.color||'#bca56d',3.4);
    // Carga e impedimento em emblemas estáveis: não flutuam sobre um alforje errado ao girar.
    if(o.cargo) {ctx.save();ctx.translate(21,-9);
      if(paintRegionalPose(ctx,'trade-cargo',{dir:0,column:cargoColumn(o.cargo)},9,11,2)){}
      else if(o.cargo==='food')sack(ctx,0,3,.65);
      else if(o.cargo==='wood'){ctx.fillStyle='#be9057';ctx.fillRect(-4,-2,8,2);ctx.fillRect(-4,1,8,2);}
      else {ctx.fillStyle='#c97f4d';poly(ctx,[{x:-4,y:0},{x:0,y:-3},{x:4,y:0},{x:0,y:3}]);ctx.fill();}
      ctx.restore();
    }
    if(o.held||o.waiting){ctx.fillStyle=o.held?'#ff9789':'#ffe3a4';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillText(o.held?'×':'…',0,-36);}
    return;
  }
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(0, 2, 16, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  donkey(ctx, 0, 0, 1, OUT);
  const cargo = o.cargo || null;
  if (cargo === 'food') { sack(ctx, -4, -12); sack(ctx, 3, -12); }
  else if (cargo === 'copper') {
    for (const [x, y] of [[-4, -12], [2, -12]]) {
      ctx.fillStyle = '#b86a32'; ctx.beginPath(); ctx.moveTo(x - 3, y); ctx.quadraticCurveTo(x, y - 4, x + 3, y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
    }
  } else if (cargo === 'wood') {
    ctx.fillStyle = '#8a5c34'; ctx.fillRect(-9, -14.5, 18, 3); ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.strokeRect(-9, -14.5, 18, 3);
    ctx.fillStyle = '#d9b07a'; ctx.beginPath(); ctx.ellipse(9, -13, 1.4, 1.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  // condutor: figura pequena atrás do animal, com o cajado e a flâmula do dono
  ctx.fillStyle = '#c9ad66'; ctx.fillRect(-15, -12, 4, 9);
  ctx.fillStyle = '#d9a977'; ctx.beginPath(); ctx.arc(-13, -14.5, 2.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 0.9; line(ctx, -18, -20, -18, -3);
  if (o.color) {
    ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(-18, -20); ctx.lineTo(-12, -18); ctx.lineTo(-18, -16); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = OUT; ctx.lineWidth = 0.6; ctx.stroke();
  }
  if (o.held) { ctx.fillStyle = '#b3261e'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('×', -4, -21); }
  else if (o.waiting) { ctx.fillStyle = '#e8c56a'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('…', -4, -21); }
}

// Burro: pernas, corpo, pescoço, cabeça com as orelhas compridas e o rabo; s = escala.
function donkey(ctx, x, y, s, lineColor) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = lineColor; ctx.lineWidth = 0.8;
  ctx.fillStyle = '#7a6250';
  for (const lx of [-6, -3, 4, 7]) ctx.fillRect(lx - 0.8, -4, 1.6, 5);
  ctx.beginPath(); ctx.ellipse(0, -7, 9, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, -9); ctx.lineTo(12, -14); ctx.lineTo(14, -13); ctx.lineTo(11, -8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(14, -14.5, 3.2, 2, -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#8c7461';
  for (const ex of [12.5, 14.5]) { ctx.beginPath(); ctx.moveTo(ex, -16); ctx.lineTo(ex + 0.6, -20); ctx.lineTo(ex + 1.6, -16); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  ctx.strokeStyle = '#4a3a2e'; ctx.lineWidth = 0.9; line(ctx, -9, -7, -12, -2);
  ctx.restore();
}

// ---------------------------------------------------------------- engenhos de cerco (core/systems.js, updateScale)

export const LADDER_BOX = { x0: -48, y0: -50, x1: 48, y1: 12 };
export function ladderKey(o) { return `ladder:${o.up ? 1 : 0}:${o.dx}:${o.dy}:${o.frame}:${o.moving ? 1 : 0}:${o.dir ?? '-'}:${o.faction || '-'}:${o.color || '-'}:${o.shape || '-'}`; }

// Retrato de botão e de painel, pintado uma vez a partir do próprio desenho do engenho.
const engineThumbs = new Map();
export function engineThumbnail(type) {
  const thumbKey=type+':'+regionalRevision();
  if (!engineThumbs.has(thumbKey)) {
    const c = document.createElement('canvas');
    c.width = 112; c.height = 112;
    const x = c.getContext('2d');
    const tower = type === 'siegeTower', k = tower ? 1.05 : 1.4;
    x.translate(56, tower ? 100 : 86); x.scale(k, k);
    if (tower) paintTower(x, { frame: 0, up: false, dx: 0, dy: 0, noMarker: true });
    else paintLadder(x, { frame: 1, up: false, dx: 0, dy: 0, dir: 1, faction: 'lagash', moving: true, noMarker: true });
    engineThumbs.set(thumbKey, c.toDataURL());
  }
  return engineThumbs.get(thumbKey);
}

// Miniatura da embaixada (rodada 36), desenhada pelo mesmo código do mapa, com a cor do dono.
export function embassyThumbnail(color = '#406e91',arch = '') {
  const thumbKey = 'embassy:' + modernRevision() + ':' + color+':'+arch;
  if (!engineThumbs.has(thumbKey)) {
    const c = document.createElement('canvas');
    c.width = 112; c.height = 112;
    const x = c.getContext('2d'), box = buildingBox('embassy', 2);
    const k = Math.min(104 / (box.x1 - box.x0), 104 / (box.y1 - box.y0));
    x.translate(56 - k * (box.x0 + box.x1) / 2, 56 - k * (box.y0 + box.y1) / 2); x.scale(k, k);
    paintBuilding(x, { type: 'embassy', size: 2 }, { complete: true, progress: 1, color, shape: 'square', stage: 1, arch, hideMarker: true });
    engineThumbs.set(thumbKey, c.toDataURL());
  }
  return engineThumbs.get(thumbKey);
}

// Dois trilhos e os degraus entre dois pontos.
function ladderRails(ctx, ax, ay, bx, by, w, rungs) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, px = (-dy / L) * w, py = (dx / L) * w;
  ctx.lineCap = 'round';
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.7;   // degraus de vara, amarrados nos trilhos
  for (let k = 1; k <= rungs; k++) {
    const q = k / (rungs + 1), x = ax + dx * q, y = ay + dy * q;
    line(ctx, x + px, y + py, x - px, y - py);
  }
  ctx.strokeStyle = '#c49a62'; ctx.lineWidth = 1.05;
  for (let k = 1; k <= rungs; k++) {
    const q = k / (rungs + 1), x = ax + dx * q, y = ay + dy * q;
    line(ctx, x + px, y + py, x - px, y - py);
  }
  for (const [color, width, off] of [[OUT, 2.9, 0], ['#8d6840', 1.9, 0], ['#c79f69', 0.7, -0.35]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    line(ctx, ax + px, ay + py + off, bx + px, by + py + off);
    line(ctx, ax - px, ay - py + off, bx - px, by - py + off);
  }
}

// Carregador de lado: pernas, tanga, tronco e cabeça (a escada passa no ombro).
function bearer(ctx, x, step) {
  ctx.strokeStyle = '#7a5236'; ctx.lineWidth = 2;
  line(ctx, x, -6, x - 2 - step, 0);
  line(ctx, x, -6, x + 2 + step, 0);
  ctx.fillStyle = '#e6dab8'; ctx.fillRect(x - 2.6, -9, 5.2, 4);
  ctx.fillStyle = '#b57d55'; ctx.fillRect(x - 2.2, -15, 4.4, 7);
  ctx.beginPath(); ctx.arc(x, -17.5, 2.6, 0, Math.PI * 2); ctx.fill();
}

// Escada: levada por dois homens ou, encostada, do pé (a origem) até o alto do tramo vizinho (o.dx, o.dy).
export function paintLadder(ctx, o) {
  ctx.lineJoin = 'round';
  if (o.up) {
    shadow(ctx, 0, 1, 9, 3);
    const tx = o.dx * 0.7, ty = o.dy * 0.7 - 24;
    ladderRails(ctx, 0, 0, tx, ty, 3.2, 6);
    marker(ctx, tx, ty - 5, o.shape, o.color, 3);
    return;
  }
  if (o.dir != null && o.faction) {   // dois trabalhadores das folhas de imagem, com a escada no ombro
    const theta = (o.dir * Math.PI) / 4, ux = Math.cos(theta), uy = Math.sin(theta) * 0.5, gap = 13, reach = 30, h = 26;
    const man = (s) => {
      ctx.save(); ctx.translate(ux * gap * s, uy * gap * s);
      const painted = drawBearer(ctx, { ...o, frame: (o.frame * 3 + (s > 0 ? 6 : 0)) % 12 });
      ctx.restore();
      return painted;
    };
    const rear = uy >= 0 ? -1 : 1;
    if (man(rear)) {
      ladderRails(ctx, -ux * reach, -uy * reach - h, ux * reach, uy * reach - h, 2.3, 11);
      man(-rear);
      if (!o.noMarker) marker(ctx, 0, -45, o.shape, o.color, 3);
      return;
    }
  }
  const odd = o.frame % 2, bob = odd ? -0.7 : 0, step = odd ? 1.5 : 0;
  shadow(ctx, 0, 1, 24, 4);
  bearer(ctx, -11, step);
  bearer(ctx, 11, 1.5 - step);
  ladderRails(ctx, -26, -14.5 + bob, 26, -14.5 + bob, 2.4, 11);
  marker(ctx, -26, -20 + bob, o.shape, o.color, 2.6);
}

export const TOWER_BOX = { x0: -48, y0: -106, x1: 48, y1: 24 };
export function towerKey(o) { return `tower:${regionalRevision()}:${o.dmg?1:0}:${o.destroyed?1:0}:${o.moving?1:0}:${o.arch||''}:${o.dir|0}:${o.up ? 1 : 0}:${o.dx}:${o.dy}:${o.frame}:${o.color || '-'}:${o.shape || '-'}`; }

// Torre de cerco: armação de madeira coberta de couro sobre rodas maciças, plataforma no alto e,
// encostada, a prancha que desce até o muro.
export function paintTower(ctx, o) {
  const H = 62, lift = 7, a = 0.4;
  const t = iso(-a, -a), r = iso(a, -a), b = iso(a, a), l = iso(-a, a);
  const top = (p) => ({ x: p.x, y: p.y - H }), base = (p) => ({ x: p.x, y: p.y - lift });
  const along = (p, q, k, h) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k - h });
  ctx.lineJoin = 'round';
  shadow(ctx, 0, 2, 32, 12, 0.25);
  if((!o.destroyed&&!o.dmg&&o.moving&&paintRegionalCycle(ctx,'siege-tower',o,80,86,4))||paintRegionalPose(ctx,'siege-tower',{...o,column:o.destroyed?5:o.dmg?4:o.moving?((o.frame|0)&3):0},80,86,4)){
    if(o.up&&!o.destroyed)ladderRails(ctx,0,-H+2,o.dx*.85,o.dy*.85-16,5,7);
    if(!o.noMarker&&!o.destroyed)marker(ctx,0,-94,o.shape,o.color,3);
    return;
  }
  if ((o.arch==='banco'&&drawMaliPose(ctx,'siege',Math.floor((o.dir||0)/4),(o.dir||0)%4,68,90,4))||drawTowerSheet(ctx,o.frame)) {   // a folha do Mali vale só no capítulo 3
    if (o.up) ladderRails(ctx, 0, -H + 2, o.dx * 0.85, o.dy * 0.85 - 16, 5, 7);
    if (!o.noMarker) marker(ctx, 0, -H - 14, o.shape, o.color, 4);
    return;
  }
  const turn = (o.frame * Math.PI) / 4;
  for (const [p, q] of [[l, b], [b, r]]) {
    for (const k of [0.22, 0.78]) {
      const c = along(p, q, k, 4);
      ctx.fillStyle = '#4e3a24'; ctx.strokeStyle = OUT; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 5.6, 6.6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(210,175,120,0.55)'; ctx.lineWidth = 0.8;
      line(ctx, c.x - 3.6 * Math.cos(turn), c.y - 4.4 * Math.sin(turn), c.x + 3.6 * Math.cos(turn), c.y + 4.4 * Math.sin(turn));
    }
  }
  for (const [p, q, color] of [[l, b, '#8a6a44'], [b, r, '#6a5034']]) {
    ctx.fillStyle = color; poly(ctx, [base(p), base(q), top(q), top(p)]); ctx.fill();
    ctx.strokeStyle = 'rgba(40,25,12,0.45)'; ctx.lineWidth = 0.8;
    for (const h of [20, 33, 46]) { const u = along(p, q, 0, h), v = along(p, q, 1, h); line(ctx, u.x, u.y, v.x, v.y); }
    for (const k of [0.33, 0.66]) { const u = along(p, q, k, lift), v = along(p, q, k, H); line(ctx, u.x, u.y, v.x, v.y); }
    ctx.strokeStyle = OUT; ctx.lineWidth = 1; poly(ctx, [base(p), base(q), top(q), top(p)]); ctx.stroke();
  }
  ctx.fillStyle = '#a58352'; poly(ctx, [top(t), top(r), top(b), top(l)]); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#6f5535';
  for (const p of [t, r, b, l]) ctx.fillRect(p.x - 1.3, p.y - H - 6, 2.6, 6);
  if (o.up) ladderRails(ctx, 0, -H + 2, o.dx * 0.85, o.dy * 0.85 - 16, 5, 7);
  marker(ctx, 0, -H - 14, o.shape, o.color, 4);
}




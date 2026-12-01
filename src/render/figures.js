import {personScale,personWidth,scaledPersonBox} from './proportions.js';
import {paintColdwarSprite,coldwarArtRevision} from './coldwar-art.js';
import {paintAviationSprite,aviationRevision} from './aviation-art.js';
import {paintedPlate} from './aviation-finish.js';
import {paintWarUnit,warRevision} from './greatwar-art.js';
import {paintModern,modernRevision} from './modern-art.js';
import {paintPaintedUnit,paintedUnitReady,paintedUnitMarkerY} from './painted-art.js';
import {paintRegionalUnit,regionalUnitReady,regionalRevision,regionalUnitMarkerY} from './regional-units.js';
import {finishFace} from './finish.js';
import {paintFiltered} from './finish-layer.js';
import {paintGunnerArt,GUNNER_BOX,gunnerMarkerY} from './gunner-art.js';
import {drawExpansion,hasExpansion} from './expansion-art.js';
// Figuras articuladas — pessoas, carro de guerra e animais — desenhadas a partir de um
// esqueleto 3D projetado na vista isométrica 2:1, como nos jogos de referência (o Age of
// Empires desenha 8 direções por unidade; aqui 5 são desenhadas e 3 espelhadas).
// Eixos do esqueleto, em px de sprite: f (frente), r (direita), u (cima). A direção θ gira
// o esqueleto no plano do chão; a projeção leva (hx, hy, u) à tela como (hx, hy/2 − u), e a
// profundidade hy ordena as partes (maior = mais perto da câmera). Cada quadro de animação
// é uma pose: pernas, braços, inclinação do tronco, posição da ferramenta ou da arma.
// Nada aqui lê o estado do jogo: o renderizador escolhe direção, animação e quadro.

import { drawArcher, archerSheetReady, drawSlinger, slingerSheetReady, drawVillager, drawSpearman, drawFactionWagon, drawGazelle, spearmanSheetReady, villagerSheetReady } from './villager.js';
import { drawHorseman, HORSEMAN_BOX } from './sahel.js';
import { bodyMeshes, drawMesh } from './body-mesh.js';
import { shade, mix, marker, shadow, poly, OUT, SKIN, SKIN_D, HAIR, CLOTH } from './paint.js';

export const FRAMES = { idle: 2, look: 4, walk: 12, work: 6, attack: 6, die: 6 };
export const STRIDE = { worker: 0.62, spearman: 0.76, archer: 0.76, slinger: 0.7, wagon: 1.1, gazelle: 0.95, horseman: 1.15 };
export const TOOLS = ['axe', 'hoe', 'sickle', 'mallet', 'pick', 'harvest'];      // machado, enxada, foice, maço, colher tâmaras
export const STRIKE = { axe: 3, hoe: 3, mallet: 3, sickle: -1, pick: 3, harvest: -1 };   // quadro em que a ferramenta bate
export const DIRS = 8;
export const DRAWN_DIRS = [0, 1, 2, 6, 7];                            // E, SE, S, N, NE; O, SO e NO espelham

// Direção (0 = E/direita da tela, 1 = SE, 2 = S/para a câmera, 3 = SO, 4 = O, 5 = NO,
// 6 = N/para o fundo, 7 = NE) a partir de um deslocamento no mundo, em tiles.
export function dirFromDelta(dx, dy) {
  const th = Math.atan2(dx + dy, dx - dy);
  return ((Math.round(th / (Math.PI / 4)) % 8) + 8) % 8;
}

// Direção desenhada e espelhamento: 0, 1, 2, 6 e 7 são desenhadas; 3, 4 e 5 espelham 1, 0 e 7.
export function drawnDir(d) {
  d = (((d | 0) % 8) + 8) % 8;
  return d <= 2 || d >= 6 ? { d, face: 1 } : { d: (12 - d) % 8, face: -1 };
}

// ------------------------------------------------------------- esqueleto e projeção

const K = 0.5;                       // achatamento do plano do chão na vista 2:1

// Projeta (f, r, u) com a direção theta; fall gira o corpo inteiro em torno de r, com o
// pivô nos pés (positivo = cai para trás). Devolve {x, y, d} (d = profundidade).
export function projector(theta, fall = 0) {
  const ct = Math.cos(theta), st = Math.sin(theta), ca = Math.cos(fall), sa = Math.sin(fall);
  return (f, r, u) => {
    const f2 = f * ca - u * sa, u2 = u * ca + f * sa;
    const hx = f2 * ct - r * st, hy = f2 * st + r * ct;
    return { x: hx, y: hy * K - u2, d: hy };
  };
}

// Inclinação do tronco em torno do quadril (altura pivot), no plano f-u; negativo = à frente.
function tilt(f, u, ang, pivot) {
  if (!ang) return [f, u];
  const v = u - pivot, c = Math.cos(ang), s = Math.sin(ang);
  return [f * c - v * s, v * c + f * s + pivot];
}

function hull(pts) {
  const p = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// Anel horizontal (elipse no plano do chão): a ao longo de r, b ao longo de f.
function ring(P, f0, r0, u0, a, b, n = 10) {
  const pts = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push(P(f0 + b * Math.cos(t), r0 + a * Math.sin(t), u0)); }
  return pts;
}

// Sólido: envoltória convexa dos pontos, com degradê da esquerda (luz) para a direita.
function solid(ctx, pts, color, outline = OUT, lw = 0.9, light = 1.08, dark = 0.8) {
  const h = hull(pts);
  if (h.length < 3) return h;
  let x0 = Infinity, x1 = -Infinity;
  for (const p of h) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; }
  const g = ctx.createLinearGradient(x0, 0, Math.max(x1, x0 + 0.01), 0);
  g.addColorStop(0, shade(color, light)); g.addColorStop(0.55, color); g.addColorStop(1, shade(color, dark));
  ctx.fillStyle = g; poly(ctx, h); ctx.fill();
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = lw; ctx.stroke(); }
  return h;
}

function seg(ctx, a, b, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function chain(ctx, pts, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
}
function dot(ctx, p, rx, ry, color, outline = null) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  if (outline) { ctx.strokeStyle = outline; ctx.lineWidth = 0.8; ctx.stroke(); }
}
// Ponto de um vetor 3D (f, r, u) mais um deslocamento ao longo de dir (cos a, 0, −sin a).
// Membros afunilados com luz lateral e articulações definidas mesmo à distância.
function limb(ctx, a, b, radius, endRadius, color) {
  const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
  if(len < .1) return;
  const nx=-dy/len, ny=dx/len;
  const gradient=ctx.createLinearGradient(a.x-nx*radius,a.y-ny*radius,a.x+nx*radius,a.y+ny*radius);
  gradient.addColorStop(0,shade(color,.65));
  gradient.addColorStop(.48,shade(color,1.18));
  gradient.addColorStop(1,shade(color,.86));
  ctx.fillStyle=gradient;
  ctx.beginPath();ctx.moveTo(a.x+nx*radius,a.y+ny*radius);
  ctx.lineTo(b.x+nx*endRadius,b.y+ny*endRadius);
  ctx.quadraticCurveTo(b.x+dx/len*endRadius,b.y+dy/len*endRadius,b.x-nx*endRadius,b.y-ny*endRadius);
  ctx.lineTo(a.x-nx*radius,a.y-ny*radius);ctx.closePath();ctx.fill();
}
function along(p, a, L) { return [p[0] + Math.cos(a) * L, p[1], p[2] - Math.sin(a) * L]; }

// ------------------------------------------------------------- pessoas

export const PERSON_BOX = { x0: -24, y0: -56, x1: 32, y1: 12 };          // x1 cobre a lança na investida
export const PERSON_BOX_DIE = { x0: -42, y0: -56, x1: 42, y1: 24 };   // deitada: ocupa a largura e, de costas para a câmera, cai abaixo dos pés
const BAZOOKA_DIE_BOX = { x0: -46, y0: -58, x1: 46, y1: 28 };   // era 9: deitado, com o tubo no chão ao lado; era 10, o míssil anticarro também
function rawPersonBox(anim, type) { return type === 'spearman' || type === 'archer' ? {x0:-42,y0:-60,x1:42,y1:24} : (type === 'bazooka' || type === 'atgm') && anim === 'die' ? BAZOOKA_DIE_BOX : type === 'arquebusier' || type === 'rifleman' || type === 'machineGun' || type === 'gasMortar' || type === 'bazooka' || type === 'atgm' ? GUNNER_BOX : type === 'horseman' ? HORSEMAN_BOX : anim === 'die' ? PERSON_BOX_DIE : PERSON_BOX; }

export function personBox(anim,type){return scaledPersonBox(rawPersonBox(anim,type),type);}

const ANIM_CODE = { idle: 'i', look: 'l', walk: 'm', work: 'k', attack: 'a', die: 'd', reload:'r', melee:'c', hurt:'h', deploy:'p', rise:'s', ready:'q' };

// o: { color, shape, bronze, dir (0–7, desenhadas 0,1,2,6,7), anim, frame, carry, tool }
export function personKey(type, o) {
  return `u:${coldwarArtRevision()}:${aviationRevision()}:${warRevision()}:${modernRevision()}:${regionalRevision()}:${paintedUnitReady(type,o)?1:0}:${o.hurt?1:0}:${o.arch||""}:${o.faction || ""}:${type}:${o.quietBadge?1:0}:${o.noMarker?1:0}:${o.compact ? 1 : 0}${o.line ? "L" : ""}:${o.color}:${o.shape}:${o.bronze ? 1 : 0}:${o.dir | 0}:${ANIM_CODE[o.anim] || "i"}${o.frame | 0}:${o.carry || ""}:${o.tool || ""}`;
}

// Investida da lança: avanço (dx), inclinação do tronco e passo à frente.
const ATTACK = [
  { dx: 0, lean: 0, lunge: 0 }, { dx: 1.5, lean: -0.05, lunge: 1 }, { dx: 4, lean: -0.12, lunge: 2.2 },
  { dx: 8, lean: -0.22, lunge: 4 }, { dx: 6, lean: -0.15, lunge: 3 }, { dx: 2, lean: -0.05, lunge: 1 },
];
// Queda: recua, os joelhos cedem, tomba para trás e fica deitada.
const DIE = [
  { fall: -0.1, drop: 0, knee: 0, arms: 0.3 }, { fall: 0.25, drop: 2.5, knee: 1.2, arms: 0.8 }, { fall: 0.7, drop: 4, knee: 2, arms: 1 },
  { fall: 1.15, drop: 5, knee: 2.4, arms: 1 }, { fall: 1.5, drop: 5.5, knee: 2.6, arms: 0.9 }, { fall: 1.52, drop: 5.5, knee: 2.6, arms: 0.6 },
];
// Ferramentas: ângulo do cabo a (0 = para a frente, negativo = erguido), mão direita
// (f, r, u) e inclinação do tronco. A ferramenta bate no quadro STRIKE.
const TOOL_FRAMES = {
  hoe: [{ a: -0.6, hand: [2, 6.5, 24], lean: -0.05 }, { a: -1.3, hand: [0, 6.5, 27], lean: 0.05 }, { a: -1.6, hand: [-1, 6.5, 28], lean: 0.1 },
    { a: 0.75, hand: [5, 6.5, 13], lean: -0.4 }, { a: 0.85, hand: [5.5, 6.5, 12], lean: -0.42 }, { a: 0.1, hand: [4, 6.5, 19], lean: -0.2 }],
  axe: [{ a: -1.3, hand: [1, 6.5, 25], lean: 0.05 }, { a: -2.0, hand: [-2, 6.5, 27], lean: 0.12 }, { a: -1.6, hand: [0, 6.5, 26], lean: 0.05 },
    { a: 0.05, hand: [6, 5, 20], lean: -0.25 }, { a: 0.1, hand: [6.5, 5, 19.5], lean: -0.28 }, { a: -0.6, hand: [3, 6, 23], lean: -0.1 }],
  mallet: [{ a: -1.0, hand: [3, 6, 24], lean: -0.1 }, { a: -1.5, hand: [1, 6, 27], lean: -0.05 }, { a: -1.2, hand: [2, 6, 25], lean: -0.1 },
    { a: -0.1, hand: [6, 4, 18], lean: -0.25 }, { a: 0, hand: [6, 4, 17.5], lean: -0.27 }, { a: -0.6, hand: [4, 5, 21], lean: -0.15 }],
  sickle: [{ hand: [7, 7, 10], lean: -0.45 }, { hand: [8, 3, 9], lean: -0.47 }, { hand: [8.5, -1, 8.5], lean: -0.5 },
    { hand: [8, -5, 9], lean: -0.48 }, { hand: [7, -1, 10], lean: -0.45 }, { hand: [6, 4, 11], lean: -0.42 }],
  pick: [{ hand: [4, 5, 36], lean: 0.05 }, { hand: [5, 4, 40], lean: 0.1 }, { hand: [4, 5, 38], lean: 0.08 },
    { hand: [3, 7, 22], lean: 0 }, { hand: [3, 7, 20], lean: -0.05 }, { hand: [3.5, 6, 28], lean: 0 }],
};
const TOOL_LEN = { hoe: 14, axe: 13, mallet: 8 };
// Operário inglês de 1830 (capítulo 5, facção 'victorian'): pele clara, calça de fustão, colete escuro
// sobre a camisa de linho, botina e chapéu de feltro de copa baixa; o lenço do pescoço na cor do dono.
const VICTORIAN = { skin: '#dcaa88', skinD: '#b98262', hair: '#5a3d26', shirt: '#e6dfcd', vest: '#463a31', trousers: '#6e5d46', boots: '#2a211a', hat: '#2e2822' };
// Fuzileiro da era 6 (rodada 38): o mesmo corpo, de farda escura (casaco e mangas azul-ferrete, calça cinza, quepe), o
// lenço do pescoço na cor do dono, e o fuzil desenhado como a arma do arcabuzeiro. Sem folha de imagem própria.
const UNIFORM = { skin: '#d2a07c', skinD: '#ac7a5a', hair: '#3b2a1c', shirt: '#2f3b58', vest: '#27314a', trousers: '#5e646e', boots: '#1d1915', hat: '#222a3c' };
// Bazuqueiro da era 9 (rodada 43): o mesmo corpo, de farda de campanha verde-oliva e capacete de aço; o lenço do pescoço
// continua na cor do dono. Farda genérica da época, sem insígnia de país algum.
const FIELD = { skin: '#d2a07c', skinD: '#ac7a5a', hair: '#3b2a1c', shirt: '#626b48', vest: '#525b3c', trousers: '#5c6047', boots: '#2c241b', hat: '#4c5638' };
// Atirador do míssil anticarro da era 10 (rodada 44): a farda de campanha mais clara, com as manchas de camuflagem
// (verde-escuro, marrom e preto) e o capacete com a capa; o lenço do pescoço na cor do dono. Genérica, sem insígnia.
const CAMO = { skin: '#d2a07c', skinD: '#ac7a5a', hair: '#3b2a1c', shirt: '#6f734f', vest: '#687050', trousers: '#646a4a', boots: '#2a241c', hat: '#5d6444' };
const CAMO_SPOTS = ['#3d4732', '#5e4a33', '#2a2a24', '#3d4732'];

export function paintPerson(ctx,type,o){
 // Ground rings retain team identity; suppress duplicate overhead badges on friendly idle workers.
 if(type==='worker'&&o.quietBadge)o={...o,noMarker:true};
 const k=personScale(type),w=personWidth(type);
 const painted=paintedUnitReady(type,o)||regionalUnitReady(type,o)||(type==='worker'&&villagerSheetReady(o))||(type==='archer'&&archerSheetReady(o))||(type==='spearman'&&spearmanSheetReady(o));
 const paint=x=>{x.save();x.scale(k*w,k);try{return paintPersonOriginal(x,type,o);}finally{x.restore();}};
 // Filter bitmap artwork only; the geometric loading fallback has many tiny draw calls.
 if(!(w>1&&painted))return paint(ctx);
 // O contraste da v71 (o do aldeão, da v72) numa tela do tamanho da figura (finish-layer.js), não na tela de destino inteira.
 const finish=type==='worker'?'contrast(1.12) saturate(1.03)':'contrast(1.08) saturate(1.04)';
 const b=rawPersonBox(o.anim||'idle',type),p=FIGURE_FINISH_PAD;
 const done=paintFiltered(ctx,finish,{x0:(b.x0-p)*k*w,y0:(b.y0-p)*k,x1:(b.x1+p)*k*w,y1:(b.y1+p)*k},paint);
 if(done)return done.value;
 ctx.save();ctx.scale(k*w,k);ctx.filter=(ctx.filter==='none'?'':ctx.filter+' ')+finish;
 try{return paintPersonOriginal(ctx,type,o);}finally{ctx.restore();}
}
const FIGURE_FINISH_PAD=24;   // folga em volta da caixa da figura, nas unidades do desenho
function paintPersonOriginal(ctx, type, o) {
  if(type==='atgm'&&paintColdwarSprite(ctx,type,o))return;
  if(type==='bazooka'&&paintAviationSprite(ctx,type,o))return;
  if(paintWarUnit(ctx,type,o))return;
  if(paintModern(ctx,type,o))return;
  const anim = o.anim || 'idle', fr = o.frame | 0, dir = o.dir | 0;
  const theta = dir * Math.PI / 4;
  if(paintRegionalUnit(ctx,type,o)){
    if(anim!=='die'&&!o.noMarker)marker(ctx,0,regionalUnitMarkerY(type,o),o.shape,o.color,o.compact?2.2:3.2);
    return;
  }
  if(paintPaintedUnit(ctx,type,o)){
    if(anim!=='die'&&!o.noMarker)marker(ctx,0,paintedUnitMarkerY(type,o),o.shape,o.color,o.compact?2.2:3.2);
    return;
  }
  // Muro de escudos (formação em linha): o escudo erguido à frente do corpo, por cima da folha
  // de imagem; de costas para a câmera, o corpo o cobre (desenhado antes).
  if (type === 'horseman') {   // capítulo 3: cavalo e cavaleiro desenhados por código (render/sahel.js)
    drawHorseman(ctx, o);
    if (anim !== 'die'&&!o.noMarker) marker(ctx, 0, o.compact ? -62 : -67, o.shape, o.color, o.compact ? 2.2 : 3.2);
    return;
  }
  // Arcabuzeiro (campanha do Japão): o corpo do trabalhador nas folhas de 8 direções, sem ferramenta,
  // e o arcabuz pintado por código; sem a folha, o desenho de reserva abaixo também leva a arma.
  if (type === 'arquebusier' && paintGunnerArt(ctx,o)) {
    if(anim!=='die'&&!o.noMarker)marker(ctx,0,gunnerMarkerY(o),o.shape,o.color,o.compact?2.2:3.2);
    return;
  }
  const wall = o.faction!=='nihon' && !!o.line && type === 'spearman' && anim !== 'die';
  const formationArt=o.faction==='umma'?'formation-umma':'formation';
  if(wall && hasExpansion(formationArt)) {
    const walking=anim==='walk'&&hasExpansion(formationArt+'-walk');
    const col=walking?1+Math.floor(fr/2)%6:anim==='walk'?1+Math.floor(fr/3)%2:anim==='attack'&&fr>=3&&fr<=4?3:0;
    shadow(ctx,0,1,6,2,.15);
    drawExpansion(ctx,walking?formationArt+'-walk':formationArt,dir*(walking?8:4)+col,42,38,1,o.dye,o.faction==='umma'?'red':null);
    if(!o.noMarker)marker(ctx,0,o.compact?-40:-45,o.shape,o.color,o.compact?2.2:3.2);
    return;
  }
  if (type === 'slinger' && slingerSheetReady(o) && drawSlinger(ctx, o)) {
    if (anim !== 'die'&&!o.noMarker) marker(ctx, 0, o.compact ? -40 : -45, o.shape, o.color, o.compact ? 2.2 : 3.2);
    return;
  }
  if (o.faction!=='nihon' && type === 'archer' && archerSheetReady(o) && drawArcher(ctx, o)) {
    if (anim !== 'die'&&!o.noMarker) marker(ctx, 0, o.compact ? -40 : -45, o.shape, o.color, o.compact ? 2.2 : 3.2);
    return;
  }
  if (o.faction==='lagash'||o.faction==='umma') {
    const sheet = type==='worker' ? villagerSheetReady(o) : type==='archer' ? archerSheetReady(o) : type==='spearman' && spearmanSheetReady(o);
    const behind = wall && sheet && Math.sin(theta) < -0.1;
    if (behind) lineShield(ctx, o, theta);
    if (sheet && ((type==='worker' && drawVillager(ctx,o)) || (type==='spearman' && drawSpearman(ctx,o)) || (type==='archer' && drawArcher(ctx,o)))) {
      if (wall && !behind) lineShield(ctx, o, theta);
      if(anim!=='die'&&!o.noMarker) marker(ctx,0,o.compact?-40:-45,o.shape,o.color,o.compact?2.2:3.2);
      return;
    }
  }
  const spear = type === 'spearman';
  const mg = type === 'machineGun', gasm = type === 'gasMortar', bz = type === 'bazooka', atg = type === 'atgm', rifle = type === 'rifleman' || mg || gasm || bz || atg, gunner = rifle || type === 'arquebusier';   // era 7 (rodada 40): a metralhadora, de farda; era 8 (rodada 41): o morteiro de gás; era 9 (rodada 43): a bazuca; era 10 (rodada 44): o míssil anticarro
  const jp=!rifle&&(o.arch==='nihon'||o.faction==='nihon');
  const vic = rifle||o.faction === 'victorian'||jp;
  const VIC=atg?CAMO:bz?FIELD:rifle?UNIFORM:jp?{...VICTORIAN,shirt:'#b8b3a1',vest:'#485964',trousers:'#454f57',boots:'#695a42',hat:'#a48c56',hair:'#28251f'}:VICTORIAN;   // capítulo 5: roupa de 1830 no corpo desenhado por código
  const kneel = atg && (anim === 'attack' || anim === 'reload');   // era 10: ajoelhado atrás do lançador no tripé
  const carry = !spear && o.carry ? o.carry : null;
  // O desenho de reserva conserva os nomes antigos: pick era o gesto de colher frutos.
  const fallbackTool = o.tool === 'harvest' ? 'pick' : o.tool === 'pick' ? 'hoe' : o.tool;
  const tool = gunner ? null : !spear && !carry && TOOLS.includes(o.tool) ? fallbackTool : (!spear && !carry && anim === 'work' ? 'hoe' : null);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // ---- pose
  const ph = anim === 'walk' ? (fr / FRAMES.walk) * Math.PI * 2 : 0;
  const s = Math.sin(ph), c = Math.cos(ph);
  let rise = anim === 'walk' ? Math.abs(s) * 1.2 : anim === 'idle' && fr ? 0.4 : 0;
  let lean = 0, fall = 0, drop = 0, yaw = 0, armsUp = 0;
  let legL = { sw: 0, lift: 0 }, legR = { sw: 0, lift: 0 };
  let pose = null;
  if (anim === 'walk') {
    // Um pé suporta o corpo enquanto o outro avança. Com carga o quadril oscila menos.
    const reach = carry ? .78 : spear ? 1.24 : 1.05;
    const clearance = carry ? 1.65 : 3.1;
    legL = { sw: s * reach, lift: Math.max(0, c) * clearance };
    legR = { sw: -s * reach, lift: Math.max(0, -c) * clearance };
    rise = (1 - Math.abs(s)) * (carry ? .5 : .95);
    lean = carry === 'food' ? -.025 : carry ? -.14 : spear ? -.045 : -.08;
  } else if (anim === 'look') {
    yaw = [0.55, 0.55, -0.55, 0][fr % 4];
  } else if (anim === 'attack' && spear) {
    pose = ATTACK[fr % 6]; lean = pose.lean;
    legL = { sw: pose.lunge * 0.9, lift: 0 }; legR = { sw: -pose.lunge * 0.5, lift: 0 };
  } else if (anim === 'work' && tool) {
    pose = TOOL_FRAMES[tool][fr % 6]; lean = pose.lean;
    legL = { sw: 0.5, lift: 0 }; legR = { sw: -0.5, lift: 0 };
  } else if (anim === 'die') {
    const d = DIE[fr % 6]; fall = d.fall; drop = d.drop; armsUp = d.arms;
    legL = { sw: d.knee, lift: 0 }; legR = { sw: d.knee * 0.7, lift: 0 };
  }
  if (kneel) lean = -0.25;   // debruçado sobre a mira
  const P = projector(theta, fall);
  const H = kneel ? 8.4 : 14 + rise - drop;            // altura do quadril (ajoelhado, bem mais baixa)
  // tronco e tudo acima inclinam em torno do quadril
  const PB = (f, r, u) => { const [f1, u1] = tilt(f, u, lean, H); const twist = anim === 'walk' ? s * (carry ? .035 : .10) : 0;
    return P(f1 - r * twist, r + f1 * twist, u1); };
  const uu = (u) => u + (H - 14);                      // alturas nominais (quadril a 14) → atuais
  const parts = [];
  const add = (d, fn) => parts.push({ d, fn });

  shadow(ctx, 0, 0.5, 8.5, 3.6,.13);
  if(anim!=='die'&&!o.noMarker){
    const support=legL.lift<=legR.lift?P(legL.sw*4.1,-2.8,0):P(legR.sw*4.1,2.8,0);
    shadow(ctx,support.x,support.y,2.9,1.15,.21);
  }

  // ---- pernas (sempre sob o saiote)
  const legs = [];
  for (const [side, lg] of [[-1, legL], [1, legR]]) {
    const hip = P(0, side * 2.6, H);
    // ajoelhado (era 10): o joelho esquerdo no chão com a canela deitada para trás; o pé direito plantado à frente
    const knee = kneel ? (side < 0 ? P(1.4, side * 2.7, 1.0) : P(5.6, side * 2.8, 6.6)) : P(lg.sw * 2.5 + lg.lift * .48 + drop * 0.6, side * 2.6, H - 6.5 + lg.lift * 1.2 - drop * 0.4);
    const foot = kneel ? (side < 0 ? P(-4.8, side * 2.8, 0.8) : P(5.0, side * 2.9, 1.0)) : P(lg.sw * 4.1 + drop * 0.3, side * 2.8, 1 + lg.lift);
    const toe = kneel ? (side < 0 ? P(-6.6, side * 2.8, 0.5) : P(7.4, side * 2.9, 0.6)) : P(lg.sw * 4.1 + drop * 0.3 + 2.4, side * 2.8, 0.6 + lg.lift);
    legs.push({ d: knee.d, fn: () => {
      if (vic) {   // calça comprida e botina de couro
        const cloth = knee.d > 0 ? VIC.trousers : shade(VIC.trousers, .8);
        limb(ctx,hip,knee,2.45,1.9,cloth);limb(ctx,knee,foot,1.95,1.4,cloth);
        seg(ctx,hip,knee,.48,shade(cloth,1.3));seg(ctx,knee,foot,.42,shade(cloth,.65));
        const crease={x:knee.x+1,y:knee.y+1};seg(ctx,knee,crease,.6,shade(cloth,1.35));
        if (atg) { const at = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); dot(ctx, at(hip, knee, 0.42), 1.05, 0.7, CAMO_SPOTS[side > 0 ? 1 : 0]); dot(ctx, at(knee, foot, 0.5), 0.9, 0.6, CAMO_SPOTS[side > 0 ? 2 : 3]); }   // as manchas da camuflagem
        seg(ctx,foot,toe,2.6,VIC.boots);seg(ctx,{x:foot.x,y:foot.y-1},{x:toe.x,y:toe.y-1},.45,shade(VIC.boots,1.7));dot(ctx,foot,1.3,.8,VIC.boots);
        return;
      }
      const skin = knee.d > 0 ? SKIN : SKIN_D;
      limb(ctx,hip,knee,2.2,1.5,skin);limb(ctx,knee,foot,1.75,.9,skin);
      seg(ctx,foot,toe,2.3,'#513922');dot(ctx,foot,1,.55,'#c09a64'); } });
  }
  legs.sort((a, b) => a.d - b.d).forEach((l) => l.fn());

  // ---- saiote (kaunakes estilizado, em tufos), tronco, cabeça
  const kiltColor = spear ? mix(o.color,'#705442',.4) : mix(CLOTH,'#b99565',.26);
  const hem = spear ? 7 : 8.5;
  const flutter = anim === 'walk' ? s * (carry ? .45 : 1.15) : 0;
  const kC = PB(0, 0, uu(10));
  if (vic) add(kC.d - 0.01, () => {   // o assento da calça e o cinto, no lugar do saiote
    drawMesh(ctx,bodyMeshes.tunic,(f,r,z)=>PB(f*.8,r*.9,uu(11.4+3.8*z)),VIC.trousers);
    const belt = PB(0, 0, uu(15));
    chain(ctx, ring(PB, 0, 0, uu(15), 4.6, 3.8, 14).filter((p) => p.d >= belt.d - 0.2), 1.1, '#2a1d14');
  });
  else add(kC.d - 0.01, () => {
    drawMesh(ctx,bodyMeshes.tunic,(f,r,z)=>PB(f-flutter*(1-z),r,uu(hem+(15-hem)*z)),kiltColor);
    // Godês verticais: tecido em baixo relevo, com pregas que abrem no passo.
    for(let j=0;j<16;j++){
      const angle=j*Math.PI/8, ca=Math.cos(angle), sa=Math.sin(angle);
      const waist=PB(5.3*ca,4.3*sa,uu(14.8));
      const fold=PB(6.8*ca-flutter*.65,5.4*sa,uu(hem+1.1));
      if(fold.d <= kC.d) continue;
      seg(ctx,waist,fold,.72,shade(kiltColor,.66));
      seg(ctx,{x:waist.x+.48,y:waist.y},{x:fold.x+.6,y:fold.y},.54,shade(kiltColor,1.14));
    }
    // Laterais sobrepostas e bordado seguem o volume da roupa em todas as direções.
    const edge = PB(-flutter,0,uu(hem+.8));
    const border = ring(PB,-flutter,0,uu(hem+.8),7.25,5.65,24);
    for(let i=0;i<border.length;i++){
      const a=border[i], b=border[(i+1)%border.length];
      if(a.d>edge.d && b.d>edge.d) seg(ctx,a,b,spear?1.65:1.8,o.color);
    }
    const belt = PB(0, 0, uu(15));
    chain(ctx, ring(PB, 0, 0, uu(15), 5.6, 4.5, 14).filter((p) => p.d >= belt.d - 0.2), 1.4, '#3a2416');
  });
  const tC = PB(0, 0, uu(20));
  add(tC.d, () => {
    drawMesh(ctx,bodyMeshes.torso,(f,r,z)=>PB(f,r,uu(15+10*z)),vic?VIC.vest:SKIN);
    // Manto cruzado sobre o ombro do lanceiro; linho cru sobre o do trabalhador.
    const sash = spear ? mix(o.color,'#937554',.22) : mix(o.color,CLOTH,.25);
    for(const facing of vic?[]:[-1,1]) {
      const mid=PB(facing*4.5,0,uu(20));
      if(mid.d <= tC.d) continue;
      const pts=[[3.8,-4.5,24],[4.8,-2.2,24.8],[3.9,3.8,16.2],[3.0,2.8,15]];
      ctx.fillStyle=sash;poly(ctx,pts.map(([f,r,u])=>PB(facing*f,r,uu(u))));ctx.fill();
    }
    if(bz){for(const face of [-1,1]){const mid=PB(face*4.8,0,uu(20));if(mid.d>tC.d){const panel=[PB(face*4.8,-3.2,uu(16)),PB(face*4.8,3.2,uu(16)),PB(face*4.8,3.2,uu(24)),PB(face*4.8,-3.2,uu(24))];paintedPlate(ctx,panel,'cloth');for(const side of [-1,1]){seg(ctx,PB(face*4.9,side*2.7,uu(24)),PB(face*5,side*1.7,uu(16)),.95,'#9c8e65');const p=PB(face*5.05,side*2.4,uu(17));ctx.fillStyle='#827652';ctx.fillRect(p.x-1.3,p.y-1.4,2.6,3);seg(ctx,{x:p.x-1.3,y:p.y-.7},{x:p.x+1.3,y:p.y-.7},.4,'#c1ad7d');}}}}
    if(vic){
      const front=PB(4.8,0,uu(20));
      if(front.d>tC.d){
       finishFace(ctx,[PB(4.7,-3,uu(16)),PB(4.7,3,uu(16)),PB(4.7,3,uu(24)),PB(4.7,-3,uu(24))],'wood');
       for(const side of [-1,1]){
        seg(ctx,PB(4.7,side*2.7,uu(17)),PB(4.7,side*2.7,uu(22)),.55,shade(VIC.vest,1.5));
        seg(ctx,PB(4.9,side*1.3,uu(18)),PB(4.8,side*3.1,uu(18.4)),.6,'#a28e6f');
       }
       if(jp){seg(ctx,PB(4.9,-2,uu(24)),PB(4.9,2,uu(18)),1.4,VIC.shirt);seg(ctx,PB(4.9,-3,uu(16)),PB(4.9,3,uu(16)),2.1,o.color);}
      }
    }
    if (vic&&!jp) {   // colete: o decote em V mostra a camisa, três botões e o lenço do pescoço na cor do dono
      const front = PB(4.6, 0, uu(20));
      if (front.d > tC.d + 0.5) {
        ctx.fillStyle = VIC.shirt; poly(ctx, [PB(4.4,-2.2,uu(24.7)), PB(4.9,0,uu(19.4)), PB(4.4,2.2,uu(24.7))]); ctx.fill();
        for (const u of [18.4, 17.1, 15.9]) dot(ctx, PB(4.95, 0, uu(u)), .36, .36, '#c9b98e');
      }
      const neck = PB(0, 0, uu(25.2));
      chain(ctx, ring(PB, 0, 0, uu(25.2), 2.9, 2.6, 12).filter((p) => p.d >= neck.d - 0.3), 1.5, o.color);
    }
    if (atg) {   // era 10: as manchas da camuflagem no tronco, só as do lado que se vê
      const spots = [[4.2, -2.2, 21.6, 1.3, 0.8], [4.0, 1.9, 17.2, 1.1, 0.7], [1.2, 4.8, 19.4, 1.2, 0.8], [1.6, -4.8, 22.0, 1.0, 0.7], [-2.6, 4.2, 22.6, 1.2, 0.8], [-3.0, -4.0, 17.8, 1.1, 0.8], [-4.4, 0.8, 20.4, 1.3, 0.8], [-1.0, -4.9, 16.6, 0.9, 0.6]];
      spots.forEach(([f, r, u, rx, ry], i) => { const p = PB(f, r, uu(u)); if (p.d > tC.d + 0.3) dot(ctx, p, rx, ry, CAMO_SPOTS[i % 4]); });
    }
    if (spear) {
      const mantle = jp?'#333e46':o.bronze ? '#846038' : '#79503a';
      drawMesh(ctx,bodyMeshes.armor,(f,r,z)=>PB(f,r,uu(19+6*z)),mantle);
      for(const height of [20.3,22.7]){
        const mid=PB(0,0,uu(height));
        for(const p of ring(PB,0,0,uu(height),5.9,4.5,12)){
          if(p.d>mid.d+.4) dot(ctx,p,1.1,.75,o.bronze?'#c99d58':'#ac8155');
        }
      }
    }
    const chest = PB(4.5, 0, uu(21));
    if (chest.d > tC.d + 2) { ctx.strokeStyle = 'rgba(60,30,10,0.25)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(PB(2.6, -2.8, uu(21.5)).x, PB(2.6, -2.8, uu(21.5)).y); ctx.lineTo(PB(2.9, 0, uu(20.3)).x, PB(2.9, 0, uu(20.3)).y); ctx.lineTo(PB(2.6, 2.8, uu(21.5)).x, PB(2.6, 2.8, uu(21.5)).y); ctx.stroke(); }
  });
  const hC = PB(0, 0, uu(30.5));
  const PH = (f, r, u) => {const k=vic?.82:1;return PB(k*(f * Math.cos(yaw) - r * Math.sin(yaw)),k*(f * Math.sin(yaw) + r * Math.cos(yaw)),vic?uu(30)+(u-uu(30))*.9:u);};   // feições giram com o olhar
  add(hC.d + 0.02, () => {
    drawMesh(ctx,bodyMeshes.head,(f,r,z)=>PH(f,r,uu(26+9.5*z)),vic?VIC.skin:SKIN);
    // cabelo: calota atrás da cabeça
    const back = PH(-2.3, 0, uu(31));
    ctx.save(); ctx.beginPath(); ctx.arc(hC.x, hC.y, vic?3.95:4.8, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = vic ? VIC.hair : HAIR; ctx.beginPath(); ctx.arc(back.x, back.y, vic?3.8:4.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = vic?'rgba(49,35,25,.35)':OUT; ctx.lineWidth = vic?.45:.9; ctx.beginPath(); ctx.arc(hC.x, hC.y, vic?3.95:4.8, 0, Math.PI * 2); ctx.stroke();
    for (const side of [-1, 1]) { const e = PH(4.2, side * 1.9, uu(31.3)); if (e.d > hC.d + .6) {
      const brow=PH(4.15,side*1.95,uu(32.05));
      seg(ctx,brow,PH(4.34,side*.95,uu(32.15)),.54,HAIR);
      dot(ctx,e,.59,.39,'#39291f');
    } }
    const nose=PH(5,0,uu(30));
    if(nose.d>=hC.d-.3){
      const jaw=PH(3.9,0,uu(27.65));
      poly(ctx,[PH(4.1,-.7,uu(31.3)),nose,PH(4.2,.85,uu(29.5))]);
      ctx.fillStyle=vic?'#e8b896':'#d19a70';ctx.fill();dot(ctx,jaw,.89,.32,'#76503b');
    }
    if (!spear && !vic) {
      // Pano de linho dobrado: silhueta civil visível também de costas.
      const knot=PH(-3.8,0,uu(31.4)), tail=PH(-5.0-flutter*.55,1,uu(25));
      limb(ctx,knot,tail,1.9,.94,'#cdbf93');
      dot(ctx, PH(-4, 0, uu(31)), 2, 2.4, CLOTH);
      dot(ctx, PH(0, 0, uu(32)), 5.2, 1.6, CLOTH, OUT);
    }
    if(jp){
      const rim=ring(PH,0,0,uu(33.4),7.1,7.1,20),tip=PH(0,0,uu(38.2));
      for(let i=0;i<rim.length;i++){ctx.fillStyle=i%2?'#9b875f':'#b29c6e';poly(ctx,[rim[i],rim[(i+1)%rim.length],tip]);ctx.fill();}
      ctx.strokeStyle='#64563c';ctx.lineWidth=.55;poly(ctx,hull(rim));ctx.stroke();
    }
    if (bz || atg) {   // era 9: o capacete de aço, uma cúpula baixa com a aba curta em volta; era 10, com a capa e a faixa
      solid(ctx, [...ring(PH, 0.2, 0, uu(32.7), 5.5, 5.7, 16), ...ring(PH, 0.1, 0, uu(35.6), 4.6, 4.8, 14), ...ring(PH, 0, 0, uu(37.3), 2.4, 2.6, 10)], VIC.hat, OUT, 0.6, 1.32, 0.7);
      const rim = PH(0, 0, uu(32.8));
      chain(ctx, ring(PH, 0.2, 0, uu(32.8), 5.6, 5.8, 16).filter((p) => p.d >= rim.d - 0.2), 0.8, shade(VIC.hat, 0.62));
      if (atg) {
        const band = PH(0, 0, uu(34.4));
        chain(ctx, ring(PH, 0.15, 0, uu(34.4), 5.0, 5.2, 16).filter((p) => p.d >= band.d - 0.2), 0.75, '#3a3a2c');
        for (const [f, r, u, i] of [[1.6, -2.4, 35.8, 0], [-1.8, 2.6, 35.4, 1], [2.8, 2.0, 34.0, 2]]) { const p = PH(f, r, uu(u)); if (p.d > hC.d - 0.5) dot(ctx, p, 0.9, 0.5, CAMO_SPOTS[i]); }
      }
      dot(ctx, PH(0.4, 1.2, uu(36.4)), 1.1, 0.6, 'rgba(255,255,230,0.18)');
    } else if (vic&&!jp) {   // chapéu de feltro de copa baixa, com a aba e a fita
      ctx.fillStyle = VIC.hat; poly(ctx, hull(ring(PH, 0.3, 0, uu(34), 6, 6.2, 16))); ctx.fill();
      ctx.strokeStyle = 'rgba(10,8,6,0.5)'; ctx.lineWidth = 0.5; ctx.stroke();
      solid(ctx, [...ring(PH, 0.1, 0, uu(34), 3.9, 4.1, 12), ...ring(PH, 0, 0, uu(38), 3.5, 3.7, 12)], VIC.hat, OUT, 0.6, 1.3, 0.75);
      const band = PH(0, 0, uu(34.8));
      chain(ctx, ring(PH, 0.1, 0, uu(34.8), 3.95, 4.15, 14).filter((p) => p.d >= band.d - 0.2), 0.9, '#6a543c');
    }
    if (spear&&!jp) {
      const beard = PH(3.6, 0, uu(27.3));
      if (beard.d > hC.d + 0.5) dot(ctx, beard, 3.2, 1.9, HAIR);
      // capacete: couro antes do bronze; bronze depois (mudança perceptível)
      const metal=ctx.createLinearGradient(hC.x-5,hC.y-4,hC.x+5,hC.y);
      const tones=o.bronze?['#724727','#d8b371','#fae4ad','#976036','#67432a']:['#493629','#8e6d46','#b99566','#715338','#49382a'];
      tones.forEach((color,j)=>metal.addColorStop(j/4,color));
      ctx.fillStyle=metal;
      ctx.beginPath(); ctx.arc(hC.x, hC.y - 1, 5.3, Math.PI, 0); ctx.lineTo(hC.x + 5.3, hC.y + 1); ctx.lineTo(hC.x - 5.3, hC.y + 1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = o.bronze ? 'rgba(255,240,200,0.5)' : 'rgba(255,230,200,0.18)';
      ctx.beginPath(); ctx.arc(hC.x - 1.5, hC.y - 2, 2.2, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(hC.x, hC.y - 1, 5.3, Math.PI, 0); ctx.stroke();
      const cheek = PH(4.6, 0, uu(29));
      if (cheek.d > hC.d + 0.5) { ctx.fillStyle = o.bronze ? '#b57a2c' : '#4e3620'; ctx.fillRect(cheek.x - 1.5, cheek.y - 2.4, 3, 4.6); }
    }
  });

  // ---- braços e o que seguram
  const shoulder = (side) => PB(0, side * 6, uu(23.5));
  const arm = (side, hand, d) => {
    const sh = shoulder(side);
    const el = { x: (sh.x + hand.x) / 2 + side * 0.9 * Math.cos(theta), y: (sh.y + hand.y) / 2 + 0.9, d: (sh.d + hand.d) / 2 };
    add(d !== undefined ? d : el.d, () => {
      const skin=el.d>tC.d?(vic?VIC.skin:SKIN):(vic?VIC.skinD:SKIN_D);
      const sleeve=vic?(el.d>tC.d?VIC.shirt:shade(VIC.shirt,.78)):skin;   // mangas da camisa
      limb(ctx,sh,el,vic?2.15:1.95,vic?1.55:1.32,sleeve);limb(ctx,el,hand,vic?1.6:1.48,vic?1.05:.88,sleeve);
      if(vic){seg(ctx,{x:el.x-.7,y:el.y-.7},{x:hand.x-.7,y:hand.y-.7},.5,shade(sleeve,1.15));dot(ctx,el,1.7,.7,shade(sleeve,.82));}
      dot(ctx,hand,1.12,1.32,skin);
      if(vic){seg(ctx,{x:hand.x-.4,y:hand.y},{x:hand.x+.5,y:hand.y+.6},.4,shade(skin,.7));}
    });
  };
  const swing = anim === 'walk' ? s * 3.8 : 0;
  if (spear && anim === 'die' && fr >= 2) {
    // ao cair, lança e escudo vão ao chão ao lado do corpo; os braços se abrem
    const P0 = projector(theta);
    arm(1, PB(2 + armsUp * 4, 8 + armsUp * 3, uu(19 + armsUp * 10)));
    arm(-1, PB(1 + armsUp * 3, -8 - armsUp * 3, uu(18 + armsUp * 9)));
    const b = P0(-8, 10.5, 0.6), t = P0(12, 11.5, 0.9);
    add(b.d + 0.1, () => {
      seg(ctx, b, t, 1.7, '#6a4a2a');
      const pts = [P0(15, 11.6, 1), P0(12, 10.2, 1), P0(12, 12.9, 1)];
      ctx.fillStyle = o.bronze ? '#e0b060' : '#8d8d8d'; poly(ctx, pts); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.stroke();
    });
    const sc = P0(2, -13, 0.5);
    add(sc.d + 0.1, () => {
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b2]) => P0(2 + a * 5.5, -13 + b2 * 4.2, 0.5 + (a + 1) * 0.6));
      ctx.fillStyle = shade(o.color, 0.8); poly(ctx, corners); ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1; ctx.stroke();
      dot(ctx, sc, 1.5, 0.9, o.bronze ? '#e0b060' : '#6b5a46');
    });
  } else if (spear) {
    const dx = pose ? pose.dx : 0;
    const idle = anim !== 'attack';
    // em guarda a lança fica quase vertical; na investida baixa e avança à altura do peito
    const march = anim === 'walk' ? s : 0;
    const butt = idle ? [1 - march, 7, 3] : [-6 + dx * 0.3, 7, 7 + dx * 0.9], tip = idle ? [3 + march * 2, 7, 46] : [8 + dx * 1.7, 7, 44 - dx * 1.9];
    const handR = idle ? PB(1.8, 7, uu(21)) : PB(0.3 + dx * 0.9, 7, uu(23.6 - dx * 0.3));
    arm(1, handR);
    const handL = PB(3, -6, uu(19));
    arm(-1, handL);
    const b = PB(...butt), t = PB(...tip);
    add(handR.d + 0.3, () => {
      seg(ctx, b, t, 1.7, '#6a4a2a');
      // ponta: triângulo no plano do cabo
      const L = Math.hypot(tip[0] - butt[0], tip[2] - butt[2]), df = (tip[0] - butt[0]) / L, du = (tip[2] - butt[2]) / L;
      const pts = [PB(tip[0] + df * 3, tip[1], tip[2] + du * 3), PB(tip[0] + du * 1.7, tip[1], tip[2] - df * 1.7), PB(tip[0] - du * 1.7, tip[1], tip[2] + df * 1.7)];
      ctx.fillStyle = o.bronze ? '#e0b060' : '#8d8d8d'; poly(ctx, pts); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.stroke();
    });
    // escudo retangular grande (como na Estela dos Abutres), virado meio para a frente; em
    // formação (muro de escudos), de frente e mais alto, cobrindo o corpo
    const ang = o.line ? 0.25 : 0.7, half = o.line ? 9 : 7.75;
    const sc = o.line ? [4.5 - march * .85, -5.5, uu(21)] : [3.5 - march * .85, -8, uu(21.5)], tf = Math.sin(ang), tr = Math.cos(ang);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b2]) => PB(sc[0] + a * 4.75 * tf, sc[1] + a * 4.75 * tr, sc[2] + b2 * half));
    const scen = PB(...sc);
    add(scen.d + 0.5, () => {
      ctx.fillStyle = shade(o.color, 0.8); poly(ctx, corners); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; poly(ctx, [corners[0], { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 }, { x: (corners[3].x + corners[2].x) / 2, y: (corners[3].y + corners[2].y) / 2 }, corners[3]]); ctx.fill();
      ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1.1; poly(ctx, corners); ctx.stroke();
      // Rebordo em couro costurado e chapa central martelada.
      for(let j=0;j<4;j++){
        const a=corners[j], b=corners[(j+1)%4];
        seg(ctx,a,b,.95,'#b68d59');
        for(let k=1;k<5;k++) dot(ctx,{x:a.x+(b.x-a.x)*k/5,y:a.y+(b.y-a.y)*k/5},.31,.31,'#e4cd9e');
      }
      seg(ctx,corners[0],corners[2],.55,'#b29263');
      seg(ctx,corners[1],corners[3],.55,'#b29263');
      dot(ctx, scen, 1.6, 1.4, o.bronze ? '#e0b060' : '#6b5a46');
    });
  } else if (atg && anim !== 'die') {
    // Míssil anticarro (era 10, rodada 44; ficha "O míssil anticarro"): parado ou andando, o tubo do lançador ao ombro, como
    // a bazuca; no ataque e na recarga, ajoelhado atrás do lançador no tripé, com o olho na mira e as duas mãos nas
    // manoplas; no tiro (quadro 2), o sopro de trás e o clarão na boca; na recarga (quadros 1 e 2), o tubo novo nas mãos.
    // O tripé e o lançador ficam no chão (projector sem inclinação). Forma genérica: nenhuma peça real é copiada.
    if (kneel) {
      const P0 = projector(theta), loading = anim === 'reload' && (fr === 1 || fr === 2);
      const L = { head: P0(10.4, 0.4, 17.4), feet: [P0(14.6, 0.4, 0), P0(7.6, 3.4, 0), P0(7.6, -2.6, 0)], rear: P0(5.0, 0.4, 19.0), front: P0(19.0, 0.4, 19.4), sight: [P0(6.2, -1.0, 19.4), P0(9.2, -1.0, 19.6)], eye: P0(5.4, -1.0, 21.2), tube: !loading, blast: anim === 'attack' && fr === 2 ? 2 : anim === 'attack' && fr === 3 ? 1 : 0 };
      const handR = loading ? P0(3.2, 3.0, 16.4) : P0(8.0, 1.7, 17.8), handL = loading ? P0(7.4, 2.2, 18.0) : P0(8.6, -1.7, 18.8);
      arm(1, handR); arm(-1, handL);
      if (loading) L.carry = [P0(0.6, 3.4, 15.6), P0(9.4, 2.0, 18.6)];
      add(Math.max(L.front.d, L.rear.d, L.head.d, handR.d) + 0.3, () => paintAtgmLauncher(ctx, L));
    } else {
      const tp = tubePose('idle', 0), at = (q) => PB(q[0], q[1], uu(q[2]));
      const rear = at(tp.rear), front = at(tp.front), handR = at(tp.grip);
      arm(1, handR); arm(-1, PB(0.5 - swing, -7.5, uu(14)));
      add(Math.max(handR.d, rear.d, front.d) + 0.3, () => paintAtgmTube(ctx, rear, front));
    }
  } else if (bz && anim !== 'die') {
    // Bazuca (era 9, rodada 43; ficha "A bazuca"): o tubo no ombro direito. Apontando, as duas mãos nele e, no disparo, o
    // sopro de trás e o clarão da boca; na recarga, o tubo de boca para cima e o foguete entrando por trás; parado ou
    // andando, levado no ombro, de boca para baixo. Forma genérica: nenhuma peça real é copiada.
    const tp = tubePose(anim, fr), at = (q) => PB(q[0], q[1], uu(q[2]));
    const rear = at(tp.rear), front = at(tp.front), handR = at(tp.grip);
    arm(1, handR);
    if (tp.left) arm(-1, at(tp.left)); else arm(-1, PB(0.5 - swing, -7.5, uu(14)));
    const rocket = tp.rocket > 0 ? [at([tp.left[0] - 2.4, tp.left[1], tp.left[2] - 0.5]), at([tp.left[0] + 0.9, tp.left[1] + 0.3, tp.left[2] + 0.3])] : null;
    add(Math.max(handR.d, rear.d, front.d) + 0.3, () => paintBazookaTube(ctx, rear, front, tp, rocket));
  } else if (gunner && anim !== 'die') {
    // arcabuz no desenho de reserva: as duas mãos na arma ao apontar e na recarga; ao ombro, uma
    const gp = gunPose(anim, fr), B = gp.butt, M = gp.muzzle;
    const at = (t) => PB(B[0] + (M[0] - B[0]) * t, B[1] + (M[1] - B[1]) * t, uu(B[2] + (M[2] - B[2]) * t));
    const planted = gasm && (gp.aim || gp.reload);   // o morteiro de gás atira com o tubo plantado no chão, na frente
    const handR = planted ? PB(10.5, 3.6, uu(gp.reload ? 17 : 12)) : at(gp.aim ? 0.16 : 0.14), handL = planted ? PB(9.5, 1.4, uu(9)) : at(gp.aim ? 0.55 : 0.42);
    arm(1, handR);
    if (gp.aim || gp.reload) arm(-1, handL); else arm(-1, PB(0.5 - swing, -7.5, uu(14)));
    const gm = at(0.5);
    if (mg) {   // era 7 (rodada 40): a Maxim, de cano grosso com a camisa d'água; apontando, apoiada no tripé
      const fm = B[0] + (M[0] - B[0]) * 0.62, rm = B[1] + (M[1] - B[1]) * 0.62;
      const feet = gp.aim || gp.reload ? [PB(fm + 3.2, rm, 0), PB(fm - 2, rm + 2.6, 0), PB(fm - 2, rm - 2.6, 0)] : null;
      add(Math.max(handR.d, gm.d) + 0.3, () => paintMaxim(ctx, at(0), at(1), at(0.62), feet));
    } else if (gasm) {   // era 8 (rodada 41): o tubo; ao ombro andando, plantado na placa ao atirar
      const base = planted ? PB(11.5, 3.4, 0) : at(0), top = planted ? PB(15, 3.2, uu(15)) : at(0.8);
      add(Math.max(handR.d, base.d, top.d) + 0.3, () => paintGasTube(ctx, base, top, planted));
    } else add(Math.max(handR.d, gm.d) + 0.3, () => paintGun(ctx, at(0), at(1), gp));
  } else if (carry === 'food') {
    arm(1, PB(0.5, 5.2, uu(35.5))); arm(-1, PB(0.5, -5.2, uu(35.5)));
    const bc = PB(0, 0, uu(39));
    add(bc.d + 0.6, () => {
      solid(ctx, [...ring(PB, 0, 0, uu(35.5), 4.5, 4.5), ...ring(PB, 0, 0, uu(42), 6.5, 6.5)], '#c9a060');
      for (const u of [uu(38), uu(40.3)]) { const cen = PB(0, 0, u); chain(ctx, ring(PB, 0, 0, u, 4.5 + (u - uu(35.5)) * 0.3, 4.5 + (u - uu(35.5)) * 0.3, 14).filter((p) => p.d > cen.d - 0.1), 0.7, 'rgba(80,50,20,0.45)'); }
      for (const [df, dr] of [[-3.5, 0], [0, 2.2], [1.5, -2.6]]) dot(ctx, PB(df, dr, uu(43.5)), 1.3, 2.2, '#e2c66a');
    });
  } else if (carry === 'wood') {
    arm(1, PB(4, 6.5, uu(28))); arm(-1, PB(-1, -7.5, uu(14)));
    const lc = PB(1.5, 6.5, uu(30));
    add(lc.d + 0.6, () => {
      for (let k = 0; k < 3; k++) {
        const a = PB(-6, 5.5 + k * 0.9, uu(26.5 + k * 2.1)), b = PB(9, 5.5 + k * 0.9, uu(33 + k * 2.1));
        seg(ctx, a, b, 2.6, k === 1 ? '#8a6238' : '#6e4b2a');
        dot(ctx, a.d > b.d ? a : b, 1.3, 1.3, '#c9a56e');
      }
    });
  } else if (carry === 'clay') {
    arm(1, PB(0.5, 7.5, uu(14))); arm(-1, PB(0.5, -8, uu(20.5)));
    const cc = PB(0.5, -8.5, uu(17));
    add(cc.d + 0.6, () => {
      solid(ctx, [...ring(PB, 0.5, -8.5, uu(14), 3.4, 3.4), ...ring(PB, 0.5, -8.5, uu(20), 3.6, 3.6)], '#b08a58', OUT, 0.8);
      poly(ctx, hull(ring(PB, 0.5, -8.5, uu(20), 3.2, 3.2))); ctx.fillStyle = '#9a5a3a'; ctx.fill();
    });
  } else if (carry) {
    // outra carga (carvão, minério de ferro, algodão): o saco às costas, seguro pela boca sobre o ombro
    arm(1, PB(0.6, 4.2, uu(29.5))); arm(-1, PB(0.6, -4.2, uu(29.5)));
    const sc = PB(-3.4, 0, uu(27));
    add(sc.d, () => solid(ctx, [...ring(PB, -3.6, 0, uu(21.5), 3.3, 4), ...ring(PB, -2.6, 0, uu(33), 2.6, 4.6)], carry === 'coal' ? '#343133' : carry === 'iron' ? '#7c4a33' : carry === 'uranium' ? '#b5ae46' : '#b09a70', OUT, 0.7));   // era 10: o saco do minério de urânio, amarelo
  } else if (tool && tool !== 'pick' && tool !== 'sickle') {
    // ferramenta de cabo: trabalhando segue o quadro; parada ou andando vai ao ombro
    const L = TOOL_LEN[tool];
    const a = pose ? pose.a : -1.25, hand = pose ? pose.hand : [2, 6.5, 23];
    const butt = along(hand, a, -0.3 * L), tip = along(hand, a, 0.7 * L);
    const handR = PB(...hand), left = along(hand, a, 0.32 * L);
    arm(1, handR);
    if (tool === 'mallet') {
      const brick = [6.5, -2.5, pose ? 16 : 14];
      arm(-1, PB(brick[0] - 0.5, brick[1] - 1.5, brick[2] + 0.5));
      const bC = PB(...brick);
      add(bC.d + 0.4, () => solid(ctx, [...ring(PB, brick[0], brick[1], brick[2] - 1.2, 1.6, 2.4, 6), ...ring(PB, brick[0], brick[1], brick[2] + 1.2, 1.6, 2.4, 6)], '#b48a62', OUT, 0.6));
    } else arm(-1, PB(...left));
    const b = PB(...butt), t = PB(...tip);
    add(Math.max(handR.d, t.d) + 0.3, () => {
      seg(ctx, b, t, 1.9, '#6a4a2a');
      const pf = Math.sin(a), pu = Math.cos(a);                 // perpendicular ao cabo, no plano f-u
      if (tool === 'hoe' && vic && o.tool === 'pick') {   // picareta do mineiro: ferro de duas pontas atravessado no cabo
        const ax = Math.cos(a), au = -Math.sin(a);
        const head = [-5.2, -2.6, 0, 2.6, 5.2].map((k) => PB(tip[0] + pf * k - ax * Math.abs(k) * 0.32, tip[1], tip[2] + pu * k - au * Math.abs(k) * 0.32));
        chain(ctx, head, 1.8, '#4b4e53'); chain(ctx, head.slice(1, 4), 0.6, 'rgba(225,230,236,0.45)');
      } else if (tool === 'hoe') {
        const pts = [-0.8, 5.2].flatMap((k) => [-1.6, 1.6].map((w) => PB(tip[0] + pf * k, tip[1] + w, tip[2] + pu * k)));
        solid(ctx, pts, '#7f8a8a', OUT, 0.6, 1.1, 0.8);
      } else if (tool === 'axe') {
        const pts = [PB(tip[0] - pf * 0.8, tip[1], tip[2] - pu * 0.8), PB(tip[0] + pf * 4.8 + Math.cos(a) * 2, tip[1], tip[2] + pu * 4.8 - Math.sin(a) * 2), PB(tip[0] + pf * 4.8 - Math.cos(a) * 2.2, tip[1], tip[2] + pu * 4.8 + Math.sin(a) * 2.2), PB(tip[0] - Math.cos(a) * 1.6, tip[1], tip[2] + Math.sin(a) * 1.6)];
        ctx.fillStyle = o.bronze ? '#e0b060' : '#b8793a'; poly(ctx, pts); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.7; ctx.stroke();
      } else {
        solid(ctx, [...ring(PB, tip[0] - Math.cos(a) * 1.4, tip[1], tip[2] + Math.sin(a) * 1.4, 1.9, 1.9, 7), ...ring(PB, tip[0] + Math.cos(a) * 2, tip[1], tip[2] - Math.sin(a) * 2, 1.9, 1.9, 7)], '#6a4a2a', OUT, 0.6);
      }
    });
  } else if (tool === 'sickle') {
    const hand = pose ? pose.hand : [1, 7, 14];
    const handR = PB(...hand);
    arm(1, handR);
    arm(-1, pose ? PB(7, -4, 11 + (H - 14)) : PB(-0.5 - swing, -7.5, uu(14)));
    add(handR.d + 0.3, () => {
      // foice de barro cozido (ficha h.rations), lâmina curva
      const pts = [[0, 0, 0], [2.4, -0.4, -0.6], [4.6, -1.6, -1.4], [6.2, -3.6, -2], [6.8, -5.8, -2.4]].map(([a, b2, c2]) => PB(hand[0] + a, hand[1] + b2, hand[2] + c2));
      chain(ctx, pts, 1.7, '#b07a4a'); chain(ctx, pts.slice(1), 0.7, 'rgba(255,240,210,0.35)');
    });
  } else if (tool === 'pick' && pose) {
    const hand = pose.hand;
    arm(1, PB(...hand));
    arm(-1, PB(hand[0] - 1, -hand[1], hand[2] - 9));
    // tâmaras colhidas na mão (quadros em que a mão desce)
    if (fr % 6 >= 3) add(PB(...hand).d + 0.3, () => { for (let k = 0; k < 3; k++) dot(ctx, PB(hand[0] + 1, hand[1] + (k - 1) * 1.2, hand[2] - 1.5), 0.9, 0.9, k % 2 ? '#c67a2a' : '#b0631f'); });
  } else if (anim === 'die') {
    arm(1, PB(2 + armsUp * 4, 8 + armsUp * 3, uu(19 + armsUp * 10)));
    arm(-1, PB(1 + armsUp * 3, -8 - armsUp * 3, uu(18 + armsUp * 9)));
    if (bz && fr >= 2) {   // a bazuca vai ao chão ao lado do corpo
      const P0 = projector(theta), b = P0(-3, 9.5, 1.2), m = P0(13, 10.5, 1.2);
      add(Math.min(b.d, m.d) - 0.2, () => paintBazookaTube(ctx, b, m, {}, null));
    }
    if (atg && fr >= 2) {   // o tubo do míssil vai ao chão ao lado do corpo
      const P0 = projector(theta), b = P0(-3, 9.5, 1.4), m = P0(12, 10.5, 1.4);
      add(Math.min(b.d, m.d) - 0.2, () => paintAtgmTube(ctx, b, m));
    }
  } else {
    arm(1, PB(0.5 + swing, 7.5, uu(14))); arm(-1, PB(0.5 - swing, -7.5, uu(14)));
  }

  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  if (type === 'archer' && anim !== 'die') paintBow(ctx, theta, anim === 'attack' ? fr : -1);
  if (anim !== 'die'&&!o.noMarker) marker(ctx, 0, (o.compact ? -41 : -48) - (vic ? 3 : 0) + (kneel ? 6 : 0), o.shape, o.color, bz?2.1:o.compact ? 2.2 : 3.2);   // o chapéu ergue o marcador; ajoelhado, ele desce
}


// Arcabuz: coronha e boca do cano em (f, r, u), f para a frente, r para a direita, u para cima.
// Parado e andando, ao ombro; no ataque, quadros 0 a 2 apontando (o tiro sai no 2, data/units.json
// shot.release), 3 o coice, 4 e 5 a recarga, com a arma em pé e a vareta.
function gunPose(anim, fr) {
  if (anim === 'attack') {
    const k = fr % 6;
    if (k <= 3) { const kick = k === 3 ? 1.6 : 0; return { butt: [-1 - kick, 4.2, 24], muzzle: [16 - kick, 2.8, 25 + (k === 3 ? 2.2 : 0)], aim: true }; }
    return { butt: [4.5, 3, 1.5], muzzle: [6, 2.4, 31], reload: true };
  }
  return { butt: [2.6, 5.4, 15], muzzle: [-3.2, 4.8, 39] };
}

// A metralhadora Maxim (era 7, rodada 40): a caixa da culatra, a camisa d'água grossa em volta do cano e a boca; com os
// pés do tripé (feet), três pernas do meio da arma ao chão. Sem mecha: a arma é de cartucho.
function paintMaxim(ctx, b, m, mid, feet) {
  const at = (t) => ({ x: b.x + (m.x - b.x) * t, y: b.y + (m.y - b.y) * t });
  if (feet) for (const f of feet) seg(ctx, mid, f, 0.9, '#3a3833');
  seg(ctx, b, at(0.3), 2.6, '#3b3a35');
  seg(ctx, at(0.28), at(0.9), 3.3, '#55594f');
  seg(ctx, at(0.3), at(0.88), 0.7, '#8b9184');
  seg(ctx, at(0.9), m, 1.2, '#24231f');
  dot(ctx, m, 0.9, 0.9, '#141311');
}

// O morteiro de gás (era 8, rodada 41; ficha "O gás de combate"): um tubo liso curto; plantado, sobre a placa e com o
// bipé, e com a granada de faixa amarela ao lado. Forma genérica: nenhuma peça real é copiada.
function paintGasTube(ctx, b, m, planted) {
  if (planted) {
    dot(ctx, b, 3.4, 1.4, '#3b3b35');
    seg(ctx, { x: b.x + (m.x - b.x) * 0.55, y: b.y + (m.y - b.y) * 0.55 }, { x: b.x + 3.6, y: b.y + 0.3 }, 0.8, '#3a3833');
    dot(ctx, { x: b.x - 3.6, y: b.y + 0.6 }, 1.3, 0.8, '#6f6e58');
    seg(ctx, { x: b.x - 4.4, y: b.y + 0.6 }, { x: b.x - 2.8, y: b.y + 0.6 }, 0.6, '#d8c04a');
  }
  seg(ctx, b, m, 2.7, '#454a40');
  seg(ctx, b, m, 0.8, '#7f866f');
  dot(ctx, m, 1.35, 1.0, '#1b1c18');
}

// A pose da bazuca (era 9, rodada 43): a traseira e a boca do tubo, a mão do gatilho e a da frente, em (f, r, u) com as
// alturas nominais. No ataque, quadros 0 a 3 apontando (o tiro sai no 2, data/units.json shot.release), o 3 com o coice;
// 4 e 5, e a recarga, com o tubo de boca para cima e o foguete na mão esquerda (rocket: o quanto falta entrar).
function tubePose(anim, fr) {
  if (anim === 'attack') {
    const k = fr % 6, kick = k === 3 ? 1.3 : 0;
    if (k <= 3) return { rear: [-7.6 - kick, 4.4, 25.4], front: [10.6 - kick, 4.4, 26.4], grip: [2.4 - kick, 4.1, 22.8], left: [6.2 - kick, 2.6, 24.0], blast: k === 2 ? 2 : k === 3 ? 1 : 0 };
    return tubeReload(k - 4);
  }
  if (anim === 'reload') return tubeReload(fr);
  return { rear: [-6.4, 5.0, 29.8], front: [8.6, 5.0, 22.8], grip: [1.6, 5.2, 24.2], left: null };
}
function tubeReload(k) {
  const t = Math.min(1, Math.max(0, k) / 2.5);
  return { rear: [-6.2, 4.6, 22.6], front: [9.4, 4.6, 29.4], grip: [1.8, 4.4, 22.4], left: [-9.2 + 2.6 * t, 3.8, 21.0 + 1.0 * t], rocket: 1 - t };
}

// O tubo da bazuca: o cano verde-oliva grosso com o brilho de cima, a boca e a traseira abertas, o punho e a alça de
// mira; no disparo, o sopro cinza atrás e o clarão na boca; na recarga, o foguete na mão. b: a traseira; m: a boca.
function paintBazookaTube(ctx, b, m, tp, rocket) {
  const at = (t) => ({ x: b.x + (m.x - b.x) * t, y: b.y + (m.y - b.y) * t });
  const L = Math.hypot(m.x - b.x, m.y - b.y) || 1, ux = (m.x - b.x) / L, uy = (m.y - b.y) / L;
  if (tp.blast) {   // o sopro de trás
    for (let i = 0; i < 3; i++) { const d = 2.5 + i * 2.6 * tp.blast, r = 1.6 + i * 1.1 * tp.blast; ctx.fillStyle = `rgba(214,210,198,${(0.55 - i * 0.14).toFixed(2)})`; ctx.beginPath(); ctx.arc(b.x - ux * d, b.y - uy * d - i * 0.8, r, 0, Math.PI * 2); ctx.fill(); }
  }
  seg(ctx, b, m, 3.0, '#4b5539');
  seg(ctx, at(0.04), at(0.96), 0.9, '#7b8761');
  dot(ctx, b, 1.75, 1.5, '#2a2c24');
  dot(ctx, b, 0.9, 0.75, '#121310');
  dot(ctx, m, 1.5, 1.3, '#2b2e24');
  dot(ctx, m, 0.8, 0.7, '#0f100d');
  const g = at(0.55); seg(ctx, g, { x: g.x - uy * 2.2 + 0.2, y: g.y + Math.abs(ux) * 2.2 }, 0.9, '#34352c');   // o punho
  const s = at(0.64); seg(ctx, s, { x: s.x, y: s.y - 1.7 }, 0.55, '#2c2d27');   // a alça de mira
  seg(ctx, at(0.3), at(0.36), 3.3, '#3a4130');   // a braçadeira do ombro
  if (rocket) { seg(ctx, rocket[0], rocket[1], 1.9, '#5d6150'); dot(ctx, rocket[1], 0.95, 0.85, '#8a6a3a'); seg(ctx, { x: rocket[0].x - 0.6, y: rocket[0].y - 1 }, { x: rocket[0].x + 0.6, y: rocket[0].y + 1 }, 0.5, '#2a2b24'); }
  if (tp.blast === 2) {   // o clarão da boca
    const f = { x: m.x + ux * 2.2, y: m.y + uy * 2.2 }, gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 3.6);
    gr.addColorStop(0, 'rgba(255,248,214,0.95)'); gr.addColorStop(0.5, 'rgba(255,180,70,0.8)'); gr.addColorStop(1, 'rgba(255,130,40,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, 3.6, 0, Math.PI * 2); ctx.fill();
  }
}

// O tubo do míssil anticarro (era 10): mais grosso que o da bazuca, verde-oliva, com as tampas escuras nas pontas e a
// caixa da mira do lado. b: a traseira; m: a boca.
function paintAtgmTube(ctx, b, m) {
  const at = (t) => ({ x: b.x + (m.x - b.x) * t, y: b.y + (m.y - b.y) * t });
  seg(ctx, b, m, 3.6, '#4d5639');
  seg(ctx, at(0.04), at(0.96), 1.0, '#7e8a62');
  seg(ctx, b, at(0.06), 3.9, '#2c3024');
  seg(ctx, at(0.94), m, 3.9, '#2c3024');
  seg(ctx, at(0.3), at(0.5), 2.4, '#3a3f30');   // a caixa da mira, presa ao lado
  dot(ctx, at(0.3), 0.9, 0.8, '#1d201a');
}
// O lançador no tripé (era 10): as três pernas, o tubo com as tampas, a caixa da mira com a ocular junto ao rosto de quem
// mira; no tiro, o sopro de trás e o clarão; na recarga, o tripé sem o tubo e o tubo novo nas mãos (L.carry).
function paintAtgmLauncher(ctx, L) {
  for (const f of L.feet) seg(ctx, L.head, f, 0.85, '#2f3129');
  dot(ctx, L.head, 1.1, 0.8, '#3a3d33');
  seg(ctx, L.sight[0], L.sight[1], 2.6, '#3a3f30');
  seg(ctx, L.eye, L.sight[0], 1.1, '#24271f');
  if (L.tube) {
    const ux = L.front.x - L.rear.x, uy = L.front.y - L.rear.y, n = Math.hypot(ux, uy) || 1;
    if (L.blast) for (let i = 0; i < 3; i++) { const d = 2.5 + i * 2.6 * L.blast, r = 1.6 + i * 1.2 * L.blast; ctx.fillStyle = `rgba(214,210,198,${(0.55 - i * 0.14).toFixed(2)})`; ctx.beginPath(); ctx.arc(L.rear.x - ux / n * d, L.rear.y - uy / n * d - i * 0.8, r, 0, Math.PI * 2); ctx.fill(); }
    paintAtgmTube(ctx, L.rear, L.front);
    if (L.blast === 2) {
      const f = { x: L.front.x + ux / n * 2.2, y: L.front.y + uy / n * 2.2 }, gr = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 3.6);
      gr.addColorStop(0, 'rgba(255,248,214,0.95)'); gr.addColorStop(0.5, 'rgba(255,180,70,0.8)'); gr.addColorStop(1, 'rgba(255,130,40,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(f.x, f.y, 3.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (L.carry) paintAtgmTube(ctx, L.carry[0], L.carry[1]);
}

// Coronha de madeira, cano de ferro e a mecha acesa junto ao fecho; na recarga, a vareta.
function paintGun(ctx, b, m, gp = {}) {
  const at = (t) => ({ x: b.x + (m.x - b.x) * t, y: b.y + (m.y - b.y) * t });
  seg(ctx, b, at(0.36), 2.5, '#6e4728');
  seg(ctx, at(0.3), m, 1.35, '#2b2825');
  dot(ctx, m, 0.8, 0.8, '#1a1816');
  const lock = at(0.31), match = { x: lock.x - 0.6, y: lock.y - 1.8 };
  dot(ctx, lock, 1, 0.8, '#9b7a45');
  ctx.fillStyle = 'rgba(255,140,50,0.35)'; ctx.beginPath(); ctx.arc(match.x, match.y, 1.9, 0, Math.PI * 2); ctx.fill();
  dot(ctx, match, 0.75, 0.75, '#ff8a2a');
  if (gp.reload) seg(ctx, { x: m.x + 1.2, y: m.y - 4 }, { x: m.x + 0.6, y: m.y + 7 }, 0.6, '#a07f55');
}

// Arcabuzeiro sobre a folha pintada do trabalhador (facções que usam as folhas de Lagash e Umma):
// no ataque e no trabalho o corpo fica parado; a arma vem antes do corpo quando fica atrás dele.


// Escudo do muro (formação em linha) por cima da folha de imagem: o retângulo grande da Estela,
// de couro na cor da facção, com rebordo costurado e chapa central, erguido à frente do peito na
// direção θ (vista 2:1); de frente para a câmera parece mais largo.
function lineShield(ctx, o, theta) {
  const fx = Math.cos(theta), fy = Math.sin(theta);
  const x = fx * 7.5, y = fy * 3.6 - 26;
  const w = 8 + 4 * Math.abs(fy), h = 17;
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round';
  ctx.fillStyle = shade(o.color, 0.8); ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(-w / 2, -h / 2, w / 2, h);
  ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1.1; ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = '#b68d59'; ctx.lineWidth = 0.9; ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
  ctx.fillStyle = o.bronze ? '#e0b060' : '#6b5a46'; ctx.beginPath(); ctx.ellipse(0, 0, 1.7, 1.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------- carro de guerra

export const WAGON_BOX = { x0: -48, y0: -58, x1: 48, y1: 24 };   // y1 cobre a sombra dos equídeos de frente

export function wagonKey(o) {
  if((o.faction==='lagash'||o.faction==='umma')) return 'wagon:'+o.faction+':'+o.dir+':'+o.anim+':'+o.frame+':'+(o.compact?1:0)+':'+o.color+':'+o.shape+':'+(o.wrecking?1:0);
  return `w:${o.compact ? 1 : 0}:${o.color}:${o.shape}:${o.bronze ? 1 : 0}:${o.dir | 0}:${o.anim === 'walk' ? 'w' + (o.frame | 0) : 'i'}`;
}

// Carro de quatro rodas maciças puxado por dois equídeos asininos (ficha h.standardUr).
// o: { color, shape, bronze, dir, anim: idle|walk, frame }
export function paintWagon(ctx, o) {
  if((o.faction==='lagash'||o.faction==='umma') && drawFactionWagon(ctx,o)){
    // Fora da cabeça do condutor nas oito vistas, dentro de WAGON_BOX.
    if(!o.wrecking)marker(ctx,-40,-50,o.shape,o.color,o.compact?2.4:4.4);
    return;
  }
  const fr = o.frame | 0, walking = o.anim === 'walk', dir = o.dir | 0, theta = dir * Math.PI / 4;
  const ph = walking ? (fr / FRAMES.walk) * Math.PI * 2 : 0;
  const bob = walking ? Math.abs(Math.sin(ph)) * 0.7 : 0;
  const P = projector(theta);
  const ct = Math.cos(theta), st = Math.sin(theta);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // sombra do conjunto
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; poly(ctx, hull([...ring(P, -3, 0, 0, 9, 13), ...ring(P, 29, 0, 0, 8, 11)])); ctx.fill();
  const parts = [];
  const add = (d, fn) => parts.push({ d, fn });
  // iluminação: faces voltadas para a esquerda da tela mais claras
  const lit = (nx) => 0.92 - 0.22 * nx;
  const face = (pts, color, nx) => { ctx.fillStyle = shade(color, lit(nx)); poly(ctx, pts); ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 0.9; ctx.stroke(); };

  // rodas: discos tripartidos em planos verticais, giram com a marcha
  const wheel = (fc, r) => {
    const R = 6.4, cen = P(fc, r, R);
    add(cen.d, () => {
      const rim = []; for (let i = 0; i < 18; i++) { const t = (i / 18) * Math.PI * 2; rim.push(P(fc + R * Math.cos(t), r, R + R * Math.sin(t))); }
      ctx.fillStyle = r * ct > 0 ? '#5e4228' : '#4a3320'; poly(ctx, rim); ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.9;
      for (const off of [-0.35, 0.35]) {
        const oc = Math.cos(ph) * R * off, os = Math.sin(ph) * R * off, hl = Math.sqrt(1 - off * off) * R;
        const a = P(fc + oc - Math.sin(ph) * hl, r, R + os + Math.cos(ph) * hl), b = P(fc + oc + Math.sin(ph) * hl, r, R + os - Math.cos(ph) * hl);
        seg(ctx, a, b, 0.9, 'rgba(0,0,0,0.35)');
      }
      dot(ctx, cen, 1.4, 1.4 * (0.5 + 0.5 * Math.abs(st)), '#8a6a43');
    });
  };
  for (const fc of [-8, 4]) for (const r of [-7.5, 7.5]) wheel(fc, r);

  // caixa: faces laterais visíveis conforme a direção, tampo, painel frontal alto
  const bx = { f0: -13, f1: 7, r0: -6, r1: 6, u0: 9, u1: 20 };
  const cz = (f, r, u) => P(f, r, u + bob);
  const faces = [
    { n: [1, 0], pts: [cz(bx.f1, bx.r0, bx.u0), cz(bx.f1, bx.r1, bx.u0), cz(bx.f1, bx.r1, bx.u1), cz(bx.f1, bx.r0, bx.u1)] },
    { n: [-1, 0], pts: [cz(bx.f0, bx.r0, bx.u0), cz(bx.f0, bx.r1, bx.u0), cz(bx.f0, bx.r1, bx.u1), cz(bx.f0, bx.r0, bx.u1)] },
    { n: [0, 1], pts: [cz(bx.f0, bx.r1, bx.u0), cz(bx.f1, bx.r1, bx.u0), cz(bx.f1, bx.r1, bx.u1), cz(bx.f0, bx.r1, bx.u1)] },
    { n: [0, -1], pts: [cz(bx.f0, bx.r0, bx.u0), cz(bx.f1, bx.r0, bx.u0), cz(bx.f1, bx.r0, bx.u1), cz(bx.f0, bx.r0, bx.u1)] },
  ];
  const bodyC = cz(-3, 0, 14.5);
  for (const fc of faces) {
    const nx = fc.n[0] * ct - fc.n[1] * st, ny = fc.n[0] * st + fc.n[1] * ct;   // normal no plano do chão
    const d = bodyC.d + ny * 6.5;
    add(d, () => {
      face(fc.pts, '#8f6c45', nx);
      // faixa na cor do dono e tábuas
      const [a, b, c2, d2] = fc.pts;
      ctx.fillStyle = o.color; poly(ctx, [{ x: a.x + (d2.x - a.x) * 0.72, y: a.y + (d2.y - a.y) * 0.72 }, { x: b.x + (c2.x - b.x) * 0.72, y: b.y + (c2.y - b.y) * 0.72 }, c2, d2]); ctx.fill();
      ctx.strokeStyle = 'rgba(40,25,10,0.3)'; ctx.lineWidth = 0.7;
      for (const k of [0.3, 0.5]) { ctx.beginPath(); ctx.moveTo(a.x + (d2.x - a.x) * k, a.y + (d2.y - a.y) * k); ctx.lineTo(b.x + (c2.x - b.x) * k, b.y + (c2.y - b.y) * k); ctx.stroke(); }
    });
  }
  add(bodyC.d + 0.01, () => { ctx.fillStyle = '#a07a4a'; poly(ctx, [cz(bx.f0, bx.r0, bx.u1), cz(bx.f1, bx.r0, bx.u1), cz(bx.f1, bx.r1, bx.u1), cz(bx.f0, bx.r1, bx.u1)]); ctx.fill(); ctx.strokeStyle = '#2a1d10'; ctx.lineWidth = 0.8; ctx.stroke(); });
  // painel frontal alto com aljava de dardos
  const panelC = cz(7.5, 0, 26);
  add(panelC.d + 0.2, () => {
    const pts = [cz(7.2, -6, 20), cz(7.2, 6, 20), cz(7.2, 5.4, 32), cz(7.2, -5.4, 32)];
    face(pts, mix(o.color,'#a07a4a',.28), ct > 0 ? 0.5 : -0.5);
    const q = [cz(6.6, 4.2, 22), cz(6.6, 4.2, 30)];
    seg(ctx, q[0], q[1], 3.2, '#6a4a2a');
    for (let k = 0; k < 3; k++) seg(ctx, cz(6.6, 3.2 + k, 29), cz(6.6, 3.6 + k, 39 - k), 1.1, '#5a4026');
  });
  // condutor com capacete, braços nas rédeas
  const drv = cz(-4, 0, 20);
  add(drv.d + 0.1, () => {
    solid(ctx, [...ring(P, -4, 0, 18 + bob, 3.6, 2, 8), ...ring(P, -4, 0, 28 + bob, 4.6, 2.3, 8)], SKIN, OUT, 0.8, 1.1, 0.82);
    const head = P(-4, 0, 33 + bob);
    dot(ctx, head, 3.6, 3.6, SKIN, OUT);
    ctx.fillStyle = o.bronze ? '#d0973f' : '#6b4e2e';
    ctx.beginPath(); ctx.arc(head.x, head.y - 0.8, 4, Math.PI, 0); ctx.lineTo(head.x + 4, head.y + 0.6); ctx.lineTo(head.x - 4, head.y + 0.6); ctx.closePath(); ctx.fill();
    for (const side of [-1, 1]) { const e = P(3.2, side * 1.5, 33.6 + bob); if (e.d > head.d + 0.5) dot(ctx, { x: head.x + (e.x - P(0, 0, 33.6).x) * 0.9, y: e.y }, 0.9, 0.9, HAIR); }
    for (const side of [-1, 1]) chain(ctx, [P(-4, side * 4.6, 27 + bob), P(0, side * 4, 24.5 + bob), P(4, side * 3, 25.5 + bob)], 2.2, SKIN);
  });
  // timão, jugo e rédeas
  add(P(20, 0, 12).d - 0.5, () => { seg(ctx, P(7, 0, 12), P(34, 0, 16), 1.8, '#5a4026'); seg(ctx, P(34, -6.5, 17), P(34, 6.5, 17), 1.6, '#5a4026'); });
  for (const side of [-1, 1]) add(P(22, side * 3.8, 22).d + 3, () => seg(ctx, P(4, side * 3, 25.5 + bob), P(39, side * 3.8, 22), 0.7, 'rgba(60,40,20,0.7)'));
  // equídeos lado a lado; trote em pares diagonais
  for (const side of [-1, 1]) {
    const r = side * 4.6, body = side * ct > 0 ? '#9a8670' : '#857260';
    const bc = P(28, r, 14);
    add(bc.d, () => {
      for (const [lx, p] of [[23, 0], [23, Math.PI], [33, Math.PI], [33, 0]]) {
        const rr = r + (p ? 1.6 : -1.6) * (lx > 28 ? -1 : 1);
        const sw = walking ? Math.sin(ph + p) : 0, lift = Math.max(0, Math.cos(ph + p)) * (walking ? 1.6 : 0);
        chain(ctx, [P(lx, rr, 11), P(lx + sw * 1.2, rr, 6 + lift * 0.6), P(lx + sw * 2.6, rr, lift)], 1.8, shade(body, 0.75));
      }
      solid(ctx, [...ring(P, 28, r, 11, 2.6, 8.5, 10), ...ring(P, 28, r, 17 + bob * 0.5, 2.4, 8, 10)], body, OUT, 0.8, 1.08, 0.82);
      seg(ctx, P(35, r, 16), P(39.5, r, 23 + bob), 3.6, body);                        // pescoço
      solid(ctx, [...ring(P, 41.5, r, 22.5 + bob, 1.9, 4.2, 8), ...ring(P, 41.5, r, 25.5 + bob, 1.7, 3.8, 8)], body, OUT, 0.8);
      seg(ctx, P(39.5, r - 0.8, 27 + bob), P(39, r - 1.2, 30.5 + bob), 1.4, shade(body, 0.8));   // orelhas
      seg(ctx, P(39.5, r + 0.8, 27 + bob), P(39, r + 1.2, 30.5 + bob), 1.4, shade(body, 0.8));
      seg(ctx, P(33.5, r, 19), P(38.5, r, 25.5 + bob), 1.4, '#3f3229');               // crina
      seg(ctx, P(20, r, 15), P(16, r, 7 + (walking ? Math.sin(ph) * 1.5 : 0)), 1, '#3f3229');   // rabo
    });
  }
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
  const m = P(-4, 0, 46);
  if(!o.wrecking)marker(ctx, m.x, m.y, o.shape, o.color, o.compact ? 2.4 : 4.4);
}

// ------------------------------------------------------------- animais

export const ANIMAL_BOX = { gazelle: { x0: -18, y0: -32, x1: 18, y1: 7 } };
export const ANIMAL_FRAMES = { idle: 4, graze: 4, walk: 8, run: 6 };

export function animalKey(kind, o) { return `a:${kind}:${o.dir | 0}:${o.anim || 'idle'}${o.frame | 0}`; }

// Gazela-persa (Gazella subgutturosa), da estepe mesopotâmica: só decoração.
// o: { dir, anim: idle|graze|walk|run, frame }
export function paintAnimal(ctx, kind, o) {
  if(kind==='gazelle' && drawGazelle(ctx,o)) return;
  const anim = o.anim || 'idle', fr = o.frame | 0, theta = (o.dir | 0) * Math.PI / 4;
  const n = ANIMAL_FRAMES[anim] || 2, ph = (fr / n) * Math.PI * 2;
  const run = anim === 'run', walk = anim === 'walk';
  const stretch = run ? Math.sin(ph) * 1.6 : 0, rise = run ? Math.max(0, Math.sin(ph)) * 2.2 : walk ? Math.abs(Math.sin(ph)) * 0.4 : 0;
  const pitch = run ? Math.sin(ph) * 0.18 : 0;
  const P0 = projector(theta);
  const P = (f, r, u) => { const [f1, u1] = tilt(f, u, pitch, 10 + rise); return P0(f1, r, u1 + rise); };
  const tan = '#c9a06a', dark = '#8a6a44';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  shadow(ctx, 1, 0.5, 7, 3, 0.2);
  const parts = [];
  const add = (d, fn) => parts.push({ d, fn });
  // pernas: passo em pares diagonais; galope com os pares dianteiro e traseiro juntos
  for (const [lf, side, p] of [[4.5, -1, 0], [4.5, 1, Math.PI], [-4.5, -1, Math.PI], [-4.5, 1, 0]]) {
    const pp = run ? (lf > 0 ? 0 : Math.PI) + side * 0.4 : p;
    const sw = walk ? Math.sin(ph + pp) * 1.8 : run ? Math.sin(ph + pp) * 3.2 : 0;
    const lift = (walk || run) ? Math.max(0, Math.cos(ph + pp)) * (run ? 3 : 1.4) : 0;
    const hip = P0(lf + stretch * (lf > 0 ? 0.5 : -0.5), side * 1.6, 9.5 + rise), knee = P0(lf + sw * 0.5, side * 1.6, 5 + lift * 0.6 + rise * 0.5), foot = P0(lf + sw, side * 1.7, lift);
    add(knee.d - 2, () => { chain(ctx, [hip, knee, foot], 1.3, knee.d > 0 ? '#b8925e' : '#9c7a4c'); dot(ctx, foot, 0.8, 0.5, '#3a2a1a'); });
  }
  const bc = P(0, 0, 11);
  add(bc.d, () => {
    solid(ctx, [...ring(P, stretch * 0.3, 0, 9.5, 2.4, 7 + Math.abs(stretch) * 0.6), ...ring(P, stretch * 0.3, 0, 13.5, 2.1, 6.2 + Math.abs(stretch) * 0.6)], tan, OUT, 0.8, 1.1, 0.82);
    for (const side of [-1, 1]) { const a = P(-4.5, side * 2.4, 10.2), b = P(4.5, side * 2.3, 10.4); if ((a.d + b.d) / 2 > bc.d + 0.5) seg(ctx, a, b, 1.3, dark); }
    const belly = ring(P, 0, 0, 8.6, 1.6, 5.4, 8).filter((p) => p.d > bc.d - 0.5); if (belly.length > 2) chain(ctx, belly, 1.1, '#efe6d0');
    // rabo curto de ponta preta
    const t0 = P(-7 - stretch * 0.5, 0, 12.5), t1 = P(-9 - stretch * 0.5, 0, 10 + (walk || run ? Math.sin(ph) * 1.2 : 0));
    seg(ctx, t0, t1, 1.2, tan); dot(ctx, t1, 0.9, 0.9, '#2a1c12');
  });
  // pescoço e cabeça: erguidos ou pastando
  const graze = anim === 'graze';
  const gz = graze ? [0.4, 0.7, 0.9, 0.6][fr % 4] : 0;
  const neckEnd = [8.5 + gz * 1.5 + stretch * 0.6, 0, 19 - gz * 14];
  const nc = P(...neckEnd);
  add(nc.d + 0.1, () => {
    seg(ctx, P(6 + stretch * 0.4, 0, 13.5), nc, 2.3, tan);
    const hf = neckEnd[0] + 2, hu = neckEnd[2] - 0.5 - gz * 0.5;
    solid(ctx, [...ring(P, hf, 0, hu - 1.1, 1.3, 2.7, 8), ...ring(P, hf, 0, hu + 1.1, 1.2, 2.5, 8)], tan, OUT, 0.7, 1.1, 0.85);
    const nose = P(hf + 2.6, 0, hu - 0.4); dot(ctx, nose, 0.7, 0.6, '#2a1c12');
    for (const side of [-1, 1]) {
      const e = P(hf - 0.5, side * 1.1, hu + 0.6); if (e.d > nc.d + 0.3) dot(ctx, e, 0.6, 0.6, '#1a120c');
      seg(ctx, P(hf - 1.2, side * 1.2, hu + 1.2), P(hf - 2.2, side * 2.2, hu + 3.6), 1, shade(tan, 0.9));           // orelhas
      seg(ctx, P(hf - 0.6, side * 0.9, hu + 1.6), P(hf - 3.4, side * 1.4, hu + 6.2 - gz * 0.5), 0.9, '#2a2018');   // chifres
    }
  });
  parts.sort((a, b) => a.d - b.d);
  for (const p of parts) p.fn();
}

// Arco do arqueiro, por cima do corpo (a figura de reserva não traz arma): retesado no ataque
// (quadro >= 0), de lado na marcha. Sem folha de imagem própria; ficha "O arco de Akkad".
function paintBow(ctx, theta, draw) {
  const dx = Math.cos(theta), dy = Math.sin(theta) * 0.5;
  const px = dx * (draw >= 0 ? 8 : 3) - dy * 5, py = -24 + dy * 4;
  const r = 12, tilt = draw >= 0 ? Math.atan2(dy, dx) : Math.atan2(dy, dx) - 1.1;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(tilt);
  ctx.strokeStyle = '#6b4a25'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-4, 0, r, -1.05, 1.05); ctx.stroke();
  const tip = { x: -4 + r * Math.cos(1.05), y: r * Math.sin(1.05) };
  const pull = draw >= 0 ? Math.min(draw, 3) * 2.2 : 0;
  ctx.strokeStyle = 'rgba(235,225,200,.85)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.moveTo(tip.x, -tip.y); ctx.lineTo(-pull, 0); ctx.lineTo(tip.x, tip.y); ctx.stroke();
  if (draw >= 0 && draw < 3) { ctx.strokeStyle = '#3a2a18'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-pull, 0); ctx.lineTo(10, 0); ctx.stroke(); }
  ctx.restore();
}


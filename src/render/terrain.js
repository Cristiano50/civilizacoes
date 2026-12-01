import {loadMapDetail,mapDetailRevision,habitatAccent,paintHabitatAccent} from './map-detail.js';
import {slopeAccent} from './visual-finish.js';
import {elevationField} from './elevation.js';
import {projectGround} from './elevation.js';
import {loadTerrainMaterials,terrainMaterialRevision,materialColor,paintMaterialTexture,paintMaterialWash} from './terrain-materials.js';
import {habitatPatch,bankKind,habitatClear} from './terrain-habitat.js';
import {sampleSmoothDepth,bankMaterial} from './landform-detail.js';
import {paintTransportMaterial,trainMaterialRevision} from './train-model.js';
import {loadDetailArt,detailRevision,detailReady,paintDetail} from './detail-art.js';
import {sceneLight} from './grounded-art.js';
import {loadLandscapeArt,landscapeRevision,landscapeReady,paintLandscape,paintLandscapeWash} from './landscape-art.js';
import {railCurve,RAIL_GAUGE,RAIL_SLEEPER,RAIL_BED,RAIL_DECK} from './rail-geometry.js';
import {loadRockArt,rockRevision,paintRock} from './rock-art.js';
import {legacyArtRevision} from './legacy-art.js';
// Terreno: o mapa é desenhado em pedaços (chunks) na escala exata da tela — zoom ×
// densidade de pixels — e guardado; cada quadro só copia os pedaços visíveis, pixel a
// pixel, sem ampliar nada depois de pronto. Os detalhes de cada tile (tufos, juncos,
// pedras, margens) são deterministas: dependem só da posição, então os pedaços não têm
// emendas. Nada aqui altera o estado do jogo.

import { drawScenery } from './scenery.js';
import { surfacePattern } from './materials.js';
import { TERRAIN } from '../core/constants.js';
import { TW, TH, unIso } from './iso.js';

export const CHUNK_PX = 1024;                 // largura de um pedaço em pixels físicos (altura = metade)
const BUDGET = 64 * 1024 * 1024;              // memória para pedaços guardados (todas as escalas)
const MARGIN = 184;                            // px isométricos além do pedaço, para detalhes que vazam

const N = 1, E = 2, S_ = 4, W = 8;            // vizinhos (norte = aresta de cima, etc.)

export const COLORS = {
  plain: ['#7d9b4c', '#99a35a', '#b4aa6f'],   // fértil, média, seca
  steppe: '#cdb985',
  desert: '#e3c690',
  water: '#366e73', shallow: '#64958b', foam: 'rgba(205,228,240,0.5)',
  marsh: '#788361', pool: '#4c7a86',
  ford: '#78a29f', stone: '#8e8471',
  sand: '#d3c396', mud: '#4e6b4b',
  tuft: '#55773a', tuftDry: '#8f9158', shrub: '#6a7640', crack: 'rgba(110,90,55,0.35)', pebble: '#a89c78',
  reed: '#3d5a39', cattail: '#7a5a34',
  rock: '#8a7d68', rockHi: 'rgba(236,224,198,0.42)', rockLo: 'rgba(46,37,28,0.42)', rockFace: 'rgba(58,46,34,0.5)',   // relevo (rodada 31)
};

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function tint(c, f) { const [r, g, b] = hex(c).map((v) => Math.max(0, Math.min(255, Math.round(v * f)))); return `rgb(${r},${g},${b})`; }

// Ruído determinista por tile: rnd(x, y, k) ∈ [0, 1), estável entre quadros e pedaços.
export function rnd(x, y, k = 0) {
  let s = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(k + 1, 83492791)) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
}

// Ponto do tile (x + u, y + v) em px isométricos (zoom 1).
function P(x, y) { return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) }; }

export class Terrain {
  constructor() {
    this.map = null;
    this.chunks = new Map();   // chave "escala:i:j" → canvas (ordem = uso recente)
    this.bytes = 0;
    this.lastScale = 0;
    this.renders = 0;          // pedaços desenhados desde o início (para medições)
    this.stale = new Set();    // pedaços com o trilho velho, refeitos quando sobrar vez (railChange)
    this.frameCache = null; this.frameKey = null; this.frameBytes = 0; this.frameBuilds = 0;
  }

  setMap(map, railColors = null, theme = '') {
    // O mesmo mapa muda de versão quando um canal é escavado, na cheia e quando um trilho fica pronto
    // (capítulo 5). Trilho novo só refaz os pedaços em volta dele (railChange); o resto, tudo de novo.
    // railColors: a cor de cada dono, por número de jogador, para o fio de cor entre os trilhos.
    if(map.hill||map.rim)loadRockArt();
    loadLandscapeArt();loadDetailArt();loadTerrainMaterials();loadMapDetail();
    const v = map.version || 0, rc = (railColors ? railColors.join() : '') + ':' + theme + ':' + rockRevision()+':'+landscapeRevision()+':'+detailRevision()+':'+trainMaterialRevision()+':'+terrainMaterialRevision()+':'+mapDetailRevision()+':'+legacyArtRevision();   // rodada 58: os juncos, barrancos e seixos do cenário chegam depois da abertura
    if (this.map === map && this.version === v && this.railKey === rc) {this.occupancyChange(map);return;}
    this.frameKey = null;
    if (this.map === map && this.railKey === rc && this.railChange(map)) { this.version = v; return; }
    this.map = map; this.theme=theme;
    this.version = v;
    this.railColors = railColors; this.railKey = rc;
    this.occupancy=map.occ?.slice()||null;this.occVersion=map.occVersion||0;
    this.ground = map.terrain.slice(); this.flood = !!map.flood; this.rail = map.rail ? map.rail.slice() : null;
    this.chunks.clear();
    this.stale.clear();
    this.bytes = 0;
    this.lastScale = 0;
    this.info = analyse(map);
    const bw = map.h * TW / 2, bh = (map.w + map.h) * TH / 2;
    this.bounds = { x0: -bw, x1: map.w * TW / 2, y0: 0, y1: bh };
  }

  // Construction/resource removal changes decoration eligibility without changing terrain.
  // Invalidate only nearby chunks, retaining distant terrain and the memory budget.
  occupancyChange(map){
    const version=map.occVersion||0;if(this.occVersion===version)return;
    const boxes=[],old=this.occupancy;
    if(old&&map.occ)for(let i=0;i<map.occ.length;i++)if(old[i]!==map.occ[i]){
      const x=i%map.w,y=Math.floor(i/map.w),p=P(x+.5,y+.5);
      boxes.push([p.x-320,p.y-160,p.x+320,p.y+160]);
    }
    this.occupancy=map.occ?.slice()||null;this.occVersion=version;
    if(!boxes.length)return;this.frameKey=null;
    for(const key of this.chunks.keys()){
      const [S,i,j]=key.split(':').map(Number),cw=CHUNK_PX/S,ch=cw/2;
      if(boxes.some(([x0,y0,x1,y1])=>x1>=i*cw&&x0<=(i+1)*cw&&y1>=j*ch&&y0<=(j+1)*ch))this.stale.add(key);
    }
  }

  // Copia os pedaços visíveis. ctx em pixels físicos, transformação identidade; a câmera
  // deve estar alinhada (cam.snap()). Desenha no máximo maxRender pedaços novos por
  // quadro; enquanto faltam, mostra a escala anterior ampliada por baixo. Durante o zoom
  // animado (cam.display ≠ 1) os pedaços do degrau de destino são copiados ampliados ou
  // reduzidos. Devolve true quando ainda falta algum pedaço.
  draw(ctx, cam, maxRender = 4, terrainScale = 1) {
    const S = cam.scale * terrainScale, k = cam.display / terrainScale, CW = CHUNK_PX / S, CH = CHUNK_PX / 2 / S;
    // A câmera parada reutiliza a composição exata do chão. Sem reduzir resolução,
    // sem guardar entidades/neblina; o orçamento inclui este canvas e os pedaços.
    const width=ctx.canvas.width,height=ctx.canvas.height,bytes=width*height*4;
    const vw = cam.w / cam.zoom, vh = cam.h / cam.zoom, b = this.bounds;
    const i0 = Math.floor(cam.x / CW), i1 = Math.floor((cam.x + vw) / CW);
    const j0 = Math.floor(cam.y / CH), j1 = Math.floor((cam.y + vh) / CH);
    // Reserva também os pedaços visíveis: a composição nunca deve expulsar
    // o conjunto necessário para preparar o próximo quadro (inclusive em 4K).
    const workingBytes=(i1-i0+1)*(j1-j0+1)*CHUNK_PX*CHUNK_PX*2;
    const cacheable=!cam.animating&&bytes+workingBytes<=BUDGET;
    const frameKey=[cam.x,cam.y,cam.w,cam.h,width,height,S,k].join(':');
    if(cacheable&&this.frameKey===frameKey){ctx.drawImage(this.frameCache,0,0);return false;}
    if(this.frameCache&&(!cacheable||this.frameKey!==frameKey)){
      this.frameCache.width=this.frameCache.height=1;
      this.frameCache=null;this.frameBytes=0;this.frameKey=null;
    }
    const list = [];
    let rendered = 0, missing = false;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x0 = i * CW, y0 = j * CH;
        if (x0 + CW < b.x0 || x0 > b.x1 || y0 + CH < b.y0 || y0 > b.y1) continue;
        const key = `${S}:${i}:${j}`;
        let c = this.chunks.get(key);
        // trilho novo: o pedaço velho fica na tela até sobrar vez para refazê-lo, sem piscar
        if (c && this.stale.has(key) && rendered < maxRender) { this.stale.delete(key); this.chunks.delete(key); this.bytes -= c.width * c.height * 4; c = null; }
        if (c) { this.chunks.delete(key); this.chunks.set(key, c); }
        else if (rendered < maxRender) { c = this.render(S, i, j); this.store(key, c); rendered++; }
        else { missing = true; continue; }
        if (this.stale.has(key)) missing = true;
        const dx = (x0 - cam.x) * S * k, dy = (y0 - cam.y) * S * k;
        list.push({ c, dx: k === 1 ? Math.round(dx) : dx, dy: k === 1 ? Math.round(dy) : dy });
      }
    }
    if (missing && this.lastScale && this.lastScale !== S) this.drawScaled(ctx, cam, this.lastScale);
    let dest=ctx;
    if(cacheable&&!missing){
      this.frameCache ||= document.createElement('canvas');
      if(this.frameCache.width!==width||this.frameCache.height!==height){this.frameCache.width=width;this.frameCache.height=height;}
      dest=this.frameCache.getContext('2d');dest.clearRect(0,0,width,height);
      this.frameBytes=bytes;this.frameBuilds++;
    }
    if (k === 1) for (const it of list) dest.drawImage(it.c, it.dx, it.dy);
    else for (const it of list) {
      const x=Math.round(it.dx),y=Math.round(it.dy);
      dest.drawImage(it.c,x,y,Math.round(it.dx+CHUNK_PX*k)-x,Math.round(it.dy+CHUNK_PX/2*k)-y);
    }
    if(dest!==ctx){ctx.drawImage(this.frameCache,0,0);this.frameKey=frameKey;this.trim();}
    if (!missing) this.lastScale = S;
    return missing;
  }

  // Trilho assentado (capítulo 5): só os pedaços que cobrem o tile e os vizinhos são refeitos (ficam
  // marcados e continuam na tela até a vez deles em draw), os outros ficam, e o mapa não pisca a cada
  // trilho. Devolve false quando outra coisa mudou no chão (canal, cheia), e aí tudo é desenhado de novo.
  railChange(map) {
    if (!map.rail || this.flood !== !!map.flood || !sameBytes(this.ground, map.terrain)) return false;
    const old = this.rail, boxes = [];
    for (let i = 0; i < map.rail.length; i++) {
      if ((old ? old[i] : 0) === map.rail[i]) continue;
      const x = i % map.w, y = (i - x) / map.w, a = P(x - 1, y - 1), b = P(x + 2, y - 1), c = P(x + 2, y + 2), d = P(x - 1, y + 2);
      boxes.push([d.x - MARGIN, a.y - MARGIN, b.x + MARGIN, c.y + MARGIN]);
    }
    if (!boxes.length) return false;
    for (const key of this.chunks.keys()) {
      const [S, i, j] = key.split(':').map(Number), CW = CHUNK_PX / S, CH = CW / 2, x0 = i * CW, y0 = j * CH;
      if (boxes.some(([bx0, by0, bx1, by1]) => bx1 >= x0 && bx0 <= x0 + CW && by1 >= y0 && by0 <= y0 + CH)) this.stale.add(key);
    }
    this.rail = map.rail.slice();
    return true;
  }

  // Pedaços já prontos de outra escala, ampliados ou reduzidos (só durante a transição).
  drawScaled(ctx, cam, S0) {
    const S = cam.zoom * cam.dpr, CW = CHUNK_PX / S0, CH = CHUNK_PX / 2 / S0, k = S / S0;
    const vw = cam.w / cam.zoom, vh = cam.h / cam.zoom;
    for (let j = Math.floor(cam.y / CH); j <= Math.floor((cam.y + vh) / CH); j++) {
      for (let i = Math.floor(cam.x / CW); i <= Math.floor((cam.x + vw) / CW); i++) {
        const c = this.chunks.get(`${S0}:${i}:${j}`);
        if (c) ctx.drawImage(c, (i * CW - cam.x) * S, (j * CH - cam.y) * S, CHUNK_PX * k, CHUNK_PX / 2 * k);
      }
    }
  }

  store(key, c) {
    this.chunks.set(key, c);
    this.bytes += c.width * c.height * 4;
    this.trim();
  }

  trim() {
    for (const [k, old] of this.chunks) {
      if (this.bytes + this.frameBytes <= BUDGET) break;
      this.chunks.delete(k);
      this.stale.delete(k);
      this.bytes -= old.width * old.height * 4;
    }
  }

  // Desenha o pedaço (i, j) da escala S num canvas de CHUNK_PX × CHUNK_PX/2 pixels.
  render(S, i, j) {
    const CW = CHUNK_PX / S, CH = CHUNK_PX / 2 / S;
    const c = document.createElement('canvas');
    c.width = CHUNK_PX; c.height = CHUNK_PX / 2;
    const target=c.getContext('2d'),source=document.createElement('canvas');source.width=c.width;source.height=c.height+Math.ceil(40*S);
    const ctx = source.getContext('2d');
    ctx.setTransform(S, 0, 0, S, -i * CHUNK_PX, -j * CHUNK_PX / 2);
    paintArea(ctx, this.map, this.info, i * CW - MARGIN, j * CH - MARGIN, (i + 1) * CW + MARGIN, (j + 1) * CH + MARGIN, this.railColors,this.theme);
    projectGround(target,source,this.map,S,i*CW,j*CH);source.width=source.height=1;
    this.renders++;
    return c;
  }
}

// Por tile: bits 0–3 = vizinho N/E/S/W é água (em terra) ou é terra (na água);
// bit 4 = água rasa (toca terra); bit 5 = água funda (8 vizinhos de água).
export function analyse(map) {
  const { w, h, terrain } = map;
  const info = new Uint8Array(w * h);
  // Na cheia (map.flood, core/seasons.js) o vau é água também no desenho.
  const isWater = (t) => t === TERRAIN.WATER || (map.flood && t === TERRAIN.FORD);
  const wet = (x, y) => x < 0 || y < 0 || x >= w || y >= h || isWater(terrain[y * w + x]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, water = isWater(terrain[i]);
      let bits = 0;
      if (wet(x, y - 1) !== water) bits |= N;
      if (wet(x + 1, y) !== water) bits |= E;
      if (wet(x, y + 1) !== water) bits |= S_;
      if (wet(x - 1, y) !== water) bits |= W;
      if (water) {
        if (bits) bits |= 16;
        else {
          let deep = true;
          for (let dy = -1; dy <= 1 && deep; dy++) for (let dx = -1; dx <= 1; dx++) if (!wet(x + dx, y + dy)) { deep = false; break; }
          if (deep) bits |= 32;
        }
      }
      info[i] = bits;
    }
  }
  return info;
}

// Sem closePath (rodada 54): os losangos só são preenchidos ou recortados, o que já os fecha, e no desenho por software o
// closePath fica mais lento a cada losango do mesmo caminho.
function diamond(ctx, x, y, grow = 0.6) {
  const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1);
  ctx.moveTo(a.x, a.y - grow); ctx.lineTo(b.x + grow * 1.4, b.y); ctx.lineTo(d.x, d.y + grow); ctx.lineTo(e.x - grow * 1.4, e.y);
}

// Faixa ao longo de uma aresta, para dentro do tile (fração f da largura).
function edgeBand(ctx, x, y, side, f) {
  const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1), c = P(x + 0.5, y + 0.5);
  const [p, q] = side === N ? [a, b] : side === E ? [b, d] : side === S_ ? [d, e] : [e, a];
  const p2 = { x: p.x + (c.x - p.x) * f, y: p.y + (c.y - p.y) * f }, q2 = { x: q.x + (c.x - q.x) * f, y: q.y + (c.y - q.y) * f };
  ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.lineTo(q2.x, q2.y); ctx.lineTo(p2.x, p2.y); ctx.closePath();
}

function edge(ctx, x, y, side) {
  const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1);
  const [p, q] = side === N ? [a, b] : side === E ? [b, d] : side === S_ ? [d, e] : [e, a];
  ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
}

// Base de cada tile, por cor e com leve variação, para a grade não parecer chapada.
function baseColor(map, i, x, y) {
  const t = map.terrain[i];
  let col;
  if (t === TERRAIN.PLAIN) col = COLORS.plain[map.dist[i] <= 3 ? 0 : map.dist[i] <= 6 ? 1 : 2];
  else if (t === TERRAIN.STEPPE) col = COLORS.steppe;
  else if (t === TERRAIN.DESERT) col = COLORS.desert;
  else if (t === TERRAIN.MARSH) col = COLORS.plain[map.dist[i]<=3?0:map.dist[i]<=6?1:2];
  else if (t === TERRAIN.FORD && !map.flood) col = COLORS.ford;
  else if (t === TERRAIN.ROCK) col = map.rim&&Math.hypot(x+.5-map.rim.x,y+.5-map.rim.y)>map.rim.r+1.4?'#8c886d':COLORS.plain[map.dist[i] <= 3 ? 0 : map.dist[i] <= 6 ? 1 : 2];
  else return COLORS.water;
  // Variation comes from the world-space material; random tile tints expose the grid.
  return col;
}

// Pinta todos os tiles que tocam o retângulo isométrico [x0, x1] × [y0, y1].
// Rasteriza sempre com a mesma origem e borda de guarda. Assim o recorte do
// canvas não altera a cobertura antialias de uma diagonal em blocos vizinhos.
// Profundidade contínua em coordenadas do mundo, compartilhada por todos os pedaços.
const riverSurfaces = new WeakMap();
function sameBytes(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
// Rodada 54: as superfícies do rio e do relevo (uma por mapa; 3,9 s e 1,8 s no primeiro quadro do capítulo 8 num Edge sem
// placa de vídeo) saem de trabalhos em fatias de linhas, que guardam onde pararam. prepareTerrain avança os dois até um
// prazo, em passos curtos atrás da tela de carregamento; o desenho do chão termina o que faltar de uma vez. Cada pixel
// tem a mesma conta de antes: só se pula o pixel que ficaria vazio, e o seno que depende só da linha ou só da coluna é
// feito uma vez por linha ou coluna, somado na mesma ordem.
const surfaceJobs = new WeakMap();   // mapa → { river, relief } em andamento
function runSurface(map, kind, deadline) {
  let all = surfaceJobs.get(map);
  if (!all) surfaceJobs.set(map, (all = {}));
  let job = all[kind];
  if (!job || job.art !== terrainMaterialRevision() || job.version !== (map.version || 0) || job.flood !== !!map.flood) job = all[kind] = (kind === 'river' ? riverJob : reliefJob)(map);
  while (job.next < job.rows) { job.run(job.next, job.next + 1); job.next++; if (performance.now() >= deadline) break; }
  if (job.next < job.rows) return null;
  all[kind] = null;
  return job.finish();
}
// Devolve true quando as superfícies do mapa estão prontas; senão trabalha até deadline (performance.now) e devolve false.
// Os padrões de material do chão (materials.js, uma vez por material; o da terra leva 0,1 s) também ficam prontos aqui.
let patternContext = null;
const preparedPatterns = new Set();
export function prepareTerrain(map, deadline) {
  if (!riverCached(map) && !runSurface(map, 'river', deadline)) return false;
  if (map.hill && !reliefCached(map) && !runSurface(map, 'relief', deadline)) return false;
  for (const material of map.hill ? ['soil', 'sand', 'clay', 'stone'] : ['soil', 'sand', 'stone']) {
    if (preparedPatterns.has(material)) continue;
    if (performance.now() >= deadline) return false;
    patternContext ||= document.createElement('canvas').getContext('2d');
    surfacePattern(patternContext, material); preparedPatterns.add(material);
  }
  return true;
}
function riverCached(map) {
  const cached = riverSurfaces.get(map);
  if (cached && cached.version === (map.version || 0)&&cached.art===terrainMaterialRevision()) return cached.surface;
  // trilho novo muda a versão do mapa sem mexer na água: a superfície continua valendo
  if (cached && cached.art===terrainMaterialRevision() && cached.flood === !!map.flood && sameBytes(cached.terrain, map.terrain)) { cached.version = map.version || 0; return cached.surface; }
  return null;
}
function riverSurface(map) { return riverCached(map) || runSurface(map, 'river', Infinity); }
function riverJob(map) {
  const art = terrainMaterialRevision(), version = map.version || 0, flood = !!map.flood;
  const detail = 16, surface = document.createElement('canvas');
  surface.width = map.w * detail; surface.height = map.h * detail;
  const ctx = surface.getContext('2d'), pixels = ctx.createImageData(surface.width, surface.height);
  const depths = new Float32Array(map.w * map.h);
  const clamp = (n, max) => Math.min(max, Math.max(0, n));
  const index = (x,y) => clamp(y,map.h-1)*map.w + clamp(x,map.w-1);
  for (let y=0; y<map.h; y++) for (let x=0; x<map.w; x++) {
    const tile=map.terrain[index(x,y)];
    if(tile!==TERRAIN.WATER && tile!==TERRAIN.FORD) continue;
    if(tile===TERRAIN.FORD && !map.flood){ depths[index(x,y)]=.45; continue; }   // na cheia o vau afunda como o rio
    let distance=3;
    for(let j=-2;j<=2;j++) for(let i=-2;i<=2;i++) {
      const t=map.terrain[index(x+i,y+j)];
      if(t!==TERRAIN.WATER && t!==TERRAIN.FORD) distance=Math.min(distance,Math.hypot(i,j));
    }
    depths[index(x,y)]=.37+distance*.21;
  }
  // Binomial filter rounds the coastline while retaining narrow channels and shallow fords.
  const original=depths.slice(),weights=[1,3,1];
  for(let y=0;y<map.h;y++)for(let x=0;x<map.w;x++){
    let sum=0;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)sum+=original[index(x+i,y+j)]*weights[i+1]*weights[j+1];
    depths[index(x,y)]=sum/25;
  }
  const bankTypes=new Uint8Array(map.w*map.h);for(let y=0;y<map.h;y++)for(let x=0;x<map.w;x++){const k=bankKind(map,x,y);bankTypes[y*map.w+x]=k==='bank'||k==='rock'?1:0;}
  const palette=[[0,148,135,99],[.16,161,145,105],[.23,123,114,83],[.31,79,113,99],[.48,64,132,126],[.71,43,103,115],[1,30,73,91]];
  // A profundidade suavizada nunca passa da maior das quatro do canto da célula (sampleSmoothDepth a prende entre elas):
  // com as quatro abaixo de .07 o pixel ficava vazio, e é pulado sem a conta. Índices presos como os de sampleSmoothDepth.
  const qw = map.w + 2, quad = new Float32Array(qw * (map.h + 2));
  for (let y=-1; y<=map.h; y++) for (let x=-1; x<=map.w; x++) quad[(y+1)*qw+x+1]=Math.max(depths[index(x,y)],depths[index(x+1,y)],depths[index(x,y+1)],depths[index(x+1,y+1)]);
  const W = surface.width, data = pixels.data, SAND = [155,155,119], NO_BANK = [0,0,0];
  const rowB = new Float64Array(surface.height), rowC = new Float64Array(surface.height), colB = new Float64Array(W), colC = new Float64Array(W);
  for (let py=0; py<surface.height; py++) { rowB[py]=.10*Math.sin(py*.055); rowC[py]=.035*Math.sin(py*.19); }
  for (let px=0; px<W; px++) { colB[px]=.10*Math.sin(px*.045); colC[px]=.035*Math.sin(px*.17); }
  const run = (from, to) => {
  for(let py=from;py<to;py++) for(let px=0;px<W;px++) {
    const u=(px+.5)/detail-.5+rowB[py]+rowC[py], v=(py+.5)/detail-.5+colB[px]+colC[px], x=Math.floor(u), y=Math.floor(v);
    if(quad[(y+1)*qw+x+1]<.07) continue;
    const raw=sampleSmoothDepth(depths,map.w,map.h,u,v);
    if(raw<.07) continue;
    // Rodada 54: cada termo que é multiplicado por um fator zero (ou que só entra num produto com ele) é pulado quando o
    // fator dá zero; o resultado é o mesmo, sem os senos, as amostras de declive e as cores de material.
    const swellOn=Math.max(0,Math.min(1,(raw-.4)/.2)),swell=swellOn>0?swellOn*(.025*Math.sin(u*.32+v*.18)+.018*Math.sin(v*.26-u*.12)):0;
    const shelfOn=Math.min(1,Math.max(0,(raw-.48)*4)),shelf=shelfOn>0?Math.max(0,Math.sin(u*.19+v*.13)+Math.sin(v*.23-u*.17)-.9)*.065*shelfOn:0;
    let steep=0;for(let by=0;by<=1;by++)for(let bx=0;bx<=1;bx++)steep+=bankTypes[index(x+bx,y+by)]*(bx?u-x:1-u+x)*(by?v-y:1-v+y);
    if(steep>0){const eroded=.55+.25*Math.sin(u*.41+Math.sin(v*.23))+.2*Math.cos(v*.36-u*.18);steep*=Math.max(.15,eroded);}
    // Compress the wet transition only at steep banks, preserving wide beaches and fords.
    const shore=steep>0?raw+steep*.21*Math.tanh((raw-.25)*12)*Math.max(0,1-Math.abs(raw-.25)/.3):raw;
    const d=clamp(shore+swell-shelf+.024*Math.sin(u*2.2+Math.sin(v*.65))+.012*Math.cos(v*3.1+u*.6),1);
    let hi=-1;for(let i=1;i<palette.length;i++)if(palette[i][0]>=d){hi=i;break;}
    const lo=palette[hi-1], top=palette[hi], k=(d-lo[0])/(top[0]-lo[0]);
    // Sample the depth gradient so surface streaks follow the local shore, not a global diagonal.
    const crest=Math.pow(Math.max(0,Math.sin(raw*64+Math.sin(u*.31+v*.23)*1.8)),12);
    let ripple=0;
    if(crest>0){const dx=sampleSmoothDepth(depths,map.w,map.h,u+.3,v)-sampleSmoothDepth(depths,map.w,map.h,u-.3,v),dy=sampleSmoothDepth(depths,map.w,map.h,u,v+.3)-sampleSmoothDepth(depths,map.w,map.h,u,v-.3);ripple=crest*Math.min(1,Math.hypot(dx,dy)*9);}
    const reflection=(Math.sin(u*.095+v*.14+Math.sin(v*.045))*.5+.5)*Math.max(0,(d-.48))*11+ripple*8*Math.max(0,1-Math.abs(d-.6)/.24);
    const offset=(py*W+px)*4;
    const sandOn=Math.max(0,1-Math.abs(d-.43)/.13),sandbar=sandOn>0?sandOn*Math.pow(Math.max(0,Math.sin(u*.49+v*.31+Math.sin(v*.2))),3):0;
    const edge=Math.max(0,1-Math.abs(d-.24)/.21),bank=edge>0?bankMaterial(u,v):NO_BANK,grain=1.4*Math.sin(u*29+v*17)+.9*Math.sin(v*43-u*13);
    // as mesmas contas de antes, feitas uma vez por pixel em vez de uma por canal
    const continuousBank=Math.max(0,1-Math.abs(d-.24)/.16),bankVariation=continuousBank>0?.5+.5*Math.sin(u*.17+v*.11+Math.sin(v*.13)):0;
    const shoreMix=continuousBank*(.23+steep*.34+bankVariation*.20),bedMix=Math.max(0,1-Math.abs(d-.47)/.19)*.25;
    const soil=shoreMix>0?materialColor(1,u,v):0,sediment=bedMix>0?materialColor(3,u*.65,v*.65):0;
    const dim=steep>0?(1-steep*.10*Math.exp(-Math.pow((d-.37)/.065,2))):1;
    for(let c=0;c<3;c++){
      let value=lo[c+1]+(top[c+1]-lo[c+1])*k+edge*bank[c]+grain*(d<.4?1:.22)+reflection;
      value=value*(1-shoreMix)+((soil>>(16-c*8))&255)*shoreMix;
      value=value*(1-bedMix)+((sediment>>(16-c*8))&255)*bedMix;
      value=value*(1-sandbar*.20)+SAND[c]*sandbar*.20;
      data[offset+c]=value*dim;
    }
    data[offset+3]=255*clamp((d-.08)/.12,1);
  }
  };
  return { art, version, flood, rows: surface.height, next: 0, run,
    finish: () => { ctx.putImageData(pixels,0,0); riverSurfaces.set(map,{ art, version, surface, flood, terrain: map.terrain.slice() }); return surface; } };
}

// A continuous damp-soil field hides the tile grid at wetland edges.
const wetlandSurfaces=new WeakMap();
function wetlandSurface(map){
 const prev=wetlandSurfaces.get(map);if(prev&&sameBytes(prev.terrain,map.terrain))return prev.canvas;
 const w=map.w,h=map.h,f=new Float32Array(w*h),clamp=(a,n)=>Math.max(0,Math.min(n-1,a));
 const get=(a,x,y)=>a[clamp(y,h)*w+clamp(x,w)];
 for(let i=0;i<f.length;i++)f[i]=map.terrain[i]===TERRAIN.MARSH?1:0;
 for(let n=0;n<2;n++){const old=f.slice();for(let y=0;y<h;y++)for(let x=0;x<w;x++)f[y*w+x]=(get(old,x,y)*4+get(old,x-1,y)+get(old,x+1,y)+get(old,x,y-1)+get(old,x,y+1))/8;}
 const c=document.createElement('canvas');c.width=w*3;c.height=h*3;const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
  const u=(x+.5)/3-.5,v=(y+.5)/3-.5,xx=Math.floor(u),yy=Math.floor(v),fx=u-xx,fy=v-yy;
  const a=(get(f,xx,yy)*(1-fx)+get(f,xx+1,yy)*fx)*(1-fy)+(get(f,xx,yy+1)*(1-fx)+get(f,xx+1,yy+1)*fx)*fy;
  const i=(y*c.width+x)*4;im.data[i]=88;im.data[i+1]=108;im.data[i+2]=79;im.data[i+3]=Math.round(a*175);
 }
 ctx.putImageData(im,0,0);wetlandSurfaces.set(map,{canvas:c,terrain:map.terrain.slice()});return c;
}

export function paintArea(ctx, map, info, x0, y0, x1, y1, railColors = null, theme = '') {
  const {a: scale, e: dx, f: dy}=ctx.getTransform();
  const size=512, pad=4;
  const left=Math.max(-dx, x0*scale), top=Math.max(-dy, y0*scale);
  const right=Math.min(ctx.canvas.width-dx,x1*scale), bottom=Math.min(ctx.canvas.height-dy,y1*scale);
  const tile=document.createElement('canvas');
  tile.width=tile.height=size+2*pad;
  const brush=tile.getContext('2d');
  ctx.save();ctx.resetTransform();
  for(let y=Math.floor(top/size)*size;y<bottom;y+=size){
    for(let x=Math.floor(left/size)*size;x<right;x+=size){
      brush.resetTransform();brush.clearRect(0,0,tile.width,tile.height);
      brush.setTransform(scale,0,0,scale,pad-x,pad-y);
      paintWorld(brush,map,info,(x-pad)/scale-MARGIN,(y-pad)/scale-MARGIN,
        (x+size+pad)/scale+MARGIN,(y+size+pad)/scale+MARGIN,railColors,theme);
      ctx.drawImage(tile,pad,pad,size,size,x+dx,y+dy,size,size);
    }
  }
  ctx.restore();
}
function paintWorld(ctx, map, info, x0, y0, x1, y1, railColors = null, theme = '') {
  const corners = [unIso(x0, y0), unIso(x1, y0), unIso(x0, y1), unIso(x1, y1)];
  const wx0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.x))) - 1), wx1 = Math.min(map.w - 1, Math.ceil(Math.max(...corners.map((p) => p.x))) + 1);
  const wy0 = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y))) - 1), wy1 = Math.min(map.h - 1, Math.ceil(Math.max(...corners.map((p) => p.y))) + 1);
  const tiles = [];
  const buckets = new Map();
  for (let y = wy0; y <= wy1; y++) {
    for (let x = wx0; x <= wx1; x++) {
      const c = P(x + 0.5, y + 0.5);
      if (c.x < x0 - TW || c.x > x1 + TW || c.y < y0 - TH || c.y > y1 + TH) continue;
      const i = y * map.w + x;
      tiles.push({ x, y, i });
      let col = baseColor(map, i, x, y);
      if (map.terrain[i] === TERRAIN.WATER || map.terrain[i] === TERRAIN.FORD) col = COLORS.plain[0];
      let p = buckets.get(col);
      if (!p) { p = new Path2D(); buckets.set(col, p); }
      diamond(p, x, y);
    }
  }
  // ordem fixa por cor: onde dois losangos se sobrepõem (0,6 px), vence sempre o mesmo,
  // em qualquer pedaço — sem isso, pedaços vizinhos divergiriam nas arestas
  for (const col of [...buckets.keys()].sort()) { ctx.fillStyle = col; ctx.fill(buckets.get(col)); }
  // Interpolated world-space colour field removes the diamond-shaped fertility bands.
  ctx.save();ctx.transform(TW/2,TH/2,-TW/2,TH/2,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
  ctx.drawImage(landSurface(map),0,0,map.w,map.h);ctx.restore();

  // transições entre chãos diferentes (estepe, pântano e os degraus de fertilidade da
  // planície): manchas da cor do vizinho de maior prioridade avançam sobre a aresta, como
  // as máscaras de mistura dos jogos de referência — sem isso cada tile é um losango chapado
  for (const { x, y, i } of tiles) {
    const mine = landClass(map, i);
    if (mine < 0) continue;
    for (const [side, nx, ny] of [[N, x, y - 1], [E, x + 1, y], [S_, x, y + 1], [W, x - 1, y]]) {
      if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
      const j = ny * map.w + nx, theirs = landClass(map, j);
      if (theirs <= mine) continue;
      blend(ctx, x, y, side, CLASS_COLOR[theirs],theirs===5);
    }
  }

  // Uma única passagem por material, com origem fixa inclusive entre pedaços.
  const earth = new Path2D(), river = new Path2D(), sand = new Path2D(), stone = new Path2D();
  for (const { x, y, i } of tiles) {
    const t = map.terrain[i];
    diamond(t === TERRAIN.WATER || t === TERRAIN.FORD ? river : t === TERRAIN.DESERT ? sand : earth, x, y, 0.15);
  }
  // Tez regional em uma passagem do chão, antes da água e dos detalhes.
  if(sceneLight(theme).soil){ctx.fillStyle=sceneLight(theme).soil;ctx.fill(earth);}
  if(theme==='banco'){ctx.fillStyle='rgba(181,139,75,.08)';ctx.fill(earth);}
  else if(theme==='coast'||theme==='feitoria'){ctx.fillStyle='rgba(113,133,66,.07)';ctx.fill(earth);}
  ctx.save();if(theme==='industrial')ctx.globalAlpha*=.7;
  ctx.fillStyle = surfacePattern(ctx, 'soil'); ctx.fill(earth);ctx.restore();
  ctx.fillStyle = surfacePattern(ctx, 'sand'); ctx.fill(sand);   // no deserto, o grão escuro da terra virava manchas
  if (map.hill) { ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = surfacePattern(ctx, 'clay'); ctx.fill(stone); ctx.restore(); }   // relevo: o grão da pedra
  paintMaterialTexture(ctx,earth,0,.23);paintMaterialTexture(ctx,sand,1,.20);
  ctx.save();
  ctx.transform(TW / 2, TH / 2, -TW / 2, TH / 2, 0, 0);
  ctx.drawImage(wetlandSurface(map),0,0,map.w,map.h);
  ctx.drawImage(riverSurface(map), 0, 0, map.w, map.h);
  ctx.restore();
  // Water colour and grain are continuous across cells in riverSurface.
  // relevo (rodada 31): luz e sombra das colinas no chão, antes dos detalhes (os blocos da crista sobem por cima)
  if (map.hill) {
    ctx.save();
    ctx.transform(TW / 2, TH / 2, -TW / 2, TH / 2, 0, 0);
    ctx.drawImage(reliefSurface(map), 0, 0, map.w, map.h);
    ctx.restore();
  }

  // Broad, deterministic soil washes, clipped to land; cached with the terrain chunk.
  ctx.save();ctx.clip(earth);
  for(const {x,y} of tiles)if(x%4===0&&y%4===0){
    const p=P(x+rnd(x,y,1701)*2,y+rnd(x,y,1702)*2),r=70+rnd(x,y,1703)*70;
    ctx.save();ctx.translate(p.x,p.y);
    const distance=map.dist?.[y*map.w+x]??9;
    const lush=distance<4||habitatPatch(x,y)>.32,painted=distance>1&&paintMaterialWash(ctx,lush?0:1,Math.floor(rnd(x,y,1705)*4),r*2.7,r*1.35,lush?.40:.47);
    // Use the painted wash OR its fallback, never two full blending passes.
    if(!painted){ctx.scale(1,.5);const wash=ctx.createRadialGradient(0,0,0,0,0,r);
      wash.addColorStop(0,lush?'rgba(91,115,54,.18)':'rgba(198,166,108,.20)');wash.addColorStop(1,'rgba(145,132,85,0)');
      ctx.fillStyle=wash;ctx.fillRect(-r,-r,2*r,2*r);
    }ctx.restore();
  }ctx.restore();
  // Painted ground accents are sparse and avoid building footprints and banks.
  ctx.save();ctx.clip(earth);
  for(const {x,y,i} of (mapDetailRevision()?[]:tiles)){
   if(!habitatClear(map,x,y)||map.dist[i]<3||rnd(x,y,1901)>.12)continue;
   if(map.terrain[i]!==TERRAIN.PLAIN&&map.terrain[i]!==TERRAIN.STEPPE)continue;
   const p=P(x+.5,y+.5);ctx.save();ctx.translate(p.x,p.y);
   if(landscapeReady('wetlands')){ctx.globalAlpha=.32;paintLandscape(ctx,'wetlands',8+Math.floor(rnd(x,y,1902)*4),32,13,3);}
   ctx.restore();
  }ctx.restore();
  // One shared clip for the new habitat pass; do not rebuild the large land mask per sprite.
  ctx.save();ctx.clip(earth);
  for(const {x,y} of tiles){const habitat=habitatAccent(map,x,y);if(!habitat)continue;const p=P(habitat.x,habitat.y);ctx.save();ctx.translate(p.x,p.y);paintHabitatAccent(ctx,habitat);ctx.restore();}
  ctx.restore();
  // detalhes
  for (const { x, y, i } of tiles) {
    const t = map.terrain[i];
    const accent=slopeAccent(map,x,y);
    if(accent&&landscapeReady('coastforms')){
      const p=P(accent.x,accent.y);ctx.save();ctx.clip(earth);ctx.translate(p.x,p.y);ctx.globalAlpha=.86;
      paintLandscapeWash(ctx,'coastforms',accent.variant,accent.width,accent.height);ctx.restore();
    }
    if ((mapDetailRevision()===0||terrainMaterialRevision()===0) && t !== TERRAIN.DESERT && t !== TERRAIN.ROCK) grain(ctx, x, y, map, i);

    if(t===TERRAIN.WATER)paintShallowBed(ctx,map,x,y,river);
    if (t === TERRAIN.ROCK) rockDetail(ctx, map, x, y);
    else if (t === TERRAIN.PLAIN) plainDetail(ctx, map, x, y, i);
    else if (t === TERRAIN.STEPPE) steppeDetail(ctx, x, y);
    else if (t === TERRAIN.DESERT) desertDetail(ctx, x, y);
    else if (t === TERRAIN.WATER) waterDetail(ctx, x, y, info[i]);
    else if (t === TERRAIN.MARSH) marshDetail(ctx, x, y, map);
    else if (t === TERRAIN.FORD) { if (map.flood) waterDetail(ctx, x, y, info[i]); else fordDetail(ctx, x, y, map); }
    if (t !== TERRAIN.WATER && t !== TERRAIN.FORD) {
      const approach = map.flood ? null : [[1,0],[-1,0],[0,1],[0,-1]].find(([dx,dy]) =>
        x+dx>=0 && x+dx<map.w && map.terrain[(y+dy)*map.w+x+dx]===TERRAIN.FORD);
      if (approach) {
        const [dx,dy]=approach;
        const a=P(x+.5-dx*.32,y+.5-dy*.32), b=P(x+.5+dx*.5,y+.5+dy*.5);
        const g=ctx.createRadialGradient(a.x,a.y,1,b.x,b.y,28);
        g.addColorStop(0,'rgba(177,144,95,.67)');g.addColorStop(1,'rgba(171,142,97,0)');
        ctx.fillStyle=g;ctx.beginPath();ctx.ellipse((a.x+b.x)/2,(a.y+b.y)/2,24,8,Math.atan2(b.y-a.y,b.x-a.x),0,Math.PI*2);ctx.fill();
        ctx.save();ctx.clip(earth);ctx.fillStyle='rgba(130,117,87,.42)';
        for(let k=0;k<10;k++){const f=rnd(x,y,1800+k),side=k%2?1:-1,px=a.x+(b.x-a.x)*f-dy*side*(4+rnd(x,y,1820+k)*4),py=a.y+(b.y-a.y)*f+dx*side*3;ctx.beginPath();ctx.ellipse(px,py,1.1,.55,0,0,Math.PI*2);ctx.fill();}ctx.restore();

       } else if ((info[i]&15)&&habitatClear(map,x,y)&&habitatPatch(x,y)>-.2) {
        // Continuous bank colour is generated with the river, not separate floating strips.
        const anchor=shoreAnchor(map,x,y);
        if(anchor&&landscapeReady('wetlands')&&(bankKind(map,x,y)!=='beach'&&rnd(x,y,771)>.64&&rnd(x-1,y,771)<=.64&&rnd(x,y-1,771)<=.64)){
          const p=P((anchor.x+x+.5)/2,(anchor.y+y+.5)/2);ctx.save();ctx.clip(earth);ctx.translate(p.x,p.y);
          const kind=bankKind(map,x,y),v=Math.floor(rnd(x,y,774)*4);
          if(landscapeReady('coastforms')){
            const wx=anchor.x-(x+.5),wy=anchor.y-(y+.5),dir=Math.abs(wx)>Math.abs(wy)?(wx>0?1:2):(wy>0?0:3),row=kind==='rock'?4:kind==='bank'?0:8;
            ctx.globalAlpha=kind==='beach'?.58:.78;paintLandscapeWash(ctx,'coastforms',row+dir,kind==='beach'?72:66,kind==='bank'?24:20);
          }else if(kind==='rock'){ctx.globalAlpha=.8;paintRock(ctx,v,40,18);}
          else {ctx.globalAlpha=.45;paintLandscape(ctx,'wetlands',8+v,56,17,2);}ctx.restore();
        }
      }
    }
  }

  // trilhos (capítulo 5): camada do mapa por cima do chão e dos detalhes
  if (map.rail) paintRails(ctx, map, tiles, railColors);
}

// ------------------------------------------------------------- relevo (rodada 31)

// Lighting uses the shared visual height field, with material exposure on slopes.
// Cache invalidates with both the terrain version (flood/canal) and painted materials.
const reliefSurfaces = new WeakMap();
function reliefCached(map) {
  const cached = reliefSurfaces.get(map);
  return cached?.art===terrainMaterialRevision()&&cached.version===(map.version||0) ? cached.surface : null;
}
function reliefSurface(map) { return reliefCached(map) || runSurface(map, 'relief', Infinity); }
// Rodada 54: em fatias de linhas (runSurface), com a mesma conta de antes em cada pixel.
function reliefJob(map) {
  const art = terrainMaterialRevision(), version = map.version || 0, flood = !!map.flood;
  const { w, h } = map, detail = 18;
  // Lighting follows the same height used by the mesh, entities and cursor.
  const heights=elevationField(map),H=Float32Array.from(heights||new Float32Array(w*h),v=>v/16);
  const slopeX=new Float32Array(w*h),slopeY=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;slopeX[i]=(H[y*w+Math.min(w-1,x+1)]-H[y*w+Math.max(0,x-1)])*1.9;slopeY[i]=(H[Math.min(h-1,y+1)*w+x]-H[Math.max(0,y-1)*w+x])*1.9;}
  const sample = (field,u, v) => {
    const fx = Math.max(0, Math.min(w - 1.001, u - 0.5)), fy = Math.max(0, Math.min(h - 1.001, v - 0.5));
    const x = Math.floor(fx), y = Math.floor(fy), ax = fx - x, ay = fy - y, i = y * w + x;
    const smooth=t=>t*t*(3-2*t),sx=smooth(ax),sy=smooth(ay);
    const top = field[i] * (1 - sx) + field[i + 1] * sx, bottom = field[i + w] * (1 - sx) + field[i + w + 1] * sx;
    return top * (1 - sy) + bottom * sy;
  };
  const L = { x: -0.72, y: -0.38, z: 0.58 }, Ln = Math.hypot(L.x, L.y, L.z);
  const surface = document.createElement('canvas');
  surface.width = w * detail; surface.height = h * detail;
  const c2 = surface.getContext('2d'), img = c2.createImageData(surface.width, surface.height), px = img.data;
  // sample() mistura as quatro alturas da célula com pesos que somam 1: com as quatro abaixo de .02 (menos uma folga para
  // o arredondamento) o pixel ficava vazio, e é pulado sem a conta. A mesma célula de sample().
  const top4 = new Float32Array(w * h);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; top4[i] = Math.max(H[i], H[i + 1], H[i + w], H[i + w + 1]); }
  const ARID = [210,190,145], GREEN = [192,206,141], STONE = [151,148,117];
  const run = (from, to) => {
  for (let py = from; py < to; py++) {
   const v = (py + 0.5) / detail, cy = Math.floor(Math.max(0, Math.min(h - 1.001, v - 0.5))) * w, sv39 = Math.sin(v*.39), sv6 = Math.sin(v*.6);
   for (let qx = 0; qx < surface.width; qx++) {
    const u = (qx + 0.5) / detail;
    if (top4[cy + Math.floor(Math.max(0, Math.min(w - 1.001, u - 0.5)))] < 0.0199999) continue;
    const hh = sample(H,u, v);
    if (hh < 0.02) continue;
    const gx=sample(slopeX,u,v),gy=sample(slopeY,u,v);
    const shade = (-gx * L.x - gy * L.y + L.z) / (Math.hypot(gx, gy, 1) * Ln) - L.z / Ln;
    // One material surface explains crown, slope and foot. No detached contour strips.
    const tile=map.terrain[Math.min(h-1,Math.floor(v))*w+Math.min(w-1,Math.floor(u))],arid=tile===TERRAIN.DESERT;
    const slope=Math.min(1,Math.hypot(gx,gy)),cover=Math.min(1,hh/.36);
    // Rodada 54: no plano (declive até .10) a exposição é zero, e a erosão, a terra, a rocha e os estratos só entram
    // multiplicados por ela; com a mistura toda de rocha ou toda de terra, a outra cor é multiplicada por zero. O mesmo resultado.
    const exposureOn=Math.max(0,Math.min(.85,(slope-.10)*2.35));
    let exposure=0,rockMix=0,soil=0,rock=0,strata=0;
    if(exposureOn>0){
      const erosion=(Math.sin(u*.63+sv39*1.3)+Math.cos(v*.51-u*.2))*.25+.5;
      exposure=exposureOn*(.35+erosion*.65);rockMix=Math.max(0,Math.min(1,(erosion-.43)*2.1));
      if(rockMix<1)soil=materialColor(1,u,v);
      if(rockMix>0)rock=materialColor(2,u,v);
      strata=Math.pow(Math.max(0,Math.sin(u*2.4+v*1.35+sv6)),5)*exposure;
    }
    const grass=materialColor(arid?1:0,u,v);
    const light=Math.max(.58,Math.min(1.28,1+shade*.62+Math.min(1,hh/1.7)*.06));
    const alpha=cover*(.72+exposure*.23),k=(py*surface.width+qx)*4;
    for(let c=0;c<3;c++){
      const shift=16-c*8,gc=((grass>>shift)&255)*.78+(arid?ARID:GREEN)[c]*.22;
      const mineral=((soil>>shift)&255)*(1-rockMix)+((rock>>shift)&255)*rockMix,sc=mineral*.82+STONE[c]*.18;
      px[k+c]=(gc*(1-exposure)+sc*exposure)*light*(1-strata*.07);
    }
    px[k+3]=255*alpha;
   }
  }
  };
  return { art, version, flood, rows: surface.height, next: 0, run,
    finish: () => { c2.putImageData(img, 0, 0); reliefSurfaces.set(map, {surface,art,version}); return surface; } };
}

// Crista de rocha: cada tile é um bloco erguido (o topo sobe RISE px, com altura que varia um pouco), com as faces
// viradas para quem olha (leste e sul) em pedra escura onde o vizinho da frente não é pedra; no topo, lajes e blocos
// com luz no alto à esquerda e uma fenda. O desenho segue a ordem dos tiles: o bloco da frente cobre o de trás.
const RISE = 13;
function rockDetail(ctx, map, x, y) {
  if(map.rim&&landscapeReady('ridges')){
    const rim=map.rim,d=Math.hypot(x+.5-rim.x,y+.5-rim.y)-rim.r;
    if(d>1.4){
      if(y%2!==1||((x+Math.floor(y/2))%3)!==1)return;
      const c=P(x+.5+(rnd(x,y,763)-.5)*1.1,y+.5+(rnd(x,y,764)-.5)*.75);ctx.save();ctx.translate(c.x,c.y);
      const distant=d>7,variant=(distant?4:0)+Math.floor(rnd(x,y,761)*4);
      paintLandscape(ctx,'ridges',variant,TW*(3.9+rnd(x,y,762)*.8),(distant?83:101)+rnd(x,y,765)*31,12);
      ctx.restore();return;
    }
  }
  const isStone=(a,b)=>a>=0&&b>=0&&a<map.w&&b<map.h&&map.terrain[b*map.w+a]===TERRAIN.ROCK;
  const neighbours=[[1,0],[-1,0],[0,1],[0,-1]].filter(([a,b])=>isStone(x+a,y+b)).length;
  const tactical=(map.passes||[]).some(p=>p.kind==='ramp');
  const isPass=(map.passes||[]).some(p=>Math.hypot(p.x-x,p.y-y)<3.5);
  // Every collision rock retains a visible face, including inside a connected ridge.
  const mass=neighbours>=3?1.12:neighbours<=1?.85:1;
  const jitter=isPass?0:.12,c=P(x+.5+(rnd(x,y,425)-.5)*jitter,y+.5+(rnd(x,y,426)-.5)*jitter);
  ctx.save();ctx.translate(c.x,c.y);
  // The same broad variation continues across nearby cells, then breaks at ridge ends.
  const variant=Math.floor(rnd(Math.floor(x/3),Math.floor(y/3),424)*16);
  if(!isPass){ctx.fillStyle='rgba(133,113,76,.24)';for(let i=0;i<7;i++){const a=rnd(x,y,450+i)*Math.PI*2,r=TW*(.3+rnd(x,y,470+i)*.35);ctx.beginPath();ctx.ellipse(Math.cos(a)*r,Math.sin(a)*r*.42,1+rnd(x,y,490+i)*1.7,.7,0,0,Math.PI*2);ctx.fill();}}
  // A low painted bed covers every blocked cell; larger faces span several cells.
  let painted=paintRock(ctx,variant,TW*1.15,22+neighbours*2);
  if(tactical)painted=paintRock(ctx,variant,TW*1.08,isPass?25:32)||painted;
  else if(landscapeReady('landforms')&&!isPass){
    const anchor=(x+y)%3===0||neighbours<=1;
    if(anchor){ctx.fillStyle='rgba(57,52,37,.15)';ctx.beginPath();ctx.ellipse(3,4,42,10,0,0,Math.PI*2);ctx.fill();}
    if(anchor)painted=paintLandscape(ctx,'landforms',4+Math.floor(rnd(x,y,429)*4),TW*(2.1+rnd(x,y,427)*.35)*mass,(50+neighbours*7)*(.87+.19*Math.sin(x*.21+y*.31)),5)||painted;
  }else if(isPass)painted=paintRock(ctx,variant,TW*1.08,35)||painted;
  ctx.restore();if(painted)return;
  const isRock = (xx, yy) => xx >= 0 && yy >= 0 && xx < map.w && yy < map.h && map.terrain[yy * map.w + xx] === TERRAIN.ROCK;
  const lift = RISE * (0.8 + 0.4 * rnd(x, y, 59));
  const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1);
  const up = (p) => ({ x: p.x, y: p.y - lift });
  // faces: leste (b→d) e sul (d→e), do chão ao topo
  if (!isRock(x + 1, y)) {
    ctx.fillStyle = '#5b4f40';
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.lineTo(d.x, d.y - lift); ctx.lineTo(b.x, b.y - lift); ctx.closePath(); ctx.fill();
  }
  if (!isRock(x, y + 1)) {
    ctx.fillStyle = '#6e604d';
    ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(e.x, e.y); ctx.lineTo(e.x, e.y - lift); ctx.lineTo(d.x, d.y - lift); ctx.closePath(); ctx.fill();
  }
  // topo, com a quina iluminada ao norte e a oeste
  const A = up(a), B = up(b), D = up(d), Ee = up(e);
  ctx.fillStyle = tint(COLORS.rock, 0.95 + 0.15 * rnd(x, y, 58));
  ctx.beginPath(); ctx.moveTo(A.x, A.y - 0.6); ctx.lineTo(B.x + 0.8, B.y); ctx.lineTo(D.x, D.y + 0.6); ctx.lineTo(Ee.x - 0.8, Ee.y); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(236,224,198,0.35)'; ctx.lineWidth = 1;
  if (!isRock(x - 1, y)) { ctx.beginPath(); ctx.moveTo(Ee.x, Ee.y); ctx.lineTo(A.x, A.y); ctx.stroke(); }
  if (!isRock(x, y - 1)) { ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); }
  // penedos irregulares por cima do bloco, de trás para a frente: a crista vira rocha, não laje
  const lumps = [];
  for (let k = 0; k < 4; k++) lumps.push({ u: 0.12 + 0.76 * rnd(x, y, 61 + k), v: 0.12 + 0.76 * rnd(x, y, 71 + k), r: 8 + rnd(x, y, 81 + k) * 7, h: lift * (0.25 + 0.75 * rnd(x, y, 151 + k)), k });
  lumps.sort((p, q) => (p.u + p.v) - (q.u + q.v));
  for (const L of lumps) {
    const g0 = P(x + L.u, y + L.v), cx = g0.x, cy = g0.y - lift - L.h * 0.6, r = L.r;
    const pts = [];
    for (let j = 0; j < 7; j++) { const ang = (j / 7) * Math.PI * 2 + rnd(x, y, 160 + L.k) * 0.8, rr = r * (0.72 + 0.38 * rnd(x, y, 170 + L.k * 7 + j)); pts.push({ x: cx + Math.cos(ang) * rr, y: cy + Math.sin(ang) * rr * 0.62 }); }
    const poly = (dx, dy, s) => { ctx.beginPath(); pts.forEach((p, j) => { const X = cx + (p.x - cx) * s + dx, Y = cy + (p.y - cy) * s + dy; j ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); };
    ctx.fillStyle = 'rgba(38,30,22,0.35)'; poly(r * 0.25, r * 0.3, 1.05); ctx.fill();                   // sombra no chão do topo
    ctx.fillStyle = tint('#6a5d4b', 0.9 + 0.2 * rnd(x, y, 180 + L.k)); poly(0, L.h * 0.35, 1); ctx.fill();   // flanco escuro
    ctx.fillStyle = tint(COLORS.rock, 0.92 + 0.22 * rnd(x, y, 190 + L.k)); poly(-r * 0.06, -r * 0.08, 0.86); ctx.fill();   // face de cima
    ctx.fillStyle = COLORS.rockHi; poly(-r * 0.22, -r * 0.24, 0.45); ctx.fill();                           // luz
  }
  if (rnd(x, y, 99) < 0.6) {
    const p0 = at(x, y, rnd(x, y, 100), rnd(x, y, 101)), p = { x: p0.x, y: p0.y - lift };
    ctx.strokeStyle = COLORS.crack; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + (rnd(x, y, 102) - 0.5) * 10, p.y + (rnd(x, y, 103) - 0.2) * 5);
    ctx.lineTo(p.x + (rnd(x, y, 104) - 0.5) * 14, p.y + (rnd(x, y, 105) + 0.2) * 5);
    ctx.stroke();
  }
}

// ------------------------------------------------------------- trilhos (capítulo 5)

// map.rail guarda o dono do trilho em cada tile (0 = nenhum). Cada tile liga o centro aos vizinhos com
// trilho; na diagonal, só quando nenhum dos dois tiles retos do canto tem trilho (senão a linha já faz a
// curva por ele, e o desenho não vira um triângulo). Dois ramos viram uma curva; um só, o fim da linha
// com o para-choque; nenhum, um trecho solto; três ou mais, um entroncamento. Brita, dormentes de
// madeira e dois trilhos de ferro em cor neutra; o dono num fio de cor fino entre os trilhos; sobre a
// água e o vau, um pontilhão de tábuas. Tudo determinista: os pedaços do chão se emendam sem costura.
const RAIL_LINKS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const GAUGE = RAIL_GAUGE, SLEEPER = RAIL_SLEEPER, BED = RAIL_BED, DECK = RAIL_DECK, SPACING = 0.142;

function railLinks(map, x, y) {
  const has = (i, j) => i >= 0 && j >= 0 && i < map.w && j < map.h && map.rail[j * map.w + i] > 0;
  const out = [];
  for (const [dx, dy] of RAIL_LINKS) {
    if (!has(x + dx, y + dy)) continue;
    if (dx && dy && (has(x + dx, y) || has(x, y + dy))) continue;
    out.push([dx, dy]);
  }
  return out;
}

// Trechos do tile: pontos do mundo [x, y, tx, ty] (posição e tangente), do começo ao fim, e as pontas
// com para-choque. A curva é uma Bézier com o centro do tile como controle: nas bordas ela sai na
// direção do vizinho, e o trecho do tile ao lado continua sem quina.
export function railPieces(map, x, y) {
  const cx = x + 0.5, cy = y + 0.5, links = railLinks(map, x, y);
  const end = ([dx, dy]) => [cx + dx * 0.5, cy + dy * 0.5];
  const curve = (a,c,b,n) => railCurve(a,c,b,Math.max(24,n));
  if (!links.length) return [{ pts: curve([cx - 0.32, cy], [cx, cy], [cx + 0.32, cy], 4), stops: [true, true] }];
  if (links.length === 1) {
    const [dx, dy] = links[0], L = Math.hypot(dx, dy);
    return [{ pts: curve([cx - (dx * 0.16) / L, cy - (dy * 0.16) / L], [cx, cy], end(links[0]), 4), stops: [true, false] }];
  }
  if (links.length === 2) return [{ pts: curve(end(links[0]), [cx, cy], end(links[1]), 8), stops: [false, false] }];
  const pieces=[];for(let i=0;i<links.length;i++)for(let j=i+1;j<links.length;j++)pieces.push({pts:curve(end(links[i]),[cx,cy],end(links[j]),24),stops:[false,false]});return pieces;
}

// Ponto e tangente à distância d do começo do trecho.
function railAt(pts, d) {
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d <= l || k === pts.length - 1) {
      const t = l ? Math.max(0, Math.min(1, d / l)) : 0, tx = a[2] + (b[2] - a[2]) * t, ty = a[3] + (b[3] - a[3]) * t, L = Math.hypot(tx, ty) || 1;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, tx / L, ty / L];
    }
    d -= l;
  }
  return pts[pts.length - 1];
}
function railLength(pts) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); return L; }

function paintRails(ctx, map, tiles, colors) {
  const list = [];
  for (const { x, y, i } of tiles) {
    if (!map.rail[i]) continue;
    const t = map.terrain[i];
    list.push({ x,y,owner: map.rail[i], wet: t === TERRAIN.WATER || t === TERRAIN.FORD, pieces: railPieces(map, x, y) });
  }
  if (!list.length) return;
  const at = (p, o, f = 0) => P(p[0] - p[3] * o + p[2] * f, p[1] + p[2] * o + p[3] * f);   // o pela normal (−ty, tx), f pela tangente
  const trace = (pts) => { ctx.beginPath(); pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); };
  const band = (pts, w) => pts.map((p) => at(p, -w)).concat(pts.map((p) => at(p, w)).reverse());
  const marks = (pc, fn) => { const L = railLength(pc.pts), n = Math.max(1, Math.round(L / SPACING)); for (let k = 0; k < n; k++) fn(railAt(pc.pts, ((k + 0.5) * L) / n)); };
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  // Masonry at the bank ends supports the deck instead of leaving it floating.
  const wetAt=(x,y)=>x>=0&&y>=0&&x<map.w&&y<map.h&&[TERRAIN.WATER,TERRAIN.FORD].includes(map.terrain[y*map.w+x]);
  for(const r of list)if(r.wet)for(const [dx,dy]of railLinks(map,r.x,r.y)){
    if(wetAt(r.x+dx,r.y+dy))continue;
    const L=Math.hypot(dx,dy),p=[r.x+.5+dx*.49,r.y+.5+dy*.49,dx/L,dy/L];
    const foot=P(r.x+.5+dx*.82,r.y+.5+dy*.82);ctx.save();
    const soil=ctx.createRadialGradient(foot.x,foot.y,2,foot.x,foot.y,20);soil.addColorStop(0,'rgba(82,75,53,.28)');soil.addColorStop(1,'rgba(82,75,53,0)');ctx.fillStyle=soil;ctx.beginPath();ctx.ellipse(foot.x,foot.y,20,8,0,0,Math.PI*2);ctx.fill();ctx.restore();
    const top=[at(p,-DECK-.04,-.09),at(p,DECK+.04,-.09),at(p,DECK+.04,.09),at(p,-DECK-.04,.09)];
    for(let j=0;j<4;j++){
      const a=top[j],b=top[(j+1)%4],face=[a,b,{x:b.x,y:b.y+7},{x:a.x,y:a.y+7}];
      const stone=ctx.createLinearGradient(a.x,a.y,a.x,a.y+7);stone.addColorStop(0,j%2?'#9a907a':'#b9a98b');stone.addColorStop(.65,j%2?'#746c58':'#92846b');stone.addColorStop(1,'#555a43');
      ctx.fillStyle=stone;trace(face);ctx.closePath();ctx.fill();paintTransportMaterial(ctx,face,'stone');
      ctx.save();trace(face);ctx.closePath();ctx.clip();ctx.strokeStyle='rgba(47,42,30,.4)';ctx.lineWidth=.4;
      const count=Math.max(2,Math.round(Math.hypot(b.x-a.x,b.y-a.y)/4));
      for(let row=0;row<3;row++)for(let n=0;n<count;n++){const t=(n+(row%2)*.5)/count,X=a.x+(b.x-a.x)*t,Y=a.y+(b.y-a.y)*t+row*2.5;ctx.beginPath();ctx.moveTo(X,Y);ctx.lineTo(X,Y+2.5);ctx.stroke();}
      ctx.restore();
      ctx.strokeStyle='rgba(39,35,28,.42)';ctx.lineWidth=.45;
      for(const h of [2.5,5]){ctx.beginPath();ctx.moveTo(a.x,a.y+h);ctx.lineTo(b.x,b.y+h);ctx.stroke();}
    }
    ctx.fillStyle='#b3a48b';trace(top);ctx.closePath();ctx.fill();
    paintTransportMaterial(ctx,top,'stone');
// Damp earth joins the masonry to the bank without covering the rails.
for(let j=0;j<9;j++){const q=at(p,(j/8-.5)*(DECK*2+.12),.13+.05*rnd(r.x,r.y,810+j));ctx.fillStyle='rgba(79,77,48,.23)';ctx.beginPath();ctx.ellipse(q.x,q.y+4,.7+rnd(r.x,r.y,830+j),.5,0,0,Math.PI*2);ctx.fill();}
    for(let j=0;j<3;j++){const a=top[j],b=top[j+1];ctx.strokeStyle='rgba(47,41,29,.35)';ctx.lineWidth=.4;for(let k=1;k<5;k++){const t=k/5;ctx.beginPath();ctx.moveTo(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);ctx.lineTo(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t+2.6);ctx.stroke();}}

  }
  // pontilhão de tábuas sobre a água e o vau, com as estacas
  for (const r of list) if (r.wet) for (const pc of r.pieces) {
    ctx.save();ctx.translate(2,5);ctx.fillStyle='rgba(22,36,29,.24)';trace(band(pc.pts,DECK+.03));ctx.closePath();ctx.fill();ctx.restore();
    ctx.fillStyle = '#78634b'; trace(band(pc.pts, DECK)); ctx.closePath(); ctx.fill();
    marks(pc,p=>{const quad=[at(p,-DECK,-.07),at(p,DECK,-.07),at(p,DECK,.07),at(p,-DECK,.07)];
ctx.fillStyle=tint('#816b4e',.83+.3*rnd(Math.floor(p[0]*37),Math.floor(p[1]*37),801));trace(quad);ctx.closePath();ctx.fill();paintTransportMaterial(ctx,quad,'wood');
for(const side of [-DECK*.78,DECK*.78]){const q=at(p,side);ctx.fillStyle='rgba(29,31,27,.72)';ctx.beginPath();ctx.ellipse(q.x,q.y,.38,.23,0,0,Math.PI*2);ctx.fill();}});
    ctx.strokeStyle = 'rgba(38,26,16,0.55)'; ctx.lineWidth = 0.6;
    marks(pc, (p) => { const a = at(p, -DECK), b = at(p, DECK); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); });
    marks(pc,p=>{for(const off of [-.22,0,.22]){const a=at(p,off,-.04),b=at(p,off,.045);ctx.strokeStyle='rgba(220,191,139,.28)';ctx.lineWidth=.45;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}});
    ctx.strokeStyle = '#3f2c1c'; ctx.lineWidth = 1.2;
    for (const s of [-DECK, DECK]) { trace(pc.pts.map((p) => at(p, s))); ctx.stroke(); }
    // Continuous side girders give the deck thickness; the open handrail stays outside gauge.
    for(const side of [-DECK,DECK]){
      const edge=pc.pts.map(p=>at(p,side)),face=edge.concat(edge.map(p=>({x:p.x,y:p.y+3.4})).reverse());
      ctx.fillStyle=side<0?'#706452':'#493e32';trace(face);ctx.closePath();ctx.fill();paintTransportMaterial(ctx,face,'wood');
      ctx.strokeStyle='rgba(204,183,145,.65)';ctx.lineWidth=.5;trace(edge);ctx.stroke();
      ctx.strokeStyle='#5d584b';ctx.lineWidth=.9;trace(edge.map(p=>({x:p.x,y:p.y-4})));ctx.stroke();
      for(const p of [pc.pts[0],pc.pts.at(-1)]){const q=at(p,side);ctx.beginPath();ctx.moveTo(q.x,q.y+1);ctx.lineTo(q.x,q.y-4.5);ctx.stroke();}
    }
    const m = railAt(pc.pts, railLength(pc.pts) / 2);
    for (const s of [-DECK, DECK]) { const q = at(m, s); ctx.strokeStyle='#493b2b';ctx.lineWidth=2.5;ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x, q.y + 8); ctx.stroke();ctx.strokeStyle='#a68a64';ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(q.x-.6,q.y);ctx.lineTo(q.x-.6,q.y+7);ctx.stroke(); }
  }
  // Vigas laterais e contraventamento: o tabuleiro fica acima dos apoios.
  for(const r of list)if(r.wet)for(const pc of r.pieces)for(const side of [-DECK,DECK]){const a=at(pc.pts[0],side),b=at(pc.pts.at(-1),side);ctx.strokeStyle='#493b2b';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(a.x,a.y+2);ctx.lineTo(b.x,b.y+2);ctx.moveTo(a.x,a.y+7);ctx.lineTo(b.x,b.y+2);ctx.stroke();}
  // leito de brita
  ctx.fillStyle = 'rgba(119,112,93,0.80)';
  for (const r of list) if (!r.wet) for (const pc of r.pieces) { trace(pc.pts.map(p=>at(p,-BED*(.88+.28*rnd(Math.floor(p[0]*17),Math.floor(p[1]*17),345)))).concat(pc.pts.map(p=>at(p,BED*(.88+.28*rnd(Math.floor(p[0]*17),Math.floor(p[1]*17),346)))).reverse())); ctx.closePath(); ctx.fill(); }
  // Painted ballast follows the path band, including curves, without changing gauge.
  for(const r of list)if(!r.wet)for(const pc of r.pieces){
   ctx.save();trace(band(pc.pts,BED));ctx.closePath();ctx.clip();
   for(let j=1;j<pc.pts.length;j++)paintTransportMaterial(ctx,[at(pc.pts[j-1],-BED),at(pc.pts[j],-BED),at(pc.pts[j],BED),at(pc.pts[j-1],BED)],'ballast');
   ctx.restore();
  }
  // Brita com variação fina, calculada só quando o trecho entra no cache.
  for(const r of list)if(!r.wet)for(const pc of r.pieces)marks(pc,p=>{
   for(let j=0;j<26;j++){const noise=Math.sin(p[0]*91+p[1]*47+j*19)*43758.5,t=noise-Math.floor(noise),q=at(p,(t-.5)*BED*2.65,((j%7)-3)*.018);
    ctx.fillStyle=j%3===0?'rgba(211,197,164,.27)':j%3===1?'rgba(64,60,47,.24)':'rgba(151,142,115,.28)';const h=.25+t*.35;ctx.beginPath();ctx.moveTo(q.x-h,q.y);ctx.lineTo(q.x-.3*h,q.y-h*.6);ctx.lineTo(q.x+h,q.y-h*.2);ctx.lineTo(q.x+h*.5,q.y+h*.55);ctx.closePath();ctx.fill();}
  });
  ctx.strokeStyle = 'rgba(70,64,56,0.10)'; ctx.lineWidth = 0.5;
  for (const r of list) if (!r.wet) for (const pc of r.pieces) for (const s of [-BED, BED]) { trace(pc.pts.map((p) => at(p, s))); ctx.stroke(); }
  // dormentes de madeira, espaçados por igual ao longo do trecho
  ctx.fillStyle = '#5b4431';
  for (const r of list) for (const pc of r.pieces) marks(pc, (p) => {const n=rnd(Math.floor(p[0]*71),Math.floor(p[1]*71),917),w=SLEEPER*(.96+n*.08),h=.028;const q=[at(p,-w,-h),at(p,w,-h),at(p,w,h),at(p,-w,h)];ctx.fillStyle=tint('#725b43',.88+n*.2);trace(q);ctx.closePath();ctx.fill();paintTransportMaterial(ctx,q,'wood');});
  // Grain, end wear and iron spikes follow every sleeper, including curved sections.
  for(const r of list)for(const pc of r.pieces)marks(pc,p=>{
    for(const off of [-SLEEPER*.7,SLEEPER*.7]){const a=at(p,off,-.016),b=at(p,off*.45,.005);ctx.strokeStyle='rgba(200,164,109,.36)';ctx.lineWidth=.35;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
    for(const off of [-GAUGE,GAUGE]){const q=at(p,off);ctx.fillStyle='#35342e';ctx.fillRect(q.x-.45,q.y-.3,.9,.6);}
  });
  // os dois trilhos de ferro, com o brilho em cima
  for (const [col, w, lift] of [['#503e2c', 1.65, -.25], ['#34322f', 1.05, 0], ['rgba(214,212,204,0.75)', 0.42, 0.4]]) {
    ctx.strokeStyle = col; ctx.lineWidth = w;
    for (const r of list) for (const pc of r.pieces) for (const s of [-GAUGE, GAUGE]) { trace(pc.pts.map((p) => { const q = at(p, s); return { x: q.x, y: q.y - lift }; })); ctx.stroke(); }
  }
  // fio de cor do dono, entre os trilhos
  ctx.globalAlpha = 0.25; ctx.lineWidth = 0.5;
  for (const r of list) { ctx.strokeStyle = (colors && colors[r.owner]) || '#8a8a8a'; for (const pc of r.pieces) { trace(pc.pts.map((p) => at(p, 0))); ctx.stroke(); } }
  ctx.globalAlpha = 1;
  // para-choque de madeira no fim da linha
  for (const r of list) for (const pc of r.pieces) pc.stops.forEach((stop, k) => {
    if (!stop) return;
    const p = k ? pc.pts[pc.pts.length - 1] : pc.pts[0], q = [at(p, -GAUGE - 0.05), at(p, GAUGE + 0.05)];
    ctx.strokeStyle = '#4a2f1e'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y - 1); ctx.lineTo(q[1].x, q[1].y - 1); ctx.stroke();
    ctx.strokeStyle = '#a5402e'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y - 2.2); ctx.lineTo(q[1].x, q[1].y - 2.2); ctx.stroke();
  });
  ctx.restore();
}

// Classe do chão para as transições (maior = avança sobre o vizinho): planície fértil 0,
// média 1, seca 2, pântano 3, estepe 4; água e vau não participam (−1).
const CLASS_COLOR = [COLORS.plain[0], COLORS.plain[1], COLORS.plain[2], COLORS.marsh, COLORS.steppe, COLORS.desert];
function landClass(map, i) {
  const t = map.terrain[i];
  if (t === TERRAIN.PLAIN) return map.dist[i] <= 3 ? 0 : map.dist[i] <= 6 ? 1 : 2;
  if (t === TERRAIN.MARSH) return map.dist[i]<=3?0:map.dist[i]<=6?1:2;
  if (t === TERRAIN.STEPPE) return 4;
  if (t === TERRAIN.DESERT) return 5;
  return -1;
}

// Manchas da cor vizinha ao longo da aresta `side`, para dentro do tile (deterministas).
function blend(ctx, x, y, side, color, broad=false) {
  const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1), c = P(x + 0.5, y + 0.5);
  const [p, q] = side === N ? [a, b] : side === E ? [b, d] : side === S_ ? [d, e] : [e, a];
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.48;
  for (let k = 0; k < 7; k++) {
    const t = (k + 0.5) / 7 + (rnd(x, y, 100 + side * 8 + k) - 0.5) * 0.16;
    const m = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    const depth = 0.12 + rnd(x, y, 140 + side * 8 + k) * 0.42;
    const r = (broad?13:10) + rnd(x,y,180+side*8+k)*9;
    ctx.save();ctx.translate(m.x+(c.x-m.x)*depth,m.y+(c.y-m.y)*depth);ctx.scale(1,.5);
    const rgb=hex(color),g=ctx.createRadialGradient(0,0,1,0,0,r);g.addColorStop(0,color);g.addColorStop(1,'rgba('+rgb.join(',')+',0)');ctx.fillStyle=g;
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  ctx.globalAlpha = 1;
}

// Grão fino: três pontos quase da cor do chão, para a cor chapada não parecer plástico.
function grain(ctx, x, y, map, i) {
  const t = map.terrain[i];
  const light = t === TERRAIN.WATER ? 'rgba(220,235,245,0.10)' : 'rgba(255,250,230,0.14)';
  const dark = t === TERRAIN.WATER ? 'rgba(10,30,60,0.12)' : 'rgba(40,30,10,0.12)';
  for (let k = 0; k < 3; k++) {
    const p = at(x, y, rnd(x, y, 50 + k), rnd(x, y, 54 + k));
    ctx.fillStyle = k === 1 ? light : dark;
    const r=.35+rnd(x,y,71+k)*.65;ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.25+rnd(x,y,81+k)*.35;ctx.beginPath();ctx.moveTo(p.x-r,p.y);ctx.quadraticCurveTo(p.x,p.y-.25,p.x+r,p.y-.12);ctx.stroke();
  }
}

// Margem: juncos junto à água, do lado da terra.
function shoreDetail(ctx, x, y, bits) {
  // Lama úmida e areia em uma borda irregular, sempre em coordenadas do mundo.
  // Os acessos aos vaus não passam por aqui: permanecem livres e legíveis.
  ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
  for(const side of [N,E,S_,W]){
    if(!(bits&side))continue;
    const a=P(x,y),b=P(x+1,y),d=P(x+1,y+1),e=P(x,y+1),c=P(x+.5,y+.5);
    const [p,q]=side===N?[a,b]:side===E?[b,d]:side===S_?[d,e]:[e,a];
    const points=[];
    for(let i=0;i<=8;i++){const t=i/8,bend=Math.sin(t*Math.PI)*(.08+.08*rnd(x,y,280+side+i));const px=p.x+(q.x-p.x)*t,py=p.y+(q.y-p.y)*t;points.push({x:px+(c.x-px)*bend,y:py+(c.y-py)*bend});}
    // Soft bank only: thin parallel outlines made every tile edge conspicuous.
    for(let j=1;j<points.length-1;j++){const p=points[j],r=4+rnd(x,y,310+side+j)*4;
ctx.save();ctx.translate(p.x,p.y);ctx.scale(1,.5);const mud=ctx.createRadialGradient(0,0,0,0,0,r);mud.addColorStop(0,'rgba(85,82,51,.13)');mud.addColorStop(1,'rgba(114,109,67,0)');ctx.fillStyle=mud;ctx.fillRect(-r,-r,2*r,2*r);ctx.restore();}
  }
  for(const side of [N,E,S_,W])if(bits&side){
   const corners=[P(x,y),P(x+1,y),P(x+1,y+1),P(x,y+1)],j=[N,E,S_,W].indexOf(side),a=corners[j],b=corners[(j+1)%4];
   for(let k=0;k<7;k++){const t=(k+.3+rnd(x,y,1200+k+side)*.4)/7,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},r=.45+rnd(x,y,1220+k+side)*.7;
    ctx.fillStyle=k%3?'rgba(100,91,66,.25)':'rgba(192,178,132,.32)';ctx.beginPath();ctx.moveTo(p.x-r,p.y);ctx.lineTo(p.x-r*.3,p.y-r*.5);ctx.lineTo(p.x+r,p.y);ctx.lineTo(p.x+r*.4,p.y+r*.35);ctx.closePath();ctx.fill();
   }
  }
  ctx.restore();
  for (const side of [N, E, S_, W]) {
    if (!(bits & side) || rnd(x, y, 60 + side) < 0.45) continue;
    const a = P(x, y), b = P(x + 1, y), d = P(x + 1, y + 1), e = P(x, y + 1), c = P(x + 0.5, y + 0.5);
    const [p, q] = side === N ? [a, b] : side === E ? [b, d] : side === S_ ? [d, e] : [e, a];
    const t = 0.25 + rnd(x, y, 70 + side) * 0.5;
    const m = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    const r = { x: m.x + (c.x - m.x) * 0.22, y: m.y + (c.y - m.y) * 0.22 };
    const bend=Math.sin(x*.48+y*.29);
    ctx.save();ctx.translate(r.x,r.y);
    if (bend>.58) drawScenery(ctx,'barranco',15+rnd(x,y,82)*9,6,2);
    if (bend<.16 && drawScenery(ctx,'juncos',10+rnd(x,y,83)*10,10+rnd(x,y,84)*6,1)) {ctx.restore();continue;}
    ctx.restore();
    const h = 7 + rnd(x, y, 80 + side) * 3;
    ctx.strokeStyle = COLORS.reed; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(r.x - 1.5, r.y); ctx.lineTo(r.x - 2.5, r.y - h * 0.8);
    ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + 0.5, r.y - h);
    ctx.moveTo(r.x + 1.5, r.y); ctx.lineTo(r.x + 3, r.y - h * 0.7);
    ctx.stroke();
    if (rnd(x, y, 90 + side) < 0.5) { ctx.fillStyle = COLORS.cattail; ctx.beginPath(); ctx.ellipse(r.x + 0.5, r.y - h + 1.5, 1, 2.4, 0, 0, Math.PI * 2); ctx.fill(); }
  }
}

// Ponto dentro do tile com margem, em px isométricos.
function at(x, y, u, v) { return P(x + 0.15 + u * 0.7, y + 0.15 + v * 0.7); }

function tuft(ctx, p, s, color) {
  ctx.lineWidth=.55;
  for(let i=0;i<7;i++){
   const spread=(i-3)*s*.16,h=s*(.45+((i*7)%5)*.13);
   ctx.strokeStyle=i%3?color:'rgba(194,184,122,.55)';ctx.beginPath();ctx.moveTo(p.x+spread*.6,p.y);
   ctx.quadraticCurveTo(p.x+spread,p.y-h*.6,p.x+spread*1.4,p.y-h);ctx.stroke();
  }
}

function pebble(ctx, p, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.ellipse(p.x - r * 0.2, p.y - r * 0.25, r * 0.5, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
}

function plainDetail(ctx, map, x, y, i) {
  if(detailReady('details')){if(habitatPatch(x,y)>.08&&habitatClear(map,x,y,1))smallPaintedGround(ctx,x,y,map.dist[i]>6);return;}
  const d = map.dist[i];
  const n = d <= 3 ? 3 + Math.floor(rnd(x, y, 2) * 3) : d <= 6 ? 1 + Math.floor(rnd(x, y, 2) * 2) : Math.floor(rnd(x, y, 2) * 1.6);
  for (let k = 0; k < n; k++) {
    const p = at(x, y, rnd(x, y, 10 + k), rnd(x, y, 20 + k));
    tuft(ctx, p, 3 + rnd(x, y, 30 + k) * 2.5, d <= 6 ? COLORS.tuft : COLORS.tuftDry);
  }
  if (d > 6 && rnd(x, y, 3) < 0.5) pebble(ctx, at(x, y, rnd(x, y, 4), rnd(x, y, 5)), 1.6, COLORS.pebble);
  if (d <= 3 && rnd(x, y, 6) < 0.22) {
    // florzinhas na planície fértil
    for (let k = 0; k < 3; k++) {
      const p = at(x, y, rnd(x, y, 40 + k), rnd(x, y, 44 + k));
      ctx.fillStyle = k === 1 ? '#f3efd8' : '#e9d85a';
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.9, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Dunas (capítulo 3): faixas longas de crista e sombra, contínuas de um tile ao outro, porque só dependem da posição.
function dune(x, y) {
  return Math.sin(x * 0.34 + y * 0.12 + Math.sin(y * 0.09) * 2.2) * Math.cos(y * 0.21 - x * 0.05);
}

function desertDetail(ctx, x, y) {
  const d = dune(x, y), r = rnd(x, y, 2);
  if(detailReady('details')&&r>.86){const p=at(x,y,.5,.5);ctx.save();ctx.translate(p.x,p.y);paintDetail(ctx,'details',Math.floor(rnd(x,y,905)*4),17,8,3);ctx.restore();}
  if (Math.abs(d - 0.3) < 0.07) {   // crista da duna: luz de um lado, sombra fina do outro
    const a = at(x, y, 0.05, 0.45), b = at(x, y, 0.95, 0.55);
    ctx.strokeStyle = 'rgba(255,244,214,0.24)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 3, b.x, b.y); ctx.stroke();
    ctx.strokeStyle = 'rgba(166,124,74,0.18)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y + 2.2); ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.8, b.x, b.y + 2.2); ctx.stroke();
  }
  // ondulações do vento
  ctx.strokeStyle = 'rgba(168,128,78,0.2)'; ctx.lineWidth = 0.7;
  for (let k = 0; k < 3; k++) {
    const p = at(x, y, rnd(x, y, 30 + k), rnd(x, y, 40 + k)), w = 5 + rnd(x, y, 50 + k) * 6;
    ctx.beginPath(); ctx.moveTo(p.x - w, p.y); ctx.quadraticCurveTo(p.x, p.y - 1.8, p.x + w, p.y); ctx.stroke();
  }
  if (r < 0.05) pebble(ctx, at(x, y, rnd(x, y, 6), rnd(x, y, 7)), 1.2 + rnd(x, y, 8), '#b39a70');
}

function steppeDetail(ctx, x, y) {
  if(detailReady('details')){smallPaintedGround(ctx,x,y,true);return;}
  const r = rnd(x, y, 2);
  if (r < 0.55) {
    // rachadura: linha quebrada
    const p = at(x, y, rnd(x, y, 10), rnd(x, y, 11));
    ctx.strokeStyle = COLORS.crack; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    let px = p.x, py = p.y;
    for (let k = 0; k < 3; k++) { px += (rnd(x, y, 12 + k) - 0.5) * 12; py += (rnd(x, y, 16 + k) - 0.5) * 6; ctx.lineTo(px, py); }
    ctx.stroke();
  }
  if (r > 0.7) {
    // arbusto baixo
    const p = at(x, y, rnd(x, y, 20), rnd(x, y, 21));
    ctx.fillStyle='rgba(40,42,24,.12)';ctx.beginPath();ctx.ellipse(p.x+1,p.y+1,5,1.8,0,0,Math.PI*2);ctx.fill();
    for(let k=0;k<24;k++){
      const a=k*2.39996,rad=Math.sqrt((k+.5)/24),dx=Math.cos(a)*rad*4.8,dy=Math.sin(a)*rad*2.8;
      ctx.fillStyle=tint(COLORS.shrub,.76+.34*rnd(x,y,210+k)-dy*.035);
      ctx.beginPath();ctx.ellipse(p.x+dx,p.y-1.5+dy,.65+rnd(x,y,250+k)*.65,.45+rnd(x,y,290+k)*.5,-.3,0,Math.PI*2);ctx.fill();
    }
  }
  if (rnd(x, y, 3) < 0.4) pebble(ctx, at(x, y, rnd(x, y, 6), rnd(x, y, 7)), 1.3 + rnd(x, y, 8), COLORS.pebble);
  if (rnd(x, y, 9) < 0.35) tuft(ctx, at(x, y, rnd(x, y, 40), rnd(x, y, 41)), 2.5, COLORS.tuftDry);
  if (rnd(x, y, 42) < 0.1) {
    // pedra maior com lado sombreado
    const p = at(x, y, rnd(x, y, 43), rnd(x, y, 44)), r = 2.6 + rnd(x, y, 45) * 1.6;
    ctx.fillStyle = COLORS.stone; ctx.beginPath(); ctx.moveTo(p.x - r, p.y); ctx.lineTo(p.x - r * 0.4, p.y - r * 0.9); ctx.lineTo(p.x + r * 0.5, p.y - r * 0.8); ctx.lineTo(p.x + r, p.y - r * 0.1); ctx.lineTo(p.x + r * 0.6, p.y + r * 0.5); ctx.lineTo(p.x - r * 0.5, p.y + r * 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.moveTo(p.x + r * 0.5, p.y - r * 0.8); ctx.lineTo(p.x + r, p.y - r * 0.1); ctx.lineTo(p.x + r * 0.6, p.y + r * 0.5); ctx.lineTo(p.x, p.y + r * 0.2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.ellipse(p.x - r * 0.3, p.y - r * 0.45, r * 0.3, r * 0.15, 0, 0, Math.PI * 2); ctx.fill();
  } else if (rnd(x, y, 42) > 0.93) {
    // tamargueira: tronco curto e copa rala em dois tufos
    const p = at(x, y, rnd(x, y, 46), rnd(x, y, 47));
    ctx.strokeStyle = '#6a4a2a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 1, p.y - 5); ctx.stroke();
    for(let k=0;k<21;k++){const a=k*2.4,r=Math.sqrt(k/21)*4,dx=Math.cos(a)*r,dy=Math.sin(a)*r*.6;
      ctx.fillStyle=tint('#7d8b4e',.7+.5*rnd(x,y,450+k)-dy*.04);ctx.beginPath();ctx.ellipse(p.x+dx,p.y-6+dy,1.2,.7,-.4,0,Math.PI*2);ctx.fill();}
  }
}

function waterDetail(ctx, x, y, bits) {
  if ((bits & 16) && rnd(x,y,148)>.38) {
    // Seixos submersos nas águas rasas.
    for (let k = 0; k < 2; k++) {
      const p = at(x, y, rnd(x, y, 151+k), rnd(x, y, 161+k));
      const r = 0.8 + 2.3 * rnd(x, y, 171+k);
      ctx.fillStyle='rgba(82,104,82,.24)';ctx.beginPath();
      for(let j=0;j<6;j++){const a=j*Math.PI/3,R=r*(.65+rnd(x,y,190+k*6+j)*.35),X=p.x+Math.cos(a)*R,Y=p.y+Math.sin(a)*R*.42;j?ctx.lineTo(X,Y):ctx.moveTo(X,Y);}ctx.closePath();ctx.fill();
      ctx.strokeStyle='rgba(202,211,173,.19)';ctx.lineWidth=.35;ctx.beginPath();ctx.moveTo(p.x-r*.5,p.y-r*.18);ctx.lineTo(p.x+r*.25,p.y-r*.28);ctx.stroke();
    }
  }
  if ((bits & 16) && rnd(x, y, 2) < 0.10) {
    const p = at(x, y, rnd(x, y, 10), rnd(x, y, 11));
    ctx.strokeStyle = 'rgba(215,235,225,0.25)'; ctx.lineWidth = .65;
    const length=4+rnd(x,y,186)*6;
    ctx.beginPath(); ctx.moveTo(p.x-length,p.y);ctx.bezierCurveTo(p.x-length*.4,p.y-1.2,p.x+length*.3,p.y+1,p.x+length,p.y-.4);ctx.stroke();
  }

}

function marshDetail(ctx, x, y, map) {
  if(landscapeReady('wetlands')){
    const wet=(a,b)=>a>=0&&b>=0&&a<map.w&&b<map.h&&map.terrain[b*map.w+a]===TERRAIN.MARSH;
    const edge=[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>!wet(x+a,y+b));
    const patch=.5+.25*Math.sin(x*.39+y*.17)+.25*Math.cos(y*.31-x*.09);
    // Broad clusters and quiet gaps; avoid a carpet of one miniature pool per tile.
    const density=edge?.26:.22+patch*.27;
    if(rnd(x,y,749)>density)return;
    const p=at(x,y,.15+rnd(x,y,750)*.7,.15+rnd(x,y,751)*.7);
    ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=.68+rnd(x,y,758)*.25;ctx.scale(rnd(x,y,759)>.5?-1:1,.72+rnd(x,y,760)*.40);
    if(edge&&detailReady('details')&&rnd(x,y,755)>.48){
      ctx.globalAlpha=.82;paintDetail(ctx,'details',13,TW*(.65+rnd(x,y,756)*.45),19,7);ctx.restore();return;
    }
    const group=edge?8:patch>.58?4:0;
    paintLandscape(ctx,'wetlands',group+Math.floor(rnd(x,y,753)*4),TW*(edge?.48+rnd(x,y,757)*.48:.65+rnd(x,y,757)*.85),edge?18:28+rnd(x,y,761)*12,7);
    ctx.restore();return;
  }
  const pools = rnd(x, y, 2) < 0.6 ? 1 : 2;
  for (let k = 0; k < pools; k++) {
    const p = at(x, y, rnd(x, y, 10 + k), rnd(x, y, 12 + k));
    const rx=7+rnd(x,y,14+k)*7,ry=3+rnd(x,y,16+k)*3;
    const edge=scale=>{ctx.beginPath();for(let j=0;j<=24;j++){const a=j/24*Math.PI*2,r=1+.11*Math.sin(a*3+x)+.08*Math.sin(a*5+y);const xx=p.x+Math.cos(a)*rx*r*scale,yy=p.y+Math.sin(a)*ry*r*scale;j?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);}ctx.closePath();};
    ctx.fillStyle='rgba(58,53,35,.28)';edge(1.18);ctx.fill();
    const water=ctx.createLinearGradient(p.x,p.y-ry,p.x,p.y+ry);water.addColorStop(0,'#465e50');water.addColorStop(.6,'#597d72');water.addColorStop(1,'#81927b');ctx.fillStyle=water;edge(1);ctx.fill();
    ctx.strokeStyle='rgba(171,181,137,.35)';ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(p.x-rx*.5,p.y+ry*.4);ctx.quadraticCurveTo(p.x,p.y+ry*.7,p.x+rx*.45,p.y+ry*.25);ctx.stroke();
    for(let j=0;j<4;j++){const a=rnd(x,y,340+k*8+j)*Math.PI*2;tuft(ctx,{x:p.x+Math.cos(a)*rx*1.08,y:p.y+Math.sin(a)*ry*1.08},2+rnd(x,y,360+j)*2,'#64764c');}
  }
  const clumps = 2 + Math.floor(rnd(x, y, 3) * 3);
  for (let k = 0; k < clumps; k++) {
    const p = at(x, y, rnd(x, y, 20 + k), rnd(x, y, 24 + k));
    const h = 8 + rnd(x, y, 28 + k) * 4;
    ctx.strokeStyle = COLORS.reed; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - 1.5, p.y); ctx.quadraticCurveTo(p.x-3,p.y-h*.5,p.x-2.5,p.y-h*.8);
    ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(p.x-1,p.y-h*.6,p.x+.5,p.y-h);
    ctx.moveTo(p.x + 1.5, p.y); ctx.quadraticCurveTo(p.x+1,p.y-h*.5,p.x+3,p.y-h*.7);
    ctx.stroke();
    if (rnd(x, y, 32 + k) < 0.5) { ctx.fillStyle = COLORS.cattail; ctx.beginPath(); ctx.ellipse(p.x + 0.5, p.y - h + 1.5, 1, 2.6, 0, 0, Math.PI * 2); ctx.fill(); }
  }
}

function fordDetail(ctx, x, y, map) {
  // The shallow colour marks the crossing; stones replace repetitive circular badges.
  const n = rnd(x,y,90)<.48?0:1+Math.floor(rnd(x,y,91)*2);
  for (let k = 0; k < n; k++) {
    const p = at(x,y,(k+.2+.6*rnd(x,y,11+k))/n,.16+rnd(x,y,14+k)*.68);
    ctx.save();ctx.translate(p.x,p.y);
    const drawn=drawScenery(ctx,'seixos',7+rnd(x,y,29+k)*7,6,1);
    ctx.restore();if(drawn)continue;
    ctx.strokeStyle = "rgba(225,246,239,0.7)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 1, 5.8, 2.4, 0, 0, Math.PI); ctx.stroke();
    pebble(ctx, p, 3.5 + rnd(x, y, 18 + k), "#b4a180");
  }
  const p = at(x, y, rnd(x, y, 30), rnd(x, y, 31));
  if(rnd(x,y,531)>.2)return;
  ctx.strokeStyle = 'rgba(225,240,245,0.18)'; ctx.lineWidth = .6;
  ctx.beginPath(); ctx.arc(p.x, p.y, 4, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
}


// Keep low mud/reed accents on a true shoreline, with a two-cell clear ford approach.
export function shoreAnchor(map,x,y){
 if(x<1||y<1||x>=map.w-1||y>=map.h-1)return null;
 const here=map.terrain[y*map.w+x];if([TERRAIN.WATER,TERRAIN.FORD,TERRAIN.ROCK].includes(here)||map.occ?.[y*map.w+x])return null;
 for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
  const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=map.w||yy>=map.h)continue;
  if(map.terrain[yy*map.w+xx]===TERRAIN.FORD||map.occ?.[yy*map.w+xx])return null;
 }
 for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]])if(map.terrain[(y+dy)*map.w+x+dx]===TERRAIN.WATER){
  return {x:x+.5+dx*.44,y:y+.5+dy*.44,angle:dx?-Math.atan(.5):Math.atan(.5)};
 }return null;
}

function smallPaintedGround(ctx,x,y,dry){
 const density=.09+.12*(.5+.5*Math.sin(x*.29+y*.17)*Math.cos(y*.24-x*.11)),n=rnd(x,y,901);if(n>density)return;
 const p=at(x,y,.15+rnd(x,y,902)*.7,.15+rnd(x,y,903)*.7),v=Math.floor(rnd(x,y,904)*4);
 const choice=rnd(x,y,907),index=dry?(choice<.23?v:choice<.62?4+v:8+v):(choice<.15?v:choice<.7?4+v:12);
 ctx.save();ctx.translate(p.x,p.y);ctx.globalAlpha=dry?.58:.48;
 paintDetail(ctx,'details',index,12+rnd(x,y,906)*10,index>=4&&index<8?11:8,3);ctx.restore();
}

const landSurfaces=new WeakMap();
function landSurface(map){
 const old=landSurfaces.get(map);if(old&&old.version===(map.version||0))return old.canvas;
 const c=old?.canvas||document.createElement('canvas');c.width=map.w;c.height=map.h;
 const x=c.getContext('2d'),pixels=x.createImageData(map.w,map.h);
 for(let y=0;y<map.h;y++)for(let xx=0;xx<map.w;xx++){
  const i=y*map.w+xx,t=map.terrain[i],color=t===TERRAIN.WATER||t===TERRAIN.FORD?COLORS.plain[0]:baseColor(map,i,xx,y),rgb=hex(color);
  const patch=habitatPatch(xx,y),wet=Math.max(0,1-(map.dist?.[i]??9)/7);
  if([TERRAIN.PLAIN,TERRAIN.STEPPE].includes(t)){rgb[0]+=patch*(-7-wet*5);rgb[1]+=patch*(3+wet*3);rgb[2]-=patch*3;}
  pixels.data.set([...rgb,255],i*4);
 }x.putImageData(pixels,0,0);landSurfaces.set(map,{canvas:c,version:map.version||0});return c;
}

// Small submerged groups stay inside water and away from ports and crossings.
function paintShallowBed(ctx,map,x,y,waterClip){
 if(!detailReady('details')||!habitatClear(map,x,y)||habitatPatch(x,y)<.15||rnd(x,y,1900)>.13)return;
 const near=[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>map.terrain[(y+b)*map.w+x+a]!==TERRAIN.WATER);
 if(!near)return;const p=P(x+.5,y+.5);ctx.save();ctx.clip(waterClip);ctx.translate(p.x,p.y);ctx.globalAlpha=.30;
 const kind=bankKind(map,x,y),v=Math.floor(rnd(x,y,1901)*4);ctx.globalAlpha=kind==='rock'?.48:.40;
 paintDetail(ctx,'details',v,34,14,2,'saturate(.60)');
 ctx.translate(10,3);ctx.globalAlpha*=.65;paintDetail(ctx,'details',(v+1)%4,16,7,1,'saturate(.55)');ctx.restore();
}

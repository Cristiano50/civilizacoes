import {elevatedIso,elevatedUnIso} from './elevation.js';
// Projeção isométrica 2:1 e câmera. Coordenadas do mundo em tiles (contínuas);
// o tile (x, y) ocupa [x, x+1] × [y, y+1]. Um tile mede TW × TH px de tela com zoom 1.

export const TW = 64;
export const TH = 32;

// Zoom em degraus: cada degrau tem o terreno e os sprites desenhados na escala exata
// da tela (nada é ampliado depois de pronto), o que mantém a imagem nítida. Entre dois
// degraus a câmera anima por ZOOM_MS, mostrando as imagens do degrau de destino
// ampliadas ou reduzidas; ao chegar, tudo volta a ser copiado 1:1.
export const ZOOM_LEVELS = [0.5, 0.65, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.2, 4];
export const ZOOM_MS = 180;

export function iso(x, y) {
  return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) };
}

export function unIso(px, py) {
  const a = px / (TW / 2), b = py / (TH / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export function nearestZoom(z) {
  let best = ZOOM_LEVELS[0];
  for (const l of ZOOM_LEVELS) if (Math.abs(l - z) < Math.abs(best - z)) best = l;
  return best;
}

export class Camera {
  constructor() {
    this.x = 0;      // canto superior esquerdo da tela no espaço isométrico (px, zoom 1)
    this.y = 0;
    this.zoom = 1;   // zoom mostrado neste quadro (contínuo durante a animação)
    this.level = 1;  // degrau de destino: a escala em que terreno e figuras são desenhados
    this.dpr = 1;    // pixels físicos por px de tela (definido pelo renderizador)
    this.w = 800;
    this.h = 600;
    this.anim = null;
    this.mapW = 0; this.mapH = 0;
  }

  // Escala de desenho (cache): pixels físicos por px isométrico no degrau de destino.
  get scale() { return this.level * this.dpr; }

  // Quanto as imagens do degrau são ampliadas na tela neste quadro (1 fora da animação).
  get display() { return this.zoom / this.level; }

  get animating() { return this.anim !== null; }

  toScreen(wx, wy) {
    const p = elevatedIso(this.map,wx,wy);
    return { x: (p.x - this.x) * this.zoom, y: (p.y - this.y) * this.zoom };
  }

  toWorld(sx, sy) {
    return elevatedUnIso(this.map,sx / this.zoom + this.x, sy / this.zoom + this.y);
  }

  centerOn(wx, wy) {
    this.settle();
    const p = elevatedIso(this.map,wx,wy);
    this.x = p.x - this.w / 2 / this.zoom;
    this.y = p.y - this.h / 2 / this.zoom;
  }

  resize(width,height) {
    const centre=this.centerWorld();this.settle();
    this.w=Math.max(1,width);this.h=Math.max(1,height);this.centerOn(centre.x,centre.y);
  }

  centerWorld() {
    return this.toWorld(this.w / 2, this.h / 2);
  }

  // Zoom imediato para o degrau mais próximo de z, mantendo fixo o ponto de tela (sx, sy).
  setZoom(z, sx = this.w / 2, sy = this.h / 2) {
    this.anim = null;
    const before = this.toWorld(sx, sy);
    this.zoom = this.level = nearestZoom(z);
    const p = elevatedIso(this.map,before.x,before.y);
    this.x = p.x - sx / this.zoom;
    this.y = p.y - sy / this.zoom;
  }

  // Um degrau para dentro (dir > 0) ou para fora (dir < 0), animado (ou não), com o ponto
  // de tela (sx, sy) fixo durante todo o movimento. Devolve false no fim da escala.
  zoomStep(dir, sx = this.w / 2, sy = this.h / 2, animate = true) {
    const i = ZOOM_LEVELS.indexOf(this.level);
    const j = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, i + (dir > 0 ? 1 : -1)));
    if (j === i) return false;
    const anchor = this.toWorld(sx, sy), a = elevatedIso(this.map,anchor.x,anchor.y);
    this.level = ZOOM_LEVELS[j];
    if (!animate) { this.anim = null; this.zoom = this.level; this.x = a.x - sx / this.zoom; this.y = a.y - sy / this.zoom; return true; }
    this.anim = { z0: this.zoom, z1: this.level, ax: a.x, ay: a.y, sx, sy, t0: null };
    return true;
  }

  // Avança a animação de zoom (now em ms). Devolve true enquanto ainda anima.
  update(now) {
    const a = this.anim;
    if (!a) return false;
    if (a.t0 === null) a.t0 = now;
    let k = Math.min(1, (now - a.t0) / ZOOM_MS);
    k = 1 - (1 - k) * (1 - k);                        // suaviza a chegada
    this.zoom = k >= 1 ? a.z1 : a.z0 * Math.pow(a.z1 / a.z0, k);
    this.x = a.ax - a.sx / this.zoom;
    this.y = a.ay - a.sy / this.zoom;
    if (k >= 1) { this.anim = null; if (this.mapW) this.clamp(this.mapW, this.mapH); }
    return this.anim !== null;
  }

  // Termina a animação na hora (antes de mover a câmera por outro caminho).
  settle() {
    const a = this.anim;
    if (!a) return;
    this.zoom = a.z1; this.x = a.ax - a.sx / a.z1; this.y = a.ay - a.sy / a.z1;
    this.anim = null;
    if (this.mapW) this.clamp(this.mapW, this.mapH);
  }

  // Alinha a câmera à grade de pixels físicos: as imagens prontas são copiadas 1:1.
  snap() {
    if (this.anim) return;
    const q = this.scale;
    this.x = Math.round(this.x * q) / q;
    this.y = Math.round(this.y * q) / q;
  }

  clamp(mapW, mapH) {
    this.mapW = mapW; this.mapH = mapH;
    if (this.anim) return;                              // aplicado ao chegar
    const left = iso(0, mapH).x, right = iso(mapW, 0).x;
    const top = 0, bottom = iso(mapW, mapH).y;
    const vw = this.w / this.zoom, vh = this.h / this.zoom;
    this.x = Math.max(left - vw / 2, Math.min(right - vw / 2, this.x));
    this.y = Math.max(top - vh / 2, Math.min(bottom - vh / 2, this.y));
  }
}

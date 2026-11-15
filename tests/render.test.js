import {loadLandscapeArt} from '../src/render/landscape-art.js';
// Desenho: câmera em degraus alinhada a pixels, terreno em pedaços sem emendas,
// figuras em 8 direções dentro das suas caixas em várias escalas, direção pelo
// deslocamento, ferramenta pela ordem, queda e ruína, gazelas só na apresentação, cache
// com orçamento e um quadro completo em resolução nativa. Tudo em canvas fora da tela.

import { describe, it, assert } from './harness.js';
import { newGame, data } from './helpers.js';
import { Camera, ZOOM_LEVELS, nearestZoom, iso, TW, TH } from '../src/render/iso.js';
import { Terrain, CHUNK_PX, paintArea, analyse, rnd } from '../src/render/terrain.js';
import {
  Sprites, paintBuilding, paintNode, buildingKey, nodeKey, NODE_BOX, buildingBox, buildingAnchors,
  paintRubble, rubbleKey, RUBBLE_MS, paintBoat, boatKey, BOAT_BOX,
} from '../src/render/sprites.js';
import {
  FRAMES, TOOLS, STRIKE, DRAWN_DIRS, dirFromDelta, drawnDir, projector, personBox, personKey, paintPerson,
  WAGON_BOX, wagonKey, paintWagon, ANIMAL_BOX, ANIMAL_FRAMES, animalKey, paintAnimal,
} from '../src/render/figures.js';
import { Renderer, CORPSE_MS } from '../src/render/renderer.js';
import { Minimap } from '../src/render/minimap.js';
import { stateHash } from '../src/core/save.js';
import { TERRAIN } from '../src/core/constants.js';
import { knownFords, floodRiskReach } from '../src/render/readability.js';
import { EnvironmentDetail } from '../src/render/environment.js';
import { updateSeasons } from '../src/core/seasons.js';
import { actionColumn } from '../src/render/villager.js';
import {makeUnit,addEntity,createGame} from '../src/core/state.js';
import {loadRockArt,rockInfo,paintRock} from '../src/render/rock-art.js';
import {towPose,towLand,paintWaterContact,paintHoldCargo} from '../src/render/transport-detail.js';
import { canalStage, farmBlend } from '../src/render/sprites.js';

const FACTIONS = [{ color: '#2f6fd6', shape: 'square' }, { color: '#c8432b', shape: 'triangle' }];

describe('Legibilidade da cheia', () => {
  it('agrupa travessias e nunca marca tiles não explorados', () => {
    const m={w:4,h:2,terrain:new Uint8Array([0,TERRAIN.FORD,TERRAIN.FORD,0,0,0,0,TERRAIN.FORD])};
    const explored=new Uint8Array(8);explored[1]=1;
    assert.equal(knownFords(m,explored).length,1);
    assert.deepEqual(knownFords(m,explored)[0].tiles,[1]);
    explored[2]=1;assert.equal(knownFords(m,explored).length,1);
    assert.equal(knownFords(m,explored,true).length,2);
  });
  it('risco acompanha anúncio, cheia grande, ano seco e proteção por Diques', async () => {
    const g=await newGame();
    g.data={...g.data,scenarios:{...g.data.scenarios,[g.s.scenarioId]:{...g.data.scenarios[g.s.scenarioId],climate:['normal','wet','dry']}}};
    g.s.tick=4200;updateSeasons(g);assert.equal(floodRiskReach(g,1),1,'previsão não anunciada');
    g.s.tick=5040;updateSeasons(g);assert.equal(floodRiskReach(g,1),2);
    g.s.players[1].techs.dikes=true;assert.equal(floodRiskReach(g,1),-1);delete g.s.players[1].techs.dikes;
    g.s.tick=9240;updateSeasons(g);assert.equal(floodRiskReach(g,1),-1);
  });
  it('detalhes climáticos têm cache limitado e desenho não muda a simulação', async () => {
    const g=await newGame(),r=offscreenRenderer(640,360,1),env=new EnvironmentDetail();
    g.s.tick=3200;updateSeasons(g);const hash=stateHash(g);
    env.draw(r.ctx,r.cam,g,r.visibleRange(g.s.map),g.s.players[1],true);
    assert.equal(stateHash(g),hash);assert.atMost(env.stamps.size,4);
    assert.equal(env.stamp('dry',0),env.stamp('dry',0));
  });
  it('água permanece sobre o campo após blit em diferentes densidades e zooms', () => {
    for (const k of [1, 2]) for (const zoom of [.75, 1, 1.5]) {
      const canvas = document.createElement('canvas'); canvas.width = 1000; canvas.height = 800;
      const r = new Renderer(canvas, {}, {}); r.dpr = k;
      r.cam = { zoom, scale: k * zoom, toScreen: (x,y) => ({ x: 200 + (x-y)*32*zoom, y: 50+(x+y)*16*zoom }) };
      const b = { id: 1, type: 'farm', x: 2, y: 2, size: 2 }, center = r.cam.toScreen(3,3);
      r.blit('empty', buildingBox('farm',2), () => {}, {x:center.x*k,y:center.y*k},1,1,null);
      const transform = r.ctx.getTransform(); r.floodOverlay(b);
      assert.above(r.ctx.getImageData(center.x*k,center.y*k,1,1).data[3], 0, 'água no centro do campo');
      assert.equal(r.ctx.getImageData(center.x*k*2,center.y*k*2,1,1).data[3], 0, 'sem deslocamento duplicado');
      assert.equal(r.ctx.getTransform().e, transform.e, 'restaura a transformação do chamador');
    }
  });
  it('marcações de vau fechado respeitam exploração e não alteram a partida', async () => {
    const g = await newGame(), r = offscreenRenderer(640,360,1), m = g.s.map;
    const i = m.terrain.findIndex(t=>t===TERRAIN.FORD); assert.ok(i>=0);
    const x=i%m.w,y=Math.floor(i/m.w), me=g.s.players[1];
    r.cam.centerOn(x+.5,y+.5); m.flood=true;
    const R={x0:x,x1:x,y0:y,y1:y}; me.explored[i]=0;
    r.fordWarnings(g,R,me,{});
    assert.equal(r.ctx.getImageData(320,180,1,1).data[3],0);
    me.explored[i]=1; const hash=stateHash(g); r.fordWarnings(g,R,me,{});
    assert.above(r.ctx.getImageData(320,180,1,1).data[3],0);
    assert.equal(stateHash(g),hash);
  });
});

// Desenha a figura com uma moldura de `pad` pixels além da caixa e conta o que vazou para
// a moldura (lê só as quatro tiras da moldura; `full` lê também o miolo, para saber se a
// figura desenhou algo). Reutiliza um canvas por tamanho.
const scratch = new Map();
function paintPadded(S, box, paint, pad = 6, full = false) {
  const w = Math.ceil((box.x1 - box.x0) * S) + 2 + 2 * pad, h = Math.ceil((box.y1 - box.y0) * S) + 2 + 2 * pad;
  const id = w + 'x' + h;
  let c = scratch.get(id);
  if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; scratch.set(id, c); }
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  ctx.setTransform(S, 0, 0, S, Math.round(-box.x0 * S) + 1 + pad, Math.round(-box.y0 * S) + 1 + pad);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  paint(ctx);
  const count = (x, y, ww, hh) => { const d = ctx.getImageData(x, y, ww, hh).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
  const ring = count(0, 0, w, pad) + count(0, h - pad, w, pad) + count(0, pad, pad, h - 2 * pad) + count(w - pad, pad, pad, h - 2 * pad);
  const inside = full ? count(pad, pad, w - 2 * pad, h - 2 * pad) : 1;
  return { inside, ring, w, h };
}

// Todas as variações de figura que o jogo pode pedir: cada direção desenhada × cada
// quadro de cada animação × carga ou ferramenta, nas duas cores.
function variations(d) {
  const out = [];
  const frames = (anim) => Array.from({ length: FRAMES[anim] }, (_, frame) => ({ anim, frame }));
  for (const f of FACTIONS) {
    for (const dir of DRAWN_DIRS) {
      // trabalhador: parado, olhando, andando (de mãos vazias, com carga ou com ferramenta), trabalhando com cada ferramenta, caindo
      for (const anim of [...frames('idle'), ...frames('look'), ...frames('die')]) {
        const o = { ...f, bronze: false, dir, carry: null, tool: null, ...anim };
        out.push({ key: personKey('worker', o), box: personBox(anim.anim), paint: (c) => paintPerson(c, 'worker', o) });
      }
      for (const anim of frames('walk')) {
        for (const [carry, tool] of [[null, null], ['food', null], ['wood', null], ['clay', null], ...TOOLS.map((t) => [null, t])]) {
          const o = { ...f, bronze: false, dir, carry, tool, ...anim };
          out.push({ key: personKey('worker', o), box: personBox('walk'), paint: (c) => paintPerson(c, 'worker', o) });
        }
      }
      for (const anim of frames('work')) for (const tool of TOOLS) {
        const o = { ...f, bronze: false, dir, carry: null, tool, ...anim };
        out.push({ key: personKey('worker', o), box: personBox('work'), paint: (c) => paintPerson(c, 'worker', o) });
      }
      // lanceiro: parado, olhando, andando, atacando e caindo, com e sem bronze
      for (const bronze of [false, true]) for (const anim of [...frames('idle'), ...frames('look'), ...frames('walk'), ...frames('attack'), ...frames('die')]) {
        const o = { ...f, bronze, dir, carry: null, tool: null, ...anim };
        out.push({ key: personKey('spearman', o), box: personBox(anim.anim), paint: (c) => paintPerson(c, 'spearman', o) });
      }
      for (const bronze of [false, true]) for (const anim of [{ anim: 'idle', frame: 0 }, ...frames('walk')]) {
        const o = { ...f, bronze, dir, ...anim };
        out.push({ key: wagonKey(o), box: WAGON_BOX, paint: (c) => paintWagon(c, o) });
      }
    }
    for (const type of Object.keys(d.buildings)) {
      const size = d.buildings[type].size;
      for (const stage of [1, 2]) {
        for (const irrigated of type === 'farm' ? [false, true] : [false]) for (const tradeBlocked of type === 'quay' ? [false, true] : [false]) {
          for (const v of [{ complete: true, dmg: 0 }, { complete: true, dmg: 1 }, { complete: true, dmg: 2 }, { complete: false, progress: 0.2 }, { complete: false, progress: 0.6 }]) {
            const b = { type, size }, o = { ...f, stage, complete: v.complete, progress: v.progress || 1, dmg: v.dmg || 0, irrigated, tradeBlocked };
            out.push({ key: buildingKey(b, o), box: buildingBox(type, size), paint: (c) => paintBuilding(c, b, o) });
          }
        }
      }
    }
  }
  // ruínas não dependem da cor do dono, só da fase
  for (const type of Object.keys(d.buildings)) for (const stage of [1, 2]) {
    const size = d.buildings[type].size, o = { stage };
    out.push({ key: rubbleKey(type, size, o), box: buildingBox(type, size), paint: (c) => paintRubble(c, type, size, o) });
  }
  for (const type of ['tree', 'palm', 'clay']) for (const frac of [1, 0.3]) for (const variant of [0, 1, 2]) {
    const o = { frac, variant };
    out.push({ key: nodeKey({ type }, o), box: NODE_BOX[type], paint: (c) => paintNode(c, type, o) });
  }
  for (const dir of DRAWN_DIRS) for (const anim of Object.keys(ANIMAL_FRAMES)) for (let frame = 0; frame < ANIMAL_FRAMES[anim]; frame++) {
    const o = { dir, anim, frame };
    out.push({ key: animalKey('gazelle', o), box: ANIMAL_BOX.gazelle, paint: (c) => paintAnimal(c, 'gazelle', o) });
  }
  // barco: atracado (carga de sempre) e em viagem com cada carga, com e sem flâmula, retido ou não
  for (const tradeBlocked of [false, true]) for (const cargo of ['food', 'copper', 'wood', null]) for (const color of [null, '#2f6fd6']) {
    const o = { tradeBlocked, cargo, color };
    out.push({ key: boatKey(o), box: BOAT_BOX, paint: (c) => paintBoat(c, o) });
  }
  return out;
}

function offscreenRenderer(w, h, dpr) {
  const canvas = document.createElement('canvas');
  const R = new Renderer(canvas, { t: (k) => k }, { textScale: 1, renderScale: 'native' });
  R.density = () => dpr;
  canvas.width = w * dpr; canvas.height = h * dpr;
  R.dpr = dpr; R.cam.dpr = dpr; R.cam.w = w; R.cam.h = h;
  return R;
}

function view(pid, revealAll, running = false, dt = 0) {
  return { pid, selection: new Set(), placement: null, drag: null, prev: new Map(), alpha: 0, revealAll, marker: null, running, dt };
}

describe('Desenho', () => {
  it('cavalo segue terra conectada sem atravessar água nem saltar de margem',()=>{
    const m={w:20,h:20,terrain:new Uint8Array(400).fill(TERRAIN.PLAIN),occ:new Int32Array(400)};
    for(let y=0;y<20;y++)for(let x=7;x<=10;x++)m.terrain[y*20+x]=TERRAIN.WATER;
    let previous=null,seen=0;
    for(let i=0;i<180;i++){
      const c={x:8.5,y:3+i*.04},p=towPose(m,c,3,previous,.05);
      if(p){assert.ok(towLand(m,p.x,p.y));if(previous){assert.atMost(Math.hypot(p.x-previous.x,p.y-previous.y),.121);assert.equal(p.side,previous.side);}seen++;}
      previous=p;
    }
    assert.above(seen,150);
    const frozen=towPose(m,{x:8.5,y:11},3,previous,0);assert.equal(frozen.x,previous.x);assert.equal(frozen.y,previous.y);
  });
  it('virada de transporte avança uma direção e filtra oscilações rápidas',()=>{
    const r=Object.create(Renderer.prototype),an={dir:0};r.vt=0;assert.equal(r.transportDirection(an),0);
    an.dir=4;r.vt=10;assert.equal(r.transportDirection(an),0);
    r.vt=80;const first=r.transportDirection(an);assert.ok(first===7||first===1);
    r.vt=100;assert.equal(r.transportDirection(an),first);
    r.vt=170;assert.notEqual(r.transportDirection(an),first);
  });
  it('contato da água é discreto parado e responde à remada',()=>{
    const c=document.createElement('canvas');c.width=180;c.height=100;const x=c.getContext('2d');x.translate(90,50);
    paintWaterContact(x,{dir:1,moving:false});const a=c.toDataURL();x.clearRect(-90,-50,180,100);
    paintWaterContact(x,{dir:1,moving:true,rowing:true,phase:0,zoom:2});assert.notEqual(c.toDataURL(),a);
  });
  it('zoom em degraus: degrau mais próximo, limites e ponto da tela fixo', () => {
    assert.ok(ZOOM_LEVELS.includes(1), 'o zoom 1 é um degrau');
    for (let i = 1; i < ZOOM_LEVELS.length; i++) assert.above(ZOOM_LEVELS[i], ZOOM_LEVELS[i - 1]);
    assert.equal(nearestZoom(1.1), 1); assert.equal(nearestZoom(1.4), 1.25); assert.equal(nearestZoom(9), 4); assert.equal(nearestZoom(0), 0.5);
    const cam = new Camera();
    cam.w = 800; cam.h = 600; cam.dpr = 2;
    cam.centerOn(30, 30);
    const before = cam.toWorld(200, 150);
    cam.setZoom(1.6, 200, 150);
    const after = cam.toWorld(200, 150);
    assert.ok(Math.abs(before.x - after.x) < 1e-9 && Math.abs(before.y - after.y) < 1e-9, 'o ponto sob o cursor não se move ao dar zoom');
    assert.equal(cam.zoom, 1.6);
    let steps = 0;
    while (cam.zoomStep(1, 400, 300, false)) steps++;
    assert.equal(cam.zoom, ZOOM_LEVELS[ZOOM_LEVELS.length - 1]);
    assert.equal(steps, ZOOM_LEVELS.length - 1 - ZOOM_LEVELS.indexOf(1.6));
    while (cam.zoomStep(-1, 400, 300, false));
    assert.equal(cam.zoom, ZOOM_LEVELS[0]);
    assert.equal(cam.zoomStep(-1, 400, 300, false), false, 'no degrau mínimo não há para onde ir');
  });

  it('zoom animado: chega exatamente no degrau, com o ponto sob o cursor fixo; mover a câmera encerra a animação', () => {
    const cam = new Camera();
    cam.w = 800; cam.h = 600; cam.dpr = 2;
    cam.centerOn(30, 30);
    const before = cam.toWorld(500, 120);
    assert.ok(cam.zoomStep(1, 500, 120));
    assert.ok(cam.animating && cam.level === 1.25 && cam.zoom === 1, 'o degrau muda na hora; o zoom mostrado anima');
    cam.update(1000);
    cam.update(1090);
    assert.ok(cam.zoom > 1 && cam.zoom < 1.25, `no meio do caminho (${cam.zoom})`);
    let mid = cam.toWorld(500, 120);
    assert.ok(Math.abs(mid.x - before.x) < 1e-9 && Math.abs(mid.y - before.y) < 1e-9, 'ponto fixo durante a animação');
    assert.ok(Math.abs(cam.display - cam.zoom / 1.25) < 1e-12, 'ampliação das imagens do degrau = zoom/degrau');
    cam.update(1400);
    assert.ok(!cam.animating && cam.zoom === 1.25 && cam.display === 1, 'termina exatamente no degrau');
    mid = cam.toWorld(500, 120);
    assert.ok(Math.abs(mid.x - before.x) < 1e-9 && Math.abs(mid.y - before.y) < 1e-9, 'ponto fixo no fim');
    cam.zoomStep(-1, 100, 100);
    assert.ok(cam.animating);
    cam.settle();
    assert.ok(!cam.animating && cam.zoom === 1, 'settle leva ao fim na hora');
    assert.equal(cam.zoomStep(1, 0, 0, false), true);
    assert.ok(!cam.animating && cam.zoom === 1.25, 'sem animação quando pedido');
  });

  it('câmera alinhada à grade de pixels físicos (cópias 1:1)', () => {
    const cam = new Camera();
    cam.w = 734; cam.h = 660; cam.dpr = 2.5;
    cam.setZoom(1.25);
    cam.centerOn(56.37, 61.91);
    cam.snap();
    const q = cam.scale;
    assert.ok(Math.abs(cam.x * q - Math.round(cam.x * q)) < 1e-6 && Math.abs(cam.y * q - Math.round(cam.y * q)) < 1e-6, 'posição em pixels físicos inteiros');
    assert.equal(q, 3.125);
  });

  it('terreno: o mesmo tile pintado em dois pedaços vizinhos dá os mesmos pixels (sem emenda), com as transições entre chãos', async () => {
    await loadLandscapeArt();
    const g = await newGame();
    const info = analyse(g.s.map);
    const S = 2, W = 400, H = 200, y0 = 900, M = 48;
    const paint = (x0) => {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      ctx.setTransform(S, 0, 0, S, -x0 * S, -y0 * S);
      paintArea(ctx, g.s.map, info, x0 - M, y0 - M, x0 + W / S + M, y0 + H / S + M);
      return ctx.getImageData(0, 0, W, H).data;
    };
    const A = paint(-300), B = paint(-250);          // B começa 50 px isométricos (100 físicos) à direita
    let diff = 0, filled = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W - 100; x++) {
      const i = (y * W + x + 100) * 4, j = (y * W + x) * 4;
      if (A[i + 3]) filled++;
      if (A[i] !== B[j] || A[i + 1] !== B[j + 1] || A[i + 2] !== B[j + 2] || A[i + 3] !== B[j + 3]) diff++;
    }
    assert.above(filled, 1000, 'a área tem terreno');
    // uma emenda seria uma linha de centenas de pixels; tolera o ruído de rasterização
    assert.atMost(diff, 24, `${diff} pixels diferentes entre os dois pedaços`);
    assert.ok(rnd(3, 4, 1) === rnd(3, 4, 1) && rnd(3, 4, 1) !== rnd(4, 3, 1), 'ruído determinista por posição');
  });

  it('terreno: na cheia o vau vira água para as margens e o desenho, e volta depois', async () => {
    const g = await newGame();
    const m = g.s.map;
    let i = -1;
    for (let k = 0; k < m.w * m.h && i < 0; k++) {
      if (k % m.w < m.w - 1 && m.terrain[k] === TERRAIN.PLAIN && m.terrain[k + 1] === TERRAIN.FORD) i = k;
    }
    assert.ok(i >= 0, 'há terra a oeste de um vau');
    const dry = analyse(m);
    assert.equal(dry[i] & 2, 0, 'sem cheia, o vau não faz margem');
    assert.equal(dry[i + 1] & 48, 0, 'sem cheia, o vau não é água rasa nem funda');
    m.flood = true;
    const wet = analyse(m);
    assert.equal(wet[i] & 2, 2, 'na cheia o vau é água: a terra ao lado ganha margem');
    assert.ok(wet[i + 1] & 48, 'na cheia o vau é água rasa ou funda');
    const x = i % m.w, y = Math.floor(i / m.w), p = iso(x, y);
    const c = document.createElement('canvas');
    c.width = 240; c.height = 120;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, -p.x + 120, -p.y + 60);
    paintArea(ctx, m, wet, p.x - 120, p.y - 60, p.x + 120, p.y + 60);
    const px = ctx.getImageData(0, 0, 240, 120).data;
    let filled = 0;
    for (let k = 3; k < px.length; k += 4) if (px[k]) filled++;
    assert.above(filled, 1000, 'o pedaço com a cheia foi pintado');
    m.flood = false;
  });

  it('terreno: pedaços na escala exata da tela, copiados em posições inteiras', async () => {
    const g = await newGame();
    const t = new Terrain();
    t.setMap(g.s.map);
    const cam = new Camera();
    cam.w = 640; cam.h = 360; cam.dpr = 2;
    cam.setZoom(1.25);
    cam.centerOn(36, 36); cam.snap();
    const canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const calls = [];
    const real = ctx.drawImage.bind(ctx);
    ctx.drawImage = (img, dx, dy, ...rest) => { calls.push([img.width, img.height, dx, dy, rest.length]); real(img, dx, dy, ...rest); };
    let frames = 0;
    while (t.draw(ctx, cam) && frames < 20) frames++;
    assert.ok(frames < 20, 'todos os pedaços visíveis ficam prontos em poucos quadros');
    assert.above(t.chunks.size, 0);
    for (const [w, h, dx, dy, extra] of calls.slice(-t.chunks.size)) {
      assert.ok((w === CHUNK_PX && h === CHUNK_PX / 2) || (w === canvas.width && h === canvas.height), 'pedaço ou composição na resolução nativa');
      assert.equal(extra, 0, 'cópia sem redimensionar');
      assert.equal(dx, Math.round(dx)); assert.equal(dy, Math.round(dy));
    }
    const d = ctx.getImageData(640, 360, 1, 1).data;
    assert.ok(d[3] === 255, 'o centro da tela tem terreno');
    const bytesBefore = t.bytes;
    cam.setZoom(2.5); cam.snap();
    while (t.draw(ctx, cam));
    assert.above(t.bytes, 0);
    assert.atMost(t.bytes + t.frameBytes, 64 * 1024 * 1024, 'pedaços e composição dentro do orçamento');
    assert.notEqual(t.bytes, bytesBefore);
  });

  it('direções: deslocamento → uma das 8 direções; 5 desenhadas, 3 espelhadas; a projeção espelha exatamente', () => {
    // E, SE, S, SO, O, NO, N, NE no mundo (x cresce para baixo e à direita, y para baixo e à esquerda)
    const expect = [[1, -1, 0], [1, 0, 1], [1, 1, 2], [0, 1, 3], [-1, 1, 4], [-1, 0, 5], [-1, -1, 6], [0, -1, 7]];
    for (const [dx, dy, d] of expect) assert.equal(dirFromDelta(dx, dy), d, `(${dx}, ${dy})`);
    assert.equal(dirFromDelta(0.3, 0.29), 2, 'quase S');
    for (let d = 0; d < 8; d++) {
      const dd = drawnDir(d);
      assert.ok(DRAWN_DIRS.includes(dd.d), `direção ${d} desenha ${dd.d}`);
      assert.equal(dd.face, d <= 2 || d >= 6 ? 1 : -1);
    }
    assert.equal(drawnDir(3).d, 1); assert.equal(drawnDir(4).d, 0); assert.equal(drawnDir(5).d, 7);
    // um ponto do esqueleto na direção espelhada tem x oposto e y igual
    for (const [d, md] of [[1, 3], [0, 4], [7, 5]]) {
      const P = projector(d * Math.PI / 4), Q = projector(md * Math.PI / 4);
      for (const [f, r, u] of [[5, 2, 10], [-3, 7, 0], [0, -6, 23]]) {
        const a = P(f, r, u), b = Q(f, -r, u);
        assert.ok(Math.abs(a.x + b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9, `espelho ${d}↔${md}`);
      }
    }
    // de frente (S) a cabeça fica acima dos pés e à mesma x; de perfil (E) a frente aponta à direita
    const PS = projector(2 * Math.PI / 4), PE = projector(0);
    assert.ok(Math.abs(PS(0, 0, 30).x) < 1e-9 && PS(0, 0, 30).y < PS(0, 0, 0).y);
    assert.above(PE(5, 0, 0).x, PE(0, 0, 0).x);
    assert.above(PS(5, 0, 0).d, PS(-5, 0, 0).d, 'o que está à frente, de frente para a câmera, fica mais perto');
  });

  it('figuras: cada variação (direção × quadro × carga/ferramenta) desenha dentro da sua caixa; pontos animados dentro da caixa', async () => {
    const d = await data();
    const vars = variations(d);
    assert.above(vars.length, 2000);
    for (const type of Object.keys(d.buildings)) {
      const an = buildingAnchors(type, d.buildings[type].size), box = buildingBox(type, d.buildings[type].size);
      for (const a of [an.flag, an.smoke, an.brazier, an.boat, ...(an.fire || [])].filter(Boolean)) assert.ok(a.x > box.x0 && a.x < box.x1 && a.y > box.y0 && a.y < box.y1, `${type}: ponto animado dentro da caixa`);
    }
    const keys = new Set(vars.map((v) => v.key));
    assert.equal(keys.size, vars.length, 'cada variação tem chave própria');
    const bad = [];
    // todas a 2,5× (a escala comum); uma amostra a 1× e a 5×; o miolo é lido numa amostra
    const t0 = performance.now();
    vars.forEach((v, i) => {
      for (const S of i % 5 === 0 ? [1, 2.5] : i % 17 === 0 ? [2.5, 5] : [2.5]) {
        const r = paintPadded(S, v.box, v.paint, 6, i % 7 === 0);
        if (!r.inside) bad.push(`${v.key} @${S}: vazia`);
        else if (r.ring) bad.push(`${v.key} @${S}: ${r.ring} px fora da caixa`);
      }
    });
    assert.equal(bad.length, 0, bad.slice(0, 12).join('\n'));
    assert.atMost(performance.now() - t0, 60000, 'desenhar todas as variações leva menos de 60 s');   // 45 s até a arte da expansão (2026-11-08), que copia atlases grandes: medido de 46 a 52 s nesta máquina, sozinho
  });

  it('cache de figuras: reutiliza por chave e escala, espelha sem redesenhar, limita desenhos novos por quadro, respeita o orçamento', () => {
    const sp = new Sprites();
    const canvas = document.createElement('canvas');
    canvas.width = 400; canvas.height = 300;
    const ctx = canvas.getContext('2d');
    const o = { ...FACTIONS[0], bronze: false, dir: 2, anim: 'idle', frame: 0, carry: null, tool: null };
    const key = personKey('worker', o), paint = (c) => paintPerson(c, 'worker', o);
    sp.draw(ctx, key, 2, personBox('idle'), paint, 100, 200);
    sp.draw(ctx, key, 2, personBox('idle'), paint, 160, 200, -1);
    sp.draw(ctx, key, 2, personBox('idle'), paint, 220, 200, 1, 0.5);
    assert.equal(sp.renders, 1, 'mesma chave e escala: um único desenho');
    sp.draw(ctx, key, 2.5, personBox('idle'), paint, 300, 200);
    assert.equal(sp.renders, 2, 'outra escala: outro desenho');
    const px = ctx.getImageData(100, 170, 1, 1).data, mirrored = ctx.getImageData(160, 170, 1, 1).data;
    assert.ok(px[3] > 0 && mirrored[3] > 0, 'figura e figura espelhada aparecem');
    assert.equal(ctx.getImageData(0, 0, 1, 1).data[3], 0, 'nada fora das figuras');
    sp.frameRenders = 0; sp.maxPerFrame = 2;
    const o2 = { ...o, frame: 1 }, o3 = { ...o, anim: 'look', frame: 1 }, o4 = { ...o, anim: 'look', frame: 2 };
    assert.ok(sp.draw(ctx, personKey('worker', o2), 2, personBox('idle'), (c) => paintPerson(c, 'worker', o2), 100, 200));
    assert.ok(sp.draw(ctx, personKey('worker', o3), 2, personBox('look'), (c) => paintPerson(c, 'worker', o3), 100, 200));
    assert.equal(sp.draw(ctx, personKey('worker', o4), 2, personBox('look'), (c) => paintPerson(c, 'worker', o4), 100, 200), false, 'acima do limite do quadro: não desenha');
    assert.ok(sp.draw(ctx, key, 2, personBox('idle'), paint, 100, 200), 'mas copia o que já está guardado');
    sp.maxPerFrame = Infinity;
    const big = { x0: -300, y0: -300, x1: 300, y1: 300 };
    for (let i = 0; i < 200; i++) sp.draw(ctx, 'teste:' + i, 2, big, (c) => { c.fillStyle = '#f00'; c.fillRect(-10, -10, 20, 20); }, 50, 50);
    assert.atMost(sp.bytes, 160 * 1024 * 1024, 'memória de figuras dentro do orçamento');
    assert.ok(sp.cache.size < 200 && sp.cache.size > 0, 'as mais antigas saem');
  });

  it('unidade: vira para onde anda e para o alvo; ferramenta pela ordem; a ferramenta bate e solta lascas ou poeira', async () => {
    const g = await newGame();
    g.s.players[1].explored.fill(1);
    const R = offscreenRenderer(640, 360, 1);
    const w = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.type === 'worker' && e.owner === 1);
    const tree = [...g.s.entities.values()].find((e) => e.kind === 'node' && e.type === 'tree');
    R.cam.centerOn(w.x, w.y);
    const vw = (running, dt) => ({ ...view(1, true, running, dt), prev: new Map() });
    R.draw(g, vw(false, 0));
    let an = R.anim.get(w.id);
    assert.ok(an && an.dir === 2, 'parada, de frente para a câmera');
    // anda para NE no mundo (x e y diminuem ⇒ sobe na tela)
    w.x -= 0.2; w.y -= 0.2; R.draw(g, vw(true, 0.1));
    an = R.anim.get(w.id);
    assert.equal(an.dir, 6, 'direção N depois de andar para o fundo');
    assert.equal(R.toolFor({ type: 'worker', order: { type: 'gather', res: 'wood' } }, tree), 'axe');
    assert.equal(R.toolFor({ type: 'worker', order: { type: 'gather', res: 'clay' } }, null), 'pick');
    assert.equal(R.toolFor({ type: 'worker', order: { type: 'gather', res: 'food' } }, { kind: 'building' }), 'sickle');
    assert.equal(R.toolFor({ type: 'worker', order: { type: 'gather', res: 'food' } }, { kind: 'node' }), 'harvest');
    assert.equal(R.toolFor({ type: 'worker', order: { type: 'build' } }, null), 'mallet');
    assert.equal(R.toolFor({ type: 'spearman', order: { type: 'attack' } }, null), null);
    // cortando a árvore: vira para ela e, no quadro da batida, solta lascas
    w.order = { type: 'gather', target: tree.id, res: 'wood' };
    w.x = tree.x + 1.5; w.y = tree.y + 0.5;
    w.workT = g.s.tick;
    R.draw(g, vw(true, 0.1));
    an = R.anim.get(w.id);
    assert.equal(an.dir, dirFromDelta(tree.x + 0.5 - w.x, tree.y + 0.5 - w.y), 'de frente para a árvore');
    for (let i = 0; i < 8 && !R.effects.some((f) => f.type === 'chips'); i++) R.draw(g, vw(true, 0.11));
    assert.ok(R.effects.some((f) => f.type === 'chips'), 'lascas de madeira ao bater com o machado');
    assert.ok([...R.sprites.cache.keys()].some((k) => k.includes(':k' + STRIKE.axe + '::axe@')), 'quadro da batida do machado guardado');
    // pausada, nada anda: o relógio visual e o quadro não mudam
    const vt = R.vt;
    R.draw(g, vw(false, 0.1));
    assert.equal(R.vt, vt, 'pausa congela o relógio visual');
  });

  it('queda em quadros com a direção da unidade; ruína da construção fica no chão e esmaece; só apresentação', async () => {
    const g = await newGame();
    const R = offscreenRenderer(640, 360, 1);
    const sp = [...g.s.entities.values()].find((e) => e.kind === 'unit' && e.owner === 1);
    const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1);
    R.cam.centerOn(sp.x, sp.y);
    R.draw(g, view(1, true));
    R.anim.get(sp.id).dir = 5;
    R.addEffect('corpse', sp.x, sp.y, { unitType: sp.type, owner: 1, face: 1, id: sp.id });
    const corpse = R.effects.find((f) => f.type === 'corpse');
    assert.equal(corpse.dir, 5, 'a figura cai virada como estava');
    R.addEffect('ruin', home.x + 1.5, home.y + 1.5, { building: 'house', owner: 1 });
    const hash0 = stateHash(g);
    for (let i = 0; i < 12; i++) R.draw(g, view(1, true, true, 0.1));
    assert.ok([...R.sprites.cache.keys()].some((k) => k.includes(':d5:') || k.includes(':d4:')), 'quadros finais da queda desenhados');
    for (let i = 0; i < 8; i++) R.draw(g, view(1, true, true, 0.1));
    assert.ok([...R.sprites.cache.keys()].some((k) => k.startsWith('r:house:')), 'ruína desenhada depois do desabamento');
    assert.ok(R.effects.some((f) => f.type === 'ruin'), 'a ruína continua');
    R.vt += RUBBLE_MS + 1;
    R.draw(g, view(1, true));
    assert.ok(!R.effects.some((f) => f.type === 'ruin' || f.type === 'corpse'), 'ruína e corpo somem ao fim do prazo');
    assert.ok(CORPSE_MS > 5000, 'a figura caída fica alguns segundos');
    assert.equal(stateHash(g), hash0, 'nada disso altera a partida');
  });

  it('gazelas: rebanhos na estepe, membros em chão passável, fogem de unidades, e a partida não muda', async () => {
    const g = await newGame();
    const m = g.s.map;
    const R = offscreenRenderer(640, 360, 1);
    const herds = R.spawnFauna(m);
    assert.above(herds.length, 0, 'há rebanhos');
    assert.atMost(herds.length, 5);
    for (const h of herds) {
      const i = Math.floor(h.y) * m.w + Math.floor(h.x);
      assert.equal(m.terrain[i], 4, 'rebanho nasce na estepe');
      assert.ok(h.members.length >= 3 && h.members.length <= 5);
    }
    const h = herds[0];
    R.cam.centerOn(h.x, h.y);
    const hash0 = stateHash(g);
    const list = [];
    R.updateFauna(g, R.visibleRange(m), g.s.players[1], view(1, true, true, 0.1), list);
    assert.above(list.filter((it) => it.fauna).length, 0, 'gazelas entram na lista de desenho');
    // uma unidade perto faz o rebanho fugir, para longe dela
    const u = [...g.s.entities.values()].find((e) => e.kind === 'unit');
    const ux = u.x, uy = u.y;
    u.x = h.x + 1.5; u.y = h.y;
    for (let i = 0; i < 3; i++) R.draw(g, view(1, true, true, 0.1));
    assert.equal(h.state, 'flee');
    assert.ok(h.vx < 0, 'foge para o lado oposto da unidade');
    u.x = ux; u.y = uy;
    for (let i = 0; i < 30; i++) R.draw(g, view(1, true, true, 0.1));
    assert.ok(!m.occ[Math.floor(h.y) * m.w + Math.floor(h.x)], 'não entra em construção');
    assert.equal(stateHash(g), hash0, 'a simulação não vê as gazelas');
  });

  it('quadro completo do cenário histórico em resolução 2,5× e 1×, com e sem neblina, com toda construção danificada', async () => {
    const d = await data();
    const g = await newGame();
    g.s.players[1].explored.fill(1);
    // toda construção (fazendas incluídas) a 20% da vida: rachaduras, fogo e fumaça em todos os tipos
    for (const e of g.s.entities.values()) if (e.kind === 'building') e.hp = Math.round(d.buildings[e.type].hp * 0.2);
    for (const dpr of [2.5, 1]) {
      const R = offscreenRenderer(960, 540, dpr);
      R.cam.centerOn(56.5, 56.5);
      const times = [];
      let pendingFrames = 0;
      for (let i = 0; i < 8; i++) {
        const t0 = performance.now();
        R.draw(g, view(1, i < 4));
        times.push(performance.now() - t0);
        if (R.terrainPending) pendingFrames++;
      }
      assert.ok(!R.terrainPending, 'terreno completo ao fim de 8 quadros');
      assert.atMost(pendingFrames, 6);
      const ctx = R.canvas.getContext('2d');
      const mid = ctx.getImageData(Math.round(480 * dpr), Math.round(270 * dpr), 1, 1).data;
      assert.ok(mid[3] === 255 && (mid[0] + mid[1] + mid[2]) > 60, `centro desenhado (${[...mid]})`);
      assert.above(R.sprites.cache.size, 1, 'figuras guardadas (templo e trabalhadores, ao menos)');
      assert.atMost(Math.max(...times.slice(4)), 250, `quadro lento: ${times.map((t) => t.toFixed(1)).join(' ')} ms`);
    }
    assert.ok(Object.keys(d.buildings).length > 0);
  });

  it('copas ficam transparentes somente quando encobrem uma unidade visível', () => {
    const r = Object.create(Renderer.prototype), tree = {type:'tree',x:0,y:0};
    r.prepareCanopyOcclusion([{e:{kind:'unit'},c:{x:.25,y:.25}}]);
    assert.equal(r.canopyObscures(tree),true);
    assert.equal(r.canopyObscures({...tree,type:'clay'}),false);
    r.prepareCanopyOcclusion([{e:{kind:'unit'},c:{x:1,y:1}}]);
    assert.equal(r.canopyObscures(tree),false);
    r.prepareCanopyOcclusion([{e:{kind:'unit'},c:{x:.25,y:.25},remembered:true}]);
    assert.equal(r.canopyObscures(tree),false);
    r.prepareCanopyOcclusion([]);
    assert.equal(r.canopyObscures(tree),false);
  });

  it('penedos têm dezesseis recortes transparentes e desenho determinista',async()=>{
    assert.ok(await loadRockArt());const info=rockInfo();assert.equal(info.cells.length,16);
    const c=document.createElement('canvas');c.width=180;c.height=100;const x=c.getContext('2d');
    for(let i=0;i<16;i++){
      assert.ok(info.cells[i].coverage<.85,'fundo opaco '+i);
      x.clearRect(0,0,180,100);x.save();x.translate(90,70);assert.ok(paintRock(x,i,93,44));x.restore();
      const a=c.toDataURL();x.clearRect(0,0,180,100);x.save();x.translate(90,70);paintRock(x,i,93,44);x.restore();assert.equal(c.toDataURL(),a);
    }
  });

  it('relevo pintado preserva passos e estado da partida em diferentes escalas',async()=>{
    const g=createGame(await data(),'free_four',{seed:11,relief:'hills'}),hash=stateHash(g),r=offscreenRenderer(640,360,1);
    await loadRockArt();const p=g.s.map.passes[0];
    for(const z of [1,2,4]){r.cam.setZoom(z);r.cam.centerOn(p.x,p.y);r.draw(g,view(1,true));}
    assert.equal(stateHash(g),hash);
    for(const p of g.s.map.passes)assert.notEqual(g.s.map.terrain[p.y*g.s.map.w+p.x],TERRAIN.ROCK);
  });

  it('paisagem nova preserva recursos, passos e estado do mapa em anel',async()=>{
    const g=createGame(await data(),'free_10',{seed:11,relief:'hills'}),hash=stateHash(g),r=offscreenRenderer(640,360,1);
    await loadLandscapeArt();await loadRockArt();
    for(const [x,y] of [[g.s.map.w/2,g.s.map.h/2],[g.s.map.w/2,3],[g.s.map.starts[0].x,g.s.map.starts[0].y]]){
      r.cam.setZoom(1.5);r.cam.centerOn(x,y);r.draw(g,view(1,true));
    }
    assert.equal(stateHash(g),hash);
  });
  it('torre e barco antigo usam vida de unidade ao desenhar danos', async () => {
    const g=await newGame(),r=offscreenRenderer(640,360,1);
    const home=[...g.s.entities.values()].find(e=>e.kind==='unit'&&e.owner===1);
    for(const type of ['siegeTower','boat']){
      const u=makeUnit(g,type,1,home.x+1,home.y+1);addEntity(g,u);
      if(type==='boat')u.trade={state:'out',cargo:{food:20}};
      r.cam.centerOn(u.x,u.y);
      for(const frac of [1,.3]){u.hp=g.data.units[type].hp*frac;r.draw(g,view(1,true));}
      assert.ok(r.sprites.cache.size>0);
    }
  });

  it('estela é desenhada entre unidades atrás e à frente, sem alterar a partida', async () => {
    const g=await newGame(),r=offscreenRenderer(640,360,1);
    g.s.diplomacy={...g.s.diplomacy,treaty:{owner:1}};
    const spot=r.steleSpot(g),units=[...g.s.entities.values()].filter(e=>e.kind==='unit').slice(0,2);
    units[0].x=spot.x+.25;units[0].y=spot.y+.25;
    units[1].x=spot.x+.75;units[1].y=spot.y+.75;
    r.cam.centerOn(spot.x+.5,spot.y+.5);
    const order=[],draw=r.drawEntity.bind(r),hash=stateHash(g);
    r.drawEntity=(game,it,v)=>{order.push(it.stele?'stele':it.e?.id);draw(game,it,v)};
    r.draw(g,view(1,true));
    assert.ok(order.indexOf(units[0].id)<order.indexOf('stele'));
    assert.ok(order.indexOf('stele')<order.indexOf(units[1].id));
    assert.equal(stateHash(g),hash);
  });
  it('impacto do machado coincide com a pose de contato e queda não reinicia', () => {
    assert.equal(actionColumn({anim:'work',tool:'axe',frame:STRIKE.axe}),3);
    assert.equal(actionColumn({anim:'work',tool:'mallet',frame:STRIKE.mallet}),2);
    assert.equal(actionColumn({anim:'work',tool:'pick',frame:STRIKE.pick}),2);
    assert.equal(actionColumn({anim:'die',frame:100}),3);
  });
  it('cache do canal troca precisamente nos limites de cada etapa', () => {
    const b={type:'canal',size:1},o={complete:false,progress:.33};
    assert.equal(canalStage(.33),1);assert.equal(canalStage(.34),2);assert.equal(canalStage(.72),3);
    assert.notEqual(buildingKey(b,o),buildingKey(b,{...o,progress:.34}));
    assert.notEqual(buildingKey(b,{...o,progress:.71}),buildingKey(b,{...o,progress:.72}));
    assert.equal(buildingKey(b,{...o,progress:.4}),buildingKey(b,{...o,progress:.6}));
  });
  it('salinização tem estados intermediários e limita valores fora do intervalo', () => {
    assert.deepEqual(farmBlend(.25),['farm','farm-salt-medium',.5]);
    assert.deepEqual(farmBlend(.75),['farm-salt-medium','farm-salt-high',.5]);
    assert.equal(farmBlend(-1)[2],0);assert.equal(farmBlend(2)[2],1);
  });
  it('transparência da copa muda gradualmente e respeita a pausa', () => {
    const r=Object.create(Renderer.prototype),e={id:1,type:'tree'};let hidden=false;
    r.canopyObscures=()=>hidden;r.vt=0;assert.equal(r.canopyOpacity(e),1);
    hidden=true;r.vt=16;const faded=r.canopyOpacity(e);
    assert.ok(faded>.38 && faded<1);assert.equal(r.canopyOpacity(e),faded);
    r.vt=176;assert.equal(r.canopyOpacity(e),.38);
    hidden=false;r.vt=192;assert.ok(r.canopyOpacity(e)>.38);
  });
  it('minimapa na resolução física da tela e coordenadas lógicas', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 220; canvas.height = 130;
    const m = new Minimap(canvas);
    m.resize(2.5);
    assert.equal(canvas.width, 550); assert.equal(canvas.height, 325);
    assert.equal(m.w, 220); assert.equal(m.h, 130);
    m.layout({ w: 72, h: 72 });
    const p = m.toMini(36, 36), back = m.toWorld(p.x, p.y);
    assert.ok(Math.abs(back.x - 36) < 1e-9 && Math.abs(back.y - 36) < 1e-9);
    assert.ok(p.x > 100 && p.x < 120 && p.y > 50 && p.y < 80, 'centro do mapa no meio do minimapa (coordenadas lógicas)');
  });
});



 describe('Composição do terreno',()=>{
 it('reutiliza pixels idênticos e atualiza câmera, mapa e trilhos pendentes',async()=>{
 const g=await newGame(),t=new Terrain(),cam=new Camera();t.setMap(g.s.map);
 cam.w=640;cam.h=360;cam.centerOn(36,36);cam.snap();
 const c=document.createElement('canvas');c.width=640;c.height=360;const ctx=c.getContext('2d');
 const settle=()=>{let n=0;while(t.draw(ctx,cam)&&++n<30);assert.ok(n<30);};settle();
 const pixels=()=>ctx.getImageData(0,0,c.width,c.height).data;
 const before=pixels(),builds=t.frameBuilds;ctx.clearRect(0,0,640,360);t.draw(ctx,cam);
 assert.equal(t.frameBuilds,builds);const cached=pixels();assert.ok(before.every((v,i)=>v===cached[i]),'pixels preservados');
 const saved=t.frameCache;t.frameKey=null;cam.anim={};ctx.clearRect(0,0,640,360);t.draw(ctx,cam);cam.anim=null;const uncached=pixels();assert.ok(before.every((v,i)=>v===uncached[i]),'mesma imagem sem composição');
 cam.x+=4;settle();assert.above(t.frameBuilds,builds);
 t.frameKey=null;for(const key of t.chunks.keys())t.stale.add(key);
 assert.equal(t.draw(ctx,cam,0),true,'não congela pedaços antigos');assert.equal(t.frameKey,null);settle();
 g.s.map.version=(g.s.map.version||0)+1;t.setMap(g.s.map);assert.equal(t.frameKey,null);settle();
 assert.atMost(t.bytes+t.frameBytes,64*1024*1024);
 });
 it('4K reserva espaço para todos os pedaços visíveis',async()=>{
 const g=await newGame(),t=new Terrain(),cam=new Camera();t.setMap(g.s.map);
 cam.w=3840;cam.h=2160;cam.centerOn(36,36);
 const c=document.createElement('canvas');c.width=3840;c.height=2160;
 t.draw(c.getContext('2d'),cam,0);assert.equal(t.frameBytes,0);
 assert.atMost(t.bytes+t.frameBytes,64*1024*1024);
 });
 });

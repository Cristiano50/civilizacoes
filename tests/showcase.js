// Mostruário visual (rodar com o jogo aberto, no console do navegador):
//   const s = await import('/tests/showcase.js'); s.showcase(window.__app)
// Começa uma partida com o mapa revelado (correndo; { paused: true } para parar) e coloca
// perto do templo de Lagash todas as construções (prontas e em obra, nas duas fases e nas
// duas cores) e unidades em cada estado (parada, andando, trabalhando, carregando,
// atacando, com bronze), para conferir a arte e as animações de uma vez: marcha, carro,
// coleta com enxada, ataque que termina em queda, água, vento, bandeiras, fumaça.
//   s.peek(app, x, y, w, h)  mostra no canto da tela um recorte (x, y, w, h em px de
//                            tela) do quadro atual em pixels físicos, sem ampliação
//                            posterior — é o que a tela realmente recebe; um sexto
//                            argumento (mag) amplia o recorte para ver cada pixel;
//   s.unpeek()               remove o recorte.

import { addEntity, makeUnit, makeBuilding } from '../src/core/state.js';
import { enqueue, step } from '../src/core/sim.js';
import { TERRAIN } from '../src/core/constants.js';

const BUILDINGS = ['house', 'granary', 'storehouse', 'tablethouse', 'barracks', 'farm', 'quay', 'monument'];

export function showcase(app, { seed = 2450, paused = false } = {}) {
  app.menu.hide();
  app.settings.pauseOnEvents = false;        // o evento de abertura da campanha não interrompe a vitrine
  app.startNew('lagash_umma', { seed });
  const g = app.g, m = g.s.map;
  for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = 'none';
  g.s.players[2].stage = 2;                 // Umma na fase consolidada: reboco e faixas
  g.s.players[2].techs.bronze = true;
  const home = [...g.s.entities.values()].find((e) => e.kind === 'building' && e.type === 'center' && e.owner === 1);
  const free = (x, y, s) => {
    for (let yy = y - 1; yy < y + s + 1; yy++) for (let xx = x - 1; xx < x + s + 1; xx++) {
      if (xx < 0 || yy < 0 || xx >= m.w || yy >= m.h) return false;
      const i = yy * m.w + xx;
      if ((m.terrain[i] !== TERRAIN.PLAIN && m.terrain[i] !== TERRAIN.STEPPE) || m.occ[i]) return false;
    }
    return true;
  };
  // posições em anéis à volta do templo, varridas em ordem
  const spots = [];
  for (let r = 4; r <= 16; r++) for (let x = home.x - r; x <= home.x + r + 1; x++) for (const y of [home.y - r, home.y + r + 1]) spots.push([x, y]);
  let k = 0;
  const place = (type, owner, complete = true, progress = 1) => {
    const s = g.data.buildings[type].size;
    while (k < spots.length && !free(spots[k][0], spots[k][1], s)) k++;
    if (k >= spots.length) return null;
    const [x, y] = spots[k++];
    const b = addEntity(g, makeBuilding(g, type, owner, x, y, complete));
    if (!complete) { b.progress = g.data.buildings[type].buildTime * progress; }
    if (!g.data.buildings[type].walkable) for (let yy = y; yy < y + s; yy++) for (let xx = x; xx < x + s; xx++) m.occ[yy * m.w + xx] = b.id;
    return b;
  };
  const placed = [];
  // os monumentos ficam quase prontos: um monumento pronto venceria a partida em 2 minutos
  for (const owner of [1, 2]) for (const t of BUILDINGS) placed.push(t === 'monument' ? place(t, owner, false, 0.97) : place(t, owner));
  placed.push(place('house', 1, false, 0.5), place('barracks', 2, false, 0.3));
  g.s.players[1].techs.irrigation = true;    // fazendas de Lagash irrigadas, de Umma não
  // unidades em cada estado, numa fileira abaixo do templo
  const row = (owner, y0) => {
    const x0 = home.x - 2;
    const u = (type, dx, dy = 0) => addEntity(g, makeUnit(g, type, owner, x0 + dx, y0 + dy));
    const idle = u('worker', 0);
    const food = u('worker', 1); food.carry = { res: 'food', amt: 5 };
    const wood = u('worker', 2); wood.carry = { res: 'wood', amt: 5 };
    const clay = u('worker', 3); clay.carry = { res: 'clay', amt: 5 };
    const work = u('worker', 4); work.workT = g.s.tick; work.face = -1;
    const sp = u('spearman', 5);
    const atk = u('spearman', 6); atk.atkT = g.s.tick; atk.face = -1;
    const wg = u('wagon', 7.5);
    return { idle, food, wood, clay, work, sp, atk, wg };
  };
  const r1 = row(1, home.y + 5.5), r2 = row(2, home.y + 7.5);
  // em movimento: marcha, carro, coleta numa árvore (machado e lascas) e um ataque que
  // termina em queda; um passo de simulação calcula os caminhos
  const nearest = (pred) => [...g.s.entities.values()].filter(pred)
    .sort((p, q) => Math.hypot(p.x - home.x, p.y - home.y) - Math.hypot(q.x - home.x, q.y - home.y))[0];
  const tree = nearest((e) => e.kind === 'node' && e.type === 'tree');
  const clay = nearest((e) => e.kind === 'node' && e.type === 'clay');
  const palm = nearest((e) => e.kind === 'node' && e.type === 'palm');
  enqueue(g, { type: 'move', player: 1, unitIds: [r1.sp.id, r1.wg.id], x: home.x + 10, y: home.y + 5.5 });
  enqueue(g, { type: 'move', player: 2, unitIds: [r2.wg.id], x: home.x - 9, y: home.y + 7.5 });
  if (tree) enqueue(g, { type: 'gather', player: 1, unitIds: [r1.idle.id], targetId: tree.id });
  // cada ferramenta: enxada no barreiro, mãos na tamareira, foice na fazenda, maço na obra
  const farm1 = placed.find((b) => b && b.type === 'farm' && b.owner === 1), site = placed.find((b) => b && b.type === 'house' && !b.complete && b.owner === 1);
  if (site) site.progress = g.data.buildings[site.type].buildTime * 0.1;   // obra longa, para ver o maço
  const tools = [[clay, 2], [palm, 3], [farm1, 4], [site, 5]].map(([t, dx]) => {
    const u = addEntity(g, makeUnit(g, 'worker', 1, home.x - 2 + dx, home.y + 10.5));
    if (t) enqueue(g, { type: 'gather', player: 1, unitIds: [u.id], targetId: t.id });
    return u;
  });
  // bússola: oito trabalhadores de Umma saem do mesmo ponto nas oito direções da tela
  const cx = home.x - 13, cy = home.y + 1;
  const compass = [[1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]].map(([dx, dy], k) => {
    const u = addEntity(g, makeUnit(g, 'worker', 2, cx + 0.5, cy + 0.5));
    enqueue(g, { type: 'move', player: 2, unitIds: [u.id], x: cx + 0.5 + dx * 4, y: cy + 0.5 + dy * 4 });
    return u;
  });
  // duelo à parte, longe das fileiras: depois da queda, o vencedor não encontra mais ninguém
  // no raio de reação automática
  const victim = addEntity(g, makeUnit(g, 'worker', 1, home.x - 8, home.y + 13));
  const duelist = addEntity(g, makeUnit(g, 'spearman', 2, home.x - 10, home.y + 13.5));
  enqueue(g, { type: 'attack', player: 2, unitIds: [duelist.id], targetId: victim.id });
  // dano visível: celeiro de Lagash rachado, armazém de Umma em chamas
  const hurt = (type, owner, frac) => { const b = placed.find((p) => p && p.type === type && p.owner === owner); if (b) b.hp = Math.round(g.data.buildings[type].hp * frac); return b; };
  hurt('granary', 1, 0.5); hurt('storehouse', 2, 0.2);
  step(g); g.events.length = 0;
  app.revealAll = true;
  app.paused = paused;
  // ruína (só apresentação: uma casa de Umma "destruída" ao lado do templo) e um rebanho
  // de gazelas perto, para ver pastar e fugir
  app.renderer.addEffect('death', home.x - 5, home.y - 3, { kind: 'building' });
  app.renderer.addEffect('ruin', home.x - 5, home.y - 3, { building: 'house', owner: 2 });
  app.renderer.spawnFauna(m);
  app.renderer.addHerd(home.x - 12, home.y + 8, 4);
  app.renderer.cam.centerOn(home.x + 1.5, home.y + 4);
  return { home: { x: home.x, y: home.y }, compass: compass.map((u) => u.id), tools: tools.map((u) => u.id), buildings: placed.filter(Boolean).map((b) => ({ type: b.type, owner: b.owner, x: b.x, y: b.y, complete: b.complete })) };
}

// Recorte do quadro em pixels físicos, mostrado no canto superior esquerdo
// (mag > 1 amplia o recorte sem suavização, para ver os pixels; smooth = true amplia
// com suavização, como o navegador faz ao esticar um canvas de resolução menor).
export function peek(app, x, y, w, h, mag = 1, smooth = false) {
  unpeek();
  const dpr = app.renderer.dpr;
  const c = document.createElement('canvas');
  c.id = 'peek';
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.cssText = `position:fixed;left:0;top:0;z-index:99;border:2px solid #fff;background:#000;${smooth ? '' : 'image-rendering:pixelated;'}width:${Math.round(c.width * mag)}px;height:${Math.round(c.height * mag)}px`;
  c.getContext('2d').drawImage(app.canvas, Math.round(x * dpr), Math.round(y * dpr), c.width, c.height, 0, 0, c.width, c.height);
  document.body.appendChild(c);
  return { w: c.width, h: c.height, dpr };
}

export function unpeek() {
  const c = document.getElementById('peek');
  if (c) c.remove();
}

// Folha de figuras: desenha, numa tela sobreposta, cada direção (linhas) × quadro
// (colunas) de uma animação, na escala S (px físicos por px de sprite), para conferir a
// arte quadro a quadro. what: 'worker' | 'spearman' | 'wagon' | 'gazelle' | 'buildings'.
//   s.sheet('worker', { anim: 'walk', carry: 'wood', tool: 'axe', color: '#2f6fd6' })
export async function sheet(what, o = {}) {
  const F = await import('../src/render/figures.js');
  const Sp = await import('../src/render/sprites.js');
  const V = await import('../src/render/villager.js');
  // Como no renderizador: com folha de 8 direções, direção real sem espelho.
  const direction = (what, d, oo) => (V.hasDirectional(what, oo) ? { d, face: 1 } : F.drawnDir(d));
  unpeek();
  const S = o.S || 3, color = o.color || '#2f6fd6', shape = o.shape || 'square', bronze = !!o.bronze;
  const anim = o.anim || 'walk';
  const dirs = o.dirs || (o.all ? [0, 1, 2, 3, 4, 5, 6, 7] : F.DRAWN_DIRS);
  let cells = [], box, cw, ch;
  if (o.rows) {
    // uma configuração por linha: { what, anim, dir, carry, tool, bronze, color }
    box = { x0: -48, y0: -58, x1: 48, y1: 14 };
    cw = 12; ch = o.rows.length;
    for (const row of o.rows) {
      const w = row.what || 'worker', an = row.anim || 'walk';
      const frames = w === 'gazelle' ? F.ANIMAL_FRAMES[an] : (w === 'wagon' && an !== 'walk') ? 1 : F.FRAMES[an];
      for (let f = 0; f < cw; f++) {
        if (f >= frames) { cells.push({ face: 1, paint: () => {} }); continue; }
        const oo = { color: row.color || color, shape: row.shape || shape, bronze: !!row.bronze, anim: an, frame: f, carry: row.carry || null, tool: row.tool || null, faction: row.faction || o.faction || null, compact: !!(row.compact ?? o.compact) };
        const dd = direction(w, row.dir || 0, oo); oo.dir = dd.d;
        cells.push({ face: dd.face, paint: (c) => (w === 'wagon' ? F.paintWagon(c, oo) : w === 'gazelle' ? F.paintAnimal(c, 'gazelle', oo) : F.paintPerson(c, w, oo)) });
      }
    }
  } else if (what === 'buildings') {
    const types = ['house', 'granary', 'storehouse', 'tablethouse', 'barracks', 'farm', 'quay', 'center', 'monument'];
    box = { x0: -130, y0: -130, x1: 130, y1: 70 };
    for (const type of types) for (const v of [{ complete: true, dmg: 0 }, { complete: true, dmg: 1 }, { complete: true, dmg: 2 }, { complete: false, progress: 0.2 }, { complete: false, progress: 0.8 }, { rubble: true }]) {
      const size = type === 'center' || type === 'barracks' || type === 'monument' ? 3 : 2;
      const oo = { color, shape, stage: o.stage || 1, complete: !!v.complete, progress: v.progress || 1, dmg: v.dmg || 0, irrigated: !!o.irrigated, tradeBlocked: false };
      cells.push((c) => (v.rubble ? Sp.paintRubble(c, type, size, oo) : Sp.paintBuilding(c, { type, size }, oo)));
    }
    cw = 6; ch = types.length;
  } else {
    const frames = what === 'gazelle' ? F.ANIMAL_FRAMES[anim] : (what === 'wagon' && anim !== 'walk') ? 1 : F.FRAMES[anim];
    box = what === 'wagon' ? F.WAGON_BOX : what === 'gazelle' ? F.ANIMAL_BOX.gazelle : F.personBox(anim);
    for (const d of dirs) {
      for (let f = 0; f < frames; f++) {
        const oo = { color, shape, bronze, anim, frame: f, carry: o.carry || null, tool: o.tool || null, faction: o.faction || null, compact: !!o.compact };
        const dd = direction(what, d, oo); oo.dir = dd.d;
        cells.push({ face: dd.face, paint: (c) => (what === 'wagon' ? F.paintWagon(c, oo) : what === 'gazelle' ? F.paintAnimal(c, 'gazelle', oo) : F.paintPerson(c, what, oo)) });
      }
    }
    cw = frames; ch = dirs.length;
  }
  const W = Math.ceil((box.x1 - box.x0) * S), H = Math.ceil((box.y1 - box.y0) * S);
  const c = document.createElement('canvas');
  c.id = 'peek';
  c.width = W * cw; c.height = H * ch;
  // view: px de tela (CSS) por px da folha (1 = ampliada, para ler os quadros na captura;
  // 1/devicePixelRatio = tamanho real). pan(x, y) desloca a folha.
  const view = o.view || 1;
  c.style.cssText = `position:fixed;left:0;top:0;z-index:99;border:0;background:#6e8a46;image-rendering:pixelated;width:${c.width * view}px;height:${c.height * view}px`;
  const ctx = c.getContext('2d');
  cells.forEach((cell, i) => {
    const col = i % cw, row = Math.floor(i / cw);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.strokeRect(col * W + 0.5, row * H + 0.5, W - 1, H - 1);
    const face = cell.face || 1, paint = cell.paint || cell;
    ctx.setTransform(face * S, 0, 0, S, col * W + (face > 0 ? -box.x0 : box.x1) * S, row * H - box.y0 * S);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    paint(ctx);
  });
  document.body.appendChild(c);
  return { cellW: W, cellH: H, cols: cw, rows: ch, w: c.width, h: c.height };
}

export function pan(x, y) { const c = document.getElementById('peek'); if (c) { c.style.left = -x + 'px'; c.style.top = -y + 'px'; } }

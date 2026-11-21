// Entrada do jogador em duas camadas:
//  - Intents: ações semânticas independentes de dispositivo (selecionar, ordem
//    contextual, posicionar construção, mover câmera...). Geram comandos de jogo.
//  - MouseKeyboard: traduz eventos de mouse/teclado em Intents.
// Uma futura camada de toque deve chamar as mesmas Intents
// (toque = select, toque longo = context, pinça = zoom, arrasto com 2 dedos = pan).

import { enqueue } from '../core/sim.js';
import { placementStatus, buildingStatus, getCost, needsRepair, isEngine, canScale } from '../core/rules.js';
import { lineTiles } from '../core/pathfinding.js';
import { TERRAIN } from '../core/constants.js';
import { isBoardable, seatsFree, nearbyTroops, isTransport } from '../core/navy.js';
import { hostile } from '../core/teams.js';

export class Intents {
  constructor(app) { this.app = app; }

  get g() { return this.app.g; }

  // Som da seleção conforme o que foi escolhido (trabalhador, soldado, construção, outro).
  selectSound(e) {
    const a = this.app;
    if (!e) return;
    const variant = e.owner !== a.pid ? 'other' : e.kind === 'building' ? 'building'
      : e.kind === 'unit' && !['civilian', 'boat', 'caravan', 'siege'].includes(a.g.data.units[e.type].class) ? 'military' : 'civil';
    a.sound.play('select', { variant });
    if(e.owner===a.pid)a.responses?.say('select',e);
  }

  select(sx, sy, additive) {
    const a = this.app;
    const e = a.renderer.pick(a.g, a.pid, sx, sy, a.view());
    if (!additive) a.selection.clear();
    if (e) {
      if (additive && a.selection.has(e.id)) a.selection.delete(e.id);
      else {
        // não misturar entidades próprias com alheias na seleção
        for (const id of [...a.selection]) {
          const o = a.g.s.entities.get(id);
          if (!o || o.owner !== e.owner || o.kind !== e.kind) a.selection.delete(id);
        }
        a.selection.add(e.id);
        this.selectSound(e);
      }
    }
    a.selectionChanged();
  }

  selectBox(rect, additive) {
    const a = this.app;
    const units = a.renderer.unitsInRect(a.g, a.pid, rect, a.view());
    if (!units.length) return this.select(rect.x1, rect.y1, additive);
    if (!additive) a.selection.clear();
    for (const id of [...a.selection]) { const o = a.g.s.entities.get(id); if (!o || o.kind !== 'unit' || o.owner !== a.pid) a.selection.delete(id); }
    for (const u of units) a.selection.add(u.id);
    this.selectSound(units.find((u) => a.g.data.units[u.type].class !== 'civilian') || units[0]);
    a.selectionChanged();
  }

  selectSameType(sx, sy) {
    const a = this.app;
    const e = a.renderer.pick(a.g, a.pid, sx, sy, a.view());
    if (!e || e.owner !== a.pid) return;
    a.selection.clear();
    for (const o of a.g.s.entities.values()) if (o.owner === a.pid && o.type === e.type && a.renderer.onScreen(a.g, o)) a.selection.add(o.id);
    this.selectSound(e);
    a.selectionChanged();
  }

  // Capítulo 4: os soldados parados por perto sobem nos navios selecionados.
  callTroops() {
    const a = this.app, g = a.g, used = new Set();
    for (const ship of this.ownSelectedUnits().filter((u) => isTransport(g, u))) {   // era 7 (rodada 40): também o caminhão
      const group = nearbyTroops(g, ship).filter((u) => !used.has(u.id)).slice(0, seatsFree(g, ship));
      for (const u of group) used.add(u.id);
      if (group.length) enqueue(g, { type: 'board', player: a.pid, unitIds: group.map((u) => u.id), shipId: ship.id });
    }
    if (used.size) { a.sound.play('order'); a.eduAction('cmd.board'); }
  }

  ownSelectedUnits() {
    const a = this.app;
    return [...a.selection].map((id) => a.g.s.entities.get(id)).filter((e) => e && e.kind === 'unit' && e.owner === a.pid);
  }

  // Ordem contextual (botão direito / toque longo).
  context(sx, sy) {
    const a = this.app, g = a.g, pid = a.pid;
    if (a.placement) { this.cancel(); return; }
    const target = a.renderer.pick(g, pid, sx, sy, a.view());
    const w = a.renderer.cam.toWorld(sx, sy);
    this.contextWorld(w, target);
  }

  contextWorld(w, target) {
    const a = this.app, g = a.g, pid = a.pid;
    const units = this.ownSelectedUnits();
    if (units.length) {
      const workers = units.filter((u) => g.data.units[u.type].gatherRate);
      const others = units.filter((u) => !g.data.units[u.type].gatherRate);
      const ids = (l) => l.map((u) => u.id);
      // Capítulo 4: soldados com o botão direito num navio seu sobem; navio com gente, clicando em terra, desembarca.
      const ship = target && target.kind === 'unit' && isTransport(g, target) && target.owner === pid ? target : null;   // era 7 (rodada 40): o caminhão também
      const troops = units.filter((u) => isBoardable(g, u));
      if (ship && troops.length && seatsFree(g, ship) > 0) {
        enqueue(g, { type: 'board', player: pid, unitIds: ids(troops), shipId: ship.id });
        a.ping(w, '#a8f0b0'); a.sound.play('order'); a.eduAction('cmd.board'); a.mode = null;
        return;
      }
      if (a.mode === 'board') { a.mode = null; a.hud.refreshCommands(); return; }   // clicou fora de um navio
      const m = g.s.map, tx = Math.floor(w.x), ty = Math.floor(w.y);
      const onLand = tx >= 0 && ty >= 0 && tx < m.w && ty < m.h && m.terrain[ty * m.w + tx] !== TERRAIN.WATER;
      const carriers = units.filter((u) => isTransport(g, u) && u.cargo && u.cargo.length);
      if (carriers.length && (a.mode === 'land' || (onLand && !(target && hostile(g, pid, target.owner))))) {
        enqueue(g, { type: 'land', player: pid, unitIds: ids(carriers), x: w.x, y: w.y });
        a.ping(w, '#a8f0b0'); a.sound.play('order'); a.eduAction('cmd.land'); a.mode = null;
        return;
      }
      const enemy = target && target.kind !== 'node' && hostile(g, pid, target.owner);   // o aliado (rodada 30) não é alvo: o clique nele vira movimento
      if (enemy) {
        // Escada e torre: o tramo rival recebe o engenho; contra outro alvo, o engenho só anda até lá.
        const engines = units.filter((u) => isEngine(g, u)), fighters = units.filter((u) => !isEngine(g, u)), wall = canScale(g, pid, target);
        if (engines.length) enqueue(g, wall ? { type: 'scale', player: pid, unitIds: ids(engines), targetId: target.id } : { type: 'move', player: pid, unitIds: ids(engines), x: w.x, y: w.y });
        if (fighters.length) enqueue(g, { type: 'attack', player: pid, unitIds: ids(fighters), targetId: target.id });
        if (engines.length && wall) a.eduAction('cmd.scale');
        a.ping(w, '#ff8a7a');
        a.sound.play('attack');a.responses?.say('attack',fighters[0]||engines[0]);
      } else if (target && workers.length && target.kind === 'building' && target.owner === pid && needsRepair(g, target) && !g.data.buildings[target.type].farm) {
        enqueue(g, { type: 'repair', player: pid, unitIds: ids(workers), targetId: target.id });
        if (others.length) enqueue(g, { type: 'move', player: pid, unitIds: ids(others), x: w.x, y: w.y });
        a.ping(w, '#a8f0b0');
        a.sound.play('order');
        a.eduAction('cmd.repair');a.responses?.say('repair',workers[0]);
      } else if (target && workers.length && (target.kind === 'node' || (target.kind === 'building' && target.owner === pid && (!target.complete || g.data.buildings[target.type].farm || g.data.buildings[target.type].dropoff)))) {
        enqueue(g, { type: 'gather', player: pid, unitIds: ids(workers), targetId: target.id });
        if (others.length) enqueue(g, { type: 'move', player: pid, unitIds: ids(others), x: w.x, y: w.y });
        a.ping(w, '#a8f0b0');
        a.sound.play('order');
        a.responses?.say(target.kind==='building'&&!target.complete?'build':'gather',workers[0]);
        a.eduAction(target.kind === 'building' && !target.complete ? 'cmd.build' : 'cmd.gather');
      } else {
        const type = a.mode === 'attackMove' ? 'attackMove' : 'move';
        enqueue(g, { type, player: pid, unitIds: ids(units), x: w.x, y: w.y });
        a.ping(w);
        a.sound.play(type === 'move' ? 'order' : 'attack');a.responses?.say(type==='move'?'move':'attack',units[0]);
        a.eduAction(type === 'move' ? 'cmd.move' : 'cmd.attackMove');
      }
      a.mode = null;
      return;
    }
    // Construção selecionada: ponto de reunião
    const b = [...a.selection].map((id) => g.s.entities.get(id)).find((e) => e && e.kind === 'building' && e.owner === pid && (g.data.buildings[e.type].trains || []).length);
    if (b) {
      const targetId = target && (target.kind === 'node' || (target.kind === 'building' && target.owner === pid && g.data.buildings[target.type].farm)) ? target.id : null;
      enqueue(g, { type: 'rally', player: pid, buildingId: b.id, x: w.x, y: w.y, targetId });
      a.ping(w);
      a.sound.play('order');
    }
  }

  // Modo de posicionamento de construção.
  startPlacement(type) {
    this.app.placement = { type };
    this.app.mode = null;
  }

  hoverPlacement(sx, sy) {
    const a = this.app, pl = a.placement;
    if (!pl) return;
    const w = a.renderer.cam.toWorld(sx, sy);
    const s = a.g.data.buildings[pl.type].size;
    pl.x = Math.floor(w.x - s / 2 + 0.5);
    pl.y = Math.floor(w.y - s / 2 + 0.5);
    const bs = buildingStatus(a.g, a.pid, pl.type);
    const ps = placementStatus(a.g, a.pid, pl.type, pl.x, pl.y);
    pl.ok = bs.ok && ps.ok;
    pl.reason = !ps.ok ? ps.key : !bs.ok ? bs.reasons[0].key : null;
    pl.reasonParams = !ps.ok ? ps.params || null : !bs.ok ? bs.reasons[0].params || null : null;
  }

  place(sx, sy, keep) {
    const a = this.app, pl = a.placement;
    this.hoverPlacement(sx, sy);
    if (!pl.ok) { a.hud.flashReason(pl.reason, pl.reasonParams); a.sound.play('error'); return; }
    const workers = this.ownSelectedUnits().filter((u) => a.g.data.units[u.type].buildRate);
    enqueue(a.g, { type: 'build', player: a.pid, unitIds: workers.map((u) => u.id), buildingType: pl.type, x: pl.x, y: pl.y });
    a.sound.play('place');
    a.responses?.say('build',workers[0]);
    a.eduAction('cmd.build');
    if (!keep) a.placement = null;
  }

  // Muralha: arrasta um traçado reto (pathfinding.lineTiles) e abre um canteiro por tile pisável
  // e pago; cada trabalhador selecionado começa num trecho do traçado e, acabado um tramo, segue
  // ao vizinho (systems.updateBuild). Shift mantém o modo, como na colocação comum.
  beginWallDrag(sx, sy) {
    const pl = this.app.placement;
    this.hoverPlacement(sx, sy);
    pl.drag = { x0: pl.x, y0: pl.y };
    this.dragWall(sx, sy);
  }

  dragWall(sx, sy) {
    const a = this.app, g = a.g, pl = a.placement;
    if (!pl || !pl.drag) return;
    this.hoverPlacement(sx, sy);
    const bs = buildingStatus(g, a.pid, pl.type), cost = getCost(g, a.pid, 'building', pl.type), res = g.s.players[a.pid].resources;
    const afford = Math.min(...Object.keys(cost).map((r) => Math.floor((res[r] || 0) / cost[r])));
    let paid = 0;
    pl.line = lineTiles(pl.drag.x0, pl.drag.y0, pl.x, pl.y).map((t) => {
      const ok = bs.ok && placementStatus(g, a.pid, pl.type, t.x, t.y).ok && paid < afford;
      if (ok) paid++;
      return { x: t.x, y: t.y, ok };
    });
    pl.count = paid;
    if (paid === 0) pl.ok = false;
  }

  endWallDrag(sx, sy, keep) {
    const a = this.app, g = a.g, pl = a.placement;
    if (!pl) return;
    this.dragWall(sx, sy);
    const sites = (pl.line || []).filter((t) => t.ok);
    pl.drag = null; pl.line = null;
    if (!sites.length) { a.hud.flashReason(pl.reason, pl.reasonParams); a.sound.play('error'); return; }
    const workers = this.ownSelectedUnits().filter((u) => g.data.units[u.type].buildRate);
    const assign = new Map();   // trecho do traçado → construtores que começam por ele
    workers.forEach((w, k) => { const i = Math.floor(k * sites.length / workers.length); if (!assign.has(i)) assign.set(i, []); assign.get(i).push(w.id); });
    sites.forEach((t, i) => enqueue(g, { type: 'build', player: a.pid, unitIds: assign.get(i) || [], buildingType: pl.type, x: t.x, y: t.y }));
    a.sound.play('place');
    a.responses?.say('build',workers[0]);
    a.eduAction('cmd.build');
    if (!keep) a.placement = null;
  }

  cancel() {
    const a = this.app;
    if (a.placement || a.mode) { a.placement = null; a.mode = null; a.hud.refreshCommands(); return; }
    if (a.panels.close()) return;
    a.selection.clear();
    a.selectionChanged();
  }

  pan(dx, dy) {
    const cam = this.app.renderer.cam;
    cam.settle();                                       // mover a câmera encerra o zoom animado
    cam.x += dx / cam.zoom; cam.y += dy / cam.zoom;
    cam.clamp(this.g.s.map.w, this.g.s.map.h);
  }

  // Um degrau de zoom (dir > 0 aproxima), mantendo fixo o ponto (sx, sy) da tela.
  zoom(dir, sx, sy) {
    const cam = this.app.renderer.cam;
    cam.zoomStep(dir, sx, sy);
    cam.clamp(this.g.s.map.w, this.g.s.map.h);
  }

  jumpTo(wx, wy) {
    const cam = this.app.renderer.cam;
    cam.centerOn(wx, wy);
    cam.clamp(this.g.s.map.w, this.g.s.map.h);
  }
}

export class MouseKeyboard {
  constructor(app, canvas, minimap) {
    this.app = app;
    this.intents = app.intents;
    this.canvas = canvas;
    this.mouse = { x: 0, y: 0, inside: false };
    this.down = null;
    this.keys = new Set();
    this.lastClick = null;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mousemove', (e) => this.onMove(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    canvas.addEventListener('mouseenter', () => { this.mouse.inside = true; });
    canvas.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.intents.zoom(e.deltaY < 0 ? 1 : -1, e.offsetX, e.offsetY); }, { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());

    minimap.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    minimap.canvas.addEventListener('mousedown', (e) => {
      if (!app.g) return;
      const r = minimap.canvas.getBoundingClientRect();
      const w = minimap.toWorld(e.clientX - r.left, e.clientY - r.top);
      if (e.button === 2) this.intents.contextWorld(w, null);
      else { this.intents.jumpTo(w.x, w.y); this.miniDrag = true; }
    });
    window.addEventListener('mouseup', () => { this.miniDrag = false; });
    minimap.canvas.addEventListener('mousemove', (e) => {
      if (!this.miniDrag) return;
      const r = minimap.canvas.getBoundingClientRect();
      const w = minimap.toWorld(e.clientX - r.left, e.clientY - r.top);
      this.intents.jumpTo(w.x, w.y);
    });
  }

  local(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  onDown(e) {
    if (!this.app.g || this.app.blocked()) return;
    const p = this.local(e);
    if (e.button === 0) {
      if (this.app.placement) {
        // Muralha: arrastar traça a linha; as outras construções colocam-se ao clicar.
        const def = this.app.g.data.buildings[this.app.placement.type];
        if ((def.wall && !def.gate) || def.track || def.line) { this.wallDrag = true; this.intents.beginWallDrag(p.x, p.y); } else this.intents.place(p.x, p.y, e.shiftKey);   // era 8 (rodada 41): a trincheira e o arame também se traçam arrastando
        return;
      }
      if (['attackMove', 'scale', 'land', 'board'].includes(this.app.mode)) { this.intents.contextWorld(this.app.renderer.cam.toWorld(p.x, p.y), this.app.renderer.pick(this.app.g, this.app.pid, p.x, p.y, this.app.view())); return; }
      this.down = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, shift: e.shiftKey };
    } else if (e.button === 2) {
      this.intents.context(p.x, p.y);
    } else if (e.button === 1) {
      this.panDrag = { x: p.x, y: p.y };
      e.preventDefault();
    }
  }

  onMove(e) {
    const p = this.local(e);
    this.mouse.x = p.x; this.mouse.y = p.y;
    if (!this.app.g) return;
    if (this.down) { this.down.x1 = p.x; this.down.y1 = p.y; }
    if (this.panDrag) { this.intents.pan(this.panDrag.x - p.x, this.panDrag.y - p.y); this.panDrag = { x: p.x, y: p.y }; }
    if (this.app.placement) { if (this.wallDrag) this.intents.dragWall(p.x, p.y); else this.intents.hoverPlacement(p.x, p.y); }
  }

  onUp(e) {
    if (e.button === 1) this.panDrag = null;
    if (e.button === 0 && this.wallDrag) { this.wallDrag = false; const q = this.local(e); if (this.app.placement) this.intents.endWallDrag(q.x, q.y, e.shiftKey); return; }
    if (e.button !== 0 || !this.down) return;
    const d = this.down;
    this.down = null;
    if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 6) this.intents.selectBox(d, d.shift);
    else {
      const now = performance.now();
      const a = this.app;
      const target = a.renderer.pick(a.g, a.pid, d.x1, d.y1, a.view());
      const last = this.lastClick;
      if (!d.shift && target?.owner === a.pid && last?.id === target.id &&
          now - last.time < 300 && Math.hypot(last.x - d.x1, last.y - d.y1) <= 6) {
        this.intents.selectSameType(d.x1, d.y1);
        this.lastClick = null;
      } else {
        this.intents.select(d.x1, d.y1, d.shift);
        this.lastClick = target && !d.shift ? { id: target.id, time: now, x: d.x1, y: d.y1 } : null;
      }
    }
  }

  dragRect() {
    const d = this.down;
    return d && Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 6 ? d : null;
  }

  onKey(e, isDown) {
    const app = this.app;
    if (app.capturingKey) { if (isDown) { e.preventDefault(); app.capturingKey(e.code); } return; }
    if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const action = app.keybinds.actionFor(e.code);
    if (isDown) this.keys.add(action || e.code); else { this.keys.delete(action || e.code); return; }
    if (app.panels.isOpen()) {           // com painel aberto, só Esc (fechar) funciona
      if (action === 'cancel') { e.preventDefault(); app.panels.close(); }
      return;
    }
    if (!app.g || app.menu.isOpen()) return;
    if (/^Digit[1-5]$/.test(e.code)) {
      e.preventDefault();
      const n = Number(e.code.slice(5));
      if (e.ctrlKey) app.groups[n] = [...app.selection];
      else if (app.groups[n]) { app.selection = new Set(app.groups[n].filter((id) => app.g.s.entities.has(id))); app.selectionChanged(); }
      return;
    }
    if (!action) return;
    if (action.startsWith('cam')) return;   // tratado continuamente em update()
    e.preventDefault();
    app.action(action);
  }

  // Rolagem contínua (teclas e bordas da tela).
  update(dt) {
    const app = this.app;
    if (!app.g || app.blocked()) return;
    const speed = 700 * (app.settings.scrollSpeed || 1) * dt;
    let dx = 0, dy = 0;
    if (this.keys.has('camLeft')) dx -= speed;
    if (this.keys.has('camRight')) dx += speed;
    if (this.keys.has('camUp')) dy -= speed;
    if (this.keys.has('camDown')) dy += speed;
    if (app.settings.edgeScroll && this.mouse.inside && !this.down) {
      const m = 8, cam = app.renderer.cam;
      if (this.mouse.x < m) dx -= speed; else if (this.mouse.x > cam.w - m) dx += speed;
      if (this.mouse.y < m) dy -= speed; else if (this.mouse.y > cam.h - m) dy += speed;
    }
    if (dx || dy) this.intents.pan(dx, dy);
  }
}

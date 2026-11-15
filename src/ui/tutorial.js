// Guia do tutorial. O passo atual vem do núcleo (missão sequencial em src/core/campaign.js);
// aqui ele é cruzado com o estado da interface (seleção, menu de construção, posicionamento)
// para dizer o que já foi feito, qual botão realçar e onde marcar o mapa. Só lê a partida.
// "app" precisa de { g, pid, selection, placement, hud: { submenu } }.

import { currentMission, currentObjective, countUnits } from '../core/campaign.js';
import { nearestNode } from '../core/systems.js';
import { center } from '../core/state.js';
import { TERRAIN } from '../core/constants.js';

function ownBuilding(g, pid, type, complete = false) {
  for (const e of g.s.entities.values()) {
    if (e.kind === 'building' && e.owner === pid && e.type === type && (!complete || e.complete)) return e;
  }
  return null;
}

// Verificações dos itens do guia ("tipo:alvo", ver data/campaigns.json).
function check(app, spec, o) {
  const g = app.g, pid = app.pid;
  const [kind, type] = spec.split(':');
  switch (kind) {
    case 'selected': return [...app.selection].some((id) => { const e = g.s.entities.get(id); return !!e && e.owner === pid && e.type === type; });
    case 'menu': return app.hud.submenu === type || !!app.placement;
    case 'placing': return (!!app.placement && app.placement.type === type) || !!ownBuilding(g, pid, type);
    case 'site': return !!ownBuilding(g, pid, type);
    case 'built': return !!ownBuilding(g, pid, type, true);
    case 'queued': {
      // Encomendas na fila mais unidades prontas: "treine três" só se cumpre com três pedidos.
      let n = countUnits(g, pid, (u) => u.type === type);
      for (const e of g.s.entities.values()) if (e.kind === 'building' && e.owner === pid) n += e.queue.filter((q) => q.kind === 'unit' && q.type === type).length;
      return n >= (o.type === 'unitCount' && o.unit === type ? o.count : 1);
    }
    default: return false;
  }
}

// Passo atual com os itens do guia: 'done', 'current' (o próximo a fazer) ou 'todo'.
// Um item verificado conta todos os anteriores como feitos: depois de posicionar a casa,
// o menu de construção fecha, mas "abrir o menu" continua cumprido.
export function coachView(app) {
  const g = app.g;
  const m = currentMission(g);
  if (!m || !m.sequential) return null;
  const total = m.objectives.length;
  const o = currentObjective(g);
  if (!o) return { complete: true, total };
  const guide = o.guide || [];
  let reached = -1;
  guide.forEach((it, i) => { if (it.check && check(app, it.check, o)) reached = i; });
  const items = guide.map((it, i) => ({ key: it.key, focus: it.focus || null, marker: it.marker || null, state: i <= reached ? 'done' : i === reached + 1 ? 'current' : 'todo' }));
  const progress = o.progressKey ? { key: o.progressKey, n: countUnits(g, app.pid, (u) => u.type === o.unit), count: o.count } : null;
  return { complete: false, total, index: m.objectives.indexOf(o) + 1, objective: o, items, progress };
}

export function currentItem(view) {
  return view && !view.complete ? view.items.find((it) => it.state === 'current') || null : null;
}

// Ponto do mapa a marcar: { id } segue uma entidade, { x, y } é fixo; lift = altura da seta.
export function markerFor(app, view) {
  const it = currentItem(view);
  const mk = it && it.marker;
  if (!mk) return null;
  const g = app.g, pid = app.pid, me = g.s.players[pid], w = g.s.map.w;
  const home = ownBuilding(g, pid, 'center');
  const hc = home ? center(home) : g.s.map.starts[0];
  switch (mk.type) {
    case 'unit': {
      let best = null, bestD = Infinity;
      for (const e of g.s.entities.values()) {
        if (e.kind !== 'unit' || e.owner !== pid || e.type !== mk.unit) continue;
        const d = Math.hypot(e.x - hc.x, e.y - hc.y) + (e.order ? 100 : 0);   // prefere quem está ocioso
        if (d < bestD) { bestD = d; best = e; }
      }
      return best && { id: best.id, lift: 30 };
    }
    case 'node': {
      const n = nearestNode(g, mk.res, hc.x, hc.y, 30, pid);
      return n && { id: n.id, lift: 34 };
    }
    case 'building': {
      const b = ownBuilding(g, pid, mk.building, true) || ownBuilding(g, pid, mk.building);
      return b && { id: b.id, lift: 20 + 14 * b.size };
    }
    case 'water': {
      const t = landByWater(g, pid, Math.floor(hc.x), Math.floor(hc.y));
      return t && { x: t.x + 0.5, y: t.y + 0.5, lift: 18 };
    }
    case 'spawned': {
      const ids = (g.s.campaign.spawned || {})[view.objective.id] || [];
      let best = null, bestD = Infinity;
      for (const id of ids) {
        const e = g.s.entities.get(id);
        if (!e || !me.visible[Math.floor(e.y) * w + Math.floor(e.x)]) continue;
        const d = Math.hypot(e.x - hc.x, e.y - hc.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      return best && { id: best.id, lift: 30 };
    }
    default: return null;
  }
}

// Terra livre e explorada vizinha à água, a mais perto do ponto (busca em anéis).
function landByWater(g, pid, x0, y0) {
  const m = g.s.map, explored = g.s.players[pid].explored;
  for (let r = 1; r <= 14; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy;
        if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) continue;
        const i = y * m.w + x;
        if (m.dist[i] === 1 && m.terrain[i] === TERRAIN.PLAIN && !m.occ[i] && explored[i]) return { x, y };
      }
    }
  }
  return null;
}

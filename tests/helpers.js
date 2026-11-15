import { loadData } from '../src/core/data.js';
import { createGame, addEntity, makeUnit, makeBuilding } from '../src/core/state.js';
import { updateFog } from '../src/core/systems.js';
import '../src/ai/ai.js';

let cached = null;
export async function data() {
  if (!cached) cached = await loadData('../');
  return cached;
}

// Partida de teste: sem IA, a menos que pedido.
export async function newGame(opts = {}) {
  const d = await data();
  const g = createGame(d, opts.scenario || 'lagash_umma', { seed: opts.seed ?? 2450, difficulty: opts.difficulty || 'normal' });
  if (!opts.ai) for (let i = 1; i < g.s.players.length; i++) g.s.players[i].controller = 'none';
  if (opts.aiBoth) for (let i = 1; i < g.s.players.length; i++) if (!g.s.players[i].neutral) g.s.players[i].controller = 'ai';
  updateFog(g);
  return g;
}

export function units(g, pid, type) {
  return [...g.s.entities.values()].filter((e) => e.kind === 'unit' && e.owner === pid && (!type || e.type === type));
}

export function buildings(g, pid, type) {
  return [...g.s.entities.values()].filter((e) => e.kind === 'building' && e.owner === pid && (!type || e.type === type));
}

export function spawn(g, type, owner, x, y) {
  return addEntity(g, makeUnit(g, type, owner, x, y));
}

export function place(g, type, owner, x, y, complete = true) {
  return addEntity(g, makeBuilding(g, type, owner, x, y, complete));
}

export function exploreAll(g, pid) {
  g.s.players[pid].explored.fill(1);
}

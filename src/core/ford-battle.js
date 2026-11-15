import { addEntity, makeUnit, makeBuilding, removeEntity } from './state.js';
import { enqueue } from './sim.js';
import { TERRAIN } from './constants.js';

// The fixed Lagash scenario contains a ford with space on both banks.
export function prepareFordBattle(g) {
  const map = g.s.map;
  const ford = map.terrain.findIndex((terrain, index) => {
    const x = index % map.w, y = Math.floor(index / map.w);
    return terrain === TERRAIN.FORD && x > 14 && x < map.w - 14 && y > 12 && y < map.h - 12;
  });
  if (ford < 0) throw new Error('Vau indisponível para o cenário de teste.');
  const x = ford % map.w, y = Math.floor(ford / map.w);
  for (const player of g.s.players.slice(1)) player.controller = 'none';
  for (const entity of [...g.s.entities.values()]) {
    if (entity.kind === 'unit') removeEntity(g, entity);
  }
  function free(left, top, size = 1) {
    if (left < 0 || top < 0 || left + size > map.w || top + size > map.h) return false;
    for (let row = top; row < top + size; row++) {
      for (let column = left; column < left + size; column++) {
        const index = row * map.w + column;
        if (map.occ[index] || map.terrain[index] === TERRAIN.WATER) return false;
      }
    }
    return true;
  }
  for (const [type, dx, dy] of [['center', -7, -5], ['house', 4, -7]]) {
    for (let k = 0; k < 80; k++) {
      const left = x + dx + k % 8, top = y + dy + Math.floor(k / 8);
      if (free(left, top, g.data.buildings[type].size)) {
        addEntity(g, makeBuilding(g, type, 1, left, top, true));
        break;
      }
    }
  }
  for (const owner of [1, 2]) {
    const bank = owner === 1 ? -1 : 1;
    let count = 0;
    for (let row = 0; row < 32 && count < 120; row++) {
      for (let column = 0; column < 12 && count < 120; column++) {
        const px = x + bank * (1 + column * .8), py = y - 6 + row * .8;
        if (!free(Math.floor(px), Math.floor(py))) continue;
        const role = count === 0 ? 'worker' : count % 23 === 0 ? 'wagon' : 'spearman';
        const unit = addEntity(g, makeUnit(g, role, owner, px, py));
        if (role === 'worker') unit.carry = { res: 'wood', amt: 6 };
        else enqueue(g, { type: 'move', player: owner, unitIds: [unit.id], x: x - bank, y: y + row * .06 });
        count++;
      }
    }
    if (count !== 120) throw new Error('Espaço insuficiente para a formação.');
  }
  return { x, y };
}

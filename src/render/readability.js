// Presentation-only helpers. Keep warnings tied to actual climate rules and explored terrain.
import { TERRAIN } from '../core/constants.js';
import { currentSeason, announceIndex } from '../core/seasons.js';

const groups = new WeakMap();
export function fordGroups(map) {
  if (groups.has(map)) return groups.get(map);
  const seen = new Set(), result = [];
  for (let i = 0; i < map.terrain.length; i++) {
    if (map.terrain[i] !== TERRAIN.FORD || seen.has(i)) continue;
    const tiles = [i]; seen.add(i);
    for (let k = 0; k < tiles.length; k++) {
      const t = tiles[k], x = t % map.w, y = Math.floor(t / map.w);
      for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const xx=x+dx, yy=y+dy, n=yy*map.w+xx;
        if (xx<0 || yy<0 || xx>=map.w || yy>=map.h || seen.has(n) || map.terrain[n]!==TERRAIN.FORD) continue;
        seen.add(n); tiles.push(n);
      }
    }
    result.push(tiles);
  }
  groups.set(map,result); return result;
}

export function knownFords(map, explored, reveal = false) {
  return fordGroups(map).flatMap(tiles => {
    const known=tiles.filter(i=>reveal || explored[i]);
    if (!known.length) return [];
    const x=known.reduce((n,i)=>n+i%map.w+.5,0)/known.length;
    const y=known.reduce((n,i)=>n+Math.floor(i/map.w)+.5,0)/known.length;
    // Place the marker on known ground, never over an unexplored centre.
    const i=known.reduce((best,t)=>Math.hypot(t%map.w+.5-x,Math.floor(t/map.w)+.5-y)<Math.hypot(best%map.w+.5-x,Math.floor(best/map.w)+.5-y)?t:best);
    return [{x:i%map.w+.5,y:Math.floor(i/map.w)+.5,tiles:known}];
  });
}

export function floodRiskReach(g, pid) {
  const se=currentSeason(g), fl=g.data.seasons?.flood;
  if (!se || !fl || g.s.players[pid].techs[fl.protectedBy]) return -1;
  // Do not reveal the annual forecast before its announced phase.
  const kind=se.index>=announceIndex(g.data.seasons)?se.kind:{};
  if (kind.closesFords===false) return -1;
  return kind.riverDist ?? fl.riverDist;
}

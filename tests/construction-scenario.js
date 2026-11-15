import {newGame,place,spawn} from './helpers.js';
import {createGame} from '../src/core/state.js';
export async function constructionScenario(data){
  const g=data?createGame(data,'lagash_umma',{seed:2450,difficulty:'normal'}):await newGame();
  for(const p of g.s.players.slice(1))p.controller='none';
  g.s.entities.clear();g.s.map.occ.fill(0);g.s.map.gate.fill(0);g.s.map.terrain.fill(0);
  place(g,'center',1,18,22);place(g,'center',2,55,55);spawn(g,'worker',2,54,55);
  const site=place(g,'house',1,25,22,false),u=spawn(g,'worker',1,22,25);
  u.order={type:'build',target:site.id};
  g.s.players[1].explored.fill(1);g.s.players[1].visible.fill(1);
  return {g,u,site};
}

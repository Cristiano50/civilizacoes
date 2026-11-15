import {newGame,place,spawn} from './helpers.js';
import {addEntity,createGame} from '../src/core/state.js';
import {enqueue} from '../src/core/sim.js';
export async function woodScenario(data){
  const g=data?createGame(data,'lagash_umma',{seed:2450,difficulty:'normal'}):await newGame();
  for(const p of g.s.players.slice(1))p.controller='none';
  g.s.entities.clear();g.s.map.occ.fill(0);g.s.map.gate.fill(0);g.s.map.terrain.fill(0);
  const home=place(g,'center',1,18,22);place(g,'center',2,55,55);spawn(g,'worker',2,54,55);
  const tree=addEntity(g,{kind:'node',type:'tree',owner:0,x:25,y:22,amount:400});
  const other=addEntity(g,{kind:'node',type:'tree',owner:0,x:26,y:24,amount:400});
  const u=spawn(g,'worker',1,22,24);
  g.s.players[1].explored.fill(1);g.s.players[1].visible.fill(1);
  enqueue(g,{type:'gather',player:1,unitIds:[u.id],targetId:tree.id});
  return {g,u,tree,other,home};
}

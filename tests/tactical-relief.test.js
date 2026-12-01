import {describe,it,assert} from './harness.js';
import {data} from './helpers.js';
import {createGame} from '../src/core/state.js';
import {serialize,deserialize} from '../src/core/save.js';
import {elevationAt,elevatedIso,elevatedUnIso} from '../src/render/elevation.js';
import {hillSight,hillRange,hillMult} from '../src/core/rules.js';
import {TERRAIN} from '../src/core/constants.js';
import {isPassable,findPath} from '../src/core/pathfinding.js';

describe('Platôs táticos',()=>{
 it('mesma semente reproduz terreno e rampas; cada lado recebe o mesmo número de posições',async()=>{
  const d=await data();
  for(const seed of [7,29,104])for(const size of [72,128]){
   const opts={seed,size,relief:'tactical',map:'steppe'},a=createGame(d,'free_procedural',opts).s.map,b=createGame(d,'free_procedural',opts).s.map;
   assert.equal([...a.terrain].join(),[...b.terrain].join());assert.equal(JSON.stringify(a.passes),JSON.stringify(b.passes));
   assert.ok(a.passes.length>=4,`sem posições: ${seed}/${size}`);
   assert.equal(a.passes.filter(p=>p.side===1).length,a.passes.filter(p=>p.side===2).length);
   for(let i=0;i<a.hill.length;i++){assert.equal(a.hill[i],a.hill[a.hill.length-1-i]);assert.equal(a.terrain[i],a.terrain[a.terrain.length-1-i]);}
  }
 });
 it('rampas transitáveis levam ao topo e escarpas bloqueiam deslocamento',async()=>{
  const d=await data(),g=createGame(d,'free_procedural',{seed:7,size:128,relief:'tactical',map:'steppe'}),m=g.s.map;
  assert.ok(m.passes.length>=4);
  for(const p of m.passes){assert.ok(isPassable(m,p.x,p.y),`rampa bloqueada ${p.x},${p.y}`);assert.ok(m.hill[p.hy*m.w+p.hx]);}
  const rock=m.terrain.findIndex(t=>t===TERRAIN.ROCK);assert.ok(rock>=0);assert.ok(!isPassable(m,rock%m.w,Math.floor(rock/m.w)));
 });
 it('campanha permanece idêntica mesmo se receber a opção tática',async()=>{
  const d=await data(),a=createGame(d,'lagash_umma',{seed:7}).s.map,b=createGame(d,'lagash_umma',{seed:7,relief:'tactical'}).s.map;
  assert.equal([...a.terrain].join(),[...b.terrain].join());assert.equal([...a.hill].join(),[...b.hill].join());
 });
 it('salvamento mantém escarpas, colinas e rampas',async()=>{
  const d=await data(),g=createGame(d,'free_procedural',{seed:7,size:128,relief:'tactical'}),m=g.s.map,r=deserialize(d,serialize(g)).s.map;
  assert.equal([...m.terrain].join(),[...r.terrain].join());assert.equal([...m.hill].join(),[...r.hill].join());assert.equal(JSON.stringify(m.passes),JSON.stringify(r.passes));
 });
 it('variantes e salas de 2 a 10 jogadores têm rampas equivalentes e recursos preservados',async()=>{
 const d=await data(),summary=[];
 for(const id of ['free_procedural','free_four','free_3','free_5','free_6','free_7','free_8','free_9','free_10'])for(const seed of [7,29]){
  if(!d.scenarios[id])continue;
  const g=createGame(d,id,{seed,size:192,relief:'tactical'}),m=g.s.map,N=m.starts.length;
  const counts=Array.from({length:N},(_,i)=>m.passes.filter(p=>p.side===i+1).length);
  summary.push({id,seed,counts});assert.ok(counts.every(n=>n===counts[0]),'posições desiguais '+id);assert.ok(counts[0]>=2,'sem platô '+id+'/'+seed);
  for(const p of m.passes)assert.ok(isPassable(m,p.x,p.y),'rampa ocupada '+id);
  for(const e of g.s.entities.values())if(e.kind==='node')assert.ok(m.terrain[Math.floor(e.y)*m.w+Math.floor(e.x)]!==TERRAIN.ROCK,'recurso sob escarpa');
 }
 window.tacticalSummary=summary;
 });

 it('todas as variantes em tamanho médio preservam posições e acesso ao topo',async()=>{
 const d=await data();for(const map of Object.keys(d.scenarios.free_procedural.mapVariants))for(const seed of [7,29,104]){
  const m=createGame(d,'free_procedural',{seed,size:72,map,relief:'tactical'}).s.map;
  assert.ok(m.passes.length>=4,'sem posições '+map+'/'+seed);
  for(const p of m.passes){const route=findPath(m,p.x,p.y,{x0:p.hx,y0:p.hy,x1:p.hx,y1:p.hy});assert.ok(route?.length,'topo sem acesso '+map);}
 }
 });
 it('altura mantém seleção correta e bônus táticos existentes',async()=>{
 const d=await data(),g=createGame(d,'free_procedural',{seed:7,size:128,map:'steppe',relief:'tactical'}),m=g.s.map,p=m.passes[0];
 assert.above(elevationAt(m,p.hx+.5,p.hy+.5),28);
 for(let y=p.hy-7;y<=p.hy+7;y++)for(let x=p.hx-7;x<=p.hx+7;x++){const q=elevatedIso(m,x+.5,y+.5),r=elevatedUnIso(m,q.x,q.y);assert.atMost(Math.hypot(r.x-x-.5,r.y-y-.5),.02);}
 const up={kind:'unit',x:p.hx+.5,y:p.hy+.5},low={kind:'unit',x:0,y:0};assert.above(hillSight(g,up),0);assert.above(hillRange(g,up,low,6),0);assert.above(hillMult(g,up,low),1);
 });

});

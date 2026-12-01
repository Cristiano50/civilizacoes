import {describe,it,assert} from './harness.js';
import {data} from './helpers.js';
import {createGame} from '../src/core/state.js';
import {enrichRelief} from '../src/core/relief.js';
import {TERRAIN} from '../src/core/constants.js';
import {serialize,deserialize} from '../src/core/save.js';
import {hillMult,hillRange,hillSight} from '../src/core/rules.js';
import {findPath} from '../src/core/pathfinding.js';
import {loadSettlementArt,settlementMetrics,SPACE_BUILDINGS} from '../src/render/coldwar-art.js';
import {setRegionalArchitectures,regionalPoseLayout} from '../src/render/regional-units.js';

describe('Strategic uplands and painted continuity',()=>{
 it('all free-map variants keep a complete route with the hills option',async()=>{
  const d=await data();
  for(const map of Object.keys(d.scenarios.free_procedural.mapVariants))for(const seed of [7,31337,4242])for(const size of [72,96]){
   const g=createGame(d,'free_procedural',{seed,map,size,relief:'hills'}),m=g.s.map,[a,b]=m.starts;
   const goal={x0:b.x-1,y0:b.y-1,x1:b.x+1,y1:b.y+1,touch:true};
   const p=findPath(m,a.x+2,a.y+2,goal,30000);
   const raw=findPath({...m,occ:new Int32Array(m.w*m.h)},a.x+2,a.y+2,goal,30000);
   assert.ok(p&&!p.partial,map+' size '+size+' seed '+seed+' empty terrain route '+!!(raw&&!raw.partial));
  }
 });
 it('rolling uplands preserve all terrain, resources and start clearances',()=>{
  const w=96,terrain=new Uint8Array(w*w),starts=[{x:15,y:15},{x:80,y:80}],map={w,h:w,terrain,starts,dist:new Int16Array(w*w).fill(10),nodes:[{x:40,y:50}]};
  const old=terrain.slice(),nodes=JSON.stringify(map.nodes);enrichRelief(map,7,{},true);
  assert.deepEqual([...terrain],[...old]);assert.equal(JSON.stringify(map.nodes),nodes);
  let n=0;for(let y=0;y<w;y++)for(let x=0;x<w;x++){const i=y*w+x;n+=map.hill[i];assert.equal(map.hill[i],map.hill[(w-1-y)*w+w-1-x]);if(starts.some(s=>Math.hypot(x-s.x,y-s.y)<9))assert.equal(map.hill[i],0);}
  assert.ok(n>500&&n<w*w*.45,'useful uplands and broad lowland routes');
 });
 it('campaign relief changes no walkability, water, city or resource placement',async()=>{
  const d=await data();
  for(const id of Object.keys(d.scenarios)){
   const a=createGame(d,id,{seed:7,relief:'flat'}),b=createGame(d,id,{seed:7});
   if(d.scenarios[id].map.relief)continue; // Existing procedural ridges intentionally change collision.
   assert.deepEqual([...b.s.map.terrain],[...a.s.map.terrain],id+' terrain');
   assert.deepEqual([...b.s.map.occ],[...a.s.map.occ],id+' occupied cells');
   assert.ok(b.s.map.hill,id+' hill layer');
   for(let i=0;i<b.s.map.hill.length;i++)if([TERRAIN.WATER,TERRAIN.FORD,TERRAIN.ROCK,TERRAIN.MARSH].includes(b.s.map.terrain[i]))assert.equal(b.s.map.hill[i],0,id+' wet/rock');
  }
 });
 it('flat option, deterministic seeds and saved hill masks remain supported',async()=>{
  const d=await data(),a=createGame(d,'free_procedural',{seed:12,size:72}),b=createGame(d,'free_procedural',{seed:12,size:72}),flat=createGame(d,'free_procedural',{seed:12,size:72,relief:'flat'});
  assert.ok(!flat.s.map.hill);assert.deepEqual([...a.s.map.hill],[...b.s.map.hill]);
  const restored=deserialize(d,serialize(a));assert.deepEqual([...restored.s.map.hill],[...a.s.map.hill]);
 });
 it('high ground grants real sight, ranged reach and combat modifiers',async()=>{
  const g=createGame(await data(),'sp_apollo',{seed:7}),m=g.s.map;
  const hi=m.hill.findIndex(v=>v===1),lo=m.hill.findIndex(v=>v===0),a={kind:'unit',x:hi%m.w+.5,y:Math.floor(hi/m.w)+.5},b={kind:'unit',x:lo%m.w+.5,y:Math.floor(lo/m.w)+.5};
  assert.ok(hi>=0);assert.equal(hillSight(g,a),2);assert.equal(hillRange(g,a,b,4),1);assert.equal(hillMult(g,a,b),1.25);assert.equal(hillMult(g,b,a),.8);
 });
 it('every space service keeps its size through all six construction and damage states',async()=>{
  assert.ok((await loadSettlementArt()).every(Boolean));
  for(const type of Object.keys(SPACE_BUILDINGS)){
   const states=[{complete:false,progress:.1},{complete:false,progress:.8},{complete:true},{complete:true,dmg:1},{complete:true,dmg:2},{ruin:true}];
   const frames=states.map(o=>settlementMetrics(type,2,{...o,spaceSettlement:true}));
   assert.equal(new Set(frames.map(f=>f.row)).size,6);assert.equal(new Set(frames.map(f=>f.k)).size,1);assert.ok(frames.every(f=>f.c.w>20&&f.c.h>10));
  }
 });
 it('all sixteen recovery frames remain grounded to their matching archer direction',async()=>{
  await setRegionalArchitectures(['lagash']);
  for(let dir=0;dir<8;dir++)for(let column=0;column<2;column++){
   const a=regionalPoseLayout('ancient-archer',{dir,anim:'idle'},36,72),b=regionalPoseLayout('ancient-archer-recovery',{dir,anim:'attack',column},36,72);
   assert.ok(b&&Math.abs(a.dy+a.h*a.k-b.dy-b.h*b.k)<.01);assert.ok(b.w*b.k<73&&b.h*b.k<55);
  }
 });
});

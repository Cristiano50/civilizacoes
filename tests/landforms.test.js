import {terraceNeeded} from '../src/render/trails.js';
import {bankKind,habitatClear,habitatPatch} from '../src/render/terrain-habitat.js';
import {describe,it,assert} from './harness.js';
import {TERRAIN} from '../src/core/constants.js';
import {hillProfile,hillFinish,sampleSmoothDepth,waterMotion,slopeFacing,slopeEdge,shoreWaveSites,drawShoreWaves,drawElevationCue} from '../src/render/landform-detail.js';
import {Camera} from '../src/render/iso.js';
import {enrichRelief} from '../src/core/relief.js';

const coast=()=>{const w=40,m={w,h:w,terrain:new Uint8Array(w*w),hill:new Uint8Array(w*w),rail:new Uint8Array(w*w),version:1};for(let y=0;y<w;y++)for(let x=0;x<20;x++)m.terrain[y*w+x]=TERRAIN.WATER;return m;};
describe('Painted landforms and tactical clarity',()=>{
 it('wave sites face land and invalidate after a ford or rail change',()=>{
  const m=coast(),a=shoreWaveSites(m);assert.ok(a.length>0);assert.ok(a.every(s=>s.nx>0&&m.terrain[s.i]===TERRAIN.WATER));assert.equal(shoreWaveSites(m),a);
  for(const s of a)m.terrain[s.i]=TERRAIN.FORD;m.version++;assert.equal(shoreWaveSites(m).length,0);
  const b=coast();for(const s of shoreWaveSites(b))b.rail[s.i]=1;b.version++;assert.equal(shoreWaveSites(b).length,0);
 });
 it('waves respect fog and animate without changing navigation',()=>{
  const m=coast(),old=[...m.terrain],c=document.createElement('canvas');c.width=1600;c.height=1000;const x=c.getContext('2d'),cam=new Camera();cam.w=c.width;cam.h=c.height;cam.centerOn(20,20);cam.setZoom(1);
  const r={x0:0,y0:0,x1:40,y1:40},fog=new Uint8Array(1600),hash=()=>{let n=0;for(const v of x.getImageData(0,0,c.width,c.height).data)n=(Math.imul(n,31)+v)|0;return n;};
  drawShoreWaves(x,cam,m,fog,false,r,0);assert.equal(hash(),0);
  drawShoreWaves(x,cam,m,fog,true,r,0);const a=hash();assert.ok(a!==0);x.clearRect(0,0,c.width,c.height);drawShoreWaves(x,cam,m,fog,true,r,1500);assert.ok(hash()!==a);assert.deepEqual([...m.terrain],old);
 });
 it('hover identifies the exact hill cell and hides unexplored elevation',()=>{
  const m=coast(),c=document.createElement('canvas'),x=c.getContext('2d'),cam=new Camera();cam.w=400;cam.h=300;cam.centerOn(25,20);cam.setZoom(1);m.hill[20*40+25]=1;
  const p={...cam.toScreen(25.5,20.5),inside:true},v=new Uint8Array(1600);
  assert.equal(drawElevationCue(x,cam,m,v,false,p),false);assert.equal(drawElevationCue(x,cam,m,v,true,p),true);v[20*40+25]=1;assert.equal(drawElevationCue(x,cam,m,v,false,p),true);assert.equal(drawElevationCue(x,cam,m,v,true,{...cam.toScreen(26.5,20.5),inside:true}),false);
  assert.ok(slopeEdge(m,25,20));m.terrain[20*40+25]=TERRAIN.ROCK;assert.equal(slopeEdge(m,25,20),false);
 });
 it('irregular hill profiles preserve rotational fairness across seeds',()=>{
  for(const seed of [7,12,4242]){const w=96,m={w,h:w,terrain:new Uint8Array(w*w),starts:[{x:15,y:15},{x:80,y:80}],dist:new Int16Array(w*w).fill(10)};enrichRelief(m,seed,{},true);for(let i=0;i<w*w;i++)assert.equal(m.hill[i],m.hill[w*w-1-i]);}
 });
});

describe('Connected landforms and smooth channels',()=>{
 it('cubic depth keeps narrow channels and bounded water values',()=>{
  const w=9,f=new Float32Array(w*w);for(let y=0;y<w;y++)f[y*w+4]=.6;
  for(let y=-.5;y<9;y+=.17)for(let x=-.5;x<9;x+=.13){const v=sampleSmoothDepth(f,w,w,x,y);assert.ok(v>=0&&v<=.60001);}
  assert.ok(sampleSmoothDepth(f,w,w,4,4)>.59);assert.equal(sampleSmoothDepth(f,w,w,1,4),0);
 });
 it('interpolation has a continuous tangent across a rising cell boundary',()=>{
  const w=8,f=new Float32Array(w*w);for(let y=0;y<w;y++)for(let x=0;x<w;x++)f[y*w+x]=x/8;
  const e=.001,a=sampleSmoothDepth(f,w,w,3-e,3),b=sampleSmoothDepth(f,w,w,3,3),c=sampleSmoothDepth(f,w,w,3+e,3);
  assert.ok(Math.abs((b-a)/e-(c-b)/e)<.001);
 });
 it('ripples follow a narrow channel axis and cache invalidates on map changes',()=>{
  const w=16,m={w,h:w,version:0,terrain:new Uint8Array(w*w)};for(let y=0;y<w;y++)for(let x=7;x<9;x++)m.terrain[y*w+x]=TERRAIN.WATER;
  const a=waterMotion(m),i=8*w+7;assert.ok(Math.abs(a.dy[i])>.9);assert.equal(a.broad[i],0);assert.equal(waterMotion(m),a);
  m.terrain.fill(TERRAIN.WATER);m.version++;const b=waterMotion(m);assert.equal(b.broad[i],1);assert.ok(a!==b);
 });
});

describe('Riverside material integration',()=>{
 it('hill material fades to zero on flat terrain and is continuous at joins',()=>{
  assert.equal(hillFinish(8,9,0,0,0).a,0);
  const a=hillFinish(8,9,1,.3,.2),b=hillFinish(8.0001,9,1,.3,.2);assert.ok(Math.abs(a.r-b.r)<.01&&Math.abs(a.a-b.a)<.001);
  assert.ok(a.a>0&&a.a<.4);assert.ok(hillFinish(8,9,.3,.1,.1).a<a.a);
 });
 it('water orientation remains finite and coherent on a bending channel',()=>{
  const w=32,m={w,h:w,version:1,terrain:new Uint8Array(w*w)};
  for(let y=2;y<30;y++){const center=14+Math.round(Math.sin(y*.1)*4);for(let x=center-2;x<=center+2;x++)m.terrain[y*w+x]=TERRAIN.WATER;}
  const old=[...m.terrain],f=waterMotion(m);let tested=0;
  for(let y=5;y<26;y++){const x=14+Math.round(Math.sin(y*.1)*4),i=y*w+x,j=(y+1)*w+x;if(m.terrain[j]!==TERRAIN.WATER)continue;const dot=Math.abs(f.dx[i]*f.dx[j]+f.dy[i]*f.dy[j]);assert.ok(dot>.8);assert.ok(Number.isFinite(f.dx[i]+f.dy[i]));tested++;}
  assert.ok(tested>10);assert.deepEqual([...m.terrain],old);
 });
});

describe('Terrain habitat and protected approaches',()=>{
 it('banks distinguish low beach, raised earth and adjacent rock',()=>{
  const m=coast();assert.equal(bankKind(m,20,20),'beach');for(let y=18;y<=22;y++)m.hill[y*40+20]=1;assert.equal(bankKind(m,20,20),'bank');m.terrain[19*40+20]=TERRAIN.ROCK;m.terrain[20*40+21]=TERRAIN.ROCK;assert.equal(bankKind(m,20,20),'rock');
 });
 it('vegetation and submerged stones avoid occupations, tracks, fords and passes',()=>{
  const m=coast();m.occ=new Int32Array(1600);assert.ok(habitatClear(m,20,20));m.occ[21*40+21]=7;assert.equal(habitatClear(m,20,20),false);m.occ.fill(0);m.rail[21*40+21]=1;assert.equal(habitatClear(m,20,20),false);m.rail.fill(0);m.terrain[21*40+21]=TERRAIN.FORD;assert.equal(habitatClear(m,20,20),false);m.terrain[21*40+21]=TERRAIN.PLAIN;m.passes=[{x:21,y:21}];assert.equal(habitatClear(m,20,20),false);assert.equal(habitatClear(m,0,0),false);
 });
 it('material patches are continuous, deterministic and do not change the map',()=>{
  assert.equal(habitatPatch(7,13),habitatPatch(7,13));assert.ok(Math.abs(habitatPatch(7.001,13)-habitatPatch(7,13))<.001);
  const m=coast(),old=JSON.stringify(m);bankKind(m,20,20);habitatClear(m,20,20);assert.equal(JSON.stringify(m),old);
 });
});

describe('Hill crown and settlement platforms',()=>{
 it('hill profile has a continuous rising slope and a broad bounded crown',()=>{
  assert.equal(hillProfile(0,12,18),0);let prev=0;for(let d=.1;d<12;d+=.1){const h=hillProfile(d,12,18);assert.ok(h>=prev&&h<2.1);prev=h;}assert.ok(hillProfile(8,12,18)-hillProfile(6,12,18)<.15);assert.ok(Math.abs(hillProfile(2,12,18)-hillProfile(2,12.001,18))<.001);
 });
 it('platforms are only requested near existing elevated cells without modifying occupancy',()=>{
  const m=coast(),b={x:24,y:20,size:3};const old=[...m.terrain];assert.equal(terraceNeeded(m,b),false);m.hill[21*40+25]=1;assert.ok(terraceNeeded(m,b));assert.deepEqual([...m.terrain],old);assert.equal(terraceNeeded(m,{x:0,y:0,size:2}),false);
 });
});

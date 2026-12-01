import {describe,it,assert} from './harness.js';
import {loadChipsArt,chipsArtInfo,chipsState,paintChipsArt} from '../src/render/chips-art.js';
import {buildingKey,buildingBox,paintBuilding} from '../src/render/sprites.js';
import {hillContour,shoreContour} from '../src/render/hill-contour.js';
import {TERRAIN} from '../src/core/constants.js';
describe('Painted river and contemporary buildings',()=>{
 it('hill contour follows shared smooth vertices and does not modify the tactical mask',()=>{
  const map={w:24,h:24,hill:new Uint8Array(576)};for(let y=0;y<24;y++)for(let x=0;x<24;x++)if(Math.hypot(x-12,y-12)<7)map.hill[y*24+x]=1;
  const before=[...map.hill],segments=[];for(let y=0;y<24;y++)for(let x=0;x<24;x++)for(const pair of hillContour(map,x,y)){segments.push(pair);for(const p of pair){assert.ok(p.x>=x&&p.x<=x+1&&p.y>=y&&p.y<=y+1);}}
  assert.above(segments.length,10);assert.ok(segments.some(pair=>pair.some(p=>p.x%1!==0||p.y%1!==0)));assert.deepEqual([...map.hill],before);
  const keys=segments.flat().map(p=>p.x.toFixed(6)+':'+p.y.toFixed(6));assert.ok(keys.filter((p,i)=>keys.indexOf(p)!==i).length>segments.length*.6,'neighboring contour ends join');
 });
 it('all twelve painted states load and remain within their cells',async()=>{
  assert.ok(await loadChipsArt());const info=chipsArtInfo();assert.equal(info.cells.length,12);for(const c of info.cells){assert.above(c.w,80);assert.above(c.h,30);}
 });
 it('shore contours refresh after terrain changes and do not treat desert as water',()=>{
  const map={w:16,h:16,version:0,terrain:new Uint8Array(256).fill(TERRAIN.DESERT)};
  const count=()=>{let n=0;for(let y=0;y<16;y++)for(let x=0;x<16;x++)n+=shoreContour(map,x,y).length;return n;};assert.equal(count(),0);
  for(let y=0;y<16;y++)for(let x=0;x<8;x++)map.terrain[y*16+x]=TERRAIN.WATER;map.version++;assert.above(count(),10);
  map.terrain.fill(TERRAIN.WATER);map.version++;assert.equal(count(),0);
 });
 it('construction, damage and reservoir conditions select distinct states',()=>{
  assert.equal(chipsState('fab',{progress:.1}),8);assert.equal(chipsState('fab',{progress:.5}),0);assert.equal(chipsState('fab',{progress:.9}),9);
  assert.equal(chipsState('fab',{complete:true}),1);assert.equal(chipsState('fab',{complete:true,dmg:2}),2);assert.equal(chipsState('fab',{ruin:true}),3);
  assert.deepEqual([0,1,2].map(waterBand=>chipsState('reservoir',{complete:true,waterBand})),[5,6,7]);assert.equal(chipsState('reservoir',{complete:true,dmg:2}),10);assert.equal(chipsState('reservoir',{ruin:true}),11);
 });
 it('reservoir water invalidates its sprite cache and painted states render without clipping',async()=>{
  await loadChipsArt();const b={type:'reservoir',size:2},o={complete:true,progress:1};assert.ok(buildingKey(b,{...o,waterBand:0})!==buildingKey(b,{...o,waterBand:2}));
  for(const type of ['fab','reservoir'])for(const state of [{complete:true},{complete:true,dmg:1},{complete:true,dmg:2},{ruin:true},{progress:.1},{progress:.5},{progress:.9},{complete:true,waterBand:0},{complete:true,waterBand:1}]){
   const c=document.createElement('canvas');c.width=420;c.height=360;const x=c.getContext('2d');x.translate(210,220);assert.ok(paintChipsArt(x,type,type==='fab'?3:2,state));const d=x.getImageData(0,0,420,360).data;assert.ok(d.some((v,i)=>i%4===3&&v>80));for(let i=0;i<420;i++){assert.equal(d[i*4+3],0);assert.equal(d[((359*420)+i)*4+3],0);}
  }
 });
});

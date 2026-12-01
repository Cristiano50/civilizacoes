import {describe,it,assert} from './harness.js';
import {loadMapDetail,mapDetailInfo,mapDetailRevision,habitatAccent,paintHabitatAccent} from '../src/render/map-detail.js';
import {loadTerrainMaterials,paintMaterialTexture} from '../src/render/terrain-materials.js';
import {TERRAIN} from '../src/core/constants.js';
function scene(){const w=48,h=48,m={w,h,hill:new Uint8Array(w*h),terrain:new Uint8Array(w*h).fill(TERRAIN.PLAIN),occ:new Int32Array(w*h),rail:new Uint8Array(w*h),dist:new Float32Array(w*h).fill(8)};for(let y=8;y<40;y++)for(let x=10;x<38;x++)m.hill[y*w+x]=1;return m;}
describe('Painted habitat v73',()=>{
 it('twelve readable transparent atlas cells load once and preserve context',async()=>{
  assert.ok(await loadMapDetail());const info=mapDetailInfo();assert.equal(info.cells.length,12);assert.ok(info.bytes<=8*1024*1024);const rev=mapDetailRevision();await loadMapDetail();assert.equal(mapDetailRevision(),rev);
  const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');
  for(let cell=0;cell<12;cell++){x.clearRect(0,0,160,160);x.save();x.translate(80,100);assert.ok(paintHabitatAccent(x,{cell,width:100,height:50}));assert.equal(x.globalAlpha,1);x.restore();const pixels=x.getImageData(0,0,160,160).data;let opaque=0,clear=0;for(let i=3;i<pixels.length;i+=4){opaque+=pixels[i]>80;clear+=pixels[i]<8;}assert.ok(opaque>50);assert.ok(clear>160*160*.5);}
 });
 it('placement stays deterministic, avoids crossings and preserves game data',()=>{
  const m=scene(),before=JSON.stringify(m),sites=[];
  for(let y=3;y<45;y++)for(let x=3;x<45;x++){const a=habitatAccent(m,x,y);assert.equal(JSON.stringify(a),JSON.stringify(habitatAccent(m,x,y)));if(a)sites.push({x,y,a});}
  assert.ok(sites.some(s=>s.a.cell<4));assert.ok(sites.some(s=>s.a.cell>=8));assert.equal(JSON.stringify(m),before);
  const {x,y}=sites[0],i=y*m.w+x;m.occ[i]=1;assert.equal(habitatAccent(m,x,y),null);m.occ[i]=0;m.rail[i]=1;assert.equal(habitatAccent(m,x,y),null);m.rail[i]=0;m.terrain[i]=TERRAIN.FORD;assert.equal(habitatAccent(m,x,y),null);m.terrain[i]=TERRAIN.PLAIN;m.passes=[{x,y}];assert.equal(habitatAccent(m,x,y),null);
 });
 it('fine ground textures restore alpha and never paint outside their land mask',async()=>{
  await loadTerrainMaterials();const c=document.createElement('canvas');c.width=c.height=100;const x=c.getContext('2d');const p=new Path2D();p.rect(20,20,40,40);x.globalAlpha=.7;assert.ok(paintMaterialTexture(x,p,0,.3));assert.equal(x.globalAlpha,.7);assert.equal(x.getImageData(0,0,1,1).data[3],0);assert.ok(x.getImageData(30,30,1,1).data[3]>0);
 });
});

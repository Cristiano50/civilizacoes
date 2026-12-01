import {describe,it,assert} from './harness.js';
import {habitatAccent} from '../src/render/map-detail.js';
import {loadTerrainMaterials,paintMaterialWash} from '../src/render/terrain-materials.js';
import {Terrain} from '../src/render/terrain.js';
import {TERRAIN} from '../src/core/constants.js';
function scene(){const w=48,h=48,m={w,h,hill:new Uint8Array(w*h),terrain:new Uint8Array(w*h).fill(TERRAIN.PLAIN),occ:new Int32Array(w*h),rail:new Uint8Array(w*h),dist:new Float32Array(w*h).fill(8)};for(let y=8;y<40;y++)for(let x=10;x<38;x++)m.hill[y*w+x]=1;return m;}
describe('Habitat composition v74',()=>{
 it('large outcrops leave a wider gap, including when occupancy changes after caching',()=>{
  const m=scene();let site;
  for(let y=4;y<44&&!site;y++)for(let x=4;x<44;x++){const a=habitatAccent(m,x,y);if(a&&a.cell<4){site={x,y,a};break;}}
  assert.ok(site);const {x,y}=site;m.occ[y*m.w+x+2]=1;assert.equal(habitatAccent(m,x,y),null);m.occ[y*m.w+x+2]=0;assert.deepEqual(habitatAccent(m,x,y),site.a);
 });
 it('ground cover has both open clearings and richer clusters without mutating the map',()=>{
  const m=scene();m.hill.fill(0);const before=JSON.stringify(m),blocks=[];
  for(let by=4;by<40;by+=6)for(let bx=4;bx<40;bx+=6){let count=0;for(let y=by;y<by+6;y++)for(let x=bx;x<bx+6;x++)count+=!!habitatAccent(m,x,y);blocks.push(count);}
  assert.ok(Math.min(...blocks)===0);assert.ok(Math.max(...blocks)>=5);assert.equal(JSON.stringify(m),before);
 });
 it('construction refreshes nearby terrain only, without dropping distant cached chunks',()=>{
  const m=scene(),t=new Terrain();t.setMap(m);const near={width:1024,height:512},far={width:1024,height:512};t.chunks.set('1:0:0',near);t.chunks.set('1:20:20',far);t.frameKey='cached';
  m.occ[10*m.w+10]=7;m.occVersion=1;t.setMap(m);assert.equal(t.frameKey,null);assert.ok(t.stale.has('1:0:0'));assert.ok(!t.stale.has('1:20:20'));assert.equal(t.chunks.get('1:20:20'),far);
  t.stale.clear();t.frameKey='cached-again';t.setMap(m);assert.equal(t.stale.size,0);assert.equal(t.frameKey,'cached-again');
  m.occ[10*m.w+10]=0;m.occVersion++;t.setMap(m);assert.ok(t.stale.has('1:0:0'));
 });
 it('material patches retain soft transparent edges and restore context',async()=>{
  await loadTerrainMaterials();const draw=()=>{const c=document.createElement('canvas');c.width=256;c.height=128;const x=c.getContext('2d');x.translate(128,64);x.globalAlpha=.8;assert.ok(paintMaterialWash(x,1,2,230,110,.4));assert.equal(x.globalAlpha,.8);assert.equal(x.getImageData(0,0,1,1).data[3],0);assert.ok(x.getImageData(128,64,1,1).data[3]>0);return c.toDataURL();};assert.equal(draw(),draw());
 });
});

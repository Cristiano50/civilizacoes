import {describe,it,assert} from './harness.js';
import {loadTerrainMaterials,terrainMaterialInfo,terrainMaterialRevision,materialColor} from '../src/render/terrain-materials.js';
import {hillProfile} from '../src/render/landform-detail.js';
describe('Continuous painted terrain materials',()=>{
 it('four diffuse materials load within a 1 MiB sampling budget',async()=>{
  assert.ok(await loadTerrainMaterials());const info=terrainMaterialInfo();assert.ok(info.ready);assert.equal(info.materials,4);assert.equal(info.bytes,1048576);
  const rev=terrainMaterialRevision();await loadTerrainMaterials();assert.equal(terrainMaterialRevision(),rev);
 });
 it('material sampling is deterministic and smooth across mirrored boundaries',async()=>{
  await loadTerrainMaterials();for(let id=0;id<4;id++)for(const u of [-254,-127,0,127,254]){
   const a=materialColor(id,u/12,0),b=materialColor(id,(u+.001)/12,0);assert.equal(a,materialColor(id,u/12,0));
   for(let c=0;c<3;c++){const shift=c*8;assert.ok(Math.abs(((a>>shift)&255)-((b>>shift)&255))<=2);}
  }assert.equal(new Set([0,1,2,3].map(id=>materialColor(id,3,4))).size,4);
 });
 it('hill foot has no height jump and rises gradually into its crown',()=>{
  assert.equal(hillProfile(0,16,16),0);assert.ok(hillProfile(.001,16,16)<.001);assert.ok(hillProfile(1,16,16)<hillProfile(3,16,16));assert.ok(hillProfile(3,16,16)<hillProfile(8,16,16));
 });
});

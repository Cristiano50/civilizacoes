import {describe,it,assert} from './harness.js';
import {loadPaintedArt,paintPaintedBuilding} from '../src/render/painted-art.js';
import {buildingKey} from '../src/render/sprites.js';
import {personWidth,scaledPersonBox} from '../src/render/proportions.js';
describe('Visual finish v71',()=>{
 it('healthy farms have stable tonal variants but damage and salinity remain authoritative',async()=>{
  await loadPaintedArt();const b={type:'farm',size:2},o={arch:'coast',complete:true};
  const draw=options=>{const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d');x.translate(120,120);assert.ok(paintPaintedBuilding(x,b,{...o,...options}));assert.equal(x.filter,'none');return c.toDataURL();};
  assert.notEqual(draw({farmTone:0}),draw({farmTone:1}));assert.equal(draw({farmTone:1}),draw({farmTone:1}));
  assert.equal(draw({farmTone:0,dmg:1}),draw({farmTone:1,dmg:1}));assert.equal(draw({farmTone:0,salt:.8}),draw({farmTone:2,salt:.8}));
  assert.notEqual(buildingKey(b,{...o,farmTone:0}),buildingKey(b,{...o,farmTone:1}));
 });
 it('human silhouettes gain width with matching sprite bounds and unchanged vehicle scale',()=>{
  assert.equal(personWidth('worker'),1.1);assert.equal(personWidth('tank'),1);
  const b=scaledPersonBox({x0:-20,x1:20,y0:-50,y1:10},'worker');assert.ok(b.x0<=-20*.72*1.1&&b.x1>=20*.72*1.1);assert.equal(b.y0,-36);
 });
});

import {describe,it,assert} from './harness.js';
import {personKey,paintPerson} from '../src/render/figures.js';
import {loadNatureArt,paintNature} from '../src/render/nature-art.js';
import {surfacePattern} from '../src/render/materials.js';
describe('Painted finish v72',()=>{
 it('badge changes cannot reuse a differently marked cached pose',()=>{
  const o={anim:'idle',frame:0,dir:1,color:'#aabbaa',shape:'circle',faction:'lagash'};
  assert.notEqual(personKey('worker',o),personKey('worker',{...o,quietBadge:true}));
  assert.notEqual(personKey('worker',o),personKey('worker',{...o,noMarker:true}));
  const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');x.translate(80,100);paintPerson(x,'worker',{...o,quietBadge:true});assert.equal(x.filter,'none');assert.equal(o.noMarker,undefined);
 });
 it('alternative painted trees retain deterministic depletion and restore drawing state',async()=>{
  await loadNatureArt();const draw=(variant,frac)=>{const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');x.translate(80,100);assert.ok(paintNature(x,'tree',{theme:'industrial',variant,frac}));assert.equal(x.filter,'none');assert.equal(x.getTransform().a,1);return c.toDataURL();};
  assert.equal(draw(4,.5),draw(4,.5));assert.notEqual(draw(1,1),draw(4,1));assert.notEqual(draw(4,1),draw(4,.1));
 });
 it('concrete material is cached separately from natural soil',()=>{
  const x=document.createElement('canvas').getContext('2d');assert.equal(surfacePattern(x,'stone'),surfacePattern(x,'stone'));assert.notEqual(surfacePattern(x,'stone'),surfacePattern(x,'soil'));
 });
});

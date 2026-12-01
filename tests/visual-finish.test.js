import {describe,it,assert} from './harness.js';
import {slopeAccent,labelRect} from '../src/render/visual-finish.js';
import {TERRAIN} from '../src/core/constants.js';
function scene(){const w=48,h=48,m={w,h,hill:new Uint8Array(w*h),terrain:new Uint8Array(w*h).fill(TERRAIN.PLAIN),occ:new Int32Array(w*h),rail:new Uint8Array(w*h)};for(let y=8;y<40;y++)for(let x=10;x<38;x++)m.hill[y*w+x]=1;return m;}
describe('Painted finish and label readability',()=>{
 it('slope accents are stable, separated and leave passages and buildings clear',()=>{
  const m=scene(),sites=[];
  for(let y=3;y<m.h-3;y++)for(let x=3;x<m.w-3;x++){const a=slopeAccent(m,x,y);if(a)sites.push({x,y,a});assert.equal(JSON.stringify(a),JSON.stringify(slopeAccent(m,x,y)));}
  assert.ok(sites.length>0);for(const a of sites)for(const b of sites)if(a!==b)assert.ok(Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y))>1);
  const {x,y}=sites[0];m.occ[y*m.w+x]=1;assert.equal(slopeAccent(m,x,y),null);m.occ[y*m.w+x]=0;
  m.rail[y*m.w+x]=1;assert.equal(slopeAccent(m,x,y),null);m.rail[y*m.w+x]=0;
  m.passes=[{x:x+.5,y:y+.5}];assert.equal(slopeAccent(m,x,y),null);
 });
 it('labels move away from selected units and previous labels without leaving the viewport',()=>{
  const viewport={w:800,top:84,bottom:480},occupied=[{x:350,y:190,w:100,h:32}];
  const r=labelRect({x:400,y:200},80,18,viewport,occupied);assert.ok(r);assert.ok(r.y+r.h+4<=190||r.y>=226);
  const edge=labelRect({x:2,y:100},120,20,viewport,[]);assert.equal(edge.x,12);assert.ok(edge.y>=84);
 });
 it('labels are omitted when no safe location fits rather than covering controls',()=>{
  const v={w:320,top:84,bottom:180};assert.equal(labelRect({x:160,y:120},400,20,v,[]),null);
  assert.equal(labelRect({x:160,y:120},100,20,v,[{x:0,y:84,w:320,h:96}]),null);
 });
});

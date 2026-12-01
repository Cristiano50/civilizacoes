import {describe,it,assert} from './harness.js';
import {elevationAt,elevatedIso,elevatedUnIso,projectGround} from '../src/render/elevation.js';
import {Camera} from '../src/render/iso.js';
import {TERRAIN} from '../src/core/constants.js';
const scene=()=>{const w=32,h=32,m={w,h,version:0,hill:new Uint8Array(w*h),terrain:new Uint8Array(w*h).fill(TERRAIN.PLAIN)};for(let y=5;y<25;y++)for(let x=8;x<24;x++)m.hill[y*w+x]=1;for(let y=26;y<h;y++)for(let x=0;x<w;x++)m.terrain[y*w+x]=TERRAIN.WATER;return m;};
describe('Visual elevation and input',()=>{
 it('the crown is raised while open water stays level and map data stays unchanged',()=>{
  const m=scene(),before=JSON.stringify([Array.from(m.hill),Array.from(m.terrain)]);
  assert.ok(elevationAt(m,16,16)>24);assert.equal(elevationAt(m,16.5,28.5),0);
  assert.equal(JSON.stringify([Array.from(m.hill),Array.from(m.terrain)]),before);
 });
 it('screen picking round trips across slopes, river approaches and all camera zooms',()=>{
  const m=scene(),c=new Camera();c.map=m;c.x=-130;c.y=170;
  for(const z of [.5,1,1.6,3.2]){c.zoom=z;for(let y=2;y<30;y+=.37)for(let x=4;x<28;x+=.53){
   const p=c.toScreen(x,y),q=c.toWorld(p.x,p.y);assert.ok(Math.hypot(q.x-x,q.y-y)<.002);
  }}
 });
 it('zoom retains its elevated anchor and changing water invalidates the height field',()=>{
  const m=scene(),c=new Camera();c.map=m;c.centerOn(16,16);const p=c.toWorld(260,220);c.setZoom(1.6,260,220);const q=c.toWorld(260,220);assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<.002);
  m.terrain.fill(TERRAIN.WATER);m.version++;assert.equal(elevationAt(m,16,16),0);
  const s=elevatedIso(null,3,7),u=elevatedUnIso(null,s.x,s.y);assert.equal(u.x,3);assert.equal(u.y,7);
 });
 it('raised ground has no transparent cracks between its triangles',()=>{
  const m=scene(),src=document.createElement('canvas'),dst=document.createElement('canvas');
  src.width=dst.width=512;src.height=552;dst.height=512;
  const brush=src.getContext('2d');brush.fillStyle='#9caa71';brush.fillRect(0,0,512,552);
  const ctx=dst.getContext('2d');projectGround(ctx,src,m,1,-256,256);
  const pixels=ctx.getImageData(3,3,506,506).data;let holes=0;
  for(let i=3;i<pixels.length;i+=4)if(pixels[i]<250)holes++;
  assert.equal(holes,0,'the painted ground must stay opaque');
 });
});

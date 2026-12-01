import {describe,it,assert} from './harness.js';
import {cover} from '../src/ui/lobby.js';
import {spaceSettlementEnabled} from '../src/core/appearance.js';
import {loadColdwarArt,paintedColdwarThumbnail,settlementMetrics,settlementCovers} from '../src/render/coldwar-art.js';
import {loadTrainMaterials} from '../src/render/train-model.js';
import {paintTrainPart} from '../src/render/industrial.js';
import {regionalUnitId,setRegionalArchitectures,regionalArtInfo,regionalPoseLayout,paintRegionalUnit} from '../src/render/regional-units.js';
describe('Space and railway painted continuity',()=>{
 it('space cover is illustrated while future chapters retain their numbered placeholder',()=>{
  assert.ok(cover(7).classList.contains('cover-space'));assert.ok(cover(8,'',['8']).classList.contains('cover-plain'));
 });
 it('space art is restricted to the three space missions',()=>{
  for(const id of ['sp_sputnik','sp_telstar','sp_apollo'])assert.ok(spaceSettlementEnabled({s:{scenarioId:id}}));
  for(const id of ['vapor','free_procedural','frente',undefined])assert.ok(!spaceSettlementEnabled({s:{scenarioId:id}}));
 });
 it('new payloads have distinct nonempty transparent thumbnails',async()=>{
  const ok=await loadColdwarArt(['satellite','comsat','moonRocket','settlement-space']);assert.ok(ok.every(Boolean));
  const urls=['satellite','comsat','moonRocket'].map(t=>paintedColdwarThumbnail(t));assert.equal(new Set(urls).size,3);
  for(const url of urls){assert.ok(url);const im=new Image();im.src=url;await im.decode();const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.drawImage(im,0,0);const d=x.getImageData(0,0,288,288).data;let n=0,clear=0;for(let i=3;i<d.length;i+=4){if(d[i]>200)n++;if(d[i]<10)clear++;}assert.ok(n>300&&clear>10000);}
 });
 it('all space buildings retain a stable scale and readable footprint through construction and ruin',()=>{
  for(const type of ['center','house','workshop','storehouse']){
   const states=[{complete:false,progress:.2},{complete:false,progress:.7},{complete:true},{complete:true,dmg:1},{complete:true,dmg:2},{ruin:true}];
   const ms=states.map(o=>settlementMetrics(type,type==='center'?3:2,{...o,spaceSettlement:true}));
   assert.equal(new Set(ms.map(m=>m.row)).size,6);assert.equal(new Set(ms.map(m=>m.k)).size,1);assert.ok(ms.every(m=>m.c.w>20&&m.c.h>10));
   assert.ok(!settlementCovers(type,2,{spaceSettlement:true,complete:true},999,999));
  }
  assert.equal(settlementMetrics('house',2,{arch:'industrial',modernSettlement:true}),null);
 });
 it('painted wheels animate and all train components distinguish three damage levels',async()=>{
  assert.ok(await loadTrainMaterials());const c=document.createElement('canvas');c.width=c.height=384;const x=c.getContext('2d');
  const draw=o=>{x.clearRect(0,0,384,384);x.save();x.translate(192,260);x.scale(5,5);paintTrainPart(x,{dir:1,color:'#426c91',...o});x.restore();return c.toDataURL();};
  for(let part=0;part<4;part++)assert.equal(new Set([0,1,2].map(damage=>draw({part,damage}))).size,3);
  assert.equal(new Set([0,1,2,3].map(frame=>draw({part:0,frame}))).size,4);
  assert.ok(draw({part:3,cargo:'coal'})!==draw({part:3,cargo:'wood'}));
 });
 it('Lagash and Umma use the new full directional archer family with grounded recovery',async()=>{
  await setRegionalArchitectures([null,'lagash','umma']);
  for(const faction of ['lagash','umma'])assert.equal(regionalUnitId('archer',{faction}),'ancient-archer');
  const sheets=regionalArtInfo().filter(s=>s.id.startsWith('ancient-archer'));assert.equal(sheets.length,3);assert.equal(sheets.reduce((n,s)=>n+s.frames,0),128);
  assert.ok(sheets.reduce((n,s)=>n+s.bytes,0)<24*1024*1024);
  for(let dir=0;dir<8;dir++){
   const a=regionalPoseLayout('ancient-archer',{dir,anim:'idle'},36,72),b=regionalPoseLayout('ancient-archer-motion',{dir,anim:'attack',column:4},36,72);assert.ok(Math.abs(a.dy+a.h*a.k-b.dy-b.h*b.k)<.01);
   const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d'),poses=[];
   for(const frame of [0,3,6,9]){x.clearRect(0,0,240,240);x.save();x.translate(120,180);x.scale(3,3);assert.ok(paintRegionalUnit(x,'archer',{faction:'umma',dir,anim:'walk',frame}));x.restore();poses.push(c.toDataURL());}assert.equal(new Set(poses).size,4);
  }
 });
});

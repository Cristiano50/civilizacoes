import {describe,it,assert} from './harness.js';
import {loadTrainMaterials} from '../src/render/train-model.js';
import {paintedTrainInfo,paintPaintedTrainBody} from '../src/render/train-painted.js';
import {paintTrainPart} from '../src/render/industrial.js';
import {setRegionalArchitectures,regionalPoseLayout,regionalColumn,regionalMotionColumn,paintRegionalUnit} from '../src/render/regional-units.js';
describe('Reconstrução pintada do trem e arqueiro',()=>{
 it('carrega quatro carrocerias com 16 vistas e orçamento menor que 32 MiB',async()=>{
  assert.ok(await loadTrainMaterials());const s=paintedTrainInfo();assert.equal(s.length,4);assert.ok(s.every(v=>v.frames===16));assert.ok(s.reduce((n,v)=>n+v.bytes,0)<32*1024*1024);
 });
 it('interpolação não deixa a carroceria translúcida nem altera o contexto',()=>{
  const c=document.createElement('canvas');c.width=c.height=384;const x=c.getContext('2d');
  for(let part=0;part<4;part++)for(let dir=0;dir<8;dir+=.125){
   x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,384,384);x.translate(192,256);x.scale(6,6);const before=x.getTransform();
   assert.ok(paintPaintedTrainBody(x,{part,dir}));assert.equal(x.getTransform().a,before.a);assert.equal(x.globalAlpha,1);assert.equal(x.globalCompositeOperation,'source-over');
   const d=x.getImageData(0,0,384,384).data;let opaque=0;for(let i=3;i<d.length;i+=4)if(d[i]>250)opaque++;
   assert.ok(opaque>100,'corpo opaco '+part+'/'+dir);
  }
 });
 it('cor do dono, danos e carga continuam visíveis com carrocerias pintadas',()=>{
  const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  const draw=o=>{x.clearRect(0,0,256,256);x.save();x.translate(128,180);x.scale(3,3);paintTrainPart(x,{dir:1,frame:0,...o});x.restore();return c.toDataURL();};
  for(let part=0;part<4;part++){const a=draw({part,color:'#ce3325'});assert.ok(a!==draw({part,color:'#266bbd'}));assert.ok(a!==draw({part,color:'#ce3325',damage:2}));assert.equal(draw({part,color:'#ce3325'}),a);}
  assert.ok(draw({part:3,cargo:'wood'})!==draw({part:3,cargo:'coal'}));
 });
 it('disparo e recuperação mantêm os pés na mesma altura nas oito direções',async()=>{
  await setRegionalArchitectures(['nihon','banco','coast','feitoria']);
  for(const arch of ['nihon','banco','coast','feitoria'])for(let dir=0;dir<8;dir++){
   const bottoms=[];
   for(const frame of [2,3,4,5]){const o={dir,anim:'attack',frame},motion=regionalMotionColumn(o),id=arch+'-archer'+(motion==null?'':'-motion');
    const p=regionalPoseLayout(id,{...o,column:motion??regionalColumn(o)},36,72,1);assert.ok(p);bottoms.push(p.dy+p.h*p.k);
   }
   assert.ok(Math.max(...bottoms)-Math.min(...bottoms)<.001,arch+'/'+dir);
  }
 });
 it('marchas regionais têm quatro fases distintas em cada uma das oito direções',async()=>{
  const arches=['nihon','banco','coast','feitoria'];await setRegionalArchitectures(arches);const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d');
  for(const arch of arches)for(let dir=0;dir<8;dir++){const images=[];for(const frame of [0,3,6,9]){x.clearRect(0,0,240,240);x.save();x.translate(120,180);x.scale(3,3);assert.ok(paintRegionalUnit(x,'archer',{arch,dir,anim:'walk',frame}));x.restore();images.push(c.toDataURL());}assert.equal(new Set(images).size,4);}
 });
});

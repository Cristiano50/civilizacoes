import {describe,it,assert} from './harness.js';
import {paintPerson,personKey,FRAMES} from '../src/render/figures.js';
import {finishFace} from '../src/render/finish.js';
import {Terrain} from '../src/render/terrain.js';
import {newGame} from './helpers.js';
import {stateHash} from '../src/core/save.js';
describe('Acabamento visual regional',()=>{
 it('figurinos industrial e japonês têm todos os ciclos e direções',()=>{
  const c=document.createElement('canvas');c.width=c.height=180;const ctx=c.getContext('2d');
  for(const faction of ['victorian','nihon'])for(const type of faction==='nihon'?['worker','spearman']:['worker'])for(const anim of Object.keys(FRAMES))for(let dir=0;dir<8;dir++)for(let frame=0;frame<FRAMES[anim];frame++){
   ctx.clearRect(0,0,180,180);ctx.save();ctx.translate(90,110);paintPerson(ctx,type,{faction,arch:faction==='nihon'?'nihon':'industrial',anim,dir,frame,color:'#406e91',shape:'square',tool:anim==='work'?'axe':null,compact:true});ctx.restore();
   const bytes=ctx.getImageData(0,0,180,180).data;assert.ok(bytes.some((v,i)=>i%4===3&&v>0),faction+':'+anim+':'+dir+':'+frame);
  }
 });
 it('materiais ficam dentro da face e restauram o contexto',()=>{
 const c=document.createElement('canvas');c.width=c.height=100;const ctx=c.getContext('2d');ctx.lineWidth=7;
 finishFace(ctx,[{x:20,y:20},{x:80,y:20},{x:70,y:80},{x:30,y:80}],'roof');
 assert.equal(ctx.lineWidth,7);assert.equal(ctx.getImageData(5,5,1,1).data[3],0);assert.above(ctx.getImageData(30,30,1,1).data[3],0);
 });
 it('tema regional invalida o terreno sem alterar o mapa da simulação',async()=>{
 const g=await newGame({scenario:'en_stockton'}),t=new Terrain(),before=stateHash(g);t.setMap(g.s.map,null,'industrial');t.frameKey='old';
 t.setMap(g.s.map,null,'nihon');assert.equal(t.frameKey,null);assert.equal(t.theme,'nihon');assert.equal(stateHash(g),before);
 });
 it('marcadores compactos têm chave distinta sem misturar figurinos',()=>{
 const a={faction:'nihon',compact:true,anim:'idle'},b={...a,compact:false};assert.notEqual(personKey('worker',a),personKey('worker',b));assert.notEqual(personKey('worker',a),personKey('worker',{...a,faction:'victorian'}));
 });
});
 describe('Ferramentas e cargas',()=>{it('figurinos novos preservam todas as ferramentas e cargas',()=>{
 const c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d');
 for(const faction of ['victorian','nihon'])for(const tool of ['axe','hoe','mallet','harvest','pick','sickle'])for(const carry of [null,'food','wood','clay','coal','iron']){
 ctx.clearRect(0,0,160,160);ctx.save();ctx.translate(80,95);paintPerson(ctx,'worker',{faction,anim:carry?'walk':'work',dir:3,frame:3,color:'#42768c',shape:'diamond',tool,carry});ctx.restore();assert.ok(ctx.getImageData(0,0,160,160).data.some((v,i)=>i%4===3&&v>0));
 }
 });});

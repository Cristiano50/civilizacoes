import {describe,it,assert} from './harness.js';
import {trainDamageLevel} from '../src/render/train-model.js';
import {paintTrainPart} from '../src/render/industrial.js';
import {TravelWear} from '../src/render/travel-wear.js';
import {Renderer} from '../src/render/renderer.js';
import {newGame} from './helpers.js';
import {loadPaintedArt,paintPaintedBuilding,paintedBuildingMetrics} from '../src/render/painted-art.js';
import {buildingBox} from '../src/render/sprites.js';
describe('Acabamento e danos',()=>{
 it('barras compactas preservam selecionados, foco e feridos críticos',async()=>{
  const g=await newGame(),c=document.createElement('canvas');c.width=c.height=300;const r=new Renderer(c),e=[...g.s.entities.values()].find(e=>e.type==='worker');r.cam.centerOn(e.x,e.y);r.crowded=true;
  const calls=[];r.ctx.fillRect=(...args)=>calls.push(args);e.hp=g.data.units.worker.hp*.8;
  r.healthBar(g,e,e,false);const small=calls[0][2];calls.length=0;r.healthBar(g,e,e,true);assert.ok(calls[0][2]>small);
  calls.length=0;r.hoverId=e.id;r.healthBar(g,e,e,false);assert.ok(calls[0][2]>small);
  calls.length=0;r.hoverId=null;e.hp=1;r.healthBar(g,e,e,false);assert.ok(calls[0][2]>small);
 });
 it('bases de edifícios e estados permanecem dentro do recorte',async()=>{
  await loadPaintedArt();const c=document.createElement('canvas');c.width=c.height=600;const x=c.getContext('2d');
  for(const arch of ['industrial','nihon'])for(const type of ['house','barracks','storehouse','workshop'])for(const o of [{complete:false,progress:.1},{complete:false,progress:.5},{complete:false,progress:.9},{complete:true,dmg:0},{complete:true,dmg:1},{complete:true,dmg:2}]){
   const size=type==='barracks'?3:2,m=paintedBuildingMetrics(type,size,{arch,...o}),b=buildingBox(type,size);if(!m)continue;
   x.clearRect(0,0,600,600);x.save();x.translate(300,300);paintPaintedBuilding(x,{type,size},{arch,...o});x.restore();const d=x.getImageData(0,0,600,600).data;
   for(let y=0;y<600;y++)for(let u=0;u<600;u++)if(d[(y*600+u)*4+3]>140)assert.ok(u>=300+b.x0&&u<=300+b.x1&&y>=300+b.y0&&y<=300+b.y1,arch+type+' '+JSON.stringify(o));
  }
 });
 it('dano acompanha a vida e reparo restaura o estado intacto',()=>{
  assert.equal(trainDamageLevel(100,100),0);assert.equal(trainDamageLevel(65,100),1);assert.equal(trainDamageLevel(30,100),2);assert.equal(trainDamageLevel(100,100),0);assert.equal(trainDamageLevel(0,0),0);
 });
 it('cache distingue danos e restaura exatamente cada parte em oito direções',()=>{
  const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d');
  const draw=(part,dir,damage)=>{x.clearRect(0,0,240,240);x.save();x.translate(120,160);x.scale(2,2);paintTrainPart(x,{part,dir,damage,frame:0,color:'#426c91'});x.restore();return c.toDataURL();};
  for(let part=0;part<4;part++)for(let dir=0;dir<8;dir++){const a=draw(part,dir,0),b=draw(part,dir,2);assert.ok(a!==b,'parte '+part+' direção '+dir);assert.equal(draw(part,dir,0),a);}
 });
 it('desgaste segue trabalhadores e ignora pausa, água e teletransporte',()=>{
  const c=document.createElement('canvas'),x=c.getContext('2d'),cam={zoom:1,w:200,h:200,toScreen:(x,y)=>({x:x*10,y:y*10})};
  const g={s:{tick:0,map:{w:8,terrain:new Uint8Array(64)},players:{1:{visible:new Uint8Array(64).fill(1)}}}},w=new TravelWear(),e={id:1,kind:'unit',type:'worker',x:2,y:2};
  const draw=()=>w.draw(x,cam,1,g,[{e}]);draw();e.x+=.2;g.s.tick++;draw();assert.equal(w.segments.length,1);draw();assert.equal(w.segments.length,1);
  e.x=5;g.s.tick++;draw();assert.equal(w.segments.length,1);g.s.map.terrain.fill(1);e.x+=.2;g.s.tick++;draw();assert.equal(w.segments.length,1);
  g.s.tick=2000;draw();assert.equal(w.segments.length,0);
 });
});

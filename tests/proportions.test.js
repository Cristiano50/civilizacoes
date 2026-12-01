import {describe,it,assert} from './harness.js';
import {paintPerson,personBox} from '../src/render/figures.js';
import {loadPaintedArt,paintedBuildingMetrics,paintPaintedBuilding} from '../src/render/painted-art.js';
import {buildingBox} from '../src/render/sprites.js';
import {WORKER_SCALE,scaledPersonBox} from '../src/render/proportions.js';
describe('Proporções residenciais',()=>{
 it('reduz a referência civil preservando arredondamento externo do recorte',()=>{
  assert.equal(WORKER_SCALE,.72);const b=scaledPersonBox({x0:-24,y0:-56,x1:32,y1:12},'worker');
  assert.ok(b.x0<=-24*WORKER_SCALE&&b.y0<=-56*WORKER_SCALE&&b.x1>=32*WORKER_SCALE&&b.y1>=12*WORKER_SCALE);
 });
 it('casas regionais cabem no recorte em construção e dano sem mudar de escala',async()=>{
  await loadPaintedArt();
  for(const arch of ['banco','coast','feitoria','nihon','industrial']){
   let scale;
   for(const o of [{complete:false,progress:.1},{complete:false,progress:.5},{complete:false,progress:.9},{complete:true,dmg:0},{complete:true,dmg:1},{complete:true,dmg:2}]){
    const m=paintedBuildingMetrics('house',2,{arch,...o});assert.ok(m,arch);
    if(scale)assert.equal(m.k,scale);scale=m.k;const b=buildingBox('house',2);
    assert.ok(-m.top>=b.y0&&m.foot<=b.y1,arch+' altura');assert.ok(m.c.sw*m.k<2*(b.x1-b.x0),arch+' largura');
    const c=document.createElement('canvas');c.width=c.height=400;const x=c.getContext('2d');x.translate(200,200);paintPaintedBuilding(x,{type:'house',size:2},{arch,...o});
    const d=x.getImageData(0,0,400,400).data;for(let y=0;y<400;y++)for(let u=0;u<400;u++)if(d[(y*400+u)*4+3]>100)assert.ok(u>=200+b.x0&&u<=200+b.x1&&y>=200+b.y0&&y<=200+b.y1,arch+' corte');
   }
  }
 });
 it('aldeão mantém todas as poses dentro do recorte e restaura o contexto',()=>{
  for(const arch of ['banco','coast','feitoria','nihon','industrial'])for(const anim of ['idle','walk','work','attack','hurt','die'])for(let dir=0;dir<8;dir++){
   const c=document.createElement('canvas');c.width=c.height=180;const x=c.getContext('2d');x.translate(90,90);const b=personBox(anim,'worker');
   paintPerson(x,'worker',{arch,faction:arch==='industrial'?'victorian':arch,anim,dir,frame:4,tool:'axe',color:'#426c91',shape:'square'});
   assert.equal(x.getTransform().a,1);assert.equal(x.getTransform().e,90);
   const d=x.getImageData(0,0,180,180).data;for(let y=0;y<180;y++)for(let u=0;u<180;u++)if(d[(y*180+u)*4+3]>100)assert.ok(u>=90+b.x0&&u<=90+b.x1&&y>=90+b.y0&&y<=90+b.y1,arch+' '+anim+' '+dir);
  }
 });
});

import {describe,it,assert} from './harness.js';
import {personScale,vehicleScale,buildingScale} from '../src/render/proportions.js';
import {selectionHeight,selectionFootprint} from '../src/render/selection-style.js';
import {paintPerson,personBox} from '../src/render/figures.js';
import {loadPaintedArt,paintedBuildingMetrics} from '../src/render/painted-art.js';
import {buildingBox} from '../src/render/sprites.js';
describe('Continuidade das proporções',()=>{
 it('infantaria compartilha a referência humana sem reduzir montarias ou blindados',()=>{
  for(const t of ['spearman','archer','slinger','arquebusier','rifleman','machineGun','gasMortar','bazooka','atgm'])assert.equal(personScale(t),personScale('worker'));
  assert.ok(personScale('horseman')>personScale('worker')&&personScale('horseman')<1);assert.equal(personScale('tank'),1);
 });
 it('barras acompanham a postura e preservam área confortável de seleção',()=>{
  assert.ok(selectionHeight('worker')<38);assert.ok(selectionHeight('machineGun',{anim:'ready'})<selectionHeight('machineGun',{anim:'walk'}));
  assert.ok(selectionFootprint('worker')[0]>=10);assert.ok(selectionFootprint('truck')[0]>selectionFootprint('worker')[0]);
  assert.ok(vehicleScale('truck')<vehicleScale('armoredCar'));
 });
 it('edifícios mantêm escala durante construção e dano dentro do recorte',async()=>{
  await loadPaintedArt();for(const arch of ['industrial','nihon','banco','coast','feitoria'])for(const type of ['house','storehouse','granary','workshop','barracks','shrine']){
   const size=type==='barracks'?3:2,b=buildingBox(type,size);let previous;
   for(const o of [{complete:false,progress:.2},{complete:false,progress:.8},{complete:true,dmg:0},{complete:true,dmg:2}]){
    const m=paintedBuildingMetrics(type,size,{arch,...o});if(!m)continue;
    assert.ok(-m.top>=b.y0,arch+type);assert.ok((m.c.r-m.c.l+1)*m.k/2<=Math.min(-b.x0,b.x1),arch+type);
    if(previous)assert.equal(m.k,previous);previous=m.k;
   }
  }assert.equal(buildingScale('farm'),1);
 });
 it('soldados conservam todas as direções, poses e o estado do canvas',()=>{
  for(const type of ['spearman','archer','slinger','arquebusier'])for(let dir=0;dir<8;dir++)for(const anim of ['idle','walk','attack','die']){
   const c=document.createElement('canvas');c.width=c.height=220;const x=c.getContext('2d');x.translate(110,110);const before=x.getTransform();
   paintPerson(x,type,{arch:'nihon',faction:'nihon',dir,anim,frame:3,color:'#426c91',shape:'square'});
   assert.equal(x.getTransform().a,before.a);assert.equal(x.getTransform().e,before.e);const box=personBox(anim,type),d=x.getImageData(0,0,220,220).data;
   for(let y=0;y<220;y++)for(let u=0;u<220;u++)if(d[(y*220+u)*4+3]>100)assert.ok(u>=110+box.x0&&u<=110+box.x1&&y>=110+box.y0&&y<=110+box.y1,type+anim+dir);
  }
 });
});

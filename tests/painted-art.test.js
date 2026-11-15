import {describe,it,assert} from './harness.js';
import {BUILDING_ART,UNIT_ART,loadPaintedArt,paintedInfo,paintedStage,paintedUnitCell,paintPaintedUnit,paintPaintedBuilding,paintedBuildingMetrics,paintedBuildingCovers,paintedAnchors,setPaintedArchitectures} from '../src/render/painted-art.js';
import {buildingBox} from '../src/render/sprites.js';
import {personBox} from '../src/render/figures.js';
describe('Artes pintadas regionais',()=>{
 it('carrega todos os arquivos declarados e mantém células ocupadas',async()=>{
  const results=await loadPaintedArt();assert.ok(results.every(Boolean),'arquivo ausente ou vazio');
  const info=paintedInfo();assert.equal(Object.keys(info).length,Object.values(BUILDING_ART).flat().length+Object.values(UNIT_ART).flat().length);
  for(const [id,s] of Object.entries(info)){assert.equal(s.cells.length,s.cols*s.rows,id);for(const c of s.cells)assert.ok(c.r>c.l&&c.b>c.t,id);}
 });
 it('atlas usam alpha transparente, sem retângulo opaco',async()=>{
  for(const id of Object.keys(paintedInfo())){const img=new Image();img.src=new URL('../art/painted/'+id+'.png',import.meta.url);await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);const a=x.getImageData(0,0,c.width,c.height).data;let clear=0;for(let i=3;i<a.length;i+=4)if(a[i]<8)clear++;assert.above(clear/(a.length/4),.2,id);}
 });
 it('construção e danos têm seis estados e cabem no cache de desenho',()=>{
  assert.deepEqual([.1,.5,.9].map(progress=>paintedStage({complete:false,progress})),[0,1,2]);
  for(const [arch,types] of Object.entries(BUILDING_ART))for(const type of types)for(let state=0;state<6;state++){
   const size=type.startsWith('city')?4:['center','mill','barracks'].includes(type)?3:type==='fishery'?1:2,o={arch,complete:state>2,progress:[.1,.5,.9][state],dmg:Math.max(0,state-3)};
   const m=paintedBuildingMetrics(type,size,o),b=buildingBox(type,size);
   assert.ok(-m.top>=b.y0&&m.foot<=b.y1,type+':'+state);
   const a=paintedAnchors(type,size,arch);if(['farm','pasture','fishery'].includes(type))assert.ok(!a.fire);else assert.equal(a.fire.length,3);
  }
 });
 it('operário mantém todas as ações e oito direções pintadas',()=>{
  for(const faction of ['victorian','nihon','coast','feitoria','banco'])for(const anim of ['idle','walk','work','attack','hurt','die'])for(const tool of ['axe','hoe','mallet','pick','harvest','sickle'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++){
   const o={faction,anim,tool,dir,frame},cell=paintedUnitCell('worker',o);assert.ok(cell,anim+tool);assert.equal(Math.floor(cell.index/4),dir);
  }
  for(const carry of ['wood','food','clay','coal','iron'])assert.ok(paintedUnitCell('worker',{faction:'victorian',anim:'walk',carry}));
 });
 it('lanceiro tem marcha, ataque, impacto e morte em oito direções',()=>{
  for(const anim of ['idle','walk','attack','hurt','die'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++)assert.ok(paintedUnitCell('spearman',{faction:'nihon',anim,dir,frame}));
  assert.ok(paintedUnitCell('worker',{faction:'nihon',anim:'walk'}));
  assert.equal(paintedUnitCell('worker',{faction:'lagash',anim:'walk'}),null);
 });
 it('aldeão de banco conserva identidade durante transporte e não substitui guerreiros',()=>{
  for(const carry of ['wood','food','clay','salt'])for(let dir=0;dir<8;dir++){
   const c=paintedUnitCell('worker',{arch:'banco',faction:'lagash',anim:'walk',carry,dir,frame:5});
   assert.ok(c?.id.startsWith('banco-carry-'));assert.equal(Math.floor(c.index/4),dir);
  }
  assert.equal(paintedUnitCell('spearman',{arch:'banco',faction:'lagash',anim:'walk'}),null);
 });
 it('oclusão pintada distingue fachada de cantos transparentes em todos os estados',()=>{
  for(let state=0;state<6;state++){
   const o={arch:'banco',complete:state>2,progress:[.1,.5,.9][state],dmg:Math.max(0,state-3)},m=paintedBuildingMetrics('center',3,o),w=(m.c.r-m.c.l+1)*m.k,h=(m.c.b-m.c.t+1)*m.k;
   let solid=0,clear=0;
   for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const hit=paintedBuildingCovers('center',3,o,((x+.5)/64-.5)*w,m.foot-h+(y+.5)*h/64);
    if(hit)solid++;else clear++;
   }
   assert.above(solid,10);assert.above(clear,10);assert.equal(paintedBuildingCovers('center',3,o,w,m.foot),false);
  }
 });
 it('poses não escapam da área reservada ao personagem',()=>{
  const c=document.createElement('canvas');c.width=c.height=240;const x=c.getContext('2d');const failures=[];
  for(const [f,actions]of Object.entries(UNIT_ART))for(const action of actions)for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++){
   const type=action.startsWith('spearman-')?'spearman':'worker',a=action.replace('spearman-',''),anim=a.startsWith('work-')?'work':a.startsWith('carry-')?'walk':a==='reaction'?(frame?'die':'hurt'):a;
   const o={faction:f,anim,dir,frame,tool:a.slice(5),carry:a.startsWith('carry-')?a.slice(6):null};
   x.clearRect(0,0,240,240);x.save();x.translate(120,120);paintPaintedUnit(x,type,o);x.restore();const b=personBox(anim,type),d=x.getImageData(0,0,240,240).data;let escaped=0;
   for(let yy=0;yy<240;yy++)for(let xx=0;xx<240;xx++)if((xx<120+b.x0||xx>120+b.x1||yy<120+b.y0||yy>120+b.y1)&&d[(yy*240+xx)*4+3]>100)escaped++;
   if(escaped>4)failures.push(action+':'+dir+':'+frame+'='+escaped);
  }assert.equal(failures.length,0,failures.slice(0,20).join(', '));
 });
});


describe('Memória das artes',()=>{it('trocar campanha libera folhas antigas e permite voltar',async()=>{
 await setPaintedArchitectures(['coast']);
 assert.ok(Object.keys(paintedInfo()).every(id=>id.startsWith('coast-')));
 await setPaintedArchitectures(['industrial']);assert.equal(Object.keys(paintedInfo()).length,BUILDING_ART.industrial.length+UNIT_ART.victorian.length);
 await setPaintedArchitectures(['coast']);assert.equal(Object.keys(paintedInfo()).length,BUILDING_ART.coast.length+UNIT_ART.coast.length);
});});

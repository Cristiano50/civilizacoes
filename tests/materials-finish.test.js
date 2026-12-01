import {describe,it,assert} from './harness.js';
import {loadPaintedArt,paintedInfo,paintedUnitMarkerY} from '../src/render/painted-art.js';
import {loadGunnerArt,gunnerArtInfo,gunnerMarkerY} from '../src/render/gunner-art.js';
import {paintSpriteSupport,measureSupport} from '../src/render/sprite-support.js';
import {loadNatureArt,natureInfo} from '../src/render/nature-art.js';
import {portraitCrop,unitPortrait} from '../src/render/unit-portrait.js';
describe('Materiais, apoio e retratos',()=>{
 it('apoio segue pés assimétricos sem alterar o contexto',()=>{
  const d=new Uint8ClampedArray(30*30*4);
  for(let y=5;y<29;y++)for(let x=12;x<18;x++)d[(y*30+x)*4+3]=255;
  for(let y=25;y<29;y++)for(let x=18;x<23;x++)d[(y*30+x)*4+3]=255;
  const c={sx:0,sy:0,l:0,t:0,r:29,b:29};c.support=measureSupport(d,30,c);assert.ok(c.support.center>15);
  const canvas=document.createElement('canvas'),x=canvas.getContext('2d');x.translate(20,20);x.scale(2,2);const before=x.getTransform();
  paintSpriteSupport(x,c,1,0,0);assert.equal(x.getTransform().a,before.a);assert.ok(Math.abs(x.getTransform().e-before.e)<1e-8);assert.equal(x.globalAlpha,1);
 });
 it('todas as poses pintadas mantêm contatos dentro do recorte',async()=>{
  await loadPaintedArt();await loadGunnerArt();
  for(const info of [...Object.values(paintedInfo()).filter(s=>s.rows===8),...Object.values(gunnerArtInfo())])for(const c of info.cells){
   assert.ok(c.support?.points.length);for(const p of c.support.points){assert.ok(p.x>=c.l&&p.x<=c.r);assert.ok(p.y>=c.t&&p.y<=c.b);}
  }
  for(let dir=0;dir<8;dir++)for(const anim of ['idle','walk','work','attack','hurt']){
   const o={arch:'nihon',dir,anim,frame:2,tool:'hoe'};const y=paintedUnitMarkerY('worker',o);assert.ok(y<=-20&&y>=-70);assert.ok(gunnerMarkerY(o)<=-20);
  }
 });
 it('árvores mantêm a raiz como referência nos quatro estágios',async()=>{
  await loadNatureArt();const cells=natureInfo()['temperate-canopy'].cells;
  for(const c of cells){assert.ok(c.support.points.length);assert.ok(c.support.center>=c.l&&c.support.center<=c.r);}
 });
 it('retratos enquadram a parte superior e preservam a identidade regional',async()=>{
  await loadPaintedArt();
  const a=unitPortrait('worker',{arch:'nihon',faction:'nihon',color:'#4679ab'},1),b=unitPortrait('worker',{arch:'industrial',faction:'victorian',color:'#4679ab'},1);
  assert.ok(a.startsWith('data:image/png'));assert.ok(a!==b);assert.equal(unitPortrait('tank',{},1),null);
  const d=new Uint8ClampedArray(100*100*4);for(let y=10;y<90;y++)for(let x=40;x<60;x++)d[(y*100+x)*4+3]=255;
  const crop=portraitCrop(d,100,100);assert.ok(crop.y<10&&crop.y+crop.size<90);assert.equal(portraitCrop(new Uint8ClampedArray(400),10,10),null);
 });
});


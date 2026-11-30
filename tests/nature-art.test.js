import {loadLandscapeArt,landscapeInfo,paintLandscape} from '../src/render/landscape-art.js';
import {describe,it,assert} from './harness.js';
import {loadNatureArt,natureInfo,paintNature,natureKind} from '../src/render/nature-art.js';
import {NODE_BOX,nodeKey} from '../src/render/sprites.js';
import {loadGroundedArt,groundedInfo,paintGrounded} from '../src/render/grounded-art.js';
import {shoreAnchor} from '../src/render/terrain.js';
import {TERRAIN} from '../src/core/constants.js';
import {loadDetailArt,detailInfo} from '../src/render/detail-art.js';
describe('Detalhes pintados 43',()=>{
 it('64 recortes carregam com transparência e as árvores conservam a copa após a colheita',async()=>{
  assert.ok((await loadDetailArt()).every(Boolean));
  assert.deepEqual(detailInfo().map(s=>s.cells.length).sort((a,b)=>a-b),[16,24,24]);
  const food=detailInfo().find(s=>s.id==='food');
  for(let col=0;col<6;col++){const a=food.cells[col],b=food.cells[18+col];assert.ok(b.h/a.h>.8&&b.h/a.h<1.2,'altura preservada '+col);}
  for(const info of detailInfo()){
   const img=new Image();img.src=new URL('../art/painted/v43-'+info.id+'.png',import.meta.url);await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let clear=0;for(let i=3;i<d.length;i+=4)clear+=d[i]<8;
   assert.ok(clear/(d.length/4)>.25,info.id+' fundo transparente');
  }
 });
 it('barro, carvão e ferro apresentam três silhuetas distintas por estágio',async()=>{
  await loadNatureArt();const c=document.createElement('canvas');c.width=c.height=120;const x=c.getContext('2d');
  for(const type of ['clay','coalSeam','ironstone'])for(const frac of [1,.7,.4,.1]){
   const hashes=[];for(let variant=0;variant<3;variant++){
    x.clearRect(0,0,120,120);x.save();x.translate(60,60);paintNature(x,type,{frac,variant,theme:'industrial'});x.restore();
    const d=x.getImageData(0,0,120,120).data;let hash=2166136261;for(const v of d)hash=Math.imul(hash^v,16777619);hashes.push(hash);
   }assert.equal(new Set(hashes).size,3,type+' '+frac);
  }
 });
});
describe('Integração pintada 42',()=>{
 it('carrega os 44 recortes e mantém os estágios menores na mesma escala',async()=>{
  assert.ok((await loadGroundedArt()).every(Boolean));
  assert.deepEqual(groundedInfo().map(s=>s.cells.length).sort((a,b)=>a-b),[8,12,24]);
  const c=document.createElement('canvas');c.width=128;c.height=100;const x=c.getContext('2d');
  const area=index=>{x.clearRect(0,0,128,100);x.save();x.translate(64,80);assert.ok(paintGrounded(x,'regional-trees',index,54,72,3,'nihon'));x.restore();const d=x.getImageData(0,0,128,100).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>80;return n;};
  for(let col=0;col<6;col++)assert.ok(area(col)>area(18+col)*1.8,'toco não amplia '+col);
 });
 it('margem se ancora na água e libera acessos a vaus e construções',()=>{
  const m={w:12,h:12,terrain:new Uint8Array(144).fill(TERRAIN.PLAIN),occ:new Int32Array(144)};
  assert.equal(shoreAnchor(m,5,5),null);m.terrain[5*12+6]=TERRAIN.WATER;
  const a=shoreAnchor(m,5,5);assert.ok(a&&a.x>5.9&&a.x<6&&a.y===5.5);
  m.terrain[7*12+5]=TERRAIN.FORD;assert.equal(shoreAnchor(m,5,5),null);
  m.terrain[7*12+5]=TERRAIN.PLAIN;m.occ[6*12+4]=1;assert.equal(shoreAnchor(m,5,5),null);
 });
});
describe('Recursos e vegetação pintados',()=>{
 it('nenhum recurso pintado possui fundo opaco',async()=>{
  await loadNatureArt();for(const id of Object.keys(natureInfo())){
   const img=new Image();img.src=new URL('../art/painted/nature-'+id+'.png',import.meta.url);await img.decode();
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d');x.drawImage(img,0,0);
   const d=x.getImageData(0,0,c.width,c.height).data;let clear=0;for(let i=3;i<d.length;i+=4)if(d[i]<8)clear++;
   assert.above(clear/(d.length/4),.2,id);c.width=c.height=1;
  }
 });
 it('carrega três variações e quatro níveis de cada recurso',async()=>{
  assert.ok((await loadNatureArt()).every(Boolean));
  for(const s of Object.values(natureInfo())){assert.equal(s.cells.length,12);assert.ok(s.cells.every(c=>c.r>c.l&&c.b>c.t));}
 });
 it('recursos, esgotamento e copas ficam dentro da área de desenho',()=>{
  for(const [type,theme] of [['coalSeam','industrial'],['ironstone','industrial'],['fruit','nihon'],['tree','industrial'],['tree','coast'],['clay','banco'],['palm','coast']])for(const frac of [1,.7,.4,.1])for(let variant=0;variant<9;variant++){
   const c=document.createElement('canvas');c.width=c.height=200;const x=c.getContext('2d');x.translate(100,100);assert.ok(paintNature(x,type,{theme,frac,variant}));
   const d=x.getImageData(0,0,200,200).data,b=NODE_BOX[type];let escaped=0;
   for(let y=0;y<200;y++)for(let xx=0;xx<200;xx++)if(d[(y*200+xx)*4+3]>100&&(xx<100+b.x0||xx>100+b.x1||y<100+b.y0||y>100+b.y1))escaped++;
   assert.equal(escaped,0,type+' '+theme+' '+frac+' '+variant);
  }
 });
 it('cache distingue biomas e a transição exata do esgotamento',()=>{
  assert.ok(nodeKey({type:'tree'},{theme:'coast',frac:1})!==nodeKey({type:'tree'},{theme:'industrial',frac:1}));
  assert.ok(nodeKey({type:'coalSeam'},{frac:.751})!==nodeKey({type:'coalSeam'},{frac:.75}));
  assert.equal(natureKind('tree','coast'),'tropical');assert.equal(natureKind('tree','nihon'),'temperate');
 });
});

describe('Paisagem pintada 41',()=>{
 it('wetlands and ridges have complete transparent cells within their drawing bounds',async()=>{
  assert.ok((await loadLandscapeArt()).every(Boolean));
  assert.deepEqual(landscapeInfo().map(s=>s.cells).sort((a,b)=>a-b),[8,8,8,12,12,16]);
  for(const info of landscapeInfo())for(let v=0;v<info.cells;v++){
   const c=document.createElement('canvas');c.width=c.height=200;const x=c.getContext('2d');x.translate(100,150);
   assert.ok(paintLandscape(x,info.id,v,120,100,0));const d=x.getImageData(0,0,200,200).data;let ink=0,out=0;
   for(let y=0;y<200;y++)for(let xx=0;xx<200;xx++)if(d[(y*200+xx)*4+3]>80){ink++;if(xx<39||xx>161||y<49||y>151)out++;}
   assert.above(ink,100);assert.equal(out,0);
  }
 });
});

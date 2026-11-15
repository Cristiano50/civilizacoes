import {describe,it,assert} from './harness.js';
import {loadPaintedArt,paintPaintedBuilding,paintedBuildingMetrics,paintedAnchors,setPaintedArchitectures,paintedInfo} from '../src/render/painted-art.js';
import {buildingKey} from '../src/render/sprites.js';
import {bodyHeight} from '../src/render/body-scale.js';

function signature(type,size,o,city){
 const c=document.createElement('canvas');c.width=360;c.height=300;
 const x=c.getContext('2d');x.translate(180,200);
 assert.ok(paintPaintedBuilding(x,{type,size,city},o));
 return c.toDataURL();
}
describe('Construções especiais e plantações pintadas',()=>{
 it('construções de banco têm seis estados pintados distintos',async()=>{
  await setPaintedArchitectures(['banco']);
  for(const type of ['center','house','granary','city','barracks','storehouse','market','mosque','tablethouse','workshop','shrine','quay']){
   const states=[{complete:false,progress:.1},{complete:false,progress:.5},{complete:false,progress:.9},{complete:true,dmg:0},{complete:true,dmg:1},{complete:true,dmg:2}];
   assert.equal(new Set(states.map(s=>signature(type,3,{arch:'banco',...s}))).size,6,type);
  }
 });
 it('a haste da lança não reduz o tamanho medido do corpo',()=>{
  const pixels=new Uint8ClampedArray(40*80*4),cell={sx:0,sy:0,l:0,r:39,t:0,b:79};
  for(let y=30;y<70;y++)for(let x=12;x<28;x++)pixels[(y*40+x)*4+3]=255;
  const body=bodyHeight(pixels,40,cell);for(let y=0;y<70;y++)pixels[(y*40+30)*4+3]=255;
  assert.equal(bodyHeight(pixels,40,cell),body);assert.equal(body,40);
 });
 it('mina, porto, vila e cidade arrasada continuam distinguíveis',async()=>{
  await setPaintedArchitectures(['industrial']);
  const o={arch:'industrial',complete:true,dmg:0};
  const results=['town','colliery','port'].map(kind=>signature('city',4,o,{kind}));
  assert.equal(new Set(results).size,3);
  assert.ok(signature('city',4,{...o,razed:true},{kind:'town'})!==results[0]);
  assert.ok(buildingKey({type:'city',size:4},{...o,cityVariant:10})!==buildingKey({type:'city',size:4},{...o,cityVariant:20}));
 });
 it('preparo, campo produtivo, dano e salinização não usam a mesma imagem',async()=>{
  for(const arch of ['industrial','nihon','coast','banco','feitoria']){
   await setPaintedArchitectures([arch]);
   const o={arch,complete:true,dmg:0,salt:0};
   const states=[o,{...o,complete:false,progress:.1},{...o,complete:false,progress:.5},{...o,dmg:1},{...o,dmg:2},{...o,salt:.25},{...o,salt:.75}];
   assert.equal(new Set(states.map(s=>signature('farm',2,s))).size,states.length,arch);
   assert.ok(!paintedAnchors('farm',2,arch).fire,arch+' não deve receber fogo de telhado');
  }
 });
 it('trocar região carrega também as variantes e libera as anteriores',async()=>{
  await setPaintedArchitectures(['industrial']);
  assert.ok(paintedInfo()['industrial-city-colliery']);assert.ok(paintedInfo()['industrial-city-port']);
  await setPaintedArchitectures(['banco','feitoria']);
  assert.ok(!paintedInfo()['industrial-city-port']);assert.ok(paintedInfo()['banco-farm']);assert.ok(paintedInfo()['feitoria-farm']);
  await setPaintedArchitectures(['industrial']);
  assert.ok(paintedBuildingMetrics('city',4,{arch:'industrial',cityKind:'port',complete:true}));
 });
 it('duas solicitações da mesma campanha aguardam o mesmo carregamento',async()=>{
  await setPaintedArchitectures(['banco']);
  const first=setPaintedArchitectures(['feitoria']),second=setPaintedArchitectures(['feitoria']);
  assert.equal(first,second);await second;
  assert.ok(paintedInfo()['feitoria-house']);assert.ok(paintedInfo()['feitoria-spearman-attack']);
 });
});

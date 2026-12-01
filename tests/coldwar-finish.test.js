import {describe,it,assert} from './harness.js';
import {loadColdwarArt,loadSettlementArt,coldwarArtInfo,paintColdwarSprite,paintedColdwarThumbnail,paintSettlement,settlementMetrics,settlementThumbnail,coldwarFrame} from '../src/render/coldwar-art.js';
import {modernSettlementEnabled} from '../src/core/appearance.js';
import {selectionHeight} from '../src/render/selection-style.js';
import {buildingBox,buildingKey,rubbleKey} from '../src/render/sprites.js';
import {loadPaintedArt,paintedThumbnail} from '../src/render/painted-art.js';
const canvas=()=>{const c=document.createElement('canvas');c.width=c.height=400;return [c,c.getContext('2d',{willReadFrequently:true})];};
const render=(type,o)=>{const [c,x]=canvas();x.translate(200,200);paintColdwarSprite(x,type,{dir:1,noMarker:true,...o});return c.toDataURL();};
describe('Acabamento pintado — continuidade e assentamentos',()=>{
 it('miniaturas históricas mantêm resolução e margem após o reenquadramento',async()=>{await loadPaintedArt('industrial');for(const type of ['house','workshop','storehouse','quay']){const im=new Image();im.src=paintedThumbnail(type,'industrial',2);await im.decode();assert.equal(im.width,288);const [c,x]=canvas();x.drawImage(im,0,0);const p=x.getImageData(0,0,288,288).data;for(let i=0;i<288;i++)for(const n of [i,287*288+i,i*288,i*288+287])assert.equal(p[n*4+3],0,type);}});
 it('assentamentos carregam apenas as três folhas necessárias antes da era 10',async()=>{assert.ok((await loadSettlementArt()).every(Boolean));assert.equal(Object.keys(coldwarArtInfo()).length,3);assert.ok((await loadColdwarArt()).every(Boolean));});
 it('evolução visual é restrita às partidas livres da era 8 em diante',()=>{const g={s:{eras:true,scenarioId:'free_procedural',players:[null,{era:8}]} };assert.ok(modernSettlementEnabled(g,1));g.s.players[1].era=7;assert.ok(!modernSettlementEnabled(g,1));g.s.players[1].era=10;g.s.scenarioId='campaign_japan';assert.ok(!modernSettlementEnabled(g,1));});
 it('três arquiteturas e seis estados de cada construção cabem nas caixas existentes',()=>{
  for(const type of ['quay','workshop','storehouse'])for(const arch of ['mudbrick','industrial','nihon']){const seen=new Set();for(let state=0;state<6;state++){
   const o={modernSettlement:true,arch,complete:state>=2,progress:state===0?.2:.7,dmg:state===3?1:state===4?2:0,ruin:state===5,hideMarker:true};
   const [c,x]=canvas();x.translate(200,200);assert.ok(paintSettlement(x,{type,size:2},o));seen.add(c.toDataURL());const box=buildingBox(type,2),p=x.getImageData(0,0,400,400).data;let out=0;
   for(let y=0;y<400;y++)for(let xx=0;xx<400;xx++)if(p[(y*400+xx)*4+3]>0&&(xx<200+box.x0||xx>=200+box.x1||y<200+box.y0||y>=200+box.y1))out++;
   assert.equal(out,0,type+'/'+arch+'/'+state);assert.ok(settlementMetrics(type,2,o).top>-40);
  }assert.equal(seen.size,6,type+'/'+arch);}
 });
 it('danos leves e pesados distinguem a plataforma e preservam o foguete',()=>{assert.notEqual(coldwarFrame('launchSite',{complete:true,dmg:1}).index,coldwarFrame('launchSite',{complete:true,dmg:2}).index);for(const dmg of [1,2])assert.notEqual(render('launchSite',{complete:true,dmg}),render('launchSite',{complete:true,dmg,noRocket:true}));});
 it('lançador carregado recebe avarias graduais sem trocar de postura',()=>{for(const raised of [false,true]){const seen=new Set([1,.5,.2].map(integrity=>render('samBattery',{raised,loaded:true,integrity})));assert.equal(seen.size,3);}});
 it('barra do anticarro acompanha preparação, levantamento e prontidão',()=>{assert.equal(selectionHeight('atgm',{anim:'deploy',frame:0}),52);assert.equal(selectionHeight('atgm',{anim:'deploy',frame:3}),42);assert.equal(selectionHeight('atgm',{anim:'ready'}),42);assert.equal(selectionHeight('atgm',{anim:'rise',frame:3}),52);});
 it('retratos aplicam a tinta do time e mantêm margem transparente',async()=>{
  for(const type of ['atgm','battleTank','attackHelicopter','launchSite']){const red=paintedColdwarThumbnail(type,'#cc3333','triangle'),blue=paintedColdwarThumbnail(type,'#3366cc','square');assert.notEqual(red,blue,type);const im=new Image();im.src=red;await im.decode();assert.equal(im.width,288);const [c,x]=canvas();x.drawImage(im,0,0);const p=x.getImageData(0,0,288,288).data;for(let i=0;i<288;i++)for(const n of [i,287*288+i,i*288,i*288+287])assert.equal(p[n*4+3],0,type);}
  assert.notEqual(settlementThumbnail('workshop','nihon','#cc3333'),settlementThumbnail('workshop','nihon','#3366cc'));
 });
 it('cache distingue era e arquitetura para construções e ruínas',()=>{const b={type:'workshop',size:2},o={complete:true,arch:'nihon'};assert.notEqual(buildingKey(b,o),buildingKey(b,{...o,modernSettlement:true}));assert.notEqual(rubbleKey('workshop',2,o),rubbleKey('workshop',2,{...o,modernSettlement:true}));});
});

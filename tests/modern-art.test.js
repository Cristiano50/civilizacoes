import {describe,it,assert} from './harness.js';
import {loadModernArt,modernInfo,modernCell,paintModern,MODERN_LAYOUT} from '../src/render/modern-art.js';
import {personBox,paintPerson} from '../src/render/figures.js';
import {MOTOR_BOX,MOTOR_NODE_BOX,truckKey,armoredCarKey} from '../src/render/motor.js';
import {CANNON_BOX,cannonKey} from '../src/render/cannon.js';
import {buildingBox,buildingKey} from '../src/render/sprites.js';
import {Renderer} from '../src/render/renderer.js';
import {newGame} from './helpers.js';
import {stateHash} from '../src/core/save.js';
import {modernCombatPose,actionCell,atlasRows,atlasColumns,vehicleTurn} from '../src/render/modern-cycle.js';
import {paintCannon} from '../src/render/cannon.js';
import {vehicleCondition,machinePosture,crewOffset,poseMarkerY,smokeOpacity} from '../src/render/modern-continuity.js';
import {vehicleContacts} from '../src/render/contact-shadow.js';
describe('Artes industriais pintadas',()=>{
 it('danos preservam a distinção entre leve, grave e destroço',()=>{
  assert.equal(vehicleCondition({integrity:1}),0);assert.equal(vehicleCondition({integrity:.6}),1);assert.equal(vehicleCondition({integrity:.2}),2);assert.equal(vehicleCondition({integrity:1,destroyed:true}),3);
  assert.ok(truckKey({integrity:.6})!==truckKey({integrity:.2}));assert.ok(armoredCarKey({integrity:1})!==armoredCarKey({integrity:.6}));
 });
 it('metralhadora baixa e recolhe a arma sem atrasar o disparo',()=>{
  const a={};assert.equal(machinePosture(a,true,0),null);
  const lower=machinePosture(a,false,65);assert.equal(lower.anim,'deploy');assert.equal(lower.frame,1);
  assert.equal(machinePosture(a,false,100,1,1).anim,'ready');assert.equal(a.deployAmount,1);
  const lift=machinePosture(a,true,165);assert.equal(lift.anim,'deploy');assert.ok(a.deployAmount<1);
  for(let t=230;t<=490;t+=65)machinePosture(a,true,t);assert.equal(a.deployAmount,0);
 });
 it('marcador acompanha a postura e fumaça perde opacidade em grupos',()=>{
  assert.ok(poseMarkerY('machineGun',{anim:'ready'},28)>poseMarkerY('machineGun',{anim:'walk'},39));
  assert.equal(smokeOpacity(1),.42);assert.ok(smokeOpacity(16)<smokeOpacity(4));
  for(let d=0;d<8;d++){
   const a=crewOffset(d,0,false,true),b=crewOffset(d,1,false,true);assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>25);
   const contacts=vehicleContacts('truck',d,103);assert.equal(contacts.length,4);assert.equal(Math.max(...contacts.map(p=>p.y)),0);
  }
 });
 it('eras antigas não carregam soldados nem veículos industriais',async()=>{
  await loadModernArt(1,[]);assert.deepEqual(Object.keys(modernInfo()),['embassy']);
  await loadModernArt(1,['nihon']);assert.deepEqual(Object.keys(modernInfo()).sort(),['embassy','embassy-nihon']);
 });
 it('todas as folhas declaradas carregam sem poses vazias',async()=>{
  await loadModernArt();const info=modernInfo();assert.equal(Object.keys(info).length,Object.keys(MODERN_LAYOUT).length);let count=0;
  for(const [id,[cols,rows]] of Object.entries(MODERN_LAYOUT)){assert.equal(info[id].cells.length,cols*rows);for(const c of info[id].cells){assert.ok(c.r>c.l&&c.b>c.t,id);count++;}}
  assert.equal(count,Object.values(MODERN_LAYOUT).reduce((n,[c,r])=>n+c*r,0));
 });
 it('novas folhas têm fundo transparente e oito faixas completas',()=>{
  for(const [id,s] of Object.entries(modernInfo())){
   assert.ok(s.cornerAlpha.every(a=>a<=8),id+' fundo opaco: '+s.cornerAlpha);
   if(id.endsWith('-attack')||id.endsWith('-reload')||id.endsWith('-drive')||id.endsWith('-condition')||id.endsWith('-deploy')||id.startsWith('cannon-crew'))assert.ok(s.bands,id+' linhas não separadas');
  }
 });
 it('disparo e recarga percorrem quatro quadros sem mudar a cadência',()=>{
  const seen=new Set();for(let age=0;age<30;age+=.25){const p=modernCombatPose(age,4,30);assert.ok(p.frame>=0&&p.frame<4);seen.add(p.anim+':'+p.frame);}
  assert.equal(seen.size,8);assert.equal(modernCombatPose(30,4,30),null);assert.equal(modernCombatPose(Infinity,4,30),null);
  assert.deepEqual(modernCombatPose(4,4,30),{anim:'attack',frame:2});
 });
 it('recarga NW usa a folha corrigida e não rouba a direção norte',()=>{
  for(const type of ['rifleman','machineGun'])for(const anim of ['attack','reload'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<4;frame++){
   const c=actionCell(type,{anim,dir,frame});assert.ok(modernInfo()[c.id].cells[c.index]);
  }
  assert.deepEqual(actionCell('rifleman',{anim:'reload',dir:5,frame:3}),{id:'rifleman-reload-nw',index:3});
  assert.equal(actionCell('rifleman',{anim:'reload',dir:6}).index,20);
 });
 it('recortes procuram os espaços vazios entre poses deslocadas',()=>{
  const w=100,h=80,p=new Uint8ClampedArray(w*h*4);
  for(const [a,b] of [[8,25],[45,70]])for(let y=a;y<b;y++)for(const [l,r] of [[4,40],[48,91]])for(let x=l;x<r;x++)p[(y*w+x)*4+3]=255;
  const rows=atlasRows(p,w,h,2);assert.ok(rows[1]>25&&rows[1]<45);
  const cols=atlasColumns(p,w,0,rows[1],2);assert.ok(cols[1]>=40&&cols[1]<=48);
 });
 it('transição do veículo termina e não altera a direção da simulação',()=>{
  const a={dir:7};vehicleTurn(a,7,0);assert.equal(vehicleTurn(a,0,100).mix,0);assert.equal(vehicleTurn(a,0,165).mix,1);assert.equal(a.dir,7);
 });
 it('guarnição e embaixadas regionais cabem no cache em todas as ações',()=>{
  const c=document.createElement('canvas');c.width=c.height=400;const x=c.getContext('2d',{willReadFrequently:true});
  const cases=[];for(let dir=0;dir<8;dir++)for(let frame=0;frame<4;frame++)for(const moving of [true,false])cases.push({kind:'cannon',o:{dir,moving,walkFrame:frame,servicing:true,serviceFrame:frame,recoil:frame===2?3:0,noMarker:true}});
  for(const arch of ['industrial','nihon','coast','banco','feitoria'])for(let stage=0;stage<6;stage++)cases.push({kind:'embassy',o:{arch,complete:stage>=3,progress:stage*.4,dmg:stage===4,ruin:stage===5,noMarker:true}});
  for(const a of cases){x.clearRect(0,0,400,400);x.save();x.translate(200,200);a.kind==='cannon'?paintCannon(x,a.o):paintModern(x,a.kind,a.o);x.restore();const box=a.kind==='cannon'?CANNON_BOX:buildingBox('embassy',2),p=x.getImageData(0,0,400,400).data;let outside=0;
   for(let y=0;y<400;y++)for(let xx=0;xx<400;xx++)if(p[(y*400+xx)*4+3]>100&&(xx<200+box.x0||xx>=200+box.x1||y<200+box.y0||y>=200+box.y1))outside++;
   assert.equal(outside,0,JSON.stringify(a));
  }
 });
 it('todas as ações mantêm oito direções, inclusive morte e destroços',()=>{
  for(const type of ['rifleman','machineGun','cannon','armoredCar','truck'])for(let dir=0;dir<8;dir++)for(const anim of ['idle','walk','attack','reload','hurt','die']){
   const cols=MODERN_LAYOUT[type][0];assert.equal(Math.floor(modernCell(type,{dir,anim,frame:5,dying:anim==='die'})/cols),dir);
  }
 });
 it('pinturas permanecem dentro das caixas usadas pelo cache',async()=>{
  await loadModernArt();const c=document.createElement('canvas');c.width=c.height=400;const x=c.getContext('2d',{willReadFrequently:true});
  for(const type of Object.keys(MODERN_LAYOUT).filter(id=>!id.includes('-')))for(let dir=0;dir<8;dir++)for(const state of ['idle','walk','attack','reload','hurt','die','damaged','loaded','deploy','ready']){
   x.clearRect(0,0,400,400);x.save();x.translate(200,200);(type==='rifleman'||type==='machineGun'?paintPerson:paintModern)(x,type,{dir,anim:state,frame:5,dying:state==='die',dmg:state==='damaged',load:state==='loaded',complete:true,noMarker:true});x.restore();
   const b=type==='oilWell'?MOTOR_NODE_BOX.oilWell:type==='embassy'?buildingBox(type,2):type==='cannon'?CANNON_BOX:['truck','armoredCar'].includes(type)?MOTOR_BOX:personBox(state,type);
   const p=x.getImageData(0,0,400,400).data;let outside=0;
   for(let yy=0;yy<400;yy++)for(let xx=0;xx<400;xx++)if(p[(yy*400+xx)*4+3]>100&&(xx<200+b.x0||xx>=200+b.x1||yy<200+b.y0||yy>=200+b.y1))outside++;
   assert.equal(outside,0,`${type} ${dir} ${state}: corte de arte`);
  }
 });
 it('danos, carga e ruína invalidam o desenho em cache',()=>{
  for(const key of [truckKey,armoredCarKey,cannonKey])assert.ok(key({dir:1})!==key({dir:1,dmg:true}));
  assert.ok(truckKey({dir:1})!==truckKey({dir:1,load:true}));
  assert.ok(buildingKey({type:'embassy'},{complete:true})!==buildingKey({type:'embassy'},{complete:true,ruin:true}));
 });
 it('petróleo esgotado, ruína e recarga selecionam estados distintos',()=>{
  assert.equal(modernCell('oilWell',{frac:0}),3);assert.equal(modernCell('oilWell',{frac:1}),0);
  assert.equal(modernCell('embassy',{complete:true}),3);assert.equal(modernCell('embassy',{ruin:true}),5);
  assert.ok(modernCell('rifleman',{anim:'reload'})!==modernCell('rifleman',{anim:'attack'}));
 });
 it('veículos mortos desenham destroços próprios sem mudar a simulação',async()=>{
  const g=await newGame(),before=stateHash(g),c=document.createElement('canvas');c.width=c.height=256;
  const r=new Renderer(c,{t:k=>k},{renderScale:'native'}),keys=[];r.vt=500;
  r.blit=(key,box,paint)=>{keys.push(key);const x=c.getContext('2d');x.save();x.translate(128,128);paint(x);x.restore();};
  r.effects=['cannon','armoredCar','truck'].map(unitType=>({type:'corpse',unitType,owner:1,x:10,y:10,dir:6,t0:0}));
  r.drawGround(g,{revealAll:true,pid:1});assert.equal(keys.length,3);assert.ok(keys.every(k=>k.startsWith('modern-wreck:')));assert.equal(stateHash(g),before);
 });
});


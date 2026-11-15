import {describe,it,assert} from './harness.js';
import {newGame,place} from './helpers.js';
import {removeEntity} from '../src/core/state.js';
import {connectionMask,gateAxis,drawFortification} from '../src/render/fortifications.js';
import {loadExpansionArt} from '../src/render/expansion-art.js';
import {buildingKey,buildingBox,paintBuilding} from '../src/render/sprites.js';
import {stateHash} from '../src/core/save.js';
import {Renderer} from '../src/render/renderer.js';
describe('Muralhas direcionais',()=>{
 it('os quatro vizinhos produzem máscaras diferentes; portões também conectam',async()=>{
  const g=await newGame(),e=place(g,'wall',1,20,20);let mask=0;
  for(const [i,[dx,dy]] of [[1,0],[0,1],[-1,0],[0,-1]].entries()){place(g,i===0?'gate':'wall',1,20+dx,20+dy);mask|=1<<i;assert.equal(connectionMask(g,e),mask);}
 });
 it('não conecta inimigos, diagonais, peças removidas ou vizinhos invisíveis',async()=>{
  const g=await newGame(),e=place(g,'wall',1,20,20);place(g,'wall',2,21,20);place(g,'wall',1,21,21);
  const n=place(g,'gate',1,20,21);assert.equal(connectionMask(g,e),2);assert.equal(connectionMask(g,e,()=>false),0);removeEntity(g,n);assert.equal(connectionMask(g,e),0);
 });
 it('prévia de arraste considera os trechos planejados válidos',async()=>{
  const g=await newGame(),e={x:20,y:20,owner:1};assert.equal(connectionMask(g,e,()=>false,[{x:21,y:20,ok:true},{x:20,y:21,ok:false}]),1);
 });
 it('portões seguem os dois eixos e desempate determinístico',()=>{assert.equal(gateAxis(5),0);assert.equal(gateAxis(10),1);assert.equal(gateAxis(15),0);assert.equal(gateAxis(2),1);});
 it('cache distingue as dezesseis conexões e os eixos do portão',()=>{
  for(const type of ['wall','gate'])assert.equal(new Set(Array.from({length:16},(_,wallMask)=>buildingKey({type,size:1},{complete:true,wallMask}))).size,16);
 });
 it('todas as conexões e estados têm imagem sem sair da caixa',async()=>{
  await loadExpansionArt();const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
  for(const type of ['wall','gate'])for(let mask=0;mask<16;mask++)for(let state=0;state<4;state++){
   x.setTransform(1,0,0,1,128,128);x.clearRect(-128,-128,256,256);
   assert.ok(drawFortification(x,type,{wallMask:mask,complete:state!==1,dmg:state===2?2:0,ruin:state===3}));
   const d=x.getImageData(0,0,256,256).data,box=buildingBox(type,1);let count=0;
   for(let y=0;y<256;y++)for(let xx=0;xx<256;xx++)if(d[(y*256+xx)*4+3]>40){count++;assert.ok(xx-128>=box.x0&&xx-128<=box.x1&&y-128>=box.y0&&y-128<=box.y1,type+' recorte');}
   assert.above(count,100,type+' não vazio');
  }
 });
 it('desenho e consulta não alteram colisão, vida ou estado da partida',async()=>{
  const g=await newGame(),e=place(g,'wall',1,20,20),before=stateHash(g),x=document.createElement('canvas').getContext('2d');
  paintBuilding(x,e,{wallMask:connectionMask(g,e),complete:true,stage:1,hideMarker:true});assert.equal(stateHash(g),before);
 });
 it('névoa conserva a última conexão observada, e a ruína herda essa orientação',async()=>{
  const g=await newGame(),e=place(g,'gate',1,20,20),n=place(g,'wall',1,20,21);
  const c=document.createElement('canvas'),r=new Renderer(c,{},{});r.vt=0;
  const item={e,c:{x:20.5,y:20.5},remembered:false},view={pid:1,revealAll:true,running:true};
  r.drawEntity(g,item,view);assert.equal(r.fortMasks.get(e.id),2);
  removeEntity(g,n);r.drawEntity(g,{...item,remembered:true},{...view,revealAll:false});assert.equal(r.fortMasks.get(e.id),2);
  r.addEffect('ruin',20.5,20.5,{building:'gate',owner:1,id:e.id});assert.equal(r.effects.at(-1).wallMask,2);
  r.drawEntity(g,item,view);assert.equal(r.fortMasks.get(e.id),0);assert.equal(r.effects.at(-1).wallMask,2);
 });
});

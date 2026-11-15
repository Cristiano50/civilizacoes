import {describe,it,assert} from './harness.js';
import {newGame,spawn} from './helpers.js';
import {step,enqueue} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {nearestNavalSpace,navalSpaceFree} from '../src/core/naval-space.js';
import {nearOwnPort,updateNavy} from '../src/core/navy.js';
import {dhowCondition,dhowPose,dhowSinkPose,DHOW_SINK_MS} from '../src/render/dhow-cycle.js';
import {loadDhowArt,dhowArtInfo} from '../src/render/dhow-art.js';
import {paintShip,SHIP_BOX,shipKey} from '../src/render/coast.js';
import {Renderer} from '../src/render/renderer.js';
import {TERRAIN} from '../src/core/constants.js';
const game=()=>newGame({scenario:'in_calicut'});
const ships=g=>[...g.s.entities.values()].filter(u=>u.ship);
describe('Dhow: ciclo completo',()=>{
 it('frotas iniciais ocupam posições distintas em água nas três missões',async()=>{
  for(const scenario of ['in_malacca','in_calicut','in_diu'])for(const seed of [2450,7,99]){const g=await newGame({scenario,seed}),all=ships(g);assert.ok(all.length>=4);
   for(const u of all){assert.equal(g.s.map.terrain[Math.floor(u.y)*g.s.map.w+Math.floor(u.x)],TERRAIN.WATER);for(const v of all)if(v.id>u.id)assert.ok(Math.hypot(u.x-v.x,u.y-v.y)>=1.15,'cascos sobrepostos');}
  }
 });
 it('reservar uma posição muda a próxima vaga, sem alterar a ocupação do mapa',async()=>{
  const g=await game(),u=ships(g)[0],occ=Array.from(g.s.map.occ),p=nearestNavalSpace(g,u.x,u.y);assert.ok(p);spawn(g,'dhow',1,p.x+.5,p.y+.5);assert.equal(navalSpaceFree(g,p.x,p.y),false);const q=nearestNavalSpace(g,p.x,p.y);assert.ok(q);assert.ok(p.x!==q.x||p.y!==q.y);assert.deepEqual(Array.from(g.s.map.occ),occ);
 });
 it('o dhow navega até água livre, sem atravessar a terra',async()=>{
  const g=await game(),u=ships(g).find(u=>u.owner===1),p=nearestNavalSpace(g,u.x+4,u.y+4);const start={x:u.x,y:u.y};enqueue(g,{type:'move',player:1,unitIds:[u.id],x:p.x+.5,y:p.y+.5});
  for(let i=0;i<120;i++){step(g);assert.equal(g.s.map.terrain[Math.floor(u.y)*g.s.map.w+Math.floor(u.x)],TERRAIN.WATER);}assert.ok(Math.hypot(u.x-start.x,u.y-start.y)>1);
 });
 it('preparação, disparo e recuperação seguem os ticks e param com ordem de movimento',async()=>{
  const g=await game(),u=ships(g)[0],v=ships(g).find(v=>v.owner!==u.owner);u.order={type:'attack',target:v.id};u.atkT=100;u.path=null;const a={dist:0,dir:0};
  for(const [age,phase]of [[0,1],[3,2],[5,3]]){g.s.tick=100+age;const before=stateHash(g);assert.equal(dhowPose(g,u,a,age*100).attack,phase);assert.equal(stateHash(g),before);}
  u.order={type:'move',x:u.x+2,y:u.y};assert.equal(dhowPose(g,u,a,600).attack,0);
 });
 it('vela e esteira dependem de deslocamento, e o relógio pausado conserva a pose',async()=>{
  const g=await game(),u=ships(g)[0],a={dist:0,dir:1};assert.equal(dhowPose(g,u,a,0).wake,false);a.dist=1;const p=dhowPose(g,u,a,100);assert.equal(p.wake,true);assert.deepEqual(dhowPose(g,u,a,100),p);assert.equal(dhowPose(g,u,a,500).wake,false);
 });
 it('dano recebido reage e o reparo recupera vida no porto sem mudar a taxa',async()=>{
  const g=await game(),u=ships(g).find(u=>u.owner===1),a={dist:0,dir:0};assert.ok(nearOwnPort(g,u));dhowPose(g,u,a,0);u.hp=40;g.s.tick++;assert.ok(dhowPose(g,u,a,100).hit>0);assert.equal(dhowCondition(g,u).damage,2);assert.ok(dhowCondition(g,u).repairing);
  updateNavy(g,()=>{throw Error('morte indevida')});assert.equal(u.hp,42.5);u.hp=g.data.units.dhow.hp;assert.equal(dhowCondition(g,u).repairing,false);
 });
 it('salvar durante o combate mantém o resultado da simulação',async()=>{
  const g=await game(),u=ships(g).find(u=>u.owner===1),v=ships(g).find(u=>u.owner===2);v.x=u.x+2;v.y=u.y+2;u.order={type:'attack',target:v.id};for(let i=0;i<25;i++)step(g);const copy=deserialize(g.data,serialize(g));for(let i=0;i<80;i++){step(g);step(copy);}assert.equal(stateHash(g),stateHash(copy));
 });
 it('64 quadros têm margem e cabem no cache em todas as direções',async()=>{
  assert.ok(await loadDhowArt());const info=dhowArtInfo();assert.equal(info.cells.length,64);for(const c of info.cells){assert.ok(c.w>10&&c.h>10);assert.ok(c.l>c.sx&&c.t>c.sy&&c.r<c.sx+c.sw-1&&c.b<c.sy+c.sh-1,'quadro cortado');}
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const x=canvas.getContext('2d');for(let dir=0;dir<8;dir++)for(let frame=0;frame<3;frame++)for(const damage of [0,1,2]){
   x.clearRect(0,0,256,256);x.save();x.translate(128,128);paintShip(x,{kind:'dhow',dir,frame,damage});x.restore();const d=x.getImageData(0,0,256,256).data;for(let y=0;y<256;y++)for(let xx=0;xx<256;xx++)if(d[(y*256+xx)*4+3]>40)assert.ok(xx>=128+SHIP_BOX.x0&&xx<128+SHIP_BOX.x1&&y>=128+SHIP_BOX.y0&&y<128+SHIP_BOX.y1,'corte do casco');
  }
 });
 it('naufrágio preserva rumo e local, respeita névoa e desaparece no prazo',async()=>{
  await loadDhowArt();const g=await game(),u=ships(g)[0],c=document.createElement('canvas'),r=new Renderer(c,{t:k=>k},{});r.anim.set(u.id,{dir:7,x:u.x+.1,y:u.y+.2});r.addEffect('dhowSink',u.x,u.y,{id:u.id,owner:u.owner});const f=r.effects[0];assert.equal(f.dir,7);assert.equal(f.x,u.x+.1);
  let draws=0;r.ctx.drawImage=()=>draws++;g.s.players[1].visible.fill(0);r.drawEffects(g,{pid:1});assert.equal(draws,0);r.drawEffects(g,{pid:1,revealAll:true});assert.ok(draws>0);r.vt=DHOW_SINK_MS+1;r.drawEffects(g,{pid:1,revealAll:true});assert.equal(r.effects.length,0);assert.equal(dhowSinkPose(DHOW_SINK_MS).alpha,0);
 });
 it('chaves distinguem navegação e danos sem incluir tempo contínuo',()=>{const base={kind:'dhow',dir:0};assert.notEqual(shipKey({...base,frame:1}),shipKey({...base,frame:2}));assert.notEqual(shipKey({...base,damage:0}),shipKey({...base,damage:2}));});
});

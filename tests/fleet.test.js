import {describe,it,assert} from './harness.js';
import {newGame,spawn} from './helpers.js';
import {step,enqueue} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {nearOwnPort,updateNavy} from '../src/core/navy.js';
import {nearestNavalSpace} from '../src/core/naval-space.js';
import {dhowPose,dhowCondition,DHOW_SINK_MS} from '../src/render/dhow-cycle.js';
import {loadFleetArt,fleetArtInfo} from '../src/render/fleet-art.js';
import {paintShip,SHIP_BOX,shipKey} from '../src/render/coast.js';
import {Renderer} from '../src/render/renderer.js';
describe('Frota: ciclos direcionais',()=>{
 for(const kind of ['prau','nau','junk']){
  it(kind+': 64 poses completas, transparentes e dentro do cache',async()=>{
   assert.ok(await loadFleetArt());const info=fleetArtInfo(kind);assert.equal(info.cells.length,64);
   for(const c of info.cells){assert.ok(c.w>10&&c.h>10);assert.ok(c.l>c.sx&&c.t>c.sy&&c.r<c.sx+c.sw-1&&c.b<c.sy+c.sh-1,'mastro ou casco cortado');}
   const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const x=canvas.getContext('2d',{willReadFrequently:true});
   for(let dir=0;dir<8;dir++)for(let col=0;col<8;col++){
    const o={kind,dir,color:'#d65243',frame:col<3?col:0,attack:col>=3&&col<=5?col-2:0,repairing:col===6,damage:col===7?2:0,cross:kind==='nau'};
    x.clearRect(0,0,256,256);x.save();x.translate(128,128);paintShip(x,o);x.restore();const d=x.getImageData(0,0,256,256).data;
    for(let y=0;y<256;y++)for(let xx=0;xx<256;xx++)if(d[(y*256+xx)*4+3]>40)assert.ok(xx>=128+SHIP_BOX.x0&&xx<128+SHIP_BOX.x1&&y>=128+SHIP_BOX.y0&&y<128+SHIP_BOX.y1,'pose fora do cache');
    assert.equal(d[(20*256+20)*4+3],0);
   }
   assert.notEqual(shipKey({kind,attack:1}),shipKey({kind,attack:2}));assert.notEqual(shipKey({kind,frame:0}),shipKey({kind,frame:1}));
  });
  it(kind+': navega em água, pausa a pose e repara no porto',async()=>{
   const g=await newGame({scenario:'in_calicut'}),home=[...g.s.entities.values()].find(e=>e.ship&&e.owner===1),p=nearestNavalSpace(g,home.x,home.y),u=spawn(g,kind,1,p.x+.5,p.y+.5),a={dir:1,dist:0};
   assert.ok(nearOwnPort(g,u));u.hp-=10;assert.ok(dhowCondition(g,u).repairing);const hp=u.hp;updateNavy(g,()=>{throw Error('morte inesperada')});assert.equal(u.hp,hp+2.5);
   dhowPose(g,u,a,0);a.dist=1;const pose=dhowPose(g,u,a,100);assert.ok(pose.wake);assert.deepEqual(dhowPose(g,u,a,100),pose);assert.equal(dhowPose(g,u,a,500).wake,false);
   const end=nearestNavalSpace(g,u.x+4,u.y+4),start={x:u.x,y:u.y};enqueue(g,{type:'move',player:1,unitIds:[u.id],x:end.x+.5,y:end.y+.5});for(let i=0;i<100;i++){step(g);assert.equal(g.s.map.terrain[Math.floor(u.y)*g.s.map.w+Math.floor(u.x)],1);}assert.ok(Math.hypot(u.x-start.x,u.y-start.y)>1);
  });
  it(kind+': preparação, disparo, recuperação e salvamento seguem a arma',async()=>{
   const g=await newGame({scenario:'in_calicut'}),home=[...g.s.entities.values()].find(e=>e.ship&&e.owner===1),u=spawn(g,kind,1,home.x,home.y),v=spawn(g,'dhow',2,home.x+2,home.y+2);u.order={type:'attack',target:v.id};u.atkT=100;const a={dist:0,dir:0},shot=g.data.units[kind].shot;
   for(const [age,phase]of [[0,1],[shot.release,2],[shot.release+1,3]]){g.s.tick=100+age;const hash=stateHash(g);assert.equal(dhowPose(g,u,a,age*100).attack,phase);assert.equal(stateHash(g),hash);}
   g.s.tick=0;u.atkT=-100;let released;
   for(let i=0;i<60;i++){step(g);released||=g.events.find(e=>e.type==='arrowReleased'&&e.sourceType===kind);}
   assert.ok(released,'arma não disparou');assert.equal(released.effect,shot.effect);assert.equal(released.duration,(shot.impact-shot.release)*100);
   const copy=deserialize(g.data,serialize(g));for(let i=0;i<40;i++){step(g);step(copy);}assert.equal(stateHash(g),stateHash(copy));
  });
  it(kind+': naufrágio mantém arte, rumo, névoa e prazo',async()=>{
   await loadFleetArt();const g=await newGame({scenario:'in_calicut'}),r=new Renderer(document.createElement('canvas'),{t:k=>k},{});r.anim.set(123,{dir:6,x:20,y:20});r.addEffect('dhowSink',20,20,{id:123,owner:1,shipKind:kind});assert.equal(r.effects[0].shipKind,kind);assert.equal(r.effects[0].dir,6);
   let draws=0;r.ctx.drawImage=()=>draws++;g.s.players[1].visible.fill(0);r.drawEffects(g,{pid:1});assert.equal(draws,0);r.drawEffects(g,{pid:1,revealAll:true});assert.ok(draws>0);r.vt=DHOW_SINK_MS+1;r.drawEffects(g,{pid:1,revealAll:true});assert.equal(r.effects.length,0);
  });
 }
 it('canhão e pedra mantêm o efeito durante seu tempo de voo',async()=>{
  const g=await newGame({scenario:'in_calicut'}),r=new Renderer(document.createElement('canvas'),{t:k=>k},{});for(const [type,duration]of [['cannon',500],['stone',400]])r.addEffect(type,20,20,{x1:22,y1:22,duration});r.vt=350;r.drawEffects(g,{revealAll:true});assert.equal(r.effects.length,2);r.vt=450;r.drawEffects(g,{revealAll:true});assert.equal(r.effects.length,1);assert.equal(r.effects[0].type,'cannon');r.vt=501;r.drawEffects(g,{revealAll:true});assert.equal(r.effects.length,0);
 });
});

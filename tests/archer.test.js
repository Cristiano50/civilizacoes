import {describe,it,assert} from './harness.js';
import {newGame,spawn} from './helpers.js';
import {removeEntity} from '../src/core/state.js';
import {updateFog} from '../src/core/systems.js';
import {step,runTicks} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {loadUnitArt,drawArcher} from '../src/render/villager.js';
import {cityCondition} from '../src/ui/kingdom.js';
async function scene(){
 const g=await newGame({scenario:'ak_sargon'});
 for(const e of [...g.s.entities.values()])if(e.kind==='unit')removeEntity(g,e);
 const u=spawn(g,'archer',1,20,20),target=spawn(g,'worker',2,24,20);
 u.order={type:'attack',target:target.id};updateFog(g);step(g);return {g,u,target};
}
describe('Arqueiro e reino',()=>{
 it('dano só chega depois da preparação e do voo, uma vez por flecha',async()=>{
  const {g,target}=await scene();assert.equal(target.hp,40);assert.equal(g.s.projectiles.length,1);
  runTicks(g,3);assert.equal(target.hp,40);assert.equal(g.events.filter(e=>e.type==='arrowReleased').length,1);
  runTicks(g,2);assert.equal(target.hp,40);step(g);assert.equal(target.hp,35);
  assert.equal(g.events.filter(e=>e.type==='meleeCombatHit'&&e.target===target.id).length,1);
 });
 it('ordem de movimento cancela a preparação, sem flecha fantasma',async()=>{
  const {g,u,target}=await scene();u.order={type:'move',x:18,y:18};runTicks(g,7);assert.equal(target.hp,40);assert.equal(g.s.projectiles.length,0);
 });
 it('flecha em voo persiste após morte do arqueiro',async()=>{
  const {g,u,target}=await scene();runTicks(g,3);removeEntity(g,u);runTicks(g,3);assert.equal(target.hp,35);
 });
 it('alvo convertido não recebe dano da antiga ordem',async()=>{
  const {g,target}=await scene();runTicks(g,3);target.owner=1;runTicks(g,3);assert.equal(target.hp,40);
 });
 it('salvar durante o voo conserva o resultado e o estado',async()=>{
  const {g}=await scene();runTicks(g,3);const copy=deserialize(g.data,serialize(g));runTicks(g,60);runTicks(copy,60);assert.equal(stateHash(g),stateHash(copy));
 });
 it('golpe fatal tem um único evento de morte',async()=>{
  const {g,target}=await scene();target.hp=5;runTicks(g,6);assert.ok(!g.s.entities.has(target.id));assert.equal(g.events.filter(e=>e.type==='death'&&e.id===target.id).length,1);
 });
 it('folhas de marcha, ataque e morte desenham todas as oito direções',async()=>{
  await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  for(const anim of ['walk','attack','die'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<(anim==='walk'?12:6);frame++){
   x.setTransform(1,0,0,1,64,64);x.clearRect(-64,-64,128,128);
   assert.ok(drawArcher(x,{faction:'lagash',dir,anim,frame}),'folha '+anim);
   const d=x.getImageData(0,0,128,128).data;assert.above(d.filter((v,i)=>i%4===3&&v>100).length,40,'figura visível');
  }
 });
 it('painel mostra tendência positiva com guarnição e negativa sem ela',async()=>{
  const g=await newGame({scenario:'ak_sargon'}),city=[...g.s.entities.values()].find(e=>e.city&&e.owner===1);
  for(const e of [...g.s.entities.values()])if(e.kind==='unit')removeEntity(g,e);
  assert.ok(cityCondition(g,city).falling);spawn(g,'spearman',1,city.x-1,city.y);spawn(g,'spearman',1,city.x,city.y-1);
  assert.ok(cityCondition(g,city).drift>0);city.city.loyalty=10;assert.ok(cityCondition(g,city).risk);
 });
});


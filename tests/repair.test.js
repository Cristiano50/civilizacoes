import {describe,it,assert} from './harness.js';
import {repairScenario} from './repair-scenario.js';
import {repairStage,repairDock,repairCondition} from '../src/render/repair.js';
import {step,runTicks} from '../src/core/sim.js';
import {stateHash,serialize,deserialize} from '../src/core/save.js';
import {removeEntity,distTo} from '../src/core/state.js';
import {repairFullCost} from '../src/core/rules.js';
import {productionActivity} from '../src/render/activity.js';
import {spawn,place} from './helpers.js';
import {isPassable} from '../src/core/pathfinding.js';
describe('Ciclo de reparo do aldeão',()=>{
  it('aproxima, repara, paga só o dano e conclui uma vez',async()=>{
    const {g,u,site}=await repairScenario(),before={...g.s.players[1].resources},cost=repairFullCost(g,site),stages=new Set();
    runTicks(g,1);for(let i=0;i<900;i++){stages.add(repairStage(g,u));step(g);}
    for(const s of ['approach','work','done'])assert.ok(stages.has(s),s);
    assert.equal(repairCondition(g,site),100);assert.equal(u.order,null);
    for(const r of Object.keys(cost))assert.atMost(Math.abs(before[r]-g.s.players[1].resources[r]-cost[r]*.6),1e-7);
    assert.equal(g.events.filter(e=>e.type==='buildingRepaired').length,1);
  });
  it('ataque interrompe a pose imediatamente e o reparo retoma depois da espera',async()=>{
    const {g,u,site}=await repairScenario();for(let i=0;i<500&&repairStage(g,u)!=='work';i++)step(g);
    site.hitT=g.s.tick;const hp=site.hp;assert.equal(repairStage(g,u),'waiting');runTicks(g,30);assert.equal(site.hp,hp);assert.equal(repairStage(g,u),'waiting');
    runTicks(g,30);assert.above(site.hp,hp);assert.equal(repairStage(g,u),'work');assert.ok(!productionActivity(g).has(site.id));
  });
  it('salvar durante o reparo preserva custo, vida e conclusão',async()=>{
    const {g,u}=await repairScenario();for(let i=0;i<500&&repairStage(g,u)!=='work';i++)step(g);
    const h=deserialize(g.data,serialize(g));runTicks(g,900);runTicks(h,900);assert.equal(stateHash(g),stateHash(h));
  });
  it('dois aldeões concluem juntos sem duplicar a indicação',async()=>{
    const {g,site}=await repairScenario(),v=spawn(g,'worker',1,24,24);v.order={type:'repair',target:site.id};runTicks(g,900);
    assert.equal(g.events.filter(e=>e.type==='buildingRepaired').length,1);
  });
  it('sem materiais para, avisa e não emite conclusão',async()=>{
    const {g,u,site}=await repairScenario();g.s.players[1].resources.wood=g.s.players[1].resources.clay=0;const hp=site.hp;runTicks(g,300);
    assert.equal(site.hp,hp);assert.equal(u.order,null);assert.equal(repairStage(g,u),null);assert.ok(g.events.some(e=>e.key==='msg.repairNoRes'));assert.ok(!g.events.some(e=>e.type==='buildingRepaired'));
  });
  it('alvo removido, cancelamento e morte não mantêm o maço ativo',async()=>{
    const {g,u,site}=await repairScenario();removeEntity(g,site);assert.equal(repairStage(g,u),'unavailable');u.order=null;assert.equal(repairStage(g,u),null);
    u.order={type:'repair',target:site.id};u.dead=true;assert.equal(repairStage(g,u),null);
  });
  it('aproximação visual respeita obstáculos, pausa e estado da partida',async()=>{
    const {g,u,site}=await repairScenario();u.x=site.x-.7;u.y=site.y+.5;u.workT=g.s.tick;u.path=null;
    const hash=stateHash(g),p={x:u.x,y:u.y},s={};repairDock(g,u,p,s,0);const q=repairDock(g,u,p,s,500);
    assert.atMost(distTo(q.x,q.y,site),.1);assert.ok(isPassable(g.s.map,Math.floor(q.x),Math.floor(q.y),u.owner));assert.deepEqual(repairDock(g,u,p,s,500),q);assert.equal(stateHash(g),hash);
    place(g,'wall',2,site.x-1,site.y);assert.deepEqual(repairDock(g,u,p,{},600),p);
  });
  it('terminado um tramo, segue ao vizinho e sinaliza cada reparo',async()=>{
    const {g,u,site}=await repairScenario();removeEntity(g,site);const a=place(g,'wall',1,25,22),b=place(g,'wall',1,26,22);a.hp=b.hp=200;u.order={type:'repair',target:a.id};runTicks(g,900);
    assert.equal(repairCondition(g,a),100);assert.equal(repairCondition(g,b),100);assert.equal(g.events.filter(e=>e.type==='buildingRepaired').length,2);
  });
});

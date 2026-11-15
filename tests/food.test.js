import {describe,it,assert} from './harness.js';
import {foodScenario} from './food-scenario.js';
import {foodStage,foodDock} from '../src/render/food.js';
import {step,runTicks} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {place} from './helpers.js';
import {loadUnitArt,drawVillager} from '../src/render/villager.js';
import {productionActivity} from '../src/render/activity.js';
describe('Ciclo de alimentos',()=>{
  it('colhe em uma fazenda, entrega e não simula produção durante o transporte',async()=>{
    const {g,u}=await foodScenario();step(g);const b=place(g,'pasture',1,25,26);
    u.path=null;u.order={type:'gather',res:'food',target:b.id};let delivery=false,worked=false;
    for(let i=0;i<2000;i++){step(g);if(foodStage(g,u)==='work')worked=true;if(u.order?.phase==='drop')assert.ok(!productionActivity(g).has(b.id));if(g.events.some(e=>e.type==='resourceDelivered'&&e.id===u.id)){delivery=true;break;}g.events=[];}
    assert.ok(worked);assert.ok(delivery);
  });
  it('aproxima, colhe, entrega alimentos e volta ao recurso',async()=>{
    const {g,u}=await foodScenario(),stages=new Set();let delivery;
    for(let i=0;i<1800;i++){step(g);stages.add(foodStage(g,u));const ev=g.events.find(e=>e.type==='resourceDelivered'&&e.id===u.id);if(ev){assert.equal(ev.res,'food');assert.above(ev.amount,0);delivery=ev;}g.events=[];if(delivery&&foodStage(g,u)==='work')break;}
    for(const s of ['approach','work','haul','return'])assert.ok(stages.has(s),s);
    assert.ok(delivery);assert.equal(foodStage(g,u),'work');
  });
  it('salvar durante o transporte preserva a economia e o retorno',async()=>{
    const {g,u}=await foodScenario();for(let i=0;i<1800&&u.order?.phase!=='drop';i++)step(g);
    assert.equal(u.order.phase,'drop');const h=deserialize(g.data,serialize(g));runTicks(g,600);runTicks(h,600);assert.equal(stateHash(g),stateHash(h));
  });
  it('produção sem rendimento fica pausada e ordens canceladas param a pose',async()=>{
    const {g,u}=await foodScenario(),b=place(g,'orchard',1,30,30);b.since=g.s.tick;
    u.x=b.x+.5;u.y=b.y+.5;u.path=null;u.workT=g.s.tick;u.order={type:'gather',res:'food',target:b.id};
    assert.equal(foodStage(g,u),'waiting');u.order.phase='drop';assert.equal(foodStage(g,u),'haul');u.order=null;assert.equal(foodStage(g,u),null);
  });
  it('ajuste visual não altera a partida e congela com o relógio',async()=>{
    const {g,u}=await foodScenario();for(let i=0;i<1000&&foodStage(g,u)!=='work';i++)step(g);
    assert.equal(foodStage(g,u),'work');const hash=stateHash(g),s={},p={x:u.x,y:u.y};foodDock(g,u,p,s,0);const q=foodDock(g,u,p,s,500);
    assert.deepEqual(foodDock(g,u,p,s,500),q);assert.equal(stateHash(g),hash);
  });
  it('colheita e cesta têm poses nas oito direções das duas cidades',async()=>{
    await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
    for(const faction of ['lagash','umma'])for(let dir=0;dir<8;dir++)for(const tool of ['sickle','harvest'])for(const anim of ['work','walk'])for(let frame=0;frame<6;frame++){
      x.setTransform(1,0,0,1,64,80);x.clearRect(-64,-80,128,128);assert.ok(drawVillager(x,{faction,dir,anim,frame,tool,carry:anim==='walk'?'food':null}));assert.ok(x.getImageData(0,0,128,128).data.some((v,i)=>i%4===3&&v>100));
    }
  });
});

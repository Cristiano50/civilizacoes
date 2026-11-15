import {describe,it,assert} from './harness.js';
import {clayScenario} from './clay-scenario.js';
import {clayDock,clayStage} from '../src/render/clay.js';
import {workPose,walkPose} from '../src/render/woodcutting.js';
import {step} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {removeEntity,distTo} from '../src/core/state.js';
import {place,spawn} from './helpers.js';
import {enqueue} from '../src/core/sim.js';
import {isPassable} from '../src/core/pathfinding.js';
import {loadUnitArt,drawVillager} from '../src/render/villager.js';
describe('Ciclo de barro do aldeão',()=>{
  it('jazida ausente ou vazia não mantém a extração; morte cancela a apresentação',async()=>{
    const {g,u,tree}=await clayScenario();step(g);u.path=null;u.x=tree.x-.1;u.y=tree.y+.5;u.workT=g.s.tick;
    assert.equal(clayStage(g,u),'work');tree.amount=0;assert.equal(clayStage(g,u),'search');
    removeEntity(g,tree);assert.equal(clayStage(g,u),'search');u.dead=true;assert.equal(clayStage(g,u),null);
  });
  it('vai, corta, transporta, entrega exatamente uma carga e retorna à jazida',async()=>{
    const {g,u,tree}=await clayScenario(),before=g.s.players[1].resources.clay,stages=new Set();let delivered=null,returned=false;
    for(let i=0;i<1600;i++){
      const x=u.x,y=u.y;step(g);stages.add(clayStage(g,u));
      assert.ok(isPassable(g.s.map,Math.floor(u.x),Math.floor(u.y),u.owner));
      assert.atMost(Math.hypot(u.x-x,u.y-y),.23,'sem teletransporte');
      const ev=g.events.find(e=>e.type==='resourceDelivered'&&e.id===u.id);
      if(ev&&!delivered){delivered=ev;assert.atMost(Math.abs(g.s.players[1].resources.clay-before-ev.amount),1e-8);assert.equal(u.carry,null);}
      if(delivered&&clayStage(g,u)==='work'){returned=true;break;}
      g.events=[];
    }
    for(const s of ['approach','work','haul','return'])assert.ok(stages.has(s),s);
    assert.ok(delivered&&returned);assert.equal(u.order.target,tree.id);assert.above(delivered.amount,0);
  });
  it('salvar durante o transporte não duplica a entrega nem altera o retorno',async()=>{
    const {g,u}=await clayScenario();for(let i=0;i<1200&&u.order?.phase!=='drop';i++)step(g);
    assert.equal(u.order.phase,'drop');const restored=deserialize(g.data,serialize(g));
    let a=0,b=0;g.events=[];
    for(let i=0;i<600;i++){
      step(g);step(restored);
      a+=g.events.filter(e=>e.type==='resourceDelivered').reduce((s,e)=>s+e.amount,0);
      b+=restored.events.filter(e=>e.type==='resourceDelivered').reduce((s,e)=>s+e.amount,0);
      g.events=[];restored.events=[];
    }
    assert.above(a,0);assert.equal(a,b);assert.equal(stateHash(g),stateHash(restored));
  });
  it('jazida esgotada e depósito destruído não prendem o trabalhador',async()=>{
    const {g,u,tree,other}=await clayScenario();tree.amount=.2;
    for(let i=0;i<300;i++)step(g);
    assert.ok(!g.s.entities.has(tree.id));assert.equal(u.order.target,other.id);
    const before=stateHash(g);clayStage(g,u);assert.equal(stateHash(g),before);
    for(const e of [...g.s.entities.values()])if(e.kind==='building'&&e.owner===1)removeEntity(g,e);
    u.order.phase='drop';step(g);assert.equal(u.order,null);assert.above(u.carry.amt,0);
  });
  it('trabalho antigo não produz corte durante transporte, espera ou ordem cancelada',async()=>{
    const {g,u,tree}=await clayScenario();u.order={type:'gather',res:'clay',target:tree.id,phase:'drop'};u.workT=g.s.tick;
    assert.equal(clayStage(g,u),'haul');u.order.phase='gather';u.path=[{x:24,y:22}];assert.equal(clayStage(g,u),'approach');
    u.path=null;u.x=10;u.y=10;assert.notEqual(clayStage(g,u),'work');u.order=null;assert.equal(clayStage(g,u),null);
  });
  it('aproximação visual junto ao depósito de barro preserva o estado e congela na pausa',async()=>{
    const {g,u,tree}=await clayScenario();for(let i=0;i<1200&&clayStage(g,u)!=='work';i++)step(g);
    const hash=stateHash(g),s={},p={x:u.x,y:u.y};clayDock(g,u,p,s,0);const near=clayDock(g,u,p,s,500);
    assert.atMost(distTo(near.x,near.y,tree),.15);assert.equal(stateHash(g),hash);
    assert.deepEqual(clayDock(g,u,p,s,500),near);
    u.order=null;const back=clayDock(g,u,p,s,1000);assert.deepEqual(back,p);
  });
  it('aproximação visual não atravessa jazidas, muros nem água',async()=>{
    const {g,u,tree}=await clayScenario();u.x=tree.x-1;u.y=tree.y+.5;u.path=null;u.workT=g.s.tick;u.order={type:'gather',res:'clay',target:tree.id};
    const p={x:u.x,y:u.y},s={};clayDock(g,u,p,s,0);
    for(let t=0;t<600;t+=16){const q=clayDock(g,u,p,s,t);assert.ok(isPassable(g.s.map,Math.floor(q.x),Math.floor(q.y),u.owner));}
    place(g,'wall',2,tree.x-1,tree.y);const blocked={};
    assert.deepEqual(clayDock(g,u,p,blocked,0),p);assert.deepEqual(clayDock(g,u,p,blocked,600),p);
  });
  it('picareta prepara antes de bater, tolera quadro perdido e congela na pausa',()=>{
    const s={};assert.deepEqual(workPose(s,'tree1',1000),{frame:0,impact:false});
    assert.equal(workPose(s,'tree1',1450).impact,true);assert.equal(workPose(s,'tree1',1450).impact,false);
    assert.equal(workPose(s,'tree1',1660).frame,0);assert.equal(workPose(s,'tree2',1700).frame,0);
    assert.equal(workPose(s,'tree2',2030).impact,true);
  });
  it('trocar carga não salta a passada; parado não anda no lugar',()=>{
    const s={};walkPose(s,0,false);const frame=walkPose(s,.3,false);
    assert.equal(walkPose(s,.3,true),frame);assert.equal(walkPose(s,.3,true),frame);
    assert.notEqual(walkPose(s,.42,true),frame);
  });
  it('poses de corte e transporte existem nas oito direções para as duas cidades',async()=>{
    await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
    for(const faction of ['lagash','umma'])for(let dir=0;dir<8;dir++)for(const anim of ['work','walk'])for(let frame=0;frame<6;frame++){
      x.setTransform(1,0,0,1,64,80);x.clearRect(-64,-80,128,128);
      assert.ok(drawVillager(x,{faction,dir,anim,frame,tool:'pick',carry:anim==='walk'?'clay':null}));
      const px=x.getImageData(0,0,128,128).data;assert.ok(px.some((v,i)=>i%4===3&&v>100));
    }
  });
});

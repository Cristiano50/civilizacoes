import {describe,it,assert} from './harness.js';
import {constructionScenario} from './construction-scenario.js';
import {constructionStage,constructionDock,constructionProgress} from '../src/render/construction.js';
import {workPose} from '../src/render/woodcutting.js';
import {actionColumn,loadUnitArt,drawVillager} from '../src/render/villager.js';
import {step,runTicks} from '../src/core/sim.js';
import {stateHash,serialize,deserialize} from '../src/core/save.js';
import {removeEntity,distTo} from '../src/core/state.js';
import {spawn,place} from './helpers.js';
import {isPassable} from '../src/core/pathfinding.js';
describe('Ciclo de construção do aldeão',()=>{
  it('chega, constrói, conclui uma vez e para, sem consumir recursos outra vez',async()=>{
    const {g,u,site}=await constructionScenario(),stages=new Set(),wood=g.s.players[1].resources.wood;
    let completions=0;for(let i=0;i<500;i++){step(g);stages.add(constructionStage(g,u));completions+=g.events.filter(e=>e.type==='buildingCompleted'&&e.id===site.id).length;g.events=[];}
    assert.ok(stages.has('approach'));assert.ok(stages.has('work'));assert.ok(stages.has('done'));assert.equal(u.order,null);
    assert.ok(site.complete);assert.equal(constructionProgress(g,site),100);assert.equal(completions,1);assert.equal(g.s.players[1].resources.wood,wood);
  });
  it('salvar no meio da obra preserva progresso, conclusão e estado final',async()=>{
    const {g,site}=await constructionScenario();runTicks(g,70);assert.ok(site.progress>0&&!site.complete);
    const h=deserialize(g.data,serialize(g));runTicks(g,400);runTicks(h,400);assert.equal(stateHash(g),stateHash(h));
  });
  it('dois construtores concluem juntos e emitem só uma conclusão',async()=>{
    const {g,u,site}=await constructionScenario(),v=spawn(g,'worker',1,24,24);v.order={type:'build',target:site.id};
    runTicks(g,400);assert.equal(g.events.filter(e=>e.type==='buildingCompleted'&&e.id===site.id).length,1);assert.equal(u.order,null);assert.equal(v.order,null);
  });
  it('obra removida, ordem cancelada e obra pronta não mantêm o maço ativo',async()=>{
    const {g,u,site}=await constructionScenario();u.x=24.5;u.y=22.5;u.workT=g.s.tick;
    assert.equal(constructionStage(g,u),'work');
    u.noPath={key:`c:${site.id}`,occ:g.s.map.occVersion||0,until:g.s.tick+10};assert.equal(constructionStage(g,u),'blocked');
    u.noPath.key='c:outra';assert.equal(constructionStage(g,u),'work');
    site.complete=true;assert.equal(constructionStage(g,u),'done');
    removeEntity(g,site);assert.equal(constructionStage(g,u),'unavailable');u.order=null;assert.equal(constructionStage(g,u),null);
  });
  it('aproximação visual respeita obstáculos, pausa e estado da partida',async()=>{
    const {g,u,site}=await constructionScenario();u.x=site.x-.7;u.y=site.y+.5;u.workT=g.s.tick;u.path=null;
    const hash=stateHash(g),p={x:u.x,y:u.y},s={};constructionDock(g,u,p,s,0);
    const q=constructionDock(g,u,p,s,500);assert.atMost(distTo(q.x,q.y,site),.1);assert.ok(isPassable(g.s.map,Math.floor(q.x),Math.floor(q.y),u.owner));
    assert.deepEqual(constructionDock(g,u,p,s,500),q);assert.equal(stateHash(g),hash);
    place(g,'wall',2,site.x-1,site.y);assert.deepEqual(constructionDock(g,u,p,{},600),p);
  });
  it('maço prepara, bate uma vez e reinicia ao trocar de obra',()=>{
    const s={};assert.equal(workPose(s,'house:mallet',0).frame,0);const p=workPose(s,'house:mallet',330);
    assert.ok(p.impact);assert.equal(actionColumn({anim:'work',tool:'mallet',frame:p.frame}),2);
    assert.ok(!workPose(s,'house:mallet',440).impact);assert.equal(workPose(s,'wall:mallet',450).frame,0);
  });
  it('continua a muralha e passa a colher quando termina uma fazenda',async()=>{
    const {g,u,site}=await constructionScenario();removeEntity(g,site);
    const a=place(g,'wall',1,24,23,false),b=place(g,'wall',1,25,23,false);u.order={type:'build',target:a.id};runTicks(g,800);assert.ok(a.complete&&b.complete);
    const farm=place(g,'farm',1,27,25,false);u.order={type:'build',target:farm.id};runTicks(g,600);assert.ok(farm.complete);assert.equal(u.order?.type,'gather');
  });
  it('maço disponível nas oito direções das duas cidades',async()=>{
    await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=100;const x=c.getContext('2d');
    for(const faction of ['lagash','umma'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++){
      x.setTransform(1,0,0,1,50,70);x.clearRect(-50,-70,100,100);assert.ok(drawVillager(x,{faction,dir,frame,anim:'work',tool:'mallet'}));
      assert.ok(x.getImageData(0,0,100,100).data.some((v,i)=>i%4===3&&v>100));
    }
  });
});

import {describe,it,assert} from './harness.js';
import {spearmanCombatScenario} from './spearman-combat-scenario.js';
import {meleeCombat as workerCombat,hitRecoil,infantryWalkPose} from '../src/render/melee-combat.js';
import {step,runTicks} from '../src/core/sim.js';
import {serialize,deserialize,stateHash} from '../src/core/save.js';
import {loadUnitArt,drawSpearman,actionColumn} from '../src/render/villager.js';
import {Renderer,CORPSE_MS} from '../src/render/renderer.js';
import {paintPerson} from '../src/render/figures.js';
import {loadExpansionArt} from '../src/render/expansion-art.js';
describe('Combate do lanceiro',()=>{
  it('formação conserva figuras em marcha, golpe e queda nas oito direções',async()=>{
    await Promise.all([loadUnitArt(),loadExpansionArt()]);const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d');
    for(const faction of ['lagash','umma'])for(let dir=0;dir<8;dir++)for(const anim of ['walk','attack','die'])for(const frame of [0,2,3,5]){
      x.setTransform(1,0,0,1,80,100);x.clearRect(-80,-100,160,160);paintPerson(x,'spearman',{faction,dir,anim,frame,line:true,color:'#2f6fd6',shape:'square'});
      assert.ok(x.getImageData(0,0,160,160).data.some((v,i)=>i%4===3&&v>100));
    }
  });
  it('passada acompanha distância e não reinicia ao mudar formação ou pausar',()=>{
    const s={};assert.equal(infantryWalkPose(s,10),0);const f=infantryWalkPose(s,10.3);assert.above(f,0);
    s.stance='line';assert.equal(infantryWalkPose(s,10.3),f);s.stance=null;assert.equal(infantryWalkPose(s,10.3),f);assert.notEqual(infantryWalkPose(s,10.4),f);
  });
  it('queda mantém posição e direção, respeita névoa e desaparece gradualmente',async()=>{
    const {g,u}=await spearmanCombatScenario(),canvas=document.createElement('canvas'),r=new Renderer(canvas,{t:k=>k},{});
    r.anim.set(u.id,{x:24.2,y:25.3,dir:7});r.addEffect('corpse',u.x,u.y,{id:u.id,unitType:'spearman',owner:1});const f=r.effects[0];assert.equal(f.x,24.2);assert.equal(f.y,25.3);assert.equal(f.dir,7);
    const calls=[];r.blit=(...a)=>calls.push(a);g.s.players[1].visible.fill(0);r.drawGround(g,{pid:1});assert.equal(calls.length,0);
    r.drawGround(g,{pid:1,revealAll:true});assert.equal(calls.length,1);assert.equal(calls[0][5],1);calls.length=0;
    r.vt=f.t0+CORPSE_MS-1000;r.drawGround(g,{pid:1,revealAll:true});assert.equal(calls[0][5],.5);calls.length=0;
    r.vt=f.t0+CORPSE_MS+1;r.drawGround(g,{pid:1,revealAll:true});assert.equal(calls.length,0);
  });
  it('aproxima, causa dano real e emite um impacto por golpe',async()=>{
    const {g,u,foe}=await spearmanCombatScenario();let hits=0;const states=new Set();
    for(let i=0;i<120;i++){step(g);states.add(workerCombat(g,u,{},g.s.tick*100)?.stage);for(const e of g.events)if(e.type==='meleeCombatHit'&&e.attacker===u.id){hits++;assert.equal(e.amount,5);assert.equal(e.target,foe.id);}g.events=[];}
    assert.ok(states.has('approach'));assert.ok(states.has('strike'));assert.ok(states.has('prepare'));assert.equal(foe.hp,70-hits*5);
  });
  it('preparação e recuperação não modificam combate e congelam na pausa',async()=>{
    const {g,u,foe}=await spearmanCombatScenario();u.x=foe.x-.8;u.path=null;u.cd=.2;const s={},hash=stateHash(g);
    assert.equal(workerCombat(g,u,s,0).stage,'prepare');u.atkT=g.s.tick;u.cd=1.5;
    const before=stateHash(g);assert.equal(workerCombat(g,u,s,100).frame,3);assert.equal(workerCombat(g,u,s,260).frame,5);assert.deepEqual(workerCombat(g,u,s,260),workerCombat(g,u,s,260));assert.equal(stateHash(g),before);
    u.order=null;assert.equal(workerCombat(g,u,s,270),null);assert.ok(hash);
  });
  it('reação ao dano é curta, suave e não persiste depois do golpe',()=>{
    const s={damageStart:100};assert.equal(hitRecoil(s,100),0);assert.equal(hitRecoil(s,220),3);assert.equal(hitRecoil(s,340),0);assert.equal(hitRecoil(s,50),0);
  });
  it('salvar no combate preserva dano, resultado e estado final',async()=>{
    const {g}=await spearmanCombatScenario();runTicks(g,60);const h=deserialize(g.data,serialize(g));runTicks(g,400);runTicks(h,400);assert.equal(stateHash(g),stateHash(h));
  });
  it('golpe fatal remove a unidade uma vez e emite uma única morte',async()=>{
    const {g,u,foe}=await spearmanCombatScenario();foe.hp=5;runTicks(g,100);assert.ok(!g.s.entities.has(foe.id));assert.equal(g.events.filter(e=>e.type==='death'&&e.id===foe.id).length,1);assert.equal(g.events.filter(e=>e.type==='meleeCombatHit'&&e.target===foe.id).length,1);assert.equal(u.order,null);
  });
  it('ordem de movimento interrompe combate sem golpes fantasmas',async()=>{
    const {g,u}=await spearmanCombatScenario();runTicks(g,50);u.order={type:'move',x:20,y:28};g.events=[];runTicks(g,30);assert.ok(!g.events.some(e=>e.type==='meleeCombatHit'&&e.attacker===u.id));assert.equal(workerCombat(g,u,{},0),null);
  });
  it('ataque e morte têm poses nas oito direções de ambas as cidades',async()=>{
    await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
    for(const faction of ['lagash','umma'])for(let dir=0;dir<8;dir++)for(const anim of ['attack','die'])for(let frame=0;frame<6;frame++){
      x.setTransform(1,0,0,1,64,80);x.clearRect(-64,-80,128,128);assert.ok(drawSpearman(x,{faction,dir,anim,frame}));assert.ok(x.getImageData(0,0,128,128).data.some((v,i)=>i%4===3&&v>100));
    }
    assert.equal(actionColumn({anim:'attack',frame:3}),2);assert.equal(actionColumn({anim:'die',frame:5}),3);
  });
});


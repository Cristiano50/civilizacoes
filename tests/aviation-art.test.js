// Era 9, da aviação (rodada 43; render/aviation.js): cada unidade nova cabe na caixa do cache nas 8 direções e em todos
// os estados, as chaves mudam com o estado, as miniaturas do painel não tocam a borda, a Estação de radar cabe em
// buildingBox em toda fase da obra, do dano e da ruína, os efeitos não deixam estado no contexto e desenhar uma partida
// da era 9 com tudo isso (efeitos, destroços, paraquedas, porta-aviões afundando) não muda a simulação.
import {describe,it,assert} from './harness.js';
import {
  AVIATION_AIR,AVIATION_VEHICLES,AVIATION_ALT,PLANE_BOX,VEHICLE_BOX,CARRIER_BOX,RADAR_HEAD_BOX,RADAR_FRAMES,RADAR_MAST,RADAR_TOP,PARA_MS,
  aviationAirKey,paintAviationAir,vehicleKey,paintVehicle,carrierKey,paintCarrier,paintCarrierSink,radarHeadKey,paintRadarHead,
  aviationCondition,paintRocketShot,paintFlakShot,paintParachute,
} from '../src/render/aviation.js';
import {personBox,personKey,paintPerson} from '../src/render/figures.js';
import {buildingBox,buildingKey,paintBuilding,rubbleKey,paintRubble,buildingAnchors} from '../src/render/sprites.js';
import {Renderer} from '../src/render/renderer.js';
import {aviationReady} from '../src/render/aviation-art.js';
import {selectionFootprint} from '../src/render/selection-style.js';
import {artwork} from '../src/ui/visual.js';
import {data,spawn,place} from './helpers.js';
import {createGame,removeEntity} from '../src/core/state.js';
import {stateHash} from '../src/core/save.js';

const N=420,O=210;
// Desenha com a origem no meio de um canvas grande e conta o que ficou fora da caixa (qualquer transparência conta).
function within(fn,b,label){
  const c=document.createElement('canvas');c.width=c.height=N;const x=c.getContext('2d',{willReadFrequently:true});
  x.translate(O,O);x.lineJoin='round';x.lineCap='round';fn(x);
  const p=x.getImageData(0,0,N,N).data;let painted=0,out=0;
  for(let y=0;y<N;y++)for(let xx=0;xx<N;xx++)if(p[(y*N+xx)*4+3]>0){painted++;if(xx<O+b.x0||xx>=O+b.x1||y<O+b.y0||y>=O+b.y1)out++;}
  assert.above(painted,12,label+' vazio');assert.equal(out,0,label+' recorte: '+out+' px fora da caixa');
}
function offscreen(w,h){
  const canvas=document.createElement('canvas'),R=new Renderer(canvas,{t:k=>k},{textScale:1,renderScale:'native'});
  R.density=()=>1;canvas.width=w;canvas.height=h;R.dpr=1;R.cam.dpr=1;R.cam.w=w;R.cam.h=h;return R;
}
const OWN={color:'#2f6fd6',shape:'square'},RIVAL={color:'#c8432b',shape:'triangle'};

describe('Era 9: artes da aviação desenhadas por código',()=>{
  it('aviões cabem no cache nas 8 direções, parados, atirando, avariados, caindo e em destroço',()=>{
    for(const kind of AVIATION_AIR)for(let dir=0;dir<8;dir++)for(const [state,o] of Object.entries({idle:{},fire:{fire:true},light:{integrity:.5},heavy:{integrity:.2},falling:{falling:true,integrity:.1,noMarker:true},wreck:{dying:true,noMarker:true}}))for(const frame of [0,1])
      within(x=>paintAviationAir(x,kind,{...OWN,dir,frame,integrity:1,...o}),PLANE_BOX,kind+'/'+dir+'/'+state+'/'+frame);
  });
  it('tanque médio, canhão antiaéreo e lança-foguetes cabem em todas as direções, miras e estados',()=>{
    for(const kind of AVIATION_VEHICLES)for(let dir=0;dir<8;dir++)for(const aim of [dir,(dir+2)&7,(dir+5)&7])for(const [state,o] of Object.entries({idle:{},moving:{moving:true,frame:3},fire:{fire:true},empty:{loaded:false},heavy:{integrity:.2},wreck:{dying:true,noMarker:true}}))
      within(x=>paintVehicle(x,kind,{...RIVAL,dir,aim,integrity:1,...o}),VEHICLE_BOX,kind+'/'+dir+'/'+aim+'/'+state);
  });
  it('porta-aviões cabe com 0 a 6 aviões a bordo, esteira, dano e afundando',()=>{
    for(let dir=0;dir<8;dir++){
      for(let planes=0;planes<=6;planes+=3)for(const wake of [false,true])for(const dmg of [0,2])within(x=>paintCarrier(x,{...OWN,dir,planes,wake,dmg}),CARRIER_BOX,'porta-aviões '+dir+'/'+planes+'/'+wake+'/'+dmg);
      for(const k of [0,.35,.7,.95])within(x=>paintCarrierSink(x,{...OWN,dir},k),CARRIER_BOX,'afundando '+dir+'/'+k);
    }
  });
  it('bazuca cabe na caixa da figura em todas as direções, ao andar, atirar, recarregar e cair',()=>{
    const anims=[['idle',2],['look',4],['walk',12],['attack',6],['reload',4],['die',6]];
    for(let dir=0;dir<8;dir++)for(const [anim,n] of anims)for(let frame=0;frame<n;frame++){
      const o={...OWN,dir,anim,frame,compact:frame%2===0,carry:null,tool:null};
      within(x=>paintPerson(x,'bazooka',o),personBox(anim,'bazooka'),'bazuca/'+dir+'/'+anim+frame);
    }
    const keys=new Set(['idle','attack','reload','die'].map(anim=>personKey('bazooka',{...OWN,dir:1,anim,frame:2})));
    assert.equal(keys.size,4,'cada pose da bazuca tem a sua chave');
    assert.ok(personKey('bazooka',{...OWN,dir:1,anim:'idle'})!==personKey('rifleman',{...OWN,dir:1,anim:'idle'}),'a bazuca não reusa o fuzileiro');
  });
  it('Estação de radar cabe em buildingBox na obra, pronta, avariada, sem a antena e em ruína; a antena gira na caixa dela',()=>{
    const box=buildingBox('radar',2);
    for(const stage of [1,2])for(const v of [{progress:.08},{progress:.2},{progress:.45},{progress:.6},{progress:.9},{complete:true},{complete:true,dmg:1},{complete:true,dmg:2},{complete:true,headless:true}])
      within(x=>paintBuilding(x,{type:'radar',size:2},{...OWN,stage,progress:1,...v}),box,'radar '+stage+' '+JSON.stringify(v));
    within(x=>paintRubble(x,'radar',2,{stage:1}),box,'ruína do radar');
    for(let f=0;f<RADAR_FRAMES;f++)for(const dmg of [0,2])within(x=>paintRadarHead(x,f,{dmg}),RADAR_HEAD_BOX,'antena '+f+'/'+dmg);
    for(const a of buildingAnchors('radar',2).fire)assert.ok(a.x>box.x0&&a.x<box.x1&&a.y>box.y0&&a.y<box.y1,'fogo dentro da caixa');
    assert.ok(RADAR_MAST.y+RADAR_HEAD_BOX.y0>box.y0,'a antena girando fica dentro da caixa da construção');
    assert.ok(RADAR_TOP>-RADAR_MAST.y,'a barra de vida fica acima da antena');
    const o={...OWN,stage:1,complete:true,dmg:0};
    assert.ok(buildingKey({type:'radar',size:2},o)!==buildingKey({type:'radar',size:2},{...o,headless:true}),'com e sem a antena');
    assert.ok(buildingKey({type:'radar',size:2},o)!==buildingKey({type:'radar',size:2},{...o,dmg:2}),'avariada');
    assert.equal(new Set(Array.from({length:RADAR_FRAMES},(_,f)=>radarHeadKey(f))).size,RADAR_FRAMES,'um quadro por ângulo da antena');
    assert.ok(rubbleKey('radar',2,{stage:1})!==rubbleKey('airfield',3,{stage:1}));
  });
  it('as chaves mudam com direção, quadro, tiro, dano, queda, destroço, mira, carga, cor e forma',()=>{
    const base={...OWN,dir:1,frame:0,integrity:1};
    for(const kind of AVIATION_AIR){
      const keys=[base,{...base,dir:2},{...base,frame:1},{...base,fire:true},{...base,integrity:.5},{...base,integrity:.2},{...base,falling:true},{...base,dying:true},{...base,color:'#c8432b'},{...base,shape:'triangle'}].map(o=>aviationAirKey(kind,o));
      assert.equal(new Set(keys).size,keys.length,kind+' chaves');
    }
    for(const kind of AVIATION_VEHICLES){
      const keys=[base,{...base,dir:2},{...base,aim:4},{...base,moving:true},{...base,moving:true,frame:2},{...base,fire:true},{...base,loaded:false},{...base,integrity:.2},{...base,dying:true},{...base,color:'#c8432b'},{...base,shape:'triangle'}].map(o=>vehicleKey(kind,o));
      assert.equal(new Set(keys).size,keys.length,kind+' chaves');
    }
    const c={...OWN,dir:1,planes:0};
    const keys=[c,{...c,dir:2},{...c,planes:3},{...c,wake:true},{...c,dmg:1},{...c,dying:true},{...c,color:'#c8432b'}].map(carrierKey);
    assert.equal(new Set(keys).size,keys.length,'porta-aviões chaves');
    assert.equal(aviationCondition({integrity:1}),0);assert.equal(aviationCondition({integrity:.5}),1);assert.equal(aviationCondition({integrity:.2}),2);assert.equal(aviationCondition({dying:true}),3);
    assert.ok(selectionFootprint('heavyBomber')[0]>selectionFootprint('bomber')[0],'o bombardeiro pesado é maior que o da era 8');
    assert.ok(selectionFootprint('carrier')[0]>selectionFootprint('nau')[0],'o porta-aviões é maior que a nau');
    assert.ok(AVIATION_ALT.heavyBomber>AVIATION_ALT.monoplane);
  });
  it('miniaturas dos nove tipos cabem no painel sem tocar as bordas',async()=>{
    for(const type of ['monoplane','heavyBomber','transportPlane','carrier','mediumTank','aaGun','rocketLauncher','bazooka','radar']){
      const node=artwork(type,'lagash',{color:'#406e91',marker:'square'});
      assert.equal(node.tagName,'IMG',type+' sem miniatura');
      const im=new Image();im.src=node.src;await im.decode();
      assert.equal(im.naturalWidth,288,type+' resolução');const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d');x.drawImage(im,0,0,96,96);
      const p=x.getImageData(0,0,96,96).data;let edge=0,painted=0;
      for(let i=0;i<96;i++)for(const idx of [i,95*96+i,i*96,i*96+95])if(p[idx*4+3]>40)edge++;
      for(let i=3;i<p.length;i+=4)if(p[i]>100)painted++;
      assert.equal(edge,0,type+' miniatura cortada');assert.above(painted,400,type+' miniatura pequena demais');
    }
  });
  it('efeitos do foguete, da salva, da antiaérea e do paraquedas desenham algo e não deixam estado no contexto',()=>{
    const c=document.createElement('canvas');c.width=c.height=300;const x=c.getContext('2d',{willReadFrequently:true});
    const count=()=>{const p=x.getImageData(0,0,300,300).data;let n=0;for(let i=3;i<p.length;i+=4)if(p[i])n++;return n;};
    const a={x:60,y:200},b={x:240,y:150};
    for(const [fn,label] of [[age=>paintRocketShot(x,a,b,age,200,1),'foguete'],[age=>paintRocketShot(x,a,b,age,800,1,4,7,{rx:90,ry:45}),'salva'],[age=>paintFlakShot(x,a,{x:200,y:60},age,200,1,3),'antiaérea']])for(const age of [50,150,900]){
      x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,300,300);x.globalAlpha=.8;fn(age);
      assert.equal(x.globalAlpha,.8,label+' globalAlpha');const t=x.getTransform();assert.ok(t.a===1&&t.e===0&&t.f===0,label+' transformação');
      if(age<900||label==='salva')assert.above(count(),10,label+' '+age+' vazio');
    }
    x.clearRect(0,0,300,300);x.globalAlpha=1;paintParachute(x,{x:150,y:250},1,'#2f6fd6',1,.1);assert.above(count(),40,'paraquedas vazio');
  });
  it('partida da era 9 desenha unidades, efeitos, destroços, paraquedas e o porta-aviões afundando sem alterar a simulação',async()=>{
    const g=createGame(await data(),'free_procedural',{seed:7,size:96,era:9});
    for(const p of g.s.players)if(p)p.controller='none';
    const home=[...g.s.entities.values()].find(e=>e.type==='center'&&e.owner===1),hx=home.x+4,hy=home.y+4,u={};
    let n=0;for(const type of ['monoplane','heavyBomber','transportPlane','carrier','mediumTank','aaGun','rocketLauncher','bazooka']){u[type]=spawn(g,type,1,hx+(n%4)*2.2,hy+Math.floor(n/4)*2.4);n++;}
    const foe={plane:spawn(g,'heavyBomber',2,hx+3,hy-3),tank:spawn(g,'mediumTank',2,hx+6,hy+1),soldier:spawn(g,'rifleman',1,hx+7,hy+5)};
    u.mediumTank.hp*=.3;u.monoplane.fuel=120;u.heavyBomber.hp*=.2;
    u.carrier.cargo=[u.monoplane.id];u.monoplane.aboard=u.carrier.id;u.monoplane.abroad=true;
    const radar=place(g,'radar',1,hx+2,hy+6),site=place(g,'radar',1,hx-4,hy+6,false);radar.hp*=.25;site.progress=10;
    u.rocketLauncher.order={type:'attack',target:foe.tank.id};u.rocketLauncher.atkT=g.s.tick;u.aaGun.order={type:'attack',target:foe.plane.id};u.aaGun.atkT=g.s.tick;u.mediumTank.order={type:'attack',target:foe.tank.id};
    (g.s.projectiles||=[]).push({attacker:{id:u.rocketLauncher.id,owner:1,type:'rocketLauncher',x:u.rocketLauncher.x,y:u.rocketLauncher.y},target:foe.tank.id,owner:2,damage:1,release:g.s.tick,impact:g.s.tick+8,launched:true,effect:'rocket',x1:foe.tank.x,y1:foe.tank.y});
    const before=stateHash(g),R=offscreen(960,640);R.cam.centerOn(hx+3,hy+3);
    // Rodada 53: a folha do radar pode já ter chegado (a miniatura do teste anterior a pede, src/render/art-demand.js);
    // sem ela, a antena gira à parte; com ela, a antena vem da folha.
    const painted=aviationReady('radar');
    const view=(running)=>({pid:1,revealAll:true,selection:new Set([radar.id,u.transportPlane.id,u.carrier.id]),placement:null,drag:null,prev:new Map(),alpha:0,running,dt:running?.1:0,marker:null});
    R.draw(g,view(false));
    R.addEffect('rocket',u.bazooka.x,u.bazooka.y,{sourceType:'bazooka',duration:200,x1:foe.tank.x,y1:foe.tank.y,target:foe.tank.id,shotId:'b:1'});
    R.addEffect('flak',u.aaGun.x,u.aaGun.y,{sourceType:'aaGun',duration:200,x1:foe.plane.x,y1:foe.plane.y,target:foe.plane.id,shotId:'a:1'});
    R.addEffect('bomb',foe.plane.x,foe.plane.y,{sourceType:'heavyBomber',duration:500,x1:hx,y1:hy,target:home.id,shotId:'h:1'});
    R.addEffect('transport',u.transportPlane.x,u.transportPlane.y,{boarding:false,unitType:'rifleman',owner:1,id:foe.soldier.id,x1:foe.soldier.x,y1:foe.soldier.y});
    R.addEffect('transport',u.heavyBomber.x,u.heavyBomber.y,{boarding:true,shipId:u.carrier.id,unitType:'monoplane',owner:1,id:999001,x1:u.carrier.x,y1:u.carrier.y});
    for(const type of ['monoplane','heavyBomber','transportPlane','mediumTank','aaGun','rocketLauncher','bazooka'])R.addEffect('corpse',hx+5,hy+3,{unitType:type,owner:2,face:1,id:999100+type.length});
    R.draw(g,view(true));
    const para=R.effects.find(f=>f.type==='transport'&&!f.boarding);
    assert.ok(para&&para.para&&para.duration===PARA_MS,'quem desce do avião de transporte desce de paraquedas');
    const shot=u.rocketLauncher.id+':'+g.s.tick,salvos=[];
    for(let i=0;i<14;i++){R.draw(g,view(true));salvos.push(R.effects.filter(f=>f.type==='rocket'&&f.shotId===shot).length);}
    assert.equal(Math.max(...salvos),1,'a salva reconstituída não se repete a cada quadro: '+salvos.join(','));
    const keys=[...R.sprites.cache.keys()];
    for(const prefix of ['av:monoplane','av:heavyBomber','av:transportPlane','av9:mediumTank','av9:aaGun','av9:rocketLauncher','carrier:',...(painted?[]:['radarHead:'])])assert.ok(keys.some(k=>k.startsWith(prefix)),'desenhou '+prefix);
    assert.ok(keys.some(k=>k.includes(':bazooka:')),'desenhou a bazuca');
    assert.ok(keys.some(k=>k.startsWith('b:')&&k.includes(':radar:')&&(painted||k.includes(':h@'))),painted?'o radar pintado, com a antena da folha':'o radar pronto sem a antena, que gira à parte');
    assert.equal(stateHash(g),before,'desenhar não muda a partida');
    removeEntity(g,u.carrier);const after=stateHash(g);
    R.draw(g,view(true));
    assert.ok(R.effects.some(f=>f.type==='carrierSink'),'o porta-aviões que some afunda na água');
    for(let i=0;i<10;i++)R.draw(g,view(true));
    assert.equal(stateHash(g),after,'o afundamento é só desenho');
  });
});

import {paintedPlate,aircraftShadow,fuelIndicator} from '../src/render/aviation-finish.js';
describe('Acabamento era 9 v55',()=>{
 it('materiais permanecem dentro da geometria e preservam o contexto',()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.globalAlpha=.7;x.lineWidth=4;paintedPlate(x,[{x:10,y:10},{x:50,y:15},{x:40,y:50},{x:20,y:45}]);assert.equal(x.globalAlpha,.7);assert.equal(x.lineWidth,4);assert.equal(x.getImageData(2,2,1,1).data[3],0);assert.ok(x.getImageData(30,30,1,1).data[3]>0);});
 it('sombras direcionais são distintas e não alteram estado gráfico',()=>{const c=document.createElement('canvas');c.width=c.height=160;const x=c.getContext('2d'),images=[];for(const dir of [0,1,2,3]){x.clearRect(0,0,160,160);x.globalAlpha=.8;aircraftShadow(x,{x:80,y:80},'heavyBomber',dir,1);assert.equal(x.globalAlpha,.8);images.push(c.toDataURL());}assert.equal(new Set(images).size,4);});
 it('combustível crítico e retorno são independentes da seleção e não mutam a unidade',()=>{const u={fuel:80,order:{refuel:true}},before=JSON.stringify(u);const s=fuelIndicator(u,{fuel:45});assert.ok(s.low&&s.returning);assert.equal(JSON.stringify(u),before);assert.equal(fuelIndicator({fuel:900},{fuel:45}).fraction,1);});
});

import {fuelRefueling} from '../src/core/systems.js';
describe('Indicador de reabastecimento v55',()=>{
 it('reconhece campo pronto, alcance, dono e combustível cheio sem mudar o estado',()=>{
  const plane={kind:'unit',type:'plane',owner:1,x:1,y:1,fuel:20};
  const base={id:2,kind:'building',type:'field',owner:1,x:0,y:0,size:2,complete:true};
  const g={data:{units:{plane:{fuel:45},ship:{airBase:true,seats:4}},buildings:{field:{airBase:true}}},s:{entities:new Map([[2,base]])}};
  const before=JSON.stringify([plane,base]);assert.ok(fuelRefueling(g,plane));assert.equal(JSON.stringify([plane,base]),before);
  base.complete=false;assert.ok(!fuelRefueling(g,plane));base.complete=true;base.owner=2;assert.ok(!fuelRefueling(g,plane));base.owner=1;
  plane.x=9;assert.ok(!fuelRefueling(g,plane));plane.x=1;plane.fuel=450;assert.ok(!fuelRefueling(g,plane));
  plane.fuel=20;plane.aboard=3;g.s.entities.set(3,{id:3,kind:'unit',type:'ship',owner:1,x:1,y:1});assert.ok(fuelRefueling(g,plane));
 });
});

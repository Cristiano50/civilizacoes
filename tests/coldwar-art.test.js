// Era 10, o Átomo e os Mísseis (rodada 44; render/coldwar.js): cada desenho novo cabe na caixa do cache nas 8 direções e
// em todos os estados, as chaves mudam com o estado, as miniaturas do painel não tocam a borda, a Base de lançamento e a
// Usina nuclear cabem em buildingBox em toda fase da obra, do dano e da ruína, a mina de urânio cabe na caixa do nó, os
// efeitos não deixam estado no contexto, o helicóptero de carga põe os soldados no chão sem paraquedas, o foguete sobe
// da base quando o satélite fica pronto, a usina ligada solta vapor, e uma partida da era 10 com a IA nos dois lados,
// desenhada por um tempo, não muda a simulação, com o submarino inimigo escondido até ser detectado, no mapa e no minimapa.
import {describe,it,assert} from './harness.js';
import {loadColdwarArt} from '../src/render/coldwar-art.js';
import {
  COLDWAR_AIR,COLDWAR_VEHICLES,COLDWAR_SHIPS,COLDWAR_ALT,COLD_AIR_BOX,COLD_VEHICLE_BOX,NAVY_BOX,COLDWAR_NODE_BOX,PLANT_STEAM,LAUNCH_ROCKET,ROCKET_H,HELI_DROP_MS,
  coldAirKey,paintColdAir,coldVehicleKey,paintColdVehicle,navyKey,paintNavy,paintNavySink,coldwarCondition,coldwarMuzzle,
  paintAtgmShot,paintSamShot,paintMissileShot,paintTorpedoShot,paintRocketLaunch,paintSteamPlume,
} from '../src/render/coldwar.js';
import {AVIATION_ALT,PARA_MS} from '../src/render/aviation.js';
import {personBox,personKey,paintPerson} from '../src/render/figures.js';
import {buildingBox,buildingKey,paintBuilding,rubbleKey,paintRubble,buildingAnchors,nodeKey,paintNode,NODE_BOX} from '../src/render/sprites.js';
import {Renderer} from '../src/render/renderer.js';
import {Minimap} from '../src/render/minimap.js';
import {selectionFootprint,selectionHeight} from '../src/render/selection-style.js';
import {artwork} from '../src/ui/visual.js';
import {data,spawn,place} from './helpers.js';
import {createGame,removeEntity} from '../src/core/state.js';
import {step} from '../src/core/sim.js';
import {stateHash} from '../src/core/save.js';
import {isVisibleTo} from '../src/core/systems.js';
import {isPassable} from '../src/core/pathfinding.js';
import {TERRAIN} from '../src/core/constants.js';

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
// As chaves das figuras copiadas num quadro (o espião de blit não muda nada: só anota a chave e chama o original).
function drawnKeys(R,g,v){const keys=[],orig=R.blit;R.blit=function(key,...rest){keys.push(key);return orig.call(this,key,...rest);};try{R.draw(g,v);}finally{delete R.blit;}return keys;}
const OWN={color:'#2f6fd6',shape:'square'},RIVAL={color:'#c8432b',shape:'triangle'};
const view=(pid,running,sel=[])=>({pid,revealAll:false,selection:new Set(sel),placement:null,drag:null,prev:new Map(),alpha:0,running,dt:running?.1:0,marker:null});
const homeOf=(g,pid)=>[...g.s.entities.values()].find(e=>e.type==='center'&&e.owner===pid);
// Um quadrado livre de s×s tiles em volta de (cx, cy), a partir de r0 tiles (chão andável, sem obra nem unidade parada).
function freeSpot(g,cx,cy,s,r0,skip=[]){
  const m=g.s.map;
  for(let r=r0;r<r0+18;r++)for(let k=0;k<24;k++){
    const x0=Math.round(cx+Math.cos(k/24*Math.PI*2)*r),y0=Math.round(cy+Math.sin(k/24*Math.PI*2)*r);let ok=true;
    for(let x=x0-1;x<=x0+s&&ok;x++)for(let y=y0-1;y<=y0+s&&ok;y++)if(x<1||y<1||x>=m.w-1||y>=m.h-1||m.occ[y*m.w+x]||m.walk[y*m.w+x]||!isPassable(m,x,y)||skip.some(q=>x>=q.x-1&&x<=q.x+q.s&&y>=q.y-1&&y<=q.y+q.s))ok=false;
    if(ok)return {x:x0,y:y0,s};
  }
  throw new Error('sem chão livre');
}

describe('Era 10: artes do Átomo e dos Mísseis desenhadas por código',()=>{
  it('carrega as artes pintadas antes de verificar limites e integração',async()=>{assert.ok((await loadColdwarArt()).every(Boolean));});
  it('jato e helicópteros cabem no cache nas 8 direções, parados, andando, atirando, avariados, caindo e em destroço',()=>{
    const states={idle:{},moving:{moving:true},fire:{fire:true},light:{integrity:.5},heavy:{integrity:.2},falling:{falling:true,integrity:.1,noMarker:true},wreck:{dying:true,noMarker:true}};
    for(const kind of COLDWAR_AIR)for(let dir=0;dir<8;dir++)for(const [state,o] of Object.entries(states))for(const frame of kind==='jetFighter'?[0,1]:[0,1,2,3])
      within(x=>paintColdAir(x,kind,{...OWN,dir,frame,integrity:1,...o}),COLD_AIR_BOX[kind],kind+'/'+dir+'/'+state+'/'+frame);
  });
  it('carro de combate, bateria antiaérea e lança-mísseis cabem em todas as direções, miras, alturas do braço e estados',()=>{
    const states={
      battleTank:{idle:{},moving:{moving:true,frame:3},fire:{fire:true},heavy:{integrity:.2},wreck:{dying:true,noMarker:true}},
      samBattery:{idle:{},moving:{moving:true,frame:2},raised:{raised:true},fire:{raised:true,fire:true,loaded:false},empty:{loaded:false},heavy:{integrity:.2},wreck:{dying:true,noMarker:true}},
      missileLauncher:{idle:{},moving:{moving:true,frame:1},e1:{erect:1},e2:{erect:2},e3:{erect:3},e4:{erect:4},fire:{erect:4,fire:true},empty:{erect:2,missile:false},heavy:{integrity:.2,erect:4},wreck:{dying:true,noMarker:true}},
    };
    for(const kind of COLDWAR_VEHICLES)for(let dir=0;dir<8;dir++)for(const aim of kind==='missileLauncher'?[dir]:[dir,(dir+2)&7,(dir+5)&7])for(const [state,o] of Object.entries(states[kind]))
      within(x=>paintColdVehicle(x,kind,{...RIVAL,dir,aim,integrity:1,...o}),COLD_VEHICLE_BOX,kind+'/'+dir+'/'+aim+'/'+state);
  });
  it('fragata e submarino cabem com esteira, dano, tiro e afundando',()=>{
    for(const kind of COLDWAR_SHIPS)for(let dir=0;dir<8;dir++){
      for(const o of [{},{wake:true},{dmg:1},{dmg:2,wake:true},{fire:true},{dying:true}])within(x=>paintNavy(x,kind,{...OWN,dir,...o}),NAVY_BOX[kind],kind+'/'+dir+'/'+JSON.stringify(o));
      for(const k of [0,.35,.7,.95])within(x=>paintNavySink(x,kind,{...RIVAL,dir},k),NAVY_BOX[kind],kind+' afundando '+dir+'/'+k);
    }
  });
  it('míssil anticarro cabe na caixa da figura em todas as direções, ao andar, mirar ajoelhado, atirar, recarregar e cair',()=>{
    const anims=[['idle',2],['look',4],['walk',12],['deploy',4],['rise',4],['attack',6],['reload',4],['die',6]];
    for(let dir=0;dir<8;dir++)for(const [anim,n] of anims)for(let frame=0;frame<n;frame++){
      const o={...OWN,dir,anim,frame,compact:frame%2===0,carry:null,tool:null};
      within(x=>paintPerson(x,'atgm',o),personBox(anim,'atgm'),'atgm/'+dir+'/'+anim+frame);
    }
    const keys=new Set(['idle','attack','reload','die'].map(anim=>personKey('atgm',{...OWN,dir:1,anim,frame:2})));
    assert.equal(keys.size,4,'cada pose do míssil anticarro tem a sua chave');
    assert.ok(personKey('atgm',{...OWN,dir:1,anim:'idle'})!==personKey('bazooka',{...OWN,dir:1,anim:'idle'}),'o míssil anticarro não reusa a bazuca');
    assert.ok(selectionHeight('atgm',{anim:'attack'})<selectionHeight('atgm',{anim:'idle'}),'ajoelhado, a barra de vida desce');
    const m=coldwarMuzzle('atgm',0);assert.ok(m&&m[0]>10&&m[1]<-8,'a boca do lançador fica à frente, na altura do tripé');
  });
  it('Base de lançamento e Usina nuclear cabem em buildingBox na obra, prontas, avariadas, sem o foguete e em ruína; a mina de urânio na caixa do nó',()=>{
    for(const type of ['launchSite','nuclearPlant']){
      const box=buildingBox(type,3);
      for(const stage of [1,2])for(const v of [{progress:.08},{progress:.2},{progress:.45},{progress:.6},{progress:.9},{complete:true},{complete:true,dmg:1},{complete:true,dmg:2},{complete:true,noRocket:true},{complete:true,hideMarker:true}])
        within(x=>paintBuilding(x,{type,size:3},{...OWN,stage,progress:1,...v}),box,type+' '+stage+' '+JSON.stringify(v));
      within(x=>paintRubble(x,type,3,{stage:1}),box,'ruína '+type);
      for(const a of buildingAnchors(type,3).fire)assert.ok(a.x>box.x0&&a.x<box.x1&&a.y>box.y0&&a.y<box.y1,type+': fogo dentro da caixa');
      const o={...OWN,stage:1,complete:true,dmg:0};
      assert.ok(buildingKey({type,size:3},o)!==buildingKey({type,size:3},{...o,dmg:2}),type+' avariada');
      assert.ok(rubbleKey(type,3,{stage:1})!==rubbleKey('airfield',3,{stage:1}),type+' ruína própria');
    }
    const o={...OWN,stage:1,complete:true,dmg:0};
    assert.ok(buildingKey({type:'launchSite',size:3},o)!==buildingKey({type:'launchSite',size:3},{...o,noRocket:true}),'com e sem o foguete');
    assert.ok(buildingBox('launchSite',3).y0<LAUNCH_ROCKET.y-ROCKET_H,'o foguete de pé cabe na caixa');
    assert.ok(PLANT_STEAM.y>buildingBox('nuclearPlant',3).y0,'a boca da torre fica dentro da caixa da usina');
    assert.ok(NODE_BOX.uraniumMine&&NODE_BOX.uraniumMine===COLDWAR_NODE_BOX.uraniumMine,'a caixa da mina de urânio');
    for(const frac of [1,.7,.4,.1,0])for(let variant=0;variant<9;variant++)within(x=>paintNode(x,'uraniumMine',{frac,variant}),NODE_BOX.uraniumMine,'mina de urânio '+frac+'/'+variant);
    const levels=new Set([1,.7,.4,.1].map(frac=>nodeKey({type:'uraniumMine'},{frac,variant:0})));
    assert.equal(levels.size,4,'o monte de minério encolhe em quatro degraus');
  });
  it('as chaves mudam com direção, quadro, andar, tiro, dano, queda, destroço, mira, trilhos, braço, míssil, esteira, cor e forma',()=>{
    const base={...OWN,dir:1,frame:0,integrity:1};
    for(const kind of COLDWAR_AIR){
      const keys=[base,{...base,dir:2},{...base,frame:1},{...base,moving:true},{...base,fire:true},{...base,integrity:.5},{...base,integrity:.2},{...base,falling:true},{...base,dying:true},{...base,color:'#c8432b'},{...base,shape:'triangle'}].map(o=>coldAirKey(kind,o));
      assert.equal(new Set(keys).size,keys.length,kind+' chaves');
      if(kind!=='jetFighter')assert.equal(new Set([0,1,2,3].map(frame=>coldAirKey(kind,{...base,frame}))).size,4,kind+': um quadro por posição do rotor');
    }
    for(const kind of COLDWAR_VEHICLES){
      const keys=[base,{...base,dir:2},{...base,aim:4},{...base,moving:true},{...base,moving:true,frame:2},{...base,fire:true},{...base,loaded:false},{...base,raised:true},{...base,erect:2},{...base,erect:4},{...base,missile:false},{...base,integrity:.2},{...base,dying:true},{...base,color:'#c8432b'},{...base,shape:'triangle'}].map(o=>coldVehicleKey(kind,o));
      assert.equal(new Set(keys).size,keys.length,kind+' chaves');
    }
    for(const kind of COLDWAR_SHIPS){
      const c={...OWN,dir:1};
      const keys=[c,{...c,dir:2},{...c,wake:true},{...c,dmg:1},{...c,dmg:2},{...c,dying:true},{...c,fire:true},{...c,color:'#c8432b'}].map(o=>navyKey(kind,o));
      assert.equal(new Set(keys).size,keys.length,kind+' chaves');
    }
    assert.equal(coldwarCondition({integrity:1}),0);assert.equal(coldwarCondition({integrity:.5}),1);assert.equal(coldwarCondition({integrity:.2}),2);assert.equal(coldwarCondition({dying:true}),3);
    assert.ok(COLDWAR_ALT.attackHelicopter<AVIATION_ALT.monoplane&&COLDWAR_ALT.transportHelicopter<AVIATION_ALT.monoplane,'o helicóptero voa mais baixo que os aviões');
    assert.ok(COLDWAR_ALT.jetFighter>AVIATION_ALT.monoplane,'o jato voa mais alto');
    assert.ok(selectionFootprint('battleTank')[0]>selectionFootprint('mediumTank')[0],'o carro de combate é maior que o tanque médio');
    assert.ok(selectionFootprint('frigate')[0]<selectionFootprint('carrier')[0]&&selectionFootprint('frigate')[0]>selectionFootprint('nau')[0],'a fragata entre a nau e o porta-aviões');
    for(const t of ['jetFighter','attackHelicopter','transportHelicopter','battleTank','samBattery','missileLauncher','frigate','submarine','atgm'])assert.ok(selectionFootprint(t)[0]>10,t+' tem o anel próprio');
  });
  it('miniaturas dos nove tipos, das duas obras, da mina e do satélite cabem no painel sem tocar as bordas',async()=>{
    for(const type of ['jetFighter','attackHelicopter','transportHelicopter','battleTank','atgm','samBattery','missileLauncher','frigate','submarine','launchSite','nuclearPlant','uraniumMine','satellite']){
      const node=artwork(type,'lagash',{color:'#406e91',marker:'square'});
      assert.equal(node.tagName,'IMG',type+' sem miniatura');
      const im=new Image();im.src=node.src;await im.decode();
      const c=document.createElement('canvas');c.width=c.height=96;const x=c.getContext('2d');x.drawImage(im,0,0,96,96);   // a miniatura pode vir em 96 ou em 288 px (a do antitanque, pelo caminho do fuzileiro desde a v55)
      const p=x.getImageData(0,0,96,96).data;let edge=0,painted=0;
      for(let i=0;i<96;i++)for(const idx of [i,95*96+i,i*96,i*96+95])if(p[idx*4+3]>40)edge++;
      for(let i=3;i<p.length;i+=4)if(p[i]>100)painted++;
      assert.equal(edge,0,type+' miniatura cortada');assert.above(painted,400,type+' miniatura pequena demais');
    }
  });
  it('efeitos do míssil guiado, do terra-ar, do tático, do torpedo, da subida do foguete e do vapor desenham algo e não deixam estado no contexto',()=>{
    const c=document.createElement('canvas');c.width=c.height=320;const x=c.getContext('2d',{willReadFrequently:true});
    const count=()=>{const p=x.getImageData(0,0,320,320).data;let n=0;for(let i=3;i<p.length;i+=4)if(p[i])n++;return n;};
    const a={x:60,y:220},b={x:250,y:150},air={x:220,y:50},splash={rx:2.5*64*Math.SQRT1_2,ry:2.5*32*Math.SQRT1_2};
    const shots=[[age=>paintAtgmShot(x,a,b,age,600,1,3),'míssil anticarro',[100,400,800]],[age=>paintSamShot(x,a,air,age,500,1,3),'terra-ar',[100,400,800]],[age=>paintMissileShot(x,a,b,age,1100,1,3,splash),'tático',[200,900,1800]],[age=>paintTorpedoShot(x,a,b,age,600,1,3),'torpedo',[100,400,900]],[age=>paintRocketLaunch(x,{x:160,y:300},age,1,'#2f6fd6',2),'foguete',[300,1500,3000]],[age=>paintSteamPlume(x,{x:160,y:200},1,age,2),'vapor',[0,1200,2400]],[age=>{x.save();x.translate(160,160);paintNavySink(x,'frigate',{...OWN,dir:1},age/3200);x.restore();},'fragata afundando',[100,1500,3000]]];
    for(const [fn,label,ages] of shots)for(const age of ages){
      x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,320,320);x.globalAlpha=.8;fn(age);
      assert.equal(x.globalAlpha,.8,label+' globalAlpha');const t=x.getTransform();assert.ok(t.a===1&&t.d===1&&t.e===0&&t.f===0,label+' transformação');
      assert.above(count(),10,label+' '+age+' vazio');
    }
    for(const t of ['battleTank','samBattery','missileLauncher','frigate','submarine','atgm'])for(let d=0;d<8;d++){const m=coldwarMuzzle(t,d);assert.ok(m&&Number.isFinite(m[0])&&Number.isFinite(m[1]),t+' boca '+d);}
  });
  it('o helicóptero de carga põe os soldados no chão pela corda; o foguete sobe da base quando o satélite fica pronto; a usina ligada solta vapor; o navio que some afunda',async()=>{
    const g=createGame(await data(),'free_procedural',{seed:7,size:96,difficulty:'normal',era:10});
    for(const p of g.s.players)if(p)p.controller='none';
    step(g);
    const home=homeOf(g,1),hx=home.x+1.5,hy=home.y+1.5;
    const site=freeSpot(g,hx,hy,3,5),plantAt=freeSpot(g,hx,hy,3,5,[site]);
    const pad=place(g,'launchSite',1,site.x,site.y),plant=place(g,'nuclearPlant',1,plantAt.x,plantAt.y);
    const heli=spawn(g,'transportHelicopter',1,hx+3.5,hy+4.5),plane=spawn(g,'transportPlane',1,hx-5.5,hy+5.5),soldier=spawn(g,'rifleman',1,hx+4.5,hy+5.5),para=spawn(g,'rifleman',1,hx-4.5,hy+6.5);
    const water=[];for(let y=0;y<g.s.map.h;y++)for(let x=0;x<g.s.map.w;x++)if(g.s.map.terrain[y*g.s.map.w+x]===TERRAIN.WATER)water.push({x,y,d:Math.hypot(x-hx,y-hy)});
    water.sort((p,q)=>p.d-q.d);
    const frigate=spawn(g,'frigate',1,water[0].x+.5,water[0].y+.5);
    step(g);
    const R=offscreen(1280,900);R.cam.centerOn(hx+1,hy+1);
    R.draw(g,view(1,false));
    // o helicóptero de carga: pela corda, sem paraquedas; o avião de transporte segue com o paraquedas
    R.addEffect('transport',heli.x,heli.y,{boarding:false,unitType:'rifleman',owner:1,id:soldier.id,x1:soldier.x,y1:soldier.y});
    R.addEffect('transport',plane.x,plane.y,{boarding:false,unitType:'rifleman',owner:1,id:para.id,x1:para.x,y1:para.y});
    R.draw(g,view(1,true));
    const drop=R.effects.find(f=>f.type==='transport'&&f.id===soldier.id),chute=R.effects.find(f=>f.type==='transport'&&f.id===para.id);
    assert.ok(drop&&drop.heli&&!drop.para&&drop.duration===HELI_DROP_MS,'quem desce do helicóptero de carga desce pela corda, sem paraquedas');
    assert.ok(chute&&chute.para&&chute.duration===PARA_MS,'quem desce do avião de transporte segue de paraquedas');
    // a Usina: parada, sem vapor; ligada (reactorUntil à frente do relógio), com o vapor na boca da torre
    const tower=()=>{const c=R.cam.toScreen(plant.x+1.5,plant.y+1.5),z=R.cam.zoom,tx=Math.round(c.x+PLANT_STEAM.x*z),ty=Math.round(c.y+PLANT_STEAM.y*z),p=R.ctx.getImageData(tx-16,ty-70,60,62).data;let s=0;for(let i=0;i<p.length;i+=4)s+=p[i]+p[i+1]+p[i+2];return s;};
    g.s.players[1].reactorUntil=0;R.draw(g,view(1,false));const off=tower();
    g.s.players[1].reactorUntil=g.s.tick+100;R.draw(g,view(1,false));const on=tower();
    assert.above(on,off*1.03,'a usina ligada solta vapor branco pela torre ('+off+' → '+on+')');
    // o satélite pronto: o relógio da órbita do dono avança e o foguete sobe da base, uma vez só, sem o foguete parado na mesa
    g.s.players[1].satUntil=g.s.tick+450;
    const keys=drawnKeys(R,g,view(1,true));
    const launches=R.effects.filter(f=>f.type==='launch'&&f.id===pad.id);
    assert.equal(launches.length,1,'o foguete sobe da Base de lançamento');
    assert.ok(keys.some(k=>k.startsWith('b:')&&k.includes(':launchSite:')&&k.endsWith(':nr')),'a base sem o foguete enquanto ele sobe');
    R.addEffect('launch',pad.x+1.5,pad.y+1.5,{id:pad.id,player:1});
    assert.equal(R.effects.filter(f=>f.type==='launch'&&f.id===pad.id).length,1,'o mesmo lançamento, pelo evento, não se repete');
    const held=stateHash(g);
    for(let i=0;i<6;i++)R.draw(g,view(1,true));
    assert.equal(stateHash(g),held,'desenhar a descida, o vapor e a subida não muda a partida');
    // a fragata que some das entidades afunda na água, só no desenho
    removeEntity(g,frigate);const after=stateHash(g);
    R.draw(g,view(1,true));
    assert.ok(R.effects.some(f=>f.type==='navySink'&&f.art==='frigate'),'a fragata que some afunda');
    for(let i=0;i<8;i++)R.draw(g,view(1,true));
    assert.equal(stateHash(g),after,'o afundamento é só desenho');
  });
  it('partida da era 10 com a IA nos dois lados, desenhada por um tempo, não muda a simulação; o submarino inimigo só aparece detectado, no mapa e no minimapa',async()=>{
    const d=await data();
    const mk=()=>{const g=createGame(d,'free_procedural',{seed:7,size:96,difficulty:'normal',era:10});for(const p of g.s.players)if(p&&!p.neutral)p.controller='ai';return g;};
    const A=mk(),B=mk();
    for(let i=0;i<5;i++){step(A);step(B);}
    // o mesmo arranjo nas duas: as unidades da era 10 em volta da cidade 1, a Base com o satélite quase pronto, a Usina com
    // urânio, a fragata e o submarino da cidade 2 no lago perto dela
    const setup=(g)=>{
      const m=g.s.map,home=homeOf(g,1),hx=home.x+1.5,hy=home.y+1.5,me=g.s.players[1],u={};
      let n=0;for(const type of ['jetFighter','attackHelicopter','transportHelicopter','battleTank','atgm','samBattery','missileLauncher']){u[type]=spawn(g,type,1,hx+3+(n%4)*2.2,hy+3.5+Math.floor(n/4)*2.4);n++;}
      const site=freeSpot(g,hx,hy,3,5),plantAt=freeSpot(g,hx,hy,3,5,[site]);
      const pad=place(g,'launchSite',1,site.x,site.y),plant=place(g,'nuclearPlant',1,plantAt.x,plantAt.y);
      pad.queue.push({kind:'unit',type:'satellite',remaining:0.6,paid:{}});
      me.resources.uranium=(me.resources.uranium||0)+40;
      const mine=[...g.s.entities.values()].filter(e=>e.kind==='unit'&&e.owner===1);
      const water=[];for(let y=0;y<m.h;y++)for(let x=0;x<m.w;x++)if(m.terrain[y*m.w+x]===TERRAIN.WATER&&me.visible[y*m.w+x]===1){const far=Math.min(...mine.map(e=>Math.hypot(e.x-x-.5,e.y-y-.5)));water.push({x,y,far});}
      water.sort((p,q)=>q.far-p.far||p.x-q.x||p.y-q.y);
      const t=water[0],sub=spawn(g,'submarine',2,t.x+.5,t.y+.5);
      const other=water.find(w=>Math.hypot(w.x-t.x,w.y-t.y)>2.5)||water[water.length-1];
      const frigate=spawn(g,'frigate',2,other.x+.5,other.y+.5);
      return {u,pad,plant,sub,frigate,t,hx,hy};
    };
    const a=setup(A),b=setup(B);
    assert.ok(a.t&&a.t.far>2.5,'há água à vista da cidade 1 longe das unidades dela');
    assert.equal(stateHash(A),stateHash(B),'as duas partidas começam iguais');
    const R=offscreen(1280,900);R.cam.centerOn(a.hx+1,a.hy+1);
    // o submarino inimigo à vista, mas longe das unidades da cidade 1: não aparece, nem no minimapa
    const color2=A.data.factions[A.s.players[2].faction].color.toLowerCase();
    const mini=(pid)=>{const mm=new Minimap(document.createElement('canvas'));mm.rebuild(A,pid,false);const p=mm.buf.getContext('2d').getImageData(Math.floor(a.sub.x),Math.floor(a.sub.y),1,1).data;return '#'+[p[0],p[1],p[2]].map(v=>v.toString(16).padStart(2,'0')).join('');};
    assert.ok(!isVisibleTo(A,1,a.sub),'o submarino segue escondido (core/systems.js)');
    let keys=drawnKeys(R,A,view(1,false));
    assert.ok(!keys.some(k=>k.startsWith('cwn:submarine:')),'o submarino escondido não é desenhado');
    assert.ok(keys.some(k=>k.startsWith('cwn:frigate:')),'a fragata inimiga à vista é desenhada');
    assert.ok(mini(1)!==color2,'nem aparece no minimapa');
    keys=drawnKeys(R,A,view(2,false));
    assert.ok(keys.some(k=>k.startsWith('cwn:submarine:')),'o dono vê o próprio submarino');
    assert.equal(mini(2),color2,'e o vê no minimapa');
    // uma unidade da cidade 1 ao lado dele (nas duas partidas): agora ele aparece
    const land=(g,t)=>{const m=g.s.map;for(let r=1;r<=2;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){const x=t.x+dx,y=t.y+dy;if(x>0&&y>0&&x<m.w-1&&y<m.h-1&&m.terrain[y*m.w+x]!==TERRAIN.WATER&&isPassable(m,x,y)&&!m.occ[y*m.w+x])return {x,y};}return {x:t.x+1,y:t.y};};
    const la=land(A,a.t),lb=land(B,b.t);spawn(A,'rifleman',1,la.x+.5,la.y+.5);spawn(B,'rifleman',1,lb.x+.5,lb.y+.5);
    assert.ok(isVisibleTo(A,1,a.sub),'detectado pela unidade ao lado');
    keys=drawnKeys(R,A,view(1,false));
    assert.ok(keys.some(k=>k.startsWith('cwn:submarine:')),'o submarino detectado é desenhado');
    assert.equal(mini(1),color2,'e aparece no minimapa');
    // a partida corre 30 s com a IA nos dois lados; uma é desenhada a cada três passos e a outra não
    let launched=false;
    for(let i=0;i<300;i++){step(A);step(B);if(i%3===0){R.draw(A,view(1,true));launched||=R.effects.some(f=>f.type==='launch');}}
    assert.equal(stateHash(A),stateHash(B),'desenhar não muda a partida');
    assert.ok(launched,'o foguete do satélite subiu da base durante a partida');
    assert.ok((A.s.players[1].reactorUntil||0)>A.s.tick,'a usina ligada com o urânio');
    const cache=[...R.sprites.cache.keys()];
    for(const prefix of ['cw:jetFighter','cw:attackHelicopter','cw:transportHelicopter','cw9:battleTank','cw9:samBattery','cw9:missileLauncher','cwn:frigate','cwn:submarine'])assert.ok(cache.some(k=>k.startsWith(prefix)),'desenhou '+prefix);
    assert.ok(cache.some(k=>k.includes(':atgm:')),'desenhou o míssil anticarro');
    assert.ok(cache.some(k=>k.startsWith('b:')&&k.includes(':launchSite:'))&&cache.some(k=>k.startsWith('b:')&&k.includes(':nuclearPlant:')),'desenhou a Base e a Usina');
  });
});

import {loadTerrainMaterials} from '../src/render/terrain-materials.js';
import {Sound} from '../src/audio/sound.js';
import {describe,it,assert} from './harness.js';
import {newGame,place,spawn} from './helpers.js';
import {productionActivity,productionMessage,buildingActive} from '../src/render/activity.js';
import {SettlementTrails,entrance} from '../src/render/trails.js';
import {SettlementAmbience} from '../src/audio/ambience.js';
import {stateHash} from '../src/core/save.js';
import {renderMusic} from '../src/audio/music.js';
import {Renderer} from '../src/render/renderer.js';
import {loadGroundedArt} from '../src/render/grounded-art.js';
describe('Vida e clareza do assentamento',()=>{
  it('entradas regionais respeitam bloqueios e pavimento de ligação não atravessa água',async()=>{
    const g=await newGame();g.s.entities.clear();g.s.map.occ.fill(0);g.s.map.terrain.fill(0);
    const b=place(g,'center',1,20,20);place(g,'house',1,25,25);
    const d=entrance(g.s.map,b,'nihon');assert.ok(d.threshold.x>=b.x&&d.threshold.x<=b.x+b.size);
    g.s.map.terrain[d.y*g.s.map.w+d.x]=1;
    const other=entrance(g.s.map,b,'nihon');assert.ok(other&&(other.x!==d.x||other.y!==d.y));
    g.s.map.terrain.fill(0);const t=new SettlementTrails();t.theme='nihon';t.rebuild(g,1,false);assert.above(t.pavers.length,0);
    t.yards=[];t.edges=t.grit=t.cart=t.foot=t.wheels=new Path2D();g.s.map.terrain.fill(1);await loadGroundedArt();
    const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');t.paint(x,{zoom:1,x:-320,y:400,w:640,h:480},g.s.map);
    assert.ok(!x.getImageData(0,0,640,480).data.some((v,i)=>i%4===3&&v));
  });
  it('pátios não revelam construções inimigas nem aparecem sobre água',async()=>{
    const g=await newGame(),t=new SettlementTrails();g.s.entities.clear();g.s.map.occ.fill(0);g.s.players[1].seen.clear();
    const own=place(g,'house',1,20,20);place(g,'house',2,30,30);
    t.rebuild(g,1,false);assert.equal(t.yards.length,1);assert.equal(t.yards[0].x,own.x);
    const c=document.createElement('canvas');c.width=640;c.height=480;g.s.map.terrain.fill(1);
    const ctx=c.getContext('2d'),hash=stateHash(g);await loadGroundedArt();await loadTerrainMaterials();
    for(const theme of ['', 'nihon', 'industrial']){t.theme=theme;t.paint(ctx,{zoom:1,x:-320,y:400},g.s.map);}
    assert.ok(!ctx.getImageData(0,0,640,480).data.some((v,i)=>i%4===3&&v));assert.equal(stateHash(g),hash);
  });
  it('modo equilibrado limita pixels internos sem mudar coordenadas da câmera',()=>{
    const r=new Renderer(document.createElement('canvas'),{t:k=>k},{renderScale:'balanced'});
    r.cam.w=3840;r.cam.h=2160;const before=r.cam.toScreen(20,20),d=r.density();
    assert.atMost(3840*2160*d*d,3686401);assert.deepEqual(r.cam.toScreen(20,20),before);
    r.cam.w=1920;r.cam.h=1080;assert.above(r.density(),.99);
  });
  it('música de desenvolvimento soa sem saturação',async()=>{
    const b=await renderMusic(4,{seed:7,mood:'development'});let peak=0;
    for(const v of b.getChannelData(0)){assert.ok(Number.isFinite(v));peak=Math.max(peak,Math.abs(v));}
    assert.above(peak,.01);assert.atMost(peak,.6);
  });
  it('campos distinguem ausência, deslocamento e trabalho real sem mudar a partida',async()=>{
    const g=await newGame();g.s.map.terrain.fill(0);const b=place(g,'pasture',1,20,20),u=spawn(g,'worker',1,20.5,20.5);
    assert.ok(productionMessage(g,b,productionActivity(g)).startsWith('Sem trabalhador'));
    u.order={type:'gather',target:b.id,res:'food'};
    assert.ok(productionMessage(g,b,productionActivity(g)).includes('deslocamento'));
    u.workT=g.s.tick;const hash=stateHash(g),active=productionActivity(g);
    assert.equal(active.get(b.id),1);assert.ok(buildingActive(g,b,active));assert.equal(stateHash(g),hash);
    g.s.tick+=3;assert.ok(!productionActivity(g).has(b.id));
  });
  it('cervejaria inativa não anuncia produção',async()=>{
    const g=await newGame(),b=place(g,'brewery',1,20,20);
    assert.ok(!buildingActive(g,b,new Map()));g.s.players[1].beerUntil=g.s.tick+20;assert.ok(buildingActive(g,b,new Map()));b.complete=false;assert.ok(!buildingActive(g,b,new Map()));
  });
  it('muralhas e canais não criam caminhos artificiais',async()=>{
    const g=await newGame();g.s.entities.clear();g.s.map.occ.fill(0);g.s.map.terrain.fill(0);
    place(g,'center',1,20,20);for(let i=0;i<12;i++)place(g,'wall',1,10+i,30);
    const trails=new SettlementTrails();trails.rebuild(g,1,false);assert.equal(trails.routes,0);
    place(g,'house',1,25,25);trails.rebuild(g,1,false);assert.above(trails.routes,0);
  });
  it('cache de trilhas cabe em 8 MiB e é invalidado ao reconstruir',async()=>{
    const g=await newGame(),trails=new SettlementTrails(),canvas=document.createElement('canvas');canvas.width=3840;canvas.height=2160;
    const cam={w:3840,h:2160,dpr:1,x:0,y:0,zoom:1},ctx=canvas.getContext('2d'),v={pid:1,revealAll:false};
    trails.draw(ctx,cam,g,v,1000);assert.atMost(trails.layer.width*trails.layer.height*4,8388608);
    const layer=trails.layer;trails.draw(ctx,cam,g,v,1100);assert.equal(trails.layer,layer);
    trails.rebuild(g,1,false);assert.equal(trails.layerKey,null);
  });
  it('som de trabalho respeita pausa, visibilidade e limitação de frequência',async()=>{
    const g=await newGame(),u=spawn(g,'worker',1,20,20),b=place(g,'pasture',1,21,20);u.workT=g.s.tick;u.order={type:'gather',res:'food',target:b.id};
    const cam={w:100,h:100,toScreen:()=>({x:50,y:50}),toWorld:()=>({x:20,y:20})},calls=[],sound=new Sound({sfxVolume:.7,musicVolume:.4},{context:new OfflineAudioContext(2,22050,22050)}),a=new SettlementAmbience();
    const play=sound.play.bind(sound);sound.play=(...args)=>{const accepted=play(...args);if(accepted)calls.push(args);return accepted;};
    g.s.players[1].visible.fill(0);a.update(g,cam,1,sound,true,false,1000);assert.equal(calls.length,0);
    a.update(g,cam,1,sound,false,true,2000);assert.equal(calls.length,0);
    a.update(g,cam,1,sound,true,true,3000);assert.equal(calls.length,1);
    a.update(g,cam,1,sound,true,true,3001);assert.equal(calls.length,1);
    u.order={type:'repair',target:b.id};a.update(g,cam,1,sound,true,true,4000);assert.equal(calls.length,1,'reparo usa impactos do renderer, sem som ambiente duplicado');
  });
});

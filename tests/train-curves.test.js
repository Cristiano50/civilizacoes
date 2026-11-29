import {loadTrainMaterials,trainMaterialRevision} from '../src/render/train-model.js';
import {describe,it,assert} from './harness.js';
import {trainPoses,TRAIN_CENTERS} from '../src/render/train.js';
import {railCurve,RAIL_GAUGE,TRAIN_SCALE,RAIL_SLEEPER,RAIL_BED,RAIL_DECK} from '../src/render/rail-geometry.js';
import {railPieces} from '../src/render/terrain.js';
import {paintTrainPart,TRAIN_PART_BOX} from '../src/render/industrial.js';
import {newGame,spawn} from './helpers.js';
import {Renderer} from '../src/render/renderer.js';
import {stateHash,serialize,deserialize} from '../src/core/save.js';
const path=[{x:10,y:10},{x:11,y:10},{x:12,y:10},{x:12,y:11},{x:12,y:12}];
describe('Trens articulados',()=>{
 it('materiais carregam uma vez e invalidam o cache anterior',async()=>{
 const before=trainMaterialRevision();assert.ok(await loadTrainMaterials());const after=trainMaterialRevision();assert.ok(after>=before&&after>0);assert.ok(await loadTrainMaterials());assert.equal(trainMaterialRevision(),after);
 });
 it('as quatro fases das bielas produzem imagens distintas',()=>{
 const images=new Set();for(let frame=0;frame<4;frame++){const c=document.createElement('canvas');c.width=320;c.height=320;const x=c.getContext('2d');x.translate(160,220);x.scale(4,4);paintTrainPart(x,{part:0,dir:0,frame,color:'#527486'});images.add(c.toDataURL());}assert.equal(images.size,4);
 });
 it('locomotiva passa pelo arco desenhado, não pelo vértice de 90 graus',()=>{
  const map={w:20,h:20,rail:new Uint8Array(400)};
  for(const [x,y]of [[11,10],[12,10],[12,11]])map.rail[y*20+x]=1;
  const route=[{x:11.5,y:10.5},{x:12.5,y:10.5},{x:12.5,y:11.5}];
  const c=trainPoses(route[1],{path:route,idx:2})[0],curve=railPieces(map,12,10)[0].pts;
  assert.ok(Math.hypot(c.x-12.5,c.y-10.5)>.1);
  assert.ok(curve.some(p=>Math.hypot(c.x-p[0],c.y-p[1])<1e-7));
  assert.ok(Math.abs(RAIL_GAUGE*32*Math.SQRT2-4.5*TRAIN_SCALE)<1e-9);assert.ok(RAIL_DECK>RAIL_BED&&RAIL_BED>RAIL_SLEEPER&&RAIL_SLEEPER>RAIL_GAUGE);
 });
 it('curva e contracurva mantêm orientação contínua nos dois sentidos',()=>{
  const route=[{x:0,y:0},{x:1,y:0},{x:2,y:0},{x:2,y:1},{x:3,y:1},{x:4,y:1}];
  for(const path of [route,[...route].reverse()]){let previous;
   for(let i=1;i<path.length;i++)for(let step=0;step<=100;step++){
    const a=path[i-1],b=path[i],t=step/100,c=trainPoses({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},{path,idx:i});
    if(previous)for(let j=0;j<4;j++){const delta=Math.abs(c[j].dir-previous[j].dir);assert.ok(Math.min(delta,8-delta)<=.25,'sem giro instantâneo');assert.ok(Math.hypot(c[j].x-previous[j].x,c[j].y-previous[j].y)<.025,'sem teletransporte');}previous=c;
   }
  }
 });
 it('vagões percorrem a curva em sequência, sem girarem como bloco',()=>{
 const cars=trainPoses({x:12,y:10.5},{path,idx:3});
 assert.ok(cars[0].dir>2.7);assert.equal(cars[3].dir,1);
 const curved=railCurve([11.5,10],[12,10],[12,10.5]);
 for(const c of cars)assert.ok(Math.abs(c.x-12)<1e-8||Math.abs(c.y-10)<1e-8||curved.some(p=>Math.hypot(c.x-p[0],c.y-p[1])<.03),'centro sobre o trilho curvo');
 });
 it('distâncias em linha reta preservam a escala original',()=>{
 const cars=trainPoses({x:11.3,y:10},{path,idx:2});
 for(const c of cars)assert.ok(Math.abs(Math.hypot(c.x-11.3,c.y-10)*32*Math.SQRT2-TRAIN_CENTERS[c.part])<1e-7);
 });
 it('ida, volta, início e fim geram posições finitas e estáveis',()=>{
 for(const route of [path,[...path].reverse(),[],[path[0]]])for(const idx of [0,1,route.length]){
 const pos=route[Math.min(idx,route.length-1)]||path[0],T={path:route,idx};
 const a=trainPoses(pos,T);assert.equal(JSON.stringify(a),JSON.stringify(trainPoses(pos,T)));
 for(const c of a)assert.ok(Number.isFinite(c.x+c.y+c.dir));
 }
 });
 it('interpolação atravessa um vértice sem salto de posição',()=>{
 const a=trainPoses({x:11.999,y:10},{path,idx:3}),b=trainPoses({x:12,y:10.001},{path,idx:3});
 for(let i=0;i<4;i++)assert.ok(Math.hypot(a[i].x-b[i].x,a[i].y-b[i].y)<.003);
 });
 it('todas as orientações cabem na caixa sem cortar rodas ou chaminé',()=>{
 for(let part=0;part<4;part++)for(let dir=0;dir<8;dir+=.125){
 const c=document.createElement('canvas');c.width=160;c.height=160;const x=c.getContext('2d');x.translate(80,80);paintTrainPart(x,{part,dir,frame:2,color:'#2964b3',cargo:'coal'});
 const px=x.getImageData(0,0,160,160).data;let ink=0;
 for(let y=0;y<160;y++)for(let xx=0;xx<160;xx++)if(px[(y*160+xx)*4+3]){ink++;assert.ok(xx-80>=TRAIN_PART_BOX.x0&&xx-80<TRAIN_PART_BOX.x1&&y-80>=TRAIN_PART_BOX.y0&&y-80<TRAIN_PART_BOX.y1,'limites '+part+':'+dir);}
 assert.above(ink,20);
 }
 });
 it('renderização e seleção seguem os vagões sem alterar a simulação',async()=>{
 const g=await newGame({scenario:'en_stockton'}),u=spawn(g,'locomotive',1,12,10.5);u.trade={path,idx:3,state:'out',cargo:{coal:10}};g.s.players[1].explored.fill(1);g.s.players[1].visible.fill(1);
 const canvas=document.createElement('canvas');canvas.width=800;canvas.height=600;
 const r=new Renderer(canvas,{t:k=>k},{renderScale:'native',textScale:1});r.dpr=r.cam.dpr=1;r.cam.w=800;r.cam.h=600;r.cam.centerOn(12,10);r.cam.setZoom(3.2);
 const view={pid:1,selection:new Set(),prev:new Map(),alpha:1,revealAll:true,running:false};const hash=stateHash(g);
 r.drawEntity(g,{e:u,c:{x:u.x,y:u.y}},view);
 const last=trainPoses(u,u.trade)[3],p=r.cam.toScreen(last.x,last.y);
 assert.equal(r.pick(g,1,p.x,p.y-8*r.cam.zoom,view)?.id,u.id);assert.equal(stateHash(g),hash);
 });
});

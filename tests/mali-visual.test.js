import {describe,it,assert} from './harness.js';
import {newGame} from './helpers.js';
import {stateHash} from '../src/core/save.js';
import {loadUnitArt,actionColumn} from '../src/render/villager.js';
import {maliArtInfo,cavalryColumn} from '../src/render/mali-art.js';
import {paintPerson,personKey,personBox} from '../src/render/figures.js';
import {pirogueKey,paintPirogue,PIROGUE_BOX} from '../src/render/sahel.js';
import {towerKey,paintTower,TOWER_BOX} from '../src/render/sprites.js';
import {merchantJourney,tradeOverview} from '../src/render/trade-readability.js';
import {governorKey} from '../src/ui/kingdom.js';
import {Renderer} from '../src/render/renderer.js';
import {makeUnit,addEntity} from '../src/core/state.js';
describe('Mali: arte e leitura da rede',()=>{
 it('renderizador exibe preparação, liberação e recuperação do fundeiro',async()=>{
  const g=await newGame(),p=g.s.map.starts[0],u=addEntity(g,makeUnit(g,'slinger',1,p.x+4,p.y+4)),target=addEntity(g,makeUnit(g,'spearman',2,p.x+7,p.y+4));u.atkT=100;u.order={type:'attack',target:target.id};
  const r=new Renderer(document.createElement('canvas'),{t:k=>k},{}),keys=[];r.blit=k=>keys.push(k);
  for(let age=0;age<6;age++){g.s.tick=100+age;r.drawEntity(g,{e:u,c:{x:u.x,y:u.y},remembered:false},{pid:1,revealAll:true,running:true,selection:new Set()});}
  for(const age of [0,3,5])assert.ok(keys.some(k=>k.includes(':a'+age+':')),'fase '+age+' ausente');
 });
 it('todas as células dos atlas carregam com margens transparentes',async()=>{
  await loadUnitArt();const all=maliArtInfo();assert.equal(all.length,8);
  for(const a of all)for(const c of a.cells){assert.ok(c.w>5&&c.h>5,a.name+' célula vazia');assert.ok(c.x>c.sx&&c.y>c.sy&&c.x+c.w<c.sx+c.sw&&c.y+c.h<c.sy+c.sh,a.name+' corta a célula');}
 });
 it('o cavaleiro mantém montaria e corpo em oito direções e seis fases da queda',async()=>{
  await loadUnitArt();const c=document.createElement('canvas');c.width=320;c.height=320;const x=c.getContext('2d');
  for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++){
   x.clearRect(0,0,320,320);x.save();x.translate(160,160);paintPerson(x,'horseman',{dir,anim:'die',frame});x.restore();
   const pixels=x.getImageData(0,0,320,320).data,box=personBox('die','horseman');let count=0;
   for(let y=0;y<320;y++)for(let xx=0;xx<320;xx++)if(pixels[(y*320+xx)*4+3]>40){count++;assert.ok(xx>=160+box.x0&&xx<160+box.x1&&y>=160+box.y0&&y<160+box.y1,'queda fora do cache');}assert.ok(count>300,'corpo ausente');
  }
 });
 it('ataque, dano e queda têm poses distintas, e a recuperação do fundeiro existe',()=>{
  assert.equal(cavalryColumn({anim:'attack',frame:3}),4);assert.equal(cavalryColumn({anim:'idle',hurt:true}),5);assert.equal(cavalryColumn({anim:'die',frame:5}),7);
  assert.equal(actionColumn({anim:'attack',frame:3}),2);assert.equal(actionColumn({anim:'attack',frame:5}),3);
  assert.ok(personKey('horseman',{hurt:true})!==personKey('horseman',{}));
 });
 it('pirogas e torres não compartilham a mesma chave em direções diferentes',()=>{
  for(const key of [pirogueKey,towerKey])assert.equal(new Set(Array.from({length:8},(_,dir)=>key({dir}))).size,8);
 });
 it('figurino do fundeiro cabe no cache em marcha, arremesso e queda',async()=>{
  await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=320;const x=c.getContext('2d');
  for(const anim of ['walk','attack','die'])for(let dir=0;dir<8;dir++)for(let frame=0;frame<6;frame++){
   x.clearRect(0,0,320,320);x.save();x.translate(160,160);paintPerson(x,'slinger',{arch:'banco',faction:'lagash',dir,anim,frame,compact:true,shape:'diamond',color:'#388c62'});x.restore();const d=x.getImageData(0,0,320,320).data,b=personBox(anim,'slinger');
   for(let y=0;y<320;y++)for(let xx=0;xx<320;xx++)if(d[(y*320+xx)*4+3]>40)assert.ok(xx>=160+b.x0&&xx<160+b.x1&&y>=160+b.y0&&y<160+b.y1,anim+' corta a figura');
  }
 });
 it('transportes e torres cabem nas caixas de desenho em todas as vistas',async()=>{
  await loadUnitArt();const c=document.createElement('canvas');c.width=c.height=320;const x=c.getContext('2d');
  for(const [paint,box]of [[paintPirogue,PIROGUE_BOX],[paintTower,TOWER_BOX]])for(let dir=0;dir<8;dir++){
   x.clearRect(0,0,320,320);x.save();x.translate(160,160);paint(x,{dir,frame:0,noMarker:true});x.restore();const d=x.getImageData(0,0,320,320).data;
   for(let y=0;y<320;y++)for(let xx=0;xx<320;xx++)if(d[(y*320+xx)*4+3]>40)assert.ok(xx>=160+box.x0&&xx<160+box.x1&&y>=160+box.y0&&y<160+box.y1,'transporte fora do cache');
  }
 });
 it('resumo da rede respeita cidades não vistas e não modifica a simulação',async()=>{
  const g=await newGame({scenario:'ml_gold'}),p=g.s.players[1];p.seen.clear();const before=stateHash(g),o=tradeOverview(g,1);
  assert.ok(o.cities.some(c=>!c.known));assert.ok(o.cities.filter(c=>!c.known).every(c=>c.id===null));assert.equal(stateHash(g),before);assert.equal(o.required,180);
 });
 it('mercador distingue carregamento, bloqueio e caminho de ida/volta',async()=>{
  const g=await newGame({scenario:'ml_gold'}),u={net:{flow:0,step:0,dir:1,wait:3,held:false}};
  const a=merchantJourney(g,u);assert.equal(a.reason,'loading');u.net.wait=0;u.net.held=true;assert.equal(merchantJourney(g,u).reason,'blocked');u.net.dir=-1;const b=merchantJourney(g,u);assert.equal(a.from,b.to);assert.equal(a.to,b.from);
 });
 it('administração local usa o termo do capítulo de Mali',async()=>{const g=await newGame({scenario:'ml_gold'});assert.equal(governorKey(g,1,'local'),'gov.local.ml');});
});

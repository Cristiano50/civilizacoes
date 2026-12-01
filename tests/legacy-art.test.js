// Rodada 58: as folhas que a abertura esperava antes do menu (src/render/legacy-art.js) chegam depois dele, e a partida
// as espera atrás da tela de carregamento. Quem desenhou antes delas tem os sprites refeitos quando elas chegam.
import {describe,it,assert} from './harness.js';
import {newGame} from './helpers.js';
import {loadLegacyArt,legacyArtRevision,artArrivals} from '../src/render/legacy-art.js';
import {prepareSceneArt} from '../src/render/scene-preload.js';
import {hasDirectional} from '../src/render/villager.js';
import {drawScenery} from '../src/render/scenery.js';
import {Renderer} from '../src/render/renderer.js';

const view=()=>({pid:1,selection:new Set(),placement:null,drag:null,prev:new Map(),alpha:0,revealAll:true,marker:null,running:false,dt:0});
function offscreen(g){
 const canvas=document.createElement('canvas'),R=new Renderer(canvas,{t:k=>k},{textScale:1,renderScale:'native'});
 R.density=()=>1;canvas.width=480;canvas.height=270;R.dpr=1;R.cam.dpr=1;R.cam.w=480;R.cam.h=270;
 const home=[...g.s.entities.values()].find(e=>e.kind==='building'&&e.type==='center'&&e.owner===1);
 R.cam.centerOn(home.x+1.5,home.y+1.5);return R;
}

describe('Folhas da abertura depois do menu (rodada 58)',()=>{
 it('a partida espera as folhas que a abertura esperava, uma vez por página',async()=>{
  const g=await newGame(),before=legacyArtRevision();
  const status=await prepareSceneArt(g,[undefined,undefined]);
  assert.ok(status&&typeof status.ready==='boolean','a tela de carregamento recebe o estado');
  assert.ok(legacyArtRevision()>=1&&legacyArtRevision()>=before,'as folhas antigas terminaram antes de liberar a cena');
  assert.ok(hasDirectional('worker',{faction:'lagash',anim:'walk',dir:0}),'folha de 8 direções do trabalhador de Lagash');
  const c=document.createElement('canvas');c.width=c.height=64;assert.ok(drawScenery(c.getContext('2d'),'palm',40,60,2),'cenário pintado');
  const p=loadLegacyArt();assert.equal(loadLegacyArt(),p,'a mesma carga, sem baixar de novo');assert.equal(await p,true);
  const r=legacyArtRevision();await loadLegacyArt();assert.equal(legacyArtRevision(),r,'a revisão só muda quando a carga termina');
 });
 it('sprites desenhados antes das folhas são refeitos uma vez quando elas chegam',async()=>{
  const g=await newGame(),R=offscreen(g);
  R.draw(g,view());
  assert.equal(R.legacyRev,legacyArtRevision(),'o desenho guarda a revisão vista');
  let cleared=0;const clear=R.sprites.clear.bind(R.sprites);R.sprites.clear=()=>{cleared++;clear();};
  R.draw(g,view());assert.equal(cleared,0,'sem folha nova, nada é refeito');
  R.legacyRev=legacyArtRevision()-1;   // como se a carga terminasse agora
  R.draw(g,view());assert.equal(cleared,1,'refeitos uma vez');
  R.draw(g,view());assert.equal(cleared,1,'e só uma');
 });
 it('cada arquivo de art/ que chega conta para a tela de carregamento',async()=>{
  const from=artArrivals(),img=new Image();
  await new Promise(resolve=>{img.onload=img.onerror=resolve;img.src=new URL('../art/fundeiro/umma-gear.png?r='+Math.random(),import.meta.url).href;});
  for(let i=0;i<20&&artArrivals()===from;i++)await new Promise(r=>setTimeout(r,50));
  assert.above(artArrivals(),from);
 });
 it('a abertura não pede as folhas antigas: só a partida e as telas da partida em rede',async()=>{
  const read=async p=>(await (await fetch(new URL(p,import.meta.url).href,{cache:'no-store'})).text());
  const main=await read('../src/main.js'),mp=await read('../src/ui/multiplayer.js'),scene=await read('../src/render/scene-preload.js');
  assert.ok(!/loadUnitArt|loadScenery|loadTrainMaterials|loadLegacyArt/.test(main),'main.js não carrega as folhas antigas');
  assert.ok(/loadLegacyArt\(\)/.test(scene),'a cena as pede');
  assert.equal((mp.match(/loadLegacyArt\(\)/g)||[]).length,2,'criar e entrar numa sala as pedem');
 });
});

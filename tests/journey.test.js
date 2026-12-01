import {describe,it,assert} from './harness.js';
import {entrance,loadingPresentation,welcomeToMap,previewRelief} from '../src/ui/journey.js';
import {softFogAlpha} from '../src/render/soft-fog.js';
import {Minimap} from '../src/render/minimap.js';
const app=()=>({i18n:{primary:'pt-BR',t:k=>k},data:{scenarios:{test:{chapter:8,titleKey:'A corrida dos chips'}}}});
describe('Jornada de entrada',()=>{
 it('prévia suaviza o solo sem alterar água, vaus, trilhos ou o mapa original',()=>{
  const map={w:9,h:9,terrain:new Uint8Array(81),rail:new Uint8Array(81)};
  for(let y=0;y<9;y++)for(let x=4;x<9;x++)map.terrain[y*9+x]=4;
  map.terrain[40]=1;map.terrain[41]=2;map.rail[42]=1;
  const g={s:{map,players:{1:{explored:new Uint8Array(81).fill(1),visible:new Uint8Array(81).fill(1)}},entities:new Map()}},before=JSON.stringify(map);
  const m=new Minimap(document.createElement('canvas'));m.rebuild(g,1,true);
  const exact=m.buf.getContext('2d').getImageData(0,0,9,9).data;
  m.rebuild(g,1,true,true);const painted=m.buf.getContext('2d').getImageData(0,0,9,9).data;
  for(const i of [40,41,42])assert.deepEqual([...painted.slice(i*4,i*4+4)],[...exact.slice(i*4,i*4+4)]);
  assert.ok(painted[3*4]!==exact[3*4]);assert.equal(JSON.stringify(map),before);
  m.rebuild(g,1,true);assert.deepEqual([...m.buf.getContext('2d').getImageData(0,0,9,9).data],[...exact]);
 });
 it('acabamento da névoa preserva sigilo, memória e estado da simulação',()=>{
  const map={w:5,h:5},p={explored:new Uint8Array(25).fill(1),visible:new Uint8Array(25).fill(1)};
  assert.equal(softFogAlpha(p,map,2,2),0);p.explored[11]=0;const before=JSON.stringify(p);
  assert.equal(softFogAlpha(p,map,1,2),255);assert.ok(softFogAlpha(p,map,2,2)>0);
  assert.equal(JSON.stringify(p),before);p.visible[12]=0;assert.ok(softFogAlpha(p,map,2,2)>=115);
 });
 it('entrada preserva continuar e encaminha cada modo sem iniciar partida',()=>{
  const root=document.createElement('div');root.id='menu';const box=document.createElement('div');root.append(box);document.body.append(root);
  const resume=document.createElement('button');resume.id='btn-continue';let resumed=0;resume.onclick=()=>resumed++;box.append(resume);
  const a=app(),picked=[],e=entrance(box,a,i=>picked.push(i));e.show();assert.equal(a.lobbyTab,-1);assert.ok(box.classList.contains('journey-home'));
  box.querySelector('#journey-continue').click();assert.equal(resumed,1);
  for(let i=0;i<4;i++)box.querySelector('#journey-mode-'+i).click();assert.deepEqual(picked,[0,1,2,3]);root.remove();
 });
 it('carregamento tem status acessível e arte específica do capítulo',()=>{
  const node=loadingPresentation(app(),{s:{scenarioId:'test'}});assert.ok(node.querySelector('[role=status][aria-live=polite]'));assert.ok(node.querySelector('.journey-loading-scene').style.backgroundImage.includes('chips-cover.webp'));assert.ok(!node.textContent.includes('%'));
 });
 it('dica de entrada pode ser fechada e não aparece em rede ou partida avançada',()=>{
  const a=app(),g={s:{scenarioId:'test',tick:0}};a.g=g;welcomeToMap(a,g);assert.ok(document.querySelector('.journey-arrival'));document.querySelector('.journey-arrival button').click();assert.ok(!document.querySelector('.journey-arrival'));
  a.net={};welcomeToMap(a,g);assert.ok(!document.querySelector('.journey-arrival'));a.net=null;g.s.tick=20;welcomeToMap(a,g);assert.ok(!document.querySelector('.journey-arrival'));
 });
 it('sombreamento da prévia preserva mapa e estado do desenho',()=>{
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),m={w:5,h:5,terrain:Array(25).fill(0),hill:Array(25).fill(0),passes:[{kind:'ramp',x:2,y:2}]};m.hill[12]=1;m.terrain[6]=2;m.terrain[7]=2;const before=JSON.stringify(m);ctx.fillStyle='#123456';ctx.lineWidth=7;previewRelief(ctx,m,(x,y)=>({x:x*5,y:y*5}));assert.equal(ctx.fillStyle,'#123456');assert.equal(ctx.lineWidth,7);assert.equal(JSON.stringify(m),before);
 });
});

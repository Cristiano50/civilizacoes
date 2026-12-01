import {describe,it,assert} from './harness.js';
import {COLDWAR_ART,loadColdwarArt,coldwarArtInfo,coldwarArtRevision,coldwarCell,coldwarFrame,paintColdwarSprite,paintedColdwarThumbnail} from '../src/render/coldwar-art.js';
import {personKey} from '../src/render/figures.js';
import {coldwarStatus} from '../src/ui/coldwar-status.js';
const canvas=()=>{const c=document.createElement('canvas');c.width=c.height=400;return [c,c.getContext('2d',{willReadFrequently:true})];};
describe('Era 10 — artes pintadas e indicadores',()=>{
 it('carrega todas as folhas, células e transparência; recortes não incluem vizinhos',async()=>{
  assert.ok((await loadColdwarArt()).every(Boolean));const info=coldwarArtInfo();assert.equal(Object.keys(info).length,Object.keys(COLDWAR_ART).length);
  for(const [id,s]of Object.entries(info)){const [cols,rows]=COLDWAR_ART[id];assert.equal(s.cells.length,cols*rows,id);for(const c of s.cells){assert.ok(c.w>12&&c.h>12,id+' célula vazia');assert.ok(c.w<s.width*.98||cols===1,id+' faixa inteira');}}
  const rev=coldwarArtRevision();await loadColdwarArt();assert.equal(rev,coldwarArtRevision());
 });
 it('cada unidade tem oito vistas distintas e mantém o contexto do canvas',()=>{
  for(const type of ['battleTank','atgm','samBattery','missileLauncher','jetFighter','attackHelicopter','transportHelicopter','frigate','submarine']){const [c,x]=canvas(),seen=new Set();for(let dir=0;dir<8;dir++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);const m=x.getTransform();assert.ok(paintColdwarSprite(x,type,{dir,aim:dir,noMarker:true,integrity:1}));assert.equal(x.getTransform().a,m.a);assert.equal(x.getTransform().e,m.e);x.restore();seen.add(c.toDataURL());}assert.equal(seen.size,8,type);}
 });
 it('torre e lançador giram sem depender da direção do casco',()=>{
  for(const type of ['battleTank','samBattery']){const [c,x]=canvas(),seen=new Set();for(let aim=0;aim<8;aim++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);paintColdwarSprite(x,type,{dir:2,aim,noMarker:true,raised:true});x.restore();seen.add(c.toDataURL());}assert.equal(seen.size,8,type);}
 });
 it('danos preservam munição e obra/ruína não usam a arte pronta',()=>{
  for(let erect=0;erect<5;erect++)assert.equal(Math.floor(coldwarCell('missileLauncher',{erect,integrity:.2})/8),erect);
  assert.notEqual(coldwarCell('missileLauncher',{missile:false}),coldwarCell('missileLauncher',{missile:true}));
  assert.notEqual(coldwarCell('launchSite',{complete:true}),coldwarCell('launchSite',{complete:true,noRocket:true}));
  assert.equal(coldwarCell('nuclearPlant',{complete:false,progress:.1}),0);assert.equal(coldwarCell('nuclearPlant',{ruin:true}),7);
 });
 it('recarga em quatro etapas e queda diferem visualmente',()=>{
  const [c,x]=canvas(),seen=new Set();for(let frame=0;frame<4;frame++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);paintColdwarSprite(x,'atgm',{dir:5,anim:'reload',frame,noMarker:true});x.restore();seen.add(c.toDataURL());}assert.equal(seen.size,4);
  assert.notEqual(coldwarCell('atgm',{anim:'die',frame:0}),coldwarCell('atgm',{anim:'die',frame:5}));
 });
 it('miniaturas são 288px com margem transparente nos quatro lados',async()=>{
  for(const type of Object.keys(COLDWAR_ART).filter(id=>!id.includes('-'))){const im=new Image();im.src=paintedColdwarThumbnail(type);await im.decode();assert.equal(im.width,288,type);const [c,x]=canvas();x.drawImage(im,0,0);const p=x.getImageData(0,0,288,288).data;for(let i=0;i<288;i++)for(const j of [i,287*288+i,i*288,i*288+287])assert.equal(p[j*4+3],0,type+' borda');}
 });
 it('indicadores respeitam tempo da recarga e não revelam dados inimigos',()=>{
  const g={s:{tick:35,players:[null,{}]},data:{units:{atgm:{cooldown:6,shot:{release:3}}},buildings:{}}},e={type:'atgm',owner:1,atkT:10};
  const s=coldwarStatus(g,e,1);assert.ok(s[0].text.includes('3.5'));assert.equal(coldwarStatus(g,e,2).length,0);g.s.tick=100;assert.equal(coldwarStatus(g,e,1)[0].text,'Arma pronta');
 });
 it('rotores e esteiras continuam animados em movimento e com avarias',()=>{
  for(const type of ['attackHelicopter','transportHelicopter','battleTank','samBattery'])for(const integrity of [1,.4]){const [c,x]=canvas(),seen=new Set();for(let frame=0;frame<4;frame++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);paintColdwarSprite(x,type,{dir:1,aim:1,moving:true,integrity,frame,noMarker:true});x.restore();seen.add(c.toDataURL());}assert.equal(seen.size,4,type+' '+integrity);}
 });
 it('submarino avariado mantém a folha submersa e não altera a variante de superfície',()=>{
  for(let dir=0;dir<8;dir++)for(const dmg of [1,2]){assert.equal(coldwarFrame('submarine',{dir,dmg}).id,'submarine-submerged');assert.equal(coldwarFrame('submarine',{dir,dmg,surface:true}).id,'submarine');}
 });
 it('ajoelhar, levantar e queda têm poses próprias sem colisão de cache',()=>{
  assert.notEqual(personKey('atgm',{anim:'rise',frame:0}),personKey('atgm',{anim:'idle',frame:0}));
  assert.equal(coldwarFrame('atgm',{anim:'deploy',frame:1}).id,'atgm-transition');
  const frames=[0,1,5].map(frame=>JSON.stringify(coldwarFrame('atgm',{anim:'die',frame})));assert.equal(new Set(frames).size,3);
 });
 it('direções corrigidas usam pinturas próprias e foguete de plataforma é composto',()=>{
  assert.equal(coldwarFrame('frigate',{dir:0}).id,'frigate-e');
  for(const integrity of [1,.2])for(let erect=0;erect<5;erect++)assert.equal(coldwarFrame('missileLauncher',{dir:1,integrity,erect}).id,'missileLauncher-se');
  assert.equal(coldwarFrame('launchSite',{complete:true}).index,3);
  const s=coldwarArtInfo()['frigate-e'];for(const c of s.cells)assert.ok(c.h<300,'quadro da fragata inclui vizinho');
 });
});

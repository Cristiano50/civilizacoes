import {describe,it,assert} from './harness.js';
import {AVIATION_ART,loadAviationArt,aviationInfo,aviationRow,paintAviationSprite,aviationRevision} from '../src/render/aviation-art.js';
import {paintAviationAir,paintVehicle,paintCarrier,aviationThumbnail,aviationAirKey,vehicleKey,PLANE_BOX,VEHICLE_BOX,CARRIER_BOX,RADAR_BOX} from '../src/render/aviation.js';
import {paintPerson} from '../src/render/figures.js';
import {paintBuilding,paintRubble} from '../src/render/sprites.js';

const canvas=()=>{const c=document.createElement('canvas');c.width=c.height=400;return [c,c.getContext('2d')];};
describe('Era 9 — sprites pintados',()=>{
 it('carrega as doze folhas e todos os 544 quadros sem células vazias',async()=>{
  const ok=await loadAviationArt();assert.ok(ok.every(Boolean));const info=aviationInfo();assert.equal(Object.keys(info).length,12);
  assert.equal(Object.values(info).reduce((n,s)=>n+s.cells.length,0),544);
  for(const [id,s]of Object.entries(info)){assert.equal(s.cells.length,AVIATION_ART[id][0]*8);assert.ok(s.scale>0&&s.scale<2);for(const c of s.cells)assert.ok(c.w>12&&c.h>12&&c.x>=0&&c.y>=0&&c.x+c.w<=s.width&&c.y+c.h<=s.height,id);}
  const r=aviationRevision();await loadAviationArt();assert.equal(aviationRevision(),r);
 });
 it('quadros cabem nas caixas reais do cache sem cortar antenas ou asas',()=>{
  for(const [id,s]of Object.entries(aviationInfo())){
   const air=['monoplane','heavyBomber','transportPlane'].includes(id),box=air?PLANE_BOX:id==='carrier'?CARRIER_BOX:id==='radar'?RADAR_BOX:id.startsWith('bazooka')?{x0:-48,x1:48,y0:-64,y1:24}:VEHICLE_BOX,base=id==='radar'?35:id==='carrier'?14:air?0:3;
   for(const c of s.cells){const w=c.w*s.scale,h=c.h*s.scale;assert.ok(-w/2>=box.x0&&w/2<=box.x1&&base-(air?h/2:h)>=box.y0&&base+(air?h/2:0)<=box.y1,id);}
  }
 });
 it('oito direções são imagens distintas em todas as unidades',()=>{
  for(const type of Object.keys(AVIATION_ART).filter(t=>t!=='radar'&&!t.includes('-'))){const [c,x]=canvas(),seen=new Set();for(let dir=0;dir<8;dir++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);assert.ok(paintAviationSprite(x,type,{dir,noMarker:true}));x.restore();seen.add(c.toDataURL());}assert.equal(seen.size,8,type);}
 });
 it('seleciona movimento, disparo, recarga, dano, morte e obra',()=>{
  assert.equal(aviationRow('mediumTank',{moving:true,frame:0}),1);assert.equal(aviationRow('mediumTank',{moving:true,frame:1}),2);
  assert.equal(aviationRow('mediumTank',{fire:true}),3);assert.equal(aviationRow('mediumTank',{integrity:.3}),4);assert.equal(aviationRow('mediumTank',{dying:true}),5);
  assert.equal(aviationRow('rocketLauncher',{loaded:false}),4);assert.equal(aviationRow('bazooka',{anim:'reload'}),5);assert.equal(aviationRow('bazooka',{anim:'hurt'}),6);assert.equal(aviationRow('bazooka',{anim:'die',frame:5}),7);
  assert.equal(aviationRow('radar',{progress:.1}),0);assert.equal(aviationRow('radar',{progress:.7}),1);assert.equal(aviationRow('radar',{complete:true}),2);assert.equal(aviationRow('radar',{complete:true,dmg:2}),4);assert.equal(aviationRow('radar',{ruin:true}),5);
 });
 it('desenha direções e estados sem recortes na tela ou mutação de opções',()=>{
  const [c,x]=canvas();for(const type of Object.keys(AVIATION_ART).filter(t=>!t.includes('-')))for(let dir=0;dir<8;dir++)for(const state of [{},{moving:true,frame:1},{fire:true},{integrity:.25,dmg:2},{loaded:false,integrity:.25},{dying:true,ruin:true},{anim:'walk',frame:2},{anim:'reload'},{anim:'die',frame:5},{complete:false,progress:.1},{complete:true,radarFrame:dir}]){
   const o={dir,noMarker:true,hideMarker:true,...state},before=JSON.stringify(o);x.clearRect(0,0,400,400);x.save();x.translate(200,200);x.globalAlpha=.8;x.lineWidth=4;assert.ok(paintAviationSprite(x,type,o));assert.equal(x.globalAlpha,.8);assert.equal(x.lineWidth,4);x.restore();assert.equal(JSON.stringify(o),before);
   const d=x.getImageData(0,0,400,400).data;let n=0,edge=0;for(let y=0;y<400;y++)for(let xx=0;xx<400;xx++)if(d[(y*400+xx)*4+3]>100){n++;if(xx<3||xx>396||y<3||y>396)edge++;}assert.ok(n>40,type);assert.equal(edge,0,type);
  }
 });
 it('recarga da bazuca tem quatro quadros pintados distintos em cada direção',()=>{
  const [c,x]=canvas();for(let dir=0;dir<8;dir++){const images=new Set();for(let frame=0;frame<4;frame++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);paintAviationSprite(x,'bazooka',{dir,frame,anim:'reload',noMarker:true});x.restore();images.add(c.toDataURL());}assert.equal(images.size,4);}
 });
 it('torre pintada do tanque aponta independentemente do casco em oito direções',()=>{
 const [c,x]=canvas();for(let dir=0;dir<8;dir++){const images=new Set();for(let aim=0;aim<8;aim++){x.clearRect(0,0,400,400);x.save();x.translate(200,200);paintAviationSprite(x,'mediumTank',{dir,aim,noMarker:true});x.restore();images.add(c.toDataURL());}assert.equal(images.size,8);}
 });
 it('integra os desenhadores e distingue quadros nas chaves do cache',()=>{
  const [c,x]=canvas();x.translate(200,200);for(const type of ['monoplane','heavyBomber','transportPlane'])paintAviationAir(x,type,{dir:3});for(const type of ['mediumTank','aaGun','rocketLauncher'])paintVehicle(x,type,{dir:3});paintCarrier(x,{dir:3,planes:2});paintPerson(x,'bazooka',{dir:3,anim:'reload'});paintBuilding(x,{type:'radar',size:2},{complete:true,progress:1,stage:1});paintRubble(x,'radar',2,{stage:1});
  assert.ok(aviationAirKey('monoplane',{})!==aviationAirKey('monoplane',{banking:true}));assert.ok(aviationAirKey('transportPlane',{})!==aviationAirKey('transportPlane',{deploying:true}));assert.ok(vehicleKey('rocketLauncher',{})!==vehicleKey('rocketLauncher',{loaded:false}));assert.ok(vehicleKey('rocketLauncher',{loaded:false,integrity:.6})!==vehicleKey('rocketLauncher',{loaded:false,integrity:.4}));assert.ok(aviationAirKey('monoplane',{integrity:.6})!==aviationAirKey('monoplane',{integrity:.4}));
 });
 it('miniaturas pintadas de 288px permanecem dentro do quadro',async()=>{
  for(const type of Object.keys(AVIATION_ART).filter(t=>t!=='bazooka'&&!t.includes('-'))){const im=new Image();im.src=aviationThumbnail(type,'#406e91','square');await im.decode();assert.equal(im.width,288);const [c,x]=canvas();x.drawImage(im,0,0);const d=x.getImageData(0,0,288,288).data;let edge=0;for(let y=0;y<288;y++)for(let xx=0;xx<288;xx++)if((xx===0||xx===287||y===0||y===287)&&d[(y*288+xx)*4+3]>100)edge++;assert.equal(edge,0,type);}
 });
});

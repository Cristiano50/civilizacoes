import {paintFleetArt} from './fleet-art.js';
import {paintDhowArt} from './dhow-art.js';
import {dhowSinkPose} from './dhow-cycle.js';
const point=(dir,a,b=0,z=0)=>{const t=dir*Math.PI/4;return {x:a*Math.cos(t)-b*Math.sin(t),y:(a*Math.sin(t)+b*Math.cos(t))*.55-z};};
// Água e sinais transitórios não criam uma nova entrada no cache a cada quadro.
export function paintDhowFeedback(ctx,o,now,selected=false){
 const length=o.kind==='nau'||o.kind==='junk'?38:o.kind==='prau'?24:26;
 const p=point(o.dir,21,0,9),stern=point(o.dir,-length);
 if(o.wake){ctx.strokeStyle='rgba(225,244,242,.55)';ctx.lineWidth=.8;
  for(let j=0;j<3;j++){const t=(now/650+j/3)%1,q=point(o.dir,-length-1-t*17);ctx.globalAlpha=1-t;ctx.beginPath();ctx.ellipse(q.x,q.y,5+t*7,1.7+t*3,0,0,Math.PI);ctx.stroke();}ctx.globalAlpha=1;
 }
 if(o.attack&&(!o.kind||['dhow','prau'].includes(o.kind))){const back=o.attack===1?3:o.attack===2?0:1.5,hand=point(o.dir,21-back,0,12),tip=point(o.dir,24,0,12);
  ctx.strokeStyle='#51351e';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(tip.x,tip.y-3);ctx.quadraticCurveTo(tip.x+2,tip.y,tip.x,tip.y+3);ctx.stroke();
  ctx.strokeStyle='#ddd0a8';ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(tip.x,tip.y-3);ctx.lineTo(hand.x,hand.y);ctx.lineTo(tip.x,tip.y+3);ctx.stroke();
  if(o.attack===1){ctx.strokeStyle='#735235';ctx.beginPath();ctx.moveTo(hand.x,hand.y);ctx.lineTo(tip.x+3,tip.y);ctx.stroke();}
 }
 if(o.kind==='nau'&&o.attack>=2){const muzzle=point(o.dir,21,0,12);ctx.save();ctx.globalAlpha=o.attack===2?.85:.24;ctx.fillStyle=o.attack===2?'#ffd689':'#c6c2b7';ctx.beginPath();ctx.ellipse(muzzle.x,muzzle.y,o.attack===2?4:8,3,0,0,Math.PI*2);ctx.fill();ctx.restore();}
 if(o.kind==='junk'&&o.attack){const arm=point(o.dir,18,0,12);ctx.save();ctx.translate(arm.x,arm.y);ctx.rotate((o.attack===1?-.7:o.attack===2?.7:0)+o.dir*Math.PI/4);ctx.strokeStyle='#6b4827';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(-4,0);ctx.lineTo(4,0);ctx.stroke();ctx.fillStyle='#b59d7a';if(o.attack===1){ctx.beginPath();ctx.arc(4,0,1.5,0,Math.PI*2);ctx.fill();}ctx.restore();}
 if(o.hit>0){ctx.strokeStyle=`rgba(235,248,245,${o.hit})`;ctx.lineWidth=1;for(let i=0;i<4;i++){ctx.beginPath();ctx.moveTo(p.x,p.y+7);ctx.lineTo(p.x+(i-1.5)*5*(1-o.hit),p.y-7*(1-o.hit));ctx.stroke();}}
 if(o.repairing){const k=(now%700)/700;ctx.strokeStyle='rgba(170,228,180,.8)';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(stern.x,stern.y,5+k*5,2+k*2,0,0,Math.PI*2);ctx.stroke();
  const h=point(o.dir,-12,0,11);ctx.save();ctx.translate(h.x,h.y);ctx.rotate(-.7+Math.sin(now/130)*.6);ctx.strokeStyle='#b69361';ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-5);ctx.stroke();ctx.fillStyle='#bbb9ae';ctx.fillRect(-2,-6,4,2);ctx.restore();
 }
 if(selected&&(o.repairing||o.storm||o.near)){ctx.strokeStyle=o.storm?'#efae79':'#add5bd';ctx.lineWidth=1;ctx.setLineDash(o.storm?[3,2]:[]);ctx.beginPath();ctx.ellipse(0,2,length+5,12,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);}
}
export function paintDhowSink(ctx,o,age){
 const p=dhowSinkPose(age);if(p.alpha<=0)return;
 ctx.save();ctx.globalAlpha=p.alpha;ctx.beginPath();ctx.rect(-100,-130,200,134+22*(1-Math.min(1,p.t*4)));ctx.clip();ctx.translate(0,p.drop);ctx.rotate(p.tilt*(o.dir<4?1:-1));(o.kind&&o.kind!=='dhow'?paintFleetArt:paintDhowArt)(ctx,{...o,frame:0,damage:age<350?0:2});ctx.restore();
 ctx.save();ctx.globalAlpha=p.alpha;ctx.strokeStyle='#d2e6dd';ctx.lineWidth=1;
 for(let i=0;i<3;i++){const t=(p.t+i/3)%1;ctx.beginPath();ctx.ellipse(0,3,15+28*t,4+9*t,0,0,Math.PI*2);ctx.stroke();}
 if(age>400){ctx.fillStyle='#80623c';for(let i=0;i<5;i++){const a=i*2.1,dist=7+15*p.t;ctx.save();ctx.translate(Math.cos(a)*dist,Math.sin(a)*dist*.4+3);ctx.rotate(a);ctx.fillRect(-3,-.6,6,1.2);ctx.restore();}}
 ctx.restore();
}

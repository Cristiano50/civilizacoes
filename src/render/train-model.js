import {retryArt} from './art-retry.js';
// Trem detalhado: geometria projetada e materiais pintados, guardados no cache de sprites.
// Mesmas dimensões, bitola, centros e 64 orientações da rota articulada.
import {mix,rgb,shade} from './paint.js';
import {loadTrainDamageArt,loadPaintedTrain,paintPaintedTrainBody,paintedTrainReady,paintedTrainRevision} from './train-painted.js';
const textures=new Map();let loading=null,revision=0;
export const trainDamageLevel=(hp,max)=>!Number.isFinite(hp)||!(max>0)?0:hp/max<=.30?2:hp/max<=.65?1:0;
export const trainMaterialRevision=()=>revision+paintedTrainRevision();
export function loadTrainMaterials(){
 if(loading)return loading;
 return loading=Promise.all([new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)loading=null;resolve(false);});
  img.onload=()=>{
   for(const [i,name]of ['iron','wood','brass','soot'].entries()){
    const c=document.createElement('canvas');c.width=c.height=256;
    c.getContext('2d').drawImage(img,(i%2)*img.width/2,Math.floor(i/2)*img.height/2,img.width/2,img.height/2,0,0,256,256);textures.set(name,c);
   }
   revision++;resolve(true);
  };img.src=new URL('../../art/painted/train-materials-painted.png',import.meta.url).href;
 }),loadPaintedTrain(),loadRailDetails(),loadTrainDamageArt()]).then(results=>{if(results.some(v=>!v))loading=null;return results.every(Boolean);});
}
async function loadRailDetails(){
 return new Promise(resolve=>{const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  for(const [i,name]of ['wheel','coal','ballast','stone'].entries()){
   const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
   x.drawImage(img,i%2*img.width/2,Math.floor(i/2)*img.height/2,img.width/2,img.height/2,0,0,256,256);
   if(name==='wheel'){const d=x.getImageData(0,0,256,256).data;let l=256,t=256,r=0,b=0;for(let y=0;y<256;y++)for(let xx=0;xx<256;xx++)if(d[(y*256+xx)*4+3]>100){l=Math.min(l,xx);t=Math.min(t,y);r=Math.max(r,xx);b=Math.max(b,y);}const crop=document.createElement('canvas');crop.width=crop.height=256;crop.getContext('2d').drawImage(c,l,t,r-l+1,b-t+1,0,0,256,256);const cx=crop.getContext('2d');cx.globalCompositeOperation='source-atop';cx.fillStyle='rgba(28,25,21,.22)';cx.fillRect(0,0,256,256);textures.set(name,crop);}else textures.set(name,c);
  }revision++;resolve(true);
 };img.src=new URL('../../art/painted/rail-detail-materials.png',import.meta.url).href;});
}
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,k)=>a.map(v=>v*k);
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1));
const IRON='#434a49',DARK='#272b2b',STEEL='#9a9d91',BRASS='#c0a16a',WOOD='#916a47';
function path(ctx,p){ctx.beginPath();p.forEach((a,i)=>i?ctx.lineTo(a.x,a.y):ctx.moveTo(a.x,a.y));ctx.closePath();}

class Model{
 constructor(dir,damage=0){this.damage=damage;
  const a=dir*Math.PI/4;this.ct=Math.cos(a);this.st=Math.sin(a);this.faces=[];
  this.view=norm([this.st,this.ct,.5]);
  this.light=norm([-.62*this.ct-.25*this.st,.62*this.st-.25*this.ct,.85]);
 }
 project(p){return {x:p[0]*this.ct-p[1]*this.st,y:(p[0]*this.st+p[1]*this.ct)*.5-p[2]};}
 face(points,normal,color,material=null,options={}){
  if(dot(normal,this.view)<.001)return;
  const center=points.reduce((s,p)=>add(s,p),[0,0,0]).map(v=>v/points.length);
  this.faces.push({points:points.map(p=>this.project(p)),depth:dot(center,this.view)+(options.bias||0),normal,color,material,options,center,world:points});
 }
 box(f0,f1,r0,r1,z0,z1,color,material='iron',options={}){
  this.face([[f0,r0,z0],[f0,r1,z0],[f0,r1,z1],[f0,r0,z1]],[-1,0,0],color,material,options);
  this.face([[f1,r1,z0],[f1,r0,z0],[f1,r0,z1],[f1,r1,z1]],[1,0,0],color,material,options);
  this.face([[f1,r0,z0],[f0,r0,z0],[f0,r0,z1],[f1,r0,z1]],[0,-1,0],color,material,options);
  this.face([[f0,r1,z0],[f1,r1,z0],[f1,r1,z1],[f0,r1,z1]],[0,1,0],color,material,options);
  this.face([[f0,r0,z1],[f1,r0,z1],[f1,r1,z1],[f0,r1,z1]],[0,0,1],options.top||color,material,options);
 }
 tube(a,b,ra,rb,color,material='iron',n=24,caps=true){
  const axis=norm(sub(b,a)),u=norm(cross(axis,Math.abs(axis[2])>.9?[1,0,0]:[0,0,1])),v=cross(axis,u);
  const ring=(c,r,i)=>add(c,add(mul(u,Math.cos(i*2*Math.PI/n)*r),mul(v,Math.sin(i*2*Math.PI/n)*r)));
  for(let i=0;i<n;i++){
   const radial=add(mul(u,Math.cos((i+.5)*2*Math.PI/n)),mul(v,Math.sin((i+.5)*2*Math.PI/n)));
   const normal=norm(add(radial,mul(axis,(ra-rb)/(Math.hypot(...sub(b,a))||1))));
   this.face([ring(a,ra,i),ring(b,rb,i),ring(b,rb,i+1),ring(a,ra,i+1)],normal,color,material,{smooth:true});
  }
  if(caps){this.face(Array.from({length:n},(_,i)=>ring(a,ra,i)),mul(axis,-1),shade(color,.88),null,{smooth:true});this.face(Array.from({length:n},(_,i)=>ring(b,rb,i)),axis,color,null,{smooth:true});}
 }
 rod(a,b,r,color=STEEL){this.tube(a,b,r,r,color,'iron',6);}
 dome(f,r,z,R,H,color){
  for(let j=0;j<6;j++){
   const a=j/6*Math.PI/2,b=(j+1)/6*Math.PI/2;
   this.tube([f,r,z+Math.sin(a)*H],[f,r,z+Math.sin(b)*H],Math.cos(a)*R,Math.max(.01,Math.cos(b)*R),color,'brass',24,j===0);
  }
 }
 wheel(f,r,R,phase){
  const side=Math.sign(r),outer=r+side*.22,inner=r-side*.35,n=48;
  // Rim has depth and an open centre, rather than a flat filled disc.
  const pt=(a,rr,rad)=>[f+Math.cos(a)*rad,rr,R+Math.sin(a)*rad];
  for(let i=0;i<n;i++){
   const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2,c=(a+b)/2;
   this.face([pt(a,inner,R),pt(b,inner,R),pt(b,outer,R),pt(a,outer,R)],[Math.cos(c),0,Math.sin(c)],STEEL,'iron',{smooth:true});
   this.face([pt(a,outer,R),pt(b,outer,R),pt(b,outer,R-.62),pt(a,outer,R-.62)],[0,side,0],IRON,'iron',{smooth:true});
   this.face([pt(b,inner,R-.62),pt(a,inner,R-.62),pt(a,outer,R-.62),pt(b,outer,R-.62)],[-Math.cos(c),0,-Math.sin(c)],DARK,null,{smooth:true});
  }
  const count=textures.has('wheel')?0:R>4?10:7;
  for(let j=0;j<count;j++){
   const a=phase+j/count*Math.PI*2;
   this.rod([f+Math.cos(a)*.5,r,R+Math.sin(a)*.5],[f+Math.cos(a)*(R-.5),r,R+Math.sin(a)*(R-.5)],R>4?.28:.23,IRON);
  }
  if(textures.has('wheel'))this.face([[f-R,outer+side*.04,2*R],[f+R,outer+side*.04,2*R],[f+R,outer+side*.04,0],[f-R,outer+side*.04,0]],[0,side,0],IRON,null,{wheel:true,phase,bias:.08});
  this.tube([f,inner,R],[f,outer+side*.24,R],R*.20,R*.20,IRON,'iron',12);
  this.tube([f,outer+side*.25,R],[f,outer+side*.32,R],.36,.36,BRASS,'brass',10);
 }
 rivet(p,side='r'){
  const a=p.slice(),b=p.slice();b[side==='r'?1:side==='f'?0:2]+=.12;
  this.tube(a,b,.14,.12,STEEL,null,6);
 }
 render(ctx){
  this.faces.sort((a,b)=>a.depth-b.depth);
  for(const f of this.faces){
   if(f.options.wheel){const [a,b,,d]=f.points;ctx.save();ctx.transform((b.x-a.x)/256,(b.y-a.y)/256,(d.x-a.x)/256,(d.y-a.y)/256,a.x,a.y);ctx.translate(128,128);ctx.rotate(f.options.phase);ctx.drawImage(textures.get('wheel'),-128,-128);ctx.restore();continue;}
   const diffuse=Math.max(0,dot(f.normal,this.light)),facing=Math.max(0,dot(f.normal,this.view));
   const spec=Math.pow(Math.max(0,dot(f.normal,norm(add(this.light,this.view)))),14)*(f.material==='brass'?.28:f.material==='wood'?.015:.13);
   const occlusion=f.center[2]<5?.78:f.material==='soot'?.86:1;
   const light=(.58+diffuse*.71+spec)*occlusion*(f.material==='brass'?1-this.damage*.10:1-this.damage*.06),base=rgb(f.color);
   const warmth=[12,5,-6],fill=base.map((v,i)=>Math.round(Math.max(0,Math.min(255,v*light+spec*95+warmth[i]*diffuse))));
   ctx.fillStyle=`rgb(${fill.join(',')})`;path(ctx,f.points);ctx.fill();
   // Broad reflected light on each face gives readable volume before fine texture.
   if(f.material&&f.points.length>=3){
    const ys=f.points.map(p=>p.y),lo=Math.min(...ys),hi=Math.max(...ys);
    if(hi-lo>.3){const wash=ctx.createLinearGradient(0,lo,0,hi);
     wash.addColorStop(0,'rgba(237,217,177,.18)');wash.addColorStop(.45,'rgba(128,143,134,.025)');wash.addColorStop(1,'rgba(18,25,26,.22)');
     ctx.fillStyle=wash;path(ctx,f.points);ctx.fill();}
   }
   // Subpixel seam cover prevents bright cracks between cylinder facets at 4K.
   if(f.options.smooth){ctx.lineWidth=.16;ctx.strokeStyle=`rgb(${fill.join(',')})`;ctx.stroke();}
   const tex=textures.get(f.material);
   if(tex&&f.points.length===4){
    const [a,b,,d]=f.points,det=(b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x);
    if(Math.abs(det)>.3){
     ctx.save();path(ctx,f.points);ctx.clip();ctx.globalCompositeOperation='overlay';ctx.globalAlpha=f.material==='wood'?.55:f.material==='brass'?.38:.58;
     ctx.transform((b.x-a.x)/256,(b.y-a.y)/256,(d.x-a.x)/256,(d.y-a.y)/256,a.x,a.y);// Preserve texture density across thin cylinder strips.
const edge=(a,b)=>Math.hypot(...sub(a,b)),sw=Math.min(256,Math.max(8,edge(f.world[0],f.world[1])*13)),sh=Math.min(256,Math.max(8,edge(f.world[0],f.world[3])*13));
const sx=(Math.abs(f.center[0]*17+f.center[1]*9)%(257-sw)),sy=(Math.abs(f.center[2]*11+f.center[1]*7)%(257-sh));
ctx.drawImage(tex,sx,sy,sw,sh,0,0,256,256);ctx.restore();
    }
   }
   // Weathering is projected in model space, so it does not slide with the camera.
   if(f.material && f.points.length===4){
    const [a,b,,d]=f.points,area=Math.abs((b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x));
    if(area>3){ctx.save();path(ctx,f.points);ctx.clip();
     for(let i=0;i<Math.min(20,Math.ceil(area/2));i++){
      const u=((i*37+11)%101)/101,v=((i*61+23)%103)/103;
      const x=a.x+(b.x-a.x)*u+(d.x-a.x)*v,y=a.y+(b.y-a.y)*u+(d.y-a.y)*v;
      ctx.strokeStyle=i%3?'rgba(222,196,145,.16)':'rgba(39,29,20,.26)';ctx.lineWidth=.16;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(b.x-a.x)*.045,y+(b.y-a.y)*.045+.06);ctx.stroke();
     }ctx.restore();}
   }
   if(this.damage&&f.points.length===4&&f.center[2]>5&&f.material&&Math.abs(Math.sin(f.center[0]*13.1+f.center[1]*17.7+f.center[2]*7.3)*43758.5453)%1>.68){
    const [a,b,,d]=f.points;
    ctx.save();path(ctx,f.points);ctx.clip();
    const u=.25+(Math.abs(f.center[0])*7%5)*.08,v=.4;
    const x=a.x+(b.x-a.x)*u+(d.x-a.x)*v,y=a.y+(b.y-a.y)*u+(d.y-a.y)*v;
    const R=Math.min(4,Math.hypot(b.x-a.x,b.y-a.y)*.35);
    if(R>.3){const soot=ctx.createRadialGradient(x,y,0,x,y,R);soot.addColorStop(0,'rgba(22,17,13,'+(.34+this.damage*.17)+')');soot.addColorStop(1,'rgba(31,22,15,0)');ctx.fillStyle=soot;ctx.fillRect(x-R,y-R,R*2,R*2);}
    ctx.strokeStyle='rgba(183,167,132,.32)';ctx.lineWidth=.13;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+(b.x-a.x)*.12,y+(b.y-a.y)*.12+.25);ctx.stroke();ctx.restore();
   }
   if(!f.options.smooth){
    ctx.strokeStyle=`rgba(19,24,22,${.15+.09*(1-facing)})`;ctx.lineWidth=.14;path(ctx,f.points);ctx.stroke();
    if(diffuse>.35&&f.points.length===4){const a=f.points[2],b=f.points[3];ctx.strokeStyle='rgba(230,213,173,.36)';ctx.lineWidth=.18;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
   }
  }
 }
}

function chassis(m,half,wheels,phase){
 m.box(-half,half,-3.65,3.65,3.05,4.15,DARK,'soot');
 for(const side of [-1,1]){
  m.box(-half+.4,half-.4,side*3.55-.25,side*3.55+.25,2.8,4.4,IRON);
  for(const [f,R]of wheels){
   m.wheel(f,side*4.5,R,phase);
   m.box(f-.9,f+.9,side*4-.3,side*4+.3,R-.65,R+.65,DARK);
   for(let j=0;j<3;j++)m.box(f-1.6+j*.15,f+1.6-j*.15,side*3.9-.24,side*3.9+.24,R+1+j*.24,R+1.15+j*.24,IRON);
  }
 }
 for(const [f,R]of wheels)m.tube([f,-4.5,R],[f,4.5,R],.35,.35,DARK,'soot',8);
 for(const f of [-half,half])m.rod([f,0,3.6],[f+Math.sign(f)*.6,0,3.6],.3,DARK);
}
function coal(m,f0,f1,r0,r1,z,seed=0){
 for(let i=0;i<42;i++){
  const u=((i*37+seed*7)%101)/101,v=((i*61+seed*11)%103)/103;
  const f=f0+(f1-f0)*u,r=r0+(r1-r0)*v,h=.6+Math.sin(u*Math.PI)*Math.sin(v*Math.PI)*1.4,s=.4+(i%4)*.12;
  const p=[[f-s,r-s*.7,z],[f+s,r-s*.5,z],[f+s*.7,r+s*.8,z],[f-s*.8,r+s*.6,z],[f-.1,r,z+h]];
  for(let j=0;j<4;j++){const pts=[p[j],p[(j+1)%4],p[4]],normal=norm(cross(sub(pts[1],pts[0]),sub(pts[2],pts[0])));m.face(pts,normal,i%3?'#3a3e40':'#54595a',null,{smooth:true});}
 }
}
function cargo(m,o,half,z){
 if(!o.cargo||o.cargo==='coal'){coal(m,-half+.6,half-.6,-3.4,3.4,z,3);return;}
 if(o.cargo==='iron'){
  for(let j=0;j<7;j++)m.box(-half+.7,half-.7,-3+j*.9,-2.4+j*.9,z,z+.7+(j%2)*.5,'#727879');return;
 }
 if(o.cargo==='wood'){
  for(let j=0;j<7;j++)m.tube([-half+.6,-2.8+j*.9,z+.5],[half-.6,-2.8+j*.9,z+.5],.6,.55,WOOD,'wood',10);return;
 }
 for(let i=0;i<6;i++){const f=-half+2+(i%3)*(half-2),r=i<3?-1.7:1.7;m.box(f-1.5,f+1.5,r-1.3,r+1.3,z,z+2.1,'#c5bba0','wood');m.box(f-.2,f+.2,r-1.32,r+1.32,z+2.11,z+2.18,'#7f6e50',null);}
}
function locomotive(m,o,color,phase){
 chassis(m,12.6,[[8.2,3.3],[-.4,5.5],[-8.4,3.3]],phase);
 // Footplate, firebox and cylindrical boiler: rounded metal with local highlights.
 m.box(-13.2,-8.7,-4.55,4.55,4.5,5.4,WOOD,'wood');
 for(let i=0;i<5;i++)m.box(-13.1+i*.85,-12.35+i*.85,-4.5,4.5,5.41,5.56,i%2?'#97714c':'#7d6047','wood');
 m.box(-9.6,-5.5,-3.9,3.9,5.2,13.6,color);
 m.tube([-5.5,0,10.4],[9,0,10.4],4.3,4.3,color,'iron',32,false);
 for(const f of [-5.4,-2.6,1.6,5.8,8.8]){if(o.damage===2&&f===1.6)continue;
  m.tube([f-.16,0,10.4],[f+.16,0,10.4],4.39,4.39,BRASS,'brass',32,false);
 }
 m.tube([-7.5,0,13.3],[-7.5,0,15.7],2.55,2.55,BRASS,'brass',24,false);m.dome(-7.5,0,15.7,2.55,1.6,BRASS);
 m.tube([1.6,0,14.4],[1.6,0,16.7],.85,.8,BRASS,'brass',16);m.dome(1.6,0,16.7,.8,.7,BRASS);
 m.tube([9,0,10.4],[12.2,0,10.4],4.55,4.55,DARK,'soot',32);
 m.tube([12.21,0,10.4],[12.47,0,10.4],3.45,3.45,IRON,'iron',24);
 // Raised smokebox rim and recessed door separate metal layers at normal zoom.
 m.tube([12.48,0,10.4],[12.58,0,10.4],2.9,2.9,'#242d2d','soot',32);
 m.tube([12.59,0,10.4],[12.67,0,10.4],2.52,2.52,'#555e59','iron',32);
 m.rod([12.5,-.8,10.4],[12.5,.8,10.4],.18,STEEL);m.rod([12.51,0,9.8],[12.51,0,11],.14,STEEL);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;m.rivet([12.5,Math.cos(a)*3.1,10.4+Math.sin(a)*3.1],'f');}
 m.tube([10.6,0,14.25],[10.6,0,25.6],1.05,1.55,DARK,'soot',24,false);
 m.tube([10.6,0,24.7],[10.6,0,26.6],1.65,1.85,'#94734f','brass',24,false);
 // Black recessed mouth instead of a flat gold cap.
 m.face(Array.from({length:24},(_,i)=>[10.6+Math.cos(i*Math.PI/12)*1.67,Math.sin(i*Math.PI/12)*1.67,26.5]),[0,0,1],'#101516',null,{smooth:true});
 // Small boiler rivets follow the same 3D surface in every direction.
 for(const side of [-1,1])for(const f of [-4,-1,2,5,8])m.tube([f,side*4.28,10.9],[f,side*4.43,10.9],.14,.14,STEEL,null,6);
 m.box(12.2,13.2,-4.7,4.7,3.2,5.5,'#8c4532','wood');
 for(const side of [-1,1]){
  m.tube([12.8,side*3.4,4.4],[14,side*3.4,4.4],.4,.4,IRON,'iron',12);
  m.tube([14,side*3.4,4.4],[14.25,side*3.4,4.4],.8,.8,DARK,'iron',12);
  // Handrail, feed pipe, cylinder, crosshead and animated connecting rod.
  m.rod([-5.1,side*4.1,12.7],[8.6,side*4.1,12.7-(o.damage||0)*.7],.13,BRASS);
  for(const f of [-4,2,7.8])m.rod([f,side*3.8,12.5],[f,side*4.15,12.7],.13,IRON);
  m.rod([-7.8,side*4.0,7.3],[4.8,side*4.0,7.3],.22,'#a78353');
  m.tube([6.3,side*4.05,3.5],[9.6,side*4.05,3.5],.95,.95,IRON,'iron',16);
  const crank=[-.4+Math.cos(phase)*2.65,side*4.9,5.5+Math.sin(phase)*2.65],crosshead=[6.7+Math.cos(phase)*1.7,side*4.9,5.5];
  m.rod(crank,crosshead,.24,STEEL);m.tube([crank[0],side*4.88,crank[2]],[crank[0],side*5.08,crank[2]],.42,.42,BRASS,'brass',10);
  m.box(crosshead[0]-.5,crosshead[0]+.5,side*4.9-.25,side*4.9+.25,5.15,5.85,IRON);
  m.rod([4.8,side*4.9,5.5],[9.7,side*4.9,5.5],.11,STEEL);
  // Access steps and guard rail around the open footplate.
  m.box(-12.8,-10.6,side*4.55-.45,side*4.55+.45,2,2.35,IRON);m.rod([-12.7,side*4.45,5.5],[-12.7,side*4.45,9.1],.15,IRON);
  m.rod([-12.7,side*4.45,9.1],[-10.4,side*4.45,9.1],.15,IRON);
 }
 // Firebox back, warm furnace inset, controls and a small period driver.
 m.box(-9.92,-9.61,-2.3,2.3,6.3,10.2,DARK,'soot');m.box(-10.02,-9.93,-1.2,1.2,6.8,8.8,'#b16b35',null);
 m.box(-10.12,-10.03,-.95,.95,7,8.6,'#533421',null);
 m.tube([-10,-2.3,11.7],[-10.18,-2.3,11.7],.65,.65,'#d4c9a4',null,16);
 m.rod([-10.2,-2.3,11.7],[-10.2,-2.1,12.1],.08,DARK);
 m.box(-12,-10.9,1,2,5.6,9,'#453b32','wood');m.box(-12.15,-10.6,.7,2.35,8.6,11.3,'#444b49','soot');
 m.dome(-11.35,1.5,11.3,.85,1.5,'#b7906b');m.tube([-11.35,1.5,12.4],[-11.35,1.5,13.4],1,.85,DARK,'soot',12);
 m.rod([-10.9,1,10.4],[-9.9,.3,10],.3,'#665c4b');
}
function tender(m,o,color,phase){
 chassis(m,6.2,[[-3.6,2.9],[3.6,2.9]],phase);
 m.box(-6.1,6.1,-4.2,4.2,4.2,9.7,color);m.box(-5.7,5.7,-3.8,3.8,9.7,10.1,DARK,'soot');
 m.box(-5.5,-.5,-3.7,3.7,9.8,10.3,color);m.tube([-3.8,0,10.3],[-3.8,0,10.65],1.25,1.25,IRON,'iron',16);
 coal(m,.1,5.5,-3.5,3.5,9.95,2);
 for(const side of [-1,1]){
  m.box(-5.9,5.9,side*4.22-.06,side*4.22+.06,8.7,9.05,BRASS,'brass');
  for(const f of [-5.5,-3,0,3,5.5])for(const z of [4.8,8.1])m.rivet([f,side*4.28,z]);
  m.rod([-5.7,side*4.35,7.8],[-5.7,side*4.35,10.4],.15,IRON);
 }
}
function coach(m,o,color,phase){
 chassis(m,8.2,[[-5.4,3.1],[5.4,3.1]],phase);
 m.box(-7.8,7.8,-4.4,4.4,4.4,12.3,color,'wood');
 for(const side of [-1,1]){
  const r=side*4.43;
  for(const f of [-4.8,0,4.8]){
   m.box(f-1.88,f+1.88,r-.10,r+.10,7.7,11.7,'#9c8157','wood');
   m.box(f-1.57,f+1.57,r-.13,r+.13,8,11.4,'#33464a',null);
   if(o.damage!==2||f===0)m.box(f-1.5,f+1.5,r-.145,r+.145,10.7,11.35,'#8a9d99',null);
   if(o.damage)m.rod([f-1.2,r+side*.2,8.2],[f+1,r+side*.2,11.1],.09,'#c1b79c');
   m.box(f-.1,f+.1,r-.17,r+.17,8,11.4,'#bb9f6e','wood');
   m.box(f-1.8,f+1.8,r-.1,r+.1,5.05,7.1,shade(color,.8),'wood');
   m.box(f-1.55,f+1.55,r-.15,r+.15,5.3,6.85,shade(color,1.15),'wood');
  }
  for(const f of [-2.4,2.4]){
   m.box(f-.15,f+.15,r-.18,r+.18,4.8,12.2,WOOD,'wood');m.rod([f+.4,r+side*.2,7.5],[f+.9,r+side*.2,7.5],.12,BRASS);
   m.box(f-1,f+1,side*4.5-.5,side*4.5+.5,3.6,3.9,WOOD,'wood');
  }
  for(const z of [4.7,7.3,12])m.box(-7.9,7.9,r-.15,r+.15,z,z+.18,BRASS,'brass');
 }
 // Curved canvas roof, with seams and eaves. The silhouette differs from a flat box.
 const top=(r)=>12.5+1.55*Math.sqrt(Math.max(0,1-(r/4.9)**2));
 for(let i=0;i<16;i++){
  const a=-4.85+i*9.7/16,b=a+9.7/16,n=norm([0,(a+b)*.08,1]);
  m.face([[-8.15,a,top(a)],[8.15,a,top(a)],[8.15,b,top(b)],[-8.15,b,top(b)]],n,'#5b5b51','soot',{smooth:true});
 }
 for(const f of [-5.8,-2.9,0,2.9,5.8])for(let i=0;i<12;i++){const a=-4.8+i*.8,b=a+.8;m.rod([f,a,top(a)+.03],[f,b,top(b)+.03],.055,'#a39b83');}
}
function wagon(m,o,phase){
 chassis(m,7.7,[[-5.2,2.9],[5.2,2.9]],phase);
 m.box(-7.5,7.5,-4.2,4.2,4.3,4.65,WOOD,'wood');
 cargo(m,o,7.4,5.2);
 for(let j=0;j<3;j++){
  const z=4.6+j*1.35,col=j%2?'#96734e':'#806044';
  if(o.damage===2&&j===2){
   for(const side of [-1,1]){m.box(-7.5,-2,side*4.1-.22,side*4.1+.22,z,z+1.27,col,'wood');m.box(2,7.5,side*4.1-.22,side*4.1+.22,z,z+1.27,col,'wood');}
  }else {m.box(-7.5,7.5,-4.35,-3.9,z,z+1.27,col,'wood');m.box(-7.5,7.5,3.9,4.35,z,z+1.27,col,'wood');}
  m.box(-7.5,-7.1,-3.9,3.9,z,z+1.27,col,'wood');m.box(7.1,7.5,-3.9,3.9,z,z+1.27,col,'wood');
 }
 for(const side of [-1,1])for(const f of [-6.3,0,6.3]){
  m.box(f-.23,f+.23,side*4.4-.1,side*4.4+.1,4.4,8.8,IRON);
  for(const z of [5,6.3,7.7,8.5])m.rivet([f,side*4.52,z]);
 }
}

export function paintDetailedTrainPart(ctx,o){
 const model=new Model(o.dir||0,o.damage||0),phase=((o.frame||0)&3)*Math.PI/2;
 const color=mix(o.color||'#587268','#34483d',.38);
 const half=[13.2,6.2,8.2,7.7][o.part];
 // Soft contact shadow, bounded to the track and the original part footprint.
 ctx.save();const p=model.project([-half,0,0]),q=model.project([half,0,0]),a=Math.atan2(q.y-p.y,q.x-p.x);
 ctx.translate((p.x+q.x)/2,(p.y+q.y)/2+.6);ctx.rotate(a);ctx.scale(Math.hypot(q.x-p.x,q.y-p.y)/2+1,3.2);
 const g=ctx.createRadialGradient(0,0,.15,0,0,1);g.addColorStop(0,'rgba(23,28,24,.32)');g.addColorStop(.65,'rgba(23,28,24,.17)');g.addColorStop(1,'rgba(23,28,24,0)');ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 if(!o.bodyOnly&&paintedTrainReady(o.part)){
  const specs=[{half:12.6,wheels:[[8.2,3.3],[-.4,5.5],[-8.4,3.3]]},{half:6.2,wheels:[[-3.6,2.9],[3.6,2.9]]},{half:8.2,wheels:[[-5.4,3.1],[5.4,3.1]]},{half:7.7,wheels:[[-5.2,2.9],[5.2,2.9]]}][o.part];
  chassis(model,specs.half,specs.wheels,phase);model.render(ctx);paintPaintedTrainBody(ctx,o);
  const detail=new Model(o.dir||0,o.damage||0);
  // Small enamel owner plate stays readable without tinting painted metal or wood.
  for(const side of [-1,1])if(side*detail.ct>0){
   const f=o.part===0?-7.9:0,z=o.part===0?9.5:o.part===2?6:6.6,r=side*4.55;
   detail.tube([f,r,z],[f,r+side*.1,z],.72,.72,BRASS,'brass',16);
   detail.tube([f,r+side*.12,z],[f,r+side*.17,z],.55,.55,o.color||'#426c91',null,16);
  }
  if(o.part===0){
   for(const side of [-1,1])if(side*detail.ct>0){
    const crank=[-.4+Math.cos(phase)*2.65,side*4.95,5.5+Math.sin(phase)*2.65],crosshead=[6.7+Math.cos(phase)*1.7,side*4.95,5.5];
    detail.rod(crank,crosshead,.24,STEEL);detail.tube([crank[0],side*4.95,crank[2]],[crank[0],side*5.15,crank[2]],.42,.42,BRASS,'brass',12);
   }
  }
  detail.render(ctx);
  if(o.part===3){
   const load=new Model(o.dir||0,o.damage||0);
   ctx.save();path(ctx,[[-6.8,-3.5,8.3],[6.8,-3.5,8.3],[6.8,3.5,8.3],[-6.8,3.5,8.3]].map(p=>load.project(p)));ctx.clip();
   if((!o.cargo||o.cargo==='coal')&&textures.has('coal')){
    const q=[[-6.8,-3.5,8.3],[6.8,-3.5,8.3],[6.8,3.5,8.3],[-6.8,3.5,8.3]].map(p=>load.project(p));const [a,b,,d]=q;
    ctx.transform((b.x-a.x)/256,(b.y-a.y)/256,(d.x-a.x)/256,(d.y-a.y)/256,a.x,a.y);ctx.drawImage(textures.get('coal'),0,0);
    const shade=ctx.createLinearGradient(0,0,0,256);shade.addColorStop(0,'rgba(0,0,0,.36)');shade.addColorStop(.45,'rgba(0,0,0,0)');shade.addColorStop(1,'rgba(0,0,0,.30)');ctx.fillStyle=shade;ctx.fillRect(0,0,256,256);
   }else{cargo(load,o,7.4,6.6);load.render(ctx);}ctx.restore();
  }
  return;
 }
 if(o.part===0)locomotive(model,o,color,phase);else if(o.part===1)tender(model,o,color,phase);else if(o.part===2)coach(model,o,color,phase);else wagon(model,o,phase);
 model.render(ctx);
}

export function paintTransportMaterial(ctx,points,material='iron'){
 const texture=textures.get(material);if(!texture||points.length!==4)return;
 const [a,b,,d]=points;if(Math.abs((b.x-a.x)*(d.y-a.y)-(b.y-a.y)*(d.x-a.x))<.2)return;
 ctx.save();path(ctx,points);ctx.clip();ctx.globalCompositeOperation=['ballast','stone'].includes(material)?'source-over':'soft-light';ctx.globalAlpha=material==='ballast'?.52:material==='stone'?.7:material==='wood'?.82:.48;
 const density=material==='stone'?9:material==='ballast'?18:10;
 const sw=Math.max(8,Math.min(256,Math.hypot(b.x-a.x,b.y-a.y)*density)),sh=Math.max(8,Math.min(256,Math.hypot(d.x-a.x,d.y-a.y)*density));
 const sx=Math.abs(a.x*13+a.y*7)%(257-sw),sy=Math.abs(a.x*3+a.y*11)%(257-sh);
 ctx.transform((b.x-a.x)/256,(b.y-a.y)/256,(d.x-a.x)/256,(d.y-a.y)/256,a.x,a.y);ctx.drawImage(texture,sx,sy,sw,sh,0,0,256,256);ctx.restore();
}

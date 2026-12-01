import {retryArt} from './art-retry.js';
import {TRAIN_BODY_BOUNDS} from './train-body-bounds.js';
const names=['locomotive','tender','coach','wagon'],sheets=new Map(),pending=new Map();
let revision=0,scratch,damageSheet,damageLoad;
export function loadTrainDamageArt(){
 if(damageSheet)return Promise.resolve(true);if(damageLoad)return damageLoad;
 return damageLoad=new Promise(resolve=>{const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)damageLoad=null;resolve(false);});img.onload=()=>{damageSheet=img;revision++;resolve(true);};img.src=new URL('../../art/painted/train-damage-decals.png',import.meta.url).href;});
}
export const paintedTrainRevision=()=>revision;
export const paintedTrainReady=part=>sheets.has(part);
export function paintedTrainInfo(){return [...sheets].map(([part,s])=>({part,frames:s.cells.length,bytes:s.img.width*s.img.height*4}));}
export function loadPaintedTrain(){return Promise.all(names.map((name,part)=>{
 if(sheets.has(part))return true;if(pending.has(part))return pending.get(part);
 const p=new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending.delete(part);resolve(false);});
  img.onload=()=>{try{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let i=0;i<16;i++){
    const sx=Math.round(i%4*c.width/4),sy=Math.round(Math.floor(i/4)*c.height/4),ex=Math.round((i%4+1)*c.width/4),ey=Math.round((Math.floor(i/4)+1)*c.height/4);
    let l=ex,t=ey,r=sx,b=sy,count=0;
    for(let yy=sy;yy<ey;yy++)for(let xx=sx;xx<ex;xx++)if(d[(yy*c.width+xx)*4+3]>100){l=Math.min(l,xx);t=Math.min(t,yy);r=Math.max(r,xx);b=Math.max(b,yy);count++;}
    if(count<100||count>(ex-sx)*(ey-sy)*.9)throw Error('Invalid painted train cell '+part+'/'+i);
    cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }
   sheets.set(part,{img,cells});c.width=c.height=1;revision++;resolve(true);
  }catch(e){pending.delete(part);console.warn(e.message);resolve(false);}};
  img.src=new URL('../../art/painted/train-'+name+'-body.png',import.meta.url).href;
 });pending.set(part,p);return p;
})).then(v=>v.every(Boolean));}
export function paintPaintedTrainBody(ctx,o){
 const sheet=sheets.get(o.part);if(!sheet)return false;
 // One solid authored view, projected toward the exact route angle. Crossfades
 // duplicate chimneys/rails; never blend the alpha of different silhouettes.
 if(!scratch){scratch=document.createElement('canvas');scratch.width=384;scratch.height=384;}
 const x=scratch.getContext('2d');x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,384,384);
 x.translate(192,256);x.scale(8,8);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
 const turn=((o.dir||0)%8+8)%8*2,i=Math.round(turn)%16,a=(o.dir||0)*Math.PI/4,source=i*Math.PI/8;
 const ca=Math.cos(source),sa=Math.sin(source),cb=Math.cos(a),sb=Math.sin(a);
 const b=TRAIN_BODY_BOUNDS[o.part][i],lo=Math.floor(turn),t=turn-lo,p=TRAIN_BODY_BOUNDS[o.part][lo],q=TRAIN_BODY_BOUNDS[o.part][(lo+1)%16],target=p.map((v,j)=>v+(q[j]-v)*t);
 const cx=b[0]+b[2]/2,cy=b[1]+b[3]/2,tx=target[0]+target[2]/2,ty=target[1]+target[3]/2;
 x.globalCompositeOperation='source-over';x.save();
 if(Math.abs(ca)>.3){const scale=target[2]/b[2],shear=(sb-sa)/(2*ca);x.transform(scale,shear,0,1,tx-scale*cx,ty-cy-shear*cx);}
 else{
  // End-on views need a shallow depth proxy instead of division by cos(90°).
  // At the chimney top depth is 10.6; around the chassis it approaches 3.8.
  const slope=o.part===0?-.28:0,depth=o.part===0?3.8:0;
  x.transform(sb/sa,0,slope*cb,1+slope*(sb-sa)*.5,depth*cb,depth*(sb-sa)*.5);
 }
 const c=sheet.cells[i];x.drawImage(sheet.img,c.x,c.y,c.w,c.h,...b);x.restore();
 x.globalAlpha=1;x.globalCompositeOperation='source-atop';
 const project=(f,r,z)=>[f*Math.cos(a)-r*Math.sin(a),(f*Math.sin(a)+r*Math.cos(a))*.5-z];
 const damage=Math.max(0,Math.min(2,o.damage||0));
 if(damage){
  const spots=o.part===0?[[3,3,11,3.5],[-6,-2,10,2.4],[9,0,16,2]]:[[2,2,8,2.8],[-4,-2,7,2.1]];
  for(const [f,r,z,R]of spots){const [px,py]=project(f,r,z),g=x.createRadialGradient(px,py,.1,px,py,R);
   g.addColorStop(0,`rgba(26,18,12,${.38+damage*.18})`);g.addColorStop(.5,`rgba(49,29,15,${damage*.17})`);g.addColorStop(1,'rgba(32,20,13,0)');x.fillStyle=g;x.fillRect(px-R,py-R,R*2,R*2);
   x.strokeStyle='rgba(206,174,117,.75)';x.lineWidth=.12;x.beginPath();x.moveTo(px-.8,py+.4);x.lineTo(px+.5,py-.6);x.stroke();
  }
  if(o.part===2){for(const side of [-1,1])if(side*Math.cos(a)>0)for(const f of [-4.8,4.8]){const p=project(f-1,side*4.5,8.7),q=project(f+1,side*4.5,11);x.strokeStyle='#141b1c';x.lineWidth=.32;x.beginPath();x.moveTo(...p);x.lineTo(...q);x.stroke();}}
  if(o.part===3&&damage===2){
   x.globalCompositeOperation='destination-out';x.fillStyle='#000';for(const side of [-1,1])if(side*Math.cos(a)>0){const p=[[-2,side*4.2,9],[2,side*4.2,9],[1.3,side*4.2,7.3],[-1.4,side*4.2,7.5]].map(v=>project(...v));x.beginPath();p.forEach((v,i)=>i?x.lineTo(...v):x.moveTo(...v));x.closePath();x.fill();}
  }
  // Damage follows the local vehicle coordinates in every view. Openings expose
  // dark interiors; torn edges remain on the near-facing side of the same body.
  x.globalCompositeOperation='source-atop';
  const polygon=(pts,fill)=>{x.fillStyle=fill;x.beginPath();pts.map(v=>project(...v)).forEach((p,i)=>i?x.lineTo(...p):x.moveTo(...p));x.closePath();x.fill();};
  const side=Math.cos(a)>=0?1:-1,r=side*4.25;
  if(Math.abs(Math.cos(a))>.18){
   const f=o.part===0?3:o.part===2?-4:0,z=o.part===0?11:o.part===2?9:7;
   const radius=damage===2?2.3:1.05;
   const pts=[[-1,-.3],[-.7,.8],[-.15,.55],[.5,1],[.85,.2],[1,-.75],[.15,-1],[-.6,-.65]].map(([u,v])=>[f+u*radius,r,z+v*radius]);
   if(damageSheet){
    const cell=[0,3,1,2][o.part],w=damageSheet.width/2,h=damageSheet.height/2,R=radius*1.6;
    const p=project(f-R,r,z+R),q=project(f+R,r,z+R),d=project(f-R,r,z-R);
    x.save();x.transform((q[0]-p[0])/w,(q[1]-p[1])/w,(d[0]-p[0])/h,(d[1]-p[1])/h,p[0],p[1]);x.drawImage(damageSheet,cell%2*w,Math.floor(cell/2)*h,w,h,0,0,w,h);x.restore();
   }else polygon(pts,'#292824');
   if(damage===2&&!damageSheet){
    polygon([[f-.6,r,z-.6],[f+1.8,r,z-1],[f+1.1,r+.6*side,z-2.3],[f-.9,r+.4*side,z-1.8]],o.part===0?'#706858':'#806645');
    for(let j=0;j<3;j++){const p=project(f-.7+j*.7,r,z-1),q=project(f-.7+j*.7,r,z+1);x.strokeStyle='#151b1b';x.lineWidth=.28;x.beginPath();x.moveTo(...p);x.lineTo(...q);x.stroke();}
   }
  }
  if(damage===2){
   x.globalCompositeOperation='destination-out';
   if(o.part===0)polygon([[9.2,-2,26.9],[12.6,-2,26.9],[12.6,2,26.9],[11.8,2,24.5],[10,1,25.4],[9.2,-2,24.8]],'#000');
   else if(o.part===2)polygon([[-2,-2,15.8],[1.5,-2,15.8],[1.5,3,15.8],[.9,3,14],[.3,3,14.8],[-.4,2,14],[-1,2,14.5],[-2,-2,14.6]],'#000');
   else polygon([[-1,-4.4,10.8],[1.6,-4.4,10.8],[1.6,4.4,10.8],[1,4.4,9.2],[.3,4,9.6],[-.7,3.5,9.1],[-1,-4.4,9.5]],'#000');
  }
 }
 x.globalCompositeOperation='source-over';x.globalAlpha=1;
 ctx.drawImage(scratch,0,0,384,384,-24,-32,48,48);return true;
}

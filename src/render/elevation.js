import {TERRAIN} from '../core/constants.js';

// Visual height only: collision, resource positions and tactical hill bonuses stay in tiles.
// A broad, bounded field keeps the projection invertible even on narrow hills.
const fields=new WeakMap();
export function elevationField(map){
 if(!map?.hill)return null;
 const old=fields.get(map);if(old?.version===(map.version||0))return old.a;
 const tactical=map.passes?.some(p=>p.kind==='ramp'),height=tactical?36:28;
 const {w,h}=map;let a=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(map.hill[i])a[i]=height*(tactical?1:(.94+.06*Math.sin(x*.27+y*.18)));
 }
 for(let pass=0;pass<4;pass++){
  const b=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const xx=Math.max(0,Math.min(w-1,x+dx)),yy=Math.max(0,Math.min(h-1,y+dy));
    n+=a[yy*w+xx]*(dx===0?2:1)*(dy===0?2:1);
   }b[y*w+x]=n/16;
  }a=b;
 }
 // Break the uniform shoulder into broad shelves and shallow erosion channels.
 // The modulation is bounded and continuous, retaining an invertible projection.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x,t=a[i]/height,shoulder=4*t*(1-t);
  const channel=Math.pow(Math.max(0,Math.sin(x*.42-y*.23+Math.sin(y*.18)*1.4)),6);
  const shelf=Math.max(0,Math.min(1,(t-.32)/.40));
  a[i]=height*(.70*t+.30*shelf*shelf*(3-2*shelf))*(1-.16*shoulder*channel);
 }
 // Water stays level. Its immediate bank has a gradual dry approach.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let d=3;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
   const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h)continue;
   if([TERRAIN.WATER,TERRAIN.FORD].includes(map.terrain[yy*w+xx]))d=Math.min(d,Math.hypot(dx,dy));
  }a[y*w+x]*=Math.min(1,d/3);
 }
 fields.set(map,{version:map.version||0,a});return a;
}
export function elevationAt(map,x,y){
 const a=elevationField(map);if(!a||x<0||y<0||x>map.w||y>map.h)return 0;
 const u=Math.max(0,Math.min(map.w-1,x-.5)),v=Math.max(0,Math.min(map.h-1,y-.5));
 const ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
 const at=(dx,dy)=>a[Math.min(map.h-1,iy+dy)*map.w+Math.min(map.w-1,ix+dx)];
 return (at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy)+(at(0,1)*(1-fx)+at(1,1)*fx)*fy;
}
export function elevatedIso(map,x,y){return {x:(x-y)*32,y:(x+y)*16-elevationAt(map,x,y)};}
export function elevatedUnIso(map,px,py){
 const a=px/32;let sum=py/16;
 for(let i=0;i<18;i++)sum=(py+elevationAt(map,(sum+a)/2,(sum-a)/2))/16;
 return {x:(sum+a)/2,y:(sum-a)/2};
}

// Cached ground is projected in small affine triangles, not rebuilt each animation frame.
// Source includes a bottom apron, so raised ground never exposes a chunk boundary.
export function projectGround(ctx,source,map,scale,originX,originY){
 const step=32*scale,w=source.width,h=source.height;
 const point=(x,y)=>{const px=originX+x/scale,py=originY+y/scale;return y-elevationAt(map,(px/32+py/16)/2,(py/16-px/32)/2)*scale;};
 ctx.save();ctx.resetTransform();ctx.imageSmoothingEnabled=true;
 for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
  const r=Math.min(w,x+step),b=Math.min(h,y+step),A=point(x,y),B=point(r,y),C=point(r,b),D=point(x,b);
  if(Math.max(A,B,C,D)<0||Math.min(A,B,C,D)>ctx.canvas.height)continue;
  if(Math.abs(A-y)+Math.abs(B-y)+Math.abs(C-b)+Math.abs(D-b)<.01){ctx.drawImage(source,x,y,r-x,b-y,x,y,r-x,b-y);continue;}
  for(const upper of [true,false]){
   const sx=(upper?B-A:C-D)/(r-x),sy=(upper?C-B:D-A)/(b-y),ty=A-sx*x-sy*y;
   const pts=upper?[[x,A],[r,B],[r,C]]:[[x,A],[r,C],[x,D]],cx=pts.reduce((n,p)=>n+p[0],0)/3,cy=pts.reduce((n,p)=>n+p[1],0)/3;
   ctx.save();ctx.beginPath();pts.forEach(([px,py],i)=>{const d=Math.hypot(px-cx,py-cy)||1;px+=(px-cx)/d*2.2;py+=(py-cy)/d*2.2;i?ctx.lineTo(px,py):ctx.moveTo(px,py);});ctx.closePath();ctx.clip();
   ctx.setTransform(1,sx,0,sy,0,ty);ctx.drawImage(source,0,0);ctx.restore();
  }
 }ctx.restore();
}

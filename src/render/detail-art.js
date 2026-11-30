import {retryArt} from './art-retry.js';
import {atlasRows,atlasColumns} from './modern-cycle.js';
// Painted accents: original alpha, fixed cell crops and stable scale between harvest stages.
const sheets=new Map();let pending,revision=0;
export const detailRevision=()=>revision;
export const detailReady=id=>sheets.has(id);
export const detailInfo=()=>[...sheets].map(([id,s])=>({id,cells:s.cells,bytes:s.img.width*s.img.height*4}));
export function loadDetailArt(){
 return pending ||= Promise.all([['details',4],['food',6],['extraction',6]].map(([id,cols])=>new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data,cells=[];
   const bands=id==='details'?null:atlasRows(d,c.width,c.height,4);
   for(let row=0;row<4;row++){
    const y0=bands?bands[row]:Math.round(row*c.height/4),y1=bands?bands[row+1]:Math.round((row+1)*c.height/4);
    const cuts=id==='details'?Array.from({length:cols+1},(_,i)=>Math.round(i*c.width/cols)):atlasColumns(d,c.width,y0,y1,cols);
    for(let col=0;col<cols;col++){
    const x0=cuts[col],x1=cuts[col+1];let l=x1,r=-1,t=y1,b=-1;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(d[(y*c.width+x)*4+3]>80){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }
   }
   const scales=Array.from({length:cols},(_,col)=>{const a=cells.filter((_,i)=>i%cols===col);return {w:Math.max(...a.map(c=>c.w)),h:Math.max(...a.map(c=>c.h))};});
   sheets.set(id,{img,cells,cols,scales});revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL(['food','extraction'].includes(id)?'../../art/painted/v63/'+id+'.png':'../../art/painted/v43-'+id+'.png',import.meta.url).href;
 })));
}
export function paintDetail(ctx,id,index,width,height,foot=2,filter='none'){
 const s=sheets.get(id),c=s?.cells[index];if(!c)return false;
 const ref=id==='details'?c:s.scales[index%s.cols],k=Math.min(width/ref.w,height/ref.h);
 ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.filter=filter;
 ctx.drawImage(s.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);ctx.restore();return true;
}
export function contactShadow(ctx,width,depth,strength=.17){
 // Tight ambient contact, not a second long cast shadow over the artist's lighting.
 ctx.save();ctx.translate(.7,.6);ctx.scale(width,depth);
 const g=ctx.createRadialGradient(0,0,.08,0,0,1);g.addColorStop(0,`rgba(37,35,27,${strength})`);g.addColorStop(.45,`rgba(37,35,27,${strength*.5})`);g.addColorStop(1,'rgba(37,35,27,0)');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
}

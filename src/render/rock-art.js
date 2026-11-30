import {retryArt} from './art-retry.js';
// Painted relief is visual only; collision and pass widths remain in the terrain map.
let sheet,pending,revision=0;
export const rockRevision=()=>revision;
export const rockInfo=()=>sheet?{cells:sheet.cells,width:sheet.img.width,height:sheet.img.height}:null;
export function loadRockArt(){
 if(pending)return pending;
 return pending=new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const sx=Math.round(col*c.width/4),sy=Math.round(row*c.height/4),ex=Math.round((col+1)*c.width/4),ey=Math.round((row+1)*c.height/4);
    let l=ex,t=ey,r=sx,b=sy,ink=0;
    for(let y=sy;y<ey;y++)for(let xx=sx;xx<ex;xx++)if(d[(y*c.width+xx)*4+3]>80){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);ink++;}
    if(!ink){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1,coverage:ink/((ex-sx)*(ey-sy))});
   }
   sheet={img,cells};revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/v39-rocks.png',import.meta.url).href;
 });
}
export function paintRock(ctx,variant,width,height){
 if(!sheet)return false;
 const c=sheet.cells[((variant%16)+16)%16],k=Math.min(width/c.w,height/c.h);
 ctx.drawImage(sheet.img,c.x,c.y,c.w,c.h,-c.w*k/2,5-c.h*k,c.w*k,c.h*k);return true;
}

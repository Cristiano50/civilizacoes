import {retryArt} from './art-retry.js';
// Original painted states. A common pixel scale keeps foundations stable across damage.
let sheet,pending,revision=0;
export const chipsArtRevision=()=>revision;
export const chipsArtInfo=()=>sheet?{cells:sheet.cells,bytes:sheet.img.width*sheet.img.height*4}:null;
export function loadChipsArt(){
 return pending ||= new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending=null;resolve(false);});img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
   const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let row=0;row<3;row++)for(let col=0;col<4;col++){
    const x0=Math.round(col*c.width/4),x1=Math.round((col+1)*c.width/4),y0=Math.round(row*c.height/3),y1=Math.round((row+1)*c.height/3);
    let l=x1,r=-1,t=y1,b=-1;for(let y=y0;y<y1;y++)for(let xx=x0;xx<x1;xx++)if(d[(y*c.width+xx)*4+3]>80){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l){pending=null;resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }sheet={img,cells};revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/v67-chips.png',import.meta.url).href;
 });
}
export function chipsState(type,o={}){
 if(type==='fab')return o.ruin?3:!o.complete?(o.progress<.3?8:o.progress<.8?0:9):o.dmg>=2?2:1;
 if(type==='reservoir')return o.ruin?11:!o.complete?4:o.dmg>=2?10:(o.waterBand??2)<=0?5:o.waterBand===1?6:7;
 return -1;
}
export function chipsArtTop(type,size,o={}){
 const state=chipsState(type,o);if(!sheet||state<0)return null;
 const group=type==='fab'?[0,1,2,3,8,9]:[4,5,6,7,10,11],k=(size*64-6)/Math.max(...group.map(i=>sheet.cells[i].w));
 return sheet.cells[state].h*k-size*16+3;
}
export function paintChipsArt(ctx,type,size,o={}){
 const state=chipsState(type,o);if(state<0)return false;loadChipsArt();if(!sheet)return false;
 const c=sheet.cells[state],group=type==='fab'?[0,1,2,3,8,9]:[4,5,6,7,10,11];
 const k=(size*64-6)/Math.max(...group.map(i=>sheet.cells[i].w));
 ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(sheet.img,c.x,c.y,c.w,c.h,-c.w*k/2,size*16-3-c.h*k,c.w*k,c.h*k);
 if(o.complete&&o.dmg===1){ctx.strokeStyle='rgba(50,42,31,.65)';ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(-8,-9);ctx.lineTo(-11,-2);ctx.lineTo(-7,3);ctx.stroke();}
 ctx.restore();return true;
}

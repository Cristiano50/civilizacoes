import {retryArt} from './art-retry.js';
let atlas,loading;
export function loadQuayArt(){return loading||=new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const data=x.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<2;row++)for(let col=0;col<4;col++){
   const sx=Math.round(col*c.width/4),sy=Math.round(row*c.height/2),sw=Math.round((col+1)*c.width/4)-sx,sh=Math.round((row+1)*c.height/2)-sy;let l=sx+sw,t=sy+sh,r=sx,b=sy;
   for(let yy=sy;yy<sy+sh;yy++)for(let xx=sx;xx<sx+sw;xx++)if(data[(yy*c.width+xx)*4+3]>40){l=Math.min(l,xx);t=Math.min(t,yy);r=Math.max(r,xx);b=Math.max(b,yy);}
   cells.push({sx,sy,sw,sh,l,t,r,b,w:r-l+1,h:b-t+1});
  }
  const k=128/Math.max(...cells.map(c=>c.w)),base=Array.from({length:2},(_,row)=>Math.max(...cells.slice(row*4,row*4+4).map(c=>c.b-c.sy+1)));
  atlas={img,cells,k,base};c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/indico/quay.png',import.meta.url).href;
});}
export function quayArtInfo(){return atlas?{cells:atlas.cells,k:atlas.k}:null;}
export function quayArtColumn(o){return !o.complete?(o.progress<.35?0:o.progress<.75?1:2):o.dmg>=2?3:2;}
export function quayArtTop(o){if(!atlas)return 65;const row=o.arch==='feitoria'?1:0,c=atlas.cells[row*4+quayArtColumn(o)];return (atlas.base[row]-(c.t-c.sy))*atlas.k-32;}
export function paintQuayArt(ctx,o){
 if(!atlas)return false;const row=o.arch==='feitoria'?1:0,c=atlas.cells[row*4+quayArtColumn(o)],k=atlas.k;
 ctx.drawImage(atlas.img,c.sx,c.sy,c.sw,c.sh,-c.sw*k/2,32-atlas.base[row]*k,c.sw*k,c.sh*k);
 if(o.complete&&o.dmg===1){const d=atlas.cells[row*4+3];ctx.save();ctx.globalAlpha*=.25;ctx.drawImage(atlas.img,d.sx,d.sy,d.sw,d.sh,-d.sw*k/2,32-atlas.base[row]*k,d.sw*k,d.sh*k);ctx.restore();}
 return true;
}
export const QUAY_ANCHORS={flag:{x:-43,y:-5,h:23},boat:{x:26,y:42},fire:[{x:-18,y:-43},{x:6,y:-33},{x:12,y:4}]};

import {retryArt} from './art-retry.js';
let atlas,loading;
export const RESIDENCE_ANCHORS={flag:{x:-48,y:15,h:25},fire:[{x:-20,y:-49},{x:24,y:-30},{x:-20,y:4}]};
export function residenceStage(o){return !o.complete?(o.progress<.3?0:o.progress<.7?1:2):3+Math.min(2,Math.max(0,o.dmg||0));}
export const residenceReady=()=>!!atlas;
export const residenceArtInfo=()=>atlas?{cells:atlas.cells,scale:atlas.scale}:null;
export function loadResidenceArt(){return loading||=new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
  const pixels=x.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<2;row++)for(let col=0;col<3;col++){
   const sx=Math.round(col*c.width/3),sy=Math.round(row*c.height/2),sw=Math.round((col+1)*c.width/3)-sx,sh=Math.round((row+1)*c.height/2)-sy;
   let l=sw,t=sh,r=-1,b=-1;
   for(let yy=0;yy<sh;yy++)for(let xx=0;xx<sw;xx++)if(pixels[((sy+yy)*c.width+sx+xx)*4+3]>40){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
   cells.push({sx,sy,sw,sh,l,t,r,b});
  }
  atlas={img,cells,scale:180/Math.max(...cells.map(c=>c.r-c.l+1))};c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/japan/residence.png',import.meta.url).href;
});}
export function residenceTop(o){if(!atlas)return 100;const c=atlas.cells[residenceStage(o)];return (c.b-c.t)*atlas.scale-46;}
export function paintResidence(ctx,o){
 if(!atlas)return false;const c=atlas.cells[residenceStage(o)],k=atlas.scale;
 ctx.drawImage(atlas.img,c.sx,c.sy,c.sw,c.sh,-c.sw*k/2,46-c.b*k,c.sw*k,c.sh*k);return true;
}

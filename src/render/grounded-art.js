import {retryArt} from './art-retry.js';
import {contactShadow} from './detail-art.js';
// Regional painted ground, extraction stages and trees. Original alpha is retained.
const sheets=new Map();let pending,revision=0;
export const groundedRevision=()=>revision;
export const groundedInfo=()=>[...sheets].map(([id,s])=>({id,cells:s.cells,bytes:s.img.width*s.img.height*4}));
export const sceneLight=theme=>theme==='industrial'?{soil:'rgba(58,82,63,.17)',filter:'saturate(.86) brightness(.96)',shadow:'rgba(32,39,32,.18)'}:theme==='nihon'?{soil:'rgba(61,94,65,.10)',filter:'saturate(.92) brightness(.98)',shadow:'rgba(35,39,29,.18)'}:{soil:null,filter:'none',shadow:'rgba(35,34,24,.18)'};
export function loadGroundedArt(){
 return pending ||= Promise.all([['urban-ground',4,2],['extraction',3,4],['regional-trees',6,4]].map(([id,cols,rows])=>new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,img.width,img.height).data,cells=[];
   // Hand-authored gutters reflect the uneven spacing of the painted tree sheet.
   const xs=id==='regional-trees'?[0,300,560,800,1060,1280,1536]:Array.from({length:cols+1},(_,i)=>Math.round(i*img.width/cols));
   const ys=id==='regional-trees'?[0,280,560,850,1024]:Array.from({length:rows+1},(_,i)=>Math.round(i*img.height/rows));
   for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    let l=xs[col+1],r=-1,t=ys[row+1],b=-1;
    for(let y=ys[row];y<ys[row+1];y++)for(let x=xs[col];x<xs[col+1];x++)if(data[(y*img.width+x)*4+3]>80){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }
   sheets.set(id,{img,cells,cols});revision++;canvas.width=canvas.height=1;resolve(true);
  };img.src=new URL(id==='regional-trees'?'../../art/painted/v63/regional-trees.png':'../../art/painted/v42-'+id+'.png',import.meta.url).href;
 })));
}
export function paintGrounded(ctx,id,index,width,height,foot=3,theme='',reference=index){
 const s=sheets.get(id);if(!s)return false;const c=s.cells[index],ref=s.cells[reference];if(!c||!ref)return false;
 const column=s.cells.filter((_,i)=>i%s.cols===index%s.cols);
 // One scale across depletion stages: a stump must not grow to a full tree's height.
 const k=id==='urban-ground'?Math.min(width/c.w,height/c.h):Math.min(width/Math.max(...column.map(c=>c.w)),height/Math.max(...column.map(c=>c.h)));
 ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.filter=sceneLight(theme).filter;
 ctx.drawImage(s.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);ctx.restore();return true;
}
export function paintGroundedNature(ctx,type,o){
 const stage=Math.min(3,Math.max(0,Math.floor((1-Math.max(0,Math.min(1,o.frac??1)))*4)));
 if(type==='tree'&&['industrial','nihon'].includes(o.theme)){
  const col=(o.theme==='nihon'?3:0)+((o.variant||0)%3+3)%3;
  contactShadow(ctx,9,2.8,.17);
  const form=Math.floor(Math.abs(o.variant||0)/3)%3,w=[.86,1,.94][form],h=[.9,1,.97][form];
  return paintGrounded(ctx,'regional-trees',stage*6+col,54*w,72*h,3,o.theme,col);
 }
 const col=['clay','coalSeam','ironstone'].indexOf(type);
 if(col>=0)contactShadow(ctx,col===0?16:18,4,.13);
 return col<0?false:paintGrounded(ctx,'extraction',stage*3+col,col===0?44:49,col===0?24:30,5,o.theme,col);
}

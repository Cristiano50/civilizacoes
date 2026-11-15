// Decorative atlases only. Map terrain, resources and collision are never modified.
const sheets=new Map(),pending=new Map();let revision=0;
export const landscapeRevision=()=>revision;
export const landscapeReady=id=>sheets.has(id);
export function landscapeInfo(){return [...sheets].map(([id,s])=>({id,cells:s.cells.length,bytes:s.img.width*s.img.height*4}));}
export function loadLandscapeArt(){return Promise.all([['wetlands',4],['ridges',2]].map(([id,rows])=>{
 if(pending.has(id))return pending.get(id);
 const p=new Promise(resolve=>{const img=new Image();img.onerror=()=>resolve(false);img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
  const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<rows;row++)for(let col=0;col<4;col++){
   const sx=Math.round(col*c.width/4),ex=Math.round((col+1)*c.width/4),sy=Math.round(row*c.height/rows),ey=Math.round((row+1)*c.height/rows);
   let l=ex,r=sx,t=ey,b=sy;
   for(let yy=sy;yy<ey;yy++)for(let xx=sx;xx<ex;xx++)if(d[(yy*c.width+xx)*4+3]>80){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
   if(l>r){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
  }
  sheets.set(id,{img,cells});revision++;c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/painted/v41-'+id+'.png',import.meta.url).href;});pending.set(id,p);return p;
}));}
export function paintLandscape(ctx,id,variant,width,height,foot=3){
 const s=sheets.get(id);if(!s)return false;const c=s.cells[((variant%s.cells.length)+s.cells.length)%s.cells.length],k=Math.min(width/c.w,height/c.h);
 ctx.drawImage(s.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);return true;
}

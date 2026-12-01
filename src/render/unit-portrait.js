import {paintPerson} from './figures.js';
// Portraits reuse the loaded painted actor, preserving uniform, face and owner dye.
export const PORTRAIT_UNITS=new Set(['worker','spearman','archer','slinger','arquebusier','rifleman','machineGun','bazooka','atgm']);
const cache=new Map();
export function portraitCrop(data,width,height){
 const rows=new Uint32Array(height);let max=0,bottom=0;
 for(let y=0;y<height;y++){for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>150)rows[y]++;max=Math.max(max,rows[y]);if(rows[y]>3)bottom=y;}
 if(!max)return null;
 let top=rows.findIndex(n=>n>=Math.max(4,max*.25));if(top<0)return null;
 const h=bottom-top+1;let sum=0,count=0;
 for(let y=top;y<Math.min(height,top+h*.3);y++)for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>150){sum+=x;count++;}
 const side=Math.min(width,height,Math.max(24,h*.67)),cx=count?sum/count:width/2;
 return {x:Math.max(0,Math.min(width-side,cx-side/2)),y:Math.max(0,Math.min(height-side,top-h*.07)),size:side};
}
export function unitPortrait(type,o,revision=0){
 if(!PORTRAIT_UNITS.has(type))return null;
 const key=JSON.stringify([type,o.arch,o.faction,o.color,o.dye,revision]);
 if(cache.has(key))return cache.get(key);
 const source=document.createElement('canvas');source.width=source.height=768;const ctx=source.getContext('2d',{willReadFrequently:true});
 ctx.translate(384,650);ctx.scale(12,12);paintPerson(ctx,type,{...o,dir:2,anim:'idle',frame:0,noMarker:true,compact:true});
 const crop=portraitCrop(ctx.getImageData(0,0,768,768).data,768,768);
 if(!crop){source.width=source.height=1;return null;}
 const canvas=document.createElement('canvas');canvas.width=canvas.height=192;const x=canvas.getContext('2d');
 const bg=x.createRadialGradient(86,65,10,96,96,140);bg.addColorStop(0,'#655e49');bg.addColorStop(1,'#292c26');x.fillStyle=bg;x.fillRect(0,0,192,192);
 x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(source,crop.x,crop.y,crop.size,crop.size,0,0,192,192);
 const url=canvas.toDataURL();source.width=source.height=canvas.width=canvas.height=1;
 if(cache.size>=80)cache.delete(cache.keys().next().value);cache.set(key,url);return url;
}


import {retryArt} from './art-retry.js';
import {drawDyed} from './dye.js';
const atlases={};let loading;
export function loadDhowArt(){return loading||=Promise.all(['dhow','dhow-actions'].map(name=>new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data;
  const rows=8,cols=4,cells=[];
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const sx=Math.round(col*c.width/cols),sy=Math.round(row*c.height/rows),sw=Math.round((col+1)*c.width/cols)-sx,sh=Math.round((row+1)*c.height/rows)-sy;let l=sx+sw,t=sy+sh,r=sx,b=sy;
   for(let y=sy;y<sy+sh;y++)for(let xx=sx;xx<sx+sw;xx++)if(d[(y*c.width+xx)*4+3]>40){l=Math.min(l,xx);t=Math.min(t,y);r=Math.max(r,xx);b=Math.max(b,y);}
   cells.push({sx,sy,sw,sh,l,t,r,b,w:r-l+1,h:b-t+1});
  }
  const k=Math.min(64/Math.max(...cells.map(c=>c.w)),66/Math.max(...cells.map(c=>c.h)));
  const base=Array.from({length:8},(_,row)=>Math.max(...cells.slice(row*4,row*4+4).map(c=>c.b-c.sy+1)));
  atlases[name]={img,cells,k,base};c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/indico/'+name+'.png',import.meta.url).href;
}))).then(results=>results.every(Boolean));}
export function dhowArtInfo(){return atlases.dhow?{cells:Object.values(atlases).flatMap(a=>a.cells),k:atlases.dhow.k}:null;}
export function dhowMastHeight(dir=0){dir&=7;const values=Object.values(atlases);if(!values.length)return 60;return Math.max(...values.flatMap(a=>a.cells.slice(dir*4,dir*4+4).map(c=>(a.base[dir]-(c.t-c.sy))*a.k)))-8-9*Math.abs(Math.sin(dir*Math.PI/4))+7;}
function dye(color){if(!color||!/^#[\da-f]{6}$/i.test(color))return null;const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),m=Math.max(r,g,b),n=Math.min(r,g,b),c=m-n;return {h:c?((m===r?(g-b)/c:m===g?(b-r)/c+2:(r-g)/c+4)*60+360)%360:0,s:m?c/m:0,v:m};}
export function paintDhowArt(ctx,o){
 const action=o.damage!==2&&(o.attack||o.repairing),atlas=action&&atlases['dhow-actions']||atlases.dhow;if(!atlas)return false;
 const dir=(o.dir||0)&7,col=action?(o.attack?Math.min(2,o.attack-1):3):o.damage===2?3:o.frame===1?1:o.frame===2?2:0,c=atlas.cells[dir*4+col],k=atlas.k;
 // A posição representa o centro do casco na água, não a ponta da proa.
 const waterline=8+9*Math.abs(Math.sin(dir*Math.PI/4));
 drawDyed(ctx,atlas.img,c.sx,c.sy,c.sw,c.sh,-c.sw*k/2,waterline-atlas.base[dir]*k,c.sw*k,c.sh*k,dye(o.color),'blue');
 if(o.damage===1){const a=atlases.dhow,d=a.cells[dir*4+3];ctx.save();ctx.globalAlpha*=.28;drawDyed(ctx,a.img,d.sx,d.sy,d.sw,d.sh,-d.sw*a.k/2,waterline-a.base[dir]*a.k,d.sw*a.k,d.sh*a.k,dye(o.color),'blue');ctx.restore();}return true;
}

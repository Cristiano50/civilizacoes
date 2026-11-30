import {retryArt} from './art-retry.js';
import {drawDyed} from './dye.js';
export const FLEET_SIZE={prau:[58,55],nau:[83,86],junk:[88,84]};
const atlases={};let loading;
export function loadFleetArt(){return loading||=Promise.all(Object.keys(FLEET_SIZE).map(kind=>new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<8;row++)for(let col=0;col<8;col++){
   // A terceira fileira do prau começa 1% antes da divisão nominal: preservar os mastros.
   const rowEdge=n=>Math.round((n/8-(kind==='prau'&&n===2?.01:0))*c.height);
   const sx=Math.round(col*c.width/8),sy=rowEdge(row),sw=Math.round((col+1)*c.width/8)-sx,sh=rowEdge(row+1)-sy;let l=sx+sw,t=sy+sh,r=sx,b=sy;
   for(let y=sy;y<sy+sh;y++)for(let x=sx;x<sx+sw;x++)if(data[(y*c.width+x)*4+3]>40){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}
   cells.push({sx,sy,sw,sh,l,t,r,b,w:r-l+1,h:b-t+1});
  }
  const size=FLEET_SIZE[kind],k=Math.min(size[0]/Math.max(...cells.map(c=>c.w)),size[1]/Math.max(...cells.map(c=>c.h))),base=Array.from({length:8},(_,row)=>Math.max(...cells.slice(row*8,row*8+8).map(c=>c.b-c.sy+1)));
  atlases[kind]={img,cells,k,base};c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/indico/'+kind+'.png',import.meta.url).href;
}))).then(r=>r.every(Boolean));}
export function fleetArtInfo(kind){const a=atlases[kind];return a?{cells:a.cells,k:a.k}:null;}
export function fleetMastHeight(kind,dir=0){const a=atlases[kind];if(!a)return 76;dir&=7;return Math.max(...a.cells.slice(dir*8,dir*8+8).map(c=>(a.base[dir]-(c.t-c.sy))*a.k))-8-9*Math.abs(Math.sin(dir*Math.PI/4))+7;}
function dye(color){if(!/^#[\da-f]{6}$/i.test(color||''))return null;const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),m=Math.max(r,g,b),n=Math.min(r,g,b),d=m-n;return {h:d?((m===r?(g-b)/d:m===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360:0,s:m?d/m:0,v:m};}
export function paintFleetArt(ctx,o){
 const a=atlases[o.kind];if(!a)return false;const dir=(o.dir||0)&7,col=o.damage===2?7:o.attack?2+Math.min(3,o.attack):o.repairing?6:o.frame===1?1:o.frame===2?2:0;
 const draw=(col)=>{const c=a.cells[dir*8+col];drawDyed(ctx,a.img,c.sx,c.sy,c.sw,c.sh,-c.sw*a.k/2,8+9*Math.abs(Math.sin(dir*Math.PI/4))-a.base[dir]*a.k,c.sw*a.k,c.sh*a.k,dye(o.color),'blue');};draw(col);
 if(o.damage===1){ctx.save();ctx.globalAlpha*=.28;draw(7);ctx.restore();}
 // Insígnia da facção permanece independente da cor do time e das velas.
 if(o.kind==='nau'&&o.cross){ctx.save();ctx.strokeStyle='#a32a22';ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(-3,-35);ctx.lineTo(3,-35);ctx.moveTo(0,-39);ctx.lineTo(0,-31);ctx.stroke();ctx.restore();}
 return true;
}

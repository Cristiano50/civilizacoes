import {retryArt} from './art-retry.js';
import {measureSupport,paintSpriteSupport} from './sprite-support.js';
import {drawDyed} from './dye.js';
const sheets={},names=['idle','walk','attack','reload','melee','reaction'];let loading;
export const GUNNER_BOX={x0:-34,y0:-56,x1:34,y1:16};
export function loadGunnerArt(){return loading||=Promise.all(names.map(name=>new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
  const pixels=x.getImageData(0,0,c.width,c.height).data,cells=[];
  for(let row=0;row<8;row++)for(let col=0;col<4;col++){
   const sx=Math.round(col*c.width/4),sy=Math.round(row*c.height/8),sw=Math.round((col+1)*c.width/4)-sx,sh=Math.round((row+1)*c.height/8)-sy;
   let l=sw,t=sh,r=-1,b=-1;
   for(let yy=0;yy<sh;yy++)for(let xx=0;xx<sw;xx++)if(pixels[((sy+yy)*c.width+sx+xx)*4+3]>40){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
   cells.push({sx,sy,sw,sh,l,t,r,b});
  }
  for(const cell of cells)cell.support=measureSupport(pixels,c.width,cell);
  const standing=cells.filter((_,i)=>name!=='reaction'||i%4===0);
  const scale=37/Math.max(...standing.map(a=>a.b-a.t+1));
  sheets[name]={img,cells,scale};c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/japan/arquebusier-'+name+'.png',import.meta.url).href;
})));}
export const gunnerReady=()=>names.every(n=>sheets[n]);
export const gunnerArtInfo=()=>Object.fromEntries(Object.entries(sheets).map(([n,s])=>[n,{cells:s.cells,scale:s.scale}]));
export function gunnerCell(o){
 const f=Math.max(0,o.frame|0),dir=((o.dir|0)%8+8)%8;
 const name=o.anim==='hurt'||o.anim==='die'?'reaction':['attack','reload','melee','walk'].includes(o.anim)?o.anim:'idle';
 const col=o.anim==='die'?[1,1,2,2,3,3][Math.min(5,f)]:o.anim==='hurt'?0:o.anim==='walk'?Math.floor(f%12/3):['attack','reload','melee'].includes(o.anim)?Math.min(3,f):f%4;
 return {name,index:dir*4+col};
}
export function gunnerMarkerY(o){const {name,index}=gunnerCell(o),s=sheets[name];if(!s)return -42;const c=s.cells[index];return Math.min(-20,((c.support?.top??c.t)-c.b)*s.scale-5);}
export function paintGunnerArt(ctx,o){
 const {name,index}=gunnerCell(o),s=sheets[name];if(!s)return false;
 const c=s.cells[index],k=s.scale;
 // Lesões e corpos mantêm a origem da célula; os pés das poses em pé ficam no mesmo chão.
 const bottom=o.anim==='die'?s.cells[index-index%4].b:c.b;
 paintSpriteSupport(ctx,c,k,(c.l-c.sw/2)*k,(c.t-bottom)*k,o.anim==='die');
 const dye=o.dye?{h:o.dye.h,s:o.dye.s,v:o.dye.v}:null;
 drawDyed(ctx,s.img,c.sx,c.sy,c.sw,c.sh,-c.sw*k/2,-bottom*k,c.sw*k,c.sh*k,dye,'blue');
 return true;
}
// Indicador apenas para unidades próprias selecionadas: forma + sigla, sem depender só de cor.
export function paintGunBadge(ctx,p,c,z,dpr){
 if(c.phase==='ready'&&c.state==='ok')return;
 const blocked=c.state==='dry'||c.state==='wet',code=c.state==='dry'?'S!':c.state==='wet'?'C!':c.state==='slow'?'C+':'R';
 ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.translate(p.x,p.y+10*z);
 ctx.fillStyle='rgba(20,23,25,.9)';ctx.fillRect(-15,-7,30,14);ctx.strokeStyle=blocked?'#f1bc78':'#bddddd';ctx.strokeRect(-15,-7,30,14);
 ctx.fillStyle='#fff3da';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(code,0,-1);
 if(c.phase==='reload'){ctx.fillStyle='#658c99';ctx.fillRect(-13,4,26,2);ctx.fillStyle='#e9d598';ctx.fillRect(-13,4,26*c.progress,2);}
 ctx.restore();
}

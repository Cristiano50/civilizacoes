import {loadDetailArt,detailRevision,detailReady,paintDetail,contactShadow} from './detail-art.js';
import {sceneLight} from './grounded-art.js';
// Recursos pintados: três variações naturais e quatro níveis de esgotamento.
import {loadGroundedArt,groundedRevision,paintGroundedNature} from './grounded-art.js';
import {unitBounds} from './painted-art.js';
const sheets=new Map();let pending=null,revision=0;
export const NATURE_ART=['coalSeam','ironstone','fruit','temperate','tropical','clay','palm','temperate-extra','tropical-extra','clay-extra'];
export const natureRevision=()=>revision+groundedRevision()+detailRevision();
export const natureInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{cells:s.cells,width:s.img.width,height:s.img.height}]));
export function loadNatureArt(){
 loadDetailArt();loadGroundedArt();if(pending)return pending;
 return pending=Promise.all(NATURE_ART.map(id=>new Promise(resolve=>{
  const img=new Image();img.onerror=()=>resolve(false);img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let row=0;row<4;row++)for(let col=0;col<3;col++){
    const sx=Math.round(col*c.width/3),sy=Math.round(row*c.height/4),sw=Math.round((col+1)*c.width/3)-sx,sh=Math.round((row+1)*c.height/4)-sy;let l=sw,t=sh,r=-1,b=-1;
    for(let y=0;y<sh;y++)for(let xx=0;xx<sw;xx++)if(d[((sy+y)*c.width+sx+xx)*4+3]>60){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);}
    cells.push(unitBounds(d,c.width,c.height,{sx,sy,sw,sh,l,t,r,b}));
   }
   if(cells.some(a=>a.r<a.l)){resolve(false);return;}
   sheets.set(id,{img,cells});revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/nature-'+id+'.png',import.meta.url).href;
 }))).then(async results=>{await Promise.all([loadGroundedArt(),loadDetailArt()]);return results;});
}
export function natureKind(type,theme=''){
 if(type==='tree')return ['coast','feitoria'].includes(theme)?'tropical':'temperate';
 return ['fruit','coalSeam','ironstone','clay','palm'].includes(type)?type:null;
}
export function paintNature(ctx,type,o={}){
 // Ground fragments belong to the cached resource sprite, never to a per-frame map pass.
 if(['tree','palm','clay','coalSeam','ironstone'].includes(type)){
  ctx.save();ctx.fillStyle=type==='tree'||type==='palm'?'rgba(91,100,48,.19)':'rgba(113,89,58,.20)';
  for(let j=0;j<7;j++){const th=j*2.399+(o.variant||0)*.73,r=9+(j*7+(o.variant||0)*3)%12;ctx.beginPath();ctx.ellipse(Math.cos(th)*r,Math.sin(th)*r*.28,1.1+(j%3)*.3,.65,th,0,Math.PI*2);ctx.fill();}ctx.restore();
 }
 const stage=Math.min(3,Math.max(0,Math.floor((1-Math.max(0,Math.min(1,o.frac??1)))*4))),v=((o.variant||0)%3+3)%3;
 if(['fruit','palm'].includes(type)&&detailReady('food')){
  contactShadow(ctx,type==='palm'?7:9,2.8,.17);
  const form=Math.floor(Math.abs(o.variant||0)/3)%3,scale=[.92,1,.96][form];
  return paintDetail(ctx,'food',stage*6+(type==='palm'?3:0)+v,54*scale,(type==='palm'?65:72)*scale,3,sceneLight(o.theme).filter);
 }
 const resource=['clay','coalSeam','ironstone'].indexOf(type);
 if(resource>=0&&detailReady('extraction')){
  contactShadow(ctx,resource===0?16:18,4,.13);
  return paintDetail(ctx,'extraction',stage*6+resource*2+(Math.abs(o.variant||0)%2),(resource===0?48:53)*[.9,1,.96][v],(resource===0?25:32)*[1,.91,.96][v],5,sceneLight(o.theme).filter);
 }
 if(paintGroundedNature(ctx,type,o))return true;
 const id=natureKind(type,o.theme),extra=['temperate','tropical','clay'].includes(id)&&((o.variant||0)%6+6)%6>=3,s=sheets.get(extra?id+'-extra':id)||sheets.get(id);if(!s)return false;
 const variant=((o.variant||0)%3+3)%3,row=Math.min(3,Math.max(0,Math.floor((1-Math.max(0,Math.min(1,o.frac??1)))*4)));
 const c=s.cells[row*3+variant],rock=id==='coalSeam'||id==='ironstone',width=id==='clay'?39:rock?49:54,height=id==='clay'?22:id==='palm'?65:rock?30:72;
 const k=Math.min(width/Math.max(...s.cells.map(a=>a.r-a.l+1)),height/Math.max(...s.cells.map(a=>a.b-a.t+1)));
 ctx.save();ctx.fillStyle='rgba(35,34,24,.19)';ctx.beginPath();ctx.ellipse(1,1,rock?14:10,rock?4:3,0,0,Math.PI*2);ctx.fill();
 if(id==='clay'){
  // A shallow excavation and scattered fragments anchor clay to the soil.
  const g=ctx.createRadialGradient(0,0,2,0,0,23);g.addColorStop(0,'rgba(110,76,43,.25)');g.addColorStop(1,'rgba(110,76,43,0)');
  ctx.save();ctx.scale(1,.38);ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,23,0,Math.PI*2);ctx.fill();ctx.restore();
  for(let j=0;j<11;j++){const a=j*2.4+variant,r=13+(j%4)*2;ctx.fillStyle=j%2?'rgba(155,104,62,.43)':'rgba(204,155,95,.36)';ctx.beginPath();ctx.ellipse(Math.cos(a)*r,Math.sin(a)*r*.3,1+(j%3)*.35,.55,0,0,Math.PI*2);ctx.fill();}
 }
 // Modest anisotropic variation adds silhouettes without mirroring the painted light.
 const form=Math.floor((o.variant||0)/3)%3,wide=[.94,1,.98][form],tall=[1,.94,.99][form];
 ctx.scale(wide,tall);
 ctx.drawImage(s.img,c.sx+c.l,c.sy+c.t,c.r-c.l+1,c.b-c.t+1,-(c.r-c.l+1)*k/2,3-(c.b-c.t+1)*k,(c.r-c.l+1)*k,(c.b-c.t+1)*k);ctx.restore();return true;
}

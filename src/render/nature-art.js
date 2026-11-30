import {retryArt} from './art-retry.js';
import {measureSupport} from './sprite-support.js';
import {loadDetailArt,detailRevision,detailReady,paintDetail,contactShadow} from './detail-art.js';
import {sceneLight} from './grounded-art.js';
// Recursos pintados: três variações naturais e quatro níveis de esgotamento.
import {loadGroundedArt,groundedRevision,paintGroundedNature} from './grounded-art.js';
import {unitBounds} from './painted-art.js';
import {atlasRows} from './modern-cycle.js';
const sheets=new Map();let pending=null,revision=0;
export const NATURE_ART=['coalSeam','ironstone','fruit','temperate','tropical','clay','palm','temperate-extra','tropical-extra','clay-extra','clay-varied','temperate-canopy'];
export const natureRevision=()=>revision+groundedRevision()+detailRevision();
export const natureInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{cells:s.cells,width:s.img.width,height:s.img.height}]));
export function loadNatureArt(){
 loadDetailArt();loadGroundedArt();if(pending)return pending;
 return pending=Promise.all(NATURE_ART.map(id=>new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
   const rows=(id.endsWith('-varied')||id.endsWith('-canopy'))?atlasRows(d,c.width,c.height,4):null;
   for(let row=0;row<4;row++)for(let col=0;col<3;col++){
    const sx=Math.round(col*c.width/3),sy=rows?rows[row]:Math.round(row*c.height/4),sw=Math.round((col+1)*c.width/3)-sx,sh=(rows?rows[row+1]:Math.round((row+1)*c.height/4))-sy;let l=sw,t=sh,r=-1,b=-1;
    for(let y=0;y<sh;y++)for(let xx=0;xx<sw;xx++)if(d[((sy+y)*c.width+sx+xx)*4+3]>60){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);}
    cells.push(unitBounds(d,c.width,c.height,{sx,sy,sw,sh,l,t,r,b}));
   }
   if(cells.some(a=>a.r<a.l)){resolve(false);return;}
   if(id==='temperate-canopy')for(const cell of cells)cell.support=measureSupport(d,c.width,cell);
   sheets.set(id,{img,cells});revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/nature-'+id+'.png',import.meta.url).href;
 }))).then(async results=>{await Promise.all([loadGroundedArt(),loadDetailArt()]);return results;});
}
export function natureKind(type,theme=''){
 if(type==='tree')return ['coast','feitoria'].includes(theme)?'tropical':'temperate';
 return ['fruit','coalSeam','ironstone','clay','palm'].includes(type)?type:null;
}
export function paintNature(ctx,type,o={}){
 const variant=Math.abs(o.variant|0),seed=(variant*73+19)%101;
 ctx.save();ctx.translate((seed%5-2)*.55,(Math.floor(seed/5)%5-2)*.22);
 // Stable per-resource proportions; depletion stages keep exactly the same scale.
 const wide=.88+(seed%7)*.02,tall=.90+(Math.floor(seed/7)%6)*.02;
 ctx.scale(wide,tall);
 try{return paintNatureAnchored(ctx,type,o);}finally{ctx.restore();}
}
function paintNatureAnchored(ctx,type,o={}){
 // Ground fragments belong to the cached resource sprite, never to a per-frame map pass.
 if(['tree','palm','clay','coalSeam','ironstone'].includes(type)){
  ctx.save();ctx.fillStyle=type==='tree'||type==='palm'?'rgba(91,100,48,.19)':'rgba(113,89,58,.20)';
  for(let j=0;j<7;j++){const th=j*2.399+(o.variant||0)*.73+Math.sin(j*3+(o.variant||0))*.5,r=7+(j*11+(o.variant||0)*7)%15;ctx.beginPath();ctx.ellipse(Math.cos(th)*r,Math.sin(th)*r*.28,1.1+(j%3)*.3,.65,th,0,Math.PI*2);ctx.fill();}ctx.restore();
 }
 const stage=Math.min(3,Math.max(0,Math.floor((1-Math.max(0,Math.min(1,o.frac??1)))*4))),v=((o.variant||0)%3+3)%3;
 if(['fruit','palm'].includes(type)&&detailReady('food')){
  contactShadow(ctx,type==='palm'?7:9,2.8,.17);
  const form=Math.floor(Math.abs(o.variant||0)/3)%3,scale=[.86,1,.94][form];
  return paintDetail(ctx,'food',stage*6+(type==='palm'?3:0)+v,54*scale,(type==='palm'?65:72)*scale,3,sceneLight(o.theme).filter);
 }
 if(type==='clay'&&sheets.has('clay-varied')){
  const s=sheets.get('clay-varied'),c=s.cells[stage*3+v],column=s.cells.filter((_,i)=>i%3===v);
  const k=Math.min(46/Math.max(...column.map(c=>c.r-c.l+1)),24/Math.max(...column.map(c=>c.b-c.t+1)));
  contactShadow(ctx,16,4,.13);ctx.save();ctx.filter=sceneLight(o.theme).filter;
  const w=c.r-c.l+1,h=c.b-c.t+1;ctx.drawImage(s.img,c.sx+c.l,c.sy+c.t,w,h,-w*k/2,5-h*k,w*k,h*k);ctx.restore();return true;
 }
 const resource=['clay','coalSeam','ironstone'].indexOf(type);
 if(resource>=0&&Math.abs(o.variant||0)%9<6&&detailReady('extraction')){
  contactShadow(ctx,resource===0?16:18,4,.13);
  return paintDetail(ctx,'extraction',stage*6+resource*2+(Math.abs(o.variant||0)%2),(resource===0?46:51)*[.9,1,.96][v],(resource===0?24:31)*[1,.91,.96][v],5,sceneLight(o.theme).filter);
 }
 if(type==='tree'&&!['coast','feitoria'].includes(o.theme)&&Math.abs(o.variant||0)%9>=6&&sheets.has('temperate-canopy')){
  const s=sheets.get('temperate-canopy'),c=s.cells[stage*3+v],column=s.cells.filter((_,i)=>i%3===v);
  const k=Math.min(52/Math.max(...column.map(c=>c.r-c.l+1)),70/Math.max(...column.map(c=>c.b-c.t+1))),w=c.r-c.l+1,h=c.b-c.t+1;
  contactShadow(ctx,9,2.8,.17);ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.filter=sceneLight(o.theme).filter+' brightness('+[1.02,.98,1][v]+') saturate(.84)';ctx.drawImage(s.img,c.sx+c.l,c.sy+c.t,w,h,(c.l-(c.support?.center??(c.l+c.r)/2))*k,3-h*k,w*k,h*k);ctx.restore();return true;
 }
 // Alternate whole painted silhouettes, not only scaled copies. The same atlas
 // column is retained during depletion, and no silhouette is mirrored.
 const alternative=Math.abs(o.variant||0)%9>=3&&Math.abs(o.variant||0)%9<6;
 const treeAtlas=natureKind(type,o.theme);
 const useExtra=type==='tree'&&alternative&&sheets.has(treeAtlas+'-extra');
 if(!useExtra&&paintGroundedNature(ctx,type,o))return true;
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

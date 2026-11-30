import {demandSheets} from './art-demand.js';
import {retryArt} from './art-retry.js';
import {atlasRows,atlasColumns} from './modern-cycle.js';
import {drawDyed} from './dye.js';
import {marker,shadow} from './paint.js';
import {iso} from './iso.js';

// Painted atlases are loaded only when era 8 is present. All state here is presentation-only.
export const WAR_LAYOUT={tank:[4,8,94],'tank-drive':[4,8,94],'gasMortar-reaction':[4,8,43],fighter:[4,8,66],bomber:[4,8,100],airship:[4,8,118],gasMortar:[8,8,43],airfield:[3,2,178],'trench-kit':[4,2,32],'wire-kit':[4,2,32]};
const sheets=demandSheets(WAR_LAYOUT,ids=>loadWarArt(ids)),jobs=new Map();let request=null,revision=0;
export const warRevision=()=>revision;
export const warReady=id=>sheets.has(id);
export const warInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{width:s.img.width,height:s.img.height,cells:s.cells,scale:s.scale,cornerAlpha:s.cornerAlpha}]));
// Rodada 53: ids escolhe as folhas (src/render/era-art.js, só as que a partida pode mostrar); sem ids, todas, como antes.
export function loadWarArt(ids){
 if(!ids&&request)return request;
 const batch=Promise.all((ids||Object.keys(WAR_LAYOUT)).filter(id=>WAR_LAYOUT[id]).map(id=>jobs.get(id)||jobs.set(id,new Promise(resolve=>{const [cols,rows,target]=WAR_LAYOUT[id];
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   try{
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
    const data=x.getImageData(0,0,c.width,c.height).data,bands=atlasRows(data,c.width,c.height,rows)||Array.from({length:rows+1},(_,i)=>Math.round(i*c.height/rows)),cells=[];
    for(let row=0;row<rows;row++){
     const cuts=atlasColumns(data,c.width,bands[row],bands[row+1],cols);
     for(let col=0;col<cols;col++){
      const sx=cuts[col],sy=bands[row],sw=cuts[col+1]-sx,sh=bands[row+1]-sy;let l=sw,t=sh,r=-1,b=-1;
      for(let y=0;y<sh;y++)for(let xx=0;xx<sw;xx++)if(data[((sy+y)*c.width+sx+xx)*4+3]>100){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);}
      cells.push({sx,sy,sw,sh,l,t,r,b});
     }
    }
    if(cells.some(p=>p.r<p.l))return resolve(false);
    const refs=id==='airfield'?[cells[3]]:id.endsWith('-kit')?cells:cells.filter((_,i)=>i%cols===0);
    const extent=Math.max(...refs.map(p=>id.startsWith('gasMortar')?p.b-p.t+1:p.r-p.l+1));
    sheets.set(id,{img,cells,cols,scale:target/extent,cornerAlpha:[data[3],data[(c.width-1)*4+3],data[(c.width*c.height-1)*4+3]]});revision++;c.width=c.height=1;resolve(true);
   }catch{resolve(false);}
  };img.src=new URL('../../art/greatwar/'+id+'.png',import.meta.url).href;
 })).get(id)));if(!ids)request=batch;return batch;
}
const tankProjection=dir=>({aspect:1-.28*Math.sin((dir&7)*Math.PI/4)**2,base:6+Math.abs(Math.sin((dir&7)*Math.PI/4))*12});
export function warHeight(type,dir=0){const s=sheets.get(type),c=s?.cells[(dir&7)*(s?.cols||4)];if(!c)return type==='tank'?54:44;const h=(c.b-c.t+1)*s.scale,p=tankProjection(dir);return type==='tank'?h*p.aspect-p.base:h;}
export function warCondition(o={}){return o.destroyed||o.dying?3:o.integrity<.35?2:o.integrity<.75?1:0;}
export function mortarCell(o={}){
 const d=(o.dir||0)&7,f=o.frame||0;
 const col=o.anim==='die'?7:o.anim==='hurt'?6:o.anim==='reload'?5:o.anim==='attack'?(f<2?3:4):o.anim==='ready'?4:o.anim==='deploy'?3:o.anim==='walk'?1+(Math.floor(f/3)%2):0;
 return d*8+col;
}
export function airfieldCell(o={}){return o.ruin?5:!o.complete?(o.progress<.3?0:o.progress<.75?1:2):o.dmg?4:3;}
// Keep one scale across a sheet; align states to their own silhouette without stretching the vehicle.
function drawCell(ctx,id,index,{x=0,y=0,width=null,ground=false,dye=null,alpha=1,heightScale=1}={}){
 const s=sheets.get(id),c=s?.cells[index];if(!c)return false;
 const w=c.r-c.l+1,h=c.b-c.t+1,k=width==null?s.scale:width/w;
 ctx.save();ctx.globalAlpha*=alpha;
 drawDyed(ctx,s.img,c.sx+c.l,c.sy+c.t,w,h,x-w*k/2,y-(ground?h*k:h*k/2)*heightScale,w*k,h*k*heightScale,dye,'blue');ctx.restore();return true;
}
export function paintWarUnit(ctx,type,o={}){
 if(!sheets.has(type))return false;
 const d=(o.dir||0)&7,th=d*Math.PI/4,condition=warCondition(o),air=['fighter','bomber','airship'].includes(type);
 if(type==='gasMortar'){
  shadow(ctx,0,1,9,3,.16);const reaction=['die','hurt'].includes(o.anim)&&warReady('gasMortar-reaction');drawCell(ctx,reaction?'gasMortar-reaction':type,reaction?d*4+(o.anim==='hurt'?0:Math.min(3,Math.floor((o.frame||0)*.65))):mortarCell(o),{ground:true,dye:o.dye});
  if(o.anim!=='die'&&!o.noMarker)marker(ctx,0,['attack','reload','ready','deploy'].includes(o.anim)?-32:-47,o.shape||'square',o.color||'#7898b0',o.compact?2.2:3);
  return true;
 }
 if(!air)shadow(ctx,0,1,38,11,.2);
 const recoil=o.fire?1.7:0,bob=o.moving?Math.sin((o.frame||0)*Math.PI/2)*.45:0;
 const driving=type==='tank'&&o.moving&&condition===0&&warReady('tank-drive');
 drawCell(ctx,driving?'tank-drive':type,d*4+(driving?(o.frame||0)&3:condition),{x:-Math.cos(th)*recoil,y:air?0:bob+tankProjection(d).base,heightScale:air?1:tankProjection(d).aspect,ground:!air,dye:o.dye});
 if(condition<3){
  if(o.fire){const reach=type==='tank'?30:25,px=Math.cos(th)*reach,py=Math.sin(th)*reach*.5-(air?0:23);ctx.save();ctx.fillStyle='#ffe5a1';ctx.beginPath();ctx.ellipse(px,py,3,1.7,th,0,Math.PI*2);ctx.fill();ctx.restore();}
  if(o.moving&&type==='tank'){
   ctx.save();ctx.fillStyle='rgba(182,157,112,.22)';for(let i=0;i<3;i++){const t=(i+(o.frame||0))%4;ctx.beginPath();ctx.ellipse(-Math.cos(th)*(31+t*2),-Math.sin(th)*(31+t*2)*.5+1,2+t,1+t*.25,0,0,Math.PI*2);ctx.fill();}ctx.restore();
  }
  if(air&&type!=='airship'&&[0,1,2,3,4].includes(d)){
   ctx.save();const motors=type==='bomber'?[-13,13]:[0],len=type==='bomber'?21:27;for(const side of motors){const px=Math.cos(th)*len-Math.sin(th)*side,py=(Math.sin(th)*len+Math.cos(th)*side)*.5+4;ctx.strokeStyle='rgba(208,194,151,.28)';ctx.lineWidth=.7;ctx.beginPath();ctx.ellipse(px,py,1+Math.abs(Math.sin(th))*3,4,0,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='rgba(67,52,34,.35)';ctx.beginPath();ctx.moveTo(px-((o.frame||0)?2:0),py-((o.frame||0)?1:3));ctx.lineTo(px+((o.frame||0)?2:0),py+((o.frame||0)?1:3));ctx.stroke();}ctx.restore();
  }
  if(o.falling){ctx.save();ctx.fillStyle='rgba(219,122,49,.4)';ctx.beginPath();ctx.ellipse(-5,-7,9,4,0,0,Math.PI*2);ctx.fill();ctx.restore();}
  if(condition===2){ctx.save();ctx.fillStyle='rgba(47,43,35,.25)';ctx.beginPath();ctx.ellipse(-Math.cos(th)*9,-(air?8:32),5,3,0,0,Math.PI*2);ctx.fill();ctx.restore();}
  if(!o.noMarker)marker(ctx,0,air?-warHeight(type,d)/2-5:-warHeight(type,d)-5,o.shape||'square',o.color||'#7898b0',o.compact?2.2:3);
 }
 return true;
}
const EDGE=[iso(.5,0),iso(0,.5),iso(-.5,0),iso(0,-.5)];
const CORNERS=[[iso(.5,-.5),iso(.5,.5)],[iso(.5,.5),iso(-.5,.5)],[iso(-.5,.5),iso(-.5,-.5)],[iso(-.5,-.5),iso(.5,-.5)]];
export function lineConnections(mask){return [0,1,2,3].filter(k=>(mask&15)&(1<<k));}
export function paintWarStructure(ctx,b,o={}){
 if(b.type==='airfield'){
  if(!warReady('airfield'))return false;
  const cell=airfieldCell(o);drawCell(ctx,'airfield',cell,{y:43,ground:true,dye:o.dye});
  if(o.complete&&o.dmg===1&&!o.ruin){ // Light damage retains more of the intact roof.
   ctx.save();ctx.globalAlpha=.62;drawCell(ctx,'airfield',3,{y:43,ground:true,dye:o.dye});ctx.restore();
  }
  if(!o.hideMarker&&!o.ruin)marker(ctx,0,39,o.shape||'square',o.color||'#7898b0',3);
  return true;
 }
 if(!['trench','wire'].includes(b.type)||!warReady(b.type+'-kit'))return false;
 const mask=(o.wallMask||0)&15,done=o.complete?1:Math.max(0,Math.min(1,o.progress||0)),damaged=o.dmg>0||o.ruin;
 ctx.save();
 if(o.ruin){drawCell(ctx,b.type+'-kit',7,{width:43,y:4});ctx.restore();return true;}
 if(b.type==='trench'){
  // Connected floor is one clipped contour: the painted kit supplies lips and duckboards.
  const path=new Path2D(),quad=pts=>{path.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))path.lineTo(p.x,p.y);path.closePath();};
  quad([iso(-.30,-.30),iso(.30,-.30),iso(.30,.30),iso(-.30,.30)]);
  for(const k of lineConnections(mask)){const q=k%2===0?[[.28,-.3],[.52,-.3],[.52,.3],[.28,.3]]:[[-.3,.28],[.3,.28],[.3,.52],[-.3,.52]];quad(q.map(([a,b])=>iso(k>1?-a:a,k>1?-b:b)));}
  ctx.fillStyle='#795f3d';ctx.lineWidth=3;ctx.strokeStyle='#8c744e';ctx.stroke(path);ctx.fill(path);
  ctx.save();ctx.clip(path);const gr=ctx.createLinearGradient(0,-12,0,14);gr.addColorStop(0,'#251c14');gr.addColorStop(.5,'#59432d');gr.addColorStop(1,'#8c7049');ctx.fillStyle=gr;ctx.fillRect(-35,-20,70,40);
  if(done>.45){const axes=new Set(lineConnections(mask).map(k=>k%2));if(!axes.size)axes.add(0);for(const axis of axes)drawCell(ctx,'trench-kit',axis?5:4,{width:36,y:2});}
  ctx.restore();
  for(let k=0;k<4;k++)if(!(mask&(1<<k))){const [a,c]=CORNERS[k];drawCell(ctx,'trench-kit',(damaged?2:0)+(k%2===0?1:0),{x:(a.x+c.x)*.44,y:(a.y+c.y)*.44-1,width:31* Math.max(.25,done)});}
  if(!o.complete)drawCell(ctx,'trench-kit',6,{x:15,y:3,width:13});
 }else{
  const dirs=lineConnections(mask);if(!dirs.length)dirs.push(0,2);
  if(dirs.length===1)dirs.push((dirs[0]+2)%4);
  // Each half-segment joins at the origin; texture endpoints are shared across neighboring tiles.
  for(const k of dirs){const e=EDGE[k],col=(done<.5?4:damaged?2:0)+k%2;drawCell(ctx,'wire-kit',col,{x:e.x*.5,y:e.y*.5-4,width:18.5});}
 }
 if(!o.hideMarker)marker(ctx,0,14,o.shape||'square',o.color||'#7898b0',2);
 ctx.restore();return true;
}

// Shield + respirator symbol: protection is visible without recoloring the whole infantry sprite.
export function paintMaskBadge(ctx,x,y){
 ctx.save();ctx.translate(x,y);ctx.fillStyle='#29372d';ctx.strokeStyle='#d8e6b6';ctx.lineWidth=1;
 ctx.beginPath();ctx.moveTo(-5,-5);ctx.lineTo(5,-5);ctx.lineTo(5,1);ctx.lineTo(0,6);ctx.lineTo(-5,1);ctx.closePath();ctx.fill();ctx.stroke();
 ctx.fillStyle='#d8e6b6';ctx.fillRect(-3,-2,2,2);ctx.fillRect(1,-2,2,2);ctx.beginPath();ctx.arc(0,2,1.5,0,Math.PI*2);ctx.fill();ctx.restore();
}

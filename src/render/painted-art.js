import {retryArt} from './art-retry.js';
import {measureSupport,paintSpriteSupport} from './sprite-support.js';
import {buildingScale} from './proportions.js';
import {paintFoundation,paintEntranceWear} from './foundation.js';
// Atlases pintados: seis estados por edifício e oito direções por ação.
// Catálogo explícito: falha de arquivo mantém o desenho anterior disponível.
import {drawDyed} from './dye.js';
import {paintFiltered} from './finish-layer.js';
import {bodyHeight,bodyTarget} from './body-scale.js';
export const BUILDING_ART={
 industrial:['barracks','station','center','mill','house','workshop','granary','storehouse','tablethouse','market','farm','city','city-colliery','city-port','quay'],
 nihon:['house','barracks','workshop','granary','storehouse','tablethouse','market','shrine','farm','city','saltpeterHouse','fishery','pasture','quay'],
 coast:['house','center','granary','storehouse','barracks','market','workshop','tablethouse','shrine','farm','city'],
 banco:['farm','center','house','granary','city','barracks','storehouse','market','mosque','tablethouse','workshop','shrine','quay'],
 feitoria:['city','farm','center','house','granary','storehouse','barracks','market','workshop','tablethouse','shrine']
};
export const UNIT_ART={victorian:['idle','walk','work-axe','work-hoe','work-mallet','work-pick','work-sickle','work-harvest','carry-wood','carry-food','carry-clay','attack','reaction'],nihon:['idle','walk','work-axe','work-hoe','work-mallet','work-pick','work-sickle','work-harvest','carry-wood','carry-food','carry-clay','attack','reaction','spearman-walk','spearman-attack','spearman-reaction']};
for(const region of ['coast','feitoria'])UNIT_ART[region]=[...UNIT_ART.victorian,...UNIT_ART.nihon.filter(a=>a.startsWith('spearman-'))];
UNIT_ART.banco=[...UNIT_ART.victorian];
const sheets=new Map(),pending=new Map();let revision=0,activeKey=null,allowed=null,activeLoad=Promise.resolve([]);
export const paintedRevision=()=>revision;
export const paintedInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{cells:s.cells,cols:s.cols,rows:s.rows,width:s.img.width,height:s.img.height}]));

// A célula nominal pode cortar uma ponta ou incluir um fragmento da linha vizinha.
// Segue o componente principal do personagem numa pequena margem de leitura.
export function unitBounds(data,width,height,cell){
 const px=Math.round(cell.sw*.09),py=Math.round(cell.sh*.09),sx=Math.max(0,cell.sx-px),sy=Math.max(0,cell.sy-py);
 const sw=Math.min(width,cell.sx+cell.sw+px)-sx,sh=Math.min(height,cell.sy+cell.sh+py)-sy;
 const seen=new Uint8Array(sw*sh),queue=new Int32Array(sw*sh);let best=null;
 for(let seed=0;seed<seen.length;seed++){
  if(seen[seed])continue;seen[seed]=1;
  const yy=Math.floor(seed/sw),xx=seed%sw;if(data[((sy+yy)*width+sx+xx)*4+3]<80)continue;
  let head=0,tail=1,l=xx,r=xx,t=yy,b=yy;queue[0]=seed;
  while(head<tail){const n=queue[head++],y=Math.floor(n/sw),x=n%sw;l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=sw||Y>=sh)continue;const i=Y*sw+X;if(seen[i])continue;seen[i]=1;if(data[((sy+Y)*width+sx+X)*4+3]>=80)queue[tail++]=i;}
  }
  if(!best||tail>best.area)best={l,r,t,b,area:tail};
 }
 if(!best)return cell;
 return {...cell,sx,sy,sw,sh,l:Math.max(0,best.l-1),r:Math.min(sw-1,best.r+1),t:Math.max(0,best.t-1),b:Math.min(sh-1,best.b+1)};
}

function load(id,cols,rows){
 if(pending.has(id))return pending.get(id);
 const promise=new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending.delete(id);resolve(false);});img.onload=()=>{
   if(allowed&&!allowed.has(id)){pending.delete(id);resolve(false);return;}
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const data=x.getImageData(0,0,c.width,c.height).data,cells=[];
   for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    const sx=Math.round(col*c.width/cols),sy=Math.round(row*c.height/rows),sw=Math.round((col+1)*c.width/cols)-sx,sh=Math.round((row+1)*c.height/rows)-sy;
    let l=sw,t=sh,r=-1,b=-1,red=0;
    for(let y=0;y<sh;y++)for(let xx=0;xx<sw;xx++){const i=((sy+y)*c.width+sx+xx)*4;if(data[i+3]>40){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);if(data[i]>200&&data[i+1]<40&&data[i+2]<40)red++;}}
    const cell={sx,sy,sw,sh,l,t,r,b,red};cells.push(rows===8?unitBounds(data,c.width,c.height,cell):cell);
   }
   if(cells.some(c=>c.r<c.l)){c.width=c.height=1;resolve(false);return;}
   if(rows===8)for(const cell of cells)cell.support=measureSupport(data,c.width,cell);
   if(rows===2)for(const cell of cells){
    // Anchor on the lower foundation, not roof/scaffolding width.
    let sumX=0,count=0;
    for(let y=Math.floor(cell.b-(cell.b-cell.t)*.18);y<=cell.b;y++)for(let xx=cell.l;xx<=cell.r;xx++)if(data[((cell.sy+y)*c.width+cell.sx+xx)*4+3]>140){sumX+=xx;count++;}
    const center=(cell.l+cell.r+1)/2;
    cell.anchorX=count?Math.max(center-cell.sw*.035,Math.min(center+cell.sw*.035,sumX/count)):center;
    cell.coverage=new Uint8Array(64*64);
    for(let y=0;y<64;y++)for(let xx=0;xx<64;xx++){
     const px=cell.sx+cell.l+Math.floor((xx+.5)*(cell.r-cell.l+1)/64),py=cell.sy+cell.t+Math.floor((y+.5)*(cell.b-cell.t+1)/64);
     cell.coverage[y*64+xx]=data[(py*c.width+px)*4+3]>140?1:0;
    }
   }
   // The raised arms of the Mali work cycle must not shrink the whole body.
   // Its first column is the reference stance (or the neutral bent work stance).
   const standing=cells.filter((_,i)=>(!id.endsWith('reaction')&&!id.startsWith('banco-'))||i%4===0);
   const action=id.slice(id.indexOf('-')+1).replace('spearman-','');
   const body=rows===8?Math.max(...standing.map(cell=>bodyHeight(data,c.width,cell))):0;
   const unitScale=body?bodyTarget(action)/body:0;
   sheets.set(id,{img,cells,cols,rows,unitScale});revision++;c.width=c.height=1;resolve(true);
  };img.src=new URL('../../art/painted/'+id+'.png',import.meta.url).href;
 });pending.set(id,promise);return promise;
}
const preloads=new Map();
export function loadPaintedArt(arch){
 if(arch===undefined){activeKey=null;allowed=null;}
 if(preloads.has(arch))return preloads.get(arch);
 const jobs=[];
 for(const a of arch?[arch]:Object.keys(BUILDING_ART))for(const type of BUILDING_ART[a]||[])jobs.push(load(a+'-'+type,3,2));
 const faction=arch==='industrial'?'victorian':['nihon','coast','feitoria','banco'].includes(arch)?arch:null;
 for(const f of faction?[faction]:arch?[]:Object.keys(UNIT_ART))for(const action of UNIT_ART[f])jobs.push(load(f+'-'+action,4,8));
 const job=Promise.all(jobs);preloads.set(arch,job);return job;
}

// extra: folhas de construção avulsas de outra arquitetura (capítulo 8: o arrozal 'nihon-farm'; core/appearance.js).
export function setPaintedArchitectures(arches,extra=[]){
 const names=[...new Set(arches.filter(a=>BUILDING_ART[a]))].sort(),key=names.join(':')+(extra.length?'+'+extra.join(':'):'');
 if(key===activeKey)return activeLoad;
 activeKey=key;allowed=new Set(extra);
 for(const arch of names){
  for(const type of BUILDING_ART[arch])allowed.add(arch+'-'+type);
  const faction=arch==='industrial'?'victorian':['nihon','coast','feitoria','banco'].includes(arch)?arch:null;
  if(faction)for(const action of UNIT_ART[faction])allowed.add(faction+'-'+action);
 }
 for(const id of sheets.keys())if(!allowed.has(id)){sheets.delete(id);revision++;}
 for(const id of pending.keys())if(!allowed.has(id))pending.delete(id);
 preloads.clear();thumbnails.clear();
 return activeLoad=Promise.all([...names.map(loadPaintedArt),...extra.map(id=>load(id,3,2))]);
}

export const paintedStage=o=>!o.complete?(o.progress<.3?0:o.progress<.7?1:2):3+Math.min(2,Math.max(0,o.dmg||0));
// Cidades mineiras e portuárias preservam a identidade econômica do mapa.
export function paintedBuildingId(type,o={}){
 const arch=o.arch;
 const variant=type==='city'&&arch==='industrial'?(o.cityKind==='port'||o.cityVariant>=20?'-port':o.cityKind==='colliery'||o.cityVariant>=10?'-colliery':''):'';
 return arch+'-'+type+variant;
}
export function paintedBuildingReady(type,arch,o={}){return sheets.has(paintedBuildingId(type,{...o,arch}));}
export function paintedBuildingCovers(type,size,o,x,y){
 const m=paintedBuildingMetrics(type,size,o);if(!m)return null;
 const {c,k,foot}=m,w=(c.r-c.l+1)*k,h=(c.b-c.t+1)*k;
 const u=(x-(c.l-(c.anchorX??(c.l+c.r+1)/2))*k)/w,v=(y-foot+h)/h;
 if(u<0||u>=1||v<0||v>=1)return false;
 return !!c.coverage?.[Math.floor(v*64)*64+Math.floor(u*64)];
}
export function paintedBuildingMetrics(type,size,o){
 const s=sheets.get(paintedBuildingId(type,o));if(!s)return null;
 const state=paintedStage(o.razed?{...o,complete:true,dmg:2}:o);
 const c=s.cells[state],foot=size*16*.94;
 const width=size*64*.94,maxHeight=size*16+(({center:40,house:18,granary:11,storehouse:18,tablethouse:22,barracks:16,market:14,workshop:15,shrine:13}[type]||16)+42)+foot-5;
 const k=buildingScale(type)*Math.min(width/Math.max(...s.cells.map(a=>a.r-a.l+1)),maxHeight/Math.max(...s.cells.map(a=>a.b-a.t+1)));
 return {s,c,k,foot,top:(c.b-c.t+1)*k-foot,state};
}
export function paintPaintedBuilding(ctx,b,o){
 const m=paintedBuildingMetrics(b.type,b.size,{...o,cityKind:b.city?.kind||o.cityKind});if(!m)return false;const {s,c,k,foot}=m;
 if(!['farm','pasture','fishery','quay'].includes(b.type)){
  paintFoundation(ctx,b.size,foot);
  if(o.complete&&!o.ruin&&b.type!=='farm')paintEntranceWear(ctx,b.size,foot,o.arch,b.type);
 }
 const draw=(x,cell)=>drawDyed(x,s.img,cell.sx+cell.l,cell.sy+cell.t,cell.r-cell.l+1,cell.b-cell.t+1,(cell.l-(cell.anchorX??(cell.l+cell.r+1)/2))*k,foot-(cell.b-cell.t+1)*k,(cell.r-cell.l+1)*k,(cell.b-cell.t+1)*k,o.arch==='nihon'&&b.type!=='farm'?o.dye||null:null,'blue');
 if(b.type==='farm'&&o.complete&&!o.salt&&!o.dmg){
  // Tons estáveis das plantações (v71), com o filtro numa tela do tamanho da pintura (finish-layer.js).
  const tone=o.farmTone||0,filter='brightness('+[1,.96,1.03][tone]+') saturate('+[1,.94,1.04][tone]+')',left=(c.l-(c.anchorX??(c.l+c.r+1)/2))*k,top=foot-(c.b-c.t+1)*k;
  if(!paintFiltered(ctx,filter,{x0:left-2,y0:top-2,x1:left+(c.r-c.l+1)*k+2,y1:foot+2},x=>draw(x,c))){ctx.save();ctx.filter=(ctx.filter==='none'?'':ctx.filter+' ')+filter;draw(ctx,c);ctx.restore();}
  return true;
 }
 ctx.save();
 if(b.type==='farm'&&o.complete&&o.salt>0){
  // A salinização continua legível, com transição gradual entre as pinturas.
  const level=Math.max(o.dmg||0,Math.min(2,o.salt*2)),lo=Math.floor(level),mix=level-lo;
  draw(ctx,s.cells[3+lo]);if(mix){ctx.save();ctx.globalAlpha*=mix;draw(ctx,s.cells[4+lo]);ctx.restore();}
 }else draw(ctx,c);
 ctx.restore();return true;
}
// Pontos relativos à pintura, não às antigas fachadas geométricas.
export function paintedAnchors(type,size,arch,dmg=0,cityKind){
 if(['farm','pasture','fishery'].includes(type))return paintedBuildingReady(type,arch)?{}:null;
 const m=paintedBuildingMetrics(type,size,{arch,complete:true,dmg,cityKind});if(!m)return null;
 const w=(m.c.r-m.c.l+1)*m.k,h=(m.c.b-m.c.t+1)*m.k;
 const point=(x,y)=>({x:(m.c.l-(m.c.anchorX??(m.c.l+m.c.r+1)/2))*m.k+x*w,y:m.foot-(1-y)*h});
 const a={flag:{x:-w*.36,y:m.foot-3,h:13},fire:[point(.3,.7),point(.65,.65),point(.5,.4)]};
 if(arch==='industrial'&&type==='mill'&&!dmg)a.soot=[{...point(.25,.03),k:1.3}];
 if(arch==='industrial'&&type==='city'&&cityKind==='colliery'&&!dmg)a.soot=[{...point(.34,.08),k:1.2}];
 return a;
}
export function paintedUnitCell(type,o){
 const region=o.arch||o.faction;const f=region==='industrial'||o.faction==='victorian'?'victorian':['nihon','coast','feitoria','banco'].includes(region)?region:null;if(!f)return null;
 const prefix=type==='worker'?'':type==='spearman'?'spearman-':null;if(prefix===null)return null;
 const required=UNIT_ART[f].filter(a=>prefix?a.startsWith(prefix):!a.startsWith('spearman-'));if(!required.length||!required.every(a=>sheets.has(f+'-'+a)))return null;
 const carry=['coal','iron','salt','saltpeter'].includes(o.carry)?'clay':o.carry;
 let action=o.anim==='die'||o.anim==='hurt'?'reaction':o.anim==='attack'?'attack':o.anim==='work'?'work-'+(o.tool||'hoe'):carry?'carry-'+carry:type==='worker'&&(o.anim==='idle'||o.anim==='look')?'idle':'walk';
 const id=f+'-'+prefix+action,s=sheets.get(id);if(!s)return null;
 const frame=Math.max(0,o.frame|0),contactEarly=f==='victorian'&&o.anim==='work'&&['hoe','pick','mallet'].includes(o.tool),col=o.anim==='die'?[1,1,2,2,3,3][Math.min(5,frame)]:o.anim==='hurt'?0:o.anim==='walk'?Math.floor(frame%12/3):o.anim==='idle'||o.anim==='look'?(type==='worker'?frame%4:1):contactEarly?[0,0,0,1,2,3][Math.min(5,frame)]:Math.min(3,Math.floor(frame*4/6));
 return {id,s,index:((o.dir|0)&7)*4+col};
}
export const paintedUnitReady=(type,o)=>!!paintedUnitCell(type,o);
export function paintedUnitMarkerY(type,o){const v=paintedUnitCell(type,o);if(!v)return -41;const c=v.s.cells[v.index];return Math.min(-20,((c.support?.top??c.t)-c.b)*v.s.unitScale-5);}
export function paintPaintedUnit(ctx,type,o){
 const cell=paintedUnitCell(type,o);if(!cell)return false;const {s,index}=cell,c=s.cells[index];
 const k=s.unitScale;
 const bottom=o.anim==='die'?s.cells[index-index%4].b:c.b;
 paintSpriteSupport(ctx,c,k,-(c.r-c.l+1)*k/2,(c.t-bottom)*k,o.anim==='die');
 const dye=o.dye?{h:o.dye.h,s:o.dye.s,v:o.dye.v}:null;
 const w=c.r-c.l+1,h=c.b-c.t+1;
 drawDyed(ctx,s.img,c.sx+c.l,c.sy+c.t,w,h,-w*k/2,(c.t-bottom)*k,w*k,h*k,dye,'blue');return true;
}
const thumbnails=new Map();
export function paintedThumbnail(type,arch,size=2){
 if(!paintedBuildingReady(type,arch))return null;const id=arch+':'+type;if(thumbnails.has(id))return thumbnails.get(id);
 const c=document.createElement('canvas');c.width=c.height=288;const x=c.getContext('2d');x.translate(144,200);const k=240/(size*64);x.scale(k,k);paintPaintedBuilding(x,{type,size},{arch,complete:true,dmg:0});const url=c.toDataURL();thumbnails.set(id,url);return url;
}



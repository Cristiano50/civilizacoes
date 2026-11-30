import {demandSheets} from './art-demand.js';
import {retryArt} from './art-retry.js';
import {personScale,vehicleScale} from './proportions.js';
import {vehicleCondition,crewOffset,poseMarkerY} from './modern-continuity.js';
import {paintVehicleContact,paintFootContact} from './contact-shadow.js';
import {drawDyed} from './dye.js';
import {marker,shadow} from './paint.js';
import {unitBounds} from './painted-art.js';
import {paintFoundation} from './foundation.js';
import {atlasRows,atlasColumns,actionCell} from './modern-cycle.js';

// Recortes e escala calculados uma vez. O estado visual nunca altera a simulação.
export const MODERN_LAYOUT={rifleman:[6,8,39],machineGun:[6,8,39],cannon:[4,8,76],armoredCar:[4,8,94],truck:[4,8,103],oilWell:[2,2,62],embassy:[3,2,116]};
for(const type of ['rifleman','machineGun'])for(const action of ['walk','reaction'])MODERN_LAYOUT[type+'-'+action]=[4,8,39];
export const NEW_LAYOUT={'rifleman-attack':[4,8,39],'rifleman-reload':[4,7,39],'rifleman-reload-nw':[4,1,39],'machineGun-attack':[4,8,28],'machineGun-reload':[4,8,28]};
Object.assign(NEW_LAYOUT,{'armoredCar-drive':[4,8,94],'truck-drive':[4,8,103],'cannon-crew':[8,8,36]});
for(const arch of ['industrial','nihon','coast','banco','feitoria'])NEW_LAYOUT['embassy-'+arch]=[3,2,116];
Object.assign(NEW_LAYOUT,{'truck-condition':[4,8,103],'armoredCar-condition':[4,8,94],'machineGun-deploy':[4,8,39],'cannon-crew-walk':[8,8,36]});
Object.assign(MODERN_LAYOUT,NEW_LAYOUT);
const sheets=demandSheets(MODERN_LAYOUT,ids=>loadModernSheets(ids)),requests=new Map(),groups=new Map();let revision=0;
export const modernReady=type=>sheets.has(type);
export const modernRevision=()=>revision;
export const modernInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{width:s.img.width,height:s.img.height,cells:s.cells,scale:s.scale,bands:s.bands,cornerAlpha:s.cornerAlpha}]));
export function loadModernArt(era=7,arches=null){
 const level=era>=7?7:era>=6?6:1;const group=level+':'+(arches?[...new Set(arches)].sort().join(','):'all');if(groups.has(group))return groups.get(group);
 const promise=loadModernSheets(Object.keys(MODERN_LAYOUT).filter(id=>id.startsWith('embassy-')?(!arches||arches.includes(id.slice(8))):level===7||id==='embassy'||level===6&&(id.startsWith('rifleman')||id.startsWith('cannon'))));groups.set(group,promise);return promise;
}
// Rodada 53: as folhas uma a uma, cada uma pedida uma vez (src/render/era-art.js escolhe só as que a partida pode mostrar).
export function loadModernSheets(ids){
 return Promise.all(ids.filter(id=>MODERN_LAYOUT[id]).map(id=>{
 if(requests.has(id))return requests.get(id);
 const [cols,rows,target]=MODERN_LAYOUT[id];
 const job=new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,img.width,img.height).data,cells=[];
  const bands=NEW_LAYOUT[id]?atlasRows(data,img.width,img.height,rows):null;
  const columns=Array.from({length:rows},(_,row)=>atlasColumns(data,img.width,bands?bands[row]:Math.round(row*img.height/rows),bands?bands[row+1]:Math.round((row+1)*img.height/rows),cols));
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
   const sx=columns[row][col],sy=bands?bands[row]:Math.round(row*img.height/rows),sw=columns[row][col+1]-sx,sh=(bands?bands[row+1]:Math.round((row+1)*img.height/rows))-sy;
   let l=sw,t=sh,r=-1,b=-1;
   for(let y=0;y<sh;y++)for(let x=0;x<sw;x++)if(data[((sy+y)*img.width+sx+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
   let feetX=0,feetN=0;for(let y=Math.max(t,b-Math.ceil((b-t)*.08));y<=b;y++)for(let x=l;x<=r;x++)if(data[((sy+y)*img.width+sx+x)*4+3]>100){feetX+=x;feetN++;}
   const cell={sx,sy,sw,sh,l,t,r,b,footX:feetN?feetX/feetN:(l+r)/2};
   // Nas quedas, ignora fragmentos pequenos de uma pose vizinha na margem da célula.
   cells.push(id.endsWith('-reaction')?unitBounds(data,img.width,img.height,cell):cell);
  }
  if(cells.some(c=>c.r<c.l)){resolve(false);return;}
  const infantry=id.startsWith('rifleman')||id.startsWith('machineGun'),reference=infantry?cells.filter((_,i)=>i%cols===0):id.startsWith('embassy')?[cells[3]]:cells.filter((_,i)=>i%cols===0);
  const extent=Math.max(...reference.map(c=>infantry||id.startsWith('cannon-crew')?c.b-c.t+1:c.r-c.l+1));
  const cornerAlpha=[3,(img.width-1)*4+3,((img.height-1)*img.width)*4+3,(img.width*img.height-1)*4+3].map(i=>data[i]);
  sheets.set(id,{img,cells,cols,scale:target/extent,bands,cornerAlpha});revision++;canvas.width=canvas.height=1;resolve(true);
 };img.src=new URL('../../art/modern/'+id+'.png',import.meta.url).href;
 });requests.set(id,job);return job;
 }));
}

export function modernCell(type,o={}){
 const dir=((o.dir|0)%8+8)%8,fr=Math.max(0,o.frame|0);
 if(type==='oilWell')return Math.min(3,Math.max(0,Math.floor((1-(o.frac??1))*4)));
 if(type==='embassy')return o.ruin?5:!o.complete?(o.progress<.3?0:o.progress<.7?1:2):o.dmg?4:3;
 if(type==='rifleman'||type==='machineGun')return dir*6+(o.anim==='die'?5:o.anim==='reload'?4:o.anim==='attack'||o.anim==='melee'?3:o.anim==='walk'?1+Math.floor(fr%12/3)%2:0);
 return dir*4+(o.dying||o.destroyed?3:o.dmg?2:type==='truck'?(o.load?1:0):type==='cannon'?(o.recoil>0?1:0):(o.frame|0)%2);
}

export function paintCannonCrew(ctx,o,behind){
 const walk=o.moving?sheets.get('cannon-crew-walk'):null,s=walk||sheets.get('cannon-crew');if(!s||o.dying||o.destroyed)return;
 const dir=(o.dir||0)&7;
 const frame=walk?(o.walkFrame||0)&3:o.recoil>0?2:o.servicing?1+(o.serviceFrame===3?2:0):0;
 for(let j=0;j<2;j++){
  const {x:px,y:py}=crewOffset(dir,j,o.servicing&&!o.recoil,!!o.moving);
  if(behind!==(py<=0))continue;
  const c=s.cells[dir*8+frame*2+j],w=c.r-c.l+1,h=c.b-c.t+1,k=s.scale*personScale('rifleman');
  ctx.save();ctx.translate(px,py);paintFootContact(ctx);
  drawDyed(ctx,s.img,c.sx+c.l,c.sy+c.t,w,h,-w*k/2,-h*k,w*k,h*k,o.dye||null,'blue');ctx.restore();
 }
}
export function paintModern(ctx,type,o={}){
 const action=o.anim==='walk'?'walk':o.anim==='hurt'||o.anim==='die'?'reaction':null;
 const shot=type==='machineGun'&&o.anim==='deploy'?{id:'machineGun-deploy',index:((o.dir||0)&7)*4+Math.max(0,Math.min(3,o.frame|0))}:actionCell(type,type==='machineGun'&&o.anim==='ready'?{...o,anim:'attack',frame:0}:o),shotSheet=shot?sheets.get(shot.id):null;
 const actionSheet=shotSheet||(action?sheets.get(type+'-'+action):null);
 const condition=['truck','armoredCar'].includes(type)?vehicleCondition(o):0;
 const damaged=condition?sheets.get(type+'-condition'):null;
 const drive=['truck','armoredCar'].includes(type)&&!condition?sheets.get(type+'-drive'):null;
 const regional=type==='embassy'?sheets.get('embassy-'+o.arch):null;
 const s=actionSheet||damaged||drive||regional||sheets.get(type);if(!s)return false;
 const infantry=type==='rifleman'||type==='machineGun',vehicle=['cannon','truck','armoredCar'].includes(type);
 const col=action==='walk'?Math.floor((o.frame||0)%12/3):o.anim==='hurt'?0:[1,1,2,2,3,3][Math.min(5,o.frame||0)];
 const index=damaged?((o.dir||0)&7)*4+condition:drive?((o.dir||0)&7)*4+(o.moving?(o.frame|0)&3:0):shotSheet?shot.index:actionSheet?((o.dir||0)&7)*4+col:modernCell(type,o),cell=s.cells[index];
 let k=s.scale;
 const intact=damaged?sheets.get(type+'-drive'):null,reference=damaged?s.cells[((o.dir||0)&7)*4]:null;
 if(intact&&reference){const ref=intact.cells[((o.dir||0)&7)*4];k=(ref.r-ref.l+1)*intact.scale/(reference.r-reference.l+1);}
 k*=vehicleScale(type);
 const conditionAnchor=reference?reference.sx+(reference.l+reference.r)/2:0;
 const left=c=>reference?(c.sx+c.l-condition*s.img.width/4-conditionAnchor)*k:infantry&&action!=='reaction'&&o.anim!=='die'?(c.l-c.footX)*k:-(c.r-c.l+1)*k/2;
 const top=c=>reference?(c.sy+c.t-reference.sy-reference.b-1)*k:-(c.b-c.t+1)*k;
 const draw=(c,alpha=1,dy=0)=>{ctx.save();ctx.globalAlpha*=alpha;const w=c.r-c.l+1,h=c.b-c.t+1;
  drawDyed(ctx,s.img,c.sx+c.l,c.sy+c.t,w,h,left(c),top(c)+dy,w*k,h*k,o.dye||null,'blue');ctx.restore();};
 ctx.save();
 if(type==='embassy')paintFoundation(ctx,2,30);
 if(vehicle&&!o.dying&&!o.destroyed)paintVehicleContact(ctx,type,o.dir,(cell.r-cell.l+1)*k);
 if(infantry&&o.anim!=='die')paintFootContact(ctx);
 const hurt=o.hurt||o.anim==='hurt';if(hurt)ctx.translate(-Math.cos((o.dir||0)*Math.PI/4)*1.4,0);
 if(type==='cannon'&&o.recoil)ctx.translate(-Math.cos((o.dir||0)*Math.PI/4)*o.recoil*.65,-Math.sin((o.dir||0)*Math.PI/4)*o.recoil*.32);
 if(infantry&&o.anim==='die'&&!actionSheet){
  const t=Math.min(1,(o.frame||0)/3),stand=s.cells[index-index%6];
  if(t<1){ctx.save();ctx.rotate(t*.22);draw(stand,1-t,t*3);ctx.restore();}draw(cell,t,2);
 }else draw(cell,1,type==='embassy'?30:vehicle&&(o.frame|0)%2?-.35:0);
 if((infantry||vehicle)&&o.anim!=='die'&&!o.destroyed&&!o.dying&&!o.noMarker)marker(ctx,0,poseMarkerY(type,o,cell.b-cell.t+1,k),o.shape,o.color,o.compact?2.2:3.2);
 if(type==='truck'&&o.load&&!o.destroyed&&!o.dying){
  ctx.fillStyle='rgba(38,32,23,.8)';ctx.beginPath();ctx.roundRect(-9,4,18,6,3);ctx.fill();
  ctx.fillStyle=o.color||'#d1bd8f';for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(-5+i*5,7,1.3,0,Math.PI*2);ctx.fill();}
 }
 ctx.restore();return true;
}

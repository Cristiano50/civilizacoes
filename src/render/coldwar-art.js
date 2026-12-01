import {demandSheets} from './art-demand.js';
import {retryArt} from './art-retry.js';
import {atlasRows,atlasColumns} from './modern-cycle.js';
import {drawDyed} from './dye.js';
import {marker,shadow} from './paint.js';

// Original painted assets. Source columns are registered to screen headings E..NE.
// Presentation only: no game state, visibility, attack timing or resource mutation.
export const COLDWAR_ART={battleTank:[8,6,86], 'battleTank-parts':[8,4,68], atgm:[8,8,43], 'atgm-reload':[8,4,31], samBattery:[8,6,78],missileLauncher:[8,8,88],jetFighter:[8,6,74],attackHelicopter:[8,6,96],transportHelicopter:[8,6,100],frigate:[8,6,112],submarine:[8,6,88],launchSite:[4,2,190],nuclearPlant:[4,2,190],uraniumMine:[3,2,65],satellite:[1,1,72]};
const sheets=demandSheets(COLDWAR_ART,ids=>loadColdwarArt(ids)),pending=new Map(),requests=new Map();let revision=0;
COLDWAR_ART['samBattery-parts']=[8,6,70];
COLDWAR_ART['missileLauncher-damage']=[8,7,88];
COLDWAR_ART.rocket=[1,1,122];
COLDWAR_ART.comsat=[1,1,72];
COLDWAR_ART['settlement-space']=[4,6,128];
COLDWAR_ART['settlement-space-services']=[4,6,128];
COLDWAR_ART.moonRocket=[1,1,122];
COLDWAR_ART.moonRocketIcon=[1,1,72];
COLDWAR_ART['atgm-transition']=[8,7,43];
COLDWAR_ART['submarine-submerged']=[8,6,88];
COLDWAR_ART['missileLauncher-se']=[4,4,73];
COLDWAR_ART['frigate-e']=[2,3,112];
COLDWAR_ART['industrial-ground']=[2,2,220];
COLDWAR_ART['samBattery-damage-parts']=[8,4,62];
COLDWAR_ART['launchSite-damage']=[2,1,190];
COLDWAR_ART['rotor-painted']=[1,1,66];
COLDWAR_ART['tread-painted']=[1,1,40];
for(const type of ['quay','workshop','storehouse'])COLDWAR_ART['settlement-'+type]=[3,6,128];
const sourceNames={'frigate-e':'frigate-e-volume','atgm-transition':'atgm-continuity',attackHelicopter:'attackHelicopter-body',transportHelicopter:'transportHelicopter-body'};
function columnCuts(p,w,top,bottom,count){
 const runs=[];let start=-1,last=-1;
 for(let x=0;x<w;x++){let n=0;for(let y=top;y<bottom;y++)if(p[(y*w+x)*4+3]>100)n++;
  if(n>2){if(start<0)start=x;last=x;}else if(start>=0&&x-last>5){if(last-start>8)runs.push([start,last]);start=-1;}
 }
 if(start>=0&&last-start>8)runs.push([start,last]);
 return runs.length===count?[0,...runs.slice(1).map((r,i)=>Math.round((runs[i][1]+r[0])/2)),w]:atlasColumns(p,w,top,bottom,count);
}
export const coldwarArtRevision=()=>revision;
// Register the main connected silhouette without including fragments from adjacent rows.
function settlementBounds(p,width,l,t,r,b){
 const w=r-l+1,h=b-t+1,seen=new Uint8Array(w*h),queue=new Int32Array(w*h);let best=null;
 for(let i=0;i<w*h;i++){if(seen[i]||p[((t+Math.floor(i/w))*width+l+i%w)*4+3]<=100)continue;
  let head=0,tail=1,minX=w,minY=h,maxX=0,maxY=0;queue[0]=i;seen[i]=1;
  while(head<tail){const n=queue[head++],x=n%w,y=Math.floor(n/w);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   for(const [xx,yy] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){if(xx<0||yy<0||xx>=w||yy>=h)continue;const k=yy*w+xx;if(!seen[k]&&p[((t+yy)*width+l+xx)*4+3]>100){seen[k]=1;queue[tail++]=k;}}
  }if(!best||tail>best.count)best={count:tail,l:l+minX,r:l+maxX,t:t+minY,b:t+maxY};
 }return best;
}
// Rodada 51: nas duas folhas do campus (capítulos 7 e 8) as linhas se sobrepõem na altura e a faixa de 1/6 cortava a base
// dos prédios (de 17 a 42 px da folha na linha das obras prontas). A célula vira uma imagem própria: o retângulo de antes
// (l,t,r,b), mais o contorno do próprio prédio além dele (2 px de folga), sem os pedaços das linhas vizinhas.
// Contorno de alfa > 100 (quatro vizinhos) a partir do índice i, dentro de [X0,X1]×[Y0,Y1] da coluna que começa em x0.
function fillContour(p,width,w,x0,mark,i,X0,X1,Y0,Y1,stack){
 let n=0,top=0,L=X1,R=X0,T=Y1,B=Y0;stack[top++]=i;mark[i]=1;
 while(top){const k=stack[--top],xx=k%w+x0,yy=(k-k%w)/w;n++;if(xx<L)L=xx;if(xx>R)R=xx;if(yy<T)T=yy;if(yy>B)B=yy;
  if(xx>X0&&!mark[k-1]&&p[(yy*width+xx-1)*4+3]>100){mark[k-1]=1;stack[top++]=k-1;}
  if(xx<X1&&!mark[k+1]&&p[(yy*width+xx+1)*4+3]>100){mark[k+1]=1;stack[top++]=k+1;}
  if(yy>Y0&&!mark[k-w]&&p[((yy-1)*width+xx)*4+3]>100){mark[k-w]=1;stack[top++]=k-w;}
  if(yy<Y1&&!mark[k+w]&&p[((yy+1)*width+xx)*4+3]>100){mark[k+w]=1;stack[top++]=k+w;}}
 return {n,L,R,T,B};
}
function isolateCell(p,width,height,l,t,r,b,x0,x1){
 const w=x1-x0,N=w*height,seen=new Uint8Array(N),stack=new Int32Array(N);let best=null;
 for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){const i=y*w+x-x0;if(seen[i]||p[(y*width+x)*4+3]<=100)continue;const f=fillContour(p,width,w,x0,seen,i,l,r,t,b,stack);if(!best||f.n>best.n)best={n:f.n,seed:i};}
 if(!best)return null;
 const own=new Uint8Array(N);let {L,R,T,B}=fillContour(p,width,w,x0,own,best.seed,x0,x1-1,0,height-1,stack);
 const pad=2;L=Math.max(x0,Math.min(L,l)-pad);R=Math.min(x1-1,Math.max(R,r)+pad);T=Math.max(0,Math.min(T,t)-pad);B=Math.min(height-1,Math.max(B,b)+pad);
 const cw=R-L+1,ch=B-T+1,near=new Uint8Array(cw*ch),wide=new Uint8Array(cw*ch);
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)if(own[(y+T)*w+x+L-x0])for(let d=-pad;d<=pad;d++){const X=x+d;if(X>=0&&X<cw)wide[y*cw+X]=1;}
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)if(wide[y*cw+x])for(let d=-pad;d<=pad;d++){const Y=y+d;if(Y>=0&&Y<ch)near[Y*cw+x]=1;}
 const canvas=document.createElement('canvas');canvas.width=cw;canvas.height=ch;const g=canvas.getContext('2d'),out=g.createImageData(cw,ch),mask=new Uint8Array(64*64);
 for(let y=0;y<ch;y++)for(let x=0;x<cw;x++){const Y=y+T,X=x+L;if(!(near[y*cw+x]||(Y>=t&&Y<=b&&X>=l&&X<=r)))continue;const s=(Y*width+X)*4,d=(y*cw+x)*4;out.data[d]=p[s];out.data[d+1]=p[s+1];out.data[d+2]=p[s+2];out.data[d+3]=p[s+3];}
 g.putImageData(out,0,0);
 for(let yy=0;yy<64;yy++)for(let xx=0;xx<64;xx++)mask[yy*64+xx]=out.data[((Math.min(ch-1,Math.floor((yy+.5)*ch/64)))*cw+Math.min(cw-1,Math.floor((xx+.5)*cw/64)))*4+3]>80?1:0;
 const cell={x:0,y:0,w:cw,h:ch};Object.defineProperty(cell,'img',{value:canvas});Object.defineProperty(cell,'mask',{value:mask});return cell;
}
export const coldwarArtReady=id=>sheets.has(id);
export const coldwarArtInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{width:s.img.width,height:s.img.height,scale:s.scale,cells:s.cells}]));
export function loadColdwarArt(ids=Object.keys(COLDWAR_ART)){
 if(ids.includes('moonRocket')&&!ids.includes('moonRocketIcon'))ids=[...ids,'moonRocketIcon'];
 const requestKey=ids.join(',');if(requests.has(requestKey))return requests.get(requestKey);
 const batch=Promise.all(ids.map(id=>{
 if(pending.has(id))return pending.get(id);
 const [cols,rows,target]=COLDWAR_ART[id];
 const promise=new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{try{
   const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
   const p=x.getImageData(0,0,c.width,c.height).data;
   const registered=id==='missileLauncher-se'?[0,258,551,805,1086].map(v=>Math.round(v*c.height/1086)):id==='settlement-workshop'?[0,158,333,519,706,898,1024].map(v=>Math.round(v*c.height/1024)):id==='settlement-storehouse'?[0,216,450,694,925,1165,1376].map(v=>Math.round(v*c.height/1376)):null;
   const bands=registered||atlasRows(p,c.width,c.height,rows)||Array.from({length:rows+1},(_,i)=>Math.round(i*c.height/rows)),cells=[];
   for(let row=0;row<rows;row++){
    // Foam connects adjacent submarine cells; use registered hull gutters, not foam runs.
    const cuts=id.startsWith('submarine')?[0,258,452,558,724,948,1130,1250,1448].map(v=>Math.round(v*c.width/1448)):columnCuts(p,c.width,bands[row],bands[row+1],cols);
    for(let col=0;col<cols;col++){
     let l=cuts[col+1],r=-1,t=bands[row+1],b=-1;
     for(let yy=bands[row];yy<bands[row+1];yy++)for(let xx=cuts[col];xx<cuts[col+1];xx++)if(p[(yy*c.width+xx)*4+3]>100){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,yy);b=Math.max(b,yy);}
     if(r<l||b<t)return resolve(false);
     if(id.startsWith('settlement-')){const main=settlementBounds(p,c.width,l,t,r,b);if(main)({l,r,t,b}=main);}
     if(id.startsWith('settlement-space')){const own=isolateCell(p,c.width,c.height,l,t,r,b,cuts[col],cuts[col+1]);if(own){cells.push(own);continue;}}
     const cell={x:l,y:t,w:r-l+1,h:b-t+1};
     if(id.startsWith('settlement-')){const mask=new Uint8Array(64*64);for(let yy=0;yy<64;yy++)for(let xx=0;xx<64;xx++)mask[yy*64+xx]=p[((t+Math.min(cell.h-1,Math.floor((yy+.5)*cell.h/64)))*c.width+l+Math.min(cell.w-1,Math.floor((xx+.5)*cell.w/64)))*4+3]>80?1:0;Object.defineProperty(cell,'mask',{value:mask});}
     cells.push(cell);
    }
   }
   const refs=id==='launchSite'||id==='nuclearPlant'?cells.slice(2,4):cells.slice(0,cols);
   const extent=Math.max(...refs.map(v=>id.startsWith('atgm')||['rocket','moonRocket'].includes(id)?v.h:v.w));
   sheets.set(id,{img,cells,scale:target/extent,cols,heli:id==='attackHelicopter'||id==='transportHelicopter'});revision++;c.width=c.height=1;resolve(true);
  }catch{resolve(false);}};img.src=new URL(['attackHelicopter','transportHelicopter'].includes(id)?'../../art/painted/v63/'+id+'.png':'../../art/coldwar/'+(sourceNames[id]||id)+'.png',import.meta.url).href;
 });pending.set(id,promise);return promise;}));requests.set(requestKey,batch);return batch;
}
const air=new Set(['jetFighter','attackHelicopter','transportHelicopter']);
const ships=new Set(['frigate','submarine']);
export function coldwarCell(type,o={}){
 const d=(o.dir||0)&7,f=Math.max(0,o.frame|0),hurt=(o.integrity??1)<.7||o.dmg>0;
 if(type==='launchSite'||type==='nuclearPlant')return o.ruin?7:o.complete===false?((o.progress??0)<.4?0:1):o.noRocket?(o.dmg?6:3):o.dmg>=2?5:o.dmg?4:2;
 if(type==='uraniumMine')return ((o.frac??1)<.35?3:0)+(Math.abs(o.variant|0)%3);
 if(['satellite','rocket','comsat','moonRocket'].includes(type))return 0;
 let row=0;
 if(type==='atgm')row=o.anim==='die'?(f<2?6:7):o.anim==='hurt'||o.hurt?6:o.anim==='reload'?5:o.anim==='attack'?(f<2?3:4):o.anim==='ready'?3:o.anim==='walk'?1+(f&1):0;
 else if(type==='missileLauncher')row=o.dying?7:o.missile===false?(hurt?6:5):Math.min(4,Math.max(0,o.erect|0));
 else if(type==='samBattery')row=o.dying?5:hurt?4:o.loaded===false?3:o.raised||o.fire?2:o.moving?1:0;
 else if(air.has(type))row=o.dying?5:o.falling?4:hurt?3:o.moving?2:f&1;
 else if(ships.has(type))row=o.dying?5:o.dmg>=2?4:o.dmg?3:type==='submarine'&&!o.surface?2:o.fire?2:o.wake?1:0;
 else row=o.dying?5:hurt?4:o.fire?3:o.moving?1+(f&1):0;
 return row*8+d;
}
// Repainted directional companions preserve lighting and asymmetric equipment.
const flipped={};
function drawCell(ctx,s,c,k,dx,dy,o,flip=false){ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';if(s.heli)ctx.filter='contrast(1.05) saturate(.96)';if(flip)ctx.scale(-1,1);drawDyed(ctx,c.img||s.img,c.x,c.y,c.w,c.h,flip?-dx-c.w*k:dx,dy,c.w*k,c.h*k,o.dye,'blue');ctx.restore();}
function paintTank(ctx,o){
 const s=sheets.get('battleTank-parts');if(!s||o.dying)return false;
 const d=(o.dir||0)&7,a=(o.aim??d)&7,hurt=(o.integrity??1)<.7,row=hurt?1:0,h=s.cells[row*8+d],t=s.cells[(row+2)*8+a],k=s.scale;
 // Bearing centres measured on the original 1774x887 sheet; no open roof hole.
 const hull=[[116,113],[340,112],[553,101],[774,105],[1001,112],[1220,105],[1445,99],[1660,100]];
 const turret=[[91,567],[329,562],[556,562],[791,566],[1027,568],[1226,568],[1443,562],[1660,569]];
 const sx=s.img.width/1774,sy=s.img.height/887,off=row*222,hw=h.w*k,hh=h.h*k;
 const px=-hw/2+(hull[d][0]*sx-h.x)*k,py=3-hh+((hull[d][1]+off)*sy-h.y)*k;
 shadow(ctx,0,2,26,8,.16);drawCell(ctx,s,h,k,-hw/2,3-hh,o);paintTreads(ctx,o,hw,hh);
 const th=a*Math.PI/4,recoil=o.fire?1.25:0;
 drawCell(ctx,s,t,k,px-(turret[a][0]*sx-t.x)*k-Math.cos(th)*recoil,py-((turret[a][1]+off)*sy-t.y)*k-Math.sin(th)*recoil*.5,o);
 if(!o.noMarker)marker(ctx,0,-hh-10,o.shape||'square',o.color||'#406e91',o.compact?1.8:2.2);
 return true;
}
export function paintColdwarSprite(ctx,type,o={}){
 if(type==='battleTank'||type==='samBattery'){
  ctx.save();if(o.moving)ctx.translate(0,((o.frame||0)&1)?-.35:.35);
  const ok=type==='battleTank'?paintTank(ctx,o):paintSamParts(ctx,o);ctx.restore();if(ok)return true;
 }
 const choice=coldwarFrame(type,o),s=sheets.get(choice.id);if(!s)return false;
 const c=s.cells[choice.index];if(!c)return false;
 const k=s.scale,w=c.w*k,h=c.h*k,isAir=air.has(type)&&!o.dying,isShip=ships.has(type),building=type==='launchSite'||type==='nuclearPlant';
 const y=building?44:type==='uraniumMine'?9:isShip?8:type==='satellite'?h/2:isAir?h/2:3;
 const dead=o.dying||o.ruin||o.anim==='die';
 ctx.save();
 if(building)paintIndustrialGround(ctx,type,o);
 if(!isAir&&!isShip&&!building&&type!=='satellite')shadow(ctx,0,2,type==='atgm'?9:25,type==='atgm'?3:7,.16);
 if(isShip&&o.wake&&!dead){const th=((o.dir||0)&7)*Math.PI/4;ctx.save();ctx.scale(1,.5);ctx.rotate(th);ctx.strokeStyle='rgba(224,240,238,.32)';ctx.lineWidth=1.3;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(-25,side*4);ctx.quadraticCurveTo(-40,side*9,-53,side*13);ctx.stroke();}ctx.restore();}
 if(type==='uraniumMine'){
  const v=Math.abs(o.variant|0)%3,empty=s.cells[3+v],full=s.cells[v],frac=Math.max(0,Math.min(1,o.frac??1));
  drawCell(ctx,s,empty,k,-empty.w*k/2,y-empty.h*k,o);
  ctx.save();ctx.globalAlpha*=frac;drawCell(ctx,s,full,k,-full.w*k/2,y-full.h*k,o);ctx.restore();
 }else drawCell(ctx,s,c,k,-w/2,y-h,o,flipped[type]?.has((o.dir||0)&7));
 if(isAir&&type!=='jetFighter')paintMainRotor(ctx,type,o,s,c,k,y);
 if(type==='launchSite'&&!dead&&o.complete!==false&&!o.noRocket)paintColdwarRocket(ctx,{x:8,y:-2});
 if(!dead&&!o.noMarker&&!o.hideMarker&&type!=='satellite'&&type!=='uraniumMine')marker(ctx,0,building?36:y-h-4,o.shape||'square',o.color||'#406e91',o.compact?1.8:2.2);
 ctx.restore();return true;
}

export function paintColdwarRocket(ctx,p){
 const s=sheets.get('rocket');if(!s)return false;const c=s.cells[0],k=s.scale;
 drawCell(ctx,s,c,k,p.x-c.w*k/2,p.y-c.h*k,{});return true;
}

function paintSamParts(ctx,o){
 const s=sheets.get('samBattery-parts');if(!s||o.dying)return false;
 const d=(o.dir||0)&7,a=(o.aim??d)&7,hurt=(o.integrity??1)<.7,h=s.cells[(hurt?8:0)+d];
 const row=o.loaded===false?(hurt?5:4):o.raised||o.fire?3:2;
 const ds=o.loaded!==false&&hurt?sheets.get('samBattery-damage-parts'):null;
 const damageRow=((o.integrity??1)<.35?2:0)+(o.raised||o.fire?1:0),ts=ds||s,t=ts.cells[(ds?damageRow:row)*8+a],k=s.scale;
 const tk=ds?k*Math.max(...s.cells.slice(16,24).map(c=>c.w))/Math.max(...ds.cells.slice(0,8).map(c=>c.w)):k;
 // Hull bearing centres are registered to the 1536x1024 original.
 const hx=[105,288,478,674,868,1056,1246,1442],hy=[84,76,75,76,83,75,74,76];
 const px=-h.w*k/2+(hx[d]*s.img.width/1536-h.x)*k,py=3-h.h*k+((hy[d]+(hurt?194:0))*s.img.height/1024-h.y)*k;
 const anchors=[.32,.39,.5,.6,.68,.6,.5,.39];
 shadow(ctx,0,2,25,7,.16);drawCell(ctx,s,h,k,-h.w*k/2,3-h.h*k,o);paintTreads(ctx,o,h.w*k,h.h*k);
 drawCell(ctx,ts,t,tk,px-t.w*tk*anchors[a],py-t.h*tk+3,o);
 if(!o.noMarker)marker(ctx,0,py-t.h*tk-4,o.shape||'square',o.color||'#406e91',o.compact?1.8:2.2);
 return true;
}

// High-DPI UI reuses the same registered frames; panel-only satellite never enters map.
const thumbs=new Map();
export function paintedColdwarThumbnail(type,color,shape,dye){
 if(!sheets.has(type))return null;
 const key=[revision,type,color,shape,JSON.stringify(dye||null)].join(':');if(thumbs.has(key))return thumbs.get(key);
 if(type==='moonRocket'&&sheets.has('moonRocketIcon')){const c=document.createElement('canvas');c.width=c.height=288;c.getContext('2d').drawImage(sheets.get('moonRocketIcon').img,19,19,250,250);const url=c.toDataURL();thumbs.set(key,url);return url;}
 const o={dir:1,aim:1,complete:true,integrity:1,frac:1,surface:true,noMarker:true,hideMarker:true,color,shape,dye:dye||colorDye(color)};
 if(!['battleTank','samBattery','attackHelicopter','transportHelicopter','launchSite','nuclearPlant'].includes(type)){
  const choice=coldwarFrame(type,o),s=sheets.get(choice.id),original=s.cells[choice.index],c=type==='moonRocket'?{...original,h:original.h*.42}:original,k=Math.min(250/c.w,250/c.h),portrait=document.createElement('canvas');portrait.width=portrait.height=288;
  drawCell(portrait.getContext('2d'),s,c,k,(288-c.w*k)/2,(288-c.h*k)/2,o);const url=portrait.toDataURL();thumbs.set(key,url);return url;
 }
 const temp=document.createElement('canvas');temp.width=temp.height=1200;const tx=temp.getContext('2d',{willReadFrequently:true});tx.translate(600,600);tx.scale(4,4);paintColdwarSprite(tx,type,o);
 const canvas=fitPortrait(temp);temp.width=temp.height=1;const url=canvas.toDataURL();thumbs.set(key,url);return url;
}
function fitPortrait(temp){
 const x=temp.getContext('2d',{willReadFrequently:true}),p=x.getImageData(0,0,temp.width,temp.height).data;let l=temp.width,t=temp.height,r=-1,b=-1;
 for(let y=0;y<temp.height;y++)for(let xx=0;xx<temp.width;xx++)if(p[(y*temp.width+xx)*4+3]>16){l=Math.min(l,xx);r=Math.max(r,xx);t=Math.min(t,y);b=Math.max(b,y);}
 const c=document.createElement('canvas');c.width=c.height=288;if(r<l)return c;const w=r-l+1,h=b-t+1,k=Math.min(250/w,250/h);c.getContext('2d').drawImage(temp,l,t,w,h,(288-w*k)/2,(288-h*k)/2,w*k,h*k);return c;
}
function colorDye(color){
 if(!/^#[0-9a-f]{6}$/i.test(color||''))return null;
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;
 let h=d===0?0:max===rgb[0]?((rgb[1]-rgb[2])/d)%6:max===rgb[1]?(rgb[2]-rgb[0])/d+2:(rgb[0]-rgb[1])/d+4;
 return {h:(h*60+360)%360,s:max?d/max:0,v:max};
}

// One resolver shared by map, previews and thumbnails; eight headings stay explicit.
export function coldwarFrame(type,o={}){
 const d=(o.dir||0)&7,f=Math.max(0,o.frame|0),hurt=(o.integrity??1)<.7||o.dmg>0;
 if(type==='atgm'){
  if(o.anim==='deploy')return {id:'atgm-transition',index:([0,1,2,2][Math.min(3,f)])*8+d};
  if(o.anim==='rise')return {id:'atgm-transition',index:([2,3,1,0][Math.min(3,f)])*8+d};
  if(o.anim==='die')return {id:'atgm-transition',index:(f===0?4:f===1?5:6)*8+d};
  if(o.anim==='reload')return {id:'atgm-reload',index:Math.min(3,f)*8+d};
 }
 if(type==='missileLauncher'&&d===1)return {id:'missileLauncher-se',index:(o.dying?7:o.missile===false?5:Math.min(4,Math.max(0,o.erect|0)))+(hurt?8:0)};
 if(type==='missileLauncher'&&hurt&&!o.dying)return {id:'missileLauncher-damage',index:(o.missile===false?6:Math.min(4,Math.max(0,o.erect|0)))*8+d};
 if(type==='frigate'&&d===0)return {id:'frigate-e',index:Math.floor(coldwarCell(type,o)/8)};
 if(type==='submarine'&&!o.surface&&(o.dmg||o.dying))return {id:'submarine-submerged',index:o.dying?32+d:coldwarCell(type,o)};
 if(type==='launchSite'&&o.complete!==false&&!o.ruin)return o.dmg?{id:'launchSite-damage',index:o.dmg>=2?1:0}:{id:type,index:3};
 return {id:type,index:coldwarCell(type,o)};
}

function paintMainRotor(ctx,type,o,s,c,k,y){
 // Masts registered on the rotorless originals; never attached to screen centre.
 const attack=type==='attackHelicopter',d=(o.dir||0)&7,row=Math.floor(coldwarCell(type,o)/8);
 if(row>=5)return;
 const xs=attack?[120,314,489,668,855,1059,1250,1441]:[110,294,464,635,819,1010,1174,1361];
 const ys=attack?[70,237,404,568,735]:[75,252,434,614,786];
 const px=-c.w*k/2+(xs[d]*s.img.width/(attack?1536:1448)-c.x)*k;
 const py=y-c.h*k+(ys[row]*s.img.height/(attack?1024:1086)-c.y)*k;
 const phase=((o.frame||0)&3)*Math.PI/8+(o.falling?.15:0),radius=attack?30:33;
 const rotor=sheets.get('rotor-painted');if(!rotor)return;
 const rc=rotor.cells[0],diam=radius*2;
 ctx.save();ctx.translate(px,py);ctx.scale(1,.46);ctx.rotate(phase);ctx.globalAlpha*=o.falling?.8:.52;
 ctx.drawImage(rotor.img,rc.x,rc.y,rc.w,rc.h,-radius,-radius,diam,diam);ctx.restore();

}

function paintTreads(ctx,o,w,h){
 const s=sheets.get('tread-painted');if(!s)return;
 const th=((o.dir||0)&7)*Math.PI/4,fx=Math.cos(th),fy=Math.sin(th)*.5,sx=-Math.sin(th),sy=Math.cos(th)*.5;
 const length=Math.min(38,w*.62),width=Math.min(23,w*.35),phase=o.moving?((o.frame||0)&3)/4:0,c=s.cells[0];
 // Project the painted belt onto the lower visible track; preserve wheels and hull.
 for(const side of [-1,1]){if(side*sy<-.05)continue;
  ctx.save();ctx.translate(sx*width*side/2,1-h*.18+sy*width*side/2);
  ctx.transform(fx,fy,sx,sy||.08,0,0);ctx.beginPath();ctx.rect(-length/2,-1.4,length,2.8);ctx.clip();ctx.globalAlpha*=.6;
  const shift=phase*length/24;
  for(const offset of [-length,0,length])ctx.drawImage(s.img,c.x,c.y,c.w,c.h,-length/2+shift+offset,-1.4,length,2.8);
  ctx.restore();
 }
}
function paintIndustrialGround(ctx,type,o){
 const s=sheets.get('industrial-ground');if(!s)return;
 const c=s.cells[o.ruin?3:o.complete===false?2:type==='launchSite'?0:1],k=220/c.w;
 ctx.save();ctx.globalAlpha*=.85;drawCell(ctx,s,c,k,-110,56-c.h*k,{});ctx.restore();
}

export const SETTLEMENT_TYPES=['quay','workshop','storehouse'];
export const loadSettlementArt=()=>loadColdwarArt([...SETTLEMENT_TYPES.map(t=>'settlement-'+t),'settlement-space','settlement-space-services']);
export const SPACE_BUILDINGS={center:0,house:1,workshop:2,storehouse:3,barracks:0,market:1,embassy:2,tablethouse:3,granary:3};
export const spaceSheet=type=>['barracks','market','embassy','tablethouse'].includes(type)?'settlement-space-services':'settlement-space';
export const settlementColumn=arch=>arch==='nihon'?2:['industrial','feitoria'].includes(arch)?1:0;
// Capítulo 8 (rodada 51): o mesmo campus; o celeiro vira o depósito baixo da folha de serviços (o quartel não existe no
// capítulo), para não repetir o galpão do armazém ao lado.
export const CHIP_BUILDINGS={granary:['settlement-space-services',0]};
export const campusCell=(type,o={})=>o.chipSettlement&&CHIP_BUILDINGS[type]||(SPACE_BUILDINGS[type]!=null?[spaceSheet(type),SPACE_BUILDINGS[type]]:null);
// Os vidros, as portas e as chapas azuis tomam o matiz do dono com o claro e o escuro da pintura (dye.js, base 'blue').
export const campusDye=o=>{if(!o.chipSettlement)return null;const d=o.dye||colorDye(o.color);return d?{h:d.h,s:.35,v:.4}:null;};
export function settlementMetrics(type,size,o={}){
 const cell=o.spaceSettlement?campusCell(type,o):null,space=!!cell&&sheets.has(cell[0]);
 const s=space?sheets.get(cell[0]):!cell&&o.modernSettlement&&sheets.get('settlement-'+type);if(!s)return null;
 const cols=space?4:3,col=space?cell[1]:settlementColumn(o.arch),row=o.ruin?5:o.complete===false?(o.progress<.45?0:1):o.dmg>=2?4:o.dmg?3:2,c=s.cells[row*cols+col],refs=s.cells.filter((_,i)=>i%cols===col);
 const foot=size*16*.94,maxH=size*32+({storehouse:18,workshop:15,quay:16}[type]||16)+35;
 const k=Math.min(size*64*.94/Math.max(...refs.map(c=>c.w)),maxH/Math.max(...refs.map(c=>c.h)));
 return {s,c,k,foot,top:c.h*k-foot,row,col};
}
export function paintSettlement(ctx,b,o){
 const m=settlementMetrics(b.type,b.size,o);if(!m)return false;const {s,c,k,foot}=m;
 drawCell(ctx,s,c,k,-c.w*k/2,foot-c.h*k,{...o,dye:o.spaceSettlement&&campusCell(b.type,o)?campusDye(o):o.dye||colorDye(o.color)});
 if(!o.ruin&&!o.hideMarker)marker(ctx,0,foot-3,o.shape||'square',o.color||'#406e91',2.2);
 return true;
}
export function settlementAnchors(type,size,o){
 const m=settlementMetrics(type,size,{...o,complete:true});if(!m)return null;
 return {fire:[{x:-size*9,y:-m.top*.35},{x:size*9,y:-m.top*.5},{x:0,y:-m.top*.7}]};
}
export function settlementCovers(type,size,o,x,y){
 const m=settlementMetrics(type,size,o);if(!m)return null;
 const u=(x+m.c.w*m.k/2)/(m.c.w*m.k),v=(y+m.top)/(m.c.h*m.k);
 if(u<0||u>=1||v<0||v>=1)return false;
 return !!m.c.mask?.[Math.floor(v*64)*64+Math.floor(u*64)];
}
export function settlementThumbnail(type,arch,color,shape,dye,spaceSettlement=false,chipSettlement=false){
 const campus=spaceSettlement&&campusCell(type,{chipSettlement});
 if(campus?!sheets.has(campus[0]):!sheets.has('settlement-'+type))return null;const key=['settlement',spaceSettlement,chipSettlement,revision,type,arch,color,shape,JSON.stringify(dye)].join(':');if(thumbs.has(key))return thumbs.get(key);
 const c=document.createElement('canvas');c.width=c.height=800;const x=c.getContext('2d');x.translate(400,400);x.scale(4,4);paintSettlement(x,{type,size:2},{modernSettlement:true,spaceSettlement,chipSettlement,arch,complete:true,hideMarker:true,color,shape,dye});
 const url=fitPortrait(c).toDataURL();c.width=c.height=1;thumbs.set(key,url);return url;
}

import {demandSheets} from './art-demand.js';
import {retryArt} from './art-retry.js';
import {atlasRows,atlasColumns} from './modern-cycle.js';
import {drawDyed} from './dye.js';
import {marker,shadow} from './paint.js';

// Painted originals: columns are screen E, SE, S, SW, W, NW, N, NE.
// All animation state is presentation-only. Missing files keep the native fallback.
export const AVIATION_ART={'mediumTank-parts':[4,76],'bazooka-cycle':[6,43],'rocketLauncher-damage':[2,78],mediumTank:[6,76],aaGun:[6,62],rocketLauncher:[6,78],bazooka:[8,43],monoplane:[6,53],heavyBomber:[6,100],transportPlane:[6,84],carrier:[6,146],radar:[6,142]};
const sheets=demandSheets(AVIATION_ART,ids=>loadAviationArt(ids)),jobs=new Map();let pending=null,revision=0;
export const aviationRevision=()=>revision;
export const aviationReady=id=>sheets.has(id);
export const aviationInfo=()=>Object.fromEntries([...sheets].map(([id,s])=>[id,{width:s.img.width,height:s.img.height,scale:s.scale,cells:s.cells}]));
// Rodada 53: ids escolhe as folhas (src/render/era-art.js, só as que a partida pode mostrar); sem ids, todas, como antes.
export function loadAviationArt(ids){
 if(!ids&&pending)return pending;
 const batch=Promise.all((ids||Object.keys(AVIATION_ART)).filter(id=>AVIATION_ART[id]).map(id=>jobs.get(id)||jobs.set(id,new Promise(resolve=>{const [rows,target]=AVIATION_ART[id];
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{try{
   const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
   const pixels=ctx.getImageData(0,0,img.width,img.height).data;
   const bands=atlasRows(pixels,img.width,img.height,rows)||Array.from({length:rows+1},(_,i)=>Math.round(i*img.height/rows)),cells=[];
   for(let row=0;row<rows;row++){
    const cuts=atlasColumns(pixels,img.width,bands[row],bands[row+1],8);
    for(let col=0;col<8;col++){
     let l=cuts[col+1],r=-1,t=bands[row+1],b=-1;
     for(let y=bands[row];y<bands[row+1];y++)for(let x=cuts[col];x<cuts[col+1];x++)if(pixels[(y*img.width+x)*4+3]>100){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
     if(r<l||b<t)return resolve(false);
     cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
    }
   }
   const refs=cells.slice(id==='radar'?16:0,id==='radar'?24:8),extent=Math.max(...refs.map(c=>id.startsWith('bazooka')?c.h:c.w));
   sheets.set(id,{img,cells,scale:target/extent});revision++;canvas.width=canvas.height=1;resolve(true);
  }catch{resolve(false);}};img.src=new URL(id==='radar'?'../../art/painted/v63/radar.png':'../../art/aviation/'+id+'.png',import.meta.url).href;
 })).get(id)));if(!ids)pending=batch;return batch;
}
export function aviationRow(type,o={}){
 if(type==='radar')return o.ruin?5:!o.complete?((o.progress??0)<.4?0:1):o.dmg>=2?4:o.dmg?3:2;
 if(type==='bazooka')return o.anim==='die'?((o.frame||0)<2?6:7):o.anim==='hurt'||o.hurt?6:o.anim==='reload'?5:o.anim==='attack'?((o.frame||0)<2?3:4):o.anim==='ready'?3:o.anim==='walk'?1+((o.frame||0)%2):0;
 if(o.dying||o.destroyed||o.falling)return 5;
 if(type==='carrier')return o.dmg>=2?4:o.dmg?3:o.planes===3?2:o.wake?1:0;
 if(type==='rocketLauncher'&&o.loaded===false)return 4;
 if((o.integrity??1)<.5||o.dmg>=2)return 4;
 if(o.fire||o.deploying)return 3;
 if(['monoplane','heavyBomber','transportPlane'].includes(type))return o.banking?2:((o.frame||0)&1);
 return o.moving?1+((o.frame||0)&1):0;
}
export function paintAviationSprite(ctx,type,o={}){
 if(type==='mediumTank'&&!o.dying&&!o.destroyed&&o.aim!=null&&(o.aim&7)!==((o.dir||0)&7)&&sheets.has('mediumTank-parts')){
  const s=sheets.get('mediumTank-parts'),d=(o.dir||0)&7,a=o.aim&7,hurt=(o.integrity??1)<.5,hull=s.cells[(hurt?8:0)+d],turret=s.cells[(hurt?24:16)+a],k=s.scale,tk=k*.85,th=a*Math.PI/4,dh=d*Math.PI/4;
  const hw=hull.w*k,hh=hull.h*k,tw=turret.w*tk,tt=turret.h*tk,recoil=o.fire?1.2:0;
  ctx.save();shadow(ctx,0,2,24,7,.17);
  drawDyed(ctx,s.img,hull.x,hull.y,hull.w,hull.h,-hw/2,3-hh,hw,hh,o.dye,'blue');
  // Bearing anchors registered against mediumTank-parts.png (1774 x 887).
  const hullAnchors=[[126,116],[343,119],[563,111],[765,118],[987,116],[1214,104],[1444,102],[1661,105]],turretAnchors=[[79,608],[326,613],[558,601],[786,605],[1041,612],[1278,610],[1445,610],[1638,602]];
  const [hx,hy]=hullAnchors[d],[tx,ty]=turretAnchors[a],offset=hurt?222:0;
  const px=-hw/2+(hx-hull.x)*k-Math.cos(th)*recoil,py=3-hh+(hy+offset-hull.y)*k-Math.sin(th)*recoil*.5;
  drawDyed(ctx,s.img,turret.x,turret.y,turret.w,turret.h,px-(tx-turret.x)*tk,py-(ty+offset-turret.y)*tk,tw,tt,o.dye,'blue');
  if(!o.noMarker)marker(ctx,0,-hh-8,o.shape||'square',o.color||'#406e91',2.3);
  ctx.restore();return true;
 }

 const extra=type==='rocketLauncher'&&(o.integrity??1)<.5&&!o.dying&&!o.destroyed;
 const cycle=type==='bazooka'&&['reload','die'].includes(o.anim);
 const s=sheets.get(cycle?'bazooka-cycle':extra?'rocketLauncher-damage':type);if(!s)return false;
 const row=cycle?(o.anim==='reload'?Math.max(0,Math.min(3,o.frame|0)):(o.frame||0)<2?4:5):extra?(o.loaded===false?1:0):aviationRow(type,o),dir=(type==='radar'?(o.radarFrame||0):o.dir||0)&7,c=s.cells[row*8+dir],k=s.scale;
 const air=['monoplane','heavyBomber','transportPlane'].includes(type),ground=!air,dead=type==='bazooka'?o.anim==='die':row===5;
 const y=type==='radar'?35:type==='carrier'?14:ground?3:0,w=c.w*k,h=c.h*k;
 ctx.save();
 if(ground&&type!=='radar'&&type!=='carrier')shadow(ctx,0,2,type==='bazooka'?9:24,type==='bazooka'?3:7,.17);
 ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 if(type==='radar')ctx.filter='contrast(1.06) saturate(.94)';
 drawDyed(ctx,s.img,c.x,c.y,c.w,c.h,-w/2,y-(ground?h:h/2),w,h,o.dye,'blue');ctx.restore();
 if(type==='carrier'&&!dead&&o.planes>0&&(o.planes!==3||o.dmg)){
  const count=Math.min(6,o.planes|0),th=dir*Math.PI/4;
  for(let i=0;i<count;i++){const f=-22+Math.floor(i/2)*10,r=i%2?4:-4;ctx.save();ctx.translate(Math.cos(th)*f-Math.sin(th)*r,(Math.sin(th)*f+Math.cos(th)*r)*.5-18);ctx.scale(.13,.13);paintAviationSprite(ctx,'monoplane',{dir,noMarker:true,dye:o.dye});ctx.restore();}
 }
 if(!dead&&!o.noMarker&&!o.hideMarker)marker(ctx,0,type==='radar'?33:y-(ground?h:h/2)-4,o.shape||'square',o.color||'#406e91',o.compact?1.8:2.3);
 ctx.restore();return true;
}

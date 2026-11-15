// Apresentação somente: os ticks, dano, munição e cadência permanecem na simulação.
export function modernCombatPose(age,release,cooldown){
 if(!Number.isFinite(age)||age<0||age>=cooldown)return null;
 if(age<release)return {anim:'attack',frame:Math.min(1,Math.floor(age/Math.max(.01,release)*2))};
 if(age<release+2)return {anim:'attack',frame:2+Math.min(1,Math.floor(age-release))};
 return {anim:'reload',frame:Math.min(3,Math.floor((age-release-2)/Math.max(.01,cooldown-release-2)*4))};
}

// Localiza as oito faixas reais: algumas folhas têm margem externa maior que as internas.
export function atlasRows(data,width,height,expected){
 const runs=[];let start=-1,last=-1;
 for(let y=0;y<height;y++){
  let count=0;for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>100)count++;
  if(count>Math.max(4,width*.006)){if(start<0)start=y;last=y;}
  else if(start>=0&&y-last>3){if(last-start>8)runs.push([start,last]);start=-1;}
 }
 if(start>=0&&last-start>8)runs.push([start,last]);
 if(runs.length!==expected)return null;
 return [0,...runs.slice(1).map((r,i)=>Math.floor((runs[i][1]+r[0])/2)),height];
}

export function actionCell(type,o){
 const dir=((o.dir|0)%8+8)%8,frame=Math.max(0,Math.min(3,o.frame|0));
 if(!['rifleman','machineGun'].includes(type)||!['attack','reload'].includes(o.anim))return null;
 if(type==='rifleman'&&o.anim==='reload')return dir===5?{id:'rifleman-reload-nw',index:frame}:{id:'rifleman-reload',index:(dir>5?dir-1:dir)*4+frame};
 return {id:type+'-'+o.anim,index:dir*4+frame};
}

// Search the empty gutter rather than splitting a hand or tripod at a nominal grid edge.
export function atlasColumns(data,width,top,bottom,count){
 const cuts=Array.from({length:count+1},(_,i)=>Math.round(i*width/count));
 for(let i=1;i<count;i++){
  const mid=cuts[i],radius=Math.floor(width/count*.24);let start=-1,best=-1,length=0;
  for(let x=mid-radius;x<=mid+radius;x++){
   let occupied=false;for(let y=top;y<bottom;y++)if(data[(y*width+x)*4+3]>100){occupied=true;break;}
   if(!occupied&&start<0)start=x;
   if((occupied||x===mid+radius)&&start>=0){if(x-start>length){best=start;length=x-start;}start=-1;}
  }
  if(length>3)cuts[i]=best+Math.floor(length/2);
 }
 return cuts;
}

export function vehicleTurn(an,dir,time){
 if(an.visualDir==null)an.visualDir=dir;
 if(an.visualDir!==dir){an.previousVisualDir=an.visualDir;an.visualDir=dir;an.visualTurnAt=time;}
 const mix=Math.max(0,Math.min(1,(time-(an.visualTurnAt??-Infinity))/65));
 return {previous:an.previousVisualDir??dir,mix};
}

// In sprite pixels, registered against the firing pose. Kneeling guns sit lower.
const MUZZLES={
 rifleman:[[27,-29],[18,-22],[6,-19],[-13,-22],[-27,-29],[-23,-33],[-5,-36],[17,-33]],
 machineGun:[[25,-17],[16,-12],[0,-8],[-15,-12],[-25,-17],[-18,-22],[0,-25],[18,-22]]
};
export const modernMuzzle=(type,dir)=>MUZZLES[type]?.[((dir|0)%8+8)%8]||null;

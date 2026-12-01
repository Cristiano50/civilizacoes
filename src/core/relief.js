import {TERRAIN} from './constants.js';

// Reserve a walkable corridor before resources are placed. Rotate the reservation
// with the map so neither side gains a shorter route or fewer starting resources.
export function reserveReliefRoutes(terrain,w,h,starts,reserve,rotations=2){
 const previous=new Int32Array(w*h).fill(-1),queue=new Int32Array(w*h),start=starts[0].y*w+starts[0].x;
 let head=0,tail=1;queue[0]=start;previous[start]=start;
 while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);
  for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+dx,yy=y+dy,j=yy*w+xx;
   if(xx<0||yy<0||xx>=w||yy>=h||previous[j]>=0||terrain[j]===TERRAIN.WATER||terrain[j]===TERRAIN.ROCK)continue;
   previous[j]=i;queue[tail++]=j;
  }
 }
 const mark=(x,y)=>{for(let turn=0;turn<rotations;turn++){
  if(x>=0&&y>=0&&x<w&&y<h)reserve[y*w+x]=1;
  [x,y]=rotations===4?[w-1-y,x]:[w-1-x,h-1-y];
 }};
 for(const s of starts.slice(1)){let i=s.y*w+s.x;if(previous[i]<0)continue;
  while(i!==start){const x=i%w,y=Math.floor(i/w);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)mark(x+dx,y+dy);i=previous[i];}
 }
}

// Passable uplands complement the existing rock ridges and their reserved passes.
// No river, resource, city, road or collision tile is changed. Existing saves retain their hill mask.
export function enrichRelief(map,seed,template={},symmetric=false){
 const {w,h,terrain,starts=[]}=map,cx=(w-1)/2,cy=(h-1)/2;
 const hill=map.hill||new Uint8Array(w*h),count=symmetric?Math.max(2,starts.length):1;
 const protectedSites=[...starts,...(template.cities||[])];
 const phase=(seed%997)/997*Math.PI*2,centres=[];
 const random=n=>{const v=Math.sin(seed*.017+n*127.1)*43758.5453;return v-Math.floor(v);};
 // Several broad, irregular uplands instead of isolated circular bumps.
 for(let ring=0;ring<3;ring++){
  const r=Math.max(3.2,Math.min(8,w*.065));
  const groups=symmetric?Math.max(1,Math.round(6/count)):5;
  for(let j=0;j<groups;j++)for(let side=0;side<count;side++){
   const key=ring*13+j*7,radius=Math.min(w,h)*(.13+random(key+1)*.29);
   const a=phase+random(key+2)*Math.PI*2/count+side*Math.PI*2/count;
   centres.push({x:cx+Math.cos(a)*radius,y:cy+Math.sin(a)*radius,r:r*(.78+random(key+3)*.46),a:a+random(key+4)*.8,stretch:1.35+random(key+5)*1.05});
  }
 }
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
  const i=y*w+x,t=terrain[i];
  if(![TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t)||(map.dist?.[i]??9)<3)continue;
  if(protectedSites.some(p=>Math.hypot(x-p.x,y-p.y)<9))continue;
  for(const p of centres){const dx=x-p.x,dy=y-p.y,u=dx*Math.cos(p.a)+dy*Math.sin(p.a),v=-dx*Math.sin(p.a)+dy*Math.cos(p.a);
   const bend=v+Math.sin(u/(p.r*.8))*(p.r*.22);
   const edge=1+.13*Math.cos(u*.35+v*.18);
   if((u/(p.r*p.stretch))**2+(bend/(p.r*.82))**2<edge){hill[i]=1;break;}
  }
 }
 map.hill=hill;map.passes||=[];
 return map;
}

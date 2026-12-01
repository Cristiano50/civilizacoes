import {TERRAIN} from './constants.js';

// Elevated fighting positions, not cosmetic obstacles. Every accepted group has
// one equivalent platform per player, two open ramps and connected lowland routes.
export function tacticalRelief(map,seed){
 const {w,h,terrain,starts,nodes=[]}=map,N=starts.length,cx=(w-1)/2,cy=(h-1)/2;
 const firm=t=>[TERRAIN.PLAIN,TERRAIN.STEPPE,TERRAIN.DESERT].includes(t);
 const occupied=new Uint8Array(w*h);
 for(const n of nodes)for(let dy=0;dy<(n.size||1);dy++)for(let dx=0;dx<(n.size||1);dx++){
  const x=Math.floor(n.x)+dx,y=Math.floor(n.y)+dy;if(x>=0&&y>=0&&x<w&&y<h)occupied[y*w+x]=1;
 }
 const reach=()=>{const seen=new Uint8Array(w*h),q=new Int32Array(w*h);let head=0,tail=0;
  const i=starts[0].y*w+starts[0].x;q[tail++]=i;seen[i]=1;
  while(head<tail){const i=q[head++],x=i%w,y=Math.floor(i/w);
   for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+dx,yy=y+dy,j=yy*w+xx;
    if(xx<0||yy<0||xx>=w||yy>=h||seen[j]||occupied[j]||terrain[j]===TERRAIN.WATER||terrain[j]===TERRAIN.ROCK)continue;
    seen[j]=1;q[tail++]=j;
   }
  }return seen;
 };
 const baseline=reach(),hill=new Uint8Array(w*h),passes=[],platforms=[];
 const s=starts[0],angle=Math.atan2(s.y-cy,s.x-cx),distance=Math.hypot(s.x-cx,s.y-cy);
 const noise=n=>{const x=Math.sin(seed*.013+n*71.71)*43758.5453;return x-Math.floor(x);};
 // A broad forward mesa and a smaller lateral lookout. Reject the whole group
 // if any player's counterpart conflicts with water, resources or a starting area.
 for(let group=0;group<2;group++)for(let attempt=0;attempt<360;attempt++){
  const radius=Math.max(3,(group===0?5:4)-Math.floor(attempt/120)),rad=distance*(.35+noise(attempt*3+group*701)*.65);
  const a=angle+(noise(attempt*3+1+group*701)-.5)*Math.PI/N*1.5;
  const proposals=[],changed=[];let valid=true;
  for(let side=0;side<N&&valid;side++){
   const theta=a+side*2*Math.PI/N,x=Math.round(cx+Math.cos(theta)*rad),y=Math.round(cy+Math.sin(theta)*rad);
   const dx=Math.cos(theta),dy=Math.sin(theta),cells=[],ramps=[];
   if(!baseline[y*w+x]||starts.some(s=>Math.hypot(x-s.x,y-s.y)<radius+10)||[...platforms,...proposals].some(p=>Math.hypot(x-p.x,y-p.y)<radius+p.radius+4)){valid=false;break;}
   for(let yy=y-radius-2;yy<=y+radius+2&&valid;yy++)for(let xx=x-radius-2;xx<=x+radius+2;xx++){
    const u=(xx-x)*dx+(yy-y)*dy,v=-(xx-x)*dy+(yy-y)*dx;
    const d=Math.pow(Math.pow(Math.abs(u),4)+Math.pow(Math.abs(v),4),.25);
    if(d>radius+1)continue;
    if(xx<2||yy<2||xx>=w-2||yy>=h-2||!firm(terrain[yy*w+xx])){valid=false;break;}
    const i=yy*w+xx,shell=d>=radius-1.2,ramp=Math.abs(v)<=1.6;
    if(shell&&occupied[i]){valid=false;break;}
    cells.push({i,rock:shell&&!ramp,high:!shell||ramp});
   }
   for(const sign of [-1,1])ramps.push({side:side+1,kind:'ramp',x:Math.round(x+dx*radius*sign),y:Math.round(y+dy*radius*sign),hx:x,hy:y,inX:-dx*sign,inY:-dy*sign});
   proposals.push({x,y,radius,side:side+1,group,cells,ramps});
  }
  if(!valid)continue;
  for(const p of proposals)for(const c of p.cells)if(c.rock){changed.push([c.i,terrain[c.i]]);terrain[c.i]=TERRAIN.ROCK;}
  const after=reach();
  for(let i=0;i<baseline.length;i++)if(baseline[i]&&terrain[i]!==TERRAIN.ROCK&&!after[i]){valid=false;break;}
  if(!valid){for(const [i,t]of changed)terrain[i]=t;continue;}
  for(const p of proposals){for(const c of p.cells)if(c.high)hill[c.i]=1;passes.push(...p.ramps);platforms.push({x:p.x,y:p.y,radius:p.radius,side:p.side,group:p.group});}
  break;
 }
 map.hill=hill;map.passes=passes;
 return map;
}

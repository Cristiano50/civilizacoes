import {retryArt} from './art-retry.js';
import {drawDyed} from './dye.js';
const atlases=new Map();
const defs={buildings:[4,3],cavalry:[8,8],transports:[4,8],trees:[2,2],siege:[4,2],'slinger-walk':[4,8],'slinger-attack':[4,8],'slinger-die':[4,8]};
export const MALI_BUILDINGS=['center','house','granary','city','barracks','storehouse','market','mosque','tablethouse','workshop','shrine','quay'];
let loading;
export function loadMaliArt(){return loading||=(Promise.all(Object.entries(defs).map(([name,[cols,rows]])=>new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data,cells=[];
  // O desenho pode ter pequenos deslocamentos de linha. Recorta no espaço vazio,
  // sem alterar o PNG nem pegar pés ou armas da direção vizinha.
  const cuts=Array.from({length:rows+1},(_,i)=>Math.round(i*c.height/rows));
  if(name.startsWith('slinger-'))for(let i=1;i<rows;i++){
   const mid=cuts[i],radius=Math.floor(c.height/rows*.18);let start=-1,bestStart=-1,bestLength=0;
   for(let y=mid-radius;y<=mid+radius;y++){let empty=true;for(let xx=0;xx<c.width;xx++)if(d[(y*c.width+xx)*4+3]>8){empty=false;break;}
    if(empty&&start<0)start=y;if((!empty||y===mid+radius)&&start>=0){const len=y-start;if(len>bestLength){bestStart=start;bestLength=len;}start=-1;}}
   if(bestLength>2)cuts[i]=bestStart+Math.floor(bestLength/2);
  }
  for(let row=0;row<rows;row++){
   const columns=Array.from({length:cols+1},(_,i)=>Math.round(i*c.width/cols));
   if(name.startsWith('slinger-'))for(let i=1;i<cols;i++){
    const mid=columns[i],radius=Math.floor(c.width/cols*.24);let start=-1,bestStart=-1,bestLength=0;
    for(let xx=mid-radius;xx<=mid+radius;xx++){let empty=true;for(let y=cuts[row];y<cuts[row+1];y++)if(d[(y*c.width+xx)*4+3]>8){empty=false;break;}
     if(empty&&start<0)start=xx;if((!empty||xx===mid+radius)&&start>=0){const len=xx-start;if(len>bestLength){bestStart=start;bestLength=len;}start=-1;}}
    if(bestLength>2)columns[i]=bestStart+Math.floor(bestLength/2);
   }
   for(let col=0;col<cols;col++){
   const sx=columns[col],sy=cuts[row],ex=columns[col+1],ey=cuts[row+1];let l=ex,t=ey,r=sx,b=sy;
   for(let yy=sy;yy<ey;yy++)for(let xx=sx;xx<ex;xx++)if(d[(yy*c.width+xx)*4+3]>40){l=Math.min(l,xx);t=Math.min(t,yy);r=Math.max(r,xx);b=Math.max(b,yy);}
   cells.push({x:l,y:t,w:Math.max(1,r-l+1),h:Math.max(1,b-t+1),sx,sy,sw:ex-sx,sh:ey-sy,cx:(col+.5)*c.width/cols});
  }}
  const groups=name==='transports'?[cells.filter((c,i)=>i%4<2),cells.filter((c,i)=>i%4>=2)]:[cells];
  const sizes=groups.map(g=>({w:Math.max(...g.map(c=>c.w)),h:Math.max(...g.map(c=>c.h))}));
  const anchors=Array.from({length:rows},(_,r)=>groups.map(group=>Math.max(...group.filter(cell=>cell.sy===cuts[r]).map(cell=>(cell.y+cell.h-cell.sy)/cell.sh))));
  const bodyHeight=Math.max(...cells.filter((c,i)=>i%cols===0).map(c=>c.h));
  atlases.set(name,{img,cells,cols,rows,sizes,anchors,bodyHeight});c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/mali/'+name+'.png',import.meta.url).href;
}))));}
export function maliArtInfo(){return [...atlases].map(([name,a])=>({name,frames:a.cells.length,cells:a.cells}));}
export function hasMaliAsset(name){return atlases.has(name);}
export function drawMaliAsset(ctx,name,index,width,height,foot=0,dye=null){
 const a=atlases.get(name),c=a?.cells[index];if(!c)return false;
 const k=Math.min(width/c.w,height/c.h);
 drawDyed(ctx,a.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k,dye,'blue');return true;
}
// Escala fixa por família impede que as poses mudem de tamanho.
export function drawMaliPose(ctx,name,row,column,width,height,foot,dye=null){
 const a=atlases.get(name);if(!a)return false;
 const c=a.cells[row*a.cols+column];if(!c)return false;
 const group=a.sizes[name==='transports'&&column>=2?1:0];
 let k=Math.min(width/group.w,height/group.h);
 if(name.startsWith('slinger-'))k=height/a.bodyHeight;
 // Célula inteira: o ponto de apoio não muda com a posição das pernas ou da arma.
 const anchor=a.anchors[row][name==='transports'&&column>=2?1:0];
 drawDyed(ctx,a.img,c.sx,c.sy,c.sw,c.sh,-(c.cx-c.sx)*k,foot-c.sh*k*anchor,c.sw*k,c.sh*k,dye,'blue');return true;
}
export function cavalryColumn(o){
 const f=Math.max(0,o.frame||0);
 return o.hurt&&o.anim!=='die'?5:o.anim==='die'?[5,5,6,6,7,7][Math.min(5,f)]:o.anim==='attack'?(f<3?3:f===3?4:0):o.anim==='walk'||o.anim==='run'?1+Math.floor(f/3)%2:0;
}

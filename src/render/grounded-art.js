import {retryArt} from './art-retry.js';
import {contactShadow} from './detail-art.js';
// Regional painted ground, extraction stages and trees. Original alpha is retained.
const sheets=new Map();let pending,revision=0;
export const groundedRevision=()=>revision;
export const groundedInfo=()=>[...sheets].map(([id,s])=>({id,cells:s.cells,bytes:s.img.width*s.img.height*4}));
export const sceneLight=theme=>theme==='industrial'?{soil:'rgba(58,82,63,.17)',filter:'saturate(.86) brightness(.96)',shadow:'rgba(32,39,32,.18)'}:theme==='nihon'?{soil:'rgba(61,94,65,.10)',filter:'saturate(.92) brightness(.98)',shadow:'rgba(35,39,29,.18)'}:{soil:null,filter:'none',shadow:'rgba(35,34,24,.18)'};
export function loadGroundedArt(){
 return pending ||= Promise.all([['urban-ground',4,2],['extraction',3,4],['regional-trees',6,4]].map(([id,cols,rows])=>new Promise(resolve=>{
  const img=new Image();img.onerror=retryArt(img,()=>resolve(false));img.onload=()=>{
   const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);const data=ctx.getImageData(0,0,img.width,img.height).data,cells=[];
   // Hand-authored gutters reflect the uneven spacing of the painted tree sheet.
   const xs=id==='regional-trees'?[0,300,560,800,1060,1280,1536]:Array.from({length:cols+1},(_,i)=>Math.round(i*img.width/cols));
   const ys=id==='regional-trees'?[0,280,560,850,1024]:Array.from({length:rows+1},(_,i)=>Math.round(i*img.height/rows));
   for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    let l=xs[col+1],r=-1,t=ys[row+1],b=-1;
    for(let y=ys[row];y<ys[row+1];y++)for(let x=xs[col];x<xs[col+1];x++)if(data[(y*img.width+x)*4+3]>80){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
    if(r<l){resolve(false);return;}cells.push({x:l,y:t,w:r-l+1,h:b-t+1});
   }
   sheets.set(id,{img,cells,cols});revision++;canvas.width=canvas.height=1;resolve(true);
  };img.src=new URL(id==='regional-trees'?'../../art/painted/v63/regional-trees.png':'../../art/painted/v42-'+id+'.png',import.meta.url).href;
 })));
}
// Rodada 56: o tom da cena no chão urbano vai uma vez para uma cópia da folha, guardada por folha e por filtro. Pátios,
// calçadas e portas são redesenhados na camada das trilhas a cada movimento da câmera (trails.js), e cada desenho com
// ctx.filter filtrava mais uma camada: no capítulo 5, 223 desenhos filtrados por quadro, de 180 a 340 ms ao rolar o
// mapa. Saturação e brilho são lineares na cor, então copiar da folha já tingida dá o mesmo que tingir cada desenho, a
// menos de arredondamento (até 4 níveis em poucos pixels, o alfa igual). A cópia volta a ser uma imagem: o navegador
// reduz uma imagem e uma tela por caminhos diferentes, e desenhar de uma tela mudava a textura (até 43 níveis e 72 de
// alfa nas calçadas pequenas). Até a imagem ficar pronta, o desenho segue com ctx.filter, como antes. Só o chão urbano:
// árvores e jazidas vão para os sprites guardados dos nós (sprites.js), onde o filtro vale uma vez por sprite. Um filtro
// em outro formato fica com ctx.filter.
const tints=new WeakMap();
function tintedSheet(s,filter){
 let byFilter=tints.get(s);if(!byFilter)tints.set(s,byFilter=new Map());
 let entry=byFilter.get(filter);if(!entry)byFilter.set(filter,entry=makeTint(s,filter));
 return entry.img;
}
function makeTint(s,filter){
 let done;const entry={img:null,ready:new Promise(resolve=>{done=resolve;})};
 const m=/^saturate\(([\d.]+)\) brightness\(([\d.]+)\)$/.exec(filter);
 if(!m||typeof document==='undefined'||typeof URL==='undefined'||typeof URL.createObjectURL!=='function'){done(false);return entry;}
 try{
  const sat=Number(m[1]),bright=Number(m[2]),w=s.img.width,h=s.img.height;
  const work=document.createElement('canvas');work.width=w;work.height=h;
  const x=work.getContext('2d',{willReadFrequently:true});x.drawImage(s.img,0,0);
  const pixels=x.getImageData(0,0,w,h),d=pixels.data;
  // A matriz de saturate() das Filter Effects, já com o brightness(); o alfa fica como está.
  const r0=(.213+.787*sat)*bright,r1=(.715-.715*sat)*bright,r2=(.072-.072*sat)*bright;
  const g0=(.213-.213*sat)*bright,g1=(.715+.285*sat)*bright,g2=(.072-.072*sat)*bright;
  const b0=(.213-.213*sat)*bright,b1=(.715-.715*sat)*bright,b2=(.072+.928*sat)*bright;
  for(let i=0;i<d.length;i+=4){
   if(!d[i+3])continue;const r=d[i],g=d[i+1],b=d[i+2];
   d[i]=r0*r+r1*g+r2*b;d[i+1]=g0*r+g1*g+g2*b;d[i+2]=b0*r+b1*g+b2*b;
  }
  x.putImageData(pixels,0,0);
  work.toBlob(blob=>{
   work.width=work.height=1;if(!blob){done(false);return;}
   const img=new Image(),url=URL.createObjectURL(blob);img.src=url;
   img.decode().then(()=>{entry.img=img;done(true);},()=>done(false)).finally(()=>URL.revokeObjectURL(url));
  },'image/png');
 }catch(e){done(false);}
 return entry;
}
// A cópia tingida do chão urbano no tom da cena: começa se ainda não existe e responde true quando está pronta, ou false
// quando não há cópia (o desenho segue com ctx.filter). Para os testes e para quem quiser esperar por ela.
export function groundedTintReady(theme=''){
 return loadGroundedArt().then(()=>{
  const s=sheets.get('urban-ground'),filter=sceneLight(theme).filter;
  if(!s||filter==='none')return false;
  tintedSheet(s,filter);return tints.get(s).get(filter).ready;
 });
}
export function paintGrounded(ctx,id,index,width,height,foot=3,theme='',reference=index){
 const s=sheets.get(id);if(!s)return false;const c=s.cells[index],ref=s.cells[reference];if(!c||!ref)return false;
 const column=s.cells.filter((_,i)=>i%s.cols===index%s.cols);
 // One scale across depletion stages: a stump must not grow to a full tree's height.
 const k=id==='urban-ground'?Math.min(width/c.w,height/c.h):Math.min(width/Math.max(...column.map(c=>c.w)),height/Math.max(...column.map(c=>c.h)));
 const filter=sceneLight(theme).filter,tint=id==='urban-ground'&&filter!=='none'?tintedSheet(s,filter):null;
 ctx.save();ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.filter=tint?'none':filter;
 ctx.drawImage(tint||s.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);ctx.restore();return true;
}
export function paintGroundedNature(ctx,type,o){
 const stage=Math.min(3,Math.max(0,Math.floor((1-Math.max(0,Math.min(1,o.frac??1)))*4)));
 if(type==='tree'&&['industrial','nihon'].includes(o.theme)){
  const col=(o.theme==='nihon'?3:0)+((o.variant||0)%3+3)%3;
  contactShadow(ctx,9,2.8,.17);
  const form=Math.floor(Math.abs(o.variant||0)/3)%3,w=[.86,1,.94][form],h=[.9,1,.97][form];
  return paintGrounded(ctx,'regional-trees',stage*6+col,54*w,72*h,3,o.theme,col);
 }
 const col=['clay','coalSeam','ironstone'].indexOf(type);
 if(col>=0)contactShadow(ctx,col===0?16:18,4,.13);
 return col<0?false:paintGrounded(ctx,'extraction',stage*3+col,col===0?44:49,col===0?24:30,5,o.theme,col);
}

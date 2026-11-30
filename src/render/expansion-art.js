import {retryArt} from './art-retry.js';
import { drawDyed } from './dye.js';

// Atlases próprios da expansão. Recorte calculado uma vez; nenhuma leitura de pixels por quadro.
export const expansionBuildings = ['wall','gate','market','workshop','brewery','orchard','pasture','fishery','shrine'];
const atlases = new Map(), thumbnails = new Map();
export const roleIds = ['sanga','steward','merchant','captain','scribe','headFarmer'];
export function portraitURL(role) { return new URL('../../art/expansao/post-'+role+'.png', import.meta.url).href; }
export function hasExpansion(type) { return atlases.has(type); }
export async function loadExpansionArt() {
  await Promise.all([...expansionBuildings,'corner-tower','gate-directions','caravan','formation','formation-umma','caravan-walk','formation-walk','formation-umma-walk'].map(type => new Promise(resolve => {
    const img = new Image();
    img.onerror = retryArt(img, () => resolve());
    img.onload = () => {
      const unit = type.startsWith('caravan')||type.startsWith('formation');
      const cols = type.endsWith('-walk')?8:type==='wall'||unit ? 4 : 2;
      const rows = type === 'wall'||type==='gate-directions' ? 4 : unit ? 8 : 2;
      const canvas = document.createElement('canvas'); canvas.width=img.width; canvas.height=img.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true}); ctx.drawImage(img,0,0);
      const pixels=ctx.getImageData(0,0,img.width,img.height).data, cells=[];
      for(let row=0;row<rows;row++) for(let col=0;col<cols;col++) {
        const sx=Math.round(col*img.width/cols), sy=Math.round(row*img.height/rows);
        const ex=Math.round((col+1)*img.width/cols), ey=Math.round((row+1)*img.height/rows);
        let left=ex,top=ey,right=sx,bottom=sy;
        for(let y=sy;y<ey;y++) for(let x=sx;x<ex;x++) if(pixels[(y*img.width+x)*4+3]>32) {
          left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        cells.push({x:left,y:top,w:Math.max(1,right-left+1),h:Math.max(1,bottom-top+1)});
      }
      // Um fator de escala por atlas mantém obra/ruína e passos do mesmo tamanho.
      atlases.set(type,{img,cols,rows,cells,w:Math.max(...cells.map(c=>c.w)),h:Math.max(...cells.map(c=>c.h))});
      canvas.width=canvas.height=1; resolve();
    };
    img.src=new URL('../../art/expansao/'+type+'.png',import.meta.url).href;
  })));
}
export function drawExpansion(ctx,type,frame,width,height,foot=0,dye=null,from=null) {
  const a=atlases.get(type); if(!a)return false;
  const c=a.cells[Math.max(0,Math.min(a.cells.length-1,frame|0))];
  const k=Math.min(width/a.w,height/a.h);
  drawDyed(ctx,a.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k,dye,from);
  return true;
}
export function expansionFrame(type,o) {
  const state=o.ruin?3:!o.complete || (type==='orchard' && o.young)?1:o.dmg?2:0;
  return type==='wall'?state*4+(o.wallVariant||0):state;
}
export function expansionThumbnail(type) {
  if(!atlases.has(type))return null;
  if(!thumbnails.has(type)) {
    const c=document.createElement('canvas');c.width=128;c.height=112;
    const ctx=c.getContext('2d');ctx.translate(64,0);drawExpansion(ctx,type==='gate'&&hasExpansion('gate-directions')?'gate-directions':type,0,120,104,108);
    thumbnails.set(type,c.toDataURL());
  }
  return thumbnails.get(type);
}
export function expansionInfo() { return [...atlases].map(([type,a])=>({type,width:a.img.width,height:a.img.height,frames:a.cells.length,cells:a.cells})); }

// Escala fixada na célula intacta de cada eixo, inclusive para as ruínas.
export function drawExpansionAligned(ctx,type,frame,reference,width,height,foot=0){
 const a=atlases.get(type);if(!a)return false;
 const c=a.cells[frame],base=a.cells[reference];if(!c||!base)return false;
 const k=Math.min(width/base.w,height/base.h);
 ctx.drawImage(a.img,c.x,c.y,c.w,c.h,-c.w*k/2,foot-c.h*k,c.w*k,c.h*k);return true;
}

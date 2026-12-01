import {retryArt} from './art-retry.js';
// Diffuse painted material samples, shared by relief and riverbed caches.
let pixels,pending,revision=0;const materialPatterns=[];
export const terrainMaterialRevision=()=>revision;
export const terrainMaterialInfo=()=>({ready:!!pixels,bytes:pixels?.byteLength||0,size:256,materials:4});
export function loadTerrainMaterials(){return pending ||= new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending=null;resolve(false);});img.onload=()=>{
  const c=document.createElement('canvas');c.width=1024;c.height=256;const x=c.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<4;i++)x.drawImage(img,i*img.width/4,0,img.width/4,img.height,i*256,0,256,256);
  // Mirrored 256 px quadrants retain brush detail without a hard repeat seam.
  for(let i=0;i<4;i++){
   const tile=document.createElement('canvas');tile.width=tile.height=512;const p=tile.getContext('2d');
   for(let yy=0;yy<2;yy++)for(let xx=0;xx<2;xx++){p.save();p.translate(xx?512:0,yy?512:0);p.scale(xx?-1:1,yy?-1:1);p.drawImage(img,i*img.width/4,img.height*.15,img.width/4,img.width/4,0,0,256,256);p.restore();}
   materialPatterns[i]=p.createPattern(tile,'repeat');materialPatterns[i].setTransform(new DOMMatrix().scale(.45));
  }
  pixels=x.getImageData(0,0,1024,256).data;revision++;c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/painted/v73-terrain-materials.webp',import.meta.url).href;
});}
const fallback=[0x879250,0x9c8158,0x918775,0x78775e];
// Mirrored boundaries and bilinear sampling avoid visible wrap seams.
export function materialColor(id,u,v){
 if(!pixels)return fallback[id];const fold=a=>{const t=((a%510)+510)%510;return t<=255?t:510-t;};
 const x=fold(u*24+v*6),y=fold(v*22-u*4),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 const at=(a,b,c)=>pixels[(b*1024+id*256+a)*4+c];let packed=0;
 for(let c=0;c<3;c++){const a=at(ix,iy,c),b=at(Math.min(255,ix+1),iy,c),d=at(ix,Math.min(255,iy+1),c),e=at(Math.min(255,ix+1),Math.min(255,iy+1),c);packed=(packed<<8)|Math.round((a*(1-fx)+b*fx)*(1-fy)+(d*(1-fx)+e*fx)*fy);}
 return packed;
}

export function paintMaterialTexture(ctx,path,id,alpha=.24){
 const pattern=materialPatterns[id];if(!pattern)return false;
 ctx.save();ctx.globalAlpha*=alpha;ctx.fillStyle=pattern;ctx.fill(path);ctx.restore();return true;
}

// Feathered material patches shared by all maps: four variants per material.
const washes=new Map();
export function paintMaterialWash(ctx,id,variant,width,height,alpha){
 const pattern=materialPatterns[id];if(!pattern)return false;
 const key=id+':'+(variant%4);let stamp=washes.get(key);
 if(!stamp){stamp=document.createElement('canvas');stamp.width=256;stamp.height=128;const x=stamp.getContext('2d');
  x.translate(128,64);x.fillStyle=pattern;x.fillRect(-128,-64,256,128);
  x.globalCompositeOperation='destination-in';x.scale(1,.5);
  const g=x.createRadialGradient((variant%2-.5)*20,0,5,0,0,124);g.addColorStop(0,'#000');g.addColorStop(.35,'rgba(0,0,0,.75)');g.addColorStop(.72,'rgba(0,0,0,.28)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(-128,-128,256,256);washes.set(key,stamp);
 }
 ctx.save();ctx.globalAlpha*=alpha;ctx.drawImage(stamp,-width/2,-height/2,width,height);ctx.restore();return true;
}

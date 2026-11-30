import {retryArt} from './art-retry.js';
// Diffuse painted material samples, shared by relief and riverbed caches.
let pixels,pending,revision=0;
export const terrainMaterialRevision=()=>revision;
export const terrainMaterialInfo=()=>({ready:!!pixels,bytes:pixels?.byteLength||0,size:256,materials:4});
export function loadTerrainMaterials(){return pending ||= new Promise(resolve=>{
 const img=new Image();img.onerror=retryArt(img,missing=>{if(!missing)pending=null;resolve(false);});img.onload=()=>{
  const c=document.createElement('canvas');c.width=1024;c.height=256;const x=c.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<4;i++)x.drawImage(img,i*img.width/4,0,img.width/4,img.height,i*256,0,256,256);
  pixels=x.getImageData(0,0,1024,256).data;revision++;c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/painted/v68-terrain-materials.png',import.meta.url).href;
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

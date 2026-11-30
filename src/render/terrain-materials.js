// Diffuse painted material samples, shared by relief and riverbed caches.
let pixels,pending,revision=0;
export const terrainMaterialRevision=()=>revision;
export const terrainMaterialInfo=()=>({ready:!!pixels,bytes:pixels?.byteLength||0,size:128,materials:4});
export function loadTerrainMaterials(){return pending ||= new Promise(resolve=>{
 const img=new Image();img.onerror=()=>{pending=null;resolve(false);};img.onload=()=>{
  const c=document.createElement('canvas');c.width=512;c.height=128;const x=c.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<4;i++)x.drawImage(img,i*img.width/4,0,img.width/4,img.height,i*128,0,128,128);
  pixels=x.getImageData(0,0,512,128).data;revision++;c.width=c.height=1;resolve(true);
 };img.src=new URL('../../art/painted/v68-terrain-materials.png',import.meta.url).href;
});}
const fallback=[0x879250,0x9c8158,0x918775,0x78775e];
// Mirrored boundaries and bilinear sampling avoid visible wrap seams.
export function materialColor(id,u,v){
 if(!pixels)return fallback[id];const fold=a=>{const t=((a%254)+254)%254;return t<=127?t:254-t;};
 const x=fold(u*12+v*3),y=fold(v*11-u*2),ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
 const at=(a,b,c)=>pixels[(b*512+id*128+a)*4+c];let packed=0;
 for(let c=0;c<3;c++){const a=at(ix,iy,c),b=at(Math.min(127,ix+1),iy,c),d=at(ix,Math.min(127,iy+1),c),e=at(Math.min(127,ix+1),Math.min(127,iy+1),c);packed=(packed<<8)|Math.round((a*(1-fx)+b*fx)*(1-fy)+(d*(1-fx)+e*fx)*fy);}
 return packed;
}

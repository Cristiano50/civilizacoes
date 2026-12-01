import {TERRAIN} from '../core/constants.js';
// Smooth visual contour sampled independently from the binary tactical hill mask.
// Shared vertex samples guarantee neighboring pieces meet at exactly the same point.
const cache=new WeakMap();
function field(map){
 let f=cache.get(map);if(f)return f;const w=map.w+1,h=map.h+1,a=new Float32Array(w*h),weights=[1,3,3,1];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let sum=0;for(let j=0;j<4;j++)for(let i=0;i<4;i++){
   const xx=Math.max(0,Math.min(map.w-1,x+i-2)),yy=Math.max(0,Math.min(map.h-1,y+j-2));sum+=(map.hill?.[yy*map.w+xx]?1:0)*weights[i]*weights[j];
  }a[y*w+x]=sum/64;
 }f={a,w};cache.set(map,f);return f;
}
export function hillContour(map,x,y,frontOnly=true){
 if(x<0||y<0||x>=map.w||y>=map.h)return [];
 const {a,w}=field(map),v=[a[y*w+x],a[y*w+x+1],a[(y+1)*w+x+1],a[(y+1)*w+x]],q=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]],pts=[];
 // Render only the viewer-facing shoulder; rear slopes remain softly lit grass.
 if(frontOnly&&v[0]+v[3]-v[1]-v[2]+v[0]+v[1]-v[2]-v[3]<=.015)return [];
 for(let i=0;i<4;i++){const j=(i+1)%4;if((v[i]>=.5)===(v[j]>=.5))continue;const t=(.5-v[i])/(v[j]-v[i]);pts.push({x:q[i][0]+(q[j][0]-q[i][0])*t,y:q[i][1]+(q[j][1]-q[i][1])*t});}
 return pts.length===2?[pts]:pts.length===4?[[pts[0],pts[1]],[pts[2],pts[3]]]:[];
}
const shores=new WeakMap();
export function shoreContour(map,x,y){
 let cached=shores.get(map);if(!cached||cached.version!==(map.version||0)){
  cached={w:map.w,h:map.h,version:map.version||0,hill:Uint8Array.from(map.terrain,t=>t!==TERRAIN.WATER&&t!==TERRAIN.FORD?1:0)};shores.set(map,cached);
 }return hillContour(cached,x,y,false);
}
